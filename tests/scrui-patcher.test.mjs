/** @summary Regression tests for the universal `scrui` patching framework (pre-deserialization tree transform). */
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import test from "node:test";

const bundle = fs.readFileSync(new URL("../ui/applicator.js", import.meta.url), "utf8");

function makeEl(tag) {
    const el = {
        tagName: String(tag).toUpperCase(),
        className: "",
        textContent: "",
        nodeType: 1,
        style: {},
        attributes: {},
        children: [],
        childNodes: [],
        parentNode: null,
        setAttribute(key, value) {
            this.attributes[key] = String(value);
            if (key === "id") this.id = String(value);
        },
        getAttribute(key) {
            return this.attributes[key] !== undefined ? this.attributes[key] : null;
        },
        appendChild(child) {
            child.parentNode = this;
            this.children.push(child);
            this.childNodes.push(child);
            return child;
        },
        removeChild(child) {
            const index = this.children.indexOf(child);
            if (index !== -1) this.children.splice(index, 1);
            child.parentNode = null;
        },
        querySelectorAll() { return []; },
        querySelector() { return null; },
        getBoundingClientRect() {
            return { left: 0, top: 0, right: 200, bottom: 30, width: 200, height: 30 };
        },
    };
    return el;
}

/** @summary Fake `scrui` runtime that builds real control objects from a declarative layout tree. */
function createScruiEnv() {
    const byId = {};
    const byInstance = {};
    const document = {
        head: makeEl("head"),
        body: makeEl("body"),
        documentElement: { clientWidth: 1024, clientHeight: 768 },
        createElement: makeEl,
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
    };

    function makeControl(node, parent) {
        const el = makeEl("div");
        el.className = node.type || "";
        const ctrl = {
            mControlID: node.controlID,
            mInstanceID: node.instanceID,
            mLeft: Number(node.left || 0),
            mTop: Number(node.top || 0),
            mWidth: Number(node.width || 0),
            mHeight: Number(node.height || 0),
            mIsVisible: node.visibility !== false,
            mUserData: node.userData || null,
            mChildren: [],
            mParentControl: parent || null,
            mTriggeredAnimations: [],
            mRootElement: el,
            mPrivate_IsDestroyed: false,
            SetPosition(x, y, w, h) {
                this.mLeft = x; this.mTop = y; this.mWidth = w; this.mHeight = h;
                this.mRootElement.style.left = x + "px";
                this.mRootElement.style.top = y + "px";
                this.mRootElement.style.width = w + "px";
                this.mRootElement.style.height = h + "px";
            },
            SetHeight(h) { this.mHeight = h; },
            SetVisibility(visible) { this.mIsVisible = !!visible; },
            SetIgnoreMouse(value) { this.mIgnoreMouse = !!value; },
            SetEnabled(value) { this.mEnabled = !!value; },
            SetText(value) { this.mText = String(value); },
            GetAbsoluteVisibility() {
                let cur = this;
                while (cur) {
                    if (!cur.mIsVisible) return false;
                    cur = cur.mParentControl;
                }
                return true;
            },
            GetAbsolutePosition() {
                let x = this.mLeft;
                let y = this.mTop;
                let cur = this.mParentControl;
                while (cur) { x += cur.mLeft; y += cur.mTop; cur = cur.mParentControl; }
                return [x, y];
            },
            ContainsControl(target) {
                let cur = target;
                while (cur) { if (cur === this) return true; cur = cur.mParentControl; }
                return false;
            },
            DestroyControl() { this.mPrivate_IsDestroyed = true; },
        };
        if (node.controlID !== undefined && node.controlID !== null) {
            byId[Number(node.controlID)] = ctrl;
        }
        if (node.instanceID !== undefined) {
            byInstance[Number(node.instanceID)] = ctrl;
        }
        if (node.text !== undefined) {
            ctrl.mText = String(node.text);
        }
        return ctrl;
    }

    function buildAnimations(node) {
        const animations = Array.isArray(node.animations) ? node.animations : [];
        for (const definition of animations) {
            const animation = { mID: Number(definition.id || 0), mIsPlaying: false, mControlTimelines: [], mTriggerObject: null };
            for (const timeline of definition.controlTimelines || []) {
                const animated = byInstance[Number(timeline.animatedControlIID)] || null;
                const propertyTimelines = [];
                for (const property of timeline.propertyTimelines || []) {
                    const keyframes = [];
                    for (const keyframe of property.keyFrames || []) {
                        keyframes.push({ mValue: keyframe.value, mTimeMS: Number(keyframe.timeMS || 0) });
                    }
                    propertyTimelines.push({ mPropertyID: property.propertyID, mKeyFrames: keyframes, mKeyframes: keyframes });
                }
                animation.mControlTimelines.push({ mAnimatedControl: animated, mPropertyTimelines: propertyTimelines });
            }
            return animation;
        }
        return null;
    }

    function deserialize(tree, parent, ctx) {
        if (!tree || typeof tree !== "object") {
            return null;
        }
        const ctrl = makeControl(tree, parent);
        const childCtx = ctx || {};
        const children = Array.isArray(tree.children) ? tree.children : [];
        for (const childNode of children) {
            const child = windowObj.scrui.cControlBase.Deserialize(childNode, ctrl, childCtx);
            if (child) ctrl.mChildren.push(child);
        }
        if ((Array.isArray(tree.animations) ? tree.animations.length : 0) > 0) {
            // Animations in the real runtime are attached to the root control only; mimic that.
            if (ctx === undefined) {
                for (const definition of tree.animations) {
                    const animation = buildAnimations({ animations: [definition] });
                    if (animation) {
                        ctrl.mTriggeredAnimations.push(animation);
                        windowObj.scrui.gAnimationManager.mAnimations.push(animation);
                    }
                }
            }
        }
        if (parent && parent.mRootElement) {
            parent.mRootElement.appendChild(ctrl.mRootElement);
        }
        return ctrl;
    }

    const windowObj = {
        document,
        innerWidth: 1024,
        innerHeight: 768,
        __simoderUiHost: { events: [], consoleLogs: [] },
        scrui: {
            Play2DSound() {},
            gUIManager: {
                mLocaleManager: { mLocaleCode: "en-us" },
                mCachedLayouts: {},
                mAnimationManager: { mAnimations: [] },
                GetRootWindow: () => null,
                FindControlByID: (id) => byId[Number(id)] || null,
                FindControlByElement: () => null,
            },
            gAnimationManager: { mAnimations: [] },
            cControlBase: { Deserialize: deserialize },
        },
    };
    windowObj.scrui.gAnimationManager = windowObj.scrui.gUIManager.mAnimationManager;
    const rootWindow = makeControl({ type: "cWindow", instanceID: 100, left: 0, top: 0, width: 1024, height: 768, visibility: true }, null);

    const ctx = vm.createContext({
        window: windowObj,
        document,
        console,
        Object, Array, String, Number, Boolean, Math, JSON, Date, RegExp, Error,
        parseInt, parseFloat, isNaN, isFinite,
        setTimeout, clearTimeout, setInterval, clearInterval,
    });
    const apply = vm.runInContext(bundle, ctx);
    const sync = (patches, gameLayouts = {}, revision = 1) => JSON.parse(apply(JSON.stringify({
        op: "sync",
        revision,
        reloadGen: 1,
        gameLayouts,
        patches,
    })));
    return { apply, sync, windowObj, document, rootWindow, byId, byInstance, makeControl };
}

/** @summary Synthetic panel: fill panel > button group > anchor/sibling/sibling, with embedded animations. */
function makeLayoutTree() {
    return {
        type: "cLayout",
        instanceID: 1,
        left: 0,
        top: 0,
        width: 1024,
        height: 768,
        visibility: true,
        children: [{
            type: "cWindow",
            instanceID: 2,
            controlID: 900,
            left: 100,
            top: 100,
            width: 400,
            height: 300,
            visibility: true,
            children: [{
                type: "cWindow",
                instanceID: 3,
                left: 20,
                top: 20,
                width: 360,
                height: 200,
                visibility: true,
                drawable: { type: 5, cssStyles: ["Panel_flatFill_Bottom"] },
                children: [{
                    type: "cWindow",
                    instanceID: 10,
                    left: 61,
                    top: 14,
                    width: 220,
                    height: 140,
                    visibility: true,
                    children: [
                        { type: "cButton", instanceID: 4, controlID: 555, left: 10, top: 10, width: 200, height: 30, visibility: true, drawable: { type: 2, images: ["Button_Standard_Long_Normal.png"] }, children: [{ type: "cText", instanceID: 5, left: 6, top: 6, width: 188, height: 18, text: "Anchor" }] },
                        { type: "cButton", instanceID: 6, controlID: 556, left: 10, top: 46, width: 200, height: 30, visibility: true, drawable: { type: 2, images: ["Button_Standard_Long_Normal.png"] }, children: [{ type: "cText", instanceID: 7, left: 6, top: 6, width: 188, height: 18, text: "Sibling" }] },
                        { type: "cButton", instanceID: 8, controlID: 557, left: 10, top: 82, width: 200, height: 30, visibility: true },
                    ],
                }],
            }],
        }],
        animations: [
            {
                type: "cAnimation",
                id: 777,
                triggerObjectIID: -1,
                triggerType: 12,
                controlTimelines: [
                    { animatedControlIID: 6, propertyTimelines: [{ propertyID: "controlTop", keyFrames: [{ timeMS: 0, value: 46 }, { timeMS: 200, value: 100 }] }] },
                    { animatedControlIID: 3, propertyTimelines: [{ propertyID: "controlHeight", keyFrames: [{ timeMS: 0, value: 200 }, { timeMS: 200, value: 260 }] }] },
                ],
            },
        ],
    };
}

function treePatch(patchId = "mod.tree", overrides = {}) {
    return {
        patchId,
        ownerModId: "simoder.base",
        ownerGeneration: 1,
        view: "*",
        slot: "menu.actions",
        op: "insert_after",
        target: "control:555",
        priority: 100,
        node: {
            kind: "game_layout",
            id: "mods_button",
            label: "Mods",
            width: 200,
            height: 30,
            ...overrides,
        },
    };
}

function syncOk(env, patches, gameLayouts, revision) {
    const result = env.sync(patches, gameLayouts, revision);
    assert.equal(result.ok, true, JSON.stringify(result));
    return result;
}

function findCreatedControl(root, predicate) {
    let found = null;
    const walk = (ctrl) => {
        if (found || !ctrl) return;
        if (predicate(ctrl)) { found = ctrl; return; }
        for (const child of ctrl.mChildren || []) walk(child);
    };
    walk(root);
    return found;
}

test("Pre-deserialization injects native controls and rewrites animation keyframes before frame 0", () => {
    const env = createScruiEnv();
    const tree = makeLayoutTree();
    env.windowObj.scrui.gUIManager.mCachedLayouts["Layouts/TestPanel.js"] = tree;
    syncOk(env, [treePatch()]);

    const root = env.windowObj.scrui.cControlBase.Deserialize(tree, env.rootWindow);
    const panel = findCreatedControl(root, (ctrl) => ctrl.mInstanceID === 3);
    const group = findCreatedControl(root, (ctrl) => ctrl.mInstanceID === 10);
    const injected = findCreatedControl(root, (ctrl) => ctrl.mUserData && ctrl.mUserData.simoderPatchId === "mod.tree");
    const sibling = findCreatedControl(root, (ctrl) => ctrl.mControlID === 556);
    const afterSibling = findCreatedControl(root, (ctrl) => ctrl.mControlID === 557);
    assert.ok(panel && group && injected && sibling && afterSibling, "panel, group, injected control and siblings must exist");
    assert.equal(group.mChildren.length, 4, "injected control must sit inside the anchor group");
    assert.equal(injected.mTop, 46, "injected control must sit below the anchor with the detected row gap");
    assert.equal(injected.mWidth, 200);
    assert.equal(injected.mHeight, 30);
    assert.equal(sibling.mTop, 82, "downstream sibling must shift by the injected row height");
    assert.equal(afterSibling.mTop, 118);
    assert.equal(injected.mRootElement.getAttribute("data-simoder-patch"), "mod.tree");
    assert.equal(panel.mHeight, 236, "fill panel height must grow with the injected rows");
    const animation = env.windowObj.scrui.gUIManager.mAnimationManager.mAnimations[0];
    const siblingTimeline = animation.mControlTimelines[0];
    assert.deepEqual(siblingTimeline.mPropertyTimelines[0].mKeyFrames.map((keyframe) => keyframe.mValue), [82, 136], "controlTop keyframes must be shifted by the injected row");
    const panelTimeline = animation.mControlTimelines[1];
    assert.deepEqual(panelTimeline.mPropertyTimelines[0].mKeyFrames.map((keyframe) => keyframe.mValue), [236, 296], "controlHeight keyframes must follow the panel growth");
});

test("Works without host.gameLayouts and supports layout:<ref>#<id> targets", () => {
    const env = createScruiEnv();
    const tree = makeLayoutTree();
    env.windowObj.scrui.gUIManager.mCachedLayouts["Layouts/TestPanel.js"] = tree;
    const patch = treePatch("mod.layout", { target: "layout:Layouts/TestPanel.js#555" });
    syncOk(env, [patch], {});
    const root = env.windowObj.scrui.cControlBase.Deserialize(tree, env.rootWindow);
    const injected = findCreatedControl(root, (ctrl) => ctrl.mUserData && ctrl.mUserData.simoderPatchId === "mod.layout");
    assert.ok(injected, "layout-qualified target must inject without host.gameLayouts");
    assert.equal(injected.mTop, 46);
});

test("Multi-mod ordering and replace/remove/modify_props apply before instantiation", () => {
    {
        const env = createScruiEnv();
        const tree = makeLayoutTree();
        env.windowObj.scrui.gUIManager.mCachedLayouts["Layouts/TestPanel.js"] = tree;
        const patches = [
            treePatch("mod.base", { label: "Base" }),
            { ...treePatch("mod.before", { label: "Before" }), op: "insert_before", target: "mod.base" },
            { ...treePatch("mod.after", { label: "After" }), op: "insert_after", target: "mod.base" },
            { ...treePatch("mod.first", { label: "First" }), op: "prepend" },
        ];
        syncOk(env, patches);
        const root = env.windowObj.scrui.cControlBase.Deserialize(tree, env.rootWindow);
        const group = findCreatedControl(root, (ctrl) => ctrl.mInstanceID === 10);
        const order = group.mChildren.map((ctrl) => (ctrl.mUserData && ctrl.mUserData.simoderPatchId) || null);
        assert.deepEqual(order.slice(1, 5), ["mod.first", "mod.before", "mod.base", "mod.after"], "deterministic ordering must follow prepend/insert_before/insert_after/append");
        assert.deepEqual(group.mChildren.slice(1, 5).map((ctrl) => ctrl.mTop), [46, 82, 118, 154], "inserts stack directly below the anchor");
    }
    {
        const env = createScruiEnv();
        const tree = makeLayoutTree();
        env.windowObj.scrui.gUIManager.mCachedLayouts["Layouts/TestPanel.js"] = tree;
        syncOk(env, [{ ...treePatch("mod.replace"), op: "replace", target: "control:556", node: { label: "Replaced", width: 200, height: 44 } }]);
        const root = env.windowObj.scrui.cControlBase.Deserialize(tree, env.rootWindow);
        const replaced = findCreatedControl(root, (ctrl) => ctrl.mUserData && ctrl.mUserData.simoderPatchId === "mod.replace");
        const afterSibling = findCreatedControl(root, (ctrl) => ctrl.mControlID === 557);
        assert.ok(replaced, "replace must create a control from the patch definition");
        assert.equal(replaced.mTop, 46);
        assert.equal(replaced.mHeight, 44);
        assert.equal(afterSibling.mTop, 96, "replace height delta must shift downstream siblings");
    }
    {
        const env = createScruiEnv();
        const tree = makeLayoutTree();
        env.windowObj.scrui.gUIManager.mCachedLayouts["Layouts/TestPanel.js"] = tree;
        syncOk(env, [{ ...treePatch("mod.remove"), op: "remove", target: "control:556" }]);
        const root = env.windowObj.scrui.cControlBase.Deserialize(tree, env.rootWindow);
        const removed = findCreatedControl(root, (ctrl) => ctrl.mControlID === 556);
        const afterSibling = findCreatedControl(root, (ctrl) => ctrl.mControlID === 557);
        assert.equal(removed, null, "remove must delete the anchor definition before instantiation");
        assert.equal(afterSibling.mTop, 46, "remove must pull downstream siblings up");
    }
    {
        const env = createScruiEnv();
        const tree = makeLayoutTree();
        env.windowObj.scrui.gUIManager.mCachedLayouts["Layouts/TestPanel.js"] = tree;
        syncOk(env, [{ ...treePatch("mod.props"), op: "modify_props", target: "control:556", node: { visible: false, label: "Renamed" } }]);
        const root = env.windowObj.scrui.cControlBase.Deserialize(tree, env.rootWindow);
        const modified = findCreatedControl(root, (ctrl) => ctrl.mControlID === 556);
        assert.ok(modified, "modify_props keeps the native control");
        assert.equal(modified.mIsVisible, false);
        const text = (modified.mChildren || []).find((ctrl) => ctrl.mText !== undefined);
        assert.ok(text, "modified control must keep its text child");
        assert.equal(text.mText, "Renamed");
    }
});

test("Live reconcile adopts tree-injected controls instead of mounting duplicates", () => {
    const env = createScruiEnv();
    const tree = makeLayoutTree();
    env.windowObj.scrui.gUIManager.mCachedLayouts["Layouts/TestPanel.js"] = tree;
    syncOk(env, [treePatch()], {}, 1);
    const root = env.windowObj.scrui.cControlBase.Deserialize(tree, env.rootWindow);
    const group = findCreatedControl(root, (ctrl) => ctrl.mInstanceID === 10);
    assert.equal(group.mChildren.length, 4);
    syncOk(env, [treePatch()], {}, 2);
    assert.equal(group.mChildren.length, 4, "tree-injected controls stay adopted across reconcile");
    assert.equal(group.mChildren[1].mTop, 46);
});

test("Main-menu hub alias mounts one native button below the first hub button and stays stable on reconcile", () => {
    const env = createScruiEnv();
    env.windowObj.__simoderMockPhase = "main.menu";
    env.windowObj.scrui.gUIManager.mCachedLayouts["0x4C4E6600#237051648"] = {
        type: "cButton",
        controlID: 237051648,
        width: 300,
        height: 74,
        children: [{ type: "cText", left: 0, top: 0, width: 300, height: 74, text: "PLAY" }],
    };
    const win = env.makeControl({ type: "cWindow", instanceID: 50, left: 100, top: 100, width: 400, height: 400, visibility: true }, null);
    env.rootWindow.mChildren.push(win);
    env.rootWindow.mRootElement.appendChild(win.mRootElement);
    const container = env.makeControl({ type: "cWindow", controlID: 241896001, instanceID: 51, left: 109, top: 5000, width: 300, height: 201, visibility: true }, win);
    win.mChildren.push(container);
    const playLast = env.makeControl({ type: "cButton", controlID: 237051575, instanceID: 52, left: 0, top: -23, width: 300, height: 74, visibility: true }, container);
    const myGames = env.makeControl({ type: "cButton", controlID: 237051648, instanceID: 53, left: 0, top: 67, width: 300, height: 74, visibility: true }, container);
    const world = env.makeControl({ type: "cButton", controlID: 237051652, instanceID: 54, left: 0, top: 145, width: 300, height: 74, visibility: true }, container);
    container.mChildren.push(playLast, myGames, world);
    const patch = {
        patchId: "simoder.base.mods-trigger-main",
        ownerModId: "simoder.base",
        ownerGeneration: 1,
        view: "main.menu",
        slot: "menu.actions",
        op: "append",
        node: { kind: "game_layout", id: "mods_hub", label: "Mods", width: 300, height: 74 },
    };
    syncOk(env, [patch], {}, 1);
    const host = env.windowObj.__simoderUiHost;
    const injected = (host.nativeLayoutControls || []).filter((ctrl) => ctrl.mRootElement && ctrl.mRootElement.getAttribute("data-simoder-patch") === "simoder.base.mods-trigger-main");
    assert.equal(injected.length, 1, "hub alias must mount exactly one native Mods button");
    assert.equal(injected[0].mTop, 235, "injected hub button must append at the bottom using the first-pair pitch (90px)");
    assert.equal(myGames.mTop, 67, "native hub buttons stay in place");
    assert.equal(world.mTop, 145, "native hub buttons stay in place");
    assert.ok(container.mHeight >= 291, "hub container height grows to fit the appended button");
    assert.equal(container.mChildren.length, 3, "native hub controls stay in place");
    syncOk(env, [patch], {}, 2);
    const hostAfter = env.windowObj.__simoderUiHost;
    const injectedAfter = (hostAfter.nativeLayoutControls || []).filter((ctrl) => ctrl.mRootElement && ctrl.mRootElement.getAttribute("data-simoder-patch") === "simoder.base.mods-trigger-main");
    assert.equal(injectedAfter.length, 1, "reconcile must not duplicate the hub button");
});
test("Main-menu alias is tree-injected at frame 0 (last button, container grows, keyframes patched)", () => {
    const env = createScruiEnv();
    const hub = {
        type: "cLayout", instanceID: 1, left: 0, top: 0, width: 1024, height: 768, visibility: true,
        children: [{
            type: "cWindow", instanceID: 2, controlID: 241896001, left: 109, top: 5000, width: 300, height: 201, visibility: true,
            children: [
                { type: "cWindow", instanceID: 3, left: -46, top: 39, width: 387, height: 51.76, visibility: true },
                { type: "cButton", instanceID: 4, controlID: 237051575, left: 0, top: -23, width: 300, height: 74, visibility: true, drawable: { type: 2, images: ["Button_HUB_Main_Normal.png"] }, children: [{ type: "cText", instanceID: 41, left: 0, top: 0, width: 300, height: 74, text: "Resume" }] },
                { type: "cButton", instanceID: 5, controlID: 237051648, left: 0, top: 67, width: 300, height: 74, visibility: true, drawable: { type: 2, images: ["Button_HUB_Main_Normal.png"] }, children: [{ type: "cText", instanceID: 51, left: 0, top: 0, width: 300, height: 74, text: "PLAY" }] },
                { type: "cButton", instanceID: 6, controlID: 237051652, left: 0, top: 145, width: 300, height: 74, visibility: true, drawable: { type: 2, images: ["Button_HUB_Main_Normal.png"] }, children: [{ type: "cText", instanceID: 61, left: 0, top: 0, width: 300, height: 74, text: "World" }] },
                { type: "cWindow", instanceID: 7, left: 30, top: 312, width: 387, height: 312, visibility: true },
            ],
        }],
        animations: [
            { type: "cAnimation", id: 241354926, triggerObjectIID: -1, triggerType: 12, controlTimelines: [
                { animatedControlIID: 2, propertyTimelines: [{ propertyID: "controlTop", keyFrames: [{ timeMS: 0, value: 5000 }, { timeMS: 200, value: 230 }] }] },
                { animatedControlIID: 4, propertyTimelines: [{ propertyID: "controlTop", keyFrames: [{ timeMS: 0, value: -23 }, { timeMS: 200, value: 72 }] }] },
                { animatedControlIID: 5, propertyTimelines: [{ propertyID: "controlTop", keyFrames: [{ timeMS: 0, value: 67 }, { timeMS: 200, value: 134 }] }] },
                { animatedControlIID: 6, propertyTimelines: [{ propertyID: "controlTop", keyFrames: [{ timeMS: 0, value: 145 }, { timeMS: 200, value: 224 }] }] },
            ]},
        ],
    };
    env.windowObj.scrui.gUIManager.mCachedLayouts["Layouts/GameEntry/HubLayout.js"] = hub;
    env.windowObj.__simoderMockPhase = "main.menu";
    syncOk(env, [{ patchId: "simoder.base.mods-trigger-main", ownerModId: "simoder.base", ownerGeneration: 1, view: "main.menu", slot: "menu.actions", op: "append", node: { label: "Mods", width: 300, height: 74 } }], {}, 1);
    const root = env.windowObj.scrui.cControlBase.Deserialize(hub, env.rootWindow);
    const injected = findCreatedControl(root, (c) => c.mUserData && c.mUserData.simoderPatchId === "simoder.base.mods-trigger-main");
    assert.ok(injected, "hub Mods must be injected into the tree");
    assert.equal(injected.mTop, 286, "Mods appends at the bottom below the last hub button rest position (224 + 62)");
    assert.equal(injected.mWidth, 300);
    assert.equal(injected.mHeight, 74);
    const container = env.byInstance[2];
    assert.equal(container.mHeight, 360, "hub container height grows to fit the appended button (286 + 74)");
    const lowerPanel = env.byInstance[7];
    assert.equal(lowerPanel.mHeight, 312, "lower hub panel (top=312) must never be expanded");
    const world = env.byInstance[6];
    assert.equal(world.mTop, 145, "native hub buttons keep their tree positions (RESUME, PLAY, WORLD, MODS)");
    // cAnimation.Start must NOT be hooked (hover animations never mutate panel height or button positions)
    assert.equal(env.windowObj.scrui.cAnimation && env.windowObj.scrui.cAnimation.prototype && env.windowObj.scrui.cAnimation.prototype.Start && env.windowObj.scrui.cAnimation.prototype.Start.__simoderPatched, undefined, "cAnimation.Start must not be hooked");
});

test("ESC alias is tree-injected with reversed-order reflow and keyframe adjustment", () => {
    const env = createScruiEnv();
    const esc = {
        type: "cLayout", instanceID: 1, left: 0, top: 0, width: 1024, height: 768, visibility: true,
        children: [{
            type: "cWindow", instanceID: 2, controlID: 900, left: 100, top: 100, width: 400, height: 300, visibility: true,
            children: [{
                type: "cWindow", instanceID: 3, left: 20, top: 20, width: 360, height: 298, visibility: true, drawable: { type: 5, cssStyles: ["Panel_flatFill_Bottom"] },
                children: [
                    { type: "cWindow", instanceID: 4, left: 0, top: -29, width: 360, height: 40, visibility: true, drawable: { type: 5, cssStyles: ["FE_Header_BG"] } },
                    { type: "cWindow", instanceID: 10, left: 61, top: 14, width: 220, height: 122, visibility: true, children: [
                        { type: "cButton", instanceID: 8, controlID: 246384586, left: 10, top: 82, width: 200, height: 30, visibility: true, children: [{ type: "cText", instanceID: 81, left: 6, top: 6, width: 188, height: 18, text: "Help Center" }] },
                        { type: "cButton", instanceID: 7, controlID: 246379005, left: 10, top: 46, width: 200, height: 30, visibility: true, children: [{ type: "cText", instanceID: 71, left: 6, top: 6, width: 188, height: 18, text: "Game Manual" }] },
                        { type: "cButton", instanceID: 6, controlID: 212665064, left: 10, top: 10, width: 200, height: 30, visibility: true, children: [{ type: "cText", instanceID: 61, left: 6, top: 6, width: 188, height: 18, text: "Settings" }] },
                    ]},
                    { type: "cButton", instanceID: 9, controlID: 279734646, left: 20, top: 157.5, width: 200, height: 30, visibility: true, children: [{ type: "cText", instanceID: 91, left: 6, top: 6, width: 188, height: 18, text: "Save Game" }] },
                    { type: "cWindow", instanceID: 11, left: 61, top: 187, width: 220, height: 86, visibility: true, children: [{ type: "cButton", instanceID: 12, controlID: 225389358, left: 10, top: -27.5, width: 200, height: 30, visibility: true, children: [{ type: "cText", instanceID: 121, left: 6, top: 6, width: 188, height: 18, text: "Resume Game" }] }] },
                ],
            }],
        }],
        animations: [
            { type: "cAnimation", id: 243710569, triggerObjectIID: -1, triggerType: 12, controlTimelines: [
                { animatedControlIID: 3, propertyTimelines: [{ propertyID: "controlHeight", keyFrames: [{ timeMS: 0, value: 200 }, { timeMS: 200, value: 260 }] }] },
                { animatedControlIID: 9, propertyTimelines: [{ propertyID: "controlTop", keyFrames: [{ timeMS: 0, value: 157.5 }, { timeMS: 200, value: 193.5 }] }] },
            ]},
        ],
    };
    env.windowObj.scrui.gUIManager.mCachedLayouts["Layouts/GlobalUI2.js"] = esc;
    // Also provide GENERIC_STANDARD_BUTTON (130x28) via node.value to prove ESC inherits SETTINGS (200x30) for both explicit MenuButton and generic Button!
    env.windowObj.scrui.gUIManager.mCachedLayouts["0x17A4BA99#241725112"] = { type: "cButton", width: 130, height: 28, children: [{ type: "cText", left: 6, top: 5, width: 118, height: 18, text: "" }] };
    syncOk(env, [
        { patchId: "simoder.base.mods-trigger-ingame", ownerModId: "simoder.base", ownerGeneration: 1, view: "ingame.options", slot: "menu.actions", op: "append", node: { kind: "game_layout", id: "mods_trigger_btn", source: "Layouts/GlobalUI2.js#212665064", value: "Layouts/GlobalUI2.js#212665064", label: "Mods" } },
        { patchId: "other.mod.extra-ingame", ownerModId: "other.mod", ownerGeneration: 1, view: "ingame.options", slot: "menu.actions", op: "append", node: { kind: "game_layout", id: "generic_btn", value: "0x17A4BA99#241725112", label: "Extra" } },
    ], {}, 1);
    const root = env.windowObj.scrui.cControlBase.Deserialize(esc, env.rootWindow);
    const injected = findCreatedControl(root, (c) => c.mUserData && c.mUserData.simoderPatchId === "simoder.base.mods-trigger-ingame");
    const extra = findCreatedControl(root, (c) => c.mUserData && c.mUserData.simoderPatchId === "other.mod.extra-ingame");
    assert.ok(injected, "ESC Mods must be injected into the tree");
    assert.ok(extra, "ESC generic Button must also be injected into the tree");
    assert.equal(injected.mWidth, 200, "ESC MenuButton must inherit SETTINGS width (200), not 130");
    assert.equal(injected.mHeight, 30, "ESC MenuButton must inherit SETTINGS height (30), not 28");
    assert.equal(injected.mChildren[0].mWidth, 188, "ESC MenuButton cText must keep centered SETTINGS width (188)");
    assert.equal(extra.mWidth, 200, "ESC generic Button without explicit source must inherit SETTINGS width (200), not 130");
    assert.equal(extra.mHeight, 30, "ESC generic Button without explicit source must inherit SETTINGS height (30), not 28");
    assert.equal(extra.mChildren[0].mWidth, 188, "ESC generic Button cText must keep centered SETTINGS width (188)");
    assert.equal(injected.mTop, 46, "Mods inserts below Settings with the detected gap");
    assert.equal(extra.mTop, 82, "Extra inserts below Mods with the detected gap");
    assert.equal(env.byInstance[7].mTop, 118, "Game Manual shifts below Extra (visual order)");
    assert.equal(env.byInstance[8].mTop, 154, "Help Center shifts below Game Manual");
    assert.equal(env.byInstance[9].mTop, 229.5, "Save Game shifts below the anchor group");
    assert.equal(env.byInstance[11].mTop, 303, "bottom group shifts with clearance");
    assert.equal(env.byInstance[3].mHeight, 414, "fill panel grows to contain the injected rows and shifted bottom group");
    const saveTimeline = env.windowObj.scrui.gUIManager.mAnimationManager.mAnimations[0].mControlTimelines[1];
    assert.equal(saveTimeline.mPropertyTimelines[0].mKeyFrames[1].mValue, 265.5, "Save controlTop keyframe is rewritten before animation starts");
});
