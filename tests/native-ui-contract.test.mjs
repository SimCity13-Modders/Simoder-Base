/** @summary Exercise the generated production renderer without a real scrui session. */
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { Button, GameLayout, GameUi, MenuButton, NotificationIndicator } from "../ui/jsx-runtime.js";

const bundle = fs.readFileSync(new URL("../ui/applicator.js", import.meta.url), "utf8");
const sandboxWindow = {};
const loadModule = vm.runInNewContext(bundle.replace(
    'var __entry = __require("./__root__", "./index");\n  return __entry.default(packetText);',
    'return __require("./__root__", packetText);',
), { window: sandboxWindow });
const { cloneMountLayout, releaseMountLayouts, deserializeGameControl } =
    loadModule("./reconciler/native-layout-registry");
const { renderGameLayoutNode } = loadModule("./reconciler/scrui-layout");

const original = { controlID: 12 };
const layout = { itemLayoutPath: "items", children: [{ panelLayoutPath: "panels" }] };
const manager = { mCachedLayouts: { items: original } };
const host = { gameLayouts: { items: { panelLayoutPath: "panels" }, panels: { controlID: 34 } } };
const mounted = cloneMountLayout(host, manager, layout);
assert.equal(manager.mCachedLayouts.items, original);
assert.equal(layout.itemLayoutPath, "items");
assert.notEqual(mounted.itemLayoutPath, "items");
assert.equal(manager.mCachedLayouts[mounted.itemLayoutPath].panelLayoutPath, mounted.children[0].panelLayoutPath);
assert.equal(manager.mCachedLayouts[mounted.children[0].panelLayoutPath].controlID, 34);
releaseMountLayouts(host);
assert.deepEqual(Object.keys(manager.mCachedLayouts), ["items"]);

assert.equal(deserializeGameControl({
    cControlBase: { Deserialize() { throw new Error("unavailable"); } },
}, {}, {}), null);

const doc = {
    createElement(tagName) {
        return {
            tagName,
            attributes: {},
            setAttribute(key, value) { this.attributes[key] = value; },
        };
    },
};
for (const gameLayouts of [{}, { "original#1": { type: "cButton" } }]) {
    const rendered = renderGameLayoutNode({ gameLayouts }, doc, "patch", {
        id: "original",
        value: "original#1",
        tone: "native",
        label: "Do not emulate",
        action: "activate",
    }, () => assert.fail("an unavailable game control cannot activate"));
    assert.match(rendered.textContent, /original \[original#1\]/);
    assert.equal(rendered.onclick, undefined);
}

assert.equal(GameLayout({ layout: "original#1", native: true, label: "Title" }).tone, "native");
assert.equal(GameLayout({ layout: "original#1", native: true, badge: "3" }).badge, "3");
assert.equal(NotificationIndicator({ count: 3 }).source, undefined);

assert.equal(GameUi.Common.MenuButton, "Layouts/GlobalUI2.js#212665064");
assert.equal(MenuButton({ label: "Mods" }).source, GameUi.Common.MenuButton);
assert.equal(Button({ label: "Mods" }).source, undefined);

const { mountMissingLiveAliasOrTarget } = loadModule("./reconciler/scrui-fallback");
const emptyScrui = {
    gUIManager: {
        mCachedLayouts: {},
        FindControlByID: (id) => (id === 212665064 ? {
            mControlID: 212665064,
            mLeft: 10,
            mTop: 10,
            mWidth: 200,
            mHeight: 30,
            mIsVisible: true,
            mParentControl: { mChildren: [] },
        } : null),
    },
    cControlBase: {
        Deserialize() {
            assert.fail("mountMissingLiveAliasOrTarget must fail closed when no .layout template is available");
        },
    },
};
sandboxWindow.scrui = emptyScrui;
const failClosedHost = { gameLayouts: {}, nativeLayoutControls: [] };
mountMissingLiveAliasOrTarget.call(null, failClosedHost, doc, [{
    patchId: "test.fail_closed",
    ownerModId: "test",
    ownerGeneration: 1,
    view: "ingame.options",
    slot: "menu.actions",
    op: "append",
    node: { kind: "game_layout", id: "mods_trigger_btn", label: "Mods" },
}], () => {}, "ingame.options", ["ingame.options"]);
assert.equal(failClosedHost.nativeLayoutControls.length, 0);
