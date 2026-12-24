--[[ @summary Single owner for Base hard limits: defaults, host-provided overrides, safe ranges and telemetry.

Base reads optional budget overrides from the host-private table `host.config.base.limits`
(`__simoder_base.config.base.limits`). Every field is optional, must be a finite integer inside the
documented safe range (out-of-range integers are clamped and reported), and unknown fields are
ignored with a bounded diagnostic. When the host supplies no configuration, the documented defaults
below apply unchanged. Consumers reject over-budget inputs with explicit errors or, where a live
event/log stream cannot reject, count every drop/truncation through `recordDrop`/`recordTruncation`
so the behavior is observable at the service/telemetry seam and in the bounded mod log.
]]

local Budgets = {}

--[[ @summary Per-area default, minimum and maximum values. Every consumer reads only these resolved values. ]]
local SPECS = {
    ui = {
        nodeDepth = { default = 32, min = 1, max = 128 },
        nodesPerPatch = { default = 2048, min = 1, max = 16384 },
        textLength = { default = 4096, min = 16, max = 65536 },
        classNameLength = { default = 256, min = 8, max = 4096 },
        selectOptions = { default = 128, min = 1, max = 4096 },
        drawableStates = { default = 8, min = 1, max = 64 },
        styleEntries = { default = 32, min = 0, max = 1024 },
        styleKeyLength = { default = 64, min = 8, max = 256 },
        styleValueLength = { default = 128, min = 8, max = 1024 },
        expandedIds = { default = 256, min = 1, max = 4096 },
        layoutRefs = { default = 256, min = 1, max = 4096 },
        columns = { default = 64, min = 1, max = 1024 },
        cells = { default = 64, min = 1, max = 4096 },
        listItems = { default = 256, min = 1, max = 4096 },
        anchorGap = { default = 256, min = 0, max = 4096 },
        idLength = { default = 128, min = 16, max = 1024 },
    },
    dag = {
        modules = { default = 64, min = 1, max = 1024 },
        idLength = { default = 64, min = 8, max = 512 },
    },
    registry = {
        descriptors = { default = 64, min = 1, max = 1024 },
        managers = { default = 64, min = 1, max = 1024 },
        managerIdLength = { default = 64, min = 8, max = 512 },
        stringLength = { default = 128, min = 8, max = 2048 },
        maxResultBytes = { default = 1048576, min = 1, max = 16777216 },
    },
    consent = {
        records = { default = 32, min = 1, max = 512 },
        nameLength = { default = 80, min = 8, max = 1024 },
        reasonLength = { default = 160, min = 1, max = 4096 },
        minTimeoutSeconds = { default = 10, min = 1, max = 600 },
        maxTimeoutSeconds = { default = 600, min = 1, max = 86400 },
        defaultTimeoutSeconds = { default = 120, min = 1, max = 86400 },
    },
    events = {
        queue = { default = 64, min = 1, max = 4096 },
        consoleLogEntries = { default = 64, min = 1, max = 4096 },
        consoleMessageLength = { default = 512, min = 16, max = 16384 },
        bridgeRecords = { default = 512, min = 16, max = 16384 },
    },
}

local AREA_ORDER = { "ui", "dag", "registry", "consent", "events" }
local MAX_DIAGNOSTICS = 32
local MAX_CONFIG_PRINTS = 8

--[[ @summary Emit one bounded diagnostic line to the mod log. @param line Sanitized diagnostic text. ]]
local function emit(line)
    if type(print) == "function" then
        pcall(print, line)
    end
end

--[[ @summary Copy a string-keyed counter map. @param source Counter table. @return Shallow copy. ]]
local function copyMap(source)
    local out = {}
    for key, value in pairs(source) do
        out[key] = value
    end
    return out
end

--[[ @summary Read the optional host-provided limits table with strict plain-table validation.
@param host Private host table or nil.
@return Limits table or nil, source label and config problem text. ]]
local function readHostLimits(host)
    if type(host) ~= "table" then
        return nil, "defaults", nil
    end
    local config = rawget(host, "config")
    if config == nil then
        return nil, "defaults", nil
    end
    if type(config) ~= "table" or getmetatable(config) ~= nil then
        return nil, "defaults", "host.config must be a plain table"
    end
    local base = rawget(config, "base")
    if base == nil then
        return nil, "defaults", nil
    end
    if type(base) ~= "table" or getmetatable(base) ~= nil then
        return nil, "defaults", "host.config.base must be a plain table"
    end
    local limits = rawget(base, "limits")
    if limits == nil then
        return nil, "defaults", nil
    end
    if type(limits) ~= "table" or getmetatable(limits) ~= nil then
        return nil, "defaults", "host.config.base.limits must be a plain table"
    end
    return limits, "host", nil
end

--[[ @summary Resolve Base budgets from `host.config.base.limits`, validate ranges and create telemetry.
@param host Optional private `__simoder_base` host table.
@return Frozen budget object: resolved area tables, `report()` and `recordViolation`/`recordDrop`/`recordTruncation`. ]]
function Budgets.create(host)
    local values = {}
    for _, area in ipairs(AREA_ORDER) do
        local resolved = {}
        for key, spec in pairs(SPECS[area]) do
            resolved[key] = spec.default
        end
        values[area] = resolved
    end

    local telemetry = { violations = {}, drops = {}, truncations = {}, logged = {} }
    local diagnostics = {}
    local configCounts = { invalid = 0, clamped = 0, unknown = 0, invalidConfig = 0 }
    local overrides = {}
    local configPrints = 0
    local source = "defaults"

    --[[ @summary Record one bounded configuration diagnostic without flooding the mod log. ]]
    local function diagnose(kind, key, detail)
        if kind == "clamped" then
            configCounts.clamped += 1
        elseif kind == "unknown" then
            configCounts.unknown += 1
        elseif kind == "invalid-config" then
            configCounts.invalidConfig += 1
        else
            configCounts.invalid += 1
        end
        if #diagnostics < MAX_DIAGNOSTICS then
            diagnostics[#diagnostics + 1] = { kind = kind, key = key, detail = detail or "" }
        end
        if configPrints < MAX_CONFIG_PRINTS then
            configPrints += 1
            local suffix = (detail and #detail > 0) and (" (" .. detail .. ")") or ""
            emit("simoder.base limits config " .. kind .. ": " .. key .. suffix)
        end
    end

    local limitsSource, detectedSource, problem = readHostLimits(host)
    if problem ~= nil then
        diagnose("invalid-config", "host.config", problem)
    end
    source = detectedSource

    if limitsSource ~= nil then
        local knownAreas = {}
        for _, area in ipairs(AREA_ORDER) do knownAreas[area] = true end
        for area, areaValue in pairs(limitsSource) do
            if type(area) ~= "string" or not knownAreas[area] then
                diagnose("unknown", tostring(area), "unknown limits area")
            elseif type(areaValue) ~= "table" or getmetatable(areaValue) ~= nil then
                diagnose("invalid", "limits." .. area, "expected plain table")
            else
                for key, spec in pairs(SPECS[area]) do
                    local raw = rawget(areaValue, key)
                    if raw ~= nil then
                        local label = area .. "." .. key
                        if type(raw) ~= "number" or raw ~= raw or raw == math.huge or raw == -math.huge
                            or math.floor(raw) ~= raw then
                            diagnose("invalid", label, "expected integer")
                        elseif raw < spec.min or raw > spec.max then
                            local applied = math.max(spec.min, math.min(spec.max, raw))
                            values[area][key] = applied
                            overrides[#overrides + 1] = label
                            diagnose("clamped", label, tostring(raw) .. " -> " .. tostring(applied))
                        else
                            values[area][key] = raw
                            overrides[#overrides + 1] = label
                        end
                    end
                end
                for key in pairs(areaValue) do
                    if type(key) ~= "string" or SPECS[area][key] == nil then
                        diagnose("unknown", area .. "." .. tostring(key), "unknown limit")
                    end
                end
            end
        end
    end

    -- Cross-field bounds: the consent timeout default must stay inside the effective minimum/maximum.
    local consent = values.consent
    if consent.minTimeoutSeconds > consent.maxTimeoutSeconds then
        diagnose("invalid", "consent.timeoutRange", "minTimeoutSeconds exceeds maxTimeoutSeconds; using defaults")
        consent.minTimeoutSeconds = SPECS.consent.minTimeoutSeconds.default
        consent.maxTimeoutSeconds = SPECS.consent.maxTimeoutSeconds.default
    end
    if consent.defaultTimeoutSeconds < consent.minTimeoutSeconds then
        diagnose("clamped", "consent.defaultTimeoutSeconds", "raised to minTimeoutSeconds")
        consent.defaultTimeoutSeconds = consent.minTimeoutSeconds
    elseif consent.defaultTimeoutSeconds > consent.maxTimeoutSeconds then
        diagnose("clamped", "consent.defaultTimeoutSeconds", "lowered to maxTimeoutSeconds")
        consent.defaultTimeoutSeconds = consent.maxTimeoutSeconds
    end

    --[[ @summary Count one observable limit rejection/truncation event; log the first occurrence per key. ]]
    local function recordCounter(kind, map, key, count)
        local name = tostring(key or "unknown")
        local amount = count or 1
        if type(amount) ~= "number" or amount < 1 or math.floor(amount) ~= amount then amount = 1 end
        map[name] = (map[name] or 0) + amount
        local logKey = kind .. ":" .. name
        if not telemetry.logged[logKey] then
            telemetry.logged[logKey] = true
            emit("simoder.base budget " .. kind .. ": " .. name .. (amount > 1 and (" x" .. tostring(amount)) or ""))
        end
    end

    --[[ @summary Record a rejected over-budget input. @param key Budget key; @param count Optional amount. ]]
    local function recordViolation(key, count)
        recordCounter("rejection", telemetry.violations, key, count)
    end

    --[[ @summary Record a dropped/unused item where a live stream cannot reject. @param key Budget key. ]]
    local function recordDrop(key, count)
        recordCounter("drop", telemetry.drops, key, count)
    end

    --[[ @summary Record bounded truncation of retained content. @param key Budget key. ]]
    local function recordTruncation(key, count)
        recordCounter("truncation", telemetry.truncations, key, count)
    end

    --[[ @summary Return a detached telemetry/configuration snapshot for hosts and tests. ]]
    local function report()
        local snapshotValues = {}
        for _, area in ipairs(AREA_ORDER) do
            snapshotValues[area] = copyMap(values[area])
        end
        local copiedDiagnostics = {}
        for index, entry in ipairs(diagnostics) do
            copiedDiagnostics[index] = { kind = entry.kind, key = entry.key, detail = entry.detail }
        end
        local copiedOverrides = {}
        for index, entry in ipairs(overrides) do copiedOverrides[index] = entry end
        return {
            source = source,
            values = snapshotValues,
            config = {
                invalid = configCounts.invalid,
                clamped = configCounts.clamped,
                unknown = configCounts.unknown,
                invalidConfig = configCounts.invalidConfig,
                overrides = copiedOverrides,
                diagnostics = copiedDiagnostics,
            },
            violations = copyMap(telemetry.violations),
            drops = copyMap(telemetry.drops),
            truncations = copyMap(telemetry.truncations),
        }
    end

    return table.freeze({
        source = source,
        ui = table.freeze(values.ui),
        dag = table.freeze(values.dag),
        registry = table.freeze(values.registry),
        consent = table.freeze(values.consent),
        events = table.freeze(values.events),
        report = report,
        recordViolation = recordViolation,
        recordDrop = recordDrop,
        recordTruncation = recordTruncation,
    })
end

return table.freeze(Budgets)
