--[[ @summary Start the actual project-authored critical service graph using private host capabilities. ]]
local Dag = require("./lib/dag")
local Budgets = require("./lib/budgets")
local Values = require("./services/values")
local Tasks = require("./services/tasks")
local Lifecycle = require("./services/lifecycle")
local Registry = require("./services/registry")
local RuntimeManager = require("./services/runtime-manager")
local UiManager = require("./services/ui-manager")
local AutoUpdater = require("./services/auto-updater")
local I18n = require("./services/i18n")
local ModInterfaces = require("./services/mod-interfaces")
local DevTools = require("./services/dev-tools")
local WindowManager = require("./services/window-manager")
local KeybindDispatcher = require("./services/keybind-dispatcher")
local ModsUi = require("./services/mods-ui")
local Consent = require("./services/consent")
local controller = nil
local exports = {}

--[[ @summary Start real services with deterministic dependencies; the host separately issues readiness. ]]
exports.onEnable = function()
    if controller then error("BASE_ALREADY_STARTED", 0) end
    local host = __simoder_base
    local budgets = Budgets.create(host)
    --[[ @summary Stop an initialized semantic service. @param service Dependency-owned service. ]]
    local function stop(service) service.stop() end
    controller = Dag.start({
        { id = "values", dependencies = {}, critical = true,
            start = function() return Values.create(host) end },
        { id = "tasks", dependencies = { "values" }, critical = true,
            start = function() return Tasks.create(host) end, stop = stop },
        { id = "lifecycle", dependencies = { "values" }, critical = true,
            start = function() return Lifecycle.create(host) end, stop = stop },
        { id = "registry", dependencies = { "tasks", "lifecycle" }, critical = true,
            start = function() return Registry.create(host, budgets) end, stop = stop },
        { id = "runtime-manager", dependencies = { "registry", "tasks", "lifecycle" }, critical = true,
            start = function(dependencies)
                local manager = RuntimeManager.create(host, dependencies)
                dependencies.registry.install("runtime", manager)
                return manager
            end, stop = stop },
        { id = "ui-manager", dependencies = { "registry" }, critical = false,
            start = function(dependencies)
                return UiManager.create(host, dependencies.registry, budgets)
            end, stop = stop },
        { id = "auto-updater", dependencies = {}, critical = false,
            start = function()
                return AutoUpdater.create(host)
            end },
        { id = "i18n", dependencies = {}, critical = false,
            start = function()
                return I18n.create(host)
            end },
        { id = "mod-interfaces", dependencies = {}, critical = false,
            start = function()
                return ModInterfaces.create(host)
            end, stop = stop },
        { id = "dev-tools", dependencies = {}, critical = false,
            start = function()
                return DevTools.create()
            end, stop = stop },
        { id = "window-manager", dependencies = { "ui-manager" }, critical = false,
            start = function(dependencies)
                return WindowManager.create(host, dependencies["ui-manager"])
            end, stop = stop },
        { id = "keybind-dispatcher", dependencies = {}, critical = false,
            start = function()
                return KeybindDispatcher.create()
            end, stop = stop },
        { id = "consent", dependencies = { "ui-manager", "i18n", "lifecycle" }, critical = false,
            start = function(dependencies)
                return Consent.create(
                    host,
                    dependencies["ui-manager"],
                    dependencies["i18n"],
                    dependencies["lifecycle"],
                    { budgets = budgets }
                )
            end, stop = stop },
        { id = "mods-ui", dependencies = { "ui-manager", "auto-updater", "i18n", "dev-tools", "window-manager", "consent" }, critical = false,
            start = function(dependencies)
                return ModsUi.create(
                    host,
                    dependencies["ui-manager"],
                    dependencies["auto-updater"],
                    dependencies["dev-tools"],
                    dependencies["window-manager"],
                    dependencies["i18n"],
                    dependencies["consent"]
                )
            end, stop = stop },
        { id = "gallery-catalog", dependencies = { "mod-interfaces" }, critical = false,
            start = function(dependencies)
                local modInterfaces = dependencies["mod-interfaces"]
                local baseIfaces = modInterfaces.forMod("simoder.base", "Simoder Base", 1)
                local hasCatalog = false
                if type(host) == "table" and type(host.mods) == "table" and type(host.mods.list) == "function" then
                    local ok, snap = pcall(host.mods.list)
                    if ok and type(snap) == "table" then
                        hasCatalog = (type(snap.authoringMods) == "table" and #snap.authoringMods > 0)
                            or (type(snap.nativeMods) == "table" and #snap.nativeMods > 0)
                            or (type(snap.devUiMods) == "table" and #snap.devUiMods > 0)
                    end
                end
                if not hasCatalog or baseIfaces.isInstalled("simoder.ui_gallery") then
                    baseIfaces.whenAvailable("simoder.ui_gallery", function(gallery)
                        local catalog = require("./gallery/init")
                        catalog.registerAll(gallery)
                    end)
                end
                return { stop = function() end }
            end, stop = stop },
    }, { "values", "tasks", "lifecycle", "registry", "runtime-manager" }, { budgets = budgets })
    exports.services = table.freeze({
        values = controller.get("values"), tasks = controller.get("tasks"),
        lifecycle = controller.get("lifecycle"), registry = controller.get("registry"),
        ["runtime-manager"] = controller.get("runtime-manager"),
        ["ui-manager"] = controller.get("ui-manager"),
        ["auto-updater"] = controller.get("auto-updater"),
        i18n = controller.get("i18n"),
        ["mod-interfaces"] = controller.get("mod-interfaces"),
        ["dev-tools"] = controller.get("dev-tools"),
        ["window-manager"] = controller.get("window-manager"),
        ["keybind-dispatcher"] = controller.get("keybind-dispatcher"),
        ["mods-ui"] = controller.get("mods-ui"),
        consent = controller.get("consent"),
    })
end

--[[ @summary Remove exports before deterministic reverse cleanup; native closes leases and generations. ]]
exports.onDisable = function()
    exports.services = nil
    if controller then controller.stop(); controller = nil end
end

return exports
