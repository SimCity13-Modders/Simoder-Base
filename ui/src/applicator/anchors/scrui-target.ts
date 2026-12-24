/**
 * Patch descriptor, universal target resolution and template inheritance for the `scrui`
 * patching framework.
 *
 * A patch may target a native panel by:
 * - `control:<controlID>` — the native control with that `controlID`,
 * - `layout:<layoutRef>` / `layout:<layoutRef>#<controlID>` — a declarative layout reference,
 * - a backward-compatible slot alias (`ingame.options` / `main.menu` + `menu.actions`).
 */

import type { PatchEventWriter } from "../patch-events";
import { getScrui } from "../scrui-utils";

/** @summary One declarative patch as delivered by the native UI sync packet. */
export interface ScruiPatchDescriptor {
    patchId: string;
    ownerModId?: string;
    ownerGeneration: number;
    view: string;
    slot: string;
    op: string;
    target?: string | null;
    priority?: number;
    node: any;
    emit: PatchEventWriter;
}

/** @summary One backward-compatible slot alias with its native anchor metadata. */
export interface SlotAlias {
    view: string;
    slot: string;
    targetControlId?: number;
    targetClassName?: string;
    containerControlId?: number;
    templateControlId?: number;
    defaultLayoutRef: string;
    rowGap: number;
    defaultOp: string;
}

/** @summary Anchor a legacy slot patch to its native ESC/main-menu control. */
export const SLOT_ALIASES: SlotAlias[] = [
    {
        view: "ingame.options",
        slot: "menu.actions",
        targetControlId: 212665064,
        templateControlId: 212665064,
        defaultLayoutRef: "Layouts/GlobalUI2.js#212665064",
        rowGap: 6,
        defaultOp: "insert_after",
    },
    {
        view: "main.menu",
        slot: "menu.actions",
        containerControlId: 241896001,
        targetClassName: "FE_MainMenu_ButtonContainer",
        templateControlId: 237051648,
        defaultLayoutRef: "0x4C4E6600#237051648",
        rowGap: -12,
        defaultOp: "append",
    },
];

/** @summary Operations that create native controls inside a `scrui` container. */
const INSERT_OPS = ["prepend", "append", "insert_before", "insert_after"];

/** @summary Operations handled by the native `scrui` patcher. */
const NATIVE_OPS = ["prepend", "append", "insert_before", "insert_after", "replace", "remove", "modify_props"];

/** @summary Result of parsing one patch target specification. */
export interface ParsedTarget {
    kind: "control" | "layout";
    controlId: number | null;
    layoutRef: string;
}

/** @summary Find the alias for a legacy view/slot pair, if one is registered. */
export function resolveSlotAlias(patch: ScruiPatchDescriptor): SlotAlias | null {
    const slot = patch.slot || "menu.actions";
    for (let i = 0; i < SLOT_ALIASES.length; i += 1) {
        const alias = SLOT_ALIASES[i];
        if (patch.view === alias.view && slot === alias.slot) {
            return alias;
        }
    }
    return null;
}

/** @summary Parse a `control:` or `layout:` target specification. */
export function parseTarget(target?: string | null): ParsedTarget | null {
    if (!target || typeof target !== "string") {
        return null;
    }
    if (target.indexOf("control:") === 0) {
        const n = Number(target.slice(8));
        return { kind: "control", controlId: isFinite(n) ? n : null, layoutRef: "" };
    }
    if (target.indexOf("layout:") === 0) {
        const raw = target.slice(7);
        const hashIdx = raw.lastIndexOf("#");
        if (hashIdx === -1) {
            return { kind: "layout", controlId: null, layoutRef: raw };
        }
        const n = Number(raw.slice(hashIdx + 1));
        return { kind: "layout", controlId: isFinite(n) ? n : null, layoutRef: raw.slice(0, hashIdx) };
    }
    return null;
}

/** @summary Report whether a patch installs or edits real game controls. */
export function isNativeChromePatch(patch: ScruiPatchDescriptor): boolean {
    if (!patch) {
        return false;
    }
    if (!patch.node && patch.op !== "remove") {
        return false;
    }
    const slot = patch.slot || "";
    const op = String(patch.op || "append");
    if (slot === "menu.actions" && (patch.view === "ingame.options" || patch.view === "main.menu")) {
        return true;
    }
    if (NATIVE_OPS.indexOf(op) === -1) {
        return false;
    }
    if (parseTarget(patch.target) !== null) {
        return true;
    }
    // Sibling-ordering operations decorate another native patch by its patch id.
    return slot === "menu.actions" && (op === "insert_before" || op === "insert_after") && !!patch.target;
}

/** @summary Report whether an operation inserts a new native control. */
export function isInsertOp(op: string): boolean {
    return INSERT_OPS.indexOf(String(op || "")) !== -1;
}

/** @summary Order patches deterministically by priority and splice operations. */
export function orderPatches(patches: ScruiPatchDescriptor[], defaultOp: string): ScruiPatchDescriptor[] {
    const indexed: Array<{ patch: ScruiPatchDescriptor; index: number }> = [];
    for (let i = 0; i < patches.length; i += 1) {
        indexed.push({ patch: patches[i], index: i });
    }
    indexed.sort(function (a, b) {
        const delta = Number(a.patch.priority || 0) - Number(b.patch.priority || 0);
        return delta !== 0 ? delta : a.index - b.index;
    });
    const sorted: ScruiPatchDescriptor[] = [];
    for (let i = 0; i < indexed.length; i += 1) {
        sorted.push(indexed[i].patch);
    }
    const ordered: ScruiPatchDescriptor[] = [];
    for (let i = 0; i < sorted.length; i += 1) {
        const patch = sorted[i];
        const op = patch.op || defaultOp;
        if (op === "prepend") {
            ordered.unshift(patch);
            continue;
        }
        if ((op === "insert_before" || op === "insert_after") && patch.target) {
            let matchIdx = -1;
            for (let j = 0; j < ordered.length; j += 1) {
                const candidate = ordered[j];
                if (candidate.patchId === patch.target || (candidate.node && candidate.node.id === patch.target)) {
                    matchIdx = j;
                    break;
                }
            }
            if (matchIdx !== -1) {
                ordered.splice(op === "insert_after" ? matchIdx + 1 : matchIdx, 0, patch);
                continue;
            }
        }
        ordered.push(patch);
    }
    return ordered;
}

/** @summary Derive the row gap from a sorted list of `{top,height}` sibling boxes. */
export function detectRowGap(boxes: Array<{ top: number; height: number }>, fallback: number): number {
    if (boxes.length < 2) {
        return fallback;
    }
    const sorted = boxes.slice().sort(function (a, b) {
        return a.top - b.top;
    });
    if (sorted[1].top - sorted[0].top < 16) {
        return fallback;
    }
    const gap = Math.round((sorted[1].top - (sorted[0].top + sorted[0].height)) * 10) / 10;
    if (gap >= -24 && gap <= 48) {
        return gap;
    }
    return fallback;
}

/** @summary Resolve the layout path whose cached/declared tree is the given object. */
export function findLayoutPathForTree(host: any, tree: any): string {
    if (!tree || typeof tree !== "object") {
        return "";
    }
    const layouts = (host && host.gameLayouts) || {};
    const keys = Object.keys(layouts);
    for (let i = 0; i < keys.length; i += 1) {
        if (layouts[keys[i]] === tree) {
            return keys[i];
        }
    }
    const scrui = getScrui();
    const cached = scrui && scrui.gUIManager ? scrui.gUIManager.mCachedLayouts : null;
    if (cached && typeof cached === "object") {
        const cacheKeys = Object.keys(cached);
        for (let i = 0; i < cacheKeys.length; i += 1) {
            if (cached[cacheKeys[i]] === tree) {
                return cacheKeys[i];
            }
        }
    }
    return "";
}

/** @summary Depth-first search for a raw layout node by native `controlID`. */
export function findTreeNodeByControlId(root: any, controlId: number): any {
    if (!root || typeof root !== "object" || !isFinite(controlId)) {
        return null;
    }
    if (Number(root.controlID) === controlId) {
        return root;
    }
    const children = Array.isArray(root.children) ? root.children : [];
    for (let i = 0; i < children.length; i += 1) {
        const found = findTreeNodeByControlId(children[i], controlId);
        if (found) {
            return found;
        }
    }
    return null;
}

/** @summary Find the raw layout parent node of a descendant node. */
export function findTreeNodeParent(root: any, target: any): any {
    if (!root || !target) {
        return null;
    }
    const children = Array.isArray(root.children) ? root.children : [];
    for (let i = 0; i < children.length; i += 1) {
        if (children[i] === target) {
            return root;
        }
        const found = findTreeNodeParent(children[i], target);
        if (found) {
            return found;
        }
    }
    return null;
}

/** @summary Find a raw layout node whose drawable style list contains a CSS class. */
export function findTreeNodeByStyleClass(root: any, className: string): any {
    if (!root || typeof root !== "object" || !className) {
        return null;
    }
    const drawable = root.drawable || {};
    const styles = drawable.cssStyles || drawable.nineSliceStyles || drawable.images || [];
    for (let i = 0; i < styles.length; i += 1) {
        if (String(styles[i]).indexOf(className) !== -1) {
            return root;
        }
    }
    const children = Array.isArray(root.children) ? root.children : [];
    for (let i = 0; i < children.length; i += 1) {
        const found = findTreeNodeByStyleClass(children[i], className);
        if (found) {
            return found;
        }
    }
    return null;
}

/** @summary Clone a raw layout/template tree for mutation. */
export function cloneTree(tree: any): any {
    return tree ? JSON.parse(JSON.stringify(tree)) : null;
}

/** @summary Next unused `instanceID` inside a raw layout tree. */
export function nextTreeInstanceId(tree: any, start: number): number {
    let maxId = Math.max(0, Math.floor(start));
    const queue: any[] = tree ? [tree] : [];
    while (queue.length > 0) {
        const node = queue.shift();
        if (!node || typeof node !== "object") {
            continue;
        }
        const id = Number(node.instanceID);
        if (isFinite(id) && id > maxId) {
            maxId = id;
        }
        const children = Array.isArray(node.children) ? node.children : [];
        for (let i = 0; i < children.length; i += 1) {
            queue.push(children[i]);
        }
    }
    return maxId + 1;
}

/** @summary Resolve a raw template definition from `host.gameLayouts` or `mCachedLayouts`. */
export function resolveTemplateDefinition(host: any, reference: string): any {
    if (!reference) {
        return null;
    }
    const hashIdx = reference.lastIndexOf("#");
    const fileRef = hashIdx === -1 ? reference : reference.slice(0, hashIdx);
    const controlId = hashIdx === -1 ? null : Number(reference.slice(hashIdx + 1));
    const layouts = (host && host.gameLayouts) || {};
    const scrui = getScrui();
    const cached = scrui && scrui.gUIManager ? scrui.gUIManager.mCachedLayouts : null;
    const candidates = [reference, fileRef];
    for (let i = 0; i < candidates.length; i += 1) {
        const key = candidates[i];
        let root = layouts[key] || (cached ? cached[key] : null);
        if (!root && cached) {
            const keys = Object.keys(cached);
            for (let k = 0; k < keys.length; k += 1) {
                const tail = keys[k].lastIndexOf("!");
                const instance = tail === -1 ? "" : keys[k].slice(tail + 1).split(".")[0];
                if (instance && key.indexOf(instance) !== -1) {
                    root = cached[keys[k]];
                    break;
                }
            }
        }
        if (!root) {
            continue;
        }
        if (controlId !== null && isFinite(controlId)) {
            const found = findTreeNodeByControlId(root, controlId);
            if (found) {
                return cloneTree(found);
            }
        }
        return cloneTree(root);
    }
    return null;
}

/** @summary Remove identifiers/animations from a cloned template before re-instantiation. */
export function sanitizeTemplateDefinition(def: any): any {
    if (!def || typeof def !== "object") {
        return null;
    }
    delete def.controlID;
    delete def.animations;
    delete def.exposedProperties;
    delete def.layoutPath;
    delete def.comment;
    delete def.userData;
    def.visibility = true;
    return def;
}

/** @summary Set the visible label of a button-like template definition. */
export function applyTemplateLabel(def: any, label: string): void {
    if (!def || (!label && label !== "")) {
        return;
    }
    const text = String(label);
    const queue: any[] = [def];
    let firstText: any = null;
    while (queue.length > 0) {
        const node = queue.shift();
        if (!node || typeof node !== "object") {
            continue;
        }
        if (node.type === "cText" && !firstText) {
            firstText = node;
            break;
        }
        const children = Array.isArray(node.children) ? node.children : [];
        for (let i = 0; i < children.length; i += 1) {
            queue.push(children[i]);
        }
    }
    if (!firstText) {
        return;
    }
    delete firstText.localeString;
    delete firstText.tooltipLocaleString;
    delete firstText.placeholderLocaleString;
    firstText.text = text;
}

/** @summary Apply explicit patch overrides onto a template definition. */
export function applyTemplateOverrides(def: any, patch: ScruiPatchDescriptor, width: number, height: number, instanceId: number): void {
    const node = patch.node || {};
    const origWidth = Number(def.width || width);
    const finalWidth = typeof node.width === "number" && node.width > 0 ? node.width : width;
    const finalHeight = typeof node.height === "number" && node.height > 0 ? node.height : height;
    def.instanceID = instanceId;
    def.left = typeof node.left === "number" ? node.left : 0;
    def.top = 0;
    def.width = finalWidth;
    def.height = finalHeight;
    if (finalWidth !== origWidth && Array.isArray(def.children)) {
        const deltaW = finalWidth - origWidth;
        for (let i = 0; i < def.children.length; i += 1) {
            const ch = def.children[i];
            if (ch && ch.type === "cText" && typeof ch.width === "number") {
                ch.width = Math.max(20, ch.width + deltaW);
            }
        }
    }
    def.visibility = node.visible !== false;
    if (node.disabled === true) {
        def.enabled = false;
    }
    if (typeof node.label === "string" || typeof node.text === "string") {
        applyTemplateLabel(def, typeof node.label === "string" ? node.label : String(node.text));
    }
    def.userData = { simoderPatchId: patch.patchId, simoderGeneration: patch.ownerGeneration };
}
