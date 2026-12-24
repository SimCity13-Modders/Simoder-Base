import { cloneMountLayout, deserializeGameControl, nativeControlUnavailable } from "./native-layout-registry";
import { playSoundById } from "../scrui-adapter";
/**
 * Native SimCity form controls (`SettingsDropdown.js` `cDropDown`, `SettingsSlider.js`,
 * `SettingsCheckbox.js`, `ProgressBar_horizontal.js`, and `cTextInput`) instantiated
 * directly via `window.scrui.cControlBase.Deserialize`.
 */

import { cx } from "../utils/cva";
import { attachLiveSliderBehavior } from "../utils/slider-drag";

function stripLocaleStringsDeep(node: any): void {
    if (!node || typeof node !== "object") {
        return;
    }
    delete node.localeString;
    delete node.tooltipLocaleString;
    delete node.placeholderLocaleString;
    const kids = node.children || [];
    for (let i = 0; i < kids.length; i += 1) {
        stripLocaleStringsDeep(kids[i]);
    }
}

function zeroControlIdsDeep(node: any, keepIds: { [id: number]: boolean }): void {
    if (!node || typeof node !== "object") {
        return;
    }
    if (typeof node.controlID === "number" && !keepIds[node.controlID]) {
        node.controlID = 0;
    }
    const kids = node.children || [];
    for (let i = 0; i < kids.length; i += 1) {
        zeroControlIdsDeep(kids[i], keepIds);
    }
}

function getScruiRoot(): { scrui: any; parent: any } | null {
    const scrui: any = typeof window !== "undefined" ? (window as any).scrui : null;
    const mgr = scrui && scrui.gUIManager;
    const parent = mgr && typeof mgr.GetRootWindow === "function" ? mgr.GetRootWindow() : null;
    if (!scrui || !parent || !scrui.cControlBase || typeof scrui.cControlBase.Deserialize !== "function") {
        return null;
    }
    return { scrui: scrui, parent: parent };
}

function registerTrackedControl(host: any, doc: Document, control: any, w: number, h: number, className?: string, sourceRef?: string): HTMLElement {
    host.nativeLayoutControls = host.nativeLayoutControls || [];
    host.nativeLayoutControls.push(control);
    const wrap = doc.createElement("div");
    wrap.className = cx("simoder-native-control", className);
    if (wrap.style) {
        wrap.style.position = "relative";
        wrap.style.display = "block";
        wrap.style.width = Math.round(w) + "px";
        wrap.style.height = Math.round(h) + "px";
        wrap.style.pointerEvents = "none";
    }
    if (control.mRootElement) {
        if (sourceRef && control.mRootElement.setAttribute) {
            control.mRootElement.setAttribute("data-simoder-source", sourceRef);
        }
        if (control.mRootElement.style) {
            control.mRootElement.style.pointerEvents = "auto";
            control.mRootElement.style.left = "0px";
            control.mRootElement.style.top = "0px";
        }
    }
    wrap.appendChild(control.mRootElement);
    (wrap as any).__nativeControl = control;
    control.__simoderModalWrapper = wrap;
    return wrap;
}

function renderUnavailable(doc: Document, label: string, ref: string): HTMLElement {
    const diag = doc.createElement("div");
    diag.className = "simoder-text-muted Body_10_LT_Vmid_Grey";
    diag.textContent = label + " unavailable (" + (ref || "missing source") + ")";
    return diag;
}

/** Render SimCity's `Layouts/GlobalUI/SettingsDropdown.js` (`scrui.cDropDown`, control `241695798`). */
export function renderNativeDropdownNode(
    host: any,
    doc: Document,
    patchId: string,
    node: any,
    pushEvent: (host: any, patchId: string, action: string, targetId?: string | null, value?: string | null) => void
): HTMLElement {
    const sourceRef = String(node.source || "Layouts/GlobalUI/SettingsDropdown.js");
    const rawTree = host && host.gameLayouts ? host.gameLayouts[sourceRef] : null;
    const rt = getScruiRoot();
    const opts: Array<{ value: string; label: string }> = Array.isArray(node.options) ? node.options : [];

    if (rt && rawTree) {
        const clone = cloneMountLayout(host, rt.scrui.gUIManager, rawTree);
        stripLocaleStringsDeep(clone);
        const hasLabel = typeof node.label === "string" && node.label.length > 0;
        const boxW = typeof node.width === "number" && node.width >= 100 ? Math.round(node.width) : 220;
        let ddSource: any = clone;
        if (clone.type !== "cDropDown") {
            const findHolder = function (n: any): any {
                if (!n || typeof n !== "object") { return null; }
                if (n.controlID === 241696283) { return n; }
                const ch = n.children || [];
                for (let i = 0; i < ch.length; i += 1) {
                    const f = findHolder(ch[i]);
                    if (f) { return f; }
                }
                return null;
            };
            const holder = findHolder(clone);
            if (holder && Array.isArray(holder.children)) {
                holder.left = 0;
                holder.top = 0;
                holder.horizontalPinType = 0;
                holder.width = boxW;
                holder.height = 28;
                const kept: any[] = [];
                for (let ci = 0; ci < holder.children.length; ci += 1) {
                    const ch = holder.children[ci];
                    if (!ch || ch.controlID === 241695679) { continue; }
                    if (ch.controlID === 241695798 || ch.type === "cDropDown") {
                        ch.left = 0;
                        ch.top = 1;
                        ch.width = boxW;
                        ch.horizontalPinType = 2;
                        if (Array.isArray(ch.children) && ch.children[0]) {
                            ch.children[0].width = Math.max(40, boxW - 28);
                            ch.children[0].horizontalPinType = 2;
                        }
                    } else if (ch.instanceID === 6) {
                        ch.left = Math.max(20, boxW - 26);
                        ch.top = 6;
                        ch.horizontalPinType = 1;
                    }
                    kept.push(ch);
                }
                holder.children = kept;
                ddSource = holder;
            }
        }
        zeroControlIdsDeep(ddSource, { 241695679: true, 241695798: true, 246636721: true });
        ddSource.left = 0;
        ddSource.top = 0;
        ddSource.width = boxW;

        const control = deserializeGameControl(rt.scrui, ddSource, rt.parent, sourceRef);
        if (control && control.mRootElement) {
            const ddCtrl = control.mType === "cDropDown" || typeof control.SetItemData === "function"
                ? control
                : (typeof control.FindControlByID === "function" ? control.FindControlByID(241695798) : null);
            const totalW = boxW;
            const totalH = ddSource.height || 28;
            control.SetPosition(0, 0, totalW, totalH);

            if (ddCtrl && typeof ddCtrl.SetItemData === "function") {
                const itemLabels: string[] = [];
                let selIdx = 0;
                const curVal = node.value !== undefined && node.value !== null ? String(node.value) : "";
                for (let i = 0; i < opts.length; i += 1) {
                    itemLabels.push(String(opts[i].label || opts[i].value || ""));
                    if (String(opts[i].value) === curVal) {
                        selIdx = i;
                    }
                }
                ddCtrl.SetItemData(itemLabels);
                if (typeof ddCtrl.SetEnabled === "function") {
                    ddCtrl.SetEnabled(node.disabled !== true);
                }
                if (itemLabels.length > 0 && typeof ddCtrl.SetSelectedIndex === "function") {
                    ddCtrl.SetSelectedIndex(selIdx);
                }
                const choiceText = typeof ddCtrl.FindControlByID === "function" ? ddCtrl.FindControlByID(246636721) : null;
                if (choiceText && typeof choiceText.SetText === "function" && itemLabels[selIdx] !== undefined) {
                    choiceText.SetText(itemLabels[selIdx]);
                }
                let suppressInit = false;
                const origSetSel = ddCtrl.SetSelectedIndex;
                ddCtrl.SetSelectedIndex = function (idx: number) {
                    origSetSel.call(ddCtrl, idx);
                    if (!suppressInit && opts[idx]) {
                        pushEvent(host, patchId, node.action || "change", node.id, String(opts[idx].value));
                    }
                };
                suppressInit = true;
                if (itemLabels.length > 0) {
                    ddCtrl.SetSelectedIndex(selIdx);
                }
                suppressInit = false;

                ddCtrl.mRootElement.style.pointerEvents = "auto";
                ddCtrl.mRootElement.style.cursor = "pointer";
                ddCtrl.mRootElement.onclick = function (ev: any) {
                    if (ev && ev.stopPropagation) { ev.stopPropagation(); }
                    if (node.disabled === true) { return; }
                    if (typeof ddCtrl.Private_OnClick === "function") {
                        ddCtrl.Private_OnClick();
                    }
                };
            }
            const wrap = registerTrackedControl(host, doc, control, totalW, totalH, node.className, sourceRef);
            if (wrap.style) {
                wrap.style.maxWidth = "100%";
                if (!hasLabel) {
                    wrap.style.display = "inline-block";
                    wrap.style.verticalAlign = "middle";
                }
            }
            if (hasLabel) {
                const outer = doc.createElement("div");
                outer.className = "simoder-field";
                if (outer.style) {
                    outer.style.maxWidth = "100%";
                }
                const lbl = doc.createElement("div");
                lbl.className = "simoder-field-label achievementModuleTitle";
                lbl.textContent = String(node.label);
                outer.appendChild(lbl);
                outer.appendChild(wrap);
                return outer;
            }
            return wrap;
        }
    }

    return renderUnavailable(doc, "Dropdown", sourceRef);
}

/** Render SimCity's `Layouts/GlobalUI/SettingsSlider.js` (`242839779` bar + `242839808` knob). */
function findParentWithControlId(node: any, targetId: number): any {
    if (!node || typeof node !== "object" || !Array.isArray(node.children)) { return null; }
    for (let i = 0; i < node.children.length; i += 1) {
        const ch = node.children[i];
        if (ch && Number(ch.controlID) === targetId) { return node; }
        const found = findParentWithControlId(ch, targetId);
        if (found) { return found; }
    }
    return null;
}

/** @summary Mount the original game slider (`Layouts/GlobalUI/SettingsSlider.js`) and connect drag + keyboard control. */
export function renderNativeSliderNode(
    host: any,
    doc: Document,
    patchId: string,
    node: any,
    pushEvent: (host: any, patchId: string, action: string, targetId?: string | null, value?: string | null) => void
): HTMLElement {
    const sourceRef = String(node.source || "Layouts/GlobalUI/SettingsSlider.js");
    const rawTree = host && host.gameLayouts ? host.gameLayouts[sourceRef] : null;
    const rt = getScruiRoot();
    const isDisabled = node.disabled === true;
    const min = typeof node.min === "number" ? node.min : 0;
    const max = typeof node.max === "number" && node.max > min ? node.max : min + 100;
    const step = typeof node.step === "number" && node.step > 0 ? node.step : 1;
    let currentVal = Number(node.value !== undefined && node.value !== null ? node.value : min);
    if (isNaN(currentVal)) { currentVal = min; }
    currentVal = Math.max(min, Math.min(max, currentVal));

    if (rt && rawTree) {
        const clone = cloneMountLayout(host, rt.scrui.gUIManager, rawTree);
        stripLocaleStringsDeep(clone);
        const sliderHolder = findParentWithControlId(clone, 242839779) || clone;
        const barNode = findLayoutNodeById(sliderHolder, 242839779);
        const knobNode = findLayoutNodeById(sliderHolder, 242839808);
        if (Array.isArray(sliderHolder.children) && barNode && knobNode) {
            sliderHolder.children = [barNode, knobNode];
        }
        zeroControlIdsDeep(sliderHolder, { 242839779: true, 242839808: true });

        const trackW = typeof node.width === "number" && node.width >= 60 ? Math.round(node.width) : 195;
        const origBarW = barNode && typeof barNode.width === "number" && barNode.width > 20 ? barNode.width : trackW;
        const origBarH = barNode && typeof barNode.height === "number" && barNode.height > 2 ? barNode.height : 11;
        const origKnobW = knobNode && typeof knobNode.width === "number" && knobNode.width > 4 ? knobNode.width : 27;
        const origKnobH = knobNode && typeof knobNode.height === "number" && knobNode.height > 4 ? knobNode.height : 27;
        const wrapH = Math.max(30, origKnobH + 2);
        const barTop = Math.round((wrapH - origBarH) / 2);
        const knobTop = Math.round((wrapH - origKnobH) / 2);

        sliderHolder.left = 0;
        sliderHolder.top = 0;
        sliderHolder.width = origBarW;
        sliderHolder.height = wrapH;
        sliderHolder.horizontalPinType = 0;
        sliderHolder.verticalPinType = 0;
        if (barNode) {
            barNode.left = 0;
            barNode.top = barTop;
            barNode.width = origBarW;
            barNode.height = origBarH;
            barNode.horizontalPinType = 2;
            barNode.verticalPinType = 0;
        }
        if (knobNode) {
            knobNode.left = 0;
            knobNode.top = knobTop;
            knobNode.width = origKnobW;
            knobNode.height = origKnobH;
            knobNode.horizontalPinType = 0;
            knobNode.verticalPinType = 0;
        }

        const control = deserializeGameControl(rt.scrui, sliderHolder, rt.parent, sourceRef);
        if (control && control.mRootElement) {
            control.SetPosition(0, 0, trackW, wrapH);
            const barCtrl = typeof control.FindControlByID === "function" ? control.FindControlByID(242839779) : null;
            const knobCtrl = typeof control.FindControlByID === "function" ? control.FindControlByID(242839808) : null;
            if (barCtrl && typeof barCtrl.SetPosition === "function") {
                barCtrl.SetPosition(0, barTop, trackW, origBarH);
            }
            if (control.mRootElement.style) {
                control.mRootElement.style.left = "0px";
                control.mRootElement.style.top = "0px";
                control.mRootElement.style.width = trackW + "px";
                control.mRootElement.style.height = wrapH + "px";
            }
            if (barCtrl && barCtrl.mRootElement && barCtrl.mRootElement.style) {
                barCtrl.mRootElement.style.left = "0px";
                barCtrl.mRootElement.style.top = barTop + "px";
                barCtrl.mRootElement.style.width = trackW + "px";
            }
            const knobW = knobCtrl && typeof knobCtrl.mWidth === "number" && knobCtrl.mWidth > 4 ? knobCtrl.mWidth : origKnobW;
            const knobH = knobCtrl && typeof knobCtrl.mHeight === "number" && knobCtrl.mHeight > 4 ? knobCtrl.mHeight : origKnobH;

            const outer = doc.createElement("div");
            outer.className = cx("simoder-field", node.className);
            if (outer.style) {
                outer.style.maxWidth = "100%";
                outer.style.textAlign = "left";
            }
            let labelEl: HTMLElement | null = null;
            if (node.label) {
                labelEl = doc.createElement("div");
                labelEl.className = "simoder-field-label achievementModuleTitle";
                labelEl.textContent = String(node.label) + ": " + String(currentVal);
                outer.appendChild(labelEl);
            }

            const wrap = registerTrackedControl(host, doc, control, trackW, wrapH, undefined, sourceRef);
            if (wrap.style) {
                wrap.style.pointerEvents = "auto";
                wrap.style.cursor = isDisabled ? "default" : "pointer";
            }
            control.mRootElement.style.pointerEvents = "auto";
            control.mRootElement.style.cursor = isDisabled ? "default" : "pointer";
            if (wrap.setAttribute) {
                wrap.setAttribute("role", "slider");
                wrap.setAttribute("aria-valuemin", String(min));
                wrap.setAttribute("aria-valuemax", String(max));
                wrap.setAttribute("aria-valuenow", String(currentVal));
                wrap.setAttribute("tabindex", isDisabled ? "-1" : "0");
            }
            if (typeof knobCtrl?.SetEnabled === "function") {
                knobCtrl.SetEnabled(!isDisabled);
            }
            attachLiveSliderBehavior({
                host,
                doc,
                patchId,
                sliderId: node.id || "slider",
                action: node.action || "change",
                min,
                max,
                step,
                initialValue: currentVal,
                disabled: isDisabled,
                fallbackTrackWidth: trackW,
                fallbackKnobWidth: knobW,
                interactiveEl: wrap,
                getTrackRect: function () {
                    const measureEl = (barCtrl && barCtrl.mRootElement) || control.mRootElement || wrap;
                    return typeof measureEl.getBoundingClientRect === "function"
                        ? measureEl.getBoundingClientRect()
                        : { left: 0, width: trackW };
                },
                getKnobWidth: function () {
                    const knobRect = knobCtrl && knobCtrl.mRootElement && typeof knobCtrl.mRootElement.getBoundingClientRect === "function"
                        ? knobCtrl.mRootElement.getBoundingClientRect()
                        : null;
                    return knobRect ? knobRect.width : knobW;
                },
                syncVisual: function (val: number) {
                    const ratio = max > min ? Math.max(0, Math.min(1, (val - min) / (max - min))) : 0;
                    const knobX = Math.round(ratio * Math.max(1, trackW - knobW));
                    if (knobCtrl && typeof knobCtrl.SetPosition === "function") {
                        knobCtrl.SetPosition(knobX, knobTop, knobW, knobH);
                    }
                    if (knobCtrl && knobCtrl.mRootElement && knobCtrl.mRootElement.style) {
                        knobCtrl.mRootElement.style.left = knobX + "px";
                        knobCtrl.mRootElement.style.top = knobTop + "px";
                    }
                    if (labelEl) {
                        labelEl.textContent = String(node.label) + ": " + String(val);
                    }
                    if (wrap.setAttribute) {
                        wrap.setAttribute("aria-valuenow", String(val));
                    }
                },
                pushEvent,
            });
            outer.appendChild(wrap);
            return outer;
        }
    }

    return nativeControlUnavailable(doc, node.id, sourceRef, !rawTree ? "resource missing" : (!rt ? "scrui runtime unavailable" : "scrui mount failed"));
}

function findLayoutNodeById(node: any, targetId: number): any {
    if (!node || typeof node !== "object") { return null; }
    if (Number(node.controlID) === targetId || Number(node.id) === targetId) { return node; }
    const kids = Array.isArray(node.children) ? node.children : [];
    for (let i = 0; i < kids.length; i += 1) {
        const found = findLayoutNodeById(kids[i], targetId);
        if (found) { return found; }
    }
    return null;
}

/** @summary Mount the original game checkbox and connect its activation. */
export function renderNativeCheckboxNode(
    host: any,
    doc: Document,
    patchId: string,
    node: any,
    pushEvent: (host: any, patchId: string, action: string, targetId?: string | null, value?: string | null) => void
): HTMLElement {
    const sourceRef = String(node.source || "Layouts/GlobalUI/SettingsCheckbox.js");
    const rawTree = host && host.gameLayouts ? host.gameLayouts[sourceRef] : null;
    const rt = getScruiRoot();
    let isChecked = node.checked === true;
    const isDisabled = node.disabled === true;

    if (rt && rawTree) {
        const clone = cloneMountLayout(host, rt.scrui.gUIManager, rawTree);
        stripLocaleStringsDeep(clone);
        const cbTree = findLayoutNodeById(clone, 242995460) || clone;
        zeroControlIdsDeep(cbTree, { 242995460: true });
        cbTree.left = 0;
        cbTree.top = 0;
        cbTree.width = 25;
        cbTree.height = 25;
        delete cbTree.horizontalPinType;
        delete cbTree.verticalPinType;

        const control = deserializeGameControl(rt.scrui, cbTree, rt.parent);
        if (control && control.mRootElement) {
            if (typeof control.SetPosition === "function") {
                control.SetPosition(0, 0, 25, 25);
            }
            const cbCtrl = typeof control.FindControlByID === "function"
                ? (control.FindControlByID(242995460) || control)
                : control;
            if (typeof cbCtrl.SetEnabled === "function") {
                cbCtrl.SetEnabled(!isDisabled);
            }
            if (typeof cbCtrl.SetSelected === "function") {
                cbCtrl.SetSelected(isChecked);
            }

            const outer = doc.createElement("div");
            outer.className = "simoder-field simoder-checkbox-row" + (node.className ? " " + String(node.className) : "");
            if (outer.style) {
                if (typeof node.width === "number" && node.width > 60) {
                    outer.style.width = node.width + "px";
                }
                outer.style.maxWidth = "100%";
                outer.style.cursor = isDisabled ? "default" : "pointer";
            }

            const labelText = String(node.label || "");
            const lblSpan = doc.createElement("span");
            lblSpan.className = "simoder-checkbox-label achievementModuleTitle";
            lblSpan.textContent = labelText;
            outer.appendChild(lblSpan);

            const cbWrap = registerTrackedControl(host, doc, control, 25, 25, undefined, sourceRef);
            if (cbWrap.style) {
                cbWrap.style.position = labelText ? "absolute" : "relative";
                if (labelText) {
                    cbWrap.style.right = "4px";
                    cbWrap.style.top = "50%";
                    cbWrap.style.marginTop = "-12px";
                }
                cbWrap.style.display = "inline-block";
                cbWrap.style.width = "25px";
                cbWrap.style.height = "25px";
            }

            const toggle = function (ev: any) {
                if (ev && ev.stopPropagation) { ev.stopPropagation(); }
                if (isDisabled) { return; }
                isChecked = !isChecked;
                playSoundById("play_clickd");
                if (typeof cbCtrl.SetSelected === "function") {
                    cbCtrl.SetSelected(isChecked);
                }
                pushEvent(host, patchId, node.action || "change", node.id, String(isChecked));
            };

            control.mRootElement.style.pointerEvents = "auto";
            control.mRootElement.style.cursor = isDisabled ? "default" : "pointer";
            control.mRootElement.onclick = toggle;
            outer.onclick = toggle;

            outer.appendChild(cbWrap);
            return outer;
        }
    }

    return renderUnavailable(doc, "Checkbox", sourceRef);
}

/** Render SimCity's `Layouts/Region/ProgressBar_horizontal.js` (`242323479` fill bar). */
export function renderNativeProgressNode(
    host: any,
    doc: Document,
    node: any
): HTMLElement {
    const sourceRef = String(node.source || "Layouts/Region/ProgressBar_horizontal.js");
    const rawTree = host && host.gameLayouts ? host.gameLayouts[sourceRef] : null;
    const rt = getScruiRoot();
    // @summary Indeterminate shows no percentage and keeps the fill empty (never fabricate accuracy).
    const indeterminate = node.indeterminate === true;
    const pMin = typeof node.min === "number" ? node.min : 0;
    const pMax = typeof node.max === "number" && node.max > pMin ? node.max : pMin + 100;
    let pCur = Number(node.value !== undefined && node.value !== null ? node.value : pMin);
    if (isNaN(pCur)) { pCur = pMin; }
    const ratio = indeterminate ? 0 : Math.max(0, Math.min(1, (pCur - pMin) / (pMax - pMin)));
    const pct = Math.round(ratio * 100);

    const outer = doc.createElement("div");
    outer.className = cx("simoder-field", node.className, indeterminate ? "simoder-progress-indeterminate" : undefined);
    if (node.label) {
        const lbl = doc.createElement("div");
        lbl.className = "simoder-field-label achievementModuleTitle";
        lbl.textContent = indeterminate ? String(node.label) : String(node.label) + " (" + pct + "%)";
        outer.appendChild(lbl);
    }

    if (rt && rawTree) {
        const clone = cloneMountLayout(host, rt.scrui.gUIManager, rawTree);
        stripLocaleStringsDeep(clone);
        zeroControlIdsDeep(clone, { 242323479: true });
        clone.left = 0;
        clone.top = 0;
        const barW = typeof node.width === "number" && node.width > 60 ? node.width : 260;
        const barH = typeof node.height === "number" && node.height >= 6 ? Math.round(node.height) : 20;
        const innerH = Math.max(6, Math.round(barH * 0.75));
        clone.width = barW;
        clone.height = barH;

        const control = deserializeGameControl(rt.scrui, clone, rt.parent);
        if (control && control.mRootElement) {
            control.SetPosition(0, 0, barW, barH);
            if (control.mChildren && control.mChildren[0] && typeof control.mChildren[0].SetPosition === "function") {
                control.mChildren[0].SetPosition(0, 0, barW, innerH);
            }
            const fillCtrl = typeof control.FindControlByID === "function" ? control.FindControlByID(242323479) : null;
            if (fillCtrl && typeof fillCtrl.SetPosition === "function") {
                fillCtrl.SetPosition(0, 0, Math.max(0, Math.round(barW * ratio)), innerH);
            }
            outer.appendChild(registerTrackedControl(host, doc, control, barW, barH, undefined, sourceRef));
            return outer;
        }
    }

    outer.appendChild(renderUnavailable(doc, "ProgressBar", sourceRef));
    return outer;
}
