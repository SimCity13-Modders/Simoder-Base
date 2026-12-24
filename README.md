# Simoder-Base

[![Download Latest (Nightly)](https://img.shields.io/github/last-commit/SimCity13-Modders/Simoder-Base/main?label=Download%20latest%20(nightly)&logo=github)](https://github.com/SimCity13-Modders/Simoder-Base/archive/refs/heads/main.zip)
[![Download Latest Release](https://img.shields.io/github/v/release/SimCity13-Modders/Simoder-Base?label=Download%20latest%20release&logo=github)](https://github.com/SimCity13-Modders/Simoder-Base/releases/latest)
[![Star](https://img.shields.io/github/stars/SimCity13-Modders/Simoder-Base?style=social)](https://github.com/SimCity13-Modders/Simoder-Base/stargazers)

**Simoder-Base** (`simoder.base`, version `0.4.0`) is the required, MIT-licensed pure-Luau semantic layer and declarative UI composition package for **Simoder Alpha 0.4**. It provides the in-game **Mods**, **Native DLL / Dev UI Trust**, **Region Mods**, and **Keybinds** UI, along with the shared `UiKit` and lifecycle/task abstractions used by sandboxed mods. No EA source code or game assets are included.

## Dependencies & Requirements

- **Runtime**: [Simoder](https://github.com/SimCity13-Modders/Simoder) Alpha 0.4 (`d3d9.dll` placed beside `SimCity.exe`).
- **End users**: No Rust, Node.js, or Luau build toolchain required — `Simoder-Base` runs directly inside Simoder's embedded sandboxed Luau VM.
- **Contributors rebuilding the UI bundle**: Node.js and a prepared `Simoder-DevTools-Authoring` checkout; see [docs/PACKAGING.md](docs/PACKAGING.md).
- **Optional Base budgets**: set the `SIMODER_BASE_LIMITS` environment variable to an inline JSON object or a path to a JSON file (at most 64 KiB) with optional `ui`, `dag`, `registry`, `consent` and `events` areas; unset or invalid values keep the documented defaults in [docs/LIMITS.md](docs/LIMITS.md).

## Installation

1. Install [Simoder](https://github.com/SimCity13-Modders/Simoder) (`d3d9.dll`) into `<SimCity Install>\SimCity\`.
2. Download `Simoder-Base` from the **Release** or **Nightly** badge above (or clone this repository).
3. Copy the contents into `<SimCity Install>\mods\simoder.base\` so that `mod.toml`, `scripts/`, and `ui/` live directly inside `mods\simoder.base\`:

```text
<SimCity Install>/
  mods/
    simoder.base/
      mod.toml
      package-files.json
      scripts/
      ui/
```

4. Launch SimCity. Simoder validates and boots `simoder.base` automatically on startup (with live hot-reload support when editing scripts or `ui/applicator.js`).

---

## Simoder 0.4 host and Simoder-Base responsibilities

Simoder builds the frozen per-mod `api` table in the host. Simoder-Base supplies the service objects and UI kit behind several of its entries; the host owns the rest.

- **Host-built (Simoder)**: `api.uiActions` (`set`/`get` generic owner-bound UI actions, interpreted by Base UI), `api.engine`, `api.hooks`, `api.time`, `api.renderer`, `api.settings`, `api.props`, `api.symbols`, `api.assets`, and the `api.keybinds` registration surface wired to Base's `keybind-dispatcher`.
- **Simoder-Base services**: `api.ui` (`ui-manager`, including `api.ui.kit`), `api.windows` (`window-manager`), `api.interfaces` (`mod-interfaces`), `api.devTools` (`dev-tools`), and `api.i18n` (`i18n`).
- **Applicator**: Base's EAWebKit applicator (`ui/applicator.js`, built from `ui/src/applicator`) renders the declarative patches the host sends to the game, applies Base-owned Claim City rows from the host's raw `claimOverlay` data, and interprets generic `uiActions` such as `intro.skip`.

0.4 Luau mods receive this `api` table. 0.4 JavaScript/TypeScript mods receive Simoder's `simoder` global; there is no `base` global or host-compiled `facade.luau` in 0.4. The pre-0.4 legacy facade is retained in `tests/facade.luau` for legacy contract tests only and is not packaged.

## Architecture & Included Services

- **Deterministic DAG Startup (`scripts/lib/dag.luau`)**: Boots critical core services (`values`, `tasks`, `lifecycle`, `registry`, `runtime-manager`) and optional services (`ui-manager`, `auto-updater`, `i18n`, `mod-interfaces`, `dev-tools`, `window-manager`, `keybind-dispatcher`, `consent`, `mods-ui`, `gallery-catalog`) with clean reverse shutdown. See [docs/DAG.md](docs/DAG.md).
- **Declarative UI Composition (`ui/applicator.js`, `scripts/lib/ui-kit.luau`)**: Strict-ES5 `EAWebKit` DOM reconciler supporting modals, tabs, search bars, badges, toggles, keybind capture buttons, and multi-mod slot composition (`launcher.menu`, `main.menu`, `ingame.options`, `region.actions`, `modal.overlay`).
- **Mods & Trust UI (`scripts/services/mods-ui.luau`, `scripts/services/mods-ui-keybinds.luau`)**: Unified in-game manager for authoring mods, per-region mod overrides, SHA-256 trust consent for Native `.dll` and `dev_ui` overlays, global/mod keybind rebinding, region-declaration failure surfacing, and concrete city-load failure alerts. A mod whose region declaration fails validation or mount shows a danger **`FAILED`** badge plus the bounded `[rule] region '…': reason` text on its Installed Mods card (`authoringMods[].regionFailure`), and a failure without a Mods entry gets its own `region_failure_<modId>` card from the host snapshot's `regionFailures`; healthy mods and script state are unchanged and a later clean pass clears the failure. A failed city load surfaces the loader's `loadFailure` DTO (concrete `reason`, `code`, `messageId`, `hint`, optional detail and ids) as a dismissible `load_failure_modal` instead of relying only on the generic retail message; a successful load clears it, so Vanilla/retail stays quiet.
- **Update orchestration (`scripts/services/auto-updater.luau`, `scripts/lib/updater/`)**: Base owns the abstract update provider, the GitHub provider adapter, update descriptors for Base, Simoder core and installed mods, cached update state, and the Mods UI update/manual-download cards. The host (`host.updates.check` / `host.updates.install`) owns repository allowlisting, GitHub metadata, version comparison, trusted SHA-256 selection, download, verification, staging and atomic installation; manual links use `host.system.openUrl`. Base ships no downloader, archive extractor or installer. See [docs/SERVICES.md](docs/SERVICES.md).
- **MCP consent prompt (`scripts/services/consent.luau`, [docs/CONSENT.md](docs/CONSENT.md))**: In-memory per-session Allow/Deny modal for out-of-scope MCP city `load`/`save`/`exit` actions (one-shot city grant or session-scoped region grant; deny-by-default, timeout, revoke on city change/return-to-menu/mod reload, decision log `mcp-consent …`). Simoder's host owns the authoritative admission decision and the bridge that drives this modal; Base only owns the modal and its session copy. See [docs/CONSENT.md](docs/CONSENT.md).
- **Cross-mod interfaces (`scripts/services/mod-interfaces.luau`)**: Base's `api.interfaces` brokers per-mod method exports, availability checks, reload/retirement safety, and the host-facing top-level `get(targetModId, name, minVersion)` used by Simoder's JS/TS bridge. See [docs/SERVICES.md](docs/SERVICES.md).
- **Sandboxed mod API (`api`)**: Frozen per-mod API table built by Simoder; Base contributes the services listed above and the shared `UiKit` (`api.ui.kit`). Intro-skip behavior is Base-owned under the `intro.skip` UI action (`api.uiActions.set("intro.skip", true)`); the host only carries the generic request. See [docs/SERVICES.md](docs/SERVICES.md) and [docs/UI_KIT.md](docs/UI_KIT.md).

## Documentation & Packaging

- [docs/DAG.md](docs/DAG.md) — Deterministic service startup and teardown contract
- [docs/SERVICES.md](docs/SERVICES.md) — Service boundaries, the host-built `api` split, `host.keybinds`, and the `mod-interfaces` contract
- [docs/CONSENT.md](docs/CONSENT.md) — MCP consent state machine, in-game modal, decision log and host wiring status
- [docs/UI_KIT.md](docs/UI_KIT.md) — Declarative `UiKit` components and JSX/TSX runtime definitions (`ui/jsx-runtime.d.ts`)
- [docs/LIMITS.md](docs/LIMITS.md) — Host-configurable Base UI, event, DAG, registry and consent budgets (via `SIMODER_BASE_LIMITS`) and their telemetry
- [docs/PACKAGING.md](docs/PACKAGING.md) — Deterministic offline USTAR packaging via `simoder-base-packager` in [Simoder-DevTools](https://github.com/SimCity13-Modders/Simoder-DevTools), and rebuilding the UI bundle
