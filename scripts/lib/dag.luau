--[[ @summary Validate and run a bounded dependency graph without global service lookup. ]]
local Budgets = require("./budgets")

local Dag = {}

--[[ @summary Raise a bounded structural diagnostic and record budget-shape rejections. @param budgets Resolved budget owner or nil. @param code Diagnostic code. @param id Validated identifier. ]]
local function fail(budgets, code, id)
    if budgets and (code == "LIMIT" or code == "ARRAY" or code == "ID")
        and type(budgets.recordViolation) == "function" then
        budgets.recordViolation("dag." .. string.lower(code))
    end
    error("BASE_DAG_" .. code .. (id and (":" .. id) or ""), 0)
end

--[[ @summary Validate a module identifier. @param id Candidate identifier. @param maxLength Configured identifier byte budget. @return Whether the identifier is canonical. ]]
local function validId(id, maxLength)
    return type(id) == "string" and #id > 0 and #id <= maxLength
        and string.match(id, "^[a-z][a-z0-9%-]*$") ~= nil
end

--[[ @summary Validate a dense array before relying on its length. @param value Candidate array. @param maxEntries Configured entry budget. @param budgets Resolved budget owner or nil. @return Number of entries. ]]
local function arraySize(value, maxEntries, budgets)
    if type(value) ~= "table" or getmetatable(value) ~= nil then fail(budgets, "ARRAY") end
    local count = 0
    for key in pairs(value) do
        if type(key) ~= "number" or key % 1 ~= 0 or key < 1 then fail(budgets, "ARRAY") end
        count += 1
    end
    if count > maxEntries then fail(budgets, "LIMIT") end
    for index = 1, count do
        if rawget(value, index) == nil then fail(budgets, "ARRAY") end
    end
    return count
end

--[[ @summary Copy and validate all metadata before executing factories. @param modules Module records. @param required Critical module identifiers. @param limits Resolved DAG budgets. @param budgets Resolved budget owner for telemetry. @return Frozen graph and stable dependency order. ]]
local function validate(modules, required, limits, budgets)
    local count = arraySize(modules, limits.modules, budgets)
    local graph = {}
    local ids = {}
    for index = 1, count do
        local record = modules[index]
        if type(record) ~= "table" or getmetatable(record) ~= nil then fail(budgets, "MODULE") end
        local id = rawget(record, "id")
        if not validId(id, limits.idLength) then fail(budgets, "ID") end
        if graph[id] then fail(budgets, "DUPLICATE", id) end
        if type(rawget(record, "critical")) ~= "boolean" or type(rawget(record, "start")) ~= "function"
            or (rawget(record, "stop") ~= nil and type(rawget(record, "stop")) ~= "function") then fail(budgets, "MODULE", id) end
        local dependencies = rawget(record, "dependencies")
        local dependencyCount = arraySize(dependencies, limits.modules, budgets)
        local copy = {}
        local seen = {}
        for dependencyIndex = 1, dependencyCount do
            local dependency = dependencies[dependencyIndex]
            if not validId(dependency, limits.idLength) then fail(budgets, "ID") end
            if dependency == id then fail(budgets, "SELF", id) end
            if seen[dependency] then fail(budgets, "DEPENDENCY_DUPLICATE", id) end
            seen[dependency] = true
            copy[dependencyIndex] = dependency
        end
        table.sort(copy)
        table.freeze(copy)
        graph[id] = table.freeze({ id = id, critical = record.critical, dependencies = copy,
            start = record.start, stop = record.stop })
        ids[index] = id
    end
    table.sort(ids)
    local requiredSeen = {}
    for index = 1, arraySize(required, limits.modules, budgets) do
        local id = required[index]
        if not validId(id, limits.idLength) then fail(budgets, "ID") end
        if requiredSeen[id] then fail(budgets, "REQUIRED_DUPLICATE", id) end
        requiredSeen[id] = true
        if not graph[id] then fail(budgets, "REQUIRED_MISSING", id) end
        if not graph[id].critical then fail(budgets, "REQUIRED_OPTIONAL", id) end
    end
    for _, id in ipairs(ids) do
        for _, dependency in ipairs(graph[id].dependencies) do
            if not graph[dependency] then fail(budgets, "MISSING", dependency) end
        end
    end
    local order = {}
    local visited = {}
    while #order < count do
        local selected = nil
        for _, id in ipairs(ids) do
            if not visited[id] then
                local available = true
                for _, dependency in ipairs(graph[id].dependencies) do
                    if not visited[dependency] then available = false; break end
                end
                if available then selected = id; break end
            end
        end
        if not selected then fail(budgets, "CYCLE") end
        visited[selected] = true
        table.insert(order, selected)
    end
    return table.freeze(graph), table.freeze(order)
end

--[[ @summary Start a fully validated graph with explicit dependency injection. @param modules Authored module records. @param requiredCriticalIds Mandatory critical identifiers. @param options Optional table with `budgets` (resolved `lib/budgets` object); defaults apply when omitted. @return Private controller exposing get, status, limits and idempotent stop. ]]
function Dag.start(modules, requiredCriticalIds, options)
    local opts = type(options) == "table" and options or {}
    local budgets = opts.budgets
    if type(budgets) ~= "table" or type(budgets.dag) ~= "table" then
        budgets = Budgets.create(opts.host)
    end
    local limits = budgets.dag
    local graph, order = validate(modules, requiredCriticalIds, limits, budgets)
    local values = {}
    local statuses = {}
    local initialized = {}
    local stopped = false
    local cleanupErrors = {}

    --[[ @summary Stop every initialized module in reverse order despite cleanup failures. @return Frozen identifiers of failed cleanups. ]]
    local function stop()
        if stopped then return cleanupErrors end
        stopped = true
        for index = #initialized, 1, -1 do
            local id = initialized[index]
            local cleanup = graph[id].stop
            if cleanup then
                local ok = pcall(cleanup, values[id])
                if not ok then table.insert(cleanupErrors, id) end
            end
            values[id] = nil
            statuses[id] = "stopped"
        end
        table.freeze(cleanupErrors)
        return cleanupErrors
    end

    for _, id in ipairs(order) do
        local record = graph[id]
        local dependencies = {}
        local blocked = false
        for _, dependency in ipairs(record.dependencies) do
            if statuses[dependency] ~= "running" then blocked = true end
            dependencies[dependency] = values[dependency]
        end
        if blocked then
            statuses[id] = "disabled"
        else
            local ok, value = pcall(record.start, table.freeze(dependencies))
            if ok and value ~= nil then
                values[id] = value
                statuses[id] = "running"
                table.insert(initialized, id)
            else
                statuses[id] = "failed"
            end
        end
        if statuses[id] ~= "running" and record.critical then
            stop()
            fail(budgets, "CRITICAL", id)
        end
    end

    return table.freeze({
        --[[ @summary Get an initialized dependency value. @param id Module identifier. @return Value or nil when unavailable. ]]
        get = function(id) return values[id] end,
        --[[ @summary Inspect module availability without authority implications. @param id Module identifier. @return Internal lifecycle status or nil. ]]
        status = function(id) return statuses[id] end,
        --[[ @summary Return the resolved graph budgets used by this run. @return Frozen module/id byte budgets. ]]
        limits = function() return table.freeze({ modules = limits.modules, idLength = limits.idLength }) end,
        --[[ @summary Stop the graph once. @return Frozen failed cleanup identifiers. ]]
        stop = stop,
    })
end

return table.freeze(Dag)
