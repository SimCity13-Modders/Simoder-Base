/** @summary Allowlist CSS/font/layout composition tests for Base-owned game asset semantics (BND-08/HYG-13). */
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import test from "node:test";

const bundle = fs.readFileSync(new URL("../ui/applicator.js", import.meta.url), "utf8");

function createEnv(options = {}) {
    const makeEl = (tag) => {
        const el = {
            tagName: String(tag).toUpperCase(), _id: "", className: "", textContent: "", style: {}, attributes: {},
            children: [], childNodes: [], parentNode: null, firstChild: null,
            setAttribute(k, v) { this.attributes[k] = String(v); },
            getAttribute(k) { return this.attributes[k] !== undefined ? this.attributes[k] : null; },
            removeAttribute(k) { delete this.attributes[k]; },
            appendChild(c) { c.parentNode = this; this.children.push(c); this.childNodes.push(c); this.firstChild = this.children[0] || null; return c; },
            insertBefore(c, ref) { return this.appendChild(c); },
            removeChild(c) { const i = this.children.indexOf(c); if (i !== -1) { this.children.splice(i, 1); } this.firstChild = this.children[0] || null; c.parentNode = null; return c; },
            contains(target) { let cur = target; while (cur) { if (cur === this) return true; cur = cur.parentNode; } return false; },
            getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 }; },
            querySelector() { return null; }, querySelectorAll() { return []; },
        };
        Object.defineProperty(el, "id", { get() { return this._id; }, set(v) { this._id = String(v); } });
        return el;
    };
    const byId = {};
    const document = {
        head: makeEl("head"), body: makeEl("body"),
        documentElement: { clientWidth: 1280, clientHeight: 720 },
        createElement: makeEl,
        getElementById(id) { return byId[id] || null; },
        querySelectorAll() { return []; },
        addEventListener() {}, removeEventListener() {},
    };
    const baseAppend = document.head.appendChild.bind(document.head);
    document.head.appendChild = (c) => { const out = baseAppend(c); if (c._id) byId[c._id] = c; return out; };
    const window = {
        document, innerWidth: 1280, innerHeight: 720,
        console: { log() {}, warn() {}, error() {} },
        scrui: { gUIManager: { mLocaleManager: { mLocaleCode: "en-us" }, FindControlByID: () => null } },
        simcity: {},
    };
    if (options.appWindow) {
        window.__simoderAppWindowId = "win-1";
        window.__simoderMockPhase = "app.window";
    }
    let xhrRequests = [];
    if (options.xhrResponse) {
        window.XMLHttpRequest = function () {
            this.open = function (method, url) { this.url = url; };
            this.send = function () { xhrRequests.push(this.url); this.status = 200; this.responseText = options.xhrResponse(this.url); };
        };
    }
    const ctx = vm.createContext({
        window, document, console: window.console, XMLHttpRequest: window.XMLHttpRequest,
        Object, Array, String, Number, Boolean, Math, JSON, Date, RegExp, Error, parseInt, parseFloat, isNaN, isFinite, Uint8Array,
    });
    const apply = vm.runInContext(bundle, ctx);
    return {
        window, document, byId, xhrRequests,
        sync(packet) {
            const raw = Object.assign({ op: "sync", revision: 1, reloadGen: 0, patches: [] }, packet);
            return JSON.parse(apply(JSON.stringify(raw)));
        },
    };
}

function fallbackCss(env) {
    const el = env.byId["simoder-game-css-fallback"];
    return el ? el.textContent : "";
}

function utf16be(s) {
    const out = [];
    for (let i = 0; i < s.length; i += 1) { const code = s.charCodeAt(i); out.push((code >> 8) & 0xff, code & 0xff); }
    return out;
}

function buildMinimalTtf(family, subfamily, postscript, os2Weight) {
    const f = utf16be(family), s = utf16be(subfamily), p = utf16be(postscript);
    const storage = f.concat(s, p);
    const records = [[1, f.length, 0], [2, s.length, f.length], [6, p.length, f.length + s.length]];
    const strOffset = 6 + records.length * 12;
    const name = [0, 0, records.length >> 8, records.length & 0xff, strOffset >> 8, strOffset & 0xff];
    for (const [nid, len, off] of records) {
        name.push(0, 3, 0, 1, 0x04, 0x09, nid >> 8, nid & 0xff, len >> 8, len & 0xff, off >> 8, off & 0xff);
    }
    name.push(...storage);
    const os2 = [0, 0, 0, 0, os2Weight >> 8, os2Weight & 0xff, 0, 0];
    const headerLen = 12 + 2 * 16;
    const nameOffset = headerLen, os2Offset = headerLen + name.length;
    const ttf = [0, 1, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0];
    ttf.push(0x6e, 0x61, 0x6d, 0x65, 0, 0, 0, 0, (nameOffset >> 24) & 0xff, (nameOffset >> 16) & 0xff, (nameOffset >> 8) & 0xff, nameOffset & 0xff, (name.length >> 24) & 0xff, (name.length >> 16) & 0xff, (name.length >> 8) & 0xff, name.length & 0xff);
    ttf.push(0x4f, 0x53, 0x2f, 0x32, 0, 0, 0, 0, (os2Offset >> 24) & 0xff, (os2Offset >> 16) & 0xff, (os2Offset >> 8) & 0xff, os2Offset & 0xff, 0, 0, 0, 8);
    return Buffer.from(ttf.concat(name, os2)).toString("base64");
}

test("raw stylesheet composition tokenizes strings/comments/escapes and enforces the URL/at-rule allowlist", () => {
    const hostile = [
        "/* comment with } and url(https://evil.example/x.png) and } body { color: red } */",
        "@import url(\"https://evil.example/import.css\");",
        ".valid { background-image: -moz-linear-gradient(50% -0% -90deg, rgba(1, 2, 3, 1) 0%, rgba(4, 5, 6, 1) 100%); }",
        ".stringy { content: \"url(https://evil.example/in-string) } ;\"; }",
        ".local { background: url(\x27../Graphics/Common/foo.png\x27); }",
        ".remote { background: url(https://evil.example/tracker.png); }",
        ".escaped { background: \\75rl(https://evil.example/escaped.png); }",
        ".js { background: url(javascript:alert(1)); }",
        ".dataok { background: url(data:image/png;base64,AAAA); }",
        ".datahtml { background: url(data:text/html;base64,PHNjcmlwdD4=); }",
        ".traversal { background: url(../../secret.png); }",
    ].join("\n");
    const env = createEnv();
    const reply = env.sync({
        gameCssRaw: { mode: "rewrite", stylesheets: [{ instance: "92319616", text: hostile }], fonts: [] },
    });
    assert.equal(reply.ok, true);
    const css = fallbackCss(env);
    assert.ok(css.indexOf("@import") === -1, "@import must be removed by allowlist");
    assert.ok(css.indexOf("evil.example/x.png") === -1, "comment content must be stripped");
    assert.ok(css.indexOf("evil.example/import") === -1);
    assert.ok(css.indexOf("evil.example/tracker") === -1, "external URL must be neutralized");
    assert.ok(css.indexOf("evil.example/escaped") === -1, "escaped url( must be neutralized");
    assert.ok(css.indexOf("javascript:") === -1);
    assert.ok(css.indexOf("data:text/html") === -1, "non-image data URI must be neutralized");
    assert.ok(css.indexOf("../../secret.png") === -1, "traversal must be neutralized");
    assert.ok(css.indexOf("linear-gradient(-90deg, rgba(1, 2, 3, 1) 0%, rgba(4, 5, 6, 1) 100%)") !== -1, css);
    assert.ok(css.indexOf("url(\"/game/asset/Graphics/Common/foo.png\")") !== -1, css);
    assert.ok(css.indexOf("url(\"data:image/png;base64,AAAA\")") !== -1, css);
    assert.ok(css.indexOf("about:blank") !== -1, css);
    assert.ok(css.indexOf("in-string") !== -1, "string content is preserved as a string, not parsed as url()");
    assert.equal(reply.needsGameCss, false);
});

test("autogen stylesheet filtering uses tokenized selectors and active class allowlist", () => {
    const css = "/* .autogenButton */\n.btn-genericNormal.pinCenter{color:red;}\n.unusedClass.pinTop{color:blue;}";
    const env = createEnv();
    const reply = env.sync({ gameCssRaw: { mode: "rewrite", stylesheets: [{ instance: "12345678", text: css }], fonts: [] } });
    assert.equal(reply.ok, true);
    const out = fallbackCss(env);
    assert.ok(out.indexOf("btn-genericNormal") !== -1, out);
    assert.ok(out.indexOf("unusedClass") === -1, out);
});

test("inline mode requests missing assets from the host and inlines them as data URIs on the next sync", () => {
    const env = createEnv();
    const raw = {
        mode: "inline",
        stylesheets: [{ instance: "92319616", text: ".img { background: url(\x27../Graphics/Common/foo.png\x27); }" }],
        fonts: [],
        assets: {},
    };
    const first = env.sync({ gameCssRaw: raw });
    assert.equal(first.ok, true);
    assert.equal(first.needsGameCss, true);
    assert.ok(first.gameAssetsRequestV1, "host must receive an asset request");
    assert.deepEqual(Array.from(first.gameAssetsRequestV1.assets), ["Graphics/Common/foo.png"]);
    assert.equal(fallbackCss(env), "");
    const second = env.sync({
        gameCssRaw: Object.assign({}, raw, { assets: { "Graphics/Common/foo.png": { mime: "image/png", bytesBase64: "iVBORw0KGgo=" } } }),
    });
    assert.equal(second.ok, true);
    assert.equal(second.needsGameCss, false);
    assert.ok(fallbackCss(env).indexOf("url(\"data:image/png;base64,iVBORw0KGgo=\")") !== -1, fallbackCss(env));
    assert.equal(second.gameAssetsRequestV1, null);
});

test("raw font bytes are parsed into @font-face rules in Base", () => {
    const env = createEnv();
    const font = buildMinimalTtf("EAAGSimCityStdBk", "Bold", "EAAGSimCityStd-BkBold", 700);
    const reply = env.sync({
        gameCssRaw: { mode: "rewrite", stylesheets: [{ instance: "92319616", text: ".x{color:red;}" }], fonts: [{ instance: "851F8484", bytesBase64: font }] },
    });
    assert.equal(reply.ok, true);
    const css = fallbackCss(env);
    assert.ok(css.indexOf("font-family: \"EAAGSimCityStdBk\"") !== -1, css);
    assert.ok(css.indexOf("/game/font/851F8484.ttf") !== -1, css);
    assert.ok(css.indexOf("font-weight: 700") !== -1, css);
});

test("raw layout resources are inlined, namespaced and control-ID selected in Base", () => {
    const childId = 0x33b37bae;
    const env = createEnv();
    const payload = {
        references: {
            "Layouts/Parent.js": "Layouts/Parent.js",
            "Layouts/Parent.js#42": "Layouts/Parent.js#42",
            "Layouts/Cycle.js": "Layouts/Cycle.js",
        },
        resources: {
            "Layouts/Parent.js": {
                instanceID: 1, comment: "parent",
                children: [{ instanceID: 10, layoutPath: "Layouts/Child.js", width: 120 }],
            },
            "Layouts/Child.js": { instanceID: 99, width: 50, children: [{ instanceID: 2, text: "Hi" }] },
            "Layouts/Cycle.js": { instanceID: 1, children: [{ instanceID: 2, layoutPath: "Layouts/Cycle.js" }] },
        },
    };
    // Build a parent containing a controlID 42 inside the child module.
    payload.resources["Layouts/Parent.js"].children[0].controlID = 42;
    payload.resources["Layouts/Parent.js"].children[0].children = [{ instanceID: 2, text: "Hi" }];
    const reply = env.sync({ gameLayoutsRaw: payload });
    assert.equal(reply.ok, true);
    const layouts = env.window.__simoderUiHost.gameLayouts;
    assert.ok(layouts["Layouts/Parent.js"], "parent layout must compose");
    const child = layouts["Layouts/Parent.js"].children[0];
    assert.equal(child.width, 120);
    assert.equal(child._module, "Layouts/Child.js");
    assert.equal(child.layoutPath, undefined);
    assert.equal(child.children[0].instanceID, (function () {
        // FNV-1 over "10::2", matching the Rust/Base shared namespacing contract.
        let h = 0x811c9dc5; const s = "10::2";
        for (let i = 0; i < s.length; i += 1) { h = Math.imul(h, 0x01000193) ^ s.charCodeAt(i); }
        return h >>> 0;
    })());
    assert.ok(layouts["Layouts/Parent.js#42"], "control-ID reference must resolve");
    assert.equal(layouts["Layouts/Parent.js#42"].controlID, 42);
    assert.equal(layouts["Layouts/Cycle.js"], undefined, "cyclic layout must be omitted");
});

test("AppWindow path fetches raw assets over the same-origin raw endpoint and rewrites URLs", () => {
    const requests = [];
    const env = createEnv({
        appWindow: true,
        xhrResponse(url) {
            requests.push(url);
            return JSON.stringify({
                mode: "rewrite",
                stylesheets: [{ instance: "92319616", text: ".x { background: url(\x27../Graphics/Common/a.png\x27); }" }],
                fonts: [],
            });
        },
    });
    const reply = env.sync({});
    assert.equal(reply.ok, true);
    assert.equal(requests.length, 1);
    assert.ok(requests[0].indexOf("/game/raw/assets.json?mode=rewrite&stylesheets=") === 0, requests[0]);
    assert.ok(fallbackCss(env).indexOf('url("/game/asset/Graphics/Common/a.png")') !== -1, fallbackCss(env));
    assert.equal(reply.gameAssetsRequestV1, null);
});


test("ES5 compatibility: composed Applicator bundle avoids Math.imul required by newer engines", () => {
    assert.equal(bundle.indexOf("Math.imul("), -1, "EAWebKit ES5 lacks Math.imul; use the 16-bit FNV multiply helper");
    assert.ok(bundle.indexOf("0x0193") !== -1, "FNV multiply helper must remain in the composed bundle");
});
