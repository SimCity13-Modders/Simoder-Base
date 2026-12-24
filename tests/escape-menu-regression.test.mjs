/** @summary Regression unit tests for Issue #14 (in-game ESC menu layout shift, animation race, hot-reload recovery, and UI abstraction). */
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import test from "node:test";

const bundle = fs.readFileSync(new URL("../ui/applicator.js", import.meta.url), "utf8");

function createEscDomEnv() {
    const events = [];
    const byId = {};
    const makeEl = (tag) => {
        const el = {
            tagName: String(tag).toUpperCase(),
            _id: "",
            className: "",
            textContent: "",
            nodeType: 1,
            style: {},
            attributes: {},
            children: [],
            childNodes: [],
            parentNode: null,
            firstChild: null,
            setAttribute(k, v) {
                this.attributes[k] = String(v);
                if (k === "id") this.id = String(v);
            },
            getAttribute(k) { return this.attributes[k] !== undefined ? this.attributes[k] : null; },
            removeAttribute(k) {
                delete this.attributes[k];
                if (k === "id") {
                    if (this._id && byId[this._id] === this) delete byId[this._id];
                    this._id = "";
                }
            },
            appendChild(c) {
                if (c.parentNode) c.parentNode.removeChild(c);
                c.parentNode = this;
                this.children.push(c);
                this.childNodes.push(c);
                this.firstChild = this.children[0] || null;
                return c;
            },
            insertBefore(c, ref) {
                if (c.parentNode) c.parentNode.removeChild(c);
                c.parentNode = this;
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
            },
            contains(target) {
                let cur = target;
                while (cur) { if (cur === this) return true; cur = cur.parentNode; }
                return false;
            },
            cloneNode(deep) {
                const copy = makeEl(this.tagName);
                copy.className = this.className;
                copy.textContent = this.textContent;
                copy.style = { ...this.style };
                copy.attributes = { ...this.attributes };
                if (this._id) copy.id = this._id;
                if (deep) {
                    for (const ch of this.childNodes) {
                        if (ch.nodeType === 3) {
                            const txt = { nodeType: 3, nodeValue: ch.nodeValue, childNodes: [], parentNode: null };
                            copy.appendChild(txt);
                        } else {
                            copy.appendChild(ch.cloneNode(true));
                        }
                    }
                }
                return copy;
            },
            getBoundingClientRect() {
                return this._rect || { left: 0, top: 0, right: 200, bottom: 30, width: 200, height: 30 };
            },
            querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
            querySelectorAll(sel) {
                const out = [];
                const wantAttrEq = sel.match(/^\[([^=\]]+)=['"]?([^'"\]]+)['"]?\]$/);
                const wantAttr = !wantAttrEq && sel.startsWith("[") && sel.endsWith("]") ? sel.slice(1, -1) : null;
                const wantClass = sel.startsWith(".") ? sel.slice(1) : null;
                const walk = (n) => {
                    for (const ch of n.children || []) {
                        if (ch.nodeType !== 1) continue;
                        const cls = String(ch.className || "").split(/\s+/);
                        if (
                            (wantAttrEq && ch.getAttribute(wantAttrEq[1]) === wantAttrEq[2]) ||
                            (wantAttr && ch.getAttribute(wantAttr) !== null) ||
                            (wantClass && cls.includes(wantClass))
                        ) {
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
            set(v) {
                if (this._id && byId[this._id] === this) delete byId[this._id];
                this._id = String(v || "");
                if (this._id) byId[this._id] = this;
            },
        });
        return el;
    };

    const document = {
        head: makeEl("head"),
        body: makeEl("body"),
        documentElement: { clientWidth: 1024, clientHeight: 768 },
        createElement: makeEl,
        getElementById: (id) => byId[id] || null,
        querySelector: (sel) => document.body.querySelector(sel),
        querySelectorAll: (sel) => document.body.querySelectorAll(sel),
    };

    const ctrlById = {};
    const makeCtrl = (opts) => {
        const el = makeEl("div");
        el.className = opts.className || "cWindow";
        if (opts.text) {
            const span = makeEl("div");
            span.className = "scrui.cText";
            span.appendChild({ nodeType: 3, nodeValue: opts.text, childNodes: [], parentNode: null });
            el.appendChild(span);
        }
        const ctrl = {
            mControlID: opts.id ?? null,
            mLeft: opts.left ?? 0,
            mTop: opts.top ?? 0,
            mWidth: opts.width ?? 0,
            mHeight: opts.height ?? 0,
            mIsVisible: opts.visible !== false,
            mStyleList: opts.styleList || null,
            mDrawableType: opts.drawableType ?? 0,
            mChildren: [],
            mParentControl: null,
            mRootElement: el,
            mTriggeredAnimations: [],
            GetAbsoluteVisibility() {
                let cur = this;
                while (cur) {
                    if (!cur.mIsVisible) return false;
                    cur = cur.mParentControl;
                }
                return true;
            },
            GetAbsolutePosition() {
                let x = this.mLeft, y = this.mTop, cur = this.mParentControl;
                while (cur) { x += cur.mLeft; y += cur.mTop; cur = cur.mParentControl; }
                return [x, y];
            },
            ContainsControl(target) {
                let cur = target;
                while (cur) { if (cur === this) return true; cur = cur.mParentControl; }
                return false;
            },
            SetPosition(x, y, w, h) {
                this.mLeft = x; this.mTop = y; this.mWidth = w; this.mHeight = h;
                this.mRootElement.style.left = x + "px";
                this.mRootElement.style.top = y + "px";
                this.mRootElement.style.width = w + "px";
                this.mRootElement.style.height = h + "px";
            },
            SetHeight(h) { this.mHeight = h; },
            addChild(ch) {
                ch.mParentControl = this;
                this.mChildren.push(ch);
                this.mRootElement.appendChild(ch.mRootElement);
                return ch;
            },
        };
        if (opts.id) ctrlById[opts.id] = ctrl;
        return ctrl;
    };

    // Build vanilla SimCity ESC menu matching observed Issue #14 control hierarchy
    const menuCtrl = makeCtrl({ id: 185362957, left: -5, top: -3, width: 1029, height: 774 });
    const panelCtrl = menuCtrl.addChild(makeCtrl({
        left: 335, top: 203, width: 383, height: 275,
        className: "Panel_flatFill_Bottom",
        styleList: ["Panel_flatFill_Bottom"],
    }));

    const headerCtrl = panelCtrl.addChild(makeCtrl({
        left: 0, top: -29, width: 383, height: 40,
        className: "FE_Header_BG",
        styleList: ["FE_Header_BG"],
    }));
    headerCtrl.addChild(makeCtrl({ id: 281725519, left: 8, top: -34, width: 170, height: 16, text: "Single-Player Mode" }));
    headerCtrl.addChild(makeCtrl({ id: 225389358, left: 353, top: 1, width: 28, height: 28, className: "cButton cButtonNormal" }));

    const topGroup = panelCtrl.addChild(makeCtrl({ left: 81.5, top: 14, width: 220, height: 122 }));
    const btnSettings = topGroup.addChild(makeCtrl({ id: 212665064, left: 10, top: 10, width: 200, height: 30, className: "cButton cButtonNormal", text: "Settings", drawableType: 2, styleList: ["N", "H", "S", "D"] }));
    const btnManual = topGroup.addChild(makeCtrl({ id: 246379005, left: 10, top: 46, width: 200, height: 30, className: "cButton cButtonNormal", text: "Game Manual", drawableType: 2 }));
    const btnHelp = topGroup.addChild(makeCtrl({ id: 246384586, left: 10, top: 82, width: 200, height: 30, className: "cButton cButtonNormal", text: "Help Center", drawableType: 2 }));

    const bottomGroup = panelCtrl.addChild(makeCtrl({ left: 81.5, top: 187, width: 220, height: 86 }));
    bottomGroup.addChild(makeCtrl({ id: 225389358, left: 10, top: -27.5, width: 200, height: 30, className: "cButton cButtonNormal", text: "Resume Game", drawableType: 2 }));
    bottomGroup.addChild(makeCtrl({ id: 158422761, left: 10, top: 10, width: 200, height: 30, className: "cButton cButtonNormal", text: "Exit to Main Menu", drawableType: 2 }));
    bottomGroup.addChild(makeCtrl({ id: 246114684, left: 10, top: 46, width: 200, height: 30, className: "cButton cButtonNormal", text: "Quit SimCity", drawableType: 2 }));

    const divider1 = panelCtrl.addChild(makeCtrl({ id: 247057929, left: 19, top: 143, width: 344, height: 1 }));
    const btnSave = panelCtrl.addChild(makeCtrl({ id: 279734646, left: 91.5, top: 157.5, width: 200, height: 30, className: "cButton cButtonNormal", text: "Save Game", drawableType: 2 }));
    const btnSaveAs = panelCtrl.addChild(makeCtrl({ id: 285941302, left: 91.5, top: 193.5, width: 200, height: 30, className: "cButton cButtonNormal", text: "Save As…", drawableType: 2 }));
    const btnLoad = panelCtrl.addChild(makeCtrl({ id: 287594516, left: 91.5, top: 229.5, width: 200, height: 30, className: "cButton cButtonNormal", text: "Load", drawableType: 2 }));
    const divider2 = panelCtrl.addChild(makeCtrl({ id: 247057929, left: 19, top: 274, width: 344, height: 1 }));

    document.body.appendChild(menuCtrl.mRootElement);

    const state = { phase: "ingame.options", optionVisible: true };
    const windowObj = {
        document,
        innerWidth: 1024,
        innerHeight: 768,
        __simoderUiHost: { events },
        simcity: {
            kWinIDMainMenu: 185362957,
            IsOptionMenuVisible: () => state.optionVisible,
        },
        Client: {
            RequestGameData(key) {
                if (key === "isLoadingFinalized") return true;
                if (key === "activeBoxId") return 34;
                return null;
            },
        },
        scrui: {
            Play2DSound() {},
            gUIManager: {
                mLocaleManager: { mLocaleCode: "en-us" },
                mCachedLayouts: {
                    "Layouts/GlobalUI2.js#212665064": {
                        type: "cButton",
                        controlID: 212665064,
                        width: 200,
                        height: 30,
                        children: [{ type: "cText", left: 6, top: 6, width: 188, height: 18, text: "Settings" }],
                    },
                },
                mAnimationManager: { mAnimations: [] },
                GetRootWindow: () => ({ mRootElement: makeEl("div") }),
                FindControlByID: (id) => ctrlById[id] || null,
            },
            cControlBase: {
                Deserialize(tree, parent) {
                    state.deserializeCalls = (state.deserializeCalls || 0) + 1;
                    const c = makeCtrl({ left: 0, top: 0, width: tree.width || 130, height: tree.height || 28, className: "cButton cButtonNormal", text: "Mods" });
                    if (parent && parent.mRootElement) parent.mRootElement.appendChild(c.mRootElement);
                    return c;
                },
            },
        },
    };

    const ctx = vm.createContext({
        window: windowObj,
        document,
        console,
        Object, Array, String, Number, Boolean, Math, JSON, Date, RegExp, Error,
        parseInt, parseFloat, isNaN, isFinite,
        setTimeout, clearTimeout, setInterval, clearInterval,
    });
    const apply = vm.runInContext(bundle, ctx);

    const sync = (patches, rev = 1, reloadGen = 1) => JSON.parse(apply(JSON.stringify({
        op: "sync",
        revision: rev,
        reloadGen,
        gameLayouts: {
            "0x17A4BA99#241725112": { controlID: 241725112, width: 130, height: 28, children: [] },
        },
        patches,
    })));

    return {
        sync, state, document, windowObj,
        menuCtrl, panelCtrl, headerCtrl, topGroup, bottomGroup,
        btnSettings, btnManual, btnHelp, divider1, btnSave, btnSaveAs, btnLoad, divider2,
    };
}

function makeModsPatch(id = "simoder.base.mods-trigger-ingame", nodeOverrides = {}) {
    return {
        patchId: id,
        ownerModId: "simoder.base",
        ownerGeneration: 1,
        view: "ingame.options",
        slot: "menu.actions",
        op: "append",
        priority: 100,
        node: {
            kind: "game_layout",
            id: "mods_trigger_btn",
            value: "0x17A4BA99#241725112",
            tone: "native",
            label: "Mods",
            action: "open_mods",
            ...nodeOverrides,
        },
    };
}

test("Single-Player Offline ESC menu frame-0 animation race never overlaps Save/Load with Resume/Exit/Quit (Issue #14)", () => {
    const env = createEscDomEnv();

    // Part A: With scrui.cAnimation rest keyframes (t=0ms before Update advances bottomGroup from 187 -> 318)
    env.btnSave.mTriggeredAnimations.push({
        mTriggerObject: env.btnSave,
        mTriggerType: 12,
        mTriggerBehavior: 2,
        mReverseTriggerType: 13,
        mReverseTriggerBehavior: 3,
        mControlTimelines: [
            {
                mAnimatedControl: env.bottomGroup,
                mPropertyTimelines: [{ mPropertyID: "controlTop", mKeyFrames: [{ mValue: 187 }, { mValue: 318 }] }],
            },
            {
                mAnimatedControl: env.panelCtrl,
                mPropertyTimelines: [{ mPropertyID: "controlHeight", mKeyFrames: [{ mValue: 275 }, { mValue: 406 }] }],
            },
        ],
    });

    const res = env.sync([makeModsPatch()], 1, 1);
    assert.equal(res.ok, true);
    assert.equal(env.headerCtrl.mTop, -29, "FE_Header_BG must stay pinned at top (-29)");
    assert.equal(env.btnManual.mTop, 82);
    assert.equal(env.btnHelp.mTop, 118);
    assert.equal(env.btnSave.mTop, 193.5);
    assert.equal(env.btnSaveAs.mTop, 229.5);
    assert.equal(env.btnLoad.mTop, 265.5);
    assert.equal(env.divider2.mTop, 310);

    // Resume Game visual top (bottomGroup.mTop + (-27.5)) must be strictly below divider2 (310 + 1 = 311)
    const resumeVisualTop = env.bottomGroup.mTop - 27.5;
    assert.ok(resumeVisualTop > env.divider2.mTop + 10, `Expected Resume Game (${resumeVisualTop}) below divider2 (${env.divider2.mTop})`);
    assert.ok(env.panelCtrl.mHeight >= env.bottomGroup.mTop + env.bottomGroup.mHeight, "Panel must enclose bottomGroup");

    // Part B: Even without animation metadata, non-overlap guard prevents Save/Load overlap at frame 0
    const envNoAnim = createEscDomEnv();
    const resNoAnim = envNoAnim.sync([makeModsPatch()], 1, 1);
    assert.equal(resNoAnim.ok, true);
    assert.ok(envNoAnim.bottomGroup.mTop - 27.5 > envNoAnim.divider2.mTop + 10);
    assert.ok(envNoAnim.panelCtrl.mHeight >= envNoAnim.bottomGroup.mTop + envNoAnim.bottomGroup.mHeight);
});

test("Live hot-reload recovers from already-corrupted legacy __simoderOrigTop state without double-shifting", () => {
    const env = createEscDomEnv();
    // Simulate exact broken state captured in live Issue #14 before hot-reload
    env.topGroup.__simoderOrigTop = 14;
    env.topGroup.__simoderOrigHeight = 122;
    env.topGroup.mHeight = 158;
    env.btnSettings.__simoderOrigTop = 10;
    env.btnManual.__simoderOrigTop = 46;
    env.btnManual.mTop = 82;
    env.btnHelp.__simoderOrigTop = 82;
    env.btnHelp.mTop = 118;
    env.divider1.__simoderOrigTop = 143;
    env.divider1.mTop = 179;
    env.btnSave.__simoderOrigTop = 157.5;
    env.btnSave.mTop = 193.5;
    env.btnSaveAs.__simoderOrigTop = 193.5;
    env.btnSaveAs.mTop = 229.5;
    env.btnLoad.__simoderOrigTop = 229.5;
    env.btnLoad.mTop = 265.5;
    env.divider2.__simoderOrigTop = 274;
    env.divider2.mTop = 310;
    env.bottomGroup.__simoderOrigTop = 187;
    env.bottomGroup.mTop = 223;
    env.headerCtrl.__simoderOrigTop = -29;
    env.headerCtrl.mTop = 360;
    env.panelCtrl.mHeight = 311;

    const res = env.sync([makeModsPatch()], 12, 3);
    assert.equal(res.ok, true);
    assert.equal(env.headerCtrl.mTop, -29, "Shifted FE_Header_BG must snap back to -29 on hot-reload");
    assert.equal(env.btnSave.mTop, 193.5, "Save Game must not double-shift on hot-reload");
    assert.equal(env.btnLoad.mTop, 265.5, "Load must not double-shift on hot-reload");
    assert.ok(env.bottomGroup.mTop >= 353.5, `Expected bottomGroup to recover below divider2, got ${env.bottomGroup.mTop}`);
    assert.ok(env.panelCtrl.mHeight >= 441, `Expected panel height >= 441, got ${env.panelCtrl.mHeight}`);
});

test("Online to Single-Player mode transition and ESC close restore native geometry cleanly", () => {
    const env = createEscDomEnv();
    // Online mode: Save/Load & divider2 hidden, bottomGroup at 187, panel at 275
    env.btnSave.mIsVisible = false;
    env.btnSaveAs.mIsVisible = false;
    env.btnLoad.mIsVisible = false;
    env.divider2.mIsVisible = false;

    env.sync([makeModsPatch()], 1, 1);
    assert.equal(env.headerCtrl.mTop, -29);
    assert.equal(env.bottomGroup.mTop, 223);
    assert.equal(env.panelCtrl.mHeight, 311);

    // Close ESC menu -> phase becomes ingame.hud -> native controls restore to vanilla
    env.state.optionVisible = false;
    env.sync([makeModsPatch()], 1, 1);
    assert.equal(env.document.getElementById("simoder-esc-vanilla-mods"), null);
    assert.equal(env.bottomGroup.mTop, 187);
    assert.equal(env.panelCtrl.mHeight, 275);
    assert.equal(env.btnManual.mTop, 46);

    // Reopen in Single-Player mode with Save/Load visible
    env.btnSave.mIsVisible = true;
    env.btnSaveAs.mIsVisible = true;
    env.btnLoad.mIsVisible = true;
    env.divider2.mIsVisible = true;
    env.state.optionVisible = true;
    env.sync([makeModsPatch()], 2, 1);
    assert.ok(env.bottomGroup.mTop - 27.5 > env.divider2.mTop + 10);
    assert.ok(env.panelCtrl.mHeight >= 441);
});

test("Supports multiple ESC buttons, style overrides (height, color), and nested NotificationIndicator", () => {
    const env = createEscDomEnv();
    const res = env.sync([
        makeModsPatch("mod.one", {
            id: "btn_one",
            label: "Mods",
            height: 34,
            style: { color: "rgb(255, 220, 120)" },
            children: [
                { kind: "notification_indicator", id: "notif_1", isVisible: true, count: 3 },
            ],
        }),
        makeModsPatch("mod.two", {
            id: "btn_two",
            label: "Extra Tool",
        }),
    ], 1, 1);

    assert.equal(res.ok, true);
    assert.equal(env.state.deserializeCalls, 2, "Both ESC buttons must be instantiated via scrui.cControlBase.Deserialize");
    assert.equal(env.document.getElementById("simoder-esc-vanilla-mods"), null, "Legacy vanilla-clone DOM node must not exist");
    const btn1 = env.topGroup.mRootElement.querySelector("[data-simoder-patch='mod.one']");
    const btn2 = env.topGroup.mRootElement.querySelector("[data-simoder-patch='mod.two']");
    assert.ok(btn1 && btn2, "Both native scrui ESC buttons must mount directly inside topGroup");
    assert.equal(btn1.style.top, "46px");
    assert.equal(btn1.style.height, "34px");
    assert.equal(btn1.style.color, "rgb(255, 220, 120)");
    assert.equal(btn2.style.top, "86px", "Second button must stack below first (46 + 34 + 6)");
    assert.equal(env.btnSettings.mRootElement.style.color, undefined, "Vanilla Settings button must remain unmutated");
    assert.ok(btn1.querySelectorAll(".simoder-custom-notification").length >= 1, "Nested NotificationIndicator must mount inside native ESC button");
    assert.equal(env.btnManual.mTop, 46 + (34 + 6) + (30 + 6), "Native buttons below must shift by total height of all injected buttons");
});

test("Supports multi-mod ordering (prepend, insert_before, insert_after, append) in native ESC container", () => {
    const env = createEscDomEnv();
    const res = env.sync([
        makeModsPatch("mod.base", { id: "base_btn", label: "Base" }),
        { ...makeModsPatch("mod.before", { id: "before_btn", label: "Before" }), op: "insert_before", target: "mod.base" },
        { ...makeModsPatch("mod.after", { id: "after_btn", label: "After" }), op: "insert_after", target: "mod.base" },
        { ...makeModsPatch("mod.first", { id: "first_btn", label: "First" }), op: "prepend" },
    ], 1, 1);

    assert.equal(res.ok, true);
    const first = env.topGroup.mRootElement.querySelector("[data-simoder-patch='mod.first']");
    const before = env.topGroup.mRootElement.querySelector("[data-simoder-patch='mod.before']");
    const base = env.topGroup.mRootElement.querySelector("[data-simoder-patch='mod.base']");
    const after = env.topGroup.mRootElement.querySelector("[data-simoder-patch='mod.after']");
    assert.ok(first && before && base && after, "All 4 ordered native buttons must mount");
    assert.equal(first.style.top, "46px");
    assert.equal(before.style.top, "82px");
    assert.equal(base.style.top, "118px");
    assert.equal(after.style.top, "154px");
});
