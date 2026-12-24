/** @summary Unit tests for the loading-window status: phase→stage mapping, indeterminate/determinate gating, localized status resolution, and slot add/remove lifecycle. */
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import test from "node:test";

const bundle = fs.readFileSync(new URL("../ui/applicator.js", import.meta.url), "utf8");

function createLoadingEnv(opts = {}) {
    const byId = {};
    const makeEl = (tag) => {
        const el = {
            tagName: String(tag).toUpperCase(),
            _id: "",
            className: "",
            textContent: "",
            src: "",
            style: {},
            attributes: {},
            children: [],
            childNodes: [],
            parentNode: null,
            firstChild: null,
            offsetHeight: 0,
            setAttribute(k, v) { this.attributes[k] = String(v); },
            getAttribute(k) { return this.attributes[k] !== undefined ? this.attributes[k] : null; },
            removeAttribute(k) { delete this.attributes[k]; },
            appendChild(c) {
                if (c.parentNode) c.parentNode.removeChild(c);
                c.parentNode = this;
                if (c.id) byId[c.id] = c;
                this.children.push(c);
                this.childNodes.push(c);
                this.firstChild = this.children[0] || null;
                return c;
            },
            insertBefore(c, ref) {
                if (c.parentNode) c.parentNode.removeChild(c);
                c.parentNode = this;
                if (c.id) byId[c.id] = c;
                const idx = ref ? this.children.indexOf(ref) : -1;
                if (idx === -1) { this.children.push(c); this.childNodes.push(c); }
                else { this.children.splice(idx, 0, c); this.childNodes.splice(idx, 0, c); }
                this.firstChild = this.children[0] || null;
                return c;
            },
            removeChild(c) {
                const idx = this.children.indexOf(c);
                if (idx !== -1) { this.children.splice(idx, 1); this.childNodes.splice(idx, 1); }
                this.firstChild = this.children[0] || null;
                c.parentNode = null;
                if (c._id && byId[c._id] === c) delete byId[c._id];
                return c;
            },
            contains(target) {
                let cur = target;
                while (cur) { if (cur === this) return true; cur = cur.parentNode; }
                return false;
            },
            getBoundingClientRect() {
                return { left: 0, top: 0, right: 260, bottom: 20, width: 260, height: 20 };
            },
            querySelector(sel) {
                return this.querySelectorAll(sel)[0] || null;
            },
            querySelectorAll(sel) {
                const out = [];
                const wantAttr = sel.startsWith("[") && sel.endsWith("]") ? sel.slice(1, -1) : null;
                const wantClass = sel.startsWith(".") ? sel.slice(1) : null;
                const wantTag = !wantAttr && !wantClass ? sel.toUpperCase() : null;
                const walk = (n) => {
                    for (const ch of n.children || []) {
                        const cls = String(ch.className || "").split(/\s+/);
                        if ((wantAttr && ch.getAttribute(wantAttr) !== null)
                            || (wantClass && cls.includes(wantClass))
                            || (wantTag && ch.tagName === wantTag)) {
                            out.push(ch);
                        }
                        walk(ch);
                    }
                };
                walk(this);
                return out;
            },
        };
        Object.defineProperty(el, "id", {
            get() { return this._id; },
            set(v) { this._id = String(v); if (v) byId[this._id] = this; },
        });
        return el;
    };

    const document = {
        head: makeEl("head"),
        body: makeEl("body"),
        documentElement: { clientWidth: 1280, clientHeight: 720 },
        createElement: makeEl,
        getElementById: (id) => byId[id] || null,
        querySelectorAll: (sel) => document.body.querySelectorAll(sel),
        addEventListener() {},
        removeEventListener() {},
    };

    const gameLoadingOwner = makeEl("div");
    document.body.appendChild(gameLoadingOwner);
    const window = {
        document,
        innerWidth: 1280,
        innerHeight: 720,
        __simoderUiHost: { events: [] },
        console: { log() {}, warn() {}, error() {} },
        scrui: {
            gUIManager: {
                mLocaleManager: { mLocaleCode: opts.locale || "en-us" },
                FindControlByID: (id) => id === 247691120 || id === 247149506
                    ? { mRootElement: gameLoadingOwner } : null,
            },
        },
    };

    const env = {
        apply: null,
        window,
        document,
        configure({ preloadDone = true, running = false, finalized = false, boxId = 0, cityUid = null,
            regionId = null, progress = undefined, launcher = {}, locale = "en-us", terrainVisible = false,
            quipBounds = null, tipBounds = null, gameDocument = true } = {}) {
            const handler = {
                mRunning: running,
                FindControlByID(id) {
                    if (id === 254076741) return { GetAbsoluteVisibility: () => terrainVisible };
                    const rect = id === 247143573 ? quipBounds : id === 248034197 ? tipBounds : null;
                    return rect ? { mRootElement: { getBoundingClientRect: () => rect } } : null;
                },
            };
            if (progress !== undefined) handler.mLoadingProgress = progress;
            window.simcity = {
                cLauncher3D: { ...launcher, mPreloadDone: preloadDone },
                gMyGamesUIHandler: gameDocument ? handler : null,
                gLoadingScreenUIHandler: handler,
                gCurtainUIHandler: { mMoviePlaying: false },
                gUpdater: null,
            };
            window.Client = {
                RequestGameData(q) {
                    if (q === "isLoadingFinalized") return finalized;
                    if (q === "activeBoxId") return boxId;
                    if (q === "ActiveCityUID") return cityUid;
                    if (q === "RegionID") return regionId;
                    return null;
                },
            };
            window.scrui.gUIManager.mLocaleManager.mLocaleCode = locale;
        },
        observe() {
            const res = JSON.parse(env.apply(JSON.stringify({ op: "observe", revision: 0, reloadGen: 0, patches: [] })));
            assert.equal(res.ok, true, res.error || "observe failed");
            return res.observation;
        },
        sync(rev = 1, gameLayouts = {}) {
            const res = JSON.parse(env.apply(JSON.stringify({ op: "sync", revision: rev, reloadGen: 0, patches: [], gameLayouts })));
            assert.equal(res.ok, true, res.error || "sync failed");
            return res;
        },
    };

    const ctx = vm.createContext({
        window,
        document,
        console: window.console,
        Object, Array, String, Number, Boolean, Math, JSON, Date, RegExp, Error,
        parseInt, parseFloat, isNaN,
    });
    env.apply = vm.runInContext(bundle, ctx);
    return env;
}

test("city readiness requires explicit finalization and all engine IDs", () => {
    const env = createLoadingEnv();
    env.configure({ boxId: 34, cityUid: 1026, regionId: 6, running: true, finalized: false });
    assert.deepEqual(env.sync().cityReadinessV1, { state: "not-ready" });
    env.configure({ boxId: 34, cityUid: null, regionId: 6, finalized: true });
    assert.equal(env.sync().cityReadinessV1, null);
    env.configure({ boxId: 34, cityUid: "1026", regionId: 6, finalized: true });
    assert.deepEqual(env.sync().cityReadinessV1, { state: "ready", cityId: 34, cityUid: 1026, regionId: 6 });
    env.configure({ boxId: 34, cityUid: 1026, regionId: 6, finalized: '"true"' });
    assert.equal(env.sync().cityReadinessV1, null);
    env.configure({ boxId: 0, finalized: false });
    assert.deepEqual(env.sync().cityReadinessV1, { state: "not-ready" });
    env.configure({ boxId: null, finalized: false });
    assert.equal(env.sync().cityReadinessV1, null);
});

test("city readiness is only reported from the game document", () => {
    const env = createLoadingEnv();
    env.configure({ boxId: 34, cityUid: 1026, regionId: 6, running: true, finalized: true, gameDocument: false });
    assert.equal(env.sync().cityReadinessV1, null);
});

test("phase observer maps observable loading signals to coarse stages", () => {
    const env = createLoadingEnv();
    env.configure({ preloadDone: false, running: false, finalized: false });
    assert.equal(env.observe().phase, "loading");
    assert.deepEqual(env.observe().loading, { visible: true, stage: "init", progress: null });

    env.configure({ preloadDone: true, running: true, finalized: false });
    assert.equal(env.observe().phase, "loading");
    assert.equal(env.observe().loading.stage, "waiting");

    env.configure({ preloadDone: true, running: true, finalized: true });
    assert.equal(env.observe().phase, "loading");
    assert.equal(env.observe().loading.stage, "finalizing");

    env.configure({ preloadDone: false, launcher: { mIsPreloadFinished: false } });
    assert.deepEqual(env.observe().loading, { visible: true, stage: "error", progress: null });

    // Fix the conflation: a finalized, hidden loading screen must NOT fall through to `loading`.
    env.configure({ preloadDone: true, running: false, finalized: true, boxId: 0 });
    const done = env.observe();
    assert.equal(done.phase, "main.menu");
    assert.equal(done.loading, null);
});

test("startup finalization clears the last measured progress", () => {
    const env = createLoadingEnv();
    const entries = [{}, {}];
    env.configure({ preloadDone: false, launcher: {
        mLoader: { mPreloadId: 1, mPreloadEntries: entries, mToPreload: [null, entries[1]] },
    } });
    env.sync(1);
    assert.equal(env.document.body.querySelectorAll(".simoder-loading-status-percent")[0].textContent, "50%");

    env.configure({ preloadDone: false, launcher: { mIsPreloadFinished: true } });
    const result = env.sync(2);
    assert.deepEqual(result.observation.loading, { visible: true, stage: "finalizing", progress: null });
    assert.equal(env.document.body.querySelectorAll(".simoder-loading-status-percent").length, 0);
    assert.ok(result.consoleLogs.some((log) => JSON.stringify(log).includes("stage=finalizing")));
});

test("region terrain stage follows the native region-creation indicator", () => {
    const env = createLoadingEnv();
    env.configure({ running: true, terrainVisible: true, locale: "pl-pl" });
    const result = env.sync(1);
    assert.deepEqual(result.observation.loading, { visible: true, stage: "region-terrain", progress: null });
    assert.equal(env.document.body.querySelectorAll(".simoder-loading-status-text")[0].textContent,
        "Przygotowywanie terenu regionu\u2026");

    env.configure({ running: true, terrainVisible: false });
    assert.equal(env.observe().loading.stage, "waiting");
    env.configure({ running: false, finalized: true, terrainVisible: true });
    assert.equal(env.observe().loading, null);
});

test("city loading status stays between the quip and the tips panel", () => {
    const env = createLoadingEnv();
    env.configure({ running: true, quipBounds: { top: 400, bottom: 430 }, tipBounds: { top: 610, bottom: 650 } });
    env.sync(1);
    const slot = env.document.body.querySelector(".simoder-slot-loading");
    assert.equal(slot.getAttribute("data-simoder-city-loading"), "");
    assert.equal(slot.style.top, "517px");
    assert.equal(slot.style.visibility, "");

    env.configure({ running: true, quipBounds: { top: 400, bottom: 430 }, tipBounds: { top: 460, bottom: 500 } });
    env.sync(2);
    assert.equal(env.document.body.querySelector(".simoder-slot-loading").style.visibility, "hidden");

    env.configure({ preloadDone: false });
    env.sync(3);
    const curtainSlot = env.document.body.querySelector(".simoder-slot-loading");
    assert.equal(curtainSlot.getAttribute("data-simoder-city-loading"), null);
    assert.equal(curtainSlot.style.top, "");
});

test("progress comes from either the panel barrier or the active request batch", () => {
    const env = createLoadingEnv();

    env.configure({ preloadDone: true, running: true, finalized: false });
    assert.equal(env.observe().loading.progress, null);

    env.configure({ preloadDone: true, running: true, finalized: false, progress: 0.42 });
    assert.equal(env.observe().loading.progress, null);
    const launcher = {
        mPreloadTimers: { preload: 1 },
        mPanels: {
            MY_GAMES_PANEL: { controller: {} },
            PROFILE_PANEL: { controller: null },
            SIMCITYWORLD_MENU: { controller: {} },
        },
    };
    env.configure({ preloadDone: false, launcher });
    assert.deepEqual(env.observe().loading.work, { stage: "launcher-panels", completed: 2, total: 3 });
    const entries = [{}, {}, {}];
    launcher.mLoader = { mPreloadId: 1, mPreloadEntries: entries, mToPreload: [null, entries[1], entries[2]] };
    env.configure({ preloadDone: false, launcher });
    assert.deepEqual(env.observe().loading.work, { stage: "launcher-data", completed: 1, total: 3 });
    launcher.mLoader.mToPreload[1] = {};
    assert.equal(env.observe().loading.progress, null);
});

test("loading slot renders localized status and indeterminate bar with no percentage", () => {
    const env = createLoadingEnv();

    env.configure({ preloadDone: true, running: true, finalized: false, locale: "en-us" });
    env.sync(1);
    assert.equal(env.document.body.querySelectorAll(".simoder-slot-loading").length, 1);
    assert.equal(env.document.body.querySelectorAll(".simoder-loading-status-text")[0].textContent, "Loading\u2026");
    assert.equal(env.document.body.querySelectorAll(".simoder-progress-indeterminate").length, 1);
    assert.equal(env.document.body.querySelectorAll(".simoder-loading-status-percent").length, 0);

    env.configure({ preloadDone: true, running: true, finalized: false, locale: "pl-pl" });
    env.sync(2);
    assert.equal(env.document.body.querySelectorAll(".simoder-loading-status-text")[0].textContent, "Wczytywanie\u2026");
});

test("a measured progress renders a determinate native bar plus a percentage", () => {
    const env = createLoadingEnv();
    const owner = env.document.createElement("div");
    env.document.body.appendChild(owner);
    const manager = env.window.scrui.gUIManager;
    manager.FindControlByID = (id) => id === 247691120 ? { mRootElement: owner } : null;
    manager.GetRootWindow = () => ({});
    const widths = [];
    env.window.scrui.cControlBase = { Deserialize(tree) {
        assert.equal(tree.comment, "native test layout");
        return {
            mRootElement: env.document.createElement("div"), SetPosition() {}, DestroyControl() {},
            FindControlByID: (id) => id === 242323479
                ? { SetPosition(_x, _y, width) { widths.push(width); } } : null,
        };
    } };
    const layouts = { "Layouts/Region/ProgressBar_horizontal.js": { comment: "native test layout" } };
    const entries = [{}, {}, {}, {}];
    const loader = { mPreloadId: 1, mPreloadEntries: entries, mToPreload: entries.slice() };
    loader.mToPreload[0] = null;
    env.configure({ preloadDone: false, launcher: { mLoader: loader } });
    env.sync(1, layouts);
    assert.equal(env.document.body.querySelectorAll(".simoder-loading-status-percent")[0].textContent, "25%");
    assert.equal(env.document.body.querySelectorAll(".simoder-slot-loading")[0].parentNode, owner);
    loader.mToPreload[1] = null;
    env.sync(1, layouts);
    assert.equal(env.document.body.querySelectorAll(".simoder-loading-status-percent")[0].textContent, "50%");
    assert.deepEqual(widths, [65, 130]);
    assert.equal(env.document.body.querySelectorAll(".simoder-progress-indeterminate").length, 0);
});

test("loading slot is removed cleanly when the loading phase completes", () => {
    const env = createLoadingEnv();
    env.configure({ preloadDone: true, running: true, finalized: false });
    env.sync(1);
    assert.equal(env.document.body.querySelectorAll(".simoder-slot-loading").length, 1);

    env.configure({ preloadDone: true, running: false, finalized: true, boxId: 0 });
    env.sync(2);
    assert.equal(env.document.body.querySelectorAll(".simoder-slot-loading").length, 0);
});

test("the loading slot follows its native owner without a progress change", () => {
    const env = createLoadingEnv();
    const manager = env.window.scrui.gUIManager;
    manager.FindControlByID = () => null;
    env.configure({ preloadDone: true, running: true });
    env.sync(1);
    assert.equal(env.document.body.querySelectorAll(".simoder-slot-loading").length, 0);

    const owner = env.document.createElement("div");
    env.document.body.appendChild(owner);
    manager.FindControlByID = id => id === 247149506 ? { mRootElement: owner } : null;
    env.sync(1);
    assert.equal(env.document.body.querySelectorAll(".simoder-slot-loading")[0].parentNode, owner);
});
