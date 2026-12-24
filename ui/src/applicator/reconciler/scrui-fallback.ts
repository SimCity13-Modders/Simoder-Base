/**
 * Live fallback & HotReload alignment helpers for `scrui-patcher.ts`.
 *
 * Handles:
 * - Idempotent main-menu hub button alignment & upper translucent panel sizing (`HUB_ANIMATION_IDS`)
 * - Mounting patches whose target panel was already open when HotReload/reconcile fired
 * - Restoring live geometry adjustments across phase transitions
 */

import {
    ScruiPatchDescriptor,
    SlotAlias,
    applyTemplateOverrides,
    detectRowGap,
    isInsertOp,
    orderPatches,
    parseTarget,
    resolveSlotAlias,
    resolveTemplateDefinition,
    sanitizeTemplateDefinition,
} from "../anchors/scrui-target";
import {
    containsCtrl,
    findChildById,
    getCtrlStyleNames,
    getScrui,
    isCtrlVisible,
    isHeaderCtrl,
    isSimoderCtrl,
    readTrackedBaseHeight,
    readTrackedBaseTop,
    setCtrlHeight,
    setCtrlTop,
} from "../scrui-utils";

const BTN_RESUME = 225389358;
const BTN_EXIT_TO_MAIN_MENU = 158422761;
const BTN_QUIT_SIMCITY = 246114684;

export type FinalizeControlFn = (host: any, doc: Document, ctrl: any, descriptor: ScruiPatchDescriptor) => void;

export function alignHubControlsToVisibleSiblings(host: any): void {
    const scrui = getScrui();
    const mgr = scrui && scrui.gUIManager;
    if (!host || !mgr || typeof mgr.FindControlByID !== "function") {
        return;
    }
    const container = mgr.FindControlByID(241896001);
    if (!container || !Array.isArray(container.mChildren)) {
        return;
    }
    const injected: any[] = Array.isArray(host.__simoderHubControls)
        ? host.__simoderHubControls.filter((c: any) => c && !c.mPrivate_IsDestroyed && c.mParentControl === container)
        : [];
    if (injected.length === 0) {
        return;
    }
    const visNative: any[] = [];
    for (let i = 0; i < container.mChildren.length; i += 1) {
        const c = container.mChildren[i];
        const cls = c && c.mRootElement ? String(c.mRootElement.className || "") : "";
        if (
            c &&
            !isSimoderCtrl(c) &&
            injected.indexOf(c) === -1 &&
            isCtrlVisible(c) &&
            (cls.indexOf("cButton") !== -1 ||
                Number(c.mControlID) === 237051575 ||
                Number(c.mControlID) === 237051648 ||
                Number(c.mControlID) === 237051652)
        ) {
            visNative.push(c);
        }
    }
    if (visNative.length === 0) {
        return;
    }
    visNative.sort((a, b) => Number(a.mTop || 0) - Number(b.mTop || 0));
    const pitch = visNative.length >= 2 ? Number(visNative[1].mTop || 0) - Number(visNative[0].mTop || 0) : 62;
    const step = pitch >= 40 && pitch <= 110 ? pitch : 62;
    const last = visNative[visNative.length - 1];
    const opacity = typeof last.mOpacity === "number" ? last.mOpacity : 1;

    for (let i = 0; i < injected.length; i += 1) {
        const ctrl = injected[i];
        const targetTop = Math.round((Number(last.mTop || 0) + step * (i + 1)) * 10) / 10;
        if (typeof ctrl.SetPosition === "function") {
            ctrl.SetPosition(Number(last.mLeft || 0), targetTop, Number(ctrl.mWidth || last.mWidth || 300), Number(ctrl.mHeight || last.mHeight || 74));
        }
        if (typeof ctrl.SetOpacity === "function") {
            ctrl.SetOpacity(opacity);
        }
    }
    const extraHeight = step * injected.length;
    if (typeof container.__simoderHubBaseH !== "number") {
        container.__simoderHubBaseH = Number(container.mHeight || 201);
    }
    setCtrlHeight(container, Math.round(container.__simoderHubBaseH + extraHeight));

    // Only expand the upper translucent rounded background panels (top < 150), never lower panels (top >= 150).
    // Stop descending once a panel matches so stretch-pinned children (e.g. Rollover_Recessed inside TransparentWindowWithStroke) are not expanded twice.
    for (let i = 0; i < container.mChildren.length; i += 1) {
        const childWin = container.mChildren[i];
        if (!childWin || isSimoderCtrl(childWin) || visNative.indexOf(childWin) !== -1 || Number(childWin.mTop || 0) >= 150) {
            continue;
        }
        const stack: any[] = [childWin];
        while (stack.length > 0) {
            const p = stack.shift();
            if (!p) {
                continue;
            }
            const style = getCtrlStyleNames(p);
            const cls = p.mRootElement ? String(p.mRootElement.className || "") : "";
            if (
                (style.indexOf("TransparentWindowWithStroke") !== -1 ||
                    style.indexOf("Rollover_Recessed") !== -1 ||
                    cls.indexOf("TransparentWindowWithStroke") !== -1 ||
                    cls.indexOf("Rollover_Recessed") !== -1) &&
                typeof p.SetHeight === "function"
            ) {
                if (typeof p.__simoderHubBaseH !== "number") {
                    p.__simoderHubBaseH = Number(p.mHeight || 0);
                }
                setCtrlHeight(p, Math.round(p.__simoderHubBaseH + extraHeight));
                continue;
            }
            const ch = Array.isArray(p.mChildren) ? p.mChildren : [];
            for (let k = 0; k < ch.length; k += 1) {
                stack.push(ch[k]);
            }
        }
    }
}

export function findAnimationRestProp(targetCtrl: any, rootCtrl: any, propNames: string[]): number | null {
    const s = getScrui();
    const mgr = s && s.gAnimationManager;
    const anims: any[] = mgr && Array.isArray(mgr.mAnimations) ? mgr.mAnimations.slice() : [];
    const q: any[] = rootCtrl ? [rootCtrl] : [];
    while (q.length > 0) {
        const cur = q.shift();
        if (!cur) { continue; }
        if (Array.isArray(cur.mTriggeredAnimations)) {
            for (let i = 0; i < cur.mTriggeredAnimations.length; i += 1) { anims.push(cur.mTriggeredAnimations[i]); }
        }
        if (Array.isArray(cur.mChildren)) {
            for (let i = 0; i < cur.mChildren.length; i += 1) { q.push(cur.mChildren[i]); }
        }
    }
    let best: number | null = null;
    for (let i = 0; i < anims.length; i += 1) {
        const tls = anims[i] && Array.isArray(anims[i].mControlTimelines) ? anims[i].mControlTimelines : [];
        for (let t = 0; t < tls.length; t += 1) {
            if (!tls[t] || tls[t].mAnimatedControl !== targetCtrl) { continue; }
            const pts = Array.isArray(tls[t].mPropertyTimelines) ? tls[t].mPropertyTimelines : [];
            for (let p = 0; p < pts.length; p += 1) {
                if (pts[p] && propNames.indexOf(String(pts[p].mPropertyID || "")) !== -1) {
                    const kfs = Array.isArray(pts[p].mKeyFrames) ? pts[p].mKeyFrames : [];
                    if (kfs.length > 0 && isFinite(Number(kfs[kfs.length - 1].mValue))) {
                        best = Number(kfs[kfs.length - 1].mValue);
                    }
                }
            }
        }
    }
    return best;
}

export function restoreLivePatches(host: any, currentPhase?: string): void {
    const adjusted = host && Array.isArray(host.__simoderLiveAdjusted) ? host.__simoderLiveAdjusted : [];
    for (let i = 0; i < adjusted.length; i += 1) {
        const ctrl = adjusted[i];
        if (!ctrl || ctrl.mPrivate_IsDestroyed) {
            continue;
        }
        if (typeof ctrl.__simoderLiveBaseTop === "number" && typeof ctrl.__simoderLiveLastTop === "number" && Math.abs(Number(ctrl.mTop || 0) - ctrl.__simoderLiveLastTop) <= 1) {
            setCtrlTop(ctrl, ctrl.__simoderLiveBaseTop);
        }
        if (typeof ctrl.__simoderLiveBaseH === "number" && typeof ctrl.__simoderLiveLastH === "number" && Math.abs(Number(ctrl.mHeight || 0) - ctrl.__simoderLiveLastH) <= 1) {
            setCtrlHeight(ctrl, ctrl.__simoderLiveBaseH);
        }
        delete ctrl.__simoderLiveBaseTop;
        delete ctrl.__simoderLiveLastTop;
        delete ctrl.__simoderLiveBaseH;
        delete ctrl.__simoderLiveLastH;
    }
    if (host) {
        host.__simoderLiveAdjusted = [];
        if (currentPhase === undefined) {
            host.__simoderHubControls = [];
        }
    }
}

export function mountMissingLiveAliasOrTarget(
    host: any,
    doc: Document,
    patches: ScruiPatchDescriptor[],
    finalizeControl: FinalizeControlFn,
    currentPhase?: string,
    activeViews?: string[]
): void {
    const s = getScrui();
    const mgr = s && s.gUIManager;
    if (!mgr || !s.cControlBase || typeof s.cControlBase.Deserialize !== "function") {
        return;
    }
    const origDeserialize = (s.cControlBase.Deserialize as any).__simoderOriginal || s.cControlBase.Deserialize;
    const findById = mgr.FindControlByID || mgr.FindControl;
    if (typeof findById !== "function") {
        return;
    }

    const groups: Record<string, { anchor: any; parent: any; alias: SlotAlias | null; isHub: boolean; items: ScruiPatchDescriptor[] }> = Object.create(null);
    const keys: string[] = [];
    for (let i = 0; i < patches.length; i += 1) {
        const p = patches[i];
        if (!p || !p.node || p.node.visible === false || !isInsertOp(p.op || "append")) {
            continue;
        }
        if (p.view && p.view !== "*" && p.view !== currentPhase && (!activeViews || activeViews.indexOf(p.view) === -1)) {
            continue;
        }
        const alias = resolveSlotAlias(p);
        const parsed = parseTarget(p.target);
        let anchor: any = null;
        let parent: any = null;
        let isHub = false;
        if (alias && alias.containerControlId) {
            const col = findById.call(mgr, alias.containerControlId);
            if (col && isCtrlVisible(col) && Array.isArray(col.mChildren)) {
                const btns = col.mChildren.filter((c: any) => c && !isSimoderCtrl(c) && isCtrlVisible(c) && String((c.mRootElement && c.mRootElement.className) || "").indexOf("cButton") !== -1);
                btns.sort((a: any, b: any) => Number(a.mTop || 0) - Number(b.mTop || 0));
                if (btns.length > 0) {
                    parent = col;
                    anchor = btns[btns.length - 1];
                    isHub = true;
                }
            }
        } else {
            const tid = parsed && parsed.controlId !== null ? parsed.controlId : alias && alias.targetControlId ? alias.targetControlId : null;
            if (tid !== null) {
                const found = findById.call(mgr, tid);
                if (found && isCtrlVisible(found) && found.mParentControl) {
                    anchor = found;
                    parent = found.mParentControl;
                }
            }
        }
        if (!anchor || !parent) {
            continue;
        }
        const key = (isHub ? "hub:" : "live:") + String(anchor.mControlID || i);
        if (!groups[key]) {
            groups[key] = { anchor, parent, alias, isHub, items: [] };
            keys.push(key);
        }
        groups[key].items.push(p);
    }

    const mountedNow: Record<string, boolean> = Object.create(null);
    host.nativeLayoutControls = host.nativeLayoutControls || [];
    host.__simoderLiveAdjusted = host.__simoderLiveAdjusted || [];
    for (let k = 0; k < keys.length; k += 1) {
        const g = groups[keys[k]];
        const ordered = orderPatches(g.items, g.alias ? g.alias.defaultOp : "append");
        const visSiblings = (Array.isArray(g.parent.mChildren) ? g.parent.mChildren : []).filter((c: any) => c && isCtrlVisible(c) && !isSimoderCtrl(c));
        const visBoxes: Array<{ top: number; height: number }> = [];
        for (let i = 0; i < visSiblings.length; i += 1) {
            const c = visSiblings[i];
            const cTop = typeof c.__simoderOrigTop === "number" ? c.__simoderOrigTop : Number(c.mTop || 0);
            visBoxes.push({ top: cTop, height: Number(c.mHeight || 30) });
        }
        const gap = detectRowGap(visBoxes, g.alias ? g.alias.rowGap : 6);
        const anchorH = Number(g.anchor.mHeight || 30);
        const anchorW = Number(g.anchor.mWidth || 168);
        const anchorTop = readTrackedBaseTop(g.anchor, null);
        let cursor = anchorTop + anchorH + gap;
        let totalShift = 0;

        for (let i = 0; i < ordered.length; i += 1) {
            const p = ordered[i];
            const explicitSource = p.node && typeof p.node.source === "string" && p.node.source.length > 0 ? p.node.source : "";
            const raw = (explicitSource ? resolveTemplateDefinition(host, explicitSource) : null)
                || (g.alias ? resolveTemplateDefinition(host, g.alias.defaultLayoutRef) : null)
                || (p.node && p.node.value ? resolveTemplateDefinition(host, String(p.node.value)) : null);
            if (!raw) { continue; }
            sanitizeTemplateDefinition(raw);
            const w = typeof p.node.width === "number" && p.node.width > 0 ? p.node.width : Number(raw.width || anchorW);
            const h = typeof p.node.height === "number" && p.node.height > 0 ? p.node.height : Number(raw.height || anchorH);
            applyTemplateOverrides(raw, p, w, h, 9000 + i);
            raw.left = Number(g.anchor.mLeft || 0);
            raw.top = Math.round(cursor * 10) / 10;
            host.__simoderSuppressTreePatch = true;
            let ctrl: any = null;
            try {
                ctrl = origDeserialize.call(s.cControlBase, raw, g.parent);
            } finally {
                host.__simoderSuppressTreePatch = false;
            }
            if (ctrl) {
                if (typeof ctrl.SetPosition === "function") {
                    ctrl.SetPosition(raw.left, raw.top, w, h);
                }
                if (ctrl.mRootElement && ctrl.mRootElement.setAttribute) {
                    ctrl.mRootElement.setAttribute("data-simoder-patch", p.patchId);
                    ctrl.mRootElement.setAttribute("data-simoder-generation", String(p.ownerGeneration));
                }
                finalizeControl(host, doc, ctrl, p);
                host.nativeLayoutControls.push(ctrl);
                mountedNow[p.patchId] = true;
                if (g.isHub) {
                    host.__simoderHubControls = host.__simoderHubControls || [];
                    host.__simoderHubControls.push(ctrl);
                }
            }
            cursor += h + gap;
            totalShift += h + gap;
        }

        if (g.isHub) {
            alignHubControlsToVisibleSiblings(host);
        } else if (totalShift > 0) {
            const pKids = Array.isArray(g.parent.mChildren) ? g.parent.mChildren : [];
            for (let i = 0; i < pKids.length; i += 1) {
                const ch = pKids[i];
                if (ch && ch !== g.anchor && !isSimoderCtrl(ch) && readTrackedBaseTop(ch, null) > anchorTop + 1) {
                    const bt = readTrackedBaseTop(ch, null);
                    ch.__simoderLiveBaseTop = bt;
                    setCtrlTop(ch, Math.round((bt + totalShift) * 10) / 10);
                    ch.__simoderLiveLastTop = Number(ch.mTop);
                    host.__simoderLiveAdjusted.push(ch);
                }
            }
            const fill = g.parent.mParentControl;
            if (fill && Array.isArray(fill.mChildren)) {
                let maxMid = 0;
                const bottomCtrls: any[] = [];
                const pBaseTop = readTrackedBaseTop(g.parent, null);
                for (let i = 0; i < fill.mChildren.length; i += 1) {
                    const ch = fill.mChildren[i];
                    if (!ch || ch === g.parent || containsCtrl(g.parent, ch) || isSimoderCtrl(ch)) { continue; }
                    if (isHeaderCtrl(ch)) {
                        if (typeof ch.__simoderOrigTop === "number") {
                            setCtrlTop(ch, ch.__simoderOrigTop);
                            delete ch.__simoderOrigTop;
                        }
                        continue;
                    }
                    const id = Number(ch.mControlID !== undefined ? ch.mControlID : ch.mID);
                    if (id === BTN_RESUME || id === BTN_EXIT_TO_MAIN_MENU || id === BTN_QUIT_SIMCITY || findChildById(ch, BTN_RESUME)) {
                        bottomCtrls.push(ch);
                        continue;
                    }
                    const bt = readTrackedBaseTop(ch, null);
                    if (bt > pBaseTop + 1) {
                        ch.__simoderLiveBaseTop = bt;
                        setCtrlTop(ch, Math.round((bt + totalShift) * 10) / 10);
                        ch.__simoderLiveLastTop = Number(ch.mTop);
                        host.__simoderLiveAdjusted.push(ch);
                        if (isCtrlVisible(ch)) {
                            maxMid = Math.max(maxMid, bt + totalShift + Number(ch.mHeight || 0));
                        }
                    }
                }
                let bottomShift = totalShift;
                for (let i = 0; i < bottomCtrls.length; i += 1) {
                    const bc = bottomCtrls[i];
                    const bt = readTrackedBaseTop(bc, findAnimationRestProp(bc, fill, ["controlTop", "top"]));
                    if (maxMid > 0 && bt + bottomShift < maxMid + 6) {
                        bottomShift = maxMid + 43.5 - bt;
                    }
                    bc.__simoderLiveBaseTop = bt;
                    setCtrlTop(bc, Math.round((bt + bottomShift) * 10) / 10);
                    bc.__simoderLiveLastTop = Number(bc.mTop);
                    host.__simoderLiveAdjusted.push(bc);
                }
                if (typeof fill.SetHeight === "function" && typeof fill.mHeight === "number") {
                    const bh = readTrackedBaseHeight(fill, findAnimationRestProp(fill, fill, ["controlHeight", "height"]));
                    fill.__simoderLiveBaseH = bh;
                    setCtrlHeight(fill, Math.round(bh + bottomShift));
                    fill.__simoderLiveLastH = Number(fill.mHeight);
                    host.__simoderLiveAdjusted.push(fill);
                }
            }
        }
    }
    if (host && Array.isArray(host.__simoderPendingPatches)) {
        host.__simoderPendingPatches = host.__simoderPendingPatches.filter((p: ScruiPatchDescriptor) => !mountedNow[p.patchId]);
    }
}
