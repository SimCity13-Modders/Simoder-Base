/**
 * Pre-deserialization layout-tree transform for the universal `scrui` patcher.
 *
 * Runs inside the `scrui.cControlBase.Deserialize` hook on a private clone of the raw
 * layout tree, before any native control is instantiated. It injects cloned sibling
 * definitions, shifts the surrounding controls, grows the enclosing fill panel and rewrites
 * the embedded `cAnimation` keyframes so the panel renders at its final geometry from frame 0.
 */

import {
    ScruiPatchDescriptor,
    SlotAlias,
    cloneTree,
    detectRowGap,
    findTreeNodeByControlId,
    findTreeNodeByStyleClass,
    findTreeNodeParent,
    isInsertOp,
    nextTreeInstanceId,
    orderPatches,
    parseTarget,
    resolveSlotAlias,
    resolveTemplateDefinition,
    sanitizeTemplateDefinition,
    applyTemplateOverrides,
} from "../anchors/scrui-target";

import {
    InsertedTreeControl,
    TreePatchGroup,
    animationRestTop,
    findFillPanelAncestor,
    isVisibleTreeNode,
    nodeHeight,
    nodeTop,
    numeric,
    patchEmbeddedKeyframes,
    recordNodeShift,
    shiftPanelLower,
} from "./scrui-tree-flow";

export type { InsertedTreeControl, TreePatchGroup };

/** @summary Result of transforming one raw layout tree. */
export interface TreePatchResult {
    groups: TreePatchGroup[];
    signature: string;
}

function signatureOf(patches: ScruiPatchDescriptor[]): string {
    const parts: string[] = [];
    for (let i = 0; i < patches.length; i += 1) {
        const patch = patches[i];
        parts.push([patch.patchId, patch.ownerGeneration, patch.op, patch.target || "", JSON.stringify(patch.node || {})].join(":"));
    }
    parts.sort();
    return parts.join("|");
}



function sameRef(a: string, b: string): boolean {
    if (!a || !b) {
        return false;
    }
    const normalize = function (value: string): string {
        return value.replace(/^0x/i, "").toLowerCase();
    };
    return normalize(a) === normalize(b);
}

function matchesLayout(patch: ScruiPatchDescriptor, layoutPath: string, hasExplicitControlId: boolean): boolean {
    const parsed = parseTarget(patch.target);
    if (!parsed || parsed.kind !== "layout" || hasExplicitControlId) {
        return true;
    }
    if (!layoutPath) {
        return false;
    }
    if (!parsed.layoutRef) {
        return true;
    }
    if (sameRef(parsed.layoutRef, layoutPath)) {
        return true;
    }
    const tail = layoutPath.lastIndexOf("!");
    if (tail !== -1) {
        const instance = layoutPath.slice(tail + 1).split(".")[0];
        if (instance && sameRef(parsed.layoutRef, instance)) {
            return true;
        }
    }
    return false;
}

interface ResolvedAnchor {
    anchor: any;
    parent: any;
    controlId: number | null;
    appendToBottom: boolean;
}

/** @summary The hub buttons inside the main-menu button container. */
function hubButtonNodes(container: any): any[] {
    const kids = Array.isArray(container.children) ? container.children : [];
    const out: any[] = [];
    for (let i = 0; i < kids.length; i += 1) {
        const kid = kids[i];
        if (!kid || kid.type !== "cButton") {
            continue;
        }
        const images = kid.drawable && Array.isArray(kid.drawable.images) ? kid.drawable.images : [];
        const isHub = images.length > 0 && String(images[0]).indexOf("Button_HUB") !== -1;
        const knownId = Number(kid.controlID);
        if (isHub || knownId === 237051575 || knownId === 237051648 || knownId === 237051652) {
            out.push(kid);
        }
    }
    return out;
}

function resolveAnchor(tree: any, patch: ScruiPatchDescriptor, alias: SlotAlias | null): ResolvedAnchor | null {
    const parsed = parseTarget(patch.target);
    const explicitId = parsed && parsed.controlId !== null ? parsed.controlId : null;
    const targetId = explicitId !== null ? explicitId : alias && alias.targetControlId ? alias.targetControlId : null;
    if (targetId !== null) {
        const anchor = findTreeNodeByControlId(tree, targetId);
        if (!anchor) {
            return null;
        }
        const parent = findTreeNodeParent(tree, anchor);
        return parent ? { anchor: anchor, parent: parent, controlId: targetId, appendToBottom: false } : null;
    }
    if (parsed && parsed.kind === "layout" && parsed.controlId === null) {
        // A bare layout target anchors to the first identified child of that layout.
        const kids = Array.isArray(tree.children) ? tree.children : [];
        for (let i = 0; i < kids.length; i += 1) {
            const kid = kids[i];
            if (kid && kid.controlID !== undefined && numeric(kid.top) !== null) {
                return { anchor: kid, parent: tree, controlId: null, appendToBottom: false };
            }
        }
        return null;
    }
    if (alias && alias.containerControlId) {
        const container = findTreeNodeByControlId(tree, alias.containerControlId);
        if (!container) {
            return null;
        }
        const buttons = hubButtonNodes(container);
        if (buttons.length === 0) {
            return null;
        }
        buttons.sort(function (a, b) {
            return nodeTop(a) - nodeTop(b);
        });
        return { anchor: buttons[buttons.length - 1], parent: container, controlId: alias.containerControlId, appendToBottom: true };
    }
    if (alias && alias.targetClassName) {
        const anchor = findTreeNodeByStyleClass(tree, alias.targetClassName);
        if (!anchor) {
            return null;
        }
        const parent = findTreeNodeParent(tree, anchor);
        return parent ? { anchor: anchor, parent: parent, controlId: null, appendToBottom: false } : null;
    }
    return null;
}

function buildDefinition(
    host: any,
    tree: any,
    patch: ScruiPatchDescriptor,
    templateNode: any,
    alias: SlotAlias | null,
    anchorWidth: number,
    anchorHeight: number,
    groupKey: string
): any {
    const node = patch.node || {};
    let def: any = null;
    const explicitSource = typeof node.source === "string" && node.source.length > 0 ? node.source : "";
    if (explicitSource) {
        def = resolveTemplateDefinition(host, explicitSource);
        if (!def) {
            const hashIdx = explicitSource.lastIndexOf("#");
            const cid = hashIdx !== -1 ? Number(explicitSource.slice(hashIdx + 1)) : NaN;
            if (isFinite(cid)) {
                const matched = findTreeNodeByControlId(tree, cid);
                if (matched) {
                    def = cloneTree(matched);
                }
            }
        }
    } else {
        if (alias && alias.defaultLayoutRef) {
            def = resolveTemplateDefinition(host, alias.defaultLayoutRef);
        }
        if (!def && alias && alias.templateControlId) {
            const canonical = findTreeNodeByControlId(tree, alias.templateControlId);
            if (canonical) {
                def = cloneTree(canonical);
            }
        }
        if (!def) {
            def = cloneTree(templateNode);
        }
    }
    if (!def && typeof node.value === "string" && node.value.length > 0) {
        def = resolveTemplateDefinition(host, node.value);
    }
    if (!def) {
        return null;
    }
    sanitizeTemplateDefinition(def);
    const tplWidth = numeric(def.width) !== null ? Number(def.width) : anchorWidth;
    const tplHeight = numeric(def.height) !== null ? Number(def.height) : anchorHeight;
    const width = typeof node.width === "number" && node.width > 0 ? node.width : tplWidth;
    const height = typeof node.height === "number" && node.height > 0 ? node.height : tplHeight;
    def.instanceID = nextTreeInstanceId(tree, Math.max(1000, Number(def.instanceID || 0)));
    applyTemplateOverrides(def, patch, width, height, def.instanceID);
    if (!def.userData || typeof def.userData !== "object") { def.userData = {}; }
    def.userData.simoderGroupKey = groupKey;
    return def;
}

interface CollectedGroup {
    key: string;
    anchor: any;
    parent: any;
    alias: SlotAlias | null;
    patches: ScruiPatchDescriptor[];
    controlId: number | null;
    appendToBottom: boolean;
}

function collectGroups(tree: any, layoutPath: string, patches: ScruiPatchDescriptor[]): CollectedGroup[] {
    const groups: CollectedGroup[] = [];
    const byKey: any = Object.create(null);
    const pending: ScruiPatchDescriptor[] = [];
    for (let i = 0; i < patches.length; i += 1) {
        const patch = patches[i];
        if (!patch || (!patch.node && patch.op !== "remove")) {
            continue;
        }
        const alias = resolveSlotAlias(patch);
        const parsed = parseTarget(patch.target);
        if (!matchesLayout(patch, layoutPath, !!(parsed && parsed.controlId !== null))) {
            continue;
        }
        const resolved = resolveAnchor(tree, patch, alias);
        if (!resolved) {
            pending.push(patch);
            continue;
        }
        const key = alias
            ? "alias:" + alias.view + "." + alias.slot
            : parsed && parsed.kind === "layout"
              ? "layout:" + parsed.layoutRef + "#" + String(parsed.controlId === null ? "" : parsed.controlId)
              : "control:" + String(parsed && parsed.controlId !== null ? parsed.controlId : "?");
        if (byKey[key] === undefined) {
            byKey[key] = groups.length;
            groups.push({ key: key, anchor: resolved.anchor, parent: resolved.parent, alias: alias, patches: [], controlId: resolved.controlId, appendToBottom: resolved.appendToBottom });
        }
        groups[byKey[key]].patches.push(patch);
    }
    // Ordering-only operations (`insert_before`/`insert_after` a sibling patch id) join the
    // group of the patch they reference.
    if (pending.length > 0) {
        const groupByPatch: any = Object.create(null);
        for (let g = 0; g < groups.length; g += 1) {
            for (let p = 0; p < groups[g].patches.length; p += 1) {
                groupByPatch[groups[g].patches[p].patchId] = g;
                const nodeId = groups[g].patches[p].node && groups[g].patches[p].node.id;
                if (nodeId) {
                    groupByPatch[String(nodeId)] = g;
                }
            }
        }
        for (let i = 0; i < pending.length; i += 1) {
            const patch = pending[i];
            if ((patch.op === "insert_before" || patch.op === "insert_after") && patch.target && groupByPatch[patch.target] !== undefined) {
                groups[groupByPatch[patch.target]].patches.push(patch);
            }
        }
    }
    return groups;
}
function applyGroup(host: any, tree: any, group: CollectedGroup): TreePatchGroup | null {
    const parent = group.parent;
    const ordered = orderPatches(group.patches, group.alias ? group.alias.defaultOp : "insert_after");
    const rowGapFallback = group.alias ? group.alias.rowGap : 6;
    const anchorTop = nodeTop(group.anchor);
    const anchorHeight = nodeHeight(group.anchor);
    const anchorWidth = numeric(group.anchor.width) !== null ? Number(group.anchor.width) : 168;
    const anchorLeft = numeric(group.anchor.left) !== null ? Number(group.anchor.left) : 0;
    const record: TreePatchGroup = {
        groupKey: group.key,
        anchorControlId: group.controlId,
        anchorInstanceId: numeric(group.anchor.instanceID),
        parentInstanceId: numeric(parent.instanceID),
        view: group.alias ? group.alias.view : group.patches[0].view || "",
        slot: group.alias ? group.alias.slot : group.patches[0].slot || "menu.actions",
        patchIds: [],
        signature: signatureOf(ordered),
        rowGap: rowGapFallback,
        inserted: [],
        shifted: [],
        background: null,
    };

    // --- Main-menu hub: append after the last hub button (frame-0, rides the container). ---
    if (group.appendToBottom) {
        const buttons = hubButtonNodes(parent).sort(function (a: any, b: any) {
            const ra = animationRestTop(tree, a);
            const rb = animationRestTop(tree, b);
            return (ra !== null ? ra : nodeTop(a)) - (rb !== null ? rb : nodeTop(b));
        });
        const restTop = animationRestTop(tree, group.anchor);
        const baseTop = restTop !== null ? restTop : anchorTop;
        let gap = group.alias ? group.alias.rowGap : -12;
        if (buttons.length >= 2) {
            const first = buttons[0];
            const second = buttons[1];
            const r0 = animationRestTop(tree, first);
            const r1 = animationRestTop(tree, second);
            const t0 = r0 !== null ? r0 : nodeTop(first);
            const t1 = r1 !== null ? r1 : nodeTop(second);
            const detected = Math.round((t1 - (t0 + nodeHeight(first))) * 10) / 10;
            if (detected >= -24 && detected <= 48) {
                gap = detected;
            }
        }
        let cursor = baseTop + anchorHeight + gap;
        for (let p = 0; p < ordered.length; p += 1) {
            const patch = ordered[p];
            const node = patch.node || {};
            record.patchIds.push(patch.patchId);
            if (!isInsertOp(patch.op || (group.alias ? group.alias.defaultOp : "append"))) {
                continue;
            }
            const def = buildDefinition(host, tree, patch, group.anchor, group.alias, anchorWidth, anchorHeight, group.key);
            if (!def) {
                continue;
            }
            const width = numeric(def.width) !== null ? Number(def.width) : anchorWidth;
            const height = numeric(def.height) !== null ? Number(def.height) : anchorHeight;
            def.left = anchorLeft;
            def.top = Math.round(cursor * 10) / 10;
            def.width = width;
            def.height = height;
            if (!def.userData || typeof def.userData !== "object") { def.userData = {}; }
            def.userData.simoderHubInjected = true;
            parent.children.push(def);
            record.inserted.push({ instanceId: Number(def.instanceID), patchId: patch.patchId, top: Number(def.top), width: width, height: height });
            cursor += height + gap;
        }
        if (record.inserted.length === 0) {
            return null;
        }
        const baseHeight = numeric(parent.height) !== null ? Number(parent.height) : 0;
        const lastInserted = record.inserted[record.inserted.length - 1];
        const maxBottom = lastInserted ? lastInserted.top + lastInserted.height : cursor;
        const grownHeight = Math.max(baseHeight, Math.ceil(maxBottom));
        const deltaH = grownHeight - baseHeight;
        if (deltaH > 0) {
            parent.height = grownHeight;
            const existing = parent.userData && typeof parent.userData === "object" ? parent.userData : {};
            existing.simoderHeightShift = { baseHeight: baseHeight, delta: deltaH };
            existing.simoderGroupKey = group.key;
            parent.userData = existing;
            record.background = { instanceId: numeric(parent.instanceID), baseHeight: baseHeight, delta: deltaH };
            const parentKids = Array.isArray(parent.children) ? parent.children : [];
            for (let k = 0; k < parentKids.length; k += 1) {
                const bg = parentKids[k];
                if (bg && bg.type === "cWindow" && nodeTop(bg) < 150 && numeric(bg.height) !== null && Number(bg.height) > 40) {
                    bg.height = Math.round((Number(bg.height) + deltaH) * 10) / 10;
                }
            }
        }
        return record;
    }

    // --- Generic / ESC panel: insert after the anchor and reflow the surrounding controls. ---
    let anchorIndex = parent.children.indexOf(group.anchor);
    if (anchorIndex === -1) {
        return null;
    }
    const boxes: Array<{ top: number; height: number }> = [];
    for (let i = 0; i < parent.children.length; i += 1) {
        const node = parent.children[i];
        if (isVisibleTreeNode(node)) {
            boxes.push({ top: nodeTop(node), height: nodeHeight(node) });
        }
    }
    const rowGap = detectRowGap(boxes, rowGapFallback);
    record.rowGap = rowGap;
    const downstream: any[] = [];
    for (let i = 0; i < parent.children.length; i += 1) {
        const node = parent.children[i];
        if (node !== group.anchor && isVisibleTreeNode(node) && nodeTop(node) > anchorTop + 1) {
            downstream.push(node);
        }
    }
    let cursorTop = anchorTop + anchorHeight + rowGap;
    let cumulativeShift = 0;
    let removed = false;
    let modified = false;
    let replaced = false;

    for (let p = 0; p < ordered.length; p += 1) {
        const patch = ordered[p];
        const node = patch.node || {};
        record.patchIds.push(patch.patchId);
        if (patch.op === "modify_props") {
            modified = true;
            if (typeof node.visible === "boolean") { group.anchor.visibility = node.visible; }
            if (typeof node.disabled === "boolean") { group.anchor.enabled = !node.disabled; }
            if (typeof node.width === "number" && node.width > 0) { group.anchor.width = node.width; }
            if (typeof node.height === "number" && node.height > 0) { group.anchor.height = node.height; }
            if (typeof node.label === "string" || typeof node.text === "string") {
                const text = String(typeof node.label === "string" ? node.label : node.text);
                const children = Array.isArray(group.anchor.children) ? group.anchor.children : [];
                for (let c = 0; c < children.length; c += 1) {
                    if (children[c] && children[c].type === "cText") {
                        delete children[c].localeString;
                        children[c].text = text;
                        break;
                    }
                }
            }
            continue;
        }
        if (patch.op === "remove") {
            const index = parent.children.indexOf(group.anchor);
            if (index !== -1) {
                parent.children.splice(index, 1);
                removed = true;
                cumulativeShift -= anchorHeight + rowGap;
            }
            break;
        }
        if (patch.op === "replace") {
            const def = buildDefinition(host, tree, patch, group.anchor, group.alias, anchorWidth, anchorHeight, group.key);
            if (!def) { continue; }
            def.left = anchorLeft;
            def.top = anchorTop;
            parent.children[anchorIndex] = def;
            group.anchor = def;
            replaced = true;
            cumulativeShift += nodeHeight(def) - anchorHeight;
            continue;
        }
        if (!isInsertOp(patch.op)) {
            continue;
        }
        const def = buildDefinition(host, tree, patch, group.anchor, group.alias, anchorWidth, anchorHeight, group.key);
        if (!def) { continue; }
        const width = numeric(def.width) !== null ? Number(def.width) : anchorWidth;
        const height = numeric(def.height) !== null ? Number(def.height) : anchorHeight;
        def.left = anchorLeft;
        def.top = Math.round(cursorTop * 10) / 10;
        def.width = width;
        def.height = height;
        parent.children.splice(anchorIndex + 1 + record.inserted.length, 0, def);
        record.inserted.push({ instanceId: Number(def.instanceID), patchId: patch.patchId, top: Number(def.top), width: width, height: height });
        cursorTop += height + rowGap;
        cumulativeShift += height + rowGap;
    }

    if (!removed && !modified && !replaced && record.inserted.length === 0 && cumulativeShift === 0) {
        return null;
    }
    if (cumulativeShift !== 0) {
        for (let i = 0; i < downstream.length; i += 1) {
            const sibling = downstream[i];
            const baseTop = nodeTop(sibling);
            sibling.top = Math.round((baseTop + cumulativeShift) * 10) / 10;
            recordNodeShift(sibling, baseTop, cumulativeShift, group.key);
            record.shifted.push({ instanceId: Number(sibling.instanceID), baseTop: baseTop, delta: cumulativeShift });
        }
        const fill = findFillPanelAncestor(tree, parent);
        if (fill && numeric(fill.height) !== null && cumulativeShift > 0) {
            const baseHeight = Number(fill.height);
            const panelShift = shiftPanelLower(tree, fill, parent, cumulativeShift, record, group.key);
            const effective = Math.max(cumulativeShift, panelShift);
            fill.height = Math.round((baseHeight + effective) * 10) / 10;
            const existing = fill.userData && typeof fill.userData === "object" ? fill.userData : {};
            existing.simoderHeightShift = { baseHeight: baseHeight, delta: effective };
            existing.simoderGroupKey = group.key;
            fill.userData = existing;
            record.background = { instanceId: numeric(fill.instanceID), baseHeight: baseHeight, delta: effective };
        } else if (group.alias && group.alias.containerControlId && numeric(parent.height) !== null && cumulativeShift > 0) {
            const baseHeight = Number(parent.height);
            parent.height = Math.round((baseHeight + cumulativeShift) * 10) / 10;
            const existing = parent.userData && typeof parent.userData === "object" ? parent.userData : {};
            existing.simoderHeightShift = { baseHeight: baseHeight, delta: cumulativeShift };
            existing.simoderGroupKey = group.key;
            parent.userData = existing;
            record.background = { instanceId: numeric(parent.instanceID), baseHeight: baseHeight, delta: cumulativeShift };
        }
    }
    return record;
}

/** @summary Transform one cloned raw layout tree so matching patches are instantiated natively. */
export function applyPatchesToLayoutTree(
    host: any,
    tree: any,
    layoutPath: string,
    patches: ScruiPatchDescriptor[]
): TreePatchResult {
    const result: TreePatchResult = { groups: [], signature: signatureOf(patches) };
    if (!tree || typeof tree !== "object" || patches.length === 0) {
        return result;
    }
    const collected = collectGroups(tree, layoutPath, patches);
    for (let g = 0; g < collected.length; g += 1) {
        const record = applyGroup(host, tree, collected[g]);
        if (record) {
            result.groups.push(record);
        }
    }
    const topShifts: Array<{ instanceId: number; delta: number }> = [];
    const heightShifts: Array<{ instanceId: number; delta: number }> = [];
    for (let g = 0; g < result.groups.length; g += 1) {
        const group = result.groups[g];
        for (let s = 0; s < group.shifted.length; s += 1) {
            const entry = group.shifted[s];
            let found = false;
            for (let t = 0; t < topShifts.length; t += 1) {
                if (topShifts[t].instanceId === entry.instanceId) {
                    topShifts[t].delta += entry.delta;
                    found = true;
                    break;
                }
            }
            if (!found) {
                topShifts.push({ instanceId: entry.instanceId, delta: entry.delta });
            }
        }
        if (group.background && group.background.instanceId !== null) {
            heightShifts.push({ instanceId: group.background.instanceId, delta: group.background.delta });
        }
    }
    patchEmbeddedKeyframes(tree, topShifts, heightShifts);
    return result;
}
