--[[ @summary Legacy pre-0.4 mod-local facade over private native origin-bound transport. ]]
-- The 0.4 Simoder host builds the per-mod `api` table natively and does not compile or expose this
-- facade or a `base` global; it lives under tests/ for legacy contract tests only and is not packaged.
local TaskFacade = require("./lib/task-facade")
local Capability = require("./lib/capability")
local UiKit = require("./lib/ui-kit")
local Facade = {}
local knownCapabilities = table.freeze({
    ["game.read"] = true,
    ["game.write"] = true,
    ["runtime.observe"] = true,
    ["runtime.mutate"] = true,
    ["filesystem.read"] = true,
    ["filesystem.write"] = true,
})

--[[ @summary Bind reviewed project-authored facade code to native capabilities for one actual mod VM. @param host Native immutable primitive table. @return Frozen mod-local facade. ]]
function Facade.create(host)
    local values = Capability.group(host, "values", { "validate", "wire" })
    local tasks = Capability.group(host, "tasks", { "poll", "cancel", "observe", "await" })
    local lifecycle = Capability.group(host, "lifecycle", { "snapshot", "subscribe" })
    local registry = Capability.group(host, "registry", { "descriptors" })
    local runtime = Capability.group(host, "runtime", { "request", "run" })
    local permissions = Capability.group(host, "permissions", { "query" })
    local ui = nil
    if rawget(host, "ui") ~= nil then
        ui = Capability.group(host, "ui", { "register", "update", "remove", "observeViews", "listConflicts" })
    end
    local exported = {
        permissions = table.freeze({
            --[[ @summary Inspect this mod's selected rights without treating pending approval as runtime authority. @param name Exact declared capability name. @return Frozen selected/available/granted/effective/restricted view, or nil and a fixed denial. ]]
            query = function(name)
                if type(name) ~= "string" or #name == 0 or #name > 64 then error("BASE_CAPABILITY_INVALID", 0) end
                if not knownCapabilities[name] then return nil, "UnsupportedCapability" end
                local view, denial = permissions.query(name)
                if view == nil then
                    return nil, (type(denial) == "string" and #denial > 0) and denial or "UnsupportedCapability"
                end
                if type(view) ~= "table" or getmetatable(view) ~= nil then
                    error("BASE_PERMISSION_VIEW_INVALID", 0)
                end
                local available = rawget(view, "available")
                local selected = rawget(view, "selected")
                if available == nil then available = selected end
                if selected == nil then selected = available end
                local granted = rawget(view, "granted")
                local effective = rawget(view, "effective")
                local restricted = rawget(view, "restricted")
                if type(available) ~= "boolean"
                    or type(selected) ~= "boolean"
                    or type(granted) ~= "boolean"
                    or type(effective) ~= "boolean"
                    or type(restricted) ~= "boolean" then
                    error("BASE_PERMISSION_VIEW_INVALID", 0)
                end
                if effective and (not available or not selected or not granted or restricted) then
                    error("BASE_PERMISSION_VIEW_INVALID", 0)
                end
                return table.freeze({
                    available = available,
                    selected = selected,
                    granted = granted,
                    effective = effective,
                    restricted = restricted,
                })
            end,
        }),
        values = table.freeze({
            --[[ @summary Decode only through the single native bounded codec. @param wire Tagged text. @param schema Reviewed schema. @return Native copied value. ]]
            validate = function(wire, schema) return values.validate(wire, schema) end,
            --[[ @summary Obtain canonical exact tagged text. @param value Native copied value. @return Wire text. ]]
            wire = function(value) return values.wire(value) end,
        }),
        --[[ @summary Reserve one native task and queue the actual base semantic dispatch. @param method Reviewed method ID. @param value Native copied input. @return Mod-local task facade or nil and denial. ]]
        request = function(method, value)
            local handle, failure = runtime.request(method, value)
            if not handle then return nil, failure end
            return TaskFacade.create(tasks, handle)
        end,
        --[[ @summary Schedule one native-registered owner coroutine on a later script-lane turn. @param callback Coroutine entry. @return Native generation-owned registration. ]]
        run = function(callback)
            if type(callback) ~= "function" then error("BASE_CALLBACK_INVALID", 0) end
            return runtime.run(callback)
        end,
        --[[ @summary Read native copied lifecycle state. @return Current snapshot. ]]
        snapshot = function() return lifecycle.snapshot() end,
        --[[ @summary Reserve atomic current-then-ordered lifecycle delivery. @param callback Consumer. @return Native subscription. ]]
        subscribe = function(callback)
            if type(callback) ~= "function" then error("BASE_CALLBACK_INVALID", 0) end
            return lifecycle.subscribe(callback)
        end,
        --[[ @summary Inspect reviewed metadata; discovery grants no permission. @return Copied descriptor sequence. ]]
        descriptors = function() return registry.descriptors() end,
    }
    if ui then
        exported.ui = table.freeze({
            kit = UiKit,
            register = function(descriptor, handler) return ui.register(descriptor, handler) end,
            update = function(patchId, node, priority) return ui.update(patchId, node, priority) end,
            remove = function(patchId) return ui.remove(patchId) end,
            observeViews = function() return ui.observeViews() end,
            listConflicts = function() return ui.listConflicts() end,
        })
    end
    return table.freeze(exported)
end

return table.freeze(Facade)
