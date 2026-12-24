/** @summary Unit tests for Base-owned Claim City row composition, overlay merge and generic UI actions. */
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import test from "node:test";

const bundle = fs.readFileSync(new URL("../ui/applicator.js", import.meta.url), "utf8");

function createEnv() {
    const makeEl = (tag) => {
        const el = {
            tagName: String(tag).toUpperCase(),
            _id: "",
            className: "",
            textContent: "",
            style: {},
            attributes: {},
            children: [],
            childNodes: [],
            parentNode: null,
            firstChild: null,
            setAttribute(k, v) { this.attributes[k] = String(v); },
            getAttribute(k) { return this.attributes[k] !== undefined ? this.attributes[k] : null; },
            removeAttribute(k) { delete this.attributes[k]; },
            appendChild(c) { c.parentNode = this; this.children.push(c); this.childNodes.push(c); this.firstChild = this.children[0] || null; return c; },
            insertBefore(c, ref) { c.parentNode = this; this.children.push(c); this.childNodes.push(c); this.firstChild = this.children[0] || null; return c; },
            removeChild(c) { const i = this.children.indexOf(c); if (i !== -1) this.children.splice(i, 1); this.firstChild = this.children[0] || null; c.parentNode = null; return c; },
            contains(target) { let cur = target; while (cur) { if (cur === this) return true; cur = cur.parentNode; } return false; },
            getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 }; },
            querySelector() { return null; },
            querySelectorAll() { return []; },
        };
        Object.defineProperty(el, "id", { get() { return this._id; }, set(v) { this._id = String(v); } });
        return el;
    };
    const document = {
        head: makeEl("head"), body: makeEl("body"),
        documentElement: { clientWidth: 1280, clientHeight: 720 },
        createElement: makeEl,
        getElementById: () => null,
        querySelectorAll: () => [],
        addEventListener() {}, removeEventListener() {},
    };
    const window = {
        document, innerWidth: 1280, innerHeight: 720,
        console: { log() {}, warn() {}, error() {} },
        scrui: { gUIManager: { mLocaleManager: { mLocaleCode: "en-us" }, FindControlByID: () => null } },
        simcity: {
            cLauncher3D: { mPreloadDone: true },
            gLoadingScreenUIHandler: { mRunning: false },
            gCurtainUIHandler: { mMoviePlaying: false },
            Client: { RequestGameData: () => false },
            kRegionalDefaultCityInfo: {
                CapeTrinity: { Enabled: 1, regionName: "AutomatedRegionTemplates.json!0x8e4a59b0", cities: { "1026": { coal: "0", water: "3" } } },
            },
        },
    };
    const ctx = vm.createContext({
        window, document, console: window.console,
        Object, Array, String, Number, Boolean, Math, JSON, Date, RegExp, Error, parseInt, parseFloat, isNaN,
    });
    const apply = vm.runInContext(bundle, ctx);
    return {
        window,
        sync(packet) {
            const raw = Object.assign({ op: "sync", revision: 1, reloadGen: 0, patches: [] }, packet);
            const reply = JSON.parse(apply(JSON.stringify(raw)));
            assert.equal(reply.ok, true, reply.error || "sync failed");
            return reply;
        },
    };
}

const CITY = {
    cityUid: 1397555202,
    nameKey: "city.test.name",
    descriptionKey: "city.test.description",
    ratings: { coal: 1, ore: 2, oil: 9, water: 0 },
    access: { rail: true, shipping: false },
    iconWidthFraction: 0.25,
    iconHeightFraction: 0.5,
    cityExtentMeters: 4096,
};

test("claim overlay builds the retail row from raw host data and never overwrites retail", () => {
    const env = createEnv();
    const reply = env.sync({
        claimOverlay: {
            templates: [{
                template: "mixedsizes",
                regionNameKey: "region.test.name",
                regionDescriptionKey: "region.test.description",
                cities: [CITY],
            }],
        },
    });
    assert.deepEqual(reply.claimOverlayV1, { status: "applied", templates: 1, cities: 1 });
    const reg = env.window.simcity.kRegionalDefaultCityInfo;
    assert.equal(reg.CapeTrinity.cities["1026"].water, "3");
    assert.equal(reg.CapeTrinity.__simoderClaimRatings, undefined);
    const row = reg.mixedsizes;
    assert.equal(row.__simoderClaimRatings, 1);
    assert.equal(row.Enabled, 1);
    assert.equal(row.regionLoadingImage, "mixedsizes_LoadingBackDrop.png");
    assert.equal(row.regionName, "mixedsizes.json!0x9a4270a8");
    assert.equal(row.regionDescription, "mixedsizes.json!0x16b93e3d");
    const city = row.cities["1397555202"];
    assert.equal(city.cityName, "mixedsizes.json!0xf809bded");
    assert.equal(city.cityDescription, "mixedsizes.json!0x0f4140d2");
    assert.equal(city.coal, "1");
    assert.equal(city.rawOre, "2");
    assert.equal(city.crudeOil, "3", "ratings clamp into the retail 0..=3 range");
    assert.equal(city.water, "0");
    assert.equal(city.rail, "true");
    assert.equal(city.shipping, "false");
    assert.equal(city.resources.length, 0);
    assert.equal(city.residentialDesirability, "0");
});

test("claim overlay refreshes its own row, keeps foreign rows and repairs mCityDefaultData", () => {
    const env = createEnv();
    const sim = env.window.simcity;
    sim.kRegionalDefaultCityInfo.foreign = { Enabled: 1, regionName: "foreign!0x1", cities: {} };
    sim.gGlobalUIHandler = { mRegionViewUIHandler: { mRegionData: { mRegionTypeName: "mixedsizes", mCityDefaultData: null } } };
    env.sync({ claimOverlay: { templates: [{ template: "foreign", regionNameKey: "r", regionDescriptionKey: "d", cities: [CITY] }, { template: "mixedsizes", regionNameKey: "r", regionDescriptionKey: "d", cities: [CITY] }] } });
    assert.equal(sim.kRegionalDefaultCityInfo.foreign.regionName, "foreign!0x1");
    assert.equal(sim.kRegionalDefaultCityInfo.mixedsizes.__simoderClaimRatings, 1);
    assert.equal(sim.gGlobalUIHandler.mRegionViewUIHandler.mRegionData.mCityDefaultData, sim.kRegionalDefaultCityInfo.mixedsizes);
    // Second application with the marker present refreshes its own row.
    env.sync({ claimOverlay: { templates: [{ template: "mixedsizes", regionNameKey: "region.test.name", regionDescriptionKey: "region.test.description", cities: [CITY] }] } });
    assert.equal(sim.kRegionalDefaultCityInfo.mixedsizes.regionName, "mixedsizes.json!0x9a4270a8");
});

test("claim overlay fails closed without the retail registry and is quiet without data", () => {
    const env = createEnv();
    delete env.window.simcity.kRegionalDefaultCityInfo;
    let reply = env.sync({ claimOverlay: { templates: [{ template: "mixedsizes", regionNameKey: "r", regionDescriptionKey: "d", cities: [CITY] }] } });
    assert.equal(reply.claimOverlayV1.status, "registry-missing");
    const quiet = createEnv();
    reply = quiet.sync({});
    assert.equal(reply.claimOverlayV1, null);
    assert.equal(quiet.window.simcity.kRegionalDefaultCityInfo.mixedsizes, undefined);
});

test("generic uiActions perform the intro skip; unknown ids and legacy alias are handled", () => {
    const env = createEnv();
    const sim = env.window.simcity;
    sim.gSessionManager = { skipped: false, SetSkipMovie(v) { this.skipped = v; } };
    env.sync({ uiActions: { "unknown.action": true } });
    assert.equal(sim.cLauncher3D.mSkipIntroMovie, undefined);
    env.sync({ uiActions: { "intro.skip": true } });
    assert.equal(sim.cLauncher3D.mSkipIntroMovie, true);
    assert.equal(sim.gSessionManager.skipped, true);
    // Legacy alias remains accepted while older host builds exist.
    const legacy = createEnv();
    legacy.sync({ skipIntro: true });
    assert.equal(legacy.window.simcity.cLauncher3D.mSkipIntroMovie, true);
});