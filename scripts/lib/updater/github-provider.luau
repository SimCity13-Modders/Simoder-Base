--!strict
--[=[
    GitHub update provider for Simoder-Base.

    Base owns only the provider abstraction and result normalization. The host updates capability
    (`host.updates.check`) owns repository allowlisting, GitHub metadata retrieval, channel
    semantics, version comparison, trusted SHA-256 digest selection and install-plan creation.
    No HTTP, JSON, archive or installation code exists in Base.
]=]

local Provider = require("./provider")

local GitHubProvider = setmetatable({}, { __index = Provider })
GitHubProvider.__index = GitHubProvider

--[[ @summary Return a non-empty string or nil. @param value Candidate value. @return Non-empty string or nil. ]]
local function nonEmptyString(value: any): string?
    if type(value) == "string" and #value > 0 then return value end
    return nil
end

--[[ @summary Normalize a channel value to the closed update channel set. @param value Candidate channel. @param fallback Requested channel. @return Valid channel. ]]
local function normalizeChannel(value: any, fallback: Provider.UpdateChannel): Provider.UpdateChannel
    if value == "commit" or value == "release" then return value end
    return fallback
end

--[[ @summary Remove a single leading v/V release-tag prefix while preserving Unicode and suffixes. @param value Version text. @return Normalized version text. ]]
local function normalizeLatestVersion(value: string): string
    local stripped = string.gsub(value, "^[vV]", "")
    if #stripped > 0 then return stripped end
    return value
end

--[[ @summary Build a normalized failure result for one descriptor. @param modId Mod identifier. @param version Current version. @param repository Repository slug. @param channel Requested channel. @param message Bounded failure message. @param raw Optional host response to preserve supplementary fields. @return Normalized result with no update. ]]
local function failure(modId: string, version: string, repository: string, channel: Provider.UpdateChannel, message: string, raw: any): Provider.UpdateCheckResult
    local rawTable = type(raw) == "table" and raw or nil
    local result: Provider.UpdateCheckResult = {
        modId = nonEmptyString(rawTable and rawTable.modId) or modId,
        provider = nonEmptyString(rawTable and rawTable.provider) or "github",
        repository = nonEmptyString(rawTable and rawTable.repository) or repository,
        hasUpdate = false,
        currentVersion = nonEmptyString(rawTable and rawTable.currentVersion) or version,
        latestVersion = nonEmptyString(rawTable and rawTable.latestVersion) or version,
        channel = normalizeChannel(rawTable and rawTable.channel, channel),
        installable = false,
        error = message,
    }
    local releaseNotes = rawTable and rawTable.releaseNotes
    if type(releaseNotes) == "string" then result.releaseNotes = releaseNotes end
    local htmlUrl = nonEmptyString(rawTable and rawTable.htmlUrl)
    if htmlUrl then result.htmlUrl = htmlUrl end
    local installError = nonEmptyString(rawTable and rawTable.installError)
    if installError then result.installError = installError end
    return result
end

--[[ @summary Create a GitHub provider instance inheriting the abstract Provider contract. @return GitHubProvider instance. ]]
function GitHubProvider.new()
    return setmetatable(Provider.new("github"), GitHubProvider)
end

--[[ @summary Check one mod descriptor through the host updates capability and normalize its result. @param modDesc Mod update descriptor. @param hostUpdates Host update capability table. @return Normalized update check result. ]]
function GitHubProvider:check(modDesc: Provider.ModUpdateDescriptor, hostUpdates: any): Provider.UpdateCheckResult
    local description = type(modDesc) == "table" and modDesc or nil
    local modId = nonEmptyString(description and description.id) or ""
    local rawVersion = description and description.version
    local version = nonEmptyString(rawVersion) or "0.1.0"
    local channel = normalizeChannel(description and description.channel, "release")
    local repository = nonEmptyString(description and description.repository)
    if not repository then
        return failure(modId, version, "", channel, "Missing repository for GitHub provider")
    end
    if type(hostUpdates) ~= "table" or type(hostUpdates.check) ~= "function" then
        return failure(modId, version, repository, channel, "Host update service unavailable")
    end

    local callOk, raw = pcall(hostUpdates.check, "github", modId, repository, channel, version)
    if not callOk then
        return failure(modId, version, repository, channel, tostring(raw))
    end
    if type(raw) ~= "table" then
        return failure(modId, version, repository, channel, "Invalid host update response")
    end
    if raw.ok ~= true then
        return failure(modId, version, repository, channel, nonEmptyString(raw.error) or "Update check failed", raw)
    end

    local hasUpdate = raw.hasUpdate == true
    local currentVersion = nonEmptyString(raw.currentVersion) or version
    local latestVersion = normalizeLatestVersion(nonEmptyString(raw.latestVersion) or currentVersion)
    local installable = raw.installable == true
    local result: Provider.UpdateCheckResult = {
        modId = nonEmptyString(raw.modId) or modId,
        provider = nonEmptyString(raw.provider) or "github",
        repository = nonEmptyString(raw.repository) or repository,
        hasUpdate = hasUpdate,
        currentVersion = currentVersion,
        latestVersion = latestVersion,
        channel = normalizeChannel(raw.channel, channel),
        installable = installable,
    }
    if type(raw.releaseNotes) == "string" then result.releaseNotes = raw.releaseNotes end
    local htmlUrl = nonEmptyString(raw.htmlUrl)
    if htmlUrl then result.htmlUrl = htmlUrl end
    local assetName = nonEmptyString(raw.assetName)
    if assetName then result.assetName = assetName end
    if type(raw.assetSize) == "number" then result.assetSize = raw.assetSize end
    local sha256 = nonEmptyString(raw.sha256)
    if sha256 then result.sha256 = sha256 end
    if installable then
        local planId = nonEmptyString(raw.planId)
        if planId then result.planId = planId end
    end
    local installError = nonEmptyString(raw.installError)
    if installError then result.installError = installError end
    local errorMessage = nonEmptyString(raw.error)
    if errorMessage then result.error = errorMessage end
    return result
end

return GitHubProvider
