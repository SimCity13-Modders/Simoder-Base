/**
 * Pre-deserialization reflow & embedded animation keyframe helpers for `scrui-tree-patch.ts`.
 */

import { findTreeNodeParent } from "../anchors/scrui-target";

/** @summary One control inserted by a pre-deserialization patch. */
export interface InsertedTreeControl {
    instanceId: number;
    patchId: string;
    top: number;
    width: number;
    height: number;
}

/** @summary Geometry/identity record of one group patched inside a raw layout tree. */
export interface TreePatchGroup {
    groupKey: string;
    anchorControlId: number | null;
    anchorInstanceId: number | null;
    parentInstanceId: number | null;
    view: string;
    slot: string;
    patchIds: string[];
    signature: string;
    rowGap: number;
    inserted: InsertedTreeControl[];
    shifted: Array<{ instanceId: number; baseTop: number; delta: number }>;
    background: { instanceId: number | null; baseHeight: number; delta: number } | null;
}

const TOP_PROPERTIES = ["controlTop", "top"];
const HEIGHT_PROPERTIES = ["controlHeight", "height"];
const BOTTOM_GROUP_CLEARANCE = 43.5;
const BOTTOM_GROUP_GAP = 6;

export function numeric(value: any): number | null {
    const n = Number(value);
    return isFinite(n) ? n : null;
}

export function nodeTop(node: any): number {
    const top = numeric(node && node.top);
    return top === null ? 0 : top;
}

export function nodeHeight(node: any): number {
    const height = numeric(node && node.height);
    return height === null ? 30 : height;
}

export function isVisibleTreeNode(node: any): boolean {
    return !!node && typeof node === "object" && numeric(node.top) !== null && node.visibility !== false;
}

/** @summary Last keyframe value of a node's embedded controlTop timeline, if any. */
export function animationRestTop(tree: any, node: any): number | null {
    if (!node) {
        return null;
    }
    const id = Number(node.instanceID);
    if (!isFinite(id)) {
        return null;
    }
    const queue: any[] = tree ? [tree] : [];
    while (queue.length > 0) {
        const cur = queue.shift();
        if (!cur || typeof cur !== "object") {
            continue;
        }
        const animations = Array.isArray(cur.animations) ? cur.animations : [];
        for (let a = 0; a < animations.length; a += 1) {
            const timelines = animations[a] && Array.isArray(animations[a].controlTimelines) ? animations[a].controlTimelines : [];
            for (let i = 0; i < timelines.length; i += 1) {
                const timeline = timelines[i];
                if (Number(timeline && timeline.animatedControlIID) !== id) {
                    continue;
                }
                const properties = Array.isArray(timeline.propertyTimelines) ? timeline.propertyTimelines : [];
                for (let p = 0; p < properties.length; p += 1) {
                    if (String(properties[p].propertyID) !== "controlTop") {
                        continue;
                    }
                    const keyframes = Array.isArray(properties[p].keyFrames) ? properties[p].keyFrames : [];
                    if (keyframes.length === 0) {
                        break;
                    }
                    const last = numeric(keyframes[keyframes.length - 1].value);
                    if (last !== null) {
                        return last;
                    }
                }
            }
        }
        const children = Array.isArray(cur.children) ? cur.children : [];
        for (let i = 0; i < children.length; i += 1) {
            queue.push(children[i]);
        }
    }
    return null;
}

/** @summary Find the surrounding `Panel_flatFill` fill panel of a container node. */
export function findFillPanelAncestor(tree: any, container: any): any {
    let current = container;
    while (current && current !== tree) {
        const parent = findTreeNodeParent(tree, current);
        if (!parent) {
            break;
        }
        const drawable = parent.drawable || {};
        const styles = drawable.cssStyles || drawable.nineSliceStyles || [];
        for (let i = 0; i < styles.length; i += 1) {
            const style = String(styles[i]);
            if (style.indexOf("Panel_flatFill") !== -1 || style.indexOf("FE_MainMenu") !== -1) {
                return parent;
            }
        }
        current = parent;
    }
    return null;
}

export function recordNodeShift(node: any, baseTop: number, delta: number, groupKey: string): void {
    const existing = node.userData && typeof node.userData === "object" ? node.userData : {};
    const previous = existing.simoderShift && typeof existing.simoderShift === "object" ? existing.simoderShift : null;
    existing.simoderShift = {
        baseTop: previous ? Number(previous.baseTop) : baseTop,
        delta: previous ? Number(previous.delta || 0) + delta : delta,
    };
    existing.simoderGroupKey = groupKey;
    node.userData = existing;
}

/** @summary Rewrite embedded animation keyframes for shifted top/height controls. */
export function patchEmbeddedKeyframes(
    tree: any,
    topShifts: Array<{ instanceId: number; delta: number }>,
    heightShifts: Array<{ instanceId: number; delta: number }>
): void {
    const queue: any[] = tree ? [tree] : [];
    while (queue.length > 0) {
        const node = queue.shift();
        if (!node || typeof node !== "object") {
            continue;
        }
        const animations = Array.isArray(node.animations) ? node.animations : [];
        for (let a = 0; a < animations.length; a += 1) {
            const timelines = animations[a] && Array.isArray(animations[a].controlTimelines) ? animations[a].controlTimelines : [];
            for (let t = 0; t < timelines.length; t += 1) {
                const timeline = timelines[t];
                const animatedId = Number(timeline && timeline.animatedControlIID);
                let topDelta = 0;
                let heightDelta = 0;
                for (let s = 0; s < topShifts.length; s += 1) {
                    if (topShifts[s].instanceId === animatedId) {
                        topDelta += topShifts[s].delta;
                    }
                }
                for (let s = 0; s < heightShifts.length; s += 1) {
                    if (heightShifts[s].instanceId === animatedId) {
                        heightDelta += heightShifts[s].delta;
                    }
                }
                if (topDelta === 0 && heightDelta === 0) {
                    continue;
                }
                const propertyTimelines = Array.isArray(timeline.propertyTimelines) ? timeline.propertyTimelines : [];
                for (let p = 0; p < propertyTimelines.length; p += 1) {
                    const property = propertyTimelines[p];
                    const propertyId = String((property && property.propertyID) || "");
                    const isTop = TOP_PROPERTIES.indexOf(propertyId) !== -1;
                    const isHeight = HEIGHT_PROPERTIES.indexOf(propertyId) !== -1;
                    if (!isTop && !isHeight) {
                        continue;
                    }
                    const keyframes = Array.isArray(property.keyFrames) ? property.keyFrames : [];
                    for (let k = 0; k < keyframes.length; k += 1) {
                        const value = numeric(keyframes[k] && keyframes[k].value);
                        if (value === null) {
                            continue;
                        }
                        if (isTop) {
                            keyframes[k].value = Math.round((value + topDelta) * 10) / 10;
                        } else if (heightDelta !== 0 && value > 100) {
                            keyframes[k].value = Math.round((value + heightDelta) * 10) / 10;
                        }
                    }
                }
            }
        }
        const children = Array.isArray(node.children) ? node.children : [];
        for (let c = 0; c < children.length; c += 1) {
            queue.push(children[c]);
        }
    }
}

export function isHeaderNode(node: any): boolean {
    const drawable = (node && node.drawable) || {};
    const styles = drawable.cssStyles || drawable.nineSliceStyles || [];
    for (let i = 0; i < styles.length; i += 1) {
        if (String(styles[i]).indexOf("FE_Header_BG") !== -1) {
            return true;
        }
    }
    return false;
}

function hasChildControlId(node: any, id: number): boolean {
    if (!node || typeof node !== "object") {
        return false;
    }
    if (Number(node.controlID) === id) {
        return true;
    }
    const kids = Array.isArray(node.children) ? node.children : [];
    for (let i = 0; i < kids.length; i += 1) {
        if (hasChildControlId(kids[i], id)) {
            return true;
        }
    }
    return false;
}

export function isBottomGroupNode(node: any): boolean {
    if (!node || typeof node !== "object") {
        return false;
    }
    const id = Number(node.controlID);
    if (id === 225389358 || id === 158422761 || id === 246114684) {
        return true;
    }
    return hasChildControlId(node, 225389358);
}

/** @summary Shift the panel-level controls below the anchor group (Save/Load/divider/bottom). */
export function shiftPanelLower(
    tree: any,
    fill: any,
    groupParent: any,
    totalShift: number,
    record: TreePatchGroup,
    groupKey: string
): number {
    if (!fill) {
        return totalShift;
    }
    const kids = Array.isArray(fill.children) ? fill.children : [];
    const parentBottom = nodeTop(groupParent) + nodeHeight(groupParent);
    let maxMiddleBottom = 0;
    const bottomNodes: any[] = [];
    for (let i = 0; i < kids.length; i += 1) {
        const node = kids[i];
        if (!node || node === groupParent || isHeaderNode(node)) {
            continue;
        }
        if (isBottomGroupNode(node)) {
            bottomNodes.push(node);
            continue;
        }
        if (isVisibleTreeNode(node) && nodeTop(node) > parentBottom - 1) {
            const baseTop = nodeTop(node);
            node.top = Math.round((baseTop + totalShift) * 10) / 10;
            recordNodeShift(node, baseTop, totalShift, groupKey);
            record.shifted.push({ instanceId: Number(node.instanceID), baseTop: baseTop, delta: totalShift });
            const bottom = baseTop + totalShift + nodeHeight(node);
            if (bottom > maxMiddleBottom) {
                maxMiddleBottom = bottom;
            }
        }
    }
    let bottomExtra = totalShift;
    for (let i = 0; i < bottomNodes.length; i += 1) {
        const node = bottomNodes[i];
        const baseTop = nodeTop(node);
        const animRest = animationRestTop(tree, node);
        const effectiveBase = animRest !== null ? animRest : baseTop;
        if (maxMiddleBottom > 0 && effectiveBase + bottomExtra < maxMiddleBottom + BOTTOM_GROUP_GAP) {
            bottomExtra = maxMiddleBottom + BOTTOM_GROUP_CLEARANCE - effectiveBase;
        }
        node.top = Math.round((baseTop + bottomExtra) * 10) / 10;
        recordNodeShift(node, baseTop, bottomExtra, groupKey);
        record.shifted.push({ instanceId: Number(node.instanceID), baseTop: baseTop, delta: bottomExtra });
    }
    return bottomExtra;
}
