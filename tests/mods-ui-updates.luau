--[[ @summary Exercise Mods UI update cards, manual update modal, release notes and install feedback. ]]
local AutoUpdater = require("./services/auto-updater")
local ModsUi = require("./services/mods-ui")
local UiManager = require("./services/ui-manager")

--[[ @summary Recursively collect UI nodes matching a predicate. @param node Root node. @param predicate Match test. @param out Optional accumulator. @return Matching nodes. ]]
local function walkNodes(node, predicate, out)
    out = out or {}
    if type(node) ~= "table" then return out end
    if predicate(node) then table.insert(out, node) end
    for _, child in ipairs(node.children or {}) do walkNodes(child, predicate, out) end
    return out
end

--[[ @summary Find one UI node by id below a root. @param root Root node. @param id Node id. @return First matching node or nil. ]]
local function nodeById(root, id)
    local matches = walkNodes(root, function(node) return node.id == id end)
    return matches[1]
end

--[[ @summary Assert a UI subtree contains a literal text or label. @param root Root node. @param needle Literal needle. @return True when present. ]]
local function hasText(root, needle)
    local matches = walkNodes(root, function(node)
        local value = node.text or node.label
        return type(value) == "string" and string.find(value, needle, 1, true) ~= nil
    end)
    return #matches > 0
end

--[[ @summary Assert one card subtree contains a badge label. @param root Modal root. @param cardId Card node id. @param badge Badge label. ]]
local function assertCardBadge(root, cardId, badge)
    local card = nodeById(root, cardId)
    assert(card ~= nil, cardId .. " must render")
    local found = walkNodes(card, function(node)
        return node.kind == "badge" and node.label == badge
    end)
    assert(#found > 0, cardId .. " must show badge " .. badge)
end

--[[ @summary Assert one card subtree has no node with the given action. @param root Modal root. @param cardId Card node id. @param action Action id. ]]
local function assertCardLacksAction(root, cardId, action)
    local card = nodeById(root, cardId)
    assert(card ~= nil, cardId .. " must render")
    local found = walkNodes(card, function(node) return node.action == action end)
    assert(#found == 0, cardId .. " must not expose action " .. action)
end

--[[ @summary Verify Mods UI update cards, manual modal, release notes and install/feedback actions. ]]
local function testModsUiUpdates()
    local EN = {
        modalTitle = "Simoder Mods", updateBadge = "UPDATE AVAILABLE", updateAction = "Update",
        manualAction = "Install Manually", manualModalTitle = "Manual Update Required",
        manualInstructions = "Manual install instructions.", openDownloadPage = "Open Download Page",
        baseRequiredBadge = "CORE REQUIRED", refreshLabel = "Refresh", triggerLabel = "Mods",
        regionTriggerLabel = "Region Mods", tabNative = "Native DLLs", tabMods = "Installed Mods",
        tabKeybinds = "KeyBinds", tabDevelopment = "Development", closeLabel = "Close",
    }
    local modsState = {
        { id = "demo.auto", name = "Auto Mod", version = "1.0.0", author = "t", state = "active", canEnable = false, canDisable = true, update = { repository = "SimCity13-Modders/Demo", channel = "release" } },
        { id = "demo.fail", name = "Fail Mod", version = "2.0.0", author = "t", state = "active", canEnable = false, canDisable = true, update = { repository = "SimCity13-Modders/Fail", channel = "release" } },
        { id = "demo.manual", name = "Manual Mod", version = "2.0.0", author = "t", state = "active", canEnable = false, canDisable = true, repository = "SimCity13-Modders/Manual" },
        { id = "demo.commit", name = "Commit Mod", version = "aaaaaaa", author = "t", state = "active", canEnable = false, canDisable = true, update = { repository = "SimCity13-Modders/Commit", channel = "commit" } },
        { id = "demo.plain", name = "Plain Mod", version = "1.0.0", author = "t", state = "active", canEnable = false, canDisable = true },
    }
    local checks = {}
    local installs = {}
    local opened = {}
    local committed = {}
    local events = {}
    local host = {
        ui = {
            observeViews = function() return { phase = "launcher.menu", locale = "en-us", views = { "launcher.menu" } } end,
            commitPatches = function(_rev, list) committed = list end,
            pollEvents = function()
                local batch = events
                events = {}
                return batch
            end,
            listGameLayouts = function() return {} end,
        },
        mods = {
            list = function()
                return { nativeMods = {}, devUiMods = {}, authoringMods = modsState, baseReady = true, regionFailures = {} }
            end,
            refresh = function() return { ok = true } end,
        },
        keybinds = { list = function() return {} end },
        i18n = { locale = function() return "en-us" end, resolve = function(_, key) return EN[key] or tostring(key) end },
        updates = {
            check = function(providerName, modId, repository, channel, currentVersion)
                table.insert(checks, { providerName = providerName, modId = modId, repository = repository, channel = channel, currentVersion = currentVersion })
                if modId == "simoder.base" then
                    return { ok = true, provider = providerName, modId = modId, repository = repository, channel = channel,
                        hasUpdate = true, currentVersion = currentVersion, latestVersion = "0.4.1",
                        releaseNotes = "Base release notes", htmlUrl = "https://github.com/SimCity13-Modders/Simoder-Base/releases/tag/v0.4.1",
                        installable = true, planId = "plan-base" }
                elseif modId == "simoder" then
                    return { ok = true, provider = providerName, modId = modId, repository = repository, channel = channel,
                        hasUpdate = false, currentVersion = currentVersion, latestVersion = currentVersion, installable = false }
                elseif modId == "demo.auto" then
                    return { ok = true, provider = providerName, modId = modId, repository = repository, channel = channel,
                        hasUpdate = true, currentVersion = currentVersion, latestVersion = "2.0.0",
                        releaseNotes = "Auto release notes", htmlUrl = "https://github.com/SimCity13-Modders/Demo/releases/tag/v2.0.0",
                        installable = true, planId = "plan-auto" }
                elseif modId == "demo.fail" then
                    return { ok = true, provider = providerName, modId = modId, repository = repository, channel = channel,
                        hasUpdate = true, currentVersion = currentVersion, latestVersion = "2.0.1",
                        releaseNotes = "Fail release notes", htmlUrl = "https://github.com/SimCity13-Modders/Fail/releases/tag/v2.0.1",
                        installable = true, planId = "plan-fail" }
                elseif modId == "demo.manual" then
                    return { ok = true, provider = providerName, modId = modId, repository = repository, channel = channel,
                        hasUpdate = true, currentVersion = currentVersion, latestVersion = "2.1.0",
                        releaseNotes = "Poprawki: zażółć gęślą jaźń 😀",
                        htmlUrl = "https://github.com/SimCity13-Modders/Manual/releases/tag/v2.1.0",
                        installable = false, installError = "No trusted SHA-256 digest for the release asset" }
                elseif modId == "demo.commit" then
                    return { ok = true, provider = providerName, modId = modId, repository = repository, channel = channel,
                        hasUpdate = true, currentVersion = currentVersion, latestVersion = "bbbbbbb",
                        releaseNotes = "Latest commit: bbbbbbb",
                        installable = false, installError = "Commit updates are check-only" }
                end
                return { ok = true, provider = providerName, modId = modId, repository = repository, channel = channel,
                    hasUpdate = false, currentVersion = currentVersion, latestVersion = currentVersion, installable = false }
            end,
            install = function(planId)
                table.insert(installs, planId)
                if planId == "plan-auto" then
                    for _, mod in ipairs(modsState) do
                        if mod.id == "demo.auto" then mod.version = "2.0.0" end
                    end
                    return { ok = true, modId = "demo.auto", version = "2.0.0", target = "mods/demo.auto" }
                elseif planId == "plan-fail" then
                    return { ok = false, error = "SHA-256 mismatch" }
                elseif planId == "plan-base" then
                    return { ok = true, modId = "simoder.base", version = "0.4.1", target = "mods/simoder.base" }
                end
                return { ok = false, error = "unknown plan" }
            end,
        },
        system = { openUrl = function(url) table.insert(opened, url) end },
    }
    local autoUpdater = AutoUpdater.create(host)
    local uiMgr = UiManager.create(host)
    local modsUi = ModsUi.create(host, uiMgr, autoUpdater)
    local function modalNode()
        for _, patch in ipairs(committed or {}) do
            if patch.patchId == "simoder.base.mods-modal" then return patch.node end
        end
        return nil
    end
    local function dispatch(eventList)
        events = eventList
        modsUi.tick()
    end

    modsUi.openModal()
    assert(modalNode() ~= nil and modalNode().id == "mods_modal_root", "mods modal must open")
    assert(#checks == 0 and #installs == 0, "opening Mods must not run update transport")
    dispatch({ { patchId = "simoder.base.mods-modal", action = "refresh_mods", targetId = "mods_refresh" } })
    assert(#checks == 6, "Refresh must check Base, core and four update-aware mods; got " .. tostring(#checks))
    local commitCheck = nil
    for _, call in ipairs(checks) do
        if call.modId == "demo.commit" then commitCheck = call end
    end
    assert(commitCheck ~= nil and commitCheck.channel == "commit", "Refresh must pass commit channel metadata")
    assert(#installs == 0, "checking must never install")

    local modal = assert(modalNode())
    assert(modal.id == "mods_modal_root")
    assertCardBadge(modal, "auth_card_simoder.base", "UPDATE AVAILABLE")
    assert(hasText(modal, "-> v0.4.1"), "Base update card must show the latest version")
    local baseButton = assert(nodeById(modal, "exec_update_simoder.base"))
    assert(baseButton.action == "exec_update" and baseButton.label == "Update")
    assertCardBadge(modal, "auth_card_demo.auto", "UPDATE AVAILABLE")
    assert(hasText(modal, "-> v2.0.0"), "installable mod update card must show the latest version")
    local autoButton = assert(nodeById(modal, "exec_update_demo.auto"))
    assert(autoButton.action == "exec_update" and autoButton.label == "Update")
    local failButton = assert(nodeById(modal, "exec_update_demo.fail"))
    assert(failButton.action == "exec_update")
    assertCardBadge(modal, "auth_card_demo.manual", "UPDATE AVAILABLE")
    assert(hasText(modal, "-> v2.1.0"), "manual update card must show the latest version")
    local manualButton = assert(nodeById(modal, "manual_update_demo.manual"))
    assert(manualButton.action == "open_manual_modal" and manualButton.label == "Install Manually")
    assertCardLacksAction(modal, "auth_card_demo.manual", "exec_update")
    local commitButton = assert(nodeById(modal, "manual_update_demo.commit"))
    assert(commitButton.action == "open_manual_modal" and commitButton.label == "Install Manually")
    assertCardLacksAction(modal, "auth_card_demo.commit", "exec_update")
    assertCardBadge(modal, "auth_card_demo.plain", "ACTIVE")
    local scroll = assert(nodeById(modal, "mods_authoring_scroll"))
    local cardOrder = {}
    for _, child in ipairs(scroll.children or {}) do table.insert(cardOrder, child.id) end
    assert(cardOrder[1] == "auth_card_simoder.base" and cardOrder[#cardOrder] == "auth_card_demo.plain",
        "update cards must sort before regular mod cards: " .. table.concat(cardOrder, ","))

    -- Non-installable manual modal shows release notes and opens the host htmlUrl via host.system.openUrl.
    dispatch({ { patchId = "simoder.base.mods-modal", action = "open_manual_modal", targetId = "manual_update_demo.manual" } })
    local manualModal = assert(modalNode())
    assert(manualModal.id == "manual_update_modal" and manualModal.label == "Manual Update Required")
    assert(hasText(manualModal, "Target Component: demo.manual"))
    assert(hasText(manualModal, "Latest Version: 2.1.0"))
    assert(hasText(manualModal, "Install note: No trusted SHA-256 digest for the release asset"))
    assert(hasText(manualModal, "Release Notes: Poprawki: zażółć gęślą jaźń 😀"), "manual modal must show unicode release notes")
    assert(hasText(manualModal, "URL: https://github.com/SimCity13-Modders/Manual/releases/tag/v2.1.0"))
    local openButton = assert(nodeById(manualModal, "open_browser_btn"))
    assert(openButton.action == "open_manual_url" and openButton.label == "Open Download Page")
    dispatch({ { patchId = "simoder.base.mods-modal", action = "open_manual_url" } })
    assert(#opened == 1 and opened[1] == "https://github.com/SimCity13-Modders/Manual/releases/tag/v2.1.0",
        "manual URL must open through host.system.openUrl")
    assert(#installs == 0, "manual update must never install")
    dispatch({ { patchId = "simoder.base.mods-modal", action = "close_manual_modal" } })
    assert(modalNode() ~= nil and modalNode().id == "mods_modal_root", "closing manual modal returns to Mods")

    -- Commit check-only manual modal falls back to the repository link when host htmlUrl is absent.
    dispatch({ { patchId = "simoder.base.mods-modal", action = "open_manual_modal", targetId = "manual_update_demo.commit" } })
    local commitModal = assert(modalNode())
    assert(commitModal.id == "manual_update_modal")
    assert(hasText(commitModal, "Install note: Commit updates are check-only"))
    assert(hasText(commitModal, "Release Notes: Latest commit: bbbbbbb"))
    assert(hasText(commitModal, "URL: https://github.com/SimCity13-Modders/Commit"), "missing htmlUrl must fall back to the repository")
    dispatch({ { patchId = "simoder.base.mods-modal", action = "open_manual_url" } })
    assert(#opened == 2 and opened[2] == "https://github.com/SimCity13-Modders/Commit")
    dispatch({ { patchId = "simoder.base.mods-modal", action = "close_manual_modal" } })

    -- A failed host install reports the error and keeps the update actionable.
    dispatch({ { patchId = "simoder.base.mods-modal", action = "exec_update", targetId = "exec_update_demo.fail" } })
    assert(#installs == 1 and installs[1] == "plan-fail")
    local failedModal = assert(modalNode())
    assert(failedModal.id == "mods_modal_root")
    assert(hasText(failedModal, "Update failed: SHA-256 mismatch"), "failed install must report the host error")
    assert(nodeById(failedModal, "exec_update_demo.fail") ~= nil, "failed update must remain actionable")

    -- A successful install reports the version, refreshes the snapshot and clears the update card.
    dispatch({ { patchId = "simoder.base.mods-modal", action = "exec_update", targetId = "exec_update_demo.auto" } })
    assert(#installs == 2 and installs[2] == "plan-auto")
    local updatedModal = assert(modalNode())
    assert(updatedModal.id == "mods_modal_root")
    assert(hasText(updatedModal, "Successfully updated demo.auto to v2.0.0. Reload or restart to apply."),
        "successful install must report the installed version")
    local updatedCard = assert(nodeById(updatedModal, "auth_card_demo.auto"))
    assert(hasText(updatedCard, "Auto Mod v2.0.0"), "snapshot version must refresh after install")
    assertCardBadge(updatedModal, "auth_card_demo.auto", "ACTIVE")
    assertCardLacksAction(updatedModal, "auth_card_demo.auto", "exec_update")
    assert(nodeById(updatedModal, "exec_update_demo.auto") == nil, "updated mod must not offer a second install")
    assert(nodeById(updatedModal, "exec_update_demo.fail") ~= nil, "other updates must remain available")
    modsUi.stop()
end

--[[ @summary Verify the explicit manual path opens through host.system.openUrl when the updater helper is absent. ]]
local function testManualFallback()
    local opened = {}
    local committed = {}
    local events = {}
    local host = {
        ui = {
            observeViews = function() return { phase = "launcher.menu", locale = "en-us", views = { "launcher.menu" } } end,
            commitPatches = function(_rev, list) committed = list end,
            pollEvents = function()
                local batch = events
                events = {}
                return batch
            end,
            listGameLayouts = function() return {} end,
        },
        mods = { list = function()
            return { nativeMods = {}, devUiMods = {}, authoringMods = {}, baseReady = true, regionFailures = {} }
        end },
        keybinds = { list = function() return {} end },
        i18n = { resolve = function(_, key) return tostring(key) end },
        system = { openUrl = function(url) table.insert(opened, url) end },
    }
    local manualOnlyUpdater = {
        checkAll = function() end,
        countUpdates = function() return 0 end,
        getUpdate = function() return nil end,
    }
    local uiMgr = UiManager.create(host)
    local modsUi = ModsUi.create(host, uiMgr, manualOnlyUpdater)
    local function modalNode()
        for _, patch in ipairs(committed or {}) do
            if patch.patchId == "simoder.base.mods-modal" then return patch.node end
        end
        return nil
    end
    local function dispatch(eventList)
        events = eventList
        modsUi.tick()
    end
    modsUi.openModal()
    dispatch({ { patchId = "simoder.base.mods-modal", action = "open_manual_modal" } })
    local modal = assert(modalNode())
    assert(modal.id == "manual_update_modal", "explicit manual path must open the manual modal")
    assert(hasText(modal, "URL: https://github.com/SimCity13-Modders/Simoder"),
        "explicit manual path must fall back to the repository link")
    dispatch({ { patchId = "simoder.base.mods-modal", action = "open_manual_url" } })
    assert(#opened == 1 and opened[1] == "https://github.com/SimCity13-Modders/Simoder",
        "manual link must fall back to host.system.openUrl")
    modsUi.stop()
end

return {
    --[[ @summary Run Mods UI update regression tests. ]]
    onEnable = function()
        testModsUiUpdates()
        testManualFallback()
    end,
}
