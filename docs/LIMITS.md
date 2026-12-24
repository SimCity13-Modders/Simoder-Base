# Simoder-Base limits

This page lists the bounded budgets `Simoder-Base` enforces on mod-facing UI, events, console capture, the
service DAG, the registry and consent. Each budget is both **defaulted** and **configurable from
host-provided configuration**; when a live stream or buffer cannot reject an input, the drop or truncation
is counted and reported instead of happening silently. Simoder and the game engine may impose additional
limits.

## Host-provided configuration

- **Host source:** Simoder reads the `SIMODER_BASE_LIMITS` environment variable once. Its value is either an
  inline JSON object or a path to a JSON file (at most 64 KiB) with optional `ui`, `dag`, `registry`,
  `consent` and `events` areas. The parsed object is exposed to the Base Luau VM as
  `__simoder_base.config.base.limits`; its `events` area is also forwarded in a UI sync packet as
  `packet.limits = { events: <events area> }`. When `SIMODER_BASE_LIMITS` is unset or invalid, the host
  supplies no configuration and the documented defaults apply.
- **Luau services** resolve budgets once when the Base service graph starts from
  `__simoder_base.config.base.limits`.
- **EAWebKit UI capture** resolves `events` budgets from `packet.limits.events`.
- Every field is optional. Values must be finite integers inside the safe range listed below; an
  out-of-range integer is **clamped** to the nearest safe bound, a non-integer/invalid value falls back to
  the default, and unknown areas/fields are ignored. Configuration diagnostics are counted in telemetry
  (`config.invalid`, `config.clamped`, `config.unknown`, `config.invalidConfig`) and the first few are
  written to the bounded Base mod log.

Example `SIMODER_BASE_LIMITS` JSON (all keys optional; values shown are the defaults):

```json
{
  "ui": {
    "nodeDepth": 32, "nodesPerPatch": 2048, "textLength": 4096, "classNameLength": 256,
    "selectOptions": 128, "drawableStates": 8, "styleEntries": 32, "styleKeyLength": 64,
    "styleValueLength": 128, "expandedIds": 256, "layoutRefs": 256, "columns": 64, "cells": 64,
    "listItems": 256, "anchorGap": 256, "idLength": 128
  },
  "dag": { "modules": 64, "idLength": 64 },
  "registry": {
    "descriptors": 64, "managers": 64, "managerIdLength": 64, "stringLength": 128,
    "maxResultBytes": 1048576
  },
  "consent": {
    "records": 32, "nameLength": 80, "reasonLength": 160, "minTimeoutSeconds": 10,
    "maxTimeoutSeconds": 600, "defaultTimeoutSeconds": 120
  },
  "events": { "queue": 64, "consoleLogEntries": 64, "consoleMessageLength": 512, "bridgeRecords": 512 }
}
```

## UI patches (`scripts/services/ui-manager.luau`, `ui/src/applicator/`)

Over-budget UI input is rejected with the listed error code; every over-budget rejection is counted under
`violations[<budget key>]` in `ui-manager.telemetry()` and the first occurrence per key is logged.

| Field | Default | Safe range | Behavior when exceeded |
| --- | --- | --- | --- |
| `ui.idLength` | 128 | 16–1024 | Owner/patch/view/slot/target IDs longer than the budget are rejected (`UI_INVALID_*`) |
| `ui.nodeDepth` | 32 | 1–128 | Rejected (`UI_NODE_DEPTH_EXCEEDED`) |
| `ui.nodesPerPatch` | 2,048 | 1–16,384 | Rejected (`UI_NODE_COUNT_EXCEEDED`) |
| `ui.textLength` | 4,096 | 16–65,536 | Text-like fields (`text`, `label`, `title`, `badge`, `tooltip`, `id`, `action`, option/cell text, …) rejected (`UI_INVALID_TEXT_*`) |
| `ui.classNameLength` | 256 | 8–4,096 | Rejected (`UI_INVALID_CLASS_NAME`); characters must also match `[A-Za-z0-9_- ]` |
| `ui.selectOptions` | 128 | 1–4,096 | Rejected (`UI_TOO_MANY_OPTIONS`) |
| `ui.drawableStates` | 8 | 1–64 | Rejected (`UI_INVALID_DRAWABLE_STATES`); at least one state is still required |
| `ui.anchorGap` | 256 | 0–4,096 | Rejected (`UI_INVALID_ANCHOR`) |
| `ui.styleEntries` | 32 | 0–1,024 | Valid style entries beyond the budget reject the patch (`UI_TOO_MANY_STYLE_ENTRIES`); no silent omission |
| `ui.styleKeyLength` / `ui.styleValueLength` | 64 / 128 | 8–256 / 8–1,024 | Entries outside the key syntax or value allowlist (`; { } < >`, `url(`, `expression(`, `javascript:`, `@import`, length) are ignored and counted as `drops["ui.styleInvalid"]` |
| `ui.expandedIds`, `ui.layoutRefs` | 256 each | 1–4,096 | Rejected (`UI_TOO_MANY_EXPANDED_IDS` / `UI_TOO_MANY_LAYOUT_REFS`) |
| `ui.columns`, `ui.cells` | 64 each | 1–1,024 / 1–4,096 | Rejected (`UI_TOO_MANY_COLUMNS` / `UI_TOO_MANY_CELLS`); unknown column entry shapes are ignored and counted as `drops["ui.columnsInvalid"]` |
| `ui.listItems` | 256 | 1–4,096 | Rejected for `rows`, `items`, `slides`, `toolbar`, `tabs` (`UI_TOO_MANY_ROWS`, `UI_TOO_MANY_ITEMS`, `UI_TOO_MANY_SLIDES`, `UI_TOO_MANY_TOOLBAR`, `UI_TOO_MANY_TABS`) |

`ui-manager.limits()` returns the resolved UI budgets and `ui-manager.telemetry()` returns the full
configuration/violation/drop snapshot. Unknown node properties, forbidden raw HTML/script keys and
invalid primitive types keep their existing structural rejection codes.

## Events, console logs and bridge capture (`ui/src/applicator/limits.ts`)

The EAWebKit applicator reads `packet.limits.events` (defaults apply when absent) and reports telemetry
in every sync reply as `limitsTelemetry` (also kept on `window.__simoderUiHost`).

| Field | Default | Safe range | Behavior when exceeded |
| --- | --- | --- | --- |
| `events.queue` | 64 | 1–4,096 | Events raised while the host queue is full are dropped and counted as `eventQueueDropped` until the next sync drains the queue |
| `events.consoleLogEntries` | 64 | 1–4,096 | Console entries raised while the buffer is full are dropped and counted as `consoleLogsDropped` until the next sync drains it |
| `events.consoleMessageLength` | 512 | 16–16,384 | Messages are truncated to the budget plus `...` and counted as `consoleLogsTruncated` |
| `events.bridgeRecords` | 512 | 16–16,384 | Bridge-capture records evict the oldest record from the largest channel; evictions stay counted in `bridgeCapture.counts[channel].dropped` (existing bounded capture design) |

`limitsTelemetry` contains `limits`, `config` (`invalid`, `clamped`, `unknown`, `diagnostics`) and the
cumulative `eventQueueDropped`, `consoleLogsDropped` and `consoleLogsTruncated` counters. The bridge
capture keeps its per-channel `observed`/`retained`/`dropped` counters under `host.bridgeCapture.counts`.

## Service DAG (`scripts/lib/dag.luau`)

`Dag.start(modules, requiredCriticalIds, options)` accepts an optional `options.budgets` resolved budget
object (the Base graph passes its host-resolved budgets); direct callers get the defaults. Module records,
dependency lists and required-critical lists are dense ordinary arrays without metatables.

| Field | Default | Safe range | Behavior when exceeded |
| --- | --- | --- | --- |
| `dag.modules` | 64 | 1–1,024 | Dense arrays/lists above the budget are rejected (`BASE_DAG_LIMIT`) and counted as `violations["dag.limit"]` |
| `dag.idLength` | 64 | 8–512 | Module/dependency IDs match `[a-z][a-z0-9-]*` and at most this many bytes; otherwise rejected (`BASE_DAG_ID`) and counted as `violations["dag.id"]` |

Malformed or sparse arrays remain rejected as `BASE_DAG_ARRAY` (`violations["dag.array"]`). Missing
dependencies, self-links, cycles, duplicate IDs and required-critical violations keep their existing
`BASE_DAG_*` codes. The controller exposes `limits()` with the effective `modules` and `idLength`. See
[DAG.md](DAG.md) for the full startup/teardown contract.

## Registry (`scripts/services/registry.luau`)

| Field | Default | Safe range | Behavior when exceeded |
| --- | --- | --- | --- |
| `registry.descriptors` | 64 | 1–1,024 | Rejected (`BASE_DESCRIPTOR_INVALID`), counted as `violations["registry.descriptors"]` |
| `registry.stringLength` | 128 | 8–2,048 | Descriptor string fields are 1–`stringLength` bytes; otherwise rejected (`BASE_DESCRIPTOR_INVALID`), counted as `violations["registry.stringLength"]` |
| `registry.maxResultBytes` | 1,048,576 | 1–16,777,216 | Descriptor `maxResultBytes` integer above the budget rejected (`BASE_DESCRIPTOR_INVALID`), counted as `violations["registry.maxResultBytes"]` |
| `registry.managers` | 64 | 1–1,024 | Installing another singleton manager rejected (`BASE_MANAGER_INVALID`), counted as `violations["registry.managers"]` |
| `registry.managerIdLength` | 64 | 8–512 | Manager IDs must match `^[a-z][a-z0-9-]*$` within the budget; otherwise rejected (`BASE_MANAGER_INVALID`), counted as `violations["registry.managerIdLength"]` |

`registry.limits()` returns the effective registry budgets and `registry.telemetry()` returns the shared
configuration/violation snapshot.

## Consent (`scripts/services/consent.luau`)

| Field | Default | Safe range | Behavior when exceeded |
| --- | --- | --- | --- |
| `consent.records` | 32 | 1–512 | The oldest non-pending/non-allowed record is pruned and counted as `drops["consent.records"]`; if every retained record is active, the new request fails (`consent-busy`) and is counted as `violations["consent.records"]` |
| `consent.nameLength` | 80 | 8–1,024 | Region / city names must be 1–`nameLength` characters; otherwise `invalid-spec` |
| `consent.reasonLength` | 160 | 1–4,096 | Optional reason must be at most this many characters; otherwise `invalid-spec` |
| `consent.minTimeoutSeconds` / `consent.maxTimeoutSeconds` | 10 / 600 | 1–600 / 1–86,400 | `timeoutSeconds` must be an integer within the effective range; otherwise `invalid-spec`. If a host config sets minimum above maximum, both reset to defaults with an `invalid` diagnostic |
| `consent.defaultTimeoutSeconds` | 120 | 1–86,400 | Default request timeout; clamped into the effective `[min, max]` range with a `clamped` diagnostic |

`consent.limits()` returns the effective consent budgets and `consent.telemetry()` returns the shared
configuration/violation/drop snapshot. Consent state remains in memory only.

## Cross-mod interfaces (`scripts/services/mod-interfaces.luau`)

Interface names must be non-empty and contain no `:`, `/` or whitespace; versions must be integers
>= 1. A mod exports one method table at a time; a new export replaces the previous one for that
mod. See [SERVICES.md](SERVICES.md) for the `get`/reload/retirement contract.

## Native controls

Native layout and control references are declared in `scripts/lib/ui-kit.luau` (`GameUi`) and
`scripts/services/ui-manager.luau` (`LEGACY_ALIAS_MAP`); see [UI_KIT.md](UI_KIT.md). Base does not
currently read a shared control catalog file.

## Telemetry and logging

- The resolved budget object (`scripts/lib/budgets.luau`) records configuration diagnostics and per-key
  `violations`, `drops` and `truncations`; `report()` returns a detached snapshot.
- The first occurrence of each limit rejection/drop/truncation key is printed once to the bounded Base
  mod log (`simoder.base budget rejection|drop|truncation: <key>`); configuration problems print before
  the graph starts (`simoder.base limits config <kind>: <key> ...`).
- `ui-manager.telemetry()` and `registry.telemetry()` expose the service graph's shared Base snapshot
  (in `scripts/init.luau` this includes DAG and consent events resolved from the same host configuration).
  `consent.telemetry()` and `ui-manager.limits()`/`registry.limits()` expose per-service views.
- The EAWebKit applicator returns `limitsTelemetry` in each sync reply and keeps cumulative counters on
  `window.__simoderUiHost` for host diagnostics.
