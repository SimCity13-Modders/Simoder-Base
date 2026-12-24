# MCP consent primitive and in-game modal

`scripts/services/consent.luau` owns the **user decision** for an MCP action that needs explicit
consent (`load`, `save`, `exit`): an out-of-scope Sandbox city, a non-Sandbox (e.g. Vanilla) city, or
any target the host asks about. It is the Simoder-Base half of the host consent flow: the
authoritative admission gate and authoritative consent store stay in Simoder
(`crates/simoder-d3d9/src/consent.rs`), and `session.mutate` remains the separate client grant.
Consent never substitutes for `session.mutate` and never widens the action or city scope.

The service is **in-memory only** (per Base/DAG session, no file or config writes). The game
operation dispatch is synchronous on the game thread, so there is **no synchronous prompt API**:
the host/MCP opens a request, reads a receipt on a later tick, and consumes an allowed grant once
before dispatch.

## Wiring

- `scripts/init.luau`: DAG service `consent` (`ui-manager`, `i18n`, `lifecycle` dependencies) starts before
  `mods-ui`; `mods-ui` depends on `consent`. Both are exposed in `exports.services`
  (`services.consent`, `services["mods-ui"]`).
- `scripts/services/mods-ui.luau`: `tick()` calls `consent.tick()` before
  `uiManager.pollAndDispatch()`, so phase revocation/timeout and the modal patch are maintained on
  the existing per-tick host call. It also re-exports the host seam (`requestConsent`,
  `consentStatus`, `consumeConsent`, `revokeConsents`, `observeConsentContext`) for the host.
- `scripts/services/consent.luau`: state machine, modal patch, decision log. It registers a
  `modal.overlay` `replace_slot` patch (`patchId = "consent-modal"`, namespaced
  `simoder.base.consent-modal`, target `mcp_consent_modal`) built with `UiKit.Modal`; allowed
  `body`/`footer` nodes use `UiKit.Text`, `UiKit.PrimaryButton`, `UiKit.DangerButton`, `UiKit.Button`.

## State machine

One pending prompt per session at a time; records are bounded by the host-configurable `consent.records`
budget (default 32; see [LIMITS.md](LIMITS.md)). Grants are never persisted.

| State | Meaning | Next |
| --- | --- | --- |
| `pending` | Modal is shown; exact city + action + requester + deadline stored | user allow/deny, timeout, revoke |
| `allowed` | `scope = "city"` (one-shot) or `"region-session"` | `consume` → `consumed`, or revoke |
| `denied` | User clicked Deny (or modal close) | terminal |
| `timeout` | Deadline passed with no decision (deny-by-default) | terminal |
| `revoked` | Revoked by return-to-menu, city/region change, mod reload/stop, wrong-target consume, or operator cancel | terminal |
| `consumed` | Grant was handed out once | terminal |

- **City grant** (`scope = "city"`): bound to one exact `(regionId, cityId, cityUid)` + `action`,
  single use. A second `consume` fails (`not-allowed-consumed`).
- **Region-session grant** (`scope = "region-session"`, the optional "Allow for this region (this
  session)" button): bound to `(regionId, action)` for the session. A later request with the same
  action and region is auto-allowed (`decisionReason = "region-session"`) without a modal; a request
  for another region or another action still prompts. It survives city changes inside the same
  region, and is revoked on return-to-menu, a different region, mod reload/stop or process exit.
  It never widens an action (a `load` grant does not authorize `save`/`exit`).
- **Revocation:** pending and one-shot city grants are revoked when the UI phase leaves the one
  allowed for the action; all grants (including region-session) are revoked on return-to-menu
  (`ingame.*` → `main.menu`), an observed region change, mod reload (`stop`), or an invalid phase
  (`cold`, `launcher.menu`, `updater`, `intro`). `loading` revokes pending/one-shot city grants but
  keeps a same-region session grant while the host reports the same region.
- **Phases** (`UiViewObservation.phase`): `load` is promptable only in `main.menu`/`main_menu`;
  `save`/`exit` only in `ingame.hud`, `ingame.options` (or legacy `city`). Any other phase is an
  explicit denial (`phase-not-allowed`) — the request is not queued.
- **Fail closed:** missing/invalid spec fields, unknown action/requester, zero ids, empty/control/
  angle-bracket names, invalid timeout, a second request while pending, or a modal that cannot be
  registered all deny and hand out nothing. Wrong-target `consume` revokes all consent.

## API contract

The service (`services.consent`) exposes; `mods-ui` mirrors the host-facing subset. All calls use dot
syntax; all values returned in receipts are copies.

```lua
request(spec) -> consentId | nil, errorCode
status(consentId) -> receipt | nil, errorCode          -- read-only poll, never blocks
resolve(consentId, "allow" | "allow-region" | "deny", {reason?}) -> ok, errorCode
consume(consentId, expected) -> grant | nil, errorCode  -- one-shot; expected = {action, regionId, cityId, cityUid}
handleEvent(event) -> ok                                -- routes the modal patch's DOM actions
revokeAll(reason) -> changed
observeContext({phase?, regionId?, cityUid?}) -> ok    -- host reports identity/phase changes
tick() -> ok                                            -- per-tick timeout + phase revocation
stop()                                                  -- revoke everything, remove the modal
```

`request(spec)`:

```lua
{
  action = "load" | "save" | "exit",
  regionId = <positive integer>, cityId = <positive integer>, cityUid = <positive integer>,
regionName = <1..consent.nameLength chars (default 80), no control chars or < >>,
cityName   = <1..consent.nameLength chars (default 80), no control chars or < >>,
  requester  = "MCP" | "DevTools" | "MCP / DevTools",  -- default "MCP / DevTools"
reason     = <optional 0..consent.reasonLength chars (default 160), no control chars>,  -- e.g. "outside configured scope"
timeoutSeconds = <optional integer in [consent.minTimeoutSeconds, consent.maxTimeoutSeconds]>,  -- defaults 10..600; default 120
}
```

The host composes `spec` from **validated catalog values**, never from MCP-supplied free text; the
requester label is a fixed allowlist and the action a closed enum.

`status(consentId)` returns the poll receipt:

```lua
{
  id = "c1", consentId = "c1", state = "pending"|"allowed"|"denied"|"timeout"|"consumed"|"revoked",
  action = "load", regionId = 6, cityId = 34, cityUid = 1026,
  regionName = "Riverbend", cityName = "East Shore",
  requester = "MCP", reason = "outside configured scope",
  scope = "none"|"city"|"region-session",
  createdAt = <unix seconds>, deadline = <unix seconds>, remainingMs = <integer>,
  decidedAt = <unix seconds|nil>, decisionReason = <token|nil>,
  consumedAt = <unix seconds|nil>, revokedReason = <token|nil>,
}
```

`consume(consentId, expected)` returns the grant only for an `allowed` record whose target matches:
`expected.action` and `expected.regionId` must match; for `scope = "city"`, `expected.cityId` and
`expected.cityUid` must match too (for `region-session` any city in the granted region is accepted).
`grant = { consentId, action, regionId, cityId, cityUid, regionName, cityName, requester, scope }`.
Error codes: `invalid-spec`, `phase-not-allowed`, `consent-busy`, `modal-unavailable`, `base-stopped`,
`not-found`, `not-pending`, `not-allowed-<state>`, `grant-mismatch`, `invalid-decision`.

## Modal UX and i18n

Title names the requester (`MCP access request — MCP`); the body states who asks, what will happen
(`load` city in region / `save` city / save-and-exit to the main menu), the exact region and city
names, the requester, the optional reason, the one-shot/no-persistence warning and the
region-session note. Footer: **Allow**, **Deny**, **Allow for this region (this session)**. Closing
the modal (close action) is a denial. Stale clicks (a consent id that is no longer pending) are
ignored. The body is rendered as plain `UiKit.Text` nodes with pre-validated names; no MCP string is
rendered as HTML. Strings live in `locs/en.toon` / `locs/pl.toon` (`consent*` keys) with embedded
English fallbacks when i18n is unavailable.

## Decision log

Emitted through the existing Luau `print` path (the host attributes it to the `simoder.base` mod log;
tests inject a sink):

```text
mcp-consent id=c1 action=load city=6/34/1026 decision=allow reason=user-allow scope=city
mcp-consent id=c2 action=load city=6/34/1026 decision=deny reason=user-deny scope=none
mcp-consent id=c3 action=load city=6/34/1026 decision=deny reason=timeout scope=none
mcp-consent id=none action=save city=6/34/1026 decision=deny reason=return-to-menu scope=region-session
```

`decision` is `allow` or `deny`; `reason` is a token (`user-allow`, `user-allow-region`, `user-deny`,
`timeout`, `phase-not-allowed`, `phase-changed`, `return-to-menu`, `city-changed`, `region-changed`,
`mod-reload`, `grant-mismatch`, `consent-busy`, `invalid-spec`, `modal-unavailable`,
`operator-cancel`); `scope` is `city`, `region-session` or `none`. Timeout receipts have
`state = "timeout"` and log `decision=deny reason=timeout`.

## Host wiring status in Simoder Alpha 0.4

Host-side wiring exists in the Simoder 0.4 tree; Base only provides the modal and its session copy:

- **Core state and receipt:** `crates/simoder-d3d9/src/consent.rs` owns `ConsentStore`, the
  `pendingConsent` receipt shape, `admit_load` and `admit_exit` gates. The receipt field names match
  the Base `status` receipt documented above (`deadlineUnix`, `remainingMs`, `consentId`, …).
- **Base modal adapter:** `BaseRuntimeHost` implements the host's `BaseConsentPrompt` port:
  `open` calls `mods-ui.requestConsent`, `poll` calls `consentStatus`, and `revoke` calls
  `revokeConsents`. The host pumps this bridge from its UI-sync ticks and reports phase/region/city
  changes so stale consent is revoked.
- **Admission path:** `host_scoped_game_operation` runs `admit_load` for `load-city` before building
  the router packet. A pending result returns the `PendingConsent` receipt and denies dispatch; a
  resumed allowed grant is consumed exactly once. `admit_exit` handles save/exit for a city admitted
  under a consent grant. The host's `ConsentStore` stays authoritative; a failed Base call leaves
  the host prompt pending until retry, denial or timeout. Base never admits or dispatches a game
  action.
- **MCP tool/transport layer:** the MCP host/tool layer in `Simoder-DevTools-MCP` consumes the
  `pendingConsent` receipt and the poll/retry contract; Base does not implement MCP transport or
  tool calls.
- **Build profile:** at the Alpha 0.4 baseline the host gates its automation host (including the
  consent bridge and game-operation callbacks) behind the `game-automation` Cargo feature. Base's
  contract and tests are independent of that host build profile; see Simoder's build documentation
  for which profile a given `d3d9.dll` ships.

## Validation

- `tests/services.luau` covers consent scenarios in the real Luau 0.654 VM (run from `Simoder-DevTools`:
  `cargo test -p simoder-base-packager --offline luau_dag_runner_and_services_suites_pass_in_real_luau_vm`):
  pending modal patch + body text/buttons, Allow/Deny/close event path, busy duplicate, one-shot
consume and double-consume refusal, wrong-city mismatch revocation, default 120 s timeout boundary, phase
  denial/revocation, region-session auto-allow/other-region prompt/same-region city change/region
  change revoke, city-change revocation, mod-reload revocation, invalid specs, and the `mods-ui`
  seam including per-tick timeout.
- Not covered by offline tests: real EAWebKit modal rendering/click routing, live MCP pending-consent
  flow, and real Vanilla/Sandbox admission — these remain host/game validation.
