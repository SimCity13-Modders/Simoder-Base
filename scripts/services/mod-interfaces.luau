-- Universal cross-mod public interface broker for Simoder-Base.
-- Any mod/library can export an interface under its modId; other mods can query
-- availability or subscribe via whenAvailable without modifying Simoder-Base.

local exports = {}

exports.create = function(host)
    local hostMods = (type(host) == "table" and type(host.mods) == "table") and host.mods or nil
    local stopped = false
    local exported = {} -- [modId] = { ownerGeneration, methods, name, version }
    local waiters = {} -- array of { callerModId, callerName, callerGeneration, targetModId, cb }
    local revokeListeners = {} -- array of { callerModId, cb }
    local callers = {}
    local preparing = nil
    -- The host bridge does not forward the JS/TS caller's mod identity yet, so external
    -- interface calls receive a reserved caller descriptor that cannot collide with a real
    -- mod ID (mod IDs are namespaced, the reserved ID has no namespace separator).
    local externalCallerInfo = table.freeze({
        modId = "external",
        modName = "external",
        generation = 0,
    })

    local function ensureRunning()
        if stopped then error("MOD_INTERFACES_STOPPED", 0) end
    end

    local function buildProxy(targetModId, callerModId, callerName, callerGeneration, resolvedEntry)
        local entry = resolvedEntry or exported[targetModId]
        if not entry then return nil end
        local external = callerModId == nil
        local callerInfo = external and externalCallerInfo or table.freeze({
            modId = callerModId,
            modName = callerName,
            generation = callerGeneration,
        })
        local proxy = {}
        for k, v in pairs(entry.methods) do
            if type(v) == "function" then
                local fn = v
                proxy[k] = function(...)
                    if preparing then error("INTERFACE_RELOAD_IN_PROGRESS", 0) end
                    if stopped or exported[targetModId] ~= entry
                        or (not external and callers[callerModId] ~= callerGeneration) then
                        error("INTERFACE_GENERATION_RETIRED", 0)
                    end
                    local args = table.pack(...)
                    args[args.n + 1] = callerInfo
                    return fn(table.unpack(args, 1, args.n + 1))
                end
            else
                proxy[k] = v
            end
        end
        return table.freeze(proxy)
    end

    local function notifyWaiters(targetModId)
        local snapshot = {}
        for _, w in ipairs(waiters) do
            if w.targetModId == targetModId then
                table.insert(snapshot, w)
            end
        end
        for _, w in ipairs(snapshot) do
            local proxy = buildProxy(targetModId, w.callerModId, w.callerName, w.callerGeneration)
            if proxy then
                pcall(w.cb, proxy)
            end
        end
    end

    local function revokeMod(modId)
        callers[modId] = nil
        exported[modId] = nil

        local nextWaiters = {}
        for _, w in ipairs(waiters) do
            if w.callerModId ~= modId then
                table.insert(nextWaiters, w)
            end
        end
        waiters = nextWaiters

        local nextListeners = {}
        for _, l in ipairs(revokeListeners) do
            if l.callerModId ~= modId then
                table.insert(nextListeners, l)
            end
        end
        revokeListeners = nextListeners

        for _, l in ipairs(revokeListeners) do
            pcall(l.cb, modId)
        end
    end

    local function forMod(callerModId, callerModName, callerGeneration)
        ensureRunning()
        callers[callerModId] = callerGeneration
        local function ensureCurrent()
            ensureRunning()
            if callers[callerModId] ~= callerGeneration then
                error("INTERFACE_GENERATION_RETIRED", 0)
            end
        end
        local safeName = (type(callerModName) == "string" and #callerModName > 0) and callerModName or callerModId
        local function findModEntry(targetModId)
            if type(targetModId) ~= "string" or #targetModId == 0 then
                return nil, nil
            end
            if not hostMods or type(hostMods.list) ~= "function" then
                return nil, nil
            end
            local ok, snap = pcall(hostMods.list)
            if not ok or type(snap) ~= "table" then
                return nil, nil
            end
            if type(snap.authoringMods) == "table" then
                for _, m in ipairs(snap.authoringMods) do
                    if type(m) == "table" and (m.id == targetModId or m.modId == targetModId) then
                        return m, "authoring"
                    end
                end
            end
            if type(snap.nativeMods) == "table" then
                for _, m in ipairs(snap.nativeMods) do
                    if type(m) == "table" and (m.modId == targetModId or m.id == targetModId) then
                        return m, "native"
                    end
                end
            end
            if type(snap.devUiMods) == "table" then
                for _, m in ipairs(snap.devUiMods) do
                    if type(m) == "table" and (m.modId == targetModId or m.id == targetModId) then
                        return m, "devui"
                    end
                end
            end
            return nil, nil
        end

        return table.freeze({
            export = function(methods, options)
                ensureCurrent()
                if type(methods) ~= "table" then
                    error("INTERFACE_EXPORT_TABLE_REQUIRED", 0)
                end
                -- Optional metadata names and versions the single exported method table for the
                -- host's `get(targetModId, name, minVersion)` contract. Legacy `export(methods)`
                -- stays unnamed at version 1 and remains addressable by any requested name.
                local name, version = nil, 1
                if options ~= nil then
                    if type(options) ~= "table" then
                        error("INTERFACE_EXPORT_OPTIONS_INVALID", 0)
                    end
                    if options.name ~= nil then
                        if type(options.name) ~= "string" or #options.name == 0
                            or string.find(options.name, "[:/%s]") ~= nil then
                            error("INTERFACE_NAME_INVALID", 0)
                        end
                        name = options.name
                    end
                    if options.version ~= nil then
                        if type(options.version) ~= "number" or options.version < 1
                            or options.version % 1 ~= 0 then
                            error("INTERFACE_VERSION_INVALID", 0)
                        end
                        version = options.version
                    end
                end
                local copy = {}
                for k, v in pairs(methods) do
                    if type(k) == "string" then
                        copy[k] = v
                    end
                end
                exported[callerModId] = {
                    ownerGeneration = callerGeneration,
                    methods = table.freeze(copy),
                    name = name,
                    version = version,
                }
                if not preparing then notifyWaiters(callerModId) end
                return true
            end,
            isAvailable = function(targetModId)
                ensureCurrent()
                return type(targetModId) == "string" and exported[targetModId] ~= nil
            end,
            isInstalled = function(targetModId)
                ensureCurrent()
                if type(targetModId) ~= "string" or #targetModId == 0 then
                    return false
                end
                if targetModId == "simoder.base" or exported[targetModId] ~= nil or callers[targetModId] ~= nil then
                    return true
                end
                local entry = findModEntry(targetModId)
                return entry ~= nil
            end,
            isEnabled = function(targetModId)
                ensureCurrent()
                if type(targetModId) ~= "string" or #targetModId == 0 then
                    return false
                end
                if targetModId == "simoder.base" or exported[targetModId] ~= nil or callers[targetModId] ~= nil then
                    return true
                end
                local entry, kind = findModEntry(targetModId)
                if not entry then
                    return false
                end
                if kind == "authoring" then
                    return entry.state == "active" or entry.enabled == true
                end
                return entry.status == "active" or entry.enabled == true
            end,
            get = function(targetModId)
                ensureCurrent()
                if type(targetModId) ~= "string" then return nil end
                return buildProxy(targetModId, callerModId, safeName, callerGeneration)
            end,
            whenAvailable = function(targetModId, cb)
                ensureCurrent()
                if type(targetModId) ~= "string" or type(cb) ~= "function" then
                    error("INTERFACE_WHEN_AVAILABLE_INVALID", 0)
                end
                table.insert(waiters, {
                    callerModId = callerModId,
                    callerName = safeName,
                    callerGeneration = callerGeneration,
                    targetModId = targetModId,
                    cb = cb,
                })
                local existing = buildProxy(targetModId, callerModId, safeName, callerGeneration)
                if existing and not preparing then
                    pcall(cb, existing)
                end
            end,
            onModRevoked = function(cb)
                ensureCurrent()
                if type(cb) ~= "function" then
                    error("INTERFACE_REVOKE_CALLBACK_INVALID", 0)
                end
                table.insert(revokeListeners, {
                    callerModId = callerModId,
                    cb = cb,
                })
            end,
        })
    end

    --[[ @summary Isolate one owner's registrations and delay callbacks until publication. ]]
    local function beginReload(modId)
        ensureRunning()
        if preparing then error("INTERFACE_RELOAD_IN_PROGRESS", 0) end
        local oldExports, oldWaiters, oldListeners, oldCallers =
            exported, waiters, revokeListeners, callers
        exported = table.clone(exported)
        callers = table.clone(callers)
        exported[modId], callers[modId] = nil, nil
        waiters, revokeListeners = {}, {}
        for _, waiter in ipairs(oldWaiters) do
            if waiter.callerModId ~= modId then table.insert(waiters, waiter) end
        end
        for _, listener in ipairs(oldListeners) do
            if listener.callerModId ~= modId then table.insert(revokeListeners, listener) end
        end
        local token = {}
        preparing = token
        return function(commit)
            if preparing ~= token then error("INTERFACE_RELOAD_TOKEN_EXPIRED", 0) end
            preparing = nil
            if not commit then
                exported, waiters, revokeListeners, callers =
                    oldExports, oldWaiters, oldListeners, oldCallers
                return
            end
            local newTargets = {}
            for _, waiter in ipairs(waiters) do
                if waiter.callerModId == modId and waiter.targetModId ~= modId then
                    table.insert(newTargets, waiter)
                end
            end
            notifyWaiters(modId)
            for _, waiter in ipairs(newTargets) do
                local proxy = buildProxy(waiter.targetModId, modId, waiter.callerName, waiter.callerGeneration)
                if proxy then pcall(waiter.cb, proxy) end
            end
        end
    end

    --[[ @summary Resolve one target's exported method table for an external caller. @param targetModId Target mod ID. @param name Requested interface name (named exports must match). @param minVersion Optional minimum interface version. @return Exported entry or nil when absent, unnamed mismatch, or below the minimum. ]]
    local function resolveExport(targetModId, name, minVersion)
        if type(targetModId) ~= "string" or #targetModId == 0 then
            return nil
        end
        local entry = exported[targetModId]
        if not entry then
            return nil
        end
        if entry.name ~= nil then
            if type(name) ~= "string" or name ~= entry.name then
                return nil
            end
        elseif name ~= nil and type(name) ~= "string" then
            return nil
        end
        if minVersion ~= nil then
            if type(minVersion) ~= "number" or minVersion < 1 or minVersion % 1 ~= 0 then
                return nil
            end
            if (entry.version or 1) < minVersion then
                return nil
            end
        end
        return entry
    end

    --[[ @summary Resolve a Base-exported interface for the Simoder host's JS/TS bridge. @param targetModId Exporting mod ID. @param name Requested interface name. @param minVersion Optional minimum version. @return Frozen method proxy or nil. ]]
    local function get(targetModId, name, minVersion)
        ensureRunning()
        local entry = resolveExport(targetModId, name, minVersion)
        if not entry then
            return nil
        end
        return buildProxy(targetModId, nil, nil, nil, entry)
    end

    return table.freeze({
        get = get,
        forMod = forMod,
        beginReload = beginReload,
        revokeMod = revokeMod,
        stop = function()
            stopped = true
            exported = {}
            waiters = {}
            revokeListeners = {}
            callers = {}
            preparing = nil
        end,
    })
end

return table.freeze(exports)
