/**
 * Shared `scrui` control-tree predicates and reversible geometry helpers used by the
 * universal patch framework and by phase/launcher anchors.
 *
 * All helpers tolerate partial game objects (missing methods/fields) because they are used
 * against both the live `scrui` runtime and node-based test doubles.
 */

/** @summary Return the live `window.scrui` runtime or `null` when unavailable. */
export function getScrui(): any {
    return typeof window !== "undefined" ? (window as any).scrui : null;
}

/** @summary Report whether a DOM node belongs to a Simoder-managed slot or patch. */
export function isSimoderNode(el: any): boolean {
    let cur = el;
    while (cur && cur.getAttribute) {
        if (
            cur.getAttribute("data-simoder-slot") ||
            cur.getAttribute("data-simoder-patch") ||
            (cur.id && cur.id.indexOf("simoder-") === 0)
        ) {
            return true;
        }
        cur = cur.parentNode;
    }
    return false;
}

/** @summary Report whether a control and all of its ancestors are visible. */
export function isCtrlVisible(ctrl: any): boolean {
    if (!ctrl) {
        return false;
    }
    if (typeof ctrl.GetAbsoluteVisibility === "function") {
        return !!ctrl.GetAbsoluteVisibility();
    }
    return ctrl.mIsVisible !== false;
}

/** @summary Report whether `root` is `target` or contains it in the control tree. */
export function containsCtrl(root: any, target: any): boolean {
    if (!root || !target) {
        return false;
    }
    if (typeof root.ContainsControl === "function") {
        return !!root.ContainsControl(target);
    }
    let cur = target;
    while (cur) {
        if (cur === root) {
            return true;
        }
        cur = cur.mParentControl;
    }
    return false;
}

/** @summary Report whether a control was created by the Simoder patch framework. */
export function isSimoderCtrl(ctrl: any): boolean {
    const el = ctrl && ctrl.mRootElement;
    return !!(el && typeof el.getAttribute === "function" && (el.getAttribute("data-simoder-patch") || (ctrl.mUserData && ctrl.mUserData.simoderPatchId)));
}

/** @summary Join the game style names of a control for class-style matching. */
export function getCtrlStyleNames(ctrl: any): string {
    if (!ctrl) {
        return "";
    }
    if (Array.isArray(ctrl.mStyleList)) {
        return ctrl.mStyleList.join(" ");
    }
    return String(ctrl.mStyleName || "");
}

/** @summary Report whether a control uses the native header background style. */
export function isHeaderCtrl(ctrl: any): boolean {
    return getCtrlStyleNames(ctrl).indexOf("FE_Header_BG") !== -1;
}

/** @summary Depth-first search for a control by its native control ID. */
export function findChildById(root: any, id: number): any {
    if (!root) {
        return null;
    }
    if (Number(root.mControlID) === id || Number(root.mID) === id) {
        return root;
    }
    const children = Array.isArray(root.mChildren) ? root.mChildren : [];
    for (let i = 0; i < children.length; i += 1) {
        const found = findChildById(children[i], id);
        if (found) {
            return found;
        }
    }
    return null;
}

function getAdjustedList(host: any): any[] {
    const target = host || (typeof window !== "undefined" ? (window as any).__simoderUiHost : null);
    if (target) {
        if (!Array.isArray(target.__simoderContainerAdjusted)) {
            target.__simoderContainerAdjusted = [];
        }
        return target.__simoderContainerAdjusted;
    }
    return [];
}

/** @summary Track a control whose geometry was shifted so it can be restored later. */
export function trackAdjusted(host: any, ctrl: any): void {
    if (!ctrl) {
        return;
    }
    const list = getAdjustedList(host);
    if (list.indexOf(ctrl) !== -1) {
        return;
    }
    list.push(ctrl);
}

/** @summary Move a control to a top offset while preserving its other geometry. */
export function setCtrlTop(ctrl: any, targetTop: number): void {
    if (!ctrl) {
        return;
    }
    const curTop = Number(ctrl.mTop || 0);
    if (Math.abs(curTop - targetTop) <= 0.5) {
        return;
    }
    if (typeof ctrl.SetPosition === "function") {
        ctrl.SetPosition(ctrl.mLeft, targetTop, ctrl.mWidth, ctrl.mHeight);
    } else if (typeof ctrl.SetTop === "function") {
        ctrl.SetTop(targetTop);
    }
}

/** @summary Resize a control height when the runtime supports it. */
export function setCtrlHeight(ctrl: any, targetHeight: number): void {
    if (!ctrl || typeof ctrl.SetHeight !== "function" || typeof ctrl.mHeight !== "number") {
        return;
    }
    if (Math.abs(ctrl.mHeight - targetHeight) <= 0.5) {
        return;
    }
    ctrl.SetHeight(targetHeight);
}

/** @summary Read the un-shifted top of a control, honouring a rest value from animations. */
export function readTrackedBaseTop(ctrl: any, authoritativeTop: number | null): number {
    if (authoritativeTop !== null && authoritativeTop !== undefined && isFinite(authoritativeTop)) {
        if (ctrl) {
            delete ctrl.__simoderOrigTop;
        }
        return authoritativeTop;
    }
    const cur = Number(ctrl.mTop || 0);
    if (typeof ctrl.__simoderAppliedTopShift === "number" && typeof ctrl.__simoderLastSetTop === "number") {
        if (Math.abs(cur - ctrl.__simoderLastSetTop) <= 1) {
            return cur - ctrl.__simoderAppliedTopShift;
        }
        return cur;
    }
    if (typeof ctrl.__simoderOrigTop === "number") {
        const legacyBase = ctrl.__simoderOrigTop;
        delete ctrl.__simoderOrigTop;
        return legacyBase;
    }
    return cur;
}

/** @summary Read the un-shifted height of a control, honouring a rest value from animations. */
export function readTrackedBaseHeight(ctrl: any, authoritativeHeight: number | null): number {
    if (authoritativeHeight !== null && authoritativeHeight !== undefined && isFinite(authoritativeHeight)) {
        if (ctrl) {
            delete ctrl.__simoderOrigHeight;
        }
        return authoritativeHeight;
    }
    const cur = Number(ctrl.mHeight || 0);
    if (typeof ctrl.__simoderAppliedHeightShift === "number" && typeof ctrl.__simoderLastSetHeight === "number") {
        if (Math.abs(cur - ctrl.__simoderLastSetHeight) <= 1) {
            return cur - ctrl.__simoderAppliedHeightShift;
        }
        return cur;
    }
    if (typeof ctrl.__simoderOrigHeight === "number") {
        const legacyBase = ctrl.__simoderOrigHeight;
        delete ctrl.__simoderOrigHeight;
        return legacyBase;
    }
    return cur;
}

/** @summary Apply and remember a reversible top shift to one control. */
export function applyShiftedTop(host: any, ctrl: any, baseTop: number, shiftDelta: number): void {
    const targetTop = Math.round((baseTop + shiftDelta) * 10) / 10;
    setCtrlTop(ctrl, targetTop);
    ctrl.__simoderBaseTop = baseTop;
    ctrl.__simoderAppliedTopShift = shiftDelta;
    ctrl.__simoderLastSetTop = Number(ctrl.mTop !== undefined ? ctrl.mTop : targetTop);
    trackAdjusted(host, ctrl);
}

/** @summary Apply and remember a reversible height change to one control. */
export function applyShiftedHeight(host: any, ctrl: any, baseHeight: number, heightDelta: number): void {
    const targetHeight = Math.round(baseHeight + heightDelta);
    setCtrlHeight(ctrl, targetHeight);
    ctrl.__simoderBaseHeight = baseHeight;
    ctrl.__simoderAppliedHeightShift = heightDelta;
    ctrl.__simoderLastSetHeight = Number(ctrl.mHeight !== undefined ? ctrl.mHeight : targetHeight);
    trackAdjusted(host, ctrl);
}

