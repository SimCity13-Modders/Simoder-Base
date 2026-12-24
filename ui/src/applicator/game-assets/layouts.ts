/**
 * @summary Declarative `.layout` reference resolution and bounded recursive `layoutPath` inlining.
 *
 * Owned by Simoder-Base UI. Simoder only delivers raw `.layout` JSON resources; control-ID
 * selection, module merging, child ID namespacing and cycle/depth bounds live here.
 */

import { GROUP_LAYOUT, MAX_LAYOUT_INLINE_DEPTH, MAX_LAYOUT_INLINE_NODES, TYPE_LAYOUT } from "./config";

/** Raw layout resources plus the requested reference mapping produced by the host asset index. */
export interface RawGameLayouts {
    references?: { [key: string]: string };
    resources?: { [key: string]: any };
}

/** Multiply a 32-bit value by the FNV-1 prime modulo 2^32 without `Math.imul` (EAWebKit is ES5). */
function fnv1Multiply(hash: number): number {
    const lo = hash & 0xffff;
    const hi = (hash >>> 16) & 0xffff;
    const product = lo * 0x0193;
    const high = (lo * 0x0100 + hi * 0x0193 + Math.floor(product / 0x10000)) & 0xffff;
    return ((high * 0x10000) + (product & 0xffff)) >>> 0;
}

/** Compute SimCity's lowercase FNV-1 filename-stem hash. */
export function fnv1Lower(stem: string): number {
    const lower = stem.toLowerCase();
    let h = 0x811c9dc5;
    for (let i = 0; i < lower.length; i += 1) {
        h = fnv1Multiply(h) ^ lower.charCodeAt(i);
    }
    return h >>> 0;
}

function hex8(value: number): string {
    let hex = (value >>> 0).toString(16).toUpperCase();
    while (hex.length < 8) { hex = "0" + hex; }
    return hex;
}

function knownLayoutInstance(stem: string): number | null {
    const lower = stem.toLowerCase();
    if (lower === "categorybuttonwithicon2") { return 0x33b37bae; }
    if (lower === "budgetbutton") { return 0xde286e0e; }
    return null;
}

/** Resolve a `.layout` reference (`"0x154B8B98"`, `"154B8B98"`, or `"Layouts/Palette/SpeedPanel.js"`). */
export function resolveLayoutInstance(reference: string): number {
    const trimmed = reference.replace(/^\s+|\s+$/g, "");
    if (!trimmed || trimmed.length > 256 || /[^\x00-\x7f]/.test(trimmed) || trimmed.indexOf("..") !== -1 || /[:?#%\u0000]/.test(trimmed)) {
        throw new Error("invalid layout reference '" + reference + "'");
    }
    let hexPart: string | null = null;
    if (trimmed.indexOf("0x") === 0 || trimmed.indexOf("0X") === 0) { hexPart = trimmed.slice(2); }
    if (hexPart !== null) {
        if (!/^[0-9a-fA-F]{1,8}$/.test(hexPart)) { throw new Error("invalid hex layout id '" + reference + "'"); }
        return parseInt(hexPart, 16);
    }
    if (trimmed.length === 8 && /^[0-9a-fA-F]{8}$/.test(trimmed)) { return parseInt(trimmed, 16); }
    const parts = trimmed.split(/[\/\\]/);
    const name = parts[parts.length - 1] || "";
    let stem = "";
    if (name.length > 3 && name.slice(-3) === ".js") { stem = name.slice(0, -3); }
    else if (name.length > 5 && name.slice(-5) === ".json") { stem = name.slice(0, -5); }
    else { throw new Error("unsupported declarative layout reference '" + reference + "'"); }
    if (!stem || !/^[A-Za-z0-9_\- ]+$/.test(stem)) { throw new Error("invalid layout filename '" + reference + "'"); }
    const known = knownLayoutInstance(stem);
    return known !== null ? known : fnv1Lower(stem);
}

function cloneJson(value: any): any {
    if (value === null || typeof value !== "object") { return value; }
    if (Array.isArray(value)) {
        const arr: any[] = [];
        for (let i = 0; i < value.length; i += 1) { arr.push(cloneJson(value[i])); }
        return arr;
    }
    const out: any = {};
    const keys = Object.keys(value);
    for (let i = 0; i < keys.length; i += 1) { out[keys[i]] = cloneJson(value[keys[i]]); }
    return out;
}

function rawResource(resources: { [key: string]: any }, reference: string): any | null {
    if (Object.prototype.hasOwnProperty.call(resources, reference)) { return resources[reference]; }
    try {
        const id = resolveLayoutInstance(reference);
        const upper = hex8(id);
        if (Object.prototype.hasOwnProperty.call(resources, upper)) { return resources[upper]; }
        const lower = upper.toLowerCase();
        if (Object.prototype.hasOwnProperty.call(resources, lower)) { return resources[lower]; }
    } catch (_e) { /* unresolved reference */ }
    return null;
}

function mergeModule(template: any, wrapper: any, path: string): any {
    if (!template || typeof template !== "object" || Array.isArray(template)) { throw new Error("module template is not an object"); }
    const result: any = {};
    const keys = Object.keys(template);
    for (let i = 0; i < keys.length; i += 1) { result[keys[i]] = cloneJson(template[keys[i]]); }
    const children: any[] = Array.isArray(result.children) ? result.children.slice() : [];
    if (Array.isArray(wrapper.children)) { for (let i = 0; i < wrapper.children.length; i += 1) { children.push(cloneJson(wrapper.children[i])); } }
    const wkeys = Object.keys(wrapper);
    for (let i = 0; i < wkeys.length; i += 1) {
        const key = wkeys[i];
        if (key !== "children" && key !== "exposedProperties" && key !== "layoutPath") { result[key] = cloneJson(wrapper[key]); }
    }
    result.children = children;
    result._module = path;
    return result;
}

function namespaceChildIds(node: any, prefix: string): void {
    if (!node || typeof node !== "object") { return; }
    if (Object.prototype.hasOwnProperty.call(node, "instanceID")) {
        const idText = typeof node.instanceID === "string" ? node.instanceID : String(node.instanceID);
        node.instanceID = fnv1Lower(prefix + "::" + idText);
    }
    if (Array.isArray(node.children)) {
        for (let i = 0; i < node.children.length; i += 1) { namespaceChildIds(node.children[i], prefix); }
    }
}

function inlineNode(node: any, resources: { [key: string]: any }, stack: number[], count: { value: number }): any {
    count.value += 1;
    if (count.value > MAX_LAYOUT_INLINE_NODES || stack.length > MAX_LAYOUT_INLINE_DEPTH) {
        throw new Error("declarative layout graph exceeds preview bounds");
    }
    const path = node && typeof node.layoutPath === "string" ? node.layoutPath : "";
    if (path && path.toLowerCase() !== "none" && !node._module) {
        const modId = resolveLayoutInstance(path);
        for (let i = 0; i < stack.length; i += 1) { if (stack[i] === modId) { throw new Error("layout module cycle detected at '" + path + "'"); } }
        const raw = rawResource(resources, path);
        if (!raw) {
            node._module = path;
            node._missing = true;
            node.children = [];
            return node;
        }
        stack.push(modId);
        const template = raw;
        const wrapperIdSource = node.instanceID !== undefined ? (typeof node.instanceID === "string" ? node.instanceID : String(node.instanceID)) : hex8(modId);
        let merged = mergeModule(template, node, path);
        if (Array.isArray(merged.children)) {
            for (let i = 0; i < merged.children.length; i += 1) { namespaceChildIds(merged.children[i], wrapperIdSource); }
        }
        merged = inlineNode(merged, resources, stack, count);
        stack.pop();
        return merged;
    }
    if (node && Array.isArray(node.children)) {
        for (let i = 0; i < node.children.length; i += 1) { node.children[i] = inlineNode(node.children[i], resources, stack, count); }
    }
    return node;
}

function findControlId(node: any, controlId: number): any | null {
    if (!node || typeof node !== "object") { return null; }
    if (node.controlID === controlId) { return node; }
    if (Array.isArray(node.children)) {
        for (let i = 0; i < node.children.length; i += 1) {
            const found = findControlId(node.children[i], controlId);
            if (found) { return found; }
        }
    }
    return null;
}

/** Inline one raw layout reference, then select `#controlID` when requested. */
export function composeLayoutTree(payload: RawGameLayouts, reference: string): any | null {
    const resources = payload.resources || {};
    const hash = reference.indexOf("#");
    const baseRef = hash === -1 ? reference : reference.slice(0, hash);
    const controlText = hash === -1 ? "" : reference.slice(hash + 1);
    const raw = rawResource(resources, baseRef);
    if (raw === null) { return null; }
    const inlined = inlineNode(cloneJson(raw), resources, [resolveLayoutInstance(baseRef)], { value: 0 });
    if (!controlText) { return inlined; }
    const controlId = parseInt(controlText, 10);
    if (!isFinite(controlId)) { return null; }
    return findControlId(inlined, controlId);
}

/** Compose all requested `gameLayouts` entries from host-delivered raw resources. */
export function composeGameLayouts(payload: RawGameLayouts): { [key: string]: any } {
    const out: { [key: string]: any } = {};
    if (!payload || typeof payload !== "object") { return out; }
    const references = payload.references || {};
    const keys = Object.keys(references);
    for (let i = 0; i < keys.length; i += 1) {
        const key = keys[i];
        const target = references[key];
        try {
            const tree = composeLayoutTree(payload, target);
            if (tree !== null) { out[key] = tree; }
        } catch (_e) { /* unresolved/cyclic layout omitted like the raw resolver */ }
    }
    return out;
}

/** Exposed for diagnostics/tests: verify type/group identifiers match the declarative layout contract. */
export function isDeclarativeLayoutType(typeId: number, groupId: number): boolean {
    return typeId === TYPE_LAYOUT && groupId === GROUP_LAYOUT;
}

