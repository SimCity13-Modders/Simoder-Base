--!strict
--[=[
    @summary AutoUpdater service for Simoder-Base.
    Owns mod update descriptors, the provider registry, cached update results and the Mods UI
    update/install orchestration. `host.updates` owns GitHub metadata lookup, repository
    allowlisting, version comparison, trusted SHA-256 digest selection, download, verification,
    staging and atomic installation. Simoder-Base never downloads, extracts or installs an
    artifact itself; manual links use the existing `host.system.openUrl` browser handoff.
]=]

local Provider = require("../lib/updater/provider")
local GitHubProvider = require("../lib/updater/github-provider")

local exports = {}
-- Release line version advertised by this Base package; keep in sync with mod.toml.
local RELEASE_VERSION = "0.4.0"
local DEFAULT_MOD_VERSION = "0.1.0"
local BASE_REPOSITORY = "SimCity13-Modders/Simoder-Base"
local CORE_REPOSITORY = "SimCity13-Modders/Simoder"

--[[ @summary Read a non-empty string field. @param value Candidate value. @return Non-empty string or nil. ]]
local function nonEmptyString(value: any): string?
    if type(value) == "string" and #value > 0 then return value end
    return nil
end

--[[ @summary Read a version string from a mod snapshot record without altering Unicode or suffixes. @param value Candidate version value. @return Version string. ]]
local function readVersion(value: any): string
    if type(value) == "string" and #value > 0 then return value end
    if type(value) == "number" then return tostring(value) end
    return DEFAULT_MOD_VERSION
end

--[[ @summary Build a normalized error result for an unregistered provider or failed provider call. @param descriptor Target descriptor. @param message Bounded error message. @return Normalized result with no update. ]]
local function errorResult(descriptor: Provider.ModUpdateDescriptor, message: string): Provider.UpdateCheckResult
    return {
        modId = descriptor.id,
        provider = descriptor.provider or "github",
        repository = descriptor.repository or "",
        hasUpdate = false,
        currentVersion = descriptor.version,
        latestVersion = descriptor.version,
        channel = descriptor.channel or "release",
        installable = false,
        error = message,
    }
end

--[[ @summary Validate an absolute https manual update link for the host browser handoff. @param url Candidate link. @return True when the link is an absolute https URL without whitespace. ]]
local function isValidManualUrl(url: any): boolean
    return type(url) == "string" and string.match(url, "^https://[^%s]+$") ~= nil
end

--[[ @summary Create the AutoUpdater service bound to one private Base host table. @param host Base private host capability table (`__simoder_base`). @return AutoUpdater service object. ]]
exports.create = function(host: any)
    local hostUpdates = (type(host) == "table" and type(host.updates) == "table") and host.updates or nil
    local hostSystem = (type(host) == "table" and type(host.system) == "table") and host.system or nil

    local providers = {
        github = GitHubProvider.new(),
    }

    local updateState: { [string]: Provider.UpdateCheckResult } = {}
    local isChecking = false

    --[[ @summary Map one installed-mod snapshot record to an update descriptor when it has update metadata. @param modItem Host mod snapshot record. @return Update descriptor or nil for unmanaged mods. ]]
    local function getDescriptorForMod(modItem: any): Provider.ModUpdateDescriptor?
        if type(modItem) ~= "table" then return nil end
        local id = tostring(modItem.id or "")
        if #id == 0 then return nil end
        local version = readVersion(modItem.version)

        if id == "simoder.base" or id == "base" then
            return {
                id = "simoder.base",
                version = version,
                provider = "github",
                repository = BASE_REPOSITORY,
                channel = "release",
                isNative = false,
                isCore = false,
            }
        elseif id == "simoder" or id == "core" then
            return {
                id = "simoder",
                version = version,
                provider = "github",
                repository = CORE_REPOSITORY,
                channel = "release",
                isNative = true,
                isCore = true,
            }
        end

        local update = (type(modItem.update) == "table" and modItem.update) or nil
        local repository = nonEmptyString(modItem.repository)
            or (update and nonEmptyString(update.repository))
        if not repository then return nil end
        local providerName = (update and nonEmptyString(update.provider)) or "github"
        local channel: Provider.UpdateChannel = (update and update.channel == "commit") and "commit" or "release"
        return {
            id = id,
            version = version,
            provider = providerName,
            repository = repository,
            channel = channel,
            isNative = modItem.isNative == true,
            isCore = false,
        }
    end

    --[[ @summary Build the ordered update targets: Base, core, then installed mods with update metadata. @param modList Host authoring-mod snapshot list. @return Dense descriptor list without duplicate IDs. ]]
    local function collectTargets(modList: any): { Provider.ModUpdateDescriptor }
        local targets: { Provider.ModUpdateDescriptor } = {
            {
                id = "simoder.base",
                version = RELEASE_VERSION,
                provider = "github",
                repository = BASE_REPOSITORY,
                channel = "release",
                isNative = false,
                isCore = false,
            },
            {
                id = "simoder",
                version = RELEASE_VERSION,
                provider = "github",
                repository = CORE_REPOSITORY,
                channel = "release",
                isNative = true,
                isCore = true,
            },
        }
        local seen: { [string]: boolean } = {
            ["simoder.base"] = true,
            ["simoder"] = true,
        }
        if type(modList) == "table" then
            for _, item in ipairs(modList) do
                local descriptor = getDescriptorForMod(item)
                if descriptor and not seen[descriptor.id] then
                    seen[descriptor.id] = true
                    table.insert(targets, descriptor)
                end
            end
        end
        return targets
    end

    --[[ @summary Check every configured target through its provider and replace the cached update state. @param modList Host authoring-mod snapshot list. ]]
    local function checkAll(modList: any)
        if isChecking then return end
        isChecking = true
        local targets = collectTargets(modList)
        local nextState: { [string]: Provider.UpdateCheckResult } = {}
        for _, target in ipairs(targets) do
            local providerName = target.provider or "github"
            local provider = providers[providerName]
            if provider then
                local callOk, result = pcall(function()
                    return provider:check(target, hostUpdates)
                end)
                if callOk and type(result) == "table" then
                    nextState[target.id] = result
                else
                    nextState[target.id] = errorResult(target, callOk and "Invalid provider result" or tostring(result))
                end
            else
                nextState[target.id] = errorResult(target, "Unknown update provider: " .. tostring(providerName))
            end
        end
        updateState = nextState
        isChecking = false
    end

    --[[ @summary Return the cached update result for one mod id. @param modId Mod identifier. @return Cached update result or nil. ]]
    local function getUpdate(modId: string): Provider.UpdateCheckResult?
        if type(modId) ~= "string" then return nil end
        return updateState[modId]
    end

    --[[ @summary Report whether any cached result has an update. @return True when at least one update is available. ]]
    local function hasAnyUpdate(): boolean
        for _, update in pairs(updateState) do
            if type(update) == "table" and update.hasUpdate == true then return true end
        end
        return false
    end

    --[[ @summary Count cached results that have an update. @return Number of available updates. ]]
    local function countUpdates(): number
        local count = 0
        for _, update in pairs(updateState) do
            if type(update) == "table" and update.hasUpdate == true then count += 1 end
        end
        return count
    end

    --[[ @summary Install one cached update plan through the host updates capability. @param modId Mod identifier to update. @return Success, error message, and the host install result on success. ]]
    local function performUpdate(modId: string): (boolean, string?, any?)
        local update = type(modId) == "string" and updateState[modId] or nil
        if type(update) ~= "table" or update.hasUpdate ~= true then
            return false, "No update available for " .. tostring(modId)
        end
        if update.installable ~= true or type(update.planId) ~= "string" or #update.planId == 0 then
            return false, tostring(update.installError or "Update is not installable automatically")
        end
        if not hostUpdates or type(hostUpdates.install) ~= "function" then
            return false, "Host update service unavailable"
        end
        local callOk, result = pcall(hostUpdates.install, update.planId)
        if not callOk then
            return false, tostring(result)
        end
        if type(result) ~= "table" or result.ok ~= true then
            return false, tostring((type(result) == "table" and result.error) or "Update installation failed")
        end
        local installedVersion = nonEmptyString(result.version) or update.latestVersion
        update.hasUpdate = false
        update.currentVersion = installedVersion
        update.latestVersion = installedVersion
        update.planId = nil
        update.installable = false
        update.installError = nil
        return true, nil, result
    end

    --[[ @summary Open a manual download link through the host browser handoff. @param url Absolute https link from a manual update action. @return True when the host accepted the link. ]]
    local function openManualInstallUrl(url: string): boolean
        if not isValidManualUrl(url) then return false end
        if not hostSystem or type(hostSystem.openUrl) ~= "function" then return false end
        local callOk, result = pcall(hostSystem.openUrl, url)
        return callOk and result ~= false
    end

    return {
        checkAll = checkAll,
        getUpdate = getUpdate,
        hasAnyUpdate = hasAnyUpdate,
        countUpdates = countUpdates,
        performUpdate = performUpdate,
        openManualInstallUrl = openManualInstallUrl,
    }
end

return exports
