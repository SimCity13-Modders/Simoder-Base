--[[ @summary In-memory per-session MCP consent state machine and in-game Allow/Deny modal.

The service owns the user decision for an out-of-scope or non-Sandbox MCP city action
(`load`, `save`, `exit`). It never decides admission itself: the host/MCP passes a spec composed
from validated catalog values, opens a prompt, polls the receipt and consumes the one-shot grant
before dispatch. State is in-memory only; no grant is ever written to config or a file.

State machine (per Base session): `Idle -> Pending{id, action, exact city, deadline} ->
Allowed{grant} | Denied | Timeout | Revoked -> Consumed`. A pending request has one active modal;
a city grant is single-use; an explicit "allow for this region (this session)" grant is bound to
`(regionId, action)` and survives city changes inside the same region, but dies on return-to-menu,
a different region, mod reload or process exit. Any missing/invalid input denies fail closed.
Decision lines are emitted through the existing Luau `print` -> attributed mod log path:
`mcp-consent id=… action=load city=<region>/<city>/<uid> decision=allow|deny reason=… scope=…`. ]]

local UiKit = require("../lib/ui-kit")
local Budgets = require("../lib/budgets")

local exports = {}

local BASE_MOD_ID = "simoder.base"
local BASE_GENERATION = 1

local ACTIONS = { load = true, save = true, exit = true }
local REQUESTER_LABELS = { ["MCP"] = true, ["DevTools"] = true, ["MCP / DevTools"] = true }
local DEFAULT_REQUESTER = "MCP / DevTools"

-- UI phases come from the host's EAWebKit observation (`UiViewObservation.phase`):
-- load is only promptable on the main menu; save/exit only while a city HUD/options view is up.
local ALLOWED_PHASES = {
    load = { ["main.menu"] = true, main_menu = true },
    save = { ["ingame.hud"] = true, ["ingame.options"] = true, city = true },
    exit = { ["ingame.hud"] = true, ["ingame.options"] = true, city = true },
}
local INGAME_PHASES = { ["ingame.hud"] = true, ["ingame.options"] = true, city = true }
local RETURN_PHASES = { ["main.menu"] = true, main_menu = true }

local MAX_LOG_TOKEN = 80

local function trim(value)
    if type(value) ~= "string" then
        return ""
    end
    return (string.gsub(value, "^%s*(.-)%s*$", "%1"))
end

local function has_control(value)
    return type(value) == "string" and string.find(value, "%c") ~= nil
end

local function valid_name(value, limits)
    if type(value) ~= "string" then
        return false
    end
    local clean = trim(value)
    return #clean > 0 and #clean <= limits.nameLength and not has_control(clean)
        and string.find(clean, "<", 1, true) == nil and string.find(clean, ">", 1, true) == nil
end

local function valid_reason(value, limits)
    if value == nil then
        return true
    end
    if type(value) ~= "string" then
        return false
    end
    local clean = trim(value)
    return #clean <= limits.reasonLength and not has_control(clean)
end

local function positive_id(value)
    return type(value) == "number" and value == math.floor(value)
        and value > 0 and value <= 4294967295
end

local function valid_timeout(value, limits)
    if value == nil then
        return true
    end
    return type(value) == "number" and value == math.floor(value)
        and value >= limits.minTimeoutSeconds and value <= limits.maxTimeoutSeconds
end

local function token(value, limit)
    local clean = string.gsub(tostring(value or ""), "[^%w_%-%.:]", "_")
    local maxLength = limit or MAX_LOG_TOKEN
    if #clean > maxLength then
        clean = string.sub(clean, 1, maxLength)
    end
    if #clean == 0 then
        return "none"
    end
    return clean
end

local function region_key(regionId, action)
    return tostring(regionId) .. ":" .. tostring(action)
end

--[[ @summary Normalize a request spec without trusting caller strings; return nil, reason on error. ]]
local function normalize_spec(spec, limits)
    if type(spec) ~= "table" then
        return nil, "invalid-spec"
    end
    local action = spec.action
    if type(action) ~= "string" or not ACTIONS[action] then
        return nil, "invalid-spec"
    end
    if not positive_id(spec.regionId) or not positive_id(spec.cityId) or not positive_id(spec.cityUid) then
        return nil, "invalid-spec"
    end
    if not valid_name(spec.regionName, limits) or not valid_name(spec.cityName, limits) then
        return nil, "invalid-spec"
    end
    local requester = spec.requester
    if requester == nil then
        requester = DEFAULT_REQUESTER
    end
    if type(requester) ~= "string" or not REQUESTER_LABELS[requester] then
        return nil, "invalid-spec"
    end
    if not valid_reason(spec.reason, limits) then
        return nil, "invalid-spec"
    end
    if not valid_timeout(spec.timeoutSeconds, limits) then
        return nil, "invalid-spec"
    end
    local reason = trim(spec.reason)
    if #reason == 0 then
        reason = nil
    end
    return {
        action = action,
        regionId = spec.regionId,
        cityId = spec.cityId,
        cityUid = spec.cityUid,
        regionName = trim(spec.regionName),
        cityName = trim(spec.cityName),
        requester = requester,
        reason = reason,
        timeoutSeconds = spec.timeoutSeconds or limits.defaultTimeoutSeconds,
    }
end

--[[ @summary In-memory MCP consent service factory.

@param host Private `__simoder_base` host table (used only for optional i18n fallback).
@param uiManager Base `ui-manager` service; the modal is a `modal.overlay` replace_slot patch.
@param i18n Optional Base `i18n` service; falls back to embedded English strings.
@param lifecycle Optional Base `lifecycle` service (kept for host wiring; not required).
@param options Optional resolved `budgets` (defaults resolved from host configuration) and test seams: `now` (clock returning integer seconds), `log` (line sink).
@return Frozen consent service. ]]
exports.create = function(host, uiManager, i18n, lifecycle, options)
    local opts = type(options) == "table" and options or {}
    local budgets = type(opts.budgets) == "table" and opts.budgets or Budgets.create(host)
    local limits = budgets.consent
    local now = type(opts.now) == "function" and opts.now or os.time
    local logSink = type(opts.log) == "function" and opts.log or nil
    local stopped = false
    local modalRegistered = false
    local nextId = 0
    local pendingId = nil
    local records = {}
    local order = {}
    local regionGrants = {}
    local lastPhase = "cold"
    local lastRegionId = nil
    local lastCityUid = nil

    local modI18n = (type(i18n) == "table" and type(i18n.forMod) == "function")
        and i18n.forMod(BASE_MOD_ID) or nil
    local rawI18n = (type(host) == "table" and type(host.i18n) == "table"
        and type(host.i18n.resolve) == "function") and host.i18n or nil

    local function lookup(key)
        if modI18n and type(modI18n.t) == "function" then
            local ok, text = pcall(modI18n.t, key, nil)
            if ok and type(text) == "string" and #text > 0 and text ~= key then
                return text
            end
        end
        if rawI18n then
            local ok, text = pcall(rawI18n.resolve, BASE_MOD_ID, tostring(key))
            if ok and type(text) == "string" and #text > 0 and text ~= key then
                return text
            end
        end
        return nil
    end

    local function tr(key, fallback, params)
        local text = lookup(key) or fallback or key
        if type(params) == "table" then
            for name, value in pairs(params) do
                text = string.gsub(text, "{" .. tostring(name) .. "}", tostring(value))
            end
        end
        return text
    end

    local function emitRaw(line)
        if logSink then
            pcall(logSink, line)
        elseif type(print) == "function" then
            pcall(print, line)
        end
    end

    local function citySegment(rec)
        local region = positive_id(rec.regionId) and tostring(rec.regionId) or "-"
        local city = positive_id(rec.cityId) and tostring(rec.cityId) or "-"
        local uid = positive_id(rec.cityUid) and tostring(rec.cityUid) or "-"
        return region .. "/" .. city .. "/" .. uid
    end

    local function emitDecision(rec, decision, reason, scope)
        local action = (type(rec.action) == "string" and #rec.action > 0) and token(rec.action) or "unknown"
        local id = (type(rec.id) == "string" and #rec.id > 0) and token(rec.id) or "none"
        local line = "mcp-consent id=" .. id
            .. " action=" .. action
            .. " city=" .. citySegment(rec)
            .. " decision=" .. token(decision)
            .. " reason=" .. token(reason)
            .. " scope=" .. token(scope or "none")
        emitRaw(line)
        return line
    end

    local function emitSpecDenied(spec, reason)
        local rec = type(spec) == "table" and spec or {}
        emitDecision({
            id = "none",
            action = type(rec.action) == "string" and rec.action or "unknown",
            regionId = rec.regionId,
            cityId = rec.cityId,
            cityUid = rec.cityUid,
        }, "deny", reason, "none")
    end

    local function scopeOf(rec)
        if rec.scope == "city" or rec.scope == "region-session" then
            return rec.scope
        end
        return "none"
    end

    local function currentObservation()
        if uiManager and type(uiManager.observeViews) == "function" then
            local ok, obs = pcall(uiManager.observeViews)
            if ok and type(obs) == "table" then
                return obs
            end
        end
        return { phase = lastPhase }
    end

    local function currentPhase()
        local phase = currentObservation().phase
        if type(phase) == "string" and #phase > 0 then
            return phase
        end
        return lastPhase
    end

    local function phaseAllows(action, phase)
        local allowed = ALLOWED_PHASES[action]
        return type(allowed) == "table" and allowed[phase] == true
    end

    local function receipt(rec)
        local t = now()
        local remaining = 0
        if rec.state == "pending" and positive_id(rec.deadline) then
            remaining = math.max(0, rec.deadline - t)
        end
        return {
            id = rec.id,
            consentId = rec.id,
            state = rec.state,
            action = rec.action,
            regionId = rec.regionId,
            cityId = rec.cityId,
            cityUid = rec.cityUid,
            regionName = rec.regionName,
            cityName = rec.cityName,
            requester = rec.requester,
            reason = rec.reason,
            scope = rec.scope,
            createdAt = rec.createdAt,
            deadline = rec.deadline,
            remainingMs = remaining * 1000,
            decidedAt = rec.decidedAt,
            decisionReason = rec.decisionReason,
            consumedAt = rec.consumedAt,
            revokedReason = rec.revokedReason,
        }
    end

    local function pruneOldestTerminal()
        for index, id in ipairs(order) do
            local rec = records[id]
            if rec and rec.state ~= "pending" and rec.state ~= "allowed" then
                table.remove(order, index)
                records[id] = nil
                return true
            end
        end
        return false
    end

    local function store(rec)
        records[rec.id] = rec
        table.insert(order, rec.id)
        while #order > limits.records do
            if not pruneOldestTerminal() then
                budgets.recordViolation("consent.records")
                records[rec.id] = nil
                table.remove(order)
                return false
            end
            budgets.recordDrop("consent.records")
        end
        return true
    end

    local function actionPhrase(rec)
        local title = string.upper(string.sub(rec.action, 1, 1)) .. string.sub(rec.action, 2)
        local fallback = "load city “" .. rec.cityName .. "” in region “" .. rec.regionName .. "”"
        if rec.action == "save" then
            fallback = "save city “" .. rec.cityName .. "” in region “" .. rec.regionName .. "”"
        elseif rec.action == "exit" then
            fallback = "save and exit city “" .. rec.cityName .. "” in region “" .. rec.regionName .. "” to the main menu"
        end
        return tr("consentAction" .. title, fallback, {
            cityName = rec.cityName,
            regionName = rec.regionName,
        }), fallback
    end

    local function modalNode(rec)
        local actionText, actionFallback = actionPhrase(rec)
        local askFallback = rec.requester .. " wants to " .. actionFallback .. "."
        local body = {
            UiKit.Text(tr("consentAsk", askFallback, {
                requester = rec.requester,
                action = actionText,
            })),
            UiKit.Text(tr("consentRegion", "Region: {regionName}", { regionName = rec.regionName })),
            UiKit.Text(tr("consentCity", "City: {cityName}", { cityName = rec.cityName })),
            UiKit.Text(tr("consentRequester", "Requested by: {requester}", { requester = rec.requester })),
            UiKit.Text(tr("consentWarning",
                "Allow only if you requested this. The permission is one-time, is not saved, and ends when the city changes or you return to the menu.")),
            UiKit.Text(tr("consentScopeNote",
                "“Allow for this region” lasts only for this session and only for this action in this region.")),
        }
        if rec.reason and #rec.reason > 0 then
            table.insert(body, UiKit.Text(tr("consentReason", "Reason: {reason}", { reason = rec.reason })))
        end
        local footer = {
            UiKit.PrimaryButton({
                id = "mcp_consent_allow",
                label = tr("consentAllow", "Allow"),
                action = "consent_allow:" .. rec.id,
            }),
            UiKit.DangerButton({
                id = "mcp_consent_deny",
                label = tr("consentDeny", "Deny"),
                action = "consent_deny:" .. rec.id,
            }),
            UiKit.Button({
                id = "mcp_consent_allow_region",
                label = tr("consentAllowRegion", "Allow for this region (this session)"),
                action = "consent_allow_region:" .. rec.id,
            }),
        }
        return UiKit.Modal({
            id = "mcp_consent_modal",
            title = tr("consentTitle", "MCP access request — {requester}", { requester = rec.requester }),
            body = body,
            footer = footer,
            closeAction = "consent_deny:" .. rec.id,
        })
    end

    local function removeModal()
        if modalRegistered and uiManager and type(uiManager.removePatch) == "function" then
            pcall(uiManager.removePatch, BASE_MOD_ID, "consent-modal")
        end
        modalRegistered = false
        if uiManager and type(uiManager.flush) == "function" then
            pcall(uiManager.flush)
        end
    end

    -- Forward-declared so the modal patch registered by `syncModal` receives the event handler
    -- defined after the state-transition helpers below.
    local handleEvent

    local function syncModal()
        if stopped then
            removeModal()
            return false
        end
        local rec = pendingId and records[pendingId] or nil
        local phase = currentPhase()
        if rec and rec.state == "pending" and phaseAllows(rec.action, phase) then
            if not (uiManager and type(uiManager.registerPatch) == "function") then
                return false
            end
            local ok = pcall(uiManager.registerPatch, {
                patchId = "consent-modal",
                ownerModId = BASE_MOD_ID,
                ownerGeneration = BASE_GENERATION,
                view = "*",
                slot = "modal.overlay",
                op = "replace_slot",
                target = "mcp_consent_modal",
                priority = 0,
                node = modalNode(rec),
            }, handleEvent)
            if not ok then
                return false
            end
            modalRegistered = true
            if type(uiManager.flush) == "function" then
                pcall(uiManager.flush)
            end
            return true
        end
        removeModal()
        return true
    end

    local function revokeRecord(rec, reason)
        if not rec or (rec.state ~= "pending" and rec.state ~= "allowed") then
            return false
        end
        rec.state = "revoked"
        rec.revokedReason = reason
        rec.decidedAt = now()
        emitDecision(rec, "deny", reason, scopeOf(rec))
        return true
    end

    local function revokeCityGrants(reason)
        local changed = false
        for _, id in ipairs(order) do
            local rec = records[id]
            if rec and (rec.state == "pending" or rec.state == "allowed") then
                if revokeRecord(rec, reason) then
                    changed = true
                end
            end
        end
        pendingId = nil
        if changed then
            syncModal()
        end
        return changed
    end

    local function revokeAll(reason)
        local why = token(reason or "revoked")
        local changed = false
        for _, id in ipairs(order) do
            local rec = records[id]
            if rec and (rec.state == "pending" or rec.state == "allowed") then
                if revokeRecord(rec, why) then
                    changed = true
                end
            end
        end
        pendingId = nil
        local grants = {}
        for _, grant in pairs(regionGrants) do
            table.insert(grants, grant)
        end
        regionGrants = {}
        for _, grant in ipairs(grants) do
            emitDecision({
                id = "none",
                action = grant.action,
                regionId = grant.regionId,
                cityId = 0,
                cityUid = 0,
            }, "deny", why, "region-session")
            changed = true
        end
        if changed then
            syncModal()
        end
        return changed
    end

    local function expireDue()
        local rec = pendingId and records[pendingId] or nil
        if rec and rec.state == "pending" and positive_id(rec.deadline) and now() >= rec.deadline then
            rec.state = "timeout"
            rec.decidedAt = now()
            rec.decisionReason = "timeout"
            pendingId = nil
            emitDecision(rec, "deny", "timeout", "none")
            syncModal()
            return true
        end
        return false
    end

    local function applyPhaseRules(prev, phase)
        local inIngame = INGAME_PHASES[prev] == true
        local returningToMenu = inIngame and RETURN_PHASES[phase] == true
        if pendingId then
            local rec = records[pendingId]
            if rec and rec.state == "pending" and not phaseAllows(rec.action, phase) then
                revokeRecord(rec, returningToMenu and "return-to-menu" or "phase-changed")
                pendingId = nil
            end
        end
        if returningToMenu then
            revokeAll("return-to-menu")
        elseif phase == "loading" then
            -- Entering/leaving a city: pending and one-shot city grants die; a region-session grant
            -- survives while the same region is observed and is revoked on return-to-menu or a
            -- different region.
            revokeCityGrants("phase-changed")
        elseif not (phaseAllows("save", phase) or phaseAllows("load", phase)) then
            revokeAll("phase:" .. token(phase))
        end
        syncModal()
    end

    local function resolve(id, decision, resolveOptions)
        expireDue()
        local rec = type(id) == "string" and records[id] or nil
        if not rec then
            return false, "not-found"
        end
        if rec.state ~= "pending" then
            return false, "not-pending"
        end
        local t = now()
        local decisionOptions = type(resolveOptions) == "table" and resolveOptions or {}
        if decision == "allow" then
            rec.state = "allowed"
            rec.scope = "city"
            rec.decidedAt = t
            rec.decisionReason = "user-allow"
            pendingId = nil
            emitDecision(rec, "allow", "user-allow", "city")
        elseif decision == "allow-region" then
            rec.state = "allowed"
            rec.scope = "region-session"
            rec.decidedAt = t
            rec.decisionReason = "user-allow-region"
            regionGrants[region_key(rec.regionId, rec.action)] = {
                regionId = rec.regionId,
                action = rec.action,
                grantedAt = t,
                consentId = rec.id,
            }
            pendingId = nil
            emitDecision(rec, "allow", "user-allow-region", "region-session")
        elseif decision == "deny" then
            rec.state = "denied"
            rec.decidedAt = t
            rec.decisionReason = token(decisionOptions.reason or "user-deny")
            pendingId = nil
            emitDecision(rec, "deny", rec.decisionReason, "none")
        else
            return false, "invalid-decision"
        end
        syncModal()
        return true, nil
    end

    handleEvent = function(ev)
        if type(ev) ~= "table" or type(ev.action) ~= "string" then
            return false
        end
        local kind, id = string.match(ev.action, "^consent_([%a_]+):(.+)$")
        if not kind or not id then
            return false
        end
        if id ~= pendingId then
            return false
        end
        if kind == "allow" then
            return (resolve(id, "allow"))
        elseif kind == "allow_region" then
            return (resolve(id, "allow-region"))
        elseif kind == "deny" then
            return (resolve(id, "deny"))
        end
        return false
    end

    local function request(spec)
        if stopped then
            return nil, "base-stopped"
        end
        expireDue()
        local clean, errorCode = normalize_spec(spec, limits)
        if not clean then
            emitSpecDenied(spec, errorCode)
            return nil, errorCode
        end
        local phase = currentPhase()
        if not phaseAllows(clean.action, phase) then
            emitDecision(clean, "deny", "phase-not-allowed", "none")
            return nil, "phase-not-allowed"
        end
        if pendingId then
            emitSpecDenied(clean, "consent-busy")
            return nil, "consent-busy"
        end
        local t = now()
        local rec = {
            id = nil,
            action = clean.action,
            regionId = clean.regionId,
            cityId = clean.cityId,
            cityUid = clean.cityUid,
            regionName = clean.regionName,
            cityName = clean.cityName,
            requester = clean.requester,
            reason = clean.reason,
            scope = "none",
            state = "pending",
            createdAt = t,
            deadline = t + clean.timeoutSeconds,
            decidedAt = nil,
            decisionReason = nil,
            consumedAt = nil,
            revokedReason = nil,
        }
        nextId += 1
        rec.id = "c" .. tostring(nextId)
        local grant = regionGrants[region_key(clean.regionId, clean.action)]
        if grant and (lastRegionId == nil or lastRegionId == clean.regionId) then
            rec.state = "allowed"
            rec.scope = "region-session"
            rec.deadline = nil
            rec.decidedAt = t
            rec.decisionReason = "region-session"
            if not store(rec) then
                return nil, "consent-busy"
            end
            emitDecision(rec, "allow", "region-session", "region-session")
            return rec.id, nil
        end
        if not store(rec) then
            return nil, "consent-busy"
        end
        if pendingId then
            -- Unreachable while one prompt is pending; keep the invariant explicit.
            records[rec.id] = nil
            return nil, "consent-busy"
        end
        pendingId = rec.id
        if not syncModal() then
            pendingId = nil
            rec.state = "denied"
            rec.decidedAt = t
            rec.decisionReason = "modal-unavailable"
            emitDecision(rec, "deny", "modal-unavailable", "none")
            return nil, "modal-unavailable"
        end
        return rec.id, nil
    end

    local function status(id)
        if stopped then
            return nil, "base-stopped"
        end
        expireDue()
        local rec = type(id) == "string" and records[id] or nil
        if not rec then
            return nil, "not-found"
        end
        return receipt(rec), nil
    end

    local function consume(id, expected)
        if stopped then
            return nil, "base-stopped"
        end
        expireDue()
        local rec = type(id) == "string" and records[id] or nil
        if not rec then
            return nil, "not-found"
        end
        if rec.state ~= "allowed" then
            return nil, "not-allowed-" .. token(rec.state)
        end
        local exp = type(expected) == "table" and expected or nil
        if exp then
            local matches = exp.action == rec.action and exp.regionId == rec.regionId
            if rec.scope == "city" then
                matches = matches and exp.cityId == rec.cityId and exp.cityUid == rec.cityUid
            end
            if not matches then
                revokeAll("grant-mismatch")
                return nil, "grant-mismatch"
            end
        end
        rec.state = "consumed"
        rec.consumedAt = now()
        return {
            consentId = rec.id,
            action = rec.action,
            regionId = rec.regionId,
            cityId = rec.cityId,
            cityUid = rec.cityUid,
            regionName = rec.regionName,
            cityName = rec.cityName,
            requester = rec.requester,
            scope = rec.scope,
        }, nil
    end

    local function observeContext(context)
        if stopped then
            return false
        end
        if type(context) ~= "table" then
            return false
        end
        expireDue()
        local prev = lastPhase
        local nextPhase = type(context.phase) == "string" and #context.phase > 0 and context.phase or lastPhase
        local region = positive_id(context.regionId) and context.regionId or nil
        local city = positive_id(context.cityUid) and context.cityUid or nil
        if region ~= nil and lastRegionId ~= nil and region ~= lastRegionId then
            lastPhase = nextPhase
            lastRegionId = region
            lastCityUid = city or lastCityUid
            revokeAll("region-changed")
            syncModal()
            return true
        end
        if city ~= nil and lastCityUid ~= nil and city ~= lastCityUid then
            revokeCityGrants("city-changed")
        end
        if region ~= nil then
            lastRegionId = region
        end
        if city ~= nil then
            lastCityUid = city
        end
        lastPhase = nextPhase
        applyPhaseRules(prev, nextPhase)
        return true
    end

    local function tick()
        if stopped then
            return false
        end
        local phase = currentPhase()
        local prev = lastPhase
        lastPhase = phase
        expireDue()
        applyPhaseRules(prev, phase)
        return true
    end

    local function revokeAllPublic(reason)
        if stopped then
            return false
        end
        return revokeAll(type(reason) == "string" and reason or "revoked")
    end

    local function stop()
        if stopped then
            return
        end
        revokeAll("mod-reload")
        removeModal()
        stopped = true
    end

    return table.freeze({
        --[[ @summary Open a prompt (or auto-allow from a region-session grant); returns consent id. ]]
        request = request,
        --[[ @summary Read-only poll receipt; never blocks. ]]
        status = status,
        --[[ @summary Apply the user's modal decision (also used by the modal event handler). ]]
        resolve = resolve,
        --[[ @summary Consume an allowed grant once, checking the expected exact target. ]]
        consume = consume,
        --[[ @summary Route one DOM event from the modal patch (`consent_allow:<id>` etc.). ]]
        handleEvent = handleEvent,
        --[[ @summary Revoke pending/allowed grants and region-session grants (return-to-menu, reload). ]]
        revokeAll = revokeAllPublic,
        --[[ @summary Report phase/region/city changes from the host; revokes stale consent. ]]
        observeContext = observeContext,
        --[[ @summary Per-tick maintenance: phase revocation and prompt timeout. ]]
        tick = tick,
        --[[ @summary Re-read the current phase without mutating state. ]]
        phase = currentPhase,
        --[[ @summary Stop the service: revoke everything and remove the modal patch. ]]
        stop = stop,
        --[[ @summary Return the resolved consent budgets for diagnostics. @return Frozen effective budgets. ]]
        limits = function()
            return table.freeze({
                records = limits.records, nameLength = limits.nameLength, reasonLength = limits.reasonLength,
                minTimeoutSeconds = limits.minTimeoutSeconds, maxTimeoutSeconds = limits.maxTimeoutSeconds,
                defaultTimeoutSeconds = limits.defaultTimeoutSeconds,
            })
        end,
        --[[ @summary Return configuration, rejection and retention-drop telemetry. @return Detached telemetry snapshot. ]]
        telemetry = function() return budgets.report() end,
    })
end

return table.freeze(exports)
