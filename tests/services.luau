--[[ @summary Exercise actual Luau semantic services with explicitly synthetic primitive doubles. Native integration is separate. ]]
local Values = require("./services/values")
local Tasks = require("./services/tasks")
local Lifecycle = require("./services/lifecycle")
local Registry = require("./services/registry")
local RuntimeManager = require("./services/runtime-manager")
local UiManager = require("./services/ui-manager")
local ModsUi = require("./services/mods-ui")
local UiKit = require("./lib/ui-kit")
local Facade = require("./lib/facade")
local ModInterfaces = require("./services/mod-interfaces")

return {
    --[[ @summary Verify forwarding, frozen metadata, filtered callbacks, retirement and no fabricated capabilities. ]]
    onEnable = function()
        local queued = {}
        local terminal = table.freeze({ state = "succeeded", committed = true, result = "fixture-result" })
        local handle, invocation, copied = {}, {}, {}
        local current = table.freeze({ epoch = "18446744073709551615", sequence = "2" })
        local nativeCalls = 0
        local selected = table.freeze({ available = true, selected = true, granted = true, effective = false, restricted = true })
        local pendingGrant = table.freeze({ available = true, selected = true, granted = false, effective = false, restricted = true })
        local revokedGrant = table.freeze({ available = false, selected = false, granted = false, effective = false, restricted = false })
        local activeGrant = table.freeze({ available = true, selected = true, granted = true, effective = true, restricted = false })
        local inputDescriptor = { id = "fixture.echo", kind = "task", inputSchema = "fixture.value.v1",
            lane = "script", context = "runtime", capability = "fixture-only", maxResultBytes = 64,
            postcondition = "fixture-confirmed" }
        local observationMode = "ok"
        local host = {
            values = {
                validate = function(wire, schema) assert(wire == "exact-wire" and schema == "fixture.value.v1"); return copied end,
                wire = function(value) assert(value == copied); return "exact-wire" end,
            },
            tasks = {
                poll = function(value) assert(value == handle); return terminal end,
                cancel = function(value) assert(value == handle); return nil, "Busy" end,
                observe = function(value, callback) assert(value == handle); table.insert(queued, callback); return "registration" end,
                await = function(value) assert(value == handle); return nil, "CoroutineNotRegistered" end,
            },
            lifecycle = {
                snapshot = function() return current end,
                subscribe = function(callback) table.insert(queued, function() callback(current) end); return "subscription" end,
            },
            registry = { descriptors = function() return { inputDescriptor }, 2 end },
            permissions = { query = function(name)
                if name == "runtime.observe" then return selected end
                if name == "game.read" then return pendingGrant end
                if name == "game.write" then return revokedGrant end
                if name == "filesystem.read" then return activeGrant end
                if name == "filesystem.write" then return nil, "Revoked" end
                if name == "runtime.mutate" then return nil, "Expired" end
                return nil, "UnsupportedCapability"
            end },
            runtime = { run = function(callback) table.insert(queued, callback); return "coroutine" end,
                request = function(method, value, lease)
                assert(method == "fixture.echo" and value == copied and lease == invocation)
                nativeCalls += 1
                return true
            end,
                observeSession = function(taskArg, genArg, leaseArg)
                    assert(taskArg == handle and leaseArg == invocation)
                    if observationMode == "ok" then
                        return {
                            task = handle,
                            generation = genArg,
                            sequence = "3",
                            revision = "42",
                            state = "succeeded",
                            committed = true,
                            payloadBytes = 10,
                            envelope = "exact-wire",
                        }
                    elseif observationMode == "stale" then
                        return {
                            task = handle,
                            generation = "999",
                            sequence = "3",
                            revision = "42",
                            state = "succeeded",
                            committed = true,
                            payloadBytes = 10,
                            envelope = "exact-wire",
                        }
                    elseif observationMode == "oversized" then
                        return {
                            task = handle,
                            generation = genArg,
                            sequence = "3",
                            revision = "42",
                            state = "succeeded",
                            committed = true,
                            payloadBytes = 1048577,
                            envelope = copied,
                        }
                    elseif observationMode == "malformed" then
                        return {
                            task = handle,
                            generation = genArg,
                            sequence = "0",
                            revision = "42",
                            state = "unknown",
                            committed = true,
                            payloadBytes = 0,
                            envelope = nil,
                        }
                    elseif observationMode == "revoked" then
                        return nil, "Denied"
                    end
                    return nil, "Unavailable"
                end },
        }
        local values = Values.create(host)
        assert(values.validate("exact-wire", "fixture.value.v1") == copied)
        assert(values.wire(copied) == "exact-wire")
        assert(not pcall(function() values.wire = nil end))
        assert(not pcall(Values.create, {}))

        local tasks = Tasks.create(host)
        local task = tasks.wrap(handle)
        assert(task.poll() == terminal)
        local result, reason = task.cancel()
        assert(result == nil and reason == "Busy")
        result, reason = task.await()
        assert(result == nil and reason == "CoroutineNotRegistered")
        local completed, failed = 0, 0
        task.onCompleted(function(record) assert(record == terminal); completed += 1 end)
        task.onFailed(function() failed += 1 end)
        assert(completed == 0 and failed == 0)
        queued[1](terminal); queued[2](terminal)
        assert(completed == 1 and failed == 0)
        assert(not pcall(task.onCompleted, false))

        local lifecycle = Lifecycle.create(host)
        assert(lifecycle.snapshot() == current)
        local observed = nil
        lifecycle.subscribe(function(record) observed = record end)
        assert(observed == nil)
        queued[3]()
        assert(observed == current)

        local registry = Registry.create(host)
        assert(registry.catalogueContract == 2)
        assert(not pcall(function() registry.catalogueContract = 1 end))
        for _, version in ipairs({ 0, 1, 3, -1, 2.5, "2", false, {} }) do
            local wrong = table.clone(host)
            wrong.registry = { descriptors = function() return { inputDescriptor }, version end }
            assert(not pcall(Registry.create, wrong))
        end
        local missing = table.clone(host)
        missing.registry = { descriptors = function() return { inputDescriptor } end }
        assert(not pcall(Registry.create, missing))
        assert(registry.resolve("missing") == nil)
        inputDescriptor.id = "mutated"
        local descriptor = registry.resolve("fixture.echo")
        assert(descriptor.id == "fixture.echo")
        assert(not pcall(function() descriptor.id = "forged" end))
        assert(not pcall(function() registry.descriptors()[1] = {} end))
        local manager = RuntimeManager.create(host, { registry = registry, tasks = tasks, lifecycle = lifecycle })
        registry.install("runtime", manager)
        assert(registry.manager("runtime") == manager)
        assert(not pcall(registry.install, "runtime", manager))
        result, reason = manager.dispatch("missing", copied, invocation)
        assert(result == nil and reason == "Unavailable" and nativeCalls == 0)
        assert(manager.dispatch("fixture.echo", copied, invocation) == true and nativeCalls == 1)
        assert(manager.snapshot() == current)
        local obs, obsReason = manager.observeSession(handle, "7", invocation)
        assert(obs ~= nil and obsReason == nil and table.isfrozen(obs))
        assert(obs.task == handle and obs.generation == "7" and obs.sequence == "3" and obs.revision == "42")
        assert(obs.state == "succeeded" and obs.committed == true and obs.payloadBytes == 10 and obs.envelope == "exact-wire")
        observationMode = "stale"
        obs, obsReason = manager.observeSession(handle, "7", invocation)
        assert(obs == nil and obsReason == "Stale")
        observationMode = "oversized"
        obs, obsReason = manager.observeSession(handle, "7", invocation)
        assert(obs == nil and obsReason == "ResourceLimit")
        observationMode = "malformed"
        obs, obsReason = manager.observeSession(handle, "7", invocation)
        assert(obs == nil and obsReason == "Invalid")
        observationMode = "revoked"
        obs, obsReason = manager.observeSession(handle, "7", invocation)
        assert(obs == nil and obsReason == "Denied")
        obs, obsReason = manager.observeSession("bad-task", "7", invocation)
        assert(obs == nil and obsReason == "Invalid")
        obs, obsReason = manager.observeSession(handle, "07", invocation)
        assert(obs == nil and obsReason == "Invalid")
        local facadeHost = table.clone(host)
        facadeHost.runtime = {
            run = host.runtime.run,
            request = function(method, value)
                assert(method == "fixture.echo" and value == copied)
                return handle
            end,
        }
        local facade = Facade.create(facadeHost)
        local queried = facade.permissions.query("runtime.observe")
        assert(queried ~= nil and table.isfrozen(queried))
        assert(queried.available and queried.selected and queried.granted and queried.restricted and not queried.effective)
        local pendingView = facade.permissions.query("game.read")
        assert(pendingView.available and pendingView.selected and not pendingView.granted and not pendingView.effective and pendingView.restricted)
        local revokedView = facade.permissions.query("game.write")
        assert(not revokedView.available and not revokedView.selected and not revokedView.granted and not revokedView.effective)
        local activeView = facade.permissions.query("filesystem.read")
        assert(activeView.available and activeView.selected and activeView.granted and activeView.effective and not activeView.restricted)
        local revokedDenial, revokedReason = facade.permissions.query("filesystem.write")
        assert(revokedDenial == nil and revokedReason == "Revoked")
        local expiredDenial, expiredReason = facade.permissions.query("runtime.mutate")
        assert(expiredDenial == nil and expiredReason == "Expired")
        local unknownPermission, permissionReason = facade.permissions.query("unknown")
        assert(unknownPermission == nil and permissionReason == "UnsupportedCapability")
        local inconsistentHost = table.clone(facadeHost)
        inconsistentHost.permissions = {
            query = function()
                return { available = true, selected = true, granted = true, effective = true, restricted = true }
            end,
        }
        local inconsistentFacade = Facade.create(inconsistentHost)
        assert(not pcall(inconsistentFacade.permissions.query, "runtime.observe"))
        assert(not pcall(facade.permissions.query, false))
        assert(not pcall(facade.permissions.query, ""))
        assert(not pcall(facade.permissions.query, string.rep("x", 65)))
        assert(not pcall(function() facade.permissions.query = nil end))
        assert(not pcall(function() queried.effective = true end))
        assert(facade.request("fixture.echo", copied).poll() == terminal)
        assert(facade.values.wire(copied) == "exact-wire" and facade.snapshot() == current)
        local ran = false
        facade.run(function() ran = true end)
        assert(not ran)
        queued[4]()
        assert(ran and not pcall(facade.run, false))
        assert(not pcall(function() facade.values = nil end))
        local malformedHost = table.clone(host)
        malformedHost.registry = { descriptors = function() return { [2] = inputDescriptor }, 2 end }
        assert(not pcall(Registry.create, malformedHost))
        malformedHost.registry = { descriptors = function() return { inputDescriptor, inputDescriptor }, 2 end }
        assert(not pcall(Registry.create, malformedHost))
        manager.stop(); manager.stop()
        assert(not pcall(manager.dispatch, "fixture.echo", copied, invocation))
        tasks.stop()
        queued[1](terminal)
        assert(completed == 1 and not pcall(task.poll))
        lifecycle.stop(); registry.stop()
        assert(not pcall(lifecycle.snapshot) and not pcall(registry.descriptors))

        -- Verify UiKit.CloseButton, UiKit.IconButton, UiKit.MinimizeButton, UiKit.WindowControls, UiKit.Carousel, cx/cva, UiManager className/tooltip preservation, and ModsUi header/footer layout.
        assert(UiKit.cx("p-1", { ["font-bold"] = true, hidden = false }) == "p-1 font-bold", "UiKit.cx")
        local badgeCva = UiKit.cva("simoder-badge", {
            variants = { tone = { ok = "simoder-badge-ok", muted = "simoder-badge-muted" } },
            defaultVariants = { tone = "muted" },
        })
        assert(badgeCva({ tone = "ok" }) == "simoder-badge simoder-badge-ok", "UiKit.cva")
        local defaultClose = UiKit.CloseButton({ id = "my_close", action = "close_panel", tooltip = "Close", className = "p-1" })
        assert(defaultClose.kind == "button" and defaultClose.tone == "close" and defaultClose.action == "close_panel")
        assert(defaultClose.tooltip == "Close" and defaultClose.className == "p-1" and defaultClose.disabled == false)
        local inlineClose = UiKit.CloseButton({ placement = "inline", disabled = true })
        assert(inlineClose.kind == "button" and inlineClose.tone == "close-inline" and inlineClose.action == "close" and inlineClose.disabled == true)
        local roundIcon = UiKit.IconButton({ id = "my_icon", icon = "settings", shape = "round", size = "md", placement = "inline", tooltip = "Settings" })
        assert(roundIcon.kind == "button" and roundIcon.tone == "icon-inline" and roundIcon.icon == "settings" and string.find(roundIcon.className, "simoder%-icon%-btn%-round", 1) ~= nil)
        local minBtn = UiKit.MinimizeButton({ id = "my_min", tooltip = "Minimize" })
        assert(minBtn.kind == "button" and minBtn.tone == "minimize" and minBtn.icon == "minimize" and string.find(minBtn.className, "simoder%-close%-btn", 1) ~= nil)
        local winCtrls = UiKit.WindowControls({ id = "win_ctrls", minimizable = true, closable = true })
        assert(winCtrls.kind == "row" and winCtrls.tone == "window-controls" and #winCtrls.children == 2)
        local carousel = UiKit.Carousel({ id = "my_carousel", activeIndex = 1, slides = { UiKit.Text("A"), UiKit.Text("B") } })
        assert(carousel.kind == "panel" and #carousel.children == 2 and carousel.children[1].text == "B" and carousel.children[2].tone == "pagination-dots")

        local committedPatches = nil
        local uiHost = {
            ui = {
                observeViews = function() return { phase = "launcher.menu", locale = "en-us", views = { "launcher.menu" } } end,
                commitPatches = function(_rev, list) committedPatches = list end,
                pollEvents = function() return {} end,
            },
            mods = {
                list = function()
                    return { nativeMods = {}, devUiMods = {}, authoringMods = {}, baseReady = true }
                end,
            },
        }
        local uiMgr = UiManager.create(uiHost)
        uiMgr.registerPatch({
            patchId = "panel_with_close",
            ownerModId = "demo.mod",
            ownerGeneration = 1,
            view = "launcher.menu",
            slot = "menu.actions",
            op = "append",
            node = UiKit.Panel({
                className = "p-2 mb-1",
                children = { defaultClose, roundIcon, minBtn, UiKit.Input({ source = UiKit.GameUi.Common.TextInput, value = "search" }), UiKit.Keybind({ source = UiKit.GameUi.Common.StandardButton, value = "Ctrl+G" }), UiKit.Tabs({ source = UiKit.GameUi.Common.HorizontalTab, activeTab = "mods", tabs = { UiKit.Tab({ id = "mods", label = "Mods" }) } }) },
            }),
        })
        uiMgr.flush()
        assert(type(committedPatches) == "table" and #committedPatches == 1)
        assert(committedPatches[1].node.className == "p-2 mb-1")
        assert(committedPatches[1].node.children[1].tone == "close" and committedPatches[1].node.children[1].tooltip == "Close")
        assert(committedPatches[1].node.children[2].kind == "button" and committedPatches[1].node.children[2].tone == "icon-inline" and committedPatches[1].node.children[2].icon == "settings")
        assert(committedPatches[1].node.children[3].kind == "button" and committedPatches[1].node.children[3].tone == "minimize" and committedPatches[1].node.children[3].icon == "minimize")
        assert(committedPatches[1].node.children[4].source == UiKit.GameUi.Common.TextInput and committedPatches[1].node.children[4].value == "search")
        assert(committedPatches[1].node.children[5].source == UiKit.GameUi.Common.StandardButton and committedPatches[1].node.children[5].value == "Ctrl+G")
        assert(committedPatches[1].node.children[6].source == UiKit.GameUi.Common.HorizontalTab and committedPatches[1].node.children[6].value == "mods")
        local paletteTabs = UiKit.Tabs({ source = UiKit.GameUi.Common.PaletteTab, background = UiKit.GameUi.Common.PaletteTabStrip, tabs = { UiKit.Tab({ id = "mods", label = "Mods" }) } })
        assert(paletteTabs.children[2].kind == "game_layout" and paletteTabs.children[2].value == UiKit.GameUi.Common.PaletteTabStrip.source and paletteTabs.children[2].label == "5")

        -- Reject unsafe characters in className
        assert(not pcall(uiMgr.registerPatch, {
            patchId = "bad_cls",
            ownerModId = "demo.mod",
            ownerGeneration = 1,
            view = "launcher.menu",
            slot = "menu.actions",
            op = "append",
            node = UiKit.Panel({ className = "bad<script>" }),
        }))
        uiMgr.removePatch("demo.mod", "panel_with_close")

        local modsUi = ModsUi.create(uiHost, uiMgr, nil)
        modsUi.openModal()
        local modalPatch = nil
        for _, p in ipairs(committedPatches or {}) do
            if p.patchId == "simoder.base.mods-modal" then
                modalPatch = p
            end
        end
        assert(modalPatch ~= nil, "mods-modal patch must be registered when open")
        assert(modalPatch.node.kind == "modal")
        assert(modalPatch.node.action == "close_mods")
        assert(type(modalPatch.node.label) == "string" and #modalPatch.node.label > 0)
        local footerNode = nil
        for _, child in ipairs(modalPatch.node.children) do
            assert(child.id ~= "mods_modal_header_row", "duplicate header row must not be inside modal body")
            if child.tone == "footer" then
                footerNode = child
            end
        end
        assert(footerNode ~= nil and #footerNode.children == 1 and footerNode.children[1].id == "mods_refresh")
        assert(UiKit.TabVariants.Palette == "palette" and UiKit.TabVariants.Horizontal == "horizontal")
        local horizontalTabs = UiKit.Tabs({ id = "t_pal", variant = UiKit.TabVariants.Horizontal, tabs = { UiKit.Tab({ id = "a", label = "A" }) } })
        assert(horizontalTabs.source == UiKit.GameUi.Common.HorizontalTab and horizontalTabs.tone == UiKit.TabVariants.Horizontal)
        modsUi.stop()

        -- Verify ModInterfaces.isInstalled / isEnabled and UiKit.Custom.* validation
        local ifaceBroker = ModInterfaces.create({
            mods = {
                list = function()
                    return {
                        authoringMods = {
                            { id = "simoder.ui_gallery", state = "active" },
                            { id = "disabled.mod", state = "disabled" },
                        },
                        nativeMods = {},
                        devUiMods = {},
                    }
                end,
            },
        })
        local probe = ifaceBroker.forMod("simoder.base", "Simoder Base", 1)
        assert(probe.isInstalled("simoder.ui_gallery") == true)
        assert(probe.isEnabled("simoder.ui_gallery") == true)
        assert(probe.isInstalled("disabled.mod") == true)
        assert(probe.isEnabled("disabled.mod") == false)
        assert(probe.isInstalled("missing.mod") == false)
        assert(probe.isEnabled("missing.mod") == false)
        ifaceBroker.stop()

        assert(UiKit.Custom ~= nil, "UiKit.Custom namespace must be attached")
        uiMgr.registerPatch({
            patchId = "custom_suite_check",
            ownerModId = "demo.mod",
            ownerGeneration = 1,
            view = "app.window",
            slot = "window.root",
            op = "append",
            node = UiKit.Custom.LauncherShell({
                id = "shell",
                appBar = UiKit.Custom.AppBar({ id = "bar", title = "Check", minimizable = true, maximizable = true, closable = true }),
                children = {
                    UiKit.Custom.TreeTable({
                        id = "tt",
                        columns = { { key = "name", label = "Name" } },
                        rows = { UiKit.Custom.TreeTableRow({ id = "r1", label = "Row 1", cells = { "Custom" } }) },
                    }),
                    UiKit.Custom.Accordion({
                        id = "acc",
                        items = { UiKit.Custom.AccordionItem({ id = "a1", label = "Section 1" }) },
                    }),
                },
            }),
        })
        uiMgr.removePatch("demo.mod", "custom_suite_check")
        uiMgr.stop()
    end,
}
