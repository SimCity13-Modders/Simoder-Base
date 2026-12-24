--[[ @summary Exercise provider normalization and host-delegated auto-updater state. ]]
local Provider = require("./lib/updater/provider")
local GitHubProvider = require("./lib/updater/github-provider")
local AutoUpdater = require("./services/auto-updater")

--[[ @summary Assert a string contains a literal needle. @param text Source text. @param needle Expected text. @param label Failure description. ]]
local function assertContains(text, needle, label)
    assert(type(text) == "string" and string.find(text, needle, 1, true) ~= nil,
        tostring(label) .. ": expected " .. tostring(text) .. " to contain " .. tostring(needle))
end

--[[ @summary Verify the abstract Provider contract and GitHubProvider inheritance. ]]
local function testProviderContract()
    assert(type(Provider) == "table" and type(Provider.new) == "function" and type(Provider.check) == "function")
    local abstract = Provider.new("abstract")
    assert(type(abstract) == "table" and abstract.name == "abstract")
    local ok, err = pcall(function()
        return abstract:check({ id = "demo.mod", version = "1.0.0" }, {})
    end)
    assert(not ok, "abstract Provider:check must raise")
    assertContains(tostring(err), "not implemented", "abstract provider error")

    local providerMeta = getmetatable(GitHubProvider)
    assert(type(providerMeta) == "table" and type(providerMeta.__index) == "table",
        "GitHubProvider must inherit a base Provider table through __index")
    local baseProvider = providerMeta.__index
    assert(baseProvider ~= GitHubProvider and type(baseProvider.new) == "function" and type(baseProvider.check) == "function",
        "GitHubProvider.__index must be the abstract Provider module")
    local baseInstance = baseProvider.new("abstract")
    local baseOk, baseErr = pcall(function()
        return baseInstance:check({ id = "demo.mod", version = "1.0.0" }, {})
    end)
    assert(not baseOk and string.find(tostring(baseErr), "not implemented", 1, true) ~= nil,
        "inherited Provider:check must remain abstract")
    local github = GitHubProvider.new()
    assert(getmetatable(github) == GitHubProvider, "GitHubProvider.new must set the concrete metatable")
    assert(github.name == "github" and github.check == GitHubProvider.check)
    assert(GitHubProvider.check ~= Provider.check, "GitHubProvider must override check")
    assert(GitHubProvider.check ~= baseProvider.check, "GitHubProvider.check must not be the abstract check")
end

--[[ @summary Verify GitHubProvider request delegation and host result normalization. ]]
local function testProviderNormalization()
    local github = GitHubProvider.new()
    local calls = {}
    local host = {
        check = function(providerName, modId, repository, channel, currentVersion)
            table.insert(calls, {
                providerName = providerName, modId = modId, repository = repository,
                channel = channel, currentVersion = currentVersion,
            })
            return {
                ok = true, provider = "github", modId = modId, repository = repository,
                channel = channel, hasUpdate = true, currentVersion = currentVersion,
                latestVersion = "v1.1.0-żółć",
                releaseNotes = "Poprawki: zażółć gęślą jaźń 😀",
                htmlUrl = "https://github.com/SimCity13-Modders/Demo/releases/tag/v1.1.0",
                assetName = "demo-1.1.0.zip", assetSize = 12345,
                sha256 = string.rep("a", 64), installable = true, planId = "plan-demo-1",
            }
        end,
    }
    local desc = {
        id = "demo.mod", version = "1.0.0-é", provider = "github",
        repository = "SimCity13-Modders/Demo",
    }
    local result = github:check(desc, host)
    assert(#calls == 1, "provider must delegate exactly once")
    assert(calls[1].providerName == "github" and calls[1].modId == "demo.mod")
    assert(calls[1].repository == "SimCity13-Modders/Demo" and calls[1].channel == "release")
    assert(calls[1].currentVersion == "1.0.0-é", "unicode version must pass through unchanged")
    assert(result.modId == "demo.mod" and result.provider == "github")
    assert(result.repository == "SimCity13-Modders/Demo" and result.channel == "release")
    assert(result.hasUpdate == true and result.currentVersion == "1.0.0-é")
    assert(result.latestVersion == "1.1.0-żółć", "latest version must drop the release-tag v prefix and preserve unicode")
    assert(result.releaseNotes == "Poprawki: zażółć gęślą jaźń 😀", "unicode release notes must be preserved")
    assert(result.htmlUrl == "https://github.com/SimCity13-Modders/Demo/releases/tag/v1.1.0")
    assert(result.assetName == "demo-1.1.0.zip" and result.assetSize == 12345)
    assert(result.sha256 == string.rep("a", 64))
    assert(result.installable == true and result.planId == "plan-demo-1")
    assert(result.installError == nil and result.error == nil)

    -- Commit channel is check-only even if the host supplies a plan id; Base drops the plan.
    local commitChannel = nil
    local commit = github:check({
        id = "commit.mod", version = "2024abc", repository = "SimCity13-Modders/Commit", channel = "commit",
    }, {
        check = function(_, modId, repository, channel, currentVersion)
            commitChannel = channel
            return {
                ok = true, provider = "github", modId = modId, repository = repository, channel = "commit",
                hasUpdate = true, currentVersion = currentVersion, latestVersion = "bbbbbbb",
                releaseNotes = "Latest commit: bbbbbbb",
                htmlUrl = "https://github.com/SimCity13-Modders/Commit/commit/bbbbbbb",
                installable = false, installError = "Commit updates are check-only", planId = "must-not-survive",
            }
        end,
    })
    assert(commitChannel == "commit", "commit channel must be forwarded")
    assert(commit.channel == "commit" and commit.hasUpdate == true)
    assert(commit.installable == false and commit.planId == nil, "check-only commit results must not expose a plan")
    assert(commit.installError == "Commit updates are check-only" and commit.htmlUrl ~= nil)

    -- Core mod check-only result normalizes the install error and manual link.
    local core = github:check({ id = "simoder", version = "0.4.0", repository = "SimCity13-Modders/Simoder" }, {
        check = function(_, modId, repository, channel, currentVersion)
            return {
                ok = true, provider = "github", modId = modId, repository = repository, channel = channel,
                hasUpdate = true, currentVersion = currentVersion, latestVersion = "0.5.0",
                htmlUrl = "https://github.com/SimCity13-Modders/Simoder/releases/tag/v0.5.0",
                installable = false, installError = "Simoder core updates are host-managed",
            }
        end,
    })
    assert(core.installable == false and core.planId == nil and core.hasUpdate == true)
    assertContains(core.installError, "host-managed", "core install error")

    -- Missing repository never reaches the host.
    local callsBefore = #calls
    local missing = github:check({ id = "no.repo", version = "1.0.0" }, host)
    assert(#calls == callsBefore, "missing repository must not call host.updates.check")
    assert(missing.hasUpdate == false and missing.installable == false)
    assert(missing.currentVersion == "1.0.0" and missing.latestVersion == "1.0.0")
    assertContains(missing.error, "Missing repository", "missing repository error")

    -- Unavailable host capability and malformed host responses fail closed.
    local noHost = github:check({ id = "demo.mod", version = "1.0.0", repository = "SimCity13-Modders/Demo" }, nil)
    assert(noHost.hasUpdate == false and noHost.installable == false)
    assertContains(noHost.error, "Host update service unavailable", "unavailable host error")
    local failed = github:check({ id = "demo.mod", version = "1.0.0", repository = "SimCity13-Modders/Demo" }, {
        check = function()
            return { ok = false, error = "rate limited", provider = "github", modId = "demo.mod",
                repository = "SimCity13-Modders/Demo", channel = "release", hasUpdate = false,
                currentVersion = "1.0.0", latestVersion = "1.0.0" }
        end,
    })
    assert(failed.hasUpdate == false and failed.installable == false and failed.error == "rate limited")
    assert(failed.currentVersion == "1.0.0" and failed.latestVersion == "1.0.0")
    local thrown = github:check({ id = "demo.mod", version = "1.0.0", repository = "SimCity13-Modders/Demo" }, {
        check = function() error("check exploded") end,
    })
    assert(thrown.hasUpdate == false and thrown.installable == false)
    assertContains(thrown.error, "check exploded", "throwing host error")
    local malformed = github:check({ id = "demo.mod", version = "1.0.0", repository = "SimCity13-Modders/Demo" }, {
        check = function() return "not-a-table" end,
    })
    assert(malformed.hasUpdate == false and malformed.installable == false)
    assertContains(malformed.error, "Invalid host update response", "malformed response error")

    -- Minimal success fills required defaults and omits absent optional fields.
    local minimal = github:check({ id = "min.mod", version = "1.0.0", repository = "SimCity13-Modders/Min" }, {
        check = function(_, modId, repository, channel, currentVersion)
            return { ok = true, hasUpdate = false, installable = false, assetSize = "large", releaseNotes = 42 }
        end,
    })
    assert(minimal.modId == "min.mod" and minimal.provider == "github" and minimal.repository == "SimCity13-Modders/Min")
    assert(minimal.channel == "release" and minimal.hasUpdate == false and minimal.installable == false)
    assert(minimal.currentVersion == "1.0.0" and minimal.latestVersion == "1.0.0")
    assert(minimal.assetSize == nil and minimal.releaseNotes == nil and minimal.planId == nil)
end

--[[ @summary Verify provider registry, descriptor selection, state caching and install delegation. ]]
local function testAutoUpdaterDelegation()
    local checks = {}
    local installs = {}
    local opened = {}
    local failInstallAttempts = 0
    local responses = {
        ["simoder.base"] = {
            ok = true, provider = "github", modId = "simoder.base",
            repository = "SimCity13-Modders/Simoder-Base", channel = "release",
            hasUpdate = true, currentVersion = "0.4.0", latestVersion = "0.4.1",
            releaseNotes = "Base notes", htmlUrl = "https://github.com/SimCity13-Modders/Simoder-Base/releases/tag/v0.4.1",
            assetName = "simoder-base-0.4.1.zip", assetSize = 9000, sha256 = string.rep("b", 64),
            installable = true, planId = "plan-base",
        },
        ["simoder"] = {
            ok = true, provider = "github", modId = "simoder", repository = "SimCity13-Modders/Simoder",
            channel = "release", hasUpdate = true, currentVersion = "0.4.0", latestVersion = "0.5.0",
            releaseNotes = "Core notes", htmlUrl = "https://github.com/SimCity13-Modders/Simoder/releases/tag/v0.5.0",
            installable = false, installError = "Simoder core is check-only",
        },
        ["demo.mod"] = {
            ok = true, provider = "github", modId = "demo.mod", repository = "SimCity13-Modders/Demo",
            channel = "release", hasUpdate = true, currentVersion = "1.0.0", latestVersion = "1.1.0-żółć",
            releaseNotes = "Demo notes", htmlUrl = "https://github.com/SimCity13-Modders/Demo/releases/tag/v1.1.0",
            installable = true, planId = "plan-demo",
        },
        ["chan.mod"] = {
            ok = true, provider = "github", modId = "chan.mod", repository = "SimCity13-Modders/Chan",
            channel = "commit", hasUpdate = true, currentVersion = "aaaaaaa", latestVersion = "bbbbbbb",
            releaseNotes = "Latest commit: bbbbbbb", htmlUrl = "https://github.com/SimCity13-Modders/Chan/commit/bbbbbbb",
            installable = false, installError = "Commit updates are check-only",
        },
        ["fail.mod"] = {
            ok = true, provider = "github", modId = "fail.mod", repository = "SimCity13-Modders/Fail",
            channel = "release", hasUpdate = true, currentVersion = "2.0.0", latestVersion = "2.0.1",
            releaseNotes = "Fail notes", htmlUrl = "https://github.com/SimCity13-Modders/Fail/releases/tag/v2.0.1",
            installable = true, planId = "plan-fail",
        },
    }
    local host = {
        updates = {
            check = function(providerName, modId, repository, channel, currentVersion)
                table.insert(checks, {
                    providerName = providerName, modId = modId, repository = repository,
                    channel = channel, currentVersion = currentVersion,
                })
                local response = responses[modId]
                if response then return response end
                return {
                    ok = true, provider = providerName, modId = modId, repository = repository,
                    channel = channel, hasUpdate = false, currentVersion = currentVersion,
                    latestVersion = currentVersion, installable = false,
                }
            end,
            install = function(planId)
                table.insert(installs, planId)
                if planId == "plan-base" then
                    return { ok = true, modId = "simoder.base", version = "0.4.1", target = "mods/simoder.base" }
                elseif planId == "plan-demo" then
                    return { ok = true, modId = "demo.mod", version = "1.1.0-żółć", target = "mods/demo.mod" }
                elseif planId == "plan-fail" then
                    failInstallAttempts += 1
                    if failInstallAttempts == 1 then return { ok = false, error = "SHA-256 mismatch" } end
                    if failInstallAttempts == 2 then error("install exploded") end
                    return { ok = true, modId = "fail.mod", version = "2.0.1", target = "mods/fail.mod" }
                end
                return { ok = false, error = "unknown plan" }
            end,
        },
        system = { openUrl = function(url) table.insert(opened, url) end },
    }
    local updater = AutoUpdater.create(host)

    updater.checkAll({
        { id = "demo.mod", name = "Demo", version = "1.0.0", repository = "SimCity13-Modders/Demo" },
        { id = "chan.mod", name = "Chan", version = "aaaaaaa", update = {
            repository = "SimCity13-Modders/Chan", channel = "commit", provider = "github", branch = "main" } },
        { id = "fail.mod", name = "Fail", version = "2.0.0", update = {
            repository = "SimCity13-Modders/Fail", channel = "release", provider = "github" } },
        { id = "no.repo", version = "1.0.0" },
        { id = "simoder.base", version = "9.9.9", repository = "Evil/Repo" },
        { id = "core", version = "9.9.9", repository = "Evil/Repo" },
    })
    assert(#checks == 5, "Base, core and three update-aware mods must be checked; got " .. tostring(#checks))
    assert(checks[1].providerName == "github" and checks[1].modId == "simoder.base")
    assert(checks[1].repository == "SimCity13-Modders/Simoder-Base" and checks[1].channel == "release" and checks[1].currentVersion == "0.4.0")
    assert(checks[2].modId == "simoder" and checks[2].repository == "SimCity13-Modders/Simoder")
    assert(checks[2].channel == "release" and checks[2].currentVersion == "0.4.0")
    assert(checks[3].modId == "demo.mod" and checks[3].repository == "SimCity13-Modders/Demo")
    assert(checks[3].channel == "release" and checks[3].currentVersion == "1.0.0")
    assert(checks[4].modId == "chan.mod" and checks[4].repository == "SimCity13-Modders/Chan")
    assert(checks[4].channel == "commit" and checks[4].currentVersion == "aaaaaaa")
    assert(checks[5].modId == "fail.mod" and checks[5].channel == "release")

    local baseUpdate = assert(updater.getUpdate("simoder.base"))
    assert(baseUpdate.repository == "SimCity13-Modders/Simoder-Base" and baseUpdate.latestVersion == "0.4.1")
    assert(baseUpdate.installable == true and baseUpdate.planId == "plan-base")
    local coreUpdate = assert(updater.getUpdate("simoder"))
    assert(coreUpdate.repository == "SimCity13-Modders/Simoder" and coreUpdate.installable == false)
    assert(coreUpdate.installError == "Simoder core is check-only")
    local demoUpdate = assert(updater.getUpdate("demo.mod"))
    assert(demoUpdate.latestVersion == "1.1.0-żółć" and demoUpdate.planId == "plan-demo")
    local chanUpdate = assert(updater.getUpdate("chan.mod"))
    assert(chanUpdate.channel == "commit" and chanUpdate.installable == false)
    assert(updater.getUpdate("no.repo") == nil and updater.getUpdate("base") == nil and updater.getUpdate("core") == nil)
    assert(updater.hasAnyUpdate() == true and updater.countUpdates() == 5)

    -- Host install receives the stored plan id and clears cached update state on success.
    local ok, err, result = updater.performUpdate("demo.mod")
    assert(ok == true and err == nil, "installable update must succeed")
    assert(#installs == 1 and installs[1] == "plan-demo")
    assert(type(result) == "table" and result.modId == "demo.mod" and result.version == "1.1.0-żółć")
    local afterDemo = assert(updater.getUpdate("demo.mod"))
    assert(afterDemo.hasUpdate == false and afterDemo.currentVersion == "1.1.0-żółć" and afterDemo.latestVersion == "1.1.0-żółć")
    assert(afterDemo.planId == nil and afterDemo.installable == false and afterDemo.installError == nil)
    assert(updater.countUpdates() == 4 and updater.hasAnyUpdate() == true)
    local repeatOk, repeatErr = updater.performUpdate("demo.mod")
    assert(repeatOk == false and #installs == 1, "consumed updates must not install twice")
    assertContains(repeatErr, "No update available", "repeat update error")

    -- Check-only updates stay manual and never call host.updates.install.
    local coreOk, coreErr = updater.performUpdate("simoder")
    assert(coreOk == false and #installs == 1)
    assertContains(coreErr, "Simoder core is check-only", "check-only core error")
    local unknownOk, unknownErr = updater.performUpdate("missing.mod")
    assert(unknownOk == false and #installs == 1)
    assertContains(unknownErr, "No update available", "unknown mod error")

    -- Base update installs through its own stored plan.
    local baseOk, baseErr, baseResult = updater.performUpdate("simoder.base")
    assert(baseOk == true and baseErr == nil and #installs == 2 and installs[2] == "plan-base")
    assert(type(baseResult) == "table" and baseResult.version == "0.4.1")
    assert(updater.getUpdate("simoder.base").hasUpdate == false and updater.countUpdates() == 3)

    -- Install failures keep the retryable plan and surface the host error; a throw is contained.
    local failOk, failErr = updater.performUpdate("fail.mod")
    assert(failOk == false and failErr == "SHA-256 mismatch" and #installs == 3 and installs[3] == "plan-fail")
    local failedState = assert(updater.getUpdate("fail.mod"))
    assert(failedState.hasUpdate == true and failedState.planId == "plan-fail" and updater.countUpdates() == 3)
    local throwOk, throwErr = updater.performUpdate("fail.mod")
    assert(throwOk == false and #installs == 4 and installs[4] == "plan-fail")
    assertContains(throwErr, "install exploded", "throwing install error")
    assert(updater.getUpdate("fail.mod").hasUpdate == true and updater.getUpdate("fail.mod").planId == "plan-fail")
    local retryOk, retryErr = updater.performUpdate("fail.mod")
    assert(retryOk == true and retryErr == nil and #installs == 5 and installs[5] == "plan-fail")
    assert(updater.getUpdate("fail.mod").hasUpdate == false and updater.countUpdates() == 2)

    -- Unknown providers are rejected without calling the host; a later check replaces stale state.
    local checksBefore = #checks
    updater.checkAll({
        { id = "custom.mod", version = "1.0.0", update = { provider = "custom", repository = "SimCity13-Modders/Custom" } },
    })
    assert(#checks == checksBefore + 2, "unknown provider must not reach host.updates.check")
    local custom = assert(updater.getUpdate("custom.mod"))
    assert(custom.hasUpdate == false and custom.installable == false)
    assertContains(custom.error, "Unknown update provider: custom", "unknown provider error")
    assert(updater.getUpdate("demo.mod") == nil and updater.countUpdates() == 2)
    updater.checkAll({})
    assert(updater.getUpdate("custom.mod") == nil and updater.countUpdates() == 2)

    -- Manual links open only validated http(s) URLs through host.system.openUrl.
    assert(updater.openManualInstallUrl("https://github.com/SimCity13-Modders/Demo/releases/tag/v1.1.0") == true)
    assert(#opened == 1 and opened[1] == "https://github.com/SimCity13-Modders/Demo/releases/tag/v1.1.0")
    assert(updater.openManualInstallUrl("http://example.example/release") == false)
    assert(updater.openManualInstallUrl("javascript:alert(1)") == false)
    assert(updater.openManualInstallUrl("file:///C:/Windows/System32/calc.exe") == false)
    assert(updater.openManualInstallUrl("https://github.com/SimCity13-Modders/Demo releases") == false)
    assert(#opened == 1, "invalid links must never reach host.system.openUrl")

    local noSystem = AutoUpdater.create({ updates = host.updates })
    assert(noSystem.openManualInstallUrl("https://example.example/release") == false)
    local throwingSystem = AutoUpdater.create({ system = { openUrl = function() error("open exploded") end } })
    assert(throwingSystem.openManualInstallUrl("https://example.example/release") == false)
end

--[[ @summary Verify absent host update capabilities fail closed without throwing. ]]
local function testAutoUpdaterUnavailableHost()
    local offline = AutoUpdater.create({})
    offline.checkAll({ { id = "demo.mod", version = "1.0.0", repository = "SimCity13-Modders/Demo" } })
    local baseUpdate = assert(offline.getUpdate("simoder.base"))
    assert(baseUpdate.hasUpdate == false and baseUpdate.installable == false)
    assertContains(baseUpdate.error, "Host update service unavailable", "offline error")
    assert(offline.hasAnyUpdate() == false and offline.countUpdates() == 0)
    local ok, err = offline.performUpdate("simoder.base")
    assert(ok == false and offline.getUpdate("simoder.base") ~= nil)
    assertContains(err, "No update available", "offline install error")
    assert(offline.openManualInstallUrl("https://example.example/release") == false)

    local noInstall = AutoUpdater.create({ updates = {
        check = function(providerName, modId, repository, channel, currentVersion)
            return {
                ok = true, provider = providerName, modId = modId, repository = repository,
                channel = channel, hasUpdate = true, currentVersion = currentVersion,
                latestVersion = "2.0.0", installable = true, planId = "plan-no-install",
            }
        end,
    } })
    noInstall.checkAll({})
    local installOk, installErr = noInstall.performUpdate("simoder.base")
    assert(installOk == false and noInstall.getUpdate("simoder.base").planId == "plan-no-install")
    assertContains(installErr, "Host update service unavailable", "missing install error")
end

return {
    --[[ @summary Run provider and auto-updater regression tests. ]]
    onEnable = function()
        testProviderContract()
        testProviderNormalization()
        testAutoUpdaterDelegation()
        testAutoUpdaterUnavailableHost()
    end,
}
