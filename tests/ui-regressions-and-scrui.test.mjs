/** @summary Regression unit tests for Custom.Slider drag during re-render, ComboBox 9-slice, Accordion persistence, single-table TreeTable, Keybind, Tabs, scrui audio IDs, and native forms. */
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import test from "node:test";

const bundle = fs.readFileSync(new URL("../ui/applicator.js", import.meta.url), "utf8");

function createDomEnv(opts = {}) {
    const events = [];
    const sounds = [];
    const errors = [];
    const docListeners = {};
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
            },
            contains(target) {
                let cur = target;
                while (cur) { if (cur === this) return true; cur = cur.parentNode; }
                return false;
            },
            getBoundingClientRect() {
                if (this._detachedRectZero && !this.parentNode) {
                    return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
                }
                return this._rect || { left: 20, top: 20, right: 220, bottom: 48, width: 200, height: 28 };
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
        addEventListener(type, fn) {
            docListeners[type] = docListeners[type] || [];
            docListeners[type].push(fn);
        },
        removeEventListener(type, fn) {
            if (!docListeners[type]) return;
            docListeners[type] = docListeners[type].filter((f) => f !== fn);
        },
        dispatchDocEvent(type, ev) {
            for (const fn of [...(docListeners[type] || [])]) fn(ev);
        },
    };

    const window = {
        document,
        innerWidth: 1280,
        innerHeight: 720,
        __simoderMockPhase: "app.window",
        __simoderUiHost: { events },
        console: {
            log() {},
            warn(m) { errors.push("WARN:" + m); },
            error(...args) { errors.push(args.map(String).join(" ")); },
        },
        scrui: {
            IDFromName(name) {
                let h = 0x811c9dc5;
                const s = String(name || "").toLowerCase();
                for (let i = 0; i < s.length; i += 1) {
                    h = (((h * 0x01000193) >>> 0) ^ s.charCodeAt(i)) >>> 0;
                }
                return h >>> 0;
            },
            Play2DSound(id) { sounds.push(id); },
            gUIManager: {
                mLocaleManager: { mLocaleCode: "en-us" },
                GetRootWindow: () => opts.rootWin || null,
                mCachedLayouts: {},
            },
            cControlBase: opts.deserialize ? { Deserialize: opts.deserialize } : undefined,
        },
    };

    const ctx = vm.createContext({
        window,
        document,
        console: window.console,
        Object, Array, String, Number, Boolean, Math, JSON, Date, RegExp, Error,
        parseInt, parseFloat, isNaN,
    });
    const apply = vm.runInContext(bundle, ctx);
    return { apply, window, document, events, sounds, errors };
}

function syncWinNode(env, node, rev = 1) {
    const res = JSON.parse(env.apply(JSON.stringify({
        op: "sync",
        revision: rev,
        reloadGen: 0,
        patches: [{
            patchId: "appwin.test",
            ownerModId: "test",
            ownerGeneration: 1,
            view: "app.window",
            slot: "window.root",
            op: "append",
            priority: 0,
            node,
        }],
    })));
    assert.equal(res.ok, true, res.error || "sync failed");
}

test("Custom.Slider does not jump to max when detached by live re-render during drag", () => {
    const env = createDomEnv();
    syncWinNode(env, {
        kind: "custom_slider",
        id: "ctrl_width",
        label: "Width (px)",
        min: 80,
        max: 360,
        step: 10,
        value: 130,
        width: 240,
        action: "gallery_ctrl_change",
    }, 1);

    const sliderBox = env.document.body.querySelectorAll(".simoder-custom-slider-box")[0];
    assert.ok(sliderBox);
    sliderBox._rect = { left: 360, top: 400, right: 600, bottom: 428, width: 240, height: 28 };
    sliderBox._detachedRectZero = true;

    // Click near left side (360 + 13 + 35 = 408 => low value ~110-120, NOT max 360)
    sliderBox.onmousedown({ clientX: 408, preventDefault() {} });
    assert.equal(env.events.length, 1);
    const val1 = Number(env.events[0].value);
    assert.ok(val1 >= 80 && val1 <= 150, `Expected low value on mousedown, got ${val1}`);

    // Simulate Luau live re-render detaching the old slider element before mouseup
    sliderBox.parentNode = null;
    env.document.dispatchDocEvent("mousemove", { clientX: 398 });
    env.document.dispatchDocEvent("mouseup", { clientX: 398 });
    const val2 = Number(env.events[env.events.length - 1].value);
    assert.ok(val2 >= 80 && val2 < val1 + 20 && val2 < 200, `Slider jumped unexpectedly after re-render: ${val2}`);
});

test("Custom.ComboBox uses 9slice at 195x28 and 1to1 at 130x28, and numeric scrui sound IDs", () => {
    const env = createDomEnv();
    syncWinNode(env, {
        kind: "row",
        children: [
            { kind: "custom_combo_box", id: "c_base", width: 130, height: 28, value: "a", options: [{ value: "a", label: "A" }] },
            { kind: "custom_combo_box", id: "c_wide", width: 195, height: 28, value: "a", options: [{ value: "a", label: "A" }] },
            { kind: "custom_round_button", id: "max_btn", icon: "maximize", action: "gallery_window_maximize" },
        ],
    });

    const triggers = env.document.body.querySelectorAll(".simoder-custom-combobox-trigger");
    assert.equal(triggers[0].getAttribute("data-simoder-slice-mode"), "1to1");
    assert.equal(triggers[1].getAttribute("data-simoder-slice-mode"), "9slice");

    const maxBtn = env.document.body.querySelectorAll(".simoder-custom-round-btn")[0];
    assert.equal(maxBtn.getAttribute("data-simoder-native-action"), "gallery_window_maximize");

    triggers[1].onmousedown({ button: 0 });
    assert.ok(env.sounds.length >= 1);
    assert.equal(typeof env.sounds[0], "number", "scrui.Play2DSound must receive numeric sound ID");
});

test("Custom.TreeTable uses single table with thead+tbody and Custom.Accordion persists collapse", () => {
    const env = createDomEnv();
    syncWinNode(env, {
        kind: "panel",
        children: [
            {
                kind: "tree_table",
                id: "tt",
                columns: [{ key: "c", label: "Component", width: "72%" }, { key: "o", label: "Origin", width: "28%" }],
                rows: [{ kind: "tree_table_row", id: "r1", label: "Button", cells: ["CUSTOM"] }],
            },
            {
                kind: "accordion",
                id: "acc",
                action: "gallery_toggle_doc_section",
                items: [{ kind: "accordion_item", id: "doc_props", label: "Props", expanded: true, children: [{ kind: "text", text: "Body" }] }],
            },
        ],
    });

    const tables = env.document.body.querySelectorAll("table");
    assert.equal(tables.length, 1, "TreeTable must render a single synchronized <table> for header and body");
    assert.equal(tables[0].querySelectorAll("thead").length, 1);
    assert.equal(tables[0].querySelectorAll("tbody").length, 1);

    const hdr = env.document.body.querySelectorAll(".simoder-accordion-header")[0];
    hdr.onclick();
    assert.equal(env.events[0].action, "gallery_toggle_doc_section");
    assert.equal(env.events[0].targetId, "doc_props");
    assert.equal(env.events[0].value, "false");
});

test("Custom.Keybind renders Action Label, captures chord, and clears on Backspace", () => {
    const env = createDomEnv();
    syncWinNode(env, {
        kind: "custom_keybind",
        id: "pg_kb",
        label: "Toggle UI Gallery",
        value: "Ctrl+Alt+G",
        action: "demo_kb",
    });

    const lbl = env.document.body.querySelectorAll(".simoder-field-label")[0];
    assert.equal(lbl.textContent, "Toggle UI Gallery");

    const btn = env.document.body.querySelectorAll(".simoder-custom-btn")[0];
    btn.onclick();
    assert.equal(btn.querySelectorAll(".simoder-custom-btn-label")[0].textContent, "Press key...");

    env.document.dispatchDocEvent("keydown", { keyCode: 75, ctrlKey: true, shiftKey: true, preventDefault() {}, stopPropagation() {} });
    assert.equal(env.events[0].action, "demo_kb");
    assert.equal(env.events[0].value, "Ctrl+Shift+K");

    btn.onclick();
    env.document.dispatchDocEvent("keydown", { keyCode: 8, preventDefault() {}, stopPropagation() {} });
    assert.equal(env.events[1].value, "");
});

test("Custom.Tabs switches tabs without stretching and nativeDeserialize logs error on failure", () => {
    const env = createDomEnv({
        rootWin: { mRootElement: {} },
        deserialize() { throw new Error("boom"); },
    });
    syncWinNode(env, {
        kind: "custom_tabs",
        id: "t1",
        value: "a",
        action: "tab_sw",
        tabs: [
            { kind: "tab", id: "a", label: "Tab A", children: [{ kind: "text", text: "Page A" }] },
            { kind: "tab", id: "b", label: "Tab B", badge: "2", children: [{ kind: "text", text: "Page B" }] },
        ],
    });

    const tabs = env.document.body.querySelectorAll(".simoder-custom-tab");
    assert.equal(tabs.length, 2);
    tabs[1].onclick();
    assert.equal(env.events[0].action, "tab_sw");
    assert.equal(env.events[0].value, "b");

    // Trigger native layout failure logging
    syncWinNode(env, { kind: "game_layout", id: "broken_info", value: "Layouts/GlobalUI/InfoButton.js" }, 2);
    assert.ok(env.errors.some((e) => e.includes("Native control unavailable") || e.includes("Deserialize threw")), "Expected diagnostic console.error on mount failure");
});

test("sync reply reports host-configured UI limits and observable console drop/truncation telemetry", () => {
    const env = createDomEnv();
    const limits = { events: { queue: 1, consoleLogEntries: 1, consoleMessageLength: 16 } };
    const first = JSON.parse(env.apply(JSON.stringify({ op: "sync", revision: 1, reloadGen: 0, limits, patches: [] })));
    assert.equal(first.ok, true, first.error || "sync failed");
    assert.equal(first.limitsTelemetry.limits.queue, 1);
    assert.equal(first.limitsTelemetry.limits.consoleLogEntries, 1);
    assert.equal(first.limitsTelemetry.limits.consoleMessageLength, 16);

    env.window.console.log("12345678901234567890");
    env.window.console.log("dropped");
    const second = JSON.parse(env.apply(JSON.stringify({ op: "sync", revision: 2, reloadGen: 0, limits, patches: [] })));
    assert.equal(second.ok, true, second.error || "sync failed");
    assert.equal(second.limitsTelemetry.consoleLogsTruncated, 1);
    assert.equal(second.limitsTelemetry.consoleLogsDropped, 1);
});
