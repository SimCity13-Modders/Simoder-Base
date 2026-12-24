--!strict
--[=[
    Abstract update provider contract for Simoder-Base AutoUpdate.

    A provider maps a mod update descriptor to a normalized update check result. Base providers
    delegate transport, repository validation, version comparison and trusted asset selection to
    the host updates capability; Simoder-Base never performs network, archive or installation work.
]=]

export type UpdateChannel = "release" | "commit"

export type UpdateCheckResult = {
    modId: string,
    provider: string,
    repository: string,
    hasUpdate: boolean,
    currentVersion: string,
    latestVersion: string,
    channel: UpdateChannel,
    releaseNotes: string?,
    htmlUrl: string?,
    assetName: string?,
    assetSize: number?,
    sha256: string?,
    installable: boolean,
    installError: string?,
    planId: string?,
    error: string?,
}

export type ModUpdateDescriptor = {
    id: string,
    version: string,
    provider: string?,
    repository: string?,
    channel: UpdateChannel?,
    isNative: boolean?,
    isCore: boolean?,
}

local Provider = {}
Provider.__index = Provider

--[[ @summary Create an abstract provider instance carrying its registry name. @param name Provider registry name. @return Provider base object. ]]
function Provider.new(name: string)
    local self = setmetatable({
        name = name,
    }, Provider)
    return self
end

--[[ @summary Abstract update check; concrete providers must implement it. @param modDesc Mod update descriptor. @param hostUpdates Host update capability table. @return Normalized update check result. ]]
function Provider:check(modDesc: ModUpdateDescriptor, hostUpdates: any): UpdateCheckResult
    error("Provider:check not implemented for " .. tostring(self.name), 0)
end

return Provider
