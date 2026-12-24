--[[ @summary Own the single semantic catalog of explicitly reviewed native descriptors. ]]
local Capability = require("../lib/capability")
local Budgets = require("../lib/budgets")
local Registry = {}
local fields = table.freeze({ "id", "kind", "inputSchema", "lane", "context", "capability", "maxResultBytes", "postcondition" })

--[[ @summary Build an immutable catalog from the private host's reviewed descriptors.
@param host Private native capabilities.
@param budgets Optional resolved `lib/budgets` object; resolved from host configuration when omitted.
@return Frozen authoritative registry service with budgets telemetry. ]]
function Registry.create(host, budgets)
    local resolved = budgets
    if type(resolved) ~= "table" or type(resolved.registry) ~= "table" then
        resolved = Budgets.create(host)
    end
    local limits = resolved.registry
    --[[ @summary Record one registry limit rejection and raise the bounded structural error. ]]
    local function reject(key, code)
        resolved.recordViolation(key)
        error(code, 0)
    end
    local native = Capability.group(host, "registry", { "descriptors" })
    local source, contract = native.descriptors()
    if type(contract) ~= "number" or contract ~= 2 then error("BASE_CATALOGUE_CONTRACT_INVALID", 0) end
    if type(source) ~= "table" or getmetatable(source) ~= nil then error("BASE_DESCRIPTOR_INVALID", 0) end
    local count = 0
    for key in pairs(source) do
        if type(key) ~= "number" or key % 1 ~= 0 or key < 1 then error("BASE_DESCRIPTOR_INVALID", 0) end
        count += 1
    end
    if count > limits.descriptors then reject("registry.descriptors", "BASE_DESCRIPTOR_INVALID") end
    local entries, byId = {}, {}
    for index = 1, count do
        local descriptor = source[index]
        if type(descriptor) ~= "table" or getmetatable(descriptor) ~= nil then error("BASE_DESCRIPTOR_INVALID", 0) end
        local copy = {}
        for _, field in ipairs(fields) do
            local value = rawget(descriptor, field)
            if field == "maxResultBytes" then
                if type(value) ~= "number" or value % 1 ~= 0 or value < 1 then error("BASE_DESCRIPTOR_INVALID", 0) end
                if value > limits.maxResultBytes then reject("registry.maxResultBytes", "BASE_DESCRIPTOR_INVALID") end
            elseif type(value) ~= "string" or #value < 1 then error("BASE_DESCRIPTOR_INVALID", 0)
            elseif #value > limits.stringLength then reject("registry.stringLength", "BASE_DESCRIPTOR_INVALID") end
            copy[field] = value
        end
        if (copy.kind ~= "task" and copy.kind ~= "snapshot") or byId[copy.id] then error("BASE_DESCRIPTOR_INVALID", 0) end
        copy = table.freeze(copy)
        entries[index] = copy
        byId[copy.id] = copy
    end
    table.freeze(entries)
    table.freeze(byId)
    local stopped = false
    local managers = {}
    local managerCount = 0
    return table.freeze({
        --[[ @summary Metadata format only; never readiness, identity or permission authority. ]]
        catalogueContract = 2,
        --[[ @summary Install one authored singleton during DAG construction. @param id Manager identifier. @param manager Frozen internal service. ]]
        install = function(id, manager)
            if stopped then error("BASE_STOPPED", 0) end
            if type(id) ~= "string" or #id < 1 then error("BASE_MANAGER_INVALID", 0) end
            if #id > limits.managerIdLength then reject("registry.managerIdLength", "BASE_MANAGER_INVALID") end
            if not string.match(id, "^[a-z][a-z0-9%-]*$")
                or type(manager) ~= "table" or not table.isfrozen(manager) or managers[id] then
                error("BASE_MANAGER_INVALID", 0)
            end
            if managerCount >= limits.managers then reject("registry.managers", "BASE_MANAGER_INVALID") end
            managers[id] = manager
            managerCount += 1
        end,
        --[[ @summary Discover an authored manager without exposing a mutable global registry. @param id Manager identifier. @return Private singleton service or nil. ]]
        manager = function(id)
            if stopped then error("BASE_STOPPED", 0) end
            return managers[id]
        end,
        --[[ @summary Return reviewed method metadata without granting capability. @return Frozen descriptor sequence. ]]
        descriptors = function() if stopped then error("BASE_STOPPED", 0) end; return entries end,
        --[[ @summary Resolve declared method metadata. @param id Exact method identifier. @return Descriptor or nil and unavailable reason. ]]
        resolve = function(id)
            if stopped then error("BASE_STOPPED", 0) end
            local value = byId[id]
            if not value then return nil, "Unavailable" end
            return value
        end,
        --[[ @summary Return resolved registry budgets for diagnostics. @return Frozen effective budgets. ]]
        limits = function()
            return table.freeze({
                descriptors = limits.descriptors, managers = limits.managers,
                managerIdLength = limits.managerIdLength, stringLength = limits.stringLength,
                maxResultBytes = limits.maxResultBytes,
            })
        end,
        --[[ @summary Return configuration and limit-violation telemetry. @return Detached telemetry snapshot. ]]
        telemetry = function() return resolved.report() end,
        --[[ @summary Close catalog access before dependency teardown. ]]
        stop = function() stopped = true; table.clear(managers); managerCount = 0 end,
    })
end

return table.freeze(Registry)
