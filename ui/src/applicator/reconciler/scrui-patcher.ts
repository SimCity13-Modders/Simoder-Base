/**
 * Universal `scrui` PreHook UI patching framework.
 *
 * Modifies raw `scrui` JSON layout trees inside `scrui.cControlBase.Deserialize` before native
 * controls or animations are instantiated, provides idempotent hub alignment during main-menu
 * open/close animations (`HUB_ANIMATION_IDS`), and delegates HotReload fallback mounting to
 * `scrui-fallback.ts`.
 */

import type { PatchEventWriter } from "../patch-events";
import {
    ScruiPatchDescriptor,
    cloneTree,
    findLayoutPathForTree,
    findTreeNodeByControlId,
    findTreeNodeByStyleClass,
    isNativeChromePatch,
    parseTarget,
    resolveSlotAlias,
} from "../anchors/scrui-target";
import { applySafeNodeStyle, attachButtonOverlays } from "./scrui-layout";
import { applyPatchesToLayoutTree, TreePatchGroup, TreePatchResult } from "./scrui-tree-patch";
import {
    alignHubControlsToVisibleSiblings,
    mountMissingLiveAliasOrTarget,
    restoreLivePatches,
} from "./scrui-fallback";
import { getScrui, setCtrlHeight, setCtrlTop, trackAdjusted } from "../scrui-utils";

export { restoreLivePatches };

const HUB_ANIMATION_IDS = [241354926, 244749562, 253643031, 267879713, 267897006];

interface TreePanel {
    rootCtrl: any;
    groups: TreePatchGroup[];
}

interface AdoptedControl {
    control: any;
    patchId: string;
    groupKey: string;
    isMainMenu: boolean;
}

function patchesSignature(patches: ScruiPatchDescriptor[]): string {
    const parts: string[] = [];
    for (let i = 0; i < patches.length; i += 1) {
        const p = patches[i];
        parts.push([p.patchId, p.ownerGeneration, p.op, p.target || "", JSON.stringify(p.node || {})].join(":"));
    }
    parts.sort();
    return parts.join("|");
}

function nativePatches(patches: ScruiPatchDescriptor[]): ScruiPatchDescriptor[] {
    const out: ScruiPatchDescriptor[] = [];
    for (let i = 0; i < patches.length; i += 1) {
        if (patches[i] && isNativeChromePatch(patches[i])) {
            out.push(patches[i]);
        }
    }
    return out;
}

function patchesMatchingTree(tree: any, layoutPath: string, patches: ScruiPatchDescriptor[]): ScruiPatchDescriptor[] {
    const out: ScruiPatchDescriptor[] = [];
    for (let i = 0; i < patches.length; i += 1) {
        const patch = patches[i];
        if (!patch || (!patch.node && patch.op !== "remove")) {
            continue;
        }
        const alias = resolveSlotAlias(patch);
        const parsed = parseTarget(patch.target);
        const explicitId = parsed && parsed.controlId !== null ? parsed.controlId : null;
        if (explicitId !== null && findTreeNodeByControlId(tree, explicitId)) {
            out.push(patch);
            continue;
        }
        if (parsed && parsed.kind === "layout" && parsed.controlId === null) {
            if (layoutPath && (layoutPath === parsed.layoutRef || layoutPath.indexOf(parsed.layoutRef) !== -1)) {
                out.push(patch);
            }
            continue;
        }
        if (alias && alias.targetControlId && findTreeNodeByControlId(tree, alias.targetControlId)) {
            out.push(patch);
            continue;
        }
        if (alias && alias.containerControlId && findTreeNodeByControlId(tree, alias.containerControlId)) {
            out.push(patch);
            continue;
        }
        if (alias && alias.targetClassName && findTreeNodeByStyleClass(tree, alias.targetClassName)) {
            out.push(patch);
        }
    }
    const matchedIds: any = Object.create(null);
    for (let i = 0; i < out.length; i += 1) {
        matchedIds[out[i].patchId] = true;
        if (out[i].node && out[i].node.id) {
            matchedIds[String(out[i].node.id)] = true;
        }
    }
    for (let i = 0; i < patches.length; i += 1) {
        const p = patches[i];
        if (p && out.indexOf(p) === -1 && (p.op === "insert_before" || p.op === "insert_after") && p.target && matchedIds[p.target]) {
            out.push(p);
        }
    }
    return out;
}

function walkControls(root: any, visit: (ctrl: any) => void): void {
    if (!root || typeof root !== "object") {
        return;
    }
    visit(root);
    const children = Array.isArray(root.mChildren) ? root.mChildren : [];
    for (let i = 0; i < children.length; i += 1) {
        walkControls(children[i], visit);
    }
}

function finalizeInjectedControl(host: any, doc: Document, ctrl: any, descriptor: ScruiPatchDescriptor): void {
    const node = descriptor.node || {};
    const textControls: any[] = [];
    const kids = Array.isArray(ctrl.mChildren) ? ctrl.mChildren : [];
    for (let i = 0; i < kids.length; i += 1) {
        if (kids[i] && typeof kids[i].SetText === "function") {
            textControls.push(kids[i]);
        }
    }
    const fullLabel = node.label !== undefined && node.label !== null
        ? String(node.label) + (node.badge ? " (" + node.badge + ")" : "")
        : null;
    if (fullLabel !== null) {
        for (let i = 0; i < textControls.length; i += 1) {
            textControls[i].SetText(fullLabel);
        }
    }
    if (typeof node.disabled === "boolean" && typeof ctrl.SetEnabled === "function") {
        ctrl.SetEnabled(!node.disabled);
    }
    if (node.tooltip && typeof ctrl.SetTooltipText === "function") {
        ctrl.SetTooltipText(String(node.tooltip));
    }
    if (node.style) {
        applySafeNodeStyle(ctrl.mRootElement, node.style, textControls);
    }
    const scrui = getScrui();
    const activate = function () {
        if (node.disabled) {
            return;
        }
        descriptor.emit(host, descriptor.patchId, node.action || "layout_click", node.id || null, null);
    };
    if (typeof ctrl.RegisterEventCallback === "function" && scrui) {
        ctrl.RegisterEventCallback(scrui.kMsgTypeButtonClicked, activate);
    }
    if (ctrl.mRootElement) {
        if (!ctrl.mRootElement.onclick && !node.disabled) {
            ctrl.mRootElement.onclick = activate;
        }
        if (node.action && ctrl.mRootElement.setAttribute) {
            ctrl.mRootElement.setAttribute("data-simoder-native-action", String(node.action));
        }
        if ((node.badge !== undefined && node.badge !== null) || Array.isArray(node.children)) {
            const renderChild = host && host.__simoderRenderChild ? host.__simoderRenderChild : function () { return null; };
            attachButtonOverlays(doc, ctrl.mRootElement, {
                ...node,
                __nativeRenderChild: function (childNode: any) {
                    return renderChild(descriptor.patchId, childNode, descriptor.emit);
                },
            });
        }
    }
}

function registerAppliedTree(host: any, doc: Document, rootCtrl: any, result: TreePatchResult, descriptors: ScruiPatchDescriptor[]): void {
    if (!host || !rootCtrl) {
        return;
    }
    host.__simoderTreePanels = Array.isArray(host.__simoderTreePanels) ? host.__simoderTreePanels : [];
    host.__simoderAdopted = Array.isArray(host.__simoderAdopted) ? host.__simoderAdopted : [];
    host.__simoderHubControls = Array.isArray(host.__simoderHubControls) ? host.__simoderHubControls : [];
    const descriptorByPatch: any = Object.create(null);
    for (let i = 0; i < descriptors.length; i += 1) {
        descriptorByPatch[descriptors[i].patchId] = descriptors[i];
    }
    const known: any = Object.create(null);
    for (let i = 0; i < host.__simoderAdopted.length; i += 1) {
        known[host.__simoderAdopted[i].patchId] = true;
    }
    walkControls(rootCtrl, function (ctrl: any) {
        const ud = ctrl && ctrl.mUserData;
        if (!ud || typeof ud !== "object") {
            return;
        }
        if (ud.simoderPatchId && !known[String(ud.simoderPatchId)]) {
            const patchId = String(ud.simoderPatchId);
            known[patchId] = true;
            if (ctrl.mRootElement && ctrl.mRootElement.setAttribute) {
                ctrl.mRootElement.setAttribute("data-simoder-patch", patchId);
                ctrl.mRootElement.setAttribute("data-simoder-generation", String(ud.simoderGeneration || 0));
            }
            const desc = descriptorByPatch[patchId];
            if (desc) {
                finalizeInjectedControl(host, doc, ctrl, desc);
            }
            const isHub = ud.simoderHubInjected === true || String(ud.simoderGroupKey || "").indexOf("alias:main.menu") === 0;
            host.__simoderAdopted.push({ control: ctrl, patchId, groupKey: String(ud.simoderGroupKey || ""), isMainMenu: isHub });
            if (isHub && host.__simoderHubControls.indexOf(ctrl) === -1) {
                host.__simoderHubControls.push(ctrl);
            }
        }
        if (ud.simoderShift && typeof ud.simoderShift === "object") {
            ctrl.__simoderBaseTop = Number(ud.simoderShift.baseTop);
            ctrl.__simoderAppliedTopShift = Number(ud.simoderShift.delta || 0);
            ctrl.__simoderLastSetTop = Number(ctrl.mTop);
            ctrl.__simoderTreeGroupKey = String(ud.simoderGroupKey || "");
            trackAdjusted(host, ctrl);
        }
        if (ud.simoderHeightShift && typeof ud.simoderHeightShift === "object") {
            ctrl.__simoderBaseHeight = Number(ud.simoderHeightShift.baseHeight);
            ctrl.__simoderAppliedHeightShift = Number(ud.simoderHeightShift.delta || 0);
            ctrl.__simoderLastSetHeight = Number(ctrl.mHeight);
            ctrl.__simoderTreeGroupKey = String(ud.simoderGroupKey || "");
            trackAdjusted(host, ctrl);
        }
    });
    host.__simoderTreePanels.push({ rootCtrl, groups: result.groups });
}

function pruneAndTeardown(host: any, keepGroupKeys?: Record<string, boolean>): void {
    const panels: TreePanel[] = host && Array.isArray(host.__simoderTreePanels) ? host.__simoderTreePanels : [];
    const keptPanels: TreePanel[] = [];
    for (let i = 0; i < panels.length; i += 1) {
        if (panels[i] && panels[i].rootCtrl && !panels[i].rootCtrl.mPrivate_IsDestroyed) {
            keptPanels.push(panels[i]);
        }
    }
    if (host) {
        host.__simoderTreePanels = keptPanels;
    }

    const adopted: AdoptedControl[] = host && Array.isArray(host.__simoderAdopted) ? host.__simoderAdopted : [];
    const keptAdopted: AdoptedControl[] = [];
    for (let i = 0; i < adopted.length; i += 1) {
        const entry = adopted[i];
        if (!entry || !entry.control || entry.control.mPrivate_IsDestroyed) {
            continue;
        }
        if (keepGroupKeys && !keepGroupKeys[entry.groupKey]) {
            if (typeof entry.control.DestroyControl === "function") {
                try { entry.control.DestroyControl(); } catch (_e) {}
            }
            continue;
        }
        keptAdopted.push(entry);
    }
    if (host) {
        host.__simoderAdopted = keptAdopted;
        host.__simoderHubControls = keptAdopted.filter((e) => e.isMainMenu).map((e) => e.control);
    }

    const adjusted = host && Array.isArray(host.__simoderContainerAdjusted) ? host.__simoderContainerAdjusted : [];
    const keptAdjusted: any[] = [];
    for (let i = 0; i < adjusted.length; i += 1) {
        const ctrl = adjusted[i];
        if (!ctrl || ctrl.mPrivate_IsDestroyed) {
            continue;
        }
        const gk = String(ctrl.__simoderTreeGroupKey || "");
        if (keepGroupKeys && gk && !keepGroupKeys[gk]) {
            if (typeof ctrl.__simoderBaseTop === "number") { setCtrlTop(ctrl, ctrl.__simoderBaseTop); }
            if (typeof ctrl.__simoderBaseHeight === "number") { setCtrlHeight(ctrl, ctrl.__simoderBaseHeight); }
            delete ctrl.__simoderBaseTop;
            delete ctrl.__simoderAppliedTopShift;
            delete ctrl.__simoderLastSetTop;
            delete ctrl.__simoderBaseHeight;
            delete ctrl.__simoderAppliedHeightShift;
            delete ctrl.__simoderLastSetHeight;
            delete ctrl.__simoderTreeGroupKey;
            continue;
        }
        keptAdjusted.push(ctrl);
    }
    if (host) {
        host.__simoderContainerAdjusted = keptAdjusted;
    }
}

export function installScruiPatchHook(host: any, doc: Document): void {
    const scrui = getScrui();
    if (!scrui) {
        return;
    }
    if (scrui.cControlBase && typeof scrui.cControlBase.Deserialize === "function" && !scrui.cControlBase.Deserialize.__simoderPatched) {
        const originalDeserialize = scrui.cControlBase.Deserialize;
        const wrappedDeserialize = function (this: any, tree: any, parent: any, ctx: any) {
            const activeHost = host || (typeof window !== "undefined" ? (window as any).__simoderUiHost : null);
            let workingTree = tree;
            let applied: TreePatchResult | null = null;
            let matchedPatches: ScruiPatchDescriptor[] = [];
            if (activeHost && ctx === undefined && tree && typeof tree === "object" && !activeHost.__simoderSuppressTreePatch) {
                const allPatches = activeHost.__simoderScruiPatches || [];
                if (allPatches.length > 0) {
                    const layoutPath = findLayoutPathForTree(activeHost, tree);
                    matchedPatches = patchesMatchingTree(tree, layoutPath, allPatches);
                    if (matchedPatches.length > 0) {
                        try {
                            workingTree = cloneTree(tree);
                            applied = applyPatchesToLayoutTree(activeHost, workingTree, layoutPath, matchedPatches);
                            if (applied.groups.length === 0) {
                                workingTree = tree;
                                applied = null;
                            }
                        } catch (_e) {
                            workingTree = tree;
                            applied = null;
                        }
                    }
                }
            }
            const control = originalDeserialize.call(this, workingTree, parent, ctx);
            if (applied && control) {
                registerAppliedTree(activeHost, doc, control, applied, matchedPatches);
            }
            return control;
        };
        (wrappedDeserialize as any).__simoderPatched = true;
        (wrappedDeserialize as any).__simoderOriginal = originalDeserialize;
        scrui.cControlBase.Deserialize = wrappedDeserialize;
    }

    if (scrui.cAnimation && scrui.cAnimation.prototype && typeof scrui.cAnimation.prototype.Update === "function" && !scrui.cAnimation.prototype.Update.__simoderPatched) {
        const originalUpdate = scrui.cAnimation.prototype.Update;
        const wrappedUpdate = function (this: any) {
            const result = originalUpdate.apply(this, arguments);
            const activeHost = host || (typeof window !== "undefined" ? (window as any).__simoderUiHost : null);
            if (activeHost && !activeHost.__simoderSuppressTreePatch && this && HUB_ANIMATION_IDS.indexOf(Number(this.mID)) !== -1) {
                alignHubControlsToVisibleSiblings(activeHost);
            }
            return result;
        };
        (wrappedUpdate as any).__simoderPatched = true;
        scrui.cAnimation.prototype.Update = wrappedUpdate;
    }
}

export function syncScruiPatches(
    host: any,
    doc: Document,
    activePatches: ScruiPatchDescriptor[],
    renderChild: (patchId: string, childNode: any, emit: PatchEventWriter) => HTMLElement,
    shouldReconcile: boolean,
    currentPhase?: string,
    activeViews?: string[]
): void {
    installScruiPatchHook(host, doc);
    if (!host) {
        return;
    }
    const patches = nativePatches(activePatches || []);
    host.__simoderScruiPatches = patches;
    host.__simoderRenderChild = renderChild;
    host.__simoderDoc = doc;
    if (!shouldReconcile) {
        const pending: ScruiPatchDescriptor[] = Array.isArray(host.__simoderPendingPatches) ? host.__simoderPendingPatches : [];
        if (pending.length > 0) {
            mountMissingLiveAliasOrTarget(host, doc, pending, finalizeInjectedControl, currentPhase, activeViews);
        }
        return;
    }

    const panels: TreePanel[] = Array.isArray(host.__simoderTreePanels) ? host.__simoderTreePanels : [];
    const keepGroupKeys: Record<string, boolean> = Object.create(null);
    for (let p = 0; p < panels.length; p += 1) {
        for (let g = 0; g < panels[p].groups.length; g += 1) {
            const grp = panels[p].groups[g];
            const current = patches.filter((c) => grp.patchIds.indexOf(c.patchId) !== -1);
            if (patchesSignature(current) === grp.signature && current.length === grp.patchIds.length) {
                keepGroupKeys[grp.groupKey] = true;
            }
        }
    }
    pruneAndTeardown(host, keepGroupKeys);
    restoreLivePatches(host, currentPhase);

    const adoptedIds: Record<string, boolean> = Object.create(null);
    const adopted: AdoptedControl[] = Array.isArray(host.__simoderAdopted) ? host.__simoderAdopted : [];
    for (let i = 0; i < adopted.length; i += 1) {
        if (adopted[i] && adopted[i].control && !adopted[i].control.mPrivate_IsDestroyed) {
            adoptedIds[adopted[i].patchId] = true;
        }
    }
    const missing = patches.filter((p) => !adoptedIds[p.patchId]);
    host.__simoderPendingPatches = missing.slice();
    if (missing.length > 0) {
        mountMissingLiveAliasOrTarget(host, doc, missing, finalizeInjectedControl, currentPhase, activeViews);
    }
    if (currentPhase === "main.menu") {
        alignHubControlsToVisibleSiblings(host);
    }
}
