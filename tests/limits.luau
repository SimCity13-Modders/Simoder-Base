--[[ @summary Exercise host-provided Base budgets, bounded rejections and observable telemetry. ]]
local Budgets = require("./lib/budgets")
local Registry = require("./services/registry")
local UiManager = require("./services/ui-manager")
local Consent = require("./services/consent")
local Init = require("./init")

--[[ @summary Assert a call fails with the expected bounded diagnostic code. ]]
local function expectError(fn, code)
    local ok, err = pcall(fn)
    assert(not ok, "expected failure " .. code)
    assert(string.find(tostring(err), code, 1, true), "expected " .. code .. ", got " .. tostring(err))
end

--[[ @summary Build a minimal UI host carrying optional host-provided budgets. ]]
local function uiHost(config)
    local committed = {}
    local host = {
        config = config,
        ui = {
            observeViews = function() return { phase = "main.menu", locale = "en-us", activeViews = { "main.menu" } } end,
            commitPatches = function(_rev, list) committed = list end,
            pollEvents = function() return {} end,
            listGameLayouts = function() return {} end,
        },
        i18n = { resolve = function() return nil end },
    }
    function host.committed() return committed end
    return host
end

--[[ @summary Verify defaults, host overrides, clamping, invalid/unknown diagnostics and detached reports. ]]
local function testBudgetsResolution()
    local defaults = Budgets.create(nil)
    assert(defaults.source == "defaults")
    assert(defaults.ui.nodeDepth == 32 and defaults.ui.nodesPerPatch == 2048 and defaults.ui.textLength == 4096)
    assert(defaults.ui.styleEntries == 32 and defaults.ui.selectOptions == 128 and defaults.ui.idLength == 128)
    assert(defaults.dag.modules == 64 and defaults.registry.descriptors == 64 and defaults.consent.records == 32)
    assert(defaults.events.queue == 64 and defaults.events.consoleLogEntries == 64 and defaults.events.consoleMessageLength == 512)
    local defaultsReport = defaults.report()
    assert(defaultsReport.source == "defaults" and defaultsReport.values.ui.nodeDepth == 32)
    defaultsReport.values.ui.nodeDepth = 999
    assert(defaults.report().values.ui.nodeDepth == 32, "reports must be detached from internal budgets")

    local configured = Budgets.create({ config = { base = { limits = {
        ui = { nodeDepth = 4, textLength = 9999999, selectOptions = "bad", unknownUi = 1 },
        dag = { modules = 3 },
        events = { queue = 8 },
        unknownArea = { x = 1 },
    } } } })
    local report = configured.report()
    assert(report.source == "host" and report.values.ui.nodeDepth == 4)
    assert(report.values.dag.modules == 3 and report.values.events.queue == 8)
    assert(report.values.ui.textLength == 65536, "out-of-range override must clamp to the safe ceiling")
    assert(report.values.ui.selectOptions == 128, "invalid override must fall back to the default")
    assert(report.config.clamped == 1 and report.config.invalid == 1 and report.config.unknown == 2)
    local diagnosticKinds = {}
    for _, entry in ipairs(report.config.diagnostics) do
        diagnosticKinds[entry.key .. ":" .. entry.kind] = true
    end
    assert(diagnosticKinds["ui.textLength:clamped"] and diagnosticKinds["ui.selectOptions:invalid"])
    assert(diagnosticKinds["ui.unknownUi:unknown"] and diagnosticKinds["unknownArea:unknown"])

    local badConfig = Budgets.create({ config = "not-a-table" })
    assert(badConfig.source == "defaults" and badConfig.report().config.invalidConfig == 1)
    assert(badConfig.ui.nodeDepth == 32)

    local timeoutRange = Budgets.create({ config = { base = { limits = { consent = {
        minTimeoutSeconds = 500, maxTimeoutSeconds = 100, defaultTimeoutSeconds = 700,
    } } } } })
    local timeoutReport = timeoutRange.report()
    assert(timeoutReport.values.consent.minTimeoutSeconds == 10 and timeoutReport.values.consent.maxTimeoutSeconds == 600)
    assert(timeoutReport.values.consent.defaultTimeoutSeconds == 600, "default timeout clamps into the effective range")
    assert(timeoutReport.config.invalid == 1 and timeoutReport.config.clamped == 1)

    local counters = Budgets.create(nil)
    counters.recordViolation("ui.textLength", 2)
    counters.recordDrop("ui.styleInvalid")
    counters.recordTruncation("events.consoleMessageLength", 3)
    local counterReport = counters.report()
    assert(counterReport.violations["ui.textLength"] == 2)
    assert(counterReport.drops["ui.styleInvalid"] == 1)
    assert(counterReport.truncations["events.consoleMessageLength"] == 3)
end

--[[ @summary Verify configured UI caps reject over-budget inputs and count every rejection/drop. ]]
local function testUiBudgets()
    local host = uiHost({ base = { limits = { ui = {
        nodeDepth = 2, nodesPerPatch = 4, textLength = 16, classNameLength = 8, selectOptions = 1,
        drawableStates = 2, styleEntries = 1, styleKeyLength = 8, styleValueLength = 8,
        expandedIds = 1, layoutRefs = 1, columns = 1, cells = 1, listItems = 1, anchorGap = 4, idLength = 16,
    } } } })
    local manager = UiManager.create(host)
    assert(manager.limits().nodeDepth == 2 and manager.limits().styleEntries == 1 and manager.limits().idLength == 16)
    local function register(patchId, node)
        return manager.registerPatch({
            patchId = patchId, ownerModId = "demo.mod", ownerGeneration = 1, view = "launcher.menu",
            slot = "menu.actions", op = "append", node = node,
        })
    end
    expectError(function() register("style_over", { kind = "panel", style = { color = "red", width = 10 } }) end, "UI_TOO_MANY_STYLE_ENTRIES")
    expectError(function() register("options_over", { kind = "select", options = { { value = "a", label = "A" }, { value = "b", label = "B" } } }) end, "UI_TOO_MANY_OPTIONS")
    expectError(function() register("expanded_over", { kind = "panel", expandedIds = { "a", "b" } }) end, "UI_TOO_MANY_EXPANDED_IDS")
    expectError(function() register("layout_over", { kind = "panel", layoutRefs = { "a", "b" } }) end, "UI_TOO_MANY_LAYOUT_REFS")
    expectError(function() register("columns_over", { kind = "tree_table", columns = { { key = "a" }, { key = "b" } } }) end, "UI_TOO_MANY_COLUMNS")
    expectError(function() register("cells_over", { kind = "tree_table", cells = { "a", "b" } }) end, "UI_TOO_MANY_CELLS")
    expectError(function() register("rows_over", { kind = "panel", rows = { { kind = "text", text = "a" }, { kind = "text", text = "b" } } }) end, "UI_TOO_MANY_ROWS")
    expectError(function() register("depth_over", { kind = "panel", children = { { kind = "panel", children = { { kind = "panel", children = { { kind = "text", text = "x" } } } } } } }) end, "UI_NODE_DEPTH_EXCEEDED")
    expectError(function() register("count_over", { kind = "panel", children = { { kind = "text", text = "a" }, { kind = "text", text = "b" }, { kind = "text", text = "c" }, { kind = "text", text = "d" } } }) end, "UI_NODE_COUNT_EXCEEDED")
    expectError(function() register("text_over", { kind = "text", text = string.rep("x", 17) }) end, "UI_INVALID_TEXT_TEXT")
    expectError(function() register("class_over", { kind = "panel", className = "abcdefghi" }) end, "UI_INVALID_CLASS_NAME")
    expectError(function() register("anchor_over", { kind = "button", action = "x", anchor = { target = 1, placement = "after", align = "center", gap = 5 } }) end, "UI_INVALID_ANCHOR")
    expectError(function() register("drawable_over", { kind = "icon", drawable = { kind = "image", states = { "a", "b", "c" } } }) end, "UI_INVALID_DRAWABLE_STATES")
    expectError(function() register(string.rep("p", 17), { kind = "panel" }) end, "UI_INVALID_PATCH_ID")

    -- Invalid entries are ignored only when accounted for as telemetry drops; valid entries stay bounded.
    register("style_ok", { kind = "panel", style = { color = "red", ["bad key"] = "x" } })
    manager.flush()
    local committed = host.committed()
    assert(#committed == 1 and committed[1].patchId == "demo.mod.style_ok")
    assert(committed[1].node.style.color == "red" and committed[1].node.style["bad key"] == nil)

    local report = manager.telemetry()
    assert(report.source == "host" and report.values.ui.nodeDepth == 2)
    for _, key in ipairs({
        "ui.styleEntries", "ui.selectOptions", "ui.expandedIds", "ui.layoutRefs", "ui.columns", "ui.cells",
        "ui.listItems", "ui.nodeDepth", "ui.nodesPerPatch", "ui.textLength", "ui.classNameLength",
        "ui.anchorGap", "ui.drawableStates", "ui.idLength",
    }) do
        assert(report.violations[key] == 1, "expected one recorded violation for " .. key)
    end
    assert(report.drops["ui.styleInvalid"] == 1, "ignored invalid style entries must be observable")
    manager.stop()
end

--[[ @summary Verify configured registry caps reject and count descriptor/manager overruns. ]]
local function testRegistryBudgets()
    local limits = { registry = { descriptors = 2, managers = 1, managerIdLength = 8, stringLength = 12, maxResultBytes = 64 } }
    local function descriptor(overrides)
        local value = {
            id = "ok", kind = "task", inputSchema = "schema", lane = "script", context = "runtime",
            capability = "cap", maxResultBytes = 64, postcondition = "done",
        }
        for key, entry in pairs(overrides or {}) do value[key] = entry end
        return value
    end
    local function hostWith(list)
        return { config = { base = { limits = limits } }, registry = { descriptors = function() return list, 2 end } }
    end
    local registry = Registry.create(hostWith({ descriptor() }))
    assert(registry.limits().descriptors == 2 and registry.limits().maxResultBytes == 64 and registry.limits().stringLength == 12)
    registry.install("mgr", table.freeze({ id = "one" }))
    expectError(function() registry.install("mgr2", table.freeze({ id = "two" })) end, "BASE_MANAGER_INVALID")
    expectError(function() registry.install("long-manager", table.freeze({ id = "three" })) end, "BASE_MANAGER_INVALID")
    local report = registry.telemetry()
    assert(report.source == "host" and report.values.registry.managers == 1)
    assert(report.violations["registry.managers"] == 1 and report.violations["registry.managerIdLength"] == 1)
    registry.stop()

    local function budget() return Budgets.create({ config = { base = { limits = limits } } }) end
    local overBudgets = budget()
    expectError(function()
        Registry.create(hostWith({ descriptor(), descriptor({ id = "ok2" }), descriptor({ id = "ok3" }) }), overBudgets)
    end, "BASE_DESCRIPTOR_INVALID")
    assert(overBudgets.report().violations["registry.descriptors"] == 1)
    local stringBudgets = budget()
    expectError(function()
        Registry.create(hostWith({ descriptor({ postcondition = "this-is-too-long" }) }), stringBudgets)
    end, "BASE_DESCRIPTOR_INVALID")
    assert(stringBudgets.report().violations["registry.stringLength"] == 1)
    local bytesBudgets = budget()
    expectError(function()
        Registry.create(hostWith({ descriptor({ maxResultBytes = 65 }) }), bytesBudgets)
    end, "BASE_DESCRIPTOR_INVALID")
    assert(bytesBudgets.report().violations["registry.maxResultBytes"] == 1)
end

--[[ @summary Verify configured consent caps, default timeout and record retention telemetry. ]]
local function testConsentBudgets()
    local limits = { consent = {
        records = 2, nameLength = 8, reasonLength = 10,
        minTimeoutSeconds = 30, maxTimeoutSeconds = 60, defaultTimeoutSeconds = 45,
    } }
    local function newConsent()
        local fx = { clock = 5000, logs = {} }
        local host = uiHost({ base = { limits = limits } })
        fx.ui = UiManager.create(host)
        fx.consent = Consent.create(host, fx.ui, nil, nil, {
            now = function() return fx.clock end,
            log = function(line) fx.logs[#fx.logs + 1] = line end,
        })
        return fx
    end
    local baseSpec = { action = "load", regionId = 6, cityId = 34, cityUid = 1026, regionName = "River", cityName = "East" }
    local function spec(overrides)
        local out = {}
        for key, value in pairs(baseSpec) do out[key] = value end
        for key, value in pairs(overrides or {}) do out[key] = value end
        return out
    end

    local fx = newConsent()
    assert(fx.consent.limits().records == 2 and fx.consent.limits().defaultTimeoutSeconds == 45)
    local function expectInvalid(overrides)
        local id, err = fx.consent.request(spec(overrides))
        assert(id == nil and err == "invalid-spec", "expected invalid-spec, got " .. tostring(id) .. " / " .. tostring(err))
    end
    expectInvalid({ regionName = "Riverbend" })
    expectInvalid({ cityName = "East Shore" })
    expectInvalid({ reason = "12345678901" })
    expectInvalid({ timeoutSeconds = 29 })
    expectInvalid({ timeoutSeconds = 61 })
    local pendingId = assert(fx.consent.request(spec()))
    fx.clock += 44
    assert(fx.consent.status(pendingId).state == "pending", "configured default timeout must be 45 s")
    fx.clock += 1
    assert(fx.consent.status(pendingId).state == "timeout")
    fx.consent.stop()

    -- Terminal records are pruned at the configured cap and each prune is counted.
    local pruneFx = newConsent()
    assert(pruneFx.consent.resolve(assert(pruneFx.consent.request(spec())), "deny") == true)
    assert(pruneFx.consent.resolve(assert(pruneFx.consent.request(spec())), "deny") == true)
    local keptId = assert(pruneFx.consent.request(spec()))
    assert(pruneFx.consent.status(keptId).state == "pending")
    assert(pruneFx.consent.telemetry().drops["consent.records"] == 1)
    pruneFx.consent.stop()

    -- When every retained record is active the new request fails closed and is counted.
    local activeFx = newConsent()
    local first = assert(activeFx.consent.request(spec()))
    assert(activeFx.consent.resolve(first, "allow-region") == true)
    local second = assert(activeFx.consent.request(spec()))
    assert(activeFx.consent.status(second).state == "allowed")
    local third, thirdErr = activeFx.consent.request(spec())
    assert(third == nil and thirdErr == "consent-busy", "all-active record cap must fail the request")
    local activeReport = activeFx.consent.telemetry()
    assert(activeReport.source == "host" and activeReport.violations["consent.records"] == 1)
    activeFx.consent.stop()
end

--[[ @summary Verify the real service graph consumes host budgets and exports the host-delegated auto-updater service. ]]
local function testInitGraph()
    local commitCount = 0
    local updateCalls = {}
    local initHost = {
        config = { base = { limits = {
            ui = { nodeDepth = 4, styleEntries = 1 },
            dag = { modules = 32 },
            registry = { descriptors = 4 },
            consent = { records = 4 },
            events = { queue = 16 },
        } } },
        values = { validate = function(wire) return wire end, wire = function(value) return value end },
        tasks = {
            poll = function() return nil end, cancel = function() return nil, "Busy" end,
            observe = function() return "noop" end, await = function() return nil, "CoroutineNotRegistered" end,
        },
        lifecycle = { snapshot = function() return { epoch = "1", sequence = "1" } end, subscribe = function() return "noop" end },
        registry = { descriptors = function() return {}, 2 end },
        runtime = { request = function() return true end },
        ui = {
            observeViews = function() return { phase = "launcher.menu", locale = "en-us", activeViews = { "launcher.menu" } } end,
            commitPatches = function() commitCount += 1 end,
            pollEvents = function() return {} end,
            listGameLayouts = function() return {} end,
        },
        mods = { list = function() return { nativeMods = {}, devUiMods = {}, authoringMods = {}, baseReady = true } end },
        keybinds = { list = function() return {} end },
        updates = {
            check = function(providerName, modId, repository, channel, currentVersion)
                updateCalls[#updateCalls + 1] = {
                    providerName = providerName, modId = modId, repository = repository,
                    channel = channel, currentVersion = currentVersion,
                }
                return {
                    ok = true, provider = providerName, modId = modId, repository = repository,
                    channel = channel, hasUpdate = false, currentVersion = currentVersion,
                    latestVersion = currentVersion, installable = false,
                }
            end,
            install = function() error("install must not be called without a live update plan") end,
        },
        i18n = { locale = function() return "en-us" end, resolve = function(_, key) return key end },
    }
    __simoder_base = initHost
    local ok, err = pcall(Init.onEnable)
    assert(ok, "init graph must start: " .. tostring(err))
    local services = Init.services
    assert(type(services) == "table")
    local autoUpdater = services["auto-updater"]
    assert(autoUpdater ~= nil, "Base must export the host-delegated auto-updater service")
    assert(type(autoUpdater.checkAll) == "function" and type(autoUpdater.performUpdate) == "function")
    assert(autoUpdater.hasAnyUpdate() == false and autoUpdater.countUpdates() == 0)
    autoUpdater.checkAll({})
    assert(#updateCalls == 2, "auto-updater must check Base and Simoder core through host.updates")
    assert(updateCalls[1].providerName == "github" and updateCalls[1].modId == "simoder.base"
        and updateCalls[1].repository == "SimCity13-Modders/Simoder-Base" and updateCalls[1].channel == "release")
    assert(updateCalls[2].providerName == "github" and updateCalls[2].modId == "simoder"
        and updateCalls[2].repository == "SimCity13-Modders/Simoder" and updateCalls[2].channel == "release")
    assert(autoUpdater.getUpdate("simoder.base") ~= nil and autoUpdater.getUpdate("simoder") ~= nil)
    assert(services["ui-manager"] ~= nil and services["registry"] ~= nil and services["mods-ui"] ~= nil)
    assert(services["ui-manager"].limits().nodeDepth == 4 and services["ui-manager"].limits().styleEntries == 1)
    assert(services["registry"].limits().descriptors == 4 and services["registry"].limits().managers == 64)
    expectError(function()
        services["ui-manager"].registerPatch({
            patchId = "cfg_style", ownerModId = "demo.mod", ownerGeneration = 1, view = "launcher.menu",
            slot = "menu.actions", op = "append", node = { kind = "panel", style = { color = "red", width = 10 } },
        })
    end, "UI_TOO_MANY_STYLE_ENTRIES")
    local report = services["ui-manager"].telemetry()
    assert(report.source == "host" and report.values.ui.nodeDepth == 4 and report.violations["ui.styleEntries"] == 1)
    assert(commitCount >= 1)
    Init.onDisable()
    assert(Init.services == nil)
    __simoder_base = nil
end

return {
    --[[ @summary Run every host-budget and telemetry regression. ]]
    onEnable = function()
        testBudgetsResolution()
        testUiBudgets()
        testRegistryBudgets()
        testConsentBudgets()
        testInitGraph()
    end,
}
