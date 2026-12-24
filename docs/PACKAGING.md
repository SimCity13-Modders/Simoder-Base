# Offline Base artifact candidates

The Rust developer tool `simoder-base-packager` (owned by `Simoder-DevTools/crates/simoder-base-packager`) produces a deterministic,
unapproved Base archive candidate from this repository (Luau services plus the compiled EAWebKit UI bundle). The runtime and end users do not need developer build tools.
The tool never downloads, installs, updates Core selection, grants permissions or modifies an installed Base.
Simoder-Base ships the update provider abstraction (`scripts/lib/updater/`), the `auto-updater` orchestration
service and Mods UI update/manual-download cards, but no downloader, archive extractor or installer.
GitHub metadata, repository allowlisting, version comparison, trusted SHA-256 selection, artifact download,
verification, staging and atomic installation are owned by the host/Core (`host.updates`); manual update
links open in the system browser through `host.system.openUrl`. See [SERVICES.md](SERVICES.md).

From a prepared checkout, run from `Simoder-DevTools` and choose an existing ordinary local staging parent and
a fresh immediate child name:

```powershell
cargo run --release --bin simoder-base-packager -- --source C:\work\Simoder-Base --output C:\stage\base-candidate
cargo run --release --bin simoder-base-reader -- C:\stage\base-candidate\base.tar C:\stage\reader-receipt --source C:\work\Simoder-Base
```

`package-files.json` explicitly selects source membership and notice status.
It contains no trusted digest, key, URL or publisher approval. Unknown JSON
keys, duplicate decoded keys, folded duplicate names, traversal, streams,
noncanonical paths, unsupported file categories and unselected script files
are refused. Documentation, tests and developer tools are outside the payload.
The unchanged original `LICENSE` is the single notice member.

The finite profile matches the native archive reader: 3–65 regular members,
at most 4 MiB executable source, 64 KiB notice bytes and 8 MiB total archive.
Only canonical `mod.toml`, `locs/**/*.toon`, `scripts/**/*.luau`, `ui/**` bundle files (`.js`, `.ts`, `.d.ts`) and the single `LICENSE` notice are admitted.
USTAR metadata is fixed to mode 0644, uid/gid/mtime zero, empty user/group names
and no links, devices, extended headers or compression. Captured files are
ordered by canonical name. Payload bytes are preserved without newline or
encoding normalization.

The source and staging ancestry are opened component by component from a fixed
drive directory. Each later open/create is relative to the actual retained
ordinary directory handle and uses no-reparse semantics. Opened source files
must be ordinary disk files with one link, matching actual final volume/path
and retained identity; source handles deny write/delete sharing through the
finite capture and output operation. Directory enumeration is by actual handle,
not by following absolute mutable names. This does **not** claim that holding
directory handles freezes reparse metadata or makes the namespace immortal.
The captured map is an observed source scan; runtime trust remains independent.

The output directory and its files use exclusive fresh creation. Existing
directories/files are not adopted or overwritten. A failure can leave private
partial output for inspection; the tool never recursively deletes evidence or
replays an unknown write. Successful output contains `base.tar` and
`base.provenance.json`. Provenance records exact emitted size/digest, each
captured member, notice status and selector digest, and is explicitly marked
`unapproved-build-candidate`. It contains no private source paths.

The provenance file is **not** an input to runtime trust. Promotion requires
independent selection/review of the exact artifact and complete native content
map. Core's `SelectedBaseDependency` must never be synthesized from this emitted
sidecar, an imported archive or current installed files. Official source URLs
and signed Beta publishing remain separate decisions.

`Simoder-DevTools/crates/simoder-base-packager/tests/base_tests.rs` exercises the real Windows builder,
Luau 0.654 VM execution of `tests/runner.luau` and `tests/services.luau` (including `tests/updater.luau` and `tests/mods-ui-updates.luau`),
actual Core `Snapshot::Capture` roundtrip verification against independently
selected native pins (not generated provenance), determinism,
license preservation, unknown/duplicate selectors, no-overwrite, unselected script members,
traversal attempts, foreign maps and altered archive bytes.
These are source/package checks; they do not qualify live host update transport/installation,
uninstall, recovery, Base VM startup in the game or a real MCP client.

## Rebuilding the EAWebKit UI bundle

`ui/applicator.js` and `ui/applicator.js.map` are generated from `ui/src/applicator/index.ts` by
`tools/build-ui.mjs`. The script loads the pinned TypeScript build entry from a prepared
`Simoder-DevTools-Authoring` checkout, so point `SIMODER_AUTHORING_ROOT` at that checkout's root:

```powershell
$env:SIMODER_AUTHORING_ROOT = "<path to Simoder-DevTools-Authoring>"
node tools/build-ui.mjs
```

The build fails explicitly when `SIMODER_AUTHORING_ROOT` is unset, is not a directory, or does not
contain `tools/scripts/typescript/build.mjs`; there is no machine-specific default path. It also
rejects EAWebKit-2011-incompatible CSS in `ui/src/applicator/styles.css`, compiles an ES5 IIFE, and
atomically replaces `ui/applicator.js` and its source map. The source map embeds every source file
under `ui/src/applicator/`; rebuilding an unchanged tree reproduces identical bundle and map bytes,
so the bundle must never contain code absent from `ui/src/applicator/`.

The UI tests read `ui/applicator.js` directly; the anchor and tab tests transpile individual
TypeScript sources through the compiler named by `SIMODER_TYPESCRIPT_PATH` (for example the
`typescript` package inside that same authoring checkout's `tools/scripts/typescript/node_modules`):

```powershell
$env:SIMODER_TYPESCRIPT_PATH = "<path to typescript.js>"
node --test tests/*.test.mjs
```
