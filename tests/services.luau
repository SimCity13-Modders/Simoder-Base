--[[ @summary Exercise actual Luau semantic services with explicitly synthetic primitive doubles. Native integration is separate. ]]
local Values = require("./services/values")
local Tasks = require("./services/tasks")
local Lifecycle = require("./services/lifecycle")
local Registry = require("./services/registry")
local RuntimeManager = require("./services/runtime-manager")
local UiManager = require("./services/ui-manager")
local ModsUi = require("./services/mods-ui")
local Consent = require("./services/consent")
local UiKit = require("./lib/ui-kit")
local Facade = require("./facade")
local ModInterfaces = require("./services/mod-interfaces")
local WindowManager = require("./services/window-manager")
local UpdaterTests = require("./updater")
local UpdateUiTests = require("./mods-ui-updates")

--[[ @summary Verify opt-in, failed opens, native closes and generation transitions. ]]
local function testWindowSessions()
    local opened, events = {}, {}
    local reject = true
    local manager = WindowManager.create({ windows = {
        open = function(spec)
            if reject then error("host rejected") end
            table.insert(opened, spec)
        end,
        pollEvents = function() return events end,
    } })
    local owner = manager.forMod("owner", 1)
    local spec = { id = "tool", node = {}, inspection = true }
    local session = owner.session(spec)
    session.restore()
    assert(not pcall(session.show) and not owner.isOpen("tool"))
    reject = false
    session.show()
    session.show()
    assert(#opened == 1 and opened[1].inspection and opened[1].windowId == "owner.tool")
    events = { { windowId = "owner.tool", action = "window_closed" } }
    manager.pollAndDispatch()
    assert(not owner.isOpen("tool"))
    session.toggle()
    assert(#opened == 2)
    local finish = manager.beginReload("owner")
    local replacement = manager.forMod("owner", 2).session(spec)
    replacement.restore()
    finish(true)
    assert(#opened == 3 and opened[3].ownerGeneration == 2)
    replacement.toggle()
    assert(not owner.isOpen("tool"))
    owner.session({ id = "plain", node = {} }).show()
    assert(opened[4].inspection == false)
    manager.stop()
    assert(not pcall(replacement.show))
end

--[[ @summary Verify the host-facing top-level mod-interfaces.get contract, name/version gating and reload retirement. ]]
local function testModInterfacesHostGet()
    local broker = ModInterfaces.create()
    local consumer = broker.forMod("consumer.mod", "Consumer", 1)
    local producer = broker.forMod("producer.mod", "Producer", 1)

    -- Legacy unnamed export: addressable through the host bridge regardless of the requested name.
    producer.export({ message = function(value, callerInfo)
        return tostring(value) .. ":" .. callerInfo.modId .. ":" .. tostring(callerInfo.generation)
    end })
    local legacy = assert(broker.get("producer.mod", "any-name", 1), "legacy export must resolve")
    assert(legacy.message("hello") == "hello:external:0")
    assert(broker.get("producer.mod", "other-name", 2) == nil, "unnamed exports default to version 1")
    assert(broker.get("missing.mod", "any-name", 1) == nil)
    assert(broker.get("producer.mod", 42, 1) == nil, "non-string interface name must not resolve")
    assert(not pcall(producer.export, {}, { version = 0 }), "version 0 must be rejected")
    assert(not pcall(producer.export, {}, { name = "bad/name" }), "invalid interface names must be rejected")

    -- Named, versioned export: the host get requires the exact name and a satisfied minimum version.
    producer.export({
        register = function(spec, callerInfo)
            return spec.id .. "@" .. callerInfo.modId
        end,
    }, { name = "gallery", version = 2 })
    assert(consumer.get("producer.mod").register({ id = "x" }) == "x@consumer.mod", "per-mod get stays name-agnostic")
    local named = assert(broker.get("producer.mod", "gallery", 2))
    assert(named.register({ id = "x" }) == "x@external")
    assert(assert(broker.get("producer.mod", "gallery")).register({ id = "y" }) == "y@external",
        "two-argument host get (call path) resolves the named export")
    assert(broker.get("producer.mod", "gallery", 1) ~= nil, "version 2 satisfies minVersion 1")
    assert(broker.get("producer.mod", "other", 1) == nil, "named export rejects another name")
    assert(broker.get("producer.mod", "gallery", 3) == nil, "version 2 does not satisfy minVersion 3")
    assert(broker.get("producer.mod", "gallery", 0) == nil, "minVersion 0 is invalid")
    assert(broker.get("producer.mod", "gallery", 1.5) == nil, "fractional minVersion is invalid")

    -- Reload window: old proxies retire on commit, survive rollback, and fail after revocation.
    local beforeReload = assert(broker.get("producer.mod", "gallery", 2))
    local rollback = broker.beginReload("producer.mod")
    assert(broker.get("producer.mod", "gallery", 2) == nil, "reload window exposes no entry for the reloading mod")
    assert(not pcall(beforeReload.register, { id = "old" }), "old proxy must fail while its mod reloads")
    broker.forMod("producer.mod", "Producer", 2).export({ register = function() return "broken" end },
        { name = "gallery", version = 2 })
    assert(not pcall(beforeReload.register, { id = "old" }), "old proxy must fail during the reload candidate")
    rollback(false)
    assert(beforeReload.register({ id = "rollback" }) == "rollback@external", "rollback restores the old proxy")

    local commit = broker.beginReload("producer.mod")
    broker.forMod("producer.mod", "Producer", 3).export({ register = function() return "new" end },
        { name = "gallery", version = 3 })
    commit(true)
    assert(not pcall(beforeReload.register, { id = "old" }), "commit retires the old proxy")
    local afterReload = assert(broker.get("producer.mod", "gallery", 3))
    assert(afterReload.register() == "new")
    assert(broker.get("producer.mod", "gallery", 2) ~= nil, "new version satisfies lower minimum")
    broker.revokeMod("producer.mod")
    assert(broker.get("producer.mod", "gallery", 1) == nil)
    assert(not pcall(afterReload.register), "revocation retires the external proxy")
    broker.stop()
    assert(not pcall(broker.get, "producer.mod", "gallery", 1))
end

return {
    --[[ @summary Verify forwarding, frozen metadata, filtered callbacks, retirement and no fabricated capabilities. ]]
    onEnable = function()
        testWindowSessions()
        testModInterfacesHostGet()
        UpdaterTests.onEnable()
        UpdateUiTests.onEnable()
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

        local modsUi = ModsUi.create(uiHost, uiMgr)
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

        -- Mods UI Refresh: the footer action calls hostMods.refresh before fetching the snapshot,
        -- so a new mod directory is rendered as Inactive; refresh errors surface in feedbackMsg and
        -- the auto-updater runs against the refreshed authoring list.
        local refreshCommitted = nil
        local refreshEvents = {}
        local refreshCalls = 0
        local refreshLog = {}
        local refreshDiscovered = false
        local autoCalls = 0
        local autoArg = nil
        local refreshHost = {
            ui = {
                observeViews = function() return { phase = "launcher.menu", locale = "en-us", views = { "launcher.menu" } } end,
                commitPatches = function(_rev, list) refreshCommitted = list end,
                pollEvents = function()
                    local events = refreshEvents
                    refreshEvents = {}
                    return events
                end,
            },
            mods = {
                list = function()
                    local mods = {}
                    if refreshDiscovered then
                        table.insert(refreshLog, "list:new")
                        mods = { { id = "new.mod", name = "New Mod", version = "1.0.0", author = "t", state = "inactive", canEnable = true, canDisable = false } }
                    else
                        table.insert(refreshLog, "list:old")
                    end
                    return { nativeMods = {}, devUiMods = {}, authoringMods = mods, baseReady = true }
                end,
                refresh = function()
                    refreshCalls += 1
                    table.insert(refreshLog, "refresh")
                    refreshDiscovered = true
                    return { ok = true }
                end,
            },
        }
        local refreshAutoUpdater = {
            checkAll = function(mods) autoCalls += 1; autoArg = mods end,
            countUpdates = function() return 0 end,
            getUpdate = function() return nil end,
        }
        local refreshUiMgr = UiManager.create(refreshHost)
        local refreshModsUi = ModsUi.create(refreshHost, refreshUiMgr, refreshAutoUpdater)
        local function refreshNodes(node, predicate, out)
            out = out or {}
            if type(node) ~= "table" then return out end
            if predicate(node) then table.insert(out, node) end
            for _, child in ipairs(node.children or {}) do refreshNodes(child, predicate, out) end
            return out
        end
        local function refreshModalNode()
            for _, p in ipairs(refreshCommitted or {}) do
                if p.patchId == "simoder.base.mods-modal" then return p.node end
            end
            return nil
        end
        local function refreshModalHasText(needle)
            local modal = refreshModalNode()
            if modal == nil then return false end
            local texts = refreshNodes(modal, function(n) return type(n.text) == "string" or type(n.label) == "string" end)
            for _, n in ipairs(texts) do
                if string.find(tostring(n.text or n.label or ""), needle, 1, true) then return true end
            end
            return false
        end
        refreshModsUi.openModal()
        assert(refreshModalNode() ~= nil, "mods modal must open before Refresh regression")
        assert(not refreshModalHasText("New Mod"), "new mod must not be visible before Refresh")
        refreshEvents = { { patchId = "simoder.base.mods-modal", action = "refresh_mods", targetId = "mods_refresh" } }
        refreshModsUi.tick()
        assert(refreshCalls == 1, "Refresh must call hostMods.refresh exactly once, got " .. tostring(refreshCalls))
        local refreshIndex, newListIndex = nil, nil
        for index, entry in ipairs(refreshLog) do
            if entry == "refresh" and refreshIndex == nil then refreshIndex = index end
            if entry == "list:new" and newListIndex == nil then newListIndex = index end
        end
        assert(refreshIndex ~= nil and newListIndex ~= nil and refreshIndex < newListIndex,
            "hostMods.refresh must run before the snapshot that observes the new mod: " .. table.concat(refreshLog, ","))
        assert(refreshModalHasText("New Mod"), "refreshed snapshot must render the new authoring mod card")
        local newCard = refreshNodes(refreshModalNode(), function(n) return n.id == "auth_card_new.mod" end)
        assert(#newCard == 1, "new mod must render its auth_card_new.mod row")
        assert(autoCalls == 1 and type(autoArg) == "table" and #autoArg == 1 and autoArg[1].id == "new.mod",
            "autoUpdater.checkAll must receive the refreshed authoring mods")

        -- A refresh failure is shown in the modal feedback notice while the snapshot still loads.
        refreshHost.mods.refresh = function()
            refreshCalls += 1
            table.insert(refreshLog, "refresh:error")
            return { ok = false, error = "mods directory unreadable" }
        end
        refreshEvents = { { patchId = "simoder.base.mods-modal", action = "refresh_mods", targetId = "mods_refresh" } }
        refreshModsUi.tick()
        assert(refreshCalls == 2, "error Refresh must still call hostMods.refresh")
        assert(refreshModalHasText("mods directory unreadable"),
            "Refresh failure must be shown in the modal feedback notice")
        assert(refreshModalHasText("New Mod"), "snapshot must still render after a Refresh failure")

        -- Old hosts without hostMods.refresh keep the previous behaviour: fetch + autoUpdater.
        refreshHost.mods.refresh = nil
        refreshEvents = { { patchId = "simoder.base.mods-modal", action = "refresh_mods", targetId = "mods_refresh" } }
        refreshModsUi.tick()
        assert(refreshCalls == 2, "old host without hostMods.refresh must not call it")
        assert(autoCalls == 3 and refreshModalHasText("New Mod"),
            "old-host Refresh must still fetch the snapshot, run autoUpdater and render the modal")

        -- A throwing hostMods.refresh is caught by pcall; the error is shown and the snapshot loads.
        refreshHost.mods.refresh = function()
            refreshCalls += 1
            error("refresh exploded")
        end
        refreshEvents = { { patchId = "simoder.base.mods-modal", action = "refresh_mods", targetId = "mods_refresh" } }
        refreshModsUi.tick()
        assert(refreshCalls == 3, "throwing Refresh must still be invoked once")
        assert(autoCalls == 4, "throwing Refresh must still run autoUpdater.checkAll")
        assert(refreshModalHasText("refresh exploded"),
            "pcall failure must be shown in the modal feedback notice")
        assert(refreshModalHasText("New Mod"), "snapshot must still render after a throwing Refresh")
        refreshModsUi.stop()

        -- Regression: region-failure cards render the danger Failed badge + bounded reason
        -- on the failing mod's card; a schema-4-only failure (no authoring record) gets its own
        -- region_failure_<modId> card; other mods are unaffected; a clean snapshot renders none.
        local regionCommitted = nil
        local regionSnapshot = { nativeMods = {}, devUiMods = {}, authoringMods = {}, baseReady = true, regionFailures = {} }
        local regionHost = {
            ui = {
                observeViews = function() return { phase = "launcher.menu", locale = "en-us", views = { "launcher.menu" } } end,
                commitPatches = function(_rev, list) regionCommitted = list end,
                pollEvents = function() return {} end,
            },
            mods = {
                list = function() return regionSnapshot end,
            },
        }
        local regionUiMgr = UiManager.create(regionHost)
        local regionModsUi = ModsUi.create(regionHost, regionUiMgr)
        local function regionModalNode()
            for _, p in ipairs(regionCommitted or {}) do
                if p.patchId == "simoder.base.mods-modal" then return p.node end
            end
            return nil
        end
        local function walkNodes(node, predicate, out)
            out = out or {}
            if type(node) ~= "table" then return out end
            if predicate(node) then table.insert(out, node) end
            for _, child in ipairs(node.children or {}) do walkNodes(child, predicate, out) end
            return out
        end
        local function nodeById(node, id)
            local hits = walkNodes(node, function(n) return n.id == id end)
            return hits[1]
        end
        local function badgeTags(node)
            local tags = {}
            for _, n in ipairs(walkNodes(node, function(x) return x.kind == "badge" end)) do
                table.insert(tags, tostring(n.label or "") .. ":" .. tostring(n.tone or ""))
            end
            return tags
        end
        local function textEntries(node)
            local texts = {}
            for _, n in ipairs(walkNodes(node, function(x) return x.kind == "text" end)) do
                table.insert(texts, tostring(n.text or n.label or ""))
            end
            return texts
        end
        local function anyContains(list, needle)
            for _, value in ipairs(list) do
                if string.find(tostring(value), needle, 1, true) then return true end
            end
            return false
        end

        regionSnapshot = {
            nativeMods = {},
            devUiMods = {},
            baseReady = true,
            authoringMods = {
                {
                    id = "mod-a", name = "Mod A", version = "1.0.0", author = "t", state = "active",
                    canEnable = false, canDisable = true,
                    regionFailure = "[bad-raster-class] region 'region-a': bad raster class",
                },
                { id = "mod-b", name = "Mod B", version = "1.0.0", author = "t", state = "active", canEnable = false, canDisable = true },
            },
            regionFailures = {
                { modId = "mod-a", region = "region-a", rule = "bad-raster-class", reason = "[bad-raster-class] region 'region-a': bad raster class" },
                { modId = "schema4-only", region = "region-b", rule = "invalid-manifest", reason = "[invalid-manifest] region 'region-b': missing field" },
            },
        }
        regionModsUi.openModal()
        local regionModal = regionModalNode()
        assert(regionModal ~= nil, "mods modal must render the region-failure snapshot")
        local cardA = nodeById(regionModal, "auth_card_mod-a")
        assert(cardA ~= nil, "the failing authoring mod card must render")
        assert(anyContains(badgeTags(cardA), "statusFailed:danger"), "failing mod card needs the danger Failed badge: " .. table.concat(badgeTags(cardA), ","))
        assert(anyContains(textEntries(cardA), "[bad-raster-class] region 'region-a': bad raster class"), "failing mod card must show its bounded reason")
        local cardB = nodeById(regionModal, "auth_card_mod-b")
        assert(cardB ~= nil, "an unrelated authoring mod card must still render")
        assert(not anyContains(badgeTags(cardB), "statusFailed:danger"), "an unrelated mod must not show the Failed badge")
        assert(not anyContains(textEntries(cardB), "[bad-raster-class]"), "an unrelated mod must not show another mod's reason")
        local onlyCard = nodeById(regionModal, "region_failure_schema4-only")
        assert(onlyCard ~= nil, "a schema-4-only failure must render its own region_failure_<modId> card")
        assert(anyContains(badgeTags(onlyCard), "statusFailed:danger"), "schema-4-only failure card needs the danger Failed badge")
        assert(anyContains(textEntries(onlyCard), "[invalid-manifest] region 'region-b': missing field"), "schema-4-only failure card must show its bounded reason")

        -- Clean snapshot (region fixed / mod removed): failure cards, badge and reasons disappear;
        -- the remaining normal mod card still renders.
        regionSnapshot = {
            nativeMods = {},
            devUiMods = {},
            baseReady = true,
            authoringMods = {
                { id = "mod-b", name = "Mod B", version = "1.0.0", author = "t", state = "active", canEnable = false, canDisable = true },
            },
            regionFailures = {},
        }
        regionModsUi.refresh()
        regionModal = regionModalNode()
        assert(regionModal ~= nil, "mods modal must still render on a clean snapshot")
        assert(nodeById(regionModal, "region_failure_schema4-only") == nil, "a clean snapshot must not render a failure card")
        assert(nodeById(regionModal, "auth_card_mod-a") == nil, "a clean snapshot must not keep the removed failing mod card")
        assert(nodeById(regionModal, "auth_card_mod-b") ~= nil, "a clean snapshot keeps the normal mod card")
        assert(not anyContains(badgeTags(regionModal), "statusFailed:danger"), "a clean snapshot must not render the Failed badge")
        assert(not anyContains(textEntries(regionModal), "[bad-raster-class]"), "a clean snapshot must not keep old failure text")
        assert(not anyContains(textEntries(regionModal), "[invalid-manifest]"), "a clean snapshot must not keep old schema-4-only failure text")
        regionModsUi.stop()

        -- Regression: a failed city load surfaces a concrete alert modal (reason,
        -- code, hint, refusal detail, ids) from the loader's `loadFailure` DTO instead of the generic
        -- retail text; Dismiss hides it, a newer failure re-opens it, and a successful load stays quiet.
        local loadCommitted = nil
        local loadEvents = {}
        local loadSnapshot = { nativeMods = {}, devUiMods = {}, authoringMods = {}, baseReady = true, regionFailures = {} }
        local loadHost = {
            ui = {
                observeViews = function() return { phase = "main.menu", locale = "en-us", views = { "main.menu" } } end,
                commitPatches = function(_rev, list) loadCommitted = list end,
                pollEvents = function()
                    local events = loadEvents
                    loadEvents = {}
                    return events
                end,
            },
            mods = {
                list = function() return loadSnapshot end,
            },
            i18n = {
                resolve = function(_modId, key)
                    local strings = {
                        statusFailed = "FAILED",
                        loadFailureTitle = "City load failed",
                        loadFailureReasonPrefix = "Reason: ",
                        loadFailureCodePrefix = "Code: ",
                        loadFailureLogHint = "Full details are in the Simoder region-load log and the MCP regionLoadDiagnostics ring.",
                        loadFailureDismiss = "Dismiss",
                    }
                    return strings[key]
                end,
            },
        }
        local loadUiMgr = UiManager.create(loadHost)
        local loadModsUi = ModsUi.create(loadHost, loadUiMgr)
        local function loadFailurePatch()
            for _, p in ipairs(loadCommitted or {}) do
                if p.patchId == "simoder.base.load-failure-modal" then return p end
            end
            return nil
        end
        -- Quiet on success/Vanilla: no loadFailure in the snapshot -> no alert patch.
        loadModsUi.refresh()
        assert(loadFailurePatch() == nil, "a successful/vanilla load must not show a load-failure alert")

        loadSnapshot = {
            nativeMods = {}, devUiMods = {}, authoringMods = {}, baseReady = true,
            regionFailures = {},
            loadFailure = {
                sequence = 7, reason = "unknown-state-environment", code = "102", messageId = 10014,
                hint = "no registered profile or region alias owns this state environment; enable the region mod that declares it or recreate the city in a current region slot",
                detail = "custom-size state under an unregistered environment; retail fallback refused because loading it under vanilla dimensions is unsafe",
                regionId = 42, cityUid = 1030, environment = "0xE11F2425",
            },
        }
        loadModsUi.refresh()
        local alertPatch = assert(loadFailurePatch(), "a failed load-result must register the concrete alert modal")
        assert(alertPatch.slot == "modal.overlay" and alertPatch.view == "*" and alertPatch.op == "replace_slot")
        local alertNode = alertPatch.node
        assert(alertNode.kind == "modal" and alertNode.id == "load_failure_modal")
        assert(alertNode.label == "City load failed", "alert modal must carry the localized title")
        assert(alertNode.action == "dismiss_load_failure", "closing the alert modal must dismiss the failure")
        local alertTexts = textEntries(alertNode)
        local alertBody = table.concat(alertTexts, " ")
        assert(anyContains(alertTexts, "Reason: unknown-state-environment"), "alert must name the concrete reason: " .. alertBody)
        assert(anyContains(alertTexts, "Code: 102"), "alert must show the telemetry code: " .. alertBody)
        assert(anyContains(alertTexts, "10014"), "alert must show the retail message id: " .. alertBody)
        assert(anyContains(alertTexts, "no registered profile or region alias owns this state environment"), "alert must show the concrete hint: " .. alertBody)
        assert(anyContains(alertTexts, "custom-size state under an unregistered environment"), "alert must show the refusal detail: " .. alertBody)
        assert(anyContains(alertTexts, "region=42"), "alert must show the region id: " .. alertBody)
        assert(anyContains(alertTexts, "city=1030"), "alert must show the city uid: " .. alertBody)
        assert(anyContains(alertTexts, "env=0xE11F2425"), "alert must show the environment: " .. alertBody)
        assert(not anyContains(alertTexts, "Unable to load the city at this time"), "alert must not be the generic retail text")
        local alertFooter = alertNode.children[#alertNode.children]
        assert(alertFooter.tone == "footer" and alertFooter.children[1].id == "load_failure_dismiss", "alert modal needs the Dismiss footer button")

        -- Dismiss hides the alert; the same dismissed failure stays hidden on later ticks.
        loadEvents = { { patchId = "simoder.base.load-failure-modal", action = "dismiss_load_failure" } }
        loadModsUi.tick()
        assert(loadFailurePatch() == nil, "dismissing the load-failure alert must remove the modal patch")
        loadModsUi.tick()
        assert(loadFailurePatch() == nil, "a dismissed failure must stay hidden")

        -- A newer failed load (new sequence) re-opens the alert with its own concrete reason.
        loadSnapshot = {
            nativeMods = {}, devUiMods = {}, authoringMods = {}, baseReady = true,
            regionFailures = {},
            loadFailure = {
                sequence = 8, reason = "unattributed", code = "102", messageId = 10014,
                hint = "the engine refused the city load and Simoder observed no concrete cause in state",
                regionId = 42,
            },
        }
        loadModsUi.refresh()
        alertPatch = assert(loadFailurePatch(), "a newer failed load must re-open the alert")
        alertTexts = textEntries(alertPatch.node)
        assert(anyContains(alertTexts, "Reason: unattributed"), "the newer alert must name its own reason")
        assert(not anyContains(alertTexts, "region=42 city=1030"), "absent ids must not be invented")

        -- Recovery: a successful load clears the DTO and the alert patch disappears.
        loadSnapshot = { nativeMods = {}, devUiMods = {}, authoringMods = {}, baseReady = true, regionFailures = {} }
        loadModsUi.refresh()
        assert(loadFailurePatch() == nil, "a successful load must clear the load-failure alert")
        loadModsUi.stop()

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

        -- MCP consent state machine + in-game modal. Each scenario gets a fresh service,
        -- synthetic host clock/log and a real UiManager so patch registration and receipts are checked.
        local function newConsent(initialPhase)
            local fx = {
                phase = initialPhase or "main.menu",
                committed = nil,
                logs = {},
                clock = 1000,
            }
            fx.host = {
                ui = {
                    observeViews = function()
                        return { phase = fx.phase, locale = "en-us", views = { fx.phase } }
                    end,
                    commitPatches = function(_rev, list) fx.committed = list end,
                    pollEvents = function() return {} end,
                },
                mods = {
                    list = function()
                        return { nativeMods = {}, devUiMods = {}, authoringMods = {}, baseReady = true }
                    end,
                    getRegionMods = function() return {} end,
                },
                i18n = { resolve = function(_mod, _key) return nil end },
            }
            fx.ui = UiManager.create(fx.host)
            fx.consent = Consent.create(fx.host, fx.ui, nil, nil, {
                now = function() return fx.clock end,
                log = function(line) table.insert(fx.logs, line) end,
            })
            fx.modal = function()
                for _, patch in ipairs(fx.committed or {}) do
                    if patch.patchId == "simoder.base.consent-modal" then return patch end
                end
                return nil
            end
            fx.hasLog = function(fragment)
                for _, line in ipairs(fx.logs) do
                    if string.find(line, fragment, 1, true) then return true end
                end
                return false
            end
            return fx
        end
        local loadSpec = {
            action = "load", regionId = 6, cityId = 34, cityUid = 1026,
            regionName = "Riverbend", cityName = "East Shore",
            requester = "MCP", reason = "outside configured scope",
        }

        -- Happy path: pending modal -> Allow -> one-shot consume; duplicate request is busy.
        do
            local fx = newConsent("main.menu")
            local id, err = fx.consent.request(loadSpec)
            assert(type(id) == "string" and err == nil, "consent request must open a prompt")
            local rec = assert(fx.consent.status(id))
            assert(rec.state == "pending" and rec.scope == "none" and rec.consentId == id)
            assert(rec.regionName == "Riverbend" and rec.cityName == "East Shore")
            local modal = assert(fx.modal(), "consent modal patch must be registered")
            assert(modal.node.kind == "modal")
            assert(modal.node.action == "consent_deny:" .. id)
            assert(string.find(modal.node.label, "MCP", 1, true) ~= nil)
            local texts = {}
            for _, child in ipairs(modal.node.children) do
                if child.kind == "text" then table.insert(texts, child.text) end
            end
            local bodyText = table.concat(texts, " ")
            assert(string.find(bodyText, "Riverbend", 1, true) ~= nil)
            assert(string.find(bodyText, "East Shore", 1, true) ~= nil)
            assert(string.find(bodyText, "Requested by: MCP", 1, true) ~= nil)
            local footer = modal.node.children[#modal.node.children]
            assert(footer.tone == "footer" and #footer.children == 3)
            local busyId, busyErr = fx.consent.request(loadSpec)
            assert(busyId == nil and busyErr == "consent-busy")
            assert(fx.consent.handleEvent({ action = "consent_allow:" .. id }) == true)
            assert(fx.consent.status(id).state == "allowed")
            assert(fx.modal() == nil, "modal closes once decided")
            local grant, gerr = fx.consent.consume(id, { action = "load", regionId = 6, cityId = 34, cityUid = 1026 })
            assert(grant ~= nil and gerr == nil and grant.consentId == id and grant.scope == "city")
            assert(fx.consent.status(id).state == "consumed")
            local again, againErr = fx.consent.consume(id, { action = "load", regionId = 6, cityId = 34, cityUid = 1026 })
            assert(again == nil and string.find(againErr, "not-allowed", 1, true) ~= nil, "grant is one-shot")
            assert(fx.hasLog("mcp-consent id=" .. id .. " action=load city=6/34/1026 decision=allow reason=user-allow scope=city"))
            fx.consent.stop()
        end

        -- Deny path.
        do
            local fx = newConsent("main.menu")
            local id = assert(fx.consent.request(loadSpec))
            assert(fx.consent.handleEvent({ action = "consent_deny:" .. id }) == true)
            local rec = assert(fx.consent.status(id))
            assert(rec.state == "denied" and rec.decisionReason == "user-deny")
            assert(fx.consent.consume(id, { action = "load", regionId = 6, cityId = 34, cityUid = 1026 }) == nil)
            assert(fx.hasLog("decision=deny reason=user-deny"))
            assert(fx.modal() == nil)
            fx.consent.stop()
        end

        -- Wrong-city consume is a mismatch, revokes the grant, and never hands out a permit.
        do
            local fx = newConsent("main.menu")
            local id = assert(fx.consent.request(loadSpec))
            assert(fx.consent.resolve(id, "allow") == true)
            local grant, gerr = fx.consent.consume(id, { action = "load", regionId = 6, cityId = 34, cityUid = 1027 })
            assert(grant == nil and gerr == "grant-mismatch")
            assert(fx.consent.status(id).state == "revoked")
            assert(fx.hasLog("reason=grant-mismatch"))
            fx.consent.stop()
        end

        -- Timeout: no decision within the deadline is a denial, at 120 s by default.
        do
            local fx = newConsent("main.menu")
            local id = assert(fx.consent.request(loadSpec))
            fx.clock += 119
            assert(fx.consent.status(id).state == "pending", "must not time out before the deadline")
            fx.clock += 1
            local rec = assert(fx.consent.status(id))
            assert(rec.state == "timeout" and rec.decisionReason == "timeout")
            assert(fx.consent.consume(id, { action = "load", regionId = 6, cityId = 34, cityUid = 1026 }) == nil)
            assert(fx.hasLog("decision=deny reason=timeout"))
            assert(fx.modal() == nil)
            fx.consent.stop()
        end

        -- Phase rules: load only on the main menu, save only in a city view; return-to-menu revokes.
        do
            local fx = newConsent("loading")
            local id, err = fx.consent.request(loadSpec)
            assert(id == nil and err == "phase-not-allowed")
            assert(fx.hasLog("decision=deny reason=phase-not-allowed"))
            assert(fx.modal() == nil)
            fx.phase = "main.menu"
            local saveId, saveErr = fx.consent.request({
                action = "save", regionId = 6, cityId = 34, cityUid = 1026,
                regionName = "Riverbend", cityName = "East Shore",
            })
            assert(saveId == nil and saveErr == "phase-not-allowed")
            fx.phase = "ingame.hud"
            fx.consent.tick()
            local pendingId = assert(fx.consent.request({
                action = "save", regionId = 6, cityId = 34, cityUid = 1026,
                regionName = "Riverbend", cityName = "East Shore",
            }))
            assert(fx.modal() ~= nil)
            fx.phase = "main.menu"
            fx.consent.tick()
            local rec = assert(fx.consent.status(pendingId))
            assert(rec.state == "revoked" and rec.revokedReason == "return-to-menu")
            assert(fx.hasLog("reason=return-to-menu"))
            assert(fx.modal() == nil)
            fx.consent.stop()
        end

        -- Region-session grant: auto-allows the same action in the same region; other regions
        -- still prompt; a same-region city change keeps it, a different region revokes it.
        do
            local fx = newConsent("main.menu")
            local id = assert(fx.consent.request(loadSpec))
            assert(fx.consent.resolve(id, "allow-region") == true)
            assert(fx.consent.status(id).scope == "region-session")
            assert(fx.hasLog("decision=allow reason=user-allow-region scope=region-session"))
            assert(fx.consent.consume(id, { action = "load", regionId = 6, cityId = 34, cityUid = 1026 }) ~= nil)
            fx.consent.observeContext({ phase = "main.menu", regionId = 6, cityUid = 1026 })
            local autoId = assert(fx.consent.request({
                action = "load", regionId = 6, cityId = 35, cityUid = 1027,
                regionName = "Riverbend", cityName = "West Shore", requester = "DevTools",
            }))
            local autoRec = assert(fx.consent.status(autoId))
            assert(autoRec.state == "allowed" and autoRec.scope == "region-session")
            assert(autoRec.decisionReason == "region-session" and autoRec.requester == "DevTools")
            assert(fx.modal() == nil, "auto-allow must not reopen the modal")
            assert(fx.consent.consume(autoId, { action = "load", regionId = 6, cityId = 35, cityUid = 1027 }) ~= nil)
            local otherId = assert(fx.consent.request({
                action = "load", regionId = 7, cityId = 40, cityUid = 2000,
                regionName = "Cape Trinity", cityName = "Norwich Hills",
            }))
            assert(fx.consent.status(otherId).state == "pending")
            assert(fx.consent.resolve(otherId, "deny") == true)
            -- same-region city change keeps the region grant
            fx.consent.observeContext({ phase = "main.menu", regionId = 6, cityUid = 1027 })
            local sameRegionId = assert(fx.consent.request({
                action = "load", regionId = 6, cityId = 36, cityUid = 1028,
                regionName = "Riverbend", cityName = "North Shore",
            }))
            assert(fx.consent.status(sameRegionId).state == "allowed")
            assert(fx.consent.consume(sameRegionId, { action = "load", regionId = 6, cityId = 36, cityUid = 1028 }) ~= nil)
            -- different region revokes the region-session grant
            fx.consent.observeContext({ phase = "main.menu", regionId = 7, cityUid = 2000 })
            assert(fx.hasLog("reason=region-changed"))
            local afterRegionId = assert(fx.consent.request({
                action = "load", regionId = 6, cityId = 37, cityUid = 1029,
                regionName = "Riverbend", cityName = "South Shore",
            }))
            assert(fx.consent.status(afterRegionId).state == "pending")
            fx.consent.stop()
        end

        -- City change revokes allowed city grants; mod reload revokes pending/allowed grants.
        do
            local fx = newConsent("ingame.hud")
            fx.consent.tick()
            local saveSpec = {
                action = "save", regionId = 6, cityId = 34, cityUid = 1026,
                regionName = "Riverbend", cityName = "East Shore",
            }
            local id = assert(fx.consent.request(saveSpec))
            assert(fx.consent.resolve(id, "allow") == true)
            fx.consent.observeContext({ phase = "ingame.hud", regionId = 6, cityUid = 1026 })
            fx.consent.observeContext({ phase = "ingame.hud", regionId = 6, cityUid = 1027 })
            local rec = assert(fx.consent.status(id))
            assert(rec.state == "revoked" and rec.revokedReason == "city-changed")
            assert(fx.hasLog("reason=city-changed"))
            assert(fx.consent.consume(id, { action = "save", regionId = 6, cityId = 34, cityUid = 1026 }) == nil)
            local pendingId = assert(fx.consent.request(saveSpec))
            fx.consent.stop()
            assert(fx.hasLog("reason=mod-reload"))
            local stoppedRec, stoppedStatusErr = fx.consent.status(pendingId)
            assert(stoppedRec == nil and stoppedStatusErr == "base-stopped")
            local stoppedId, stoppedErr = fx.consent.request(saveSpec)
            assert(stoppedId == nil and stoppedErr == "base-stopped")
        end

        -- Input validation is deny-by-default and leaves no pending prompt.
        do
            local fx = newConsent("main.menu")
            local invalid = {
                { action = "delete", regionId = 6, cityId = 34, cityUid = 1026, regionName = "R", cityName = "C" },
                { action = "load", regionId = 0, cityId = 34, cityUid = 1026, regionName = "R", cityName = "C" },
                { action = "load", regionId = 6, cityId = 34, cityUid = 1026, regionName = "", cityName = "C" },
                { action = "load", regionId = 6, cityId = 34, cityUid = 1026, regionName = "<b>R</b>", cityName = "C" },
                { action = "load", regionId = 6, cityId = 34, cityUid = 1026, regionName = "R", cityName = "C", requester = "MCP-Evil" },
                { action = "load", regionId = 6, cityId = 34, cityUid = 1026, regionName = "R", cityName = "C", timeoutSeconds = 5 },
                { action = "load", regionId = 6, cityId = 34, cityUid = 1026, regionName = "R", cityName = "C", timeoutSeconds = 601 },
            }
            for _, bad in ipairs(invalid) do
                local id, err = fx.consent.request(bad)
                assert(id == nil and err == "invalid-spec", "invalid spec must be rejected")
            end
            assert(fx.modal() == nil)
            fx.consent.stop()
        end

        -- ModsUi seam: request/status/consume/revoke/observeContext + per-tick timeout.
        do
            local fx = newConsent("main.menu")
            local modsUiWithConsent = ModsUi.create(fx.host, fx.ui, nil, nil, nil, nil, fx.consent)
            local id = assert(modsUiWithConsent.requestConsent(loadSpec))
            assert(modsUiWithConsent.consentStatus(id).state == "pending")
            modsUiWithConsent.revokeConsents("operator-cancel")
            assert(modsUiWithConsent.consentStatus(id).state == "revoked")
            local timeoutId = assert(modsUiWithConsent.requestConsent(loadSpec))
            fx.clock += 121
            modsUiWithConsent.tick()
            assert(modsUiWithConsent.consentStatus(timeoutId).state == "timeout")
            assert(modsUiWithConsent.observeConsentContext({ phase = "main.menu", regionId = 6, cityUid = 1026 }) == true)
            modsUiWithConsent.stop()
            fx.consent.stop()
        end
    end,
}
