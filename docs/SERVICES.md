# Simoder-Base services and host contract

## Service graph

`scripts/init.luau` starts the actual project-authored service graph with `scripts/lib/dag.luau`.
The critical chain is `values -> tasks/lifecycle -> registry -> runtime-manager`; optional services
are `ui-manager` (depends on `registry`), `auto-updater`, `i18n`, `mod-interfaces`, `dev-tools`,
`window-manager` (depends on `ui-manager`), `keybind-dispatcher`, `consent` (depends on `ui-manager`,
`i18n`, `lifecycle`), `mods-ui` (depends on `ui-manager`, `auto-updater`, `i18n`, `dev-tools`,
`window-manager`, `consent`) and `gallery-catalog` (depends on `mod-interfaces`). Graph startup
snapshots metadata before effects and reverses successful starts on critical failure. See
[DAG.md](DAG.md) for the graph contract. Native generation retirement owns pending callbacks,
suspended coroutine references, task retention and readiness revocation. The Luau `stop` methods
close semantic admission; they never destroy native work.

The runtime manager is installed once as `runtime` into the registry's private bounded manager
dictionary.

This is an internal host contract, not a published SDK. Methods use dot calls. Only the dedicated
pinned base VM receives the host capability table `__simoder_base`. Its native functions enforce
actual origin, generation, epochs, readiness and resource limits. No Lua argument naming a mod
creates authority.

## How Simoder 0.4 builds the mod `api` table

Simoder's Base host (`crates/simoder-d3d9/src/base_bridge/mod.rs`) builds the frozen per-mod `api`
table natively. Simoder-Base supplies the service objects behind several entries; Simoder owns the
rest:

| `api` entry | Owner | Implementation / contract |
| --- | --- | --- |
| `api.ui` | Simoder-Base service | `ui-manager.forMod(ownerModId, ownerGeneration)` returns `kit` (the shared `UiKit`), `register`, `update`, `remove`, `observeViews`, `listConflicts`, `listGameLayouts`. Patches and events cross the private host `ui` capability. |
| `api.windows` | Simoder-Base service | `window-manager.forMod(ownerModId, ownerGeneration)` returns `session`, `supportsFrame`, `open`, `close`, `invokeDevUi`, `isOpen`, `wasOpenBeforeReload`; window mutations use the private host `windows` capability. |
| `api.interfaces` | Simoder-Base service | `mod-interfaces.forMod(ownerModId, ownerName, ownerGeneration)` plus the host-facing top-level `get(targetModId, name, minVersion)` described below. |
| `api.devTools` | Simoder-Base service | `dev-tools.forMod(ownerModId, ownerName, ownerGeneration)` returns `register`/`unregister`; the service-level `list`/`invoke` feed the Mods UI Development tab. |
| `api.i18n` | Simoder-Base service | `i18n.forMod(ownerModId)` returns `t`, `locale`, `onLocaleChanged`; key resolution goes through the private host `i18n` capability. |
| `api.keybinds` | Host-built, Base-backed | Simoder builds `register`; descriptors and callbacks are registered through Base's `keybind-dispatcher` service and the host's keybind store. |
| `api.uiActions` | Host-built, Base-interpreted | `set(actionId, enabled)` and `get(actionId)` for generic owner-bound boolean UI actions. The host validates the action id (`[A-Za-z0-9_.:-]{1,64}`), aggregates enabled requests into the UI sync packet's `uiActions` object, and revokes them when the owning mod is disabled or reloaded; the host never interprets ids. Base's EAWebKit applicator owns the closed action-id set and their behavior: `intro.skip` performs the intro skip, and unknown ids are ignored. `api.game` is removed. |
| `api.engine`, `api.hooks`, `api.time`, `api.renderer`, `api.settings`, `api.props`, `api.symbols`, `api.assets` | Host-built | Simoder host APIs; see Simoder's scripting documentation. |

0.4 Luau mods receive this `api` table as their `onEnable(api)` argument. 0.4 JavaScript, TypeScript,
TSX and JSX mods receive Simoder's `simoder` global in a separate QuickJS VM; they do not receive a
`base` global or a compiled `facade.luau`. `print` is the Luau mod log channel.

## Legacy pre-0.4 facade

`tests/facade.luau` is the pre-0.4 mod facade retained for legacy contract tests. It exports
`permissions`, `values`, `request`, `run`, `snapshot`, `subscribe`, `descriptors` and an optional
`ui` group, and it declares `base.permissions.query(name)` over the closed capability names
`game.read`, `game.write`, `runtime.observe`, `runtime.mutate`, `filesystem.read` and
`filesystem.write`. The 0.4 host does not compile this file or expose a `base` global; it lives
outside `scripts/` and is not listed in `package-files.json` (not shipped in the Base payload).
`scripts/lib/task-facade.luau` is shared by the `tasks` service and the legacy facade, and
`scripts/lib/capability.luau` groups private host capabilities for both the services and the legacy
facade. New mod-facing work targets the host-built `api` table, not the legacy facade.

## Service responsibilities

| Service | Responsibility |
| --- | --- |
| `values.validate(wire, schema)` and `values.wire(value)` | Forward to the single native strict codec; no JSON parser or integer-to-double conversion in Luau. Native values preserve exact 64-bit tags, null, lists, maps and untrusted reference syntax. |
| `tasks.wrap(handle)` | Produce frozen `poll`, `cancel`, `onCompleted`, `onFailed`, `await` presentation closures over the same opaque native record. No terminal-state cache or second task is created. |
| `lifecycle.snapshot()` / `subscribe(callback)` | Forward current copied publication and atomic initial-then-ordered subscription to native origin-bound primitives. Native checks epochs and generations. |
| `registry.descriptors()` / `resolve(id)` | Snapshot and freeze a bounded reviewed catalog requiring exact `catalogueContract = 2`. Discovery is not a grant. Unknown methods remain unavailable. |
| `registry.install(id, manager)` / `manager(id)` | Own one bounded dictionary of authored singleton managers. This private object is never injected into other mod VMs. |
| `runtime-manager.dispatch(method, value, invocation)` | Resolve the declared task method then forward the existing unforgeable native invocation and reserved task. It does not enqueue a second task or replace the originating mod identity. |
| `runtime-manager.observeSession(task, expectedGeneration, lease)` | Retain and compose only the original Core-issued session observation for the current task and generation. Performs no Lua reconstruction or replay of game observations; fails closed on stale generation, revocation, stop, malformed records or payloads exceeding 1 MiB. Core issuer, MCP transport and game acceptance remain separate gates. |
| `ui-manager` | Owns composed UI patches and event routing for all owners. Replaces one owner's patches atomically on reload, detects `replace_slot` conflicts, and revokes by owner generation. Enforces the UI limits listed in [LIMITS.md](LIMITS.md). |
| `window-manager` | Owns standalone non-modal app windows, per-owner sessions, reload reconciliation and close-event routing through the host `windows` capability. |
| `mod-interfaces` | Brokers per-mod exported method tables and subscriptions. Implements the top-level host `get` contract described below. |
| `dev-tools` | Registry for Development-tab entries; entries exist only while an active mod registers them. |
| `i18n` | Per-mod `t(key, params?)`, `locale()` and `onLocaleChanged`; resolution uses the private host `i18n` catalog loader. |
| `keybind-dispatcher` | Stores Luau keybind callbacks per `(modId, actionId)` and dispatches/revokes them with reload staging. |
| `host.keybinds` (`list`, `register`, `rebind`, `reset`) | Private host capability table exposed to `Simoder-Base`'s `mods-ui` service for reading registered keybind snapshots (including vanilla/mod conflict detection), registering descriptors, persisting user overrides (`keybinds.toon`), and resetting defaults. |
| `consent` (`scripts/services/consent.luau`) | In-memory per-session MCP consent state machine and Allow/Deny modal; see [CONSENT.md](CONSENT.md). `mods-ui` ticks it and re-exports the host seam (`requestConsent`, `consentStatus`, `consumeConsent`, `revokeConsents`, `observeConsentContext`). No persistence; the host remains the authoritative admission gate. |
| `auto-updater` (`scripts/services/auto-updater.luau`, `scripts/lib/updater/`) | Owns update descriptors for Base (`simoder.base`), Simoder core (`simoder`, check-only) and installed mods with `[update]`/`repository` metadata, the `github` provider, cached check results and `checkAll`/`getUpdate`/`hasAnyUpdate`/`countUpdates`/`performUpdate`/`openManualInstallUrl`. Providers delegate checks to `host.updates.check`; `performUpdate` passes only a stored `planId` to `host.updates.install`; manual links use `host.system.openUrl`. Base ships no downloader, extractor or installer. |
| `host.updates` (`check`, `install`, optional `discard`) | Host-owned update transport and installer. `check(providerName, modId, repository, channel, currentVersion)` validates the repository allowlist, reads GitHub release/commit metadata, decides `hasUpdate`/`latestVersion` and returns `installable` plus a one-time `planId` only for trusted-digest release assets; commit checks, core (`simoder`) and assets without a trusted SHA-256 are check-only (`installable = false`, `installError`, manual link). `install(planId)` downloads, verifies SHA-256, extracts to staging, validates `mod.toml` id and atomically swaps the target with rollback, consuming the plan. Base never calls `host.net.downloadFile` or `host.mods.extractZip` for updates. |
| `host.system.openUrl` | Existing host browser handoff used for manual update links (`htmlUrl` or the repository page). |
| `mods-ui` (`scripts/services/mods-ui.luau`, `mods-ui-keybinds.luau`) | In-game Mods, Native DLL / Dev UI Trust, Region Mods, Keybinds and Development UI; composes patches through `ui-manager` and routes events. |
| `host.mods.list` (`regionFailures`, `loadFailure`) | `mods-ui` polls the host snapshot each tick. `regionFailures` feeds the Install Mods failure cards; `loadFailure` (the loader's latest failed `load-result`: concrete `reason`, `code`, `messageId`, `hint`, optional refusal `detail`, ids, monotonic `sequence`) drives the dismissible `load_failure_modal` on `modal.overlay`. Dismissing hides only that `sequence`; a successful load clears the DTO and removes the modal. |

`exports.services` becomes available to the private native host only after the whole graph starts.
Its service objects are frozen. The export is removed before reverse shutdown; native host
references must still be generation-fenced.

## Update orchestration

Simoder-Base owns update orchestration and UI only. `scripts/lib/updater/provider.luau` defines the abstract
provider contract (`UpdateChannel`, `UpdateCheckResult`, `ModUpdateDescriptor`) whose `Provider:check` raises
"not implemented"; `scripts/lib/updater/github-provider.luau` inherits it via `setmetatable`/`__index` and
calls `host.updates.check("github", modId, repository, channel, currentVersion)`, normalizing the host response
(including check-only `installable = false` results). `mods-ui` drives `auto-updater`: `exec_update_<modId>`
performs the host install through the stored `planId`, while `open_manual_modal`/`open_manual_url` show
release notes and the manual guidance and open the host `htmlUrl` (or repository fallback) through
`host.system.openUrl`. No Base code performs network I/O, archive extraction or file replacement.

## `mod-interfaces` contract

`scripts/services/mod-interfaces.luau` exports `create(host)`, which returns `{ get, forMod,
beginReload, revokeMod, stop }`.

- **Per-mod object** (`forMod(ownerModId, ownerName, ownerGeneration)`): `export(methods, options?)`,
  `isAvailable(targetModId)`, `isInstalled(targetModId)`, `isEnabled(targetModId)`,
  `get(targetModId)`, `whenAvailable(targetModId, cb)` and `onModRevoked(cb)`.
- **Export shape:** one method table per mod. `export(methods)` publishes an unnamed interface at
  version 1 and stays addressable by any requested name through the host `get`.
  `export(methods, { name = "gallery", version = 2 })` publishes a named, versioned interface;
  names must be non-empty and contain no `:`, `/` or whitespace, and versions must be integers >= 1.
- **Host-facing top-level `get(targetModId, name, minVersion)`:** returns a frozen method proxy or
  `nil` when the target has no export, a named export does not match `name`, or the export's version
  (default 1) is below `minVersion`. Non-string names and non-integer/invalid minimum versions fail
  closed with `nil`. Simoder's `BaseRuntimeHost::resolve_luau_interface` and `call_luau_interface`
  call this entry to bridge JavaScript/TypeScript callers to Base-exported methods.
- **Caller descriptor:** exported functions receive a frozen caller descriptor as their final
  argument. Luau callers get `{ modId, modName, generation }` from their `forMod` registration.
  External JS/TS bridge calls get the reserved descriptor
  `{ modId = "external", modName = "external", generation = 0 }` because the host bridge does not
  forward the JS/TS caller identity.
- **Reload and retirement:** while a reload is being prepared, proxy methods error
  `INTERFACE_RELOAD_IN_PROGRESS`; `get` returns `nil` for the mod being reloaded. After a committed
  reload or `revokeMod`, old proxies error `INTERFACE_GENERATION_RETIRED`; `get` resolves the new
  generation. A rolled-back reload restores the previous export and its proxies. Per-mod proxies
  also retire when their caller generation is replaced. After `stop`, calls error
  `MOD_INTERFACES_STOPPED`.

## Tasks and lifecycle details

Task observation is native-deferred and at most once. Completion callbacks receive
the native immutable outcome record; failure callbacks receive failed/cancelled/
indeterminate outcomes or `nil, sanitized-denial` after an access check fails.
Retirement suppresses callbacks. `await` delegates to native coroutine registration
and yield validation; raw user-created coroutines do not become registered through
the wrapper. Cancellation is a request and never a rollback guarantee.

Descriptor fields are `id`, `kind`, `inputSchema`, `lane`, `context`, `capability`,
`maxResultBytes` and `postcondition`. Core reviews actual descriptors and checks
method schemas/lanes/authority. The Luau catalog imposes structural limits and
copies metadata; it cannot make an unqualified descriptor callable. Snapshot
methods are not silently dispatched as tasks. Runtime lifecycle reads use the
dedicated snapshot primitive. Production privileged operations remain unavailable
without their separately qualified authority provider; fixture methods belong only
to the test host.

No emergency crash hooks, stderr interception, report capture or new file writer
is introduced. Bounded native diagnostic codes and correlation remain the Core
boundary; arbitrary script messages are not claimed anonymous.

## Limits

Base-enforced UI, event, console, DAG, registry and consent budgets resolve from the host-provided
`__simoder_base.config.base.limits` table (and `packet.limits.events` for the EAWebKit applicator), with
documented defaults, safe ranges and observable rejection/drop/truncation telemetry. Simoder builds those
overrides from `SIMODER_BASE_LIMITS` (an inline JSON object or a path to a JSON file, at most 64 KiB, with
optional `ui`, `dag`, `registry`, `consent` and `events` areas); when it is unset or invalid the
documented defaults apply. See [LIMITS.md](LIMITS.md).
