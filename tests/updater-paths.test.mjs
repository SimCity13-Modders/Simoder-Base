/** @summary Verify Simoder-Base ships the host-delegated update provider/UI and no Base download, extract or install path. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** @summary Read one repository-relative UTF-8 file. */
function read(rel) {
    return fs.readFileSync(path.join(root, rel), "utf8");
}

/** @summary List repository-relative regular files under one directory. */
function listFiles(rel) {
    const out = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
            const child = path.posix.join(dir, entry.name);
            if (entry.isDirectory()) { walk(child); } else if (entry.isFile()) { out.push(child); }
        }
    };
    walk(rel);
    return out;
}

const providerPath = "scripts/lib/updater/provider.luau";
const githubPath = "scripts/lib/updater/github-provider.luau";
const updaterPath = "scripts/services/auto-updater.luau";
const provider = read(providerPath);
const github = read(githubPath);
const updater = read(updaterPath);
const modsUi = read("scripts/services/mods-ui.luau");

// 1. Provider abstraction: exported types, concrete inheritance and a not-implemented abstract check.
assert.match(provider, /export type UpdateChannel\s*=\s*"release"\s*\|\s*"commit"/);
assert.match(provider, /export type UpdateCheckResult\s*=\s*\{[\s\S]*?installable: boolean[\s\S]*?planId: string\?/);
assert.match(provider, /export type ModUpdateDescriptor\s*=\s*\{[\s\S]*?repository: string\?[\s\S]*?channel: UpdateChannel\?/);
assert.match(provider, /function Provider:check\s*\(/);
assert.match(provider, /error\("Provider:check not implemented/);
assert.doesNotMatch(provider, /downloadUrl|downloadFile|extractZip|https?:\/\//i);

assert.match(github, /local Provider = require\("\.\/provider"\)/);
assert.match(github, /local GitHubProvider = setmetatable\(\{\},\s*\{\s*__index = Provider\s*\}\)/);
assert.match(github, /GitHubProvider\.__index = GitHubProvider/);
assert.match(github, /function GitHubProvider:check\s*\(/);
assert.match(github, /hostUpdates\.check,\s*"github",\s*modId,\s*repository,\s*channel,\s*version/);
assert.doesNotMatch(github, /downloadUrl|downloadFile|extractZip|host\.net|getJson|https?:\/\/|api\.github\.com/i);

// 2. Auto-updater owns descriptors, provider registry and state but delegates check/install to host.updates.
assert.match(updater, /local Provider = require\("\.\.\/lib\/updater\/provider"\)/);
assert.match(updater, /local GitHubProvider = require\("\.\.\/lib\/updater\/github-provider"\)/);
assert.match(updater, /github\s*=\s*GitHubProvider\.new\(\)/);
assert.match(updater, /SimCity13-Modders\/Simoder-Base/);
assert.match(updater, /SimCity13-Modders\/Simoder/);
assert.match(updater, /host\.updates/);
assert.match(updater, /hostUpdates\.install/);
assert.match(updater, /hostSystem\.openUrl/);
assert.match(updater, /openManualInstallUrl/);
assert.match(updater, /function getDescriptorForMod|local function getDescriptorForMod/);
assert.doesNotMatch(updater, /host\.net|host\.mods|hostNet|hostMods|downloadFile|extractZip|downloadUrl|browser_download_url|zipball|api\.github\.com|io\.open|os\.execute/i);
assert.match(updater, /\^https:\/\/\[\^%s\]\+\$/, "manual links must be restricted to absolute https URLs");

// 3. Mods UI restores update cards/actions and the manual update modal without any download/extract fallback.
assert.match(modsUi, /autoUpdater\.performUpdate\(spec\.modId\)/);
assert.doesNotMatch(modsUi, /performUpdate\([^)]*spec\.url|performUpdate\([^)]*targetDir/);
assert.match(modsUi, /"exec_update_" \.\. modId/);
assert.match(modsUi, /"manual_update_" \.\. modId/);
assert.match(modsUi, /action = "open_manual_modal"/);
assert.match(modsUi, /action = "open_manual_url"/);
assert.match(modsUi, /id = "manual_update_modal"/);
assert.match(modsUi, /t\.manualModalTitle/);
assert.match(modsUi, /releaseNotes/);
assert.match(modsUi, /installError/);
assert.match(modsUi, /autoUpdater\.openManualInstallUrl/);
assert.match(modsUi, /hostSystem\.openUrl/);
assert.doesNotMatch(modsUi, /downloadUrl|downloadFile|extractZip|host\.net/i);

// 4. No Base script contains direct network, archive-extraction, file-install or browser bypass code.
const forbiddenBasePatterns = [
    /downloadFile/i,
    /extractZip/i,
    /downloadUrl/i,
    /browser_download_url/i,
    /zipball_url/i,
    /api\.github\.com/i,
    /host\.net\b/i,
    /hostNet\b/,
    /io\.open\b/i,
    /io\.popen\b/i,
    /os\.execute\b/i,
    /os\.remove\b/i,
    /os\.rename\b/i,
];
for (const rel of listFiles("scripts").filter((file) => file.endsWith(".luau"))) {
    const text = read(rel);
    for (const pattern of forbiddenBasePatterns) {
        assert.doesNotMatch(text, pattern, rel + " must not match " + pattern);
    }
    assert.doesNotMatch(text, /hostNet\s*\.\s*downloadFile/, rel + " must not call hostNet.downloadFile");
    assert.doesNotMatch(text, /hostMods\s*\.\s*extractZip/, rel + " must not call hostMods.extractZip");
}

// 5. The init graph wires and exports the auto-updater and passes it to mods-ui.
const init = read("scripts/init.luau");
assert.match(init, /local AutoUpdater = require\("\.\/services\/auto-updater"\)/);
assert.match(init, /id = "auto-updater", dependencies = \{\}, critical = false/);
assert.match(init, /id = "mods-ui", dependencies = \{[^}]*"auto-updater"/);
assert.match(init, /\["auto-updater"\] = controller\.get\("auto-updater"\)/);
assert.doesNotMatch(init, /host\.(net|system)\b/);

// 6. Payload selector includes the updater members and every selected file exists exactly once.
const selector = JSON.parse(read("package-files.json"));
const seen = new Set();
for (const entry of selector.files) {
    assert.equal(seen.has(entry.path), false, "duplicate selector entry: " + entry.path);
    seen.add(entry.path);
    assert.equal(fs.existsSync(path.join(root, entry.path)), true, "selected file missing: " + entry.path);
}
for (const rel of [providerPath, githubPath, updaterPath]) {
    assert.equal(seen.has(rel), true, rel + " must be selected for the payload");
}
// Every script ships: Base can't start when a script it requires is missing from the package.
for (const script of listFiles("scripts").filter((file) => file.endsWith(".luau"))) {
    assert.equal(seen.has(script), true, script + " must be selected for the payload");
}
assert.equal(seen.has("tests/updater.luau"), false, "tests must stay outside the payload");
assert.equal(seen.has("tests/mods-ui-updates.luau"), false, "tests must stay outside the payload");

// 7. Localization catalogs restore every update string, including Polish diacritics.
const updateKeys = [
    "updateBadge", "updateAction", "updatingAction", "retryAction", "manualAction",
    "manualModalTitle", "manualInstructions", "openDownloadPage", "checkUpdatesLabel",
];
for (const rel of ["locs/en.toon", "locs/pl.toon"]) {
    const text = read(rel);
    for (const key of updateKeys) {
        assert.match(text, new RegExp("^" + key + ":", "m"), rel + " must define " + key);
    }
}
const pl = read("locs/pl.toon");
assert.match(pl, /^updateBadge: DOSTĘPNA AKTUALIZACJA$/m);
assert.match(pl, /^manualAction: Zainstaluj ręcznie$/m);
assert.match(pl, /^openDownloadPage: Otwórz stronę pobierania$/m);

// 8. Maintained docs describe Base orchestration/UI and host-owned update transport/installation.
const packaging = read("docs/PACKAGING.md");
assert.match(packaging, /auto-updater/);
assert.match(packaging, /no downloader, archive extractor or installer/i);
assert.match(packaging, /host\.updates/);
assert.doesNotMatch(packaging, /ships no updater/i);
const services = read("docs/SERVICES.md");
assert.match(services, /`auto-updater`/);
assert.match(services, /host\.updates/);
assert.match(services, /host\.system\.openUrl/);
assert.match(read("README.md"), /auto-updater/);

console.log("updater-paths: passed");
