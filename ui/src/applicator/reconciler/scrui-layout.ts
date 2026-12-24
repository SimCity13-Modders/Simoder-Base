/**
 * SimCity `.layout` (`UiNodeKind::GameLayout`) & native `window.scrui.cControlBase.Deserialize`
 * renderer.
 * Strict ES5 compatible.
 */

import { cloneMountLayout, deserializeGameControl, nativeControlUnavailable } from "./native-layout-registry";
import { cx } from "../utils/cva";

function stripLocaleRefsDeep(node: any): void {
    if (!node || typeof node !== "object") { return; }
    delete node.localeString;
    delete node.tooltipLocaleString;
    delete node.placeholderLocaleString;
    const kids = node.children || [];
    for (let i = 0; i < kids.length; i += 1) {
        stripLocaleRefsDeep(kids[i]);
    }
}

function measureTextWidthPx(doc: Document, text: string): number {
    if (!text) { return 0; }
    try {
        const canvas = doc.createElement("canvas");
        const ctx2d = canvas && canvas.getContext && canvas.getContext("2d");
        if (ctx2d) {
            ctx2d.font = "bold 12px EAAGSimCityStdBk, Arial, Helvetica, sans-serif";
            return Math.ceil(ctx2d.measureText(text).width);
        }
    } catch (_e) {}
    return Math.ceil(text.length * 7.5);
}

export function applySafeNodeStyle(el: any, rawStyle: any, textControls: any[]): void {
    if (!el || !el.style || !rawStyle || typeof rawStyle !== "object") {
        return;
    }
    const textProps: { [k: string]: boolean } = {
        color: true,
        fontSize: true,
        fontWeight: true,
        fontFamily: true,
        fontStyle: true,
        letterSpacing: true,
        textTransform: true,
        textAlign: true,
    };
    const keys = Object.keys(rawStyle);
    for (let i = 0; i < keys.length && i < 32; i += 1) {
        const key = keys[i];
        if (!/^[A-Za-z][A-Za-z0-9-]{0,63}$/.test(key)) {
            continue;
        }
        if (key === "position" || key === "left" || key === "top" || key === "right" || key === "bottom") {
            continue;
        }
        const val = rawStyle[key];
        if (val === undefined || val === null) {
            continue;
        }
        const str = typeof val === "number" ? String(val) + "px" : String(val);
        if (!str || str.length > 128 || /[;{}<>]/.test(str) || /url\(|expression\(|javascript:|@import/i.test(str)) {
            continue;
        }
        const cssProp = String(key).replace(/([A-Z])/g, function (_m: string, ch: string) {
            return "-" + ch.toLowerCase();
        });
        if (typeof el.style.setProperty === "function") {
            el.style.setProperty(cssProp, str, "");
        } else {
            el.style[key] = str;
        }
        if (textProps[key]) {
            for (let ti = 0; ti < textControls.length; ti += 1) {
                const txtEl = textControls[ti] && textControls[ti].mTextElement;
                if (!txtEl || !txtEl.style) { continue; }
                if (typeof txtEl.style.setProperty === "function") {
                    txtEl.style.setProperty(cssProp, str, "");
                } else {
                    txtEl.style[key] = str;
                }
            }
        }
    }
}

export function attachButtonOverlays(doc: Document, rootEl: any, outerNode: any): void {
    if (!rootEl || typeof rootEl.appendChild !== "function") {
        return;
    }
    if (outerNode.badge) {
        const badgeEl = doc.createElement("span");
        badgeEl.className = "simoder-badge";
        badgeEl.textContent = String(outerNode.badge);
        if (badgeEl.style) {
            badgeEl.style.position = "absolute";
            badgeEl.style.top = "2px";
            badgeEl.style.right = "12px";
            badgeEl.style.zIndex = "5";
            badgeEl.style.pointerEvents = "none";
        }
        rootEl.appendChild(badgeEl);
    }
    if (Array.isArray(outerNode.children) && typeof outerNode.__nativeRenderChild === "function") {
        for (let i = 0; i < outerNode.children.length; i += 1) {
            const childEl = outerNode.__nativeRenderChild(outerNode.children[i]);
            if (!childEl) { continue; }
            if (childEl.style) {
                childEl.style.pointerEvents = "none";
                if (!childEl.style.position) { childEl.style.position = "absolute"; }
                if (!childEl.style.top && !childEl.style.bottom) { childEl.style.top = "3px"; }
                if (!childEl.style.right && !childEl.style.left) { childEl.style.right = "8px"; }
                if (!childEl.style.zIndex) { childEl.style.zIndex = "6"; }
            }
            rootEl.appendChild(childEl);
        }
    }
}

/**
 * Render a declarative SimCity `.layout` (`UiNodeKind::GameLayout`) inside `outerNode`
 * using `window.scrui.cControlBase.Deserialize`.
 */
export function renderGameLayoutNode(
    host: any,
    doc: Document,
    patchId: string,
    outerNode: any,
    pushEvent: (host: any, patchId: string, action: string, targetId?: string | null, value?: string | null) => void
): HTMLElement {
    const layoutRef = String((outerNode && outerNode.value) || "");
    const rawTree = outerNode.__nativeRawTree || (host && host.gameLayouts ? host.gameLayouts[layoutRef] : null);

    if (rawTree) {
        const scrui: any = typeof window !== "undefined" ? (window as any).scrui : null;
        const mgr = scrui && scrui.gUIManager;
        const anchorTarget = outerNode.anchor && mgr && mgr.FindControlByID && mgr.FindControlByID(outerNode.anchor.target);
        const anchor = anchorTarget ? outerNode.anchor : null;
        const parent = outerNode.__nativeParentCtrl || (anchorTarget && anchorTarget.mParentControl) || (mgr && mgr.GetRootWindow && mgr.GetRootWindow());
        if (parent && scrui.cControlBase && typeof scrui.cControlBase.Deserialize === "function") {
            const source = cloneMountLayout(host, mgr, rawTree);
            if ((outerNode.label !== undefined && outerNode.label !== null)
                || (outerNode.tooltip !== undefined && outerNode.tooltip !== null)
                || (typeof window !== "undefined" && !("Client" in window))) {
                stripLocaleRefsDeep(source);
            }
            source.controlID = 0;
            const isTreeRow = outerNode.nativeTreeFolder === true || outerNode.nativeTreeItem === true;
            if (isTreeRow && Array.isArray(source.children)) {
                const keptKids: any[] = [];
                for (let ci = 0; ci < source.children.length; ci += 1) {
                    const ch = source.children[ci];
                    if (!ch) { continue; }
                    if (ch.type === "cButton" || ch.desiredOpacity === 0) { continue; }
                    keptKids.push(ch);
                }
                source.children = keptKids;
            }
            if (outerNode.nativeTab || isTreeRow) {
                source.buttonType = 1;
            }
            const fullLabel = String(outerNode.label || "") + (outerNode.badge ? " (" + outerNode.badge + ")" : "");
            const srcW = source.width || 120;
            const srcH = source.height || 28;
            const rowH = isTreeRow && outerNode.height > 0 ? outerNode.height : srcH;
            let targetWidth = outerNode.width > 0 ? outerNode.width : srcW;
            if (!outerNode.nativeTab && !isTreeRow && !outerNode.nativeDecor && !outerNode.nativeInput && outerNode.width === undefined && fullLabel) {
                const estW = measureTextWidthPx(doc, fullLabel.toUpperCase()) + 32;
                if (estW > targetWidth) { targetWidth = estW; }
            }
            const scale = !isTreeRow && outerNode.height > 0 && srcH > 0 ? outerNode.height / srcH : 1;
            const renderWidth = outerNode.width > 0 ? targetWidth : targetWidth * scale;
            targetWidth = renderWidth / scale;
            const control = deserializeGameControl(scrui, source, parent, layoutRef);
            if (control && control.mRootElement) {
                if (control.mRootElement.setAttribute && layoutRef) {
                    control.mRootElement.setAttribute("data-simoder-source", layoutRef);
                }
                if (outerNode.className && typeof control.GetClassName === "function") {
                    const instanceClasses = String(outerNode.className).replace(/[^A-Za-z0-9 _-]/g, "").slice(0, 256);
                    const nativeClassName = control.GetClassName;
                    control.GetClassName = function () { return cx(nativeClassName.apply(this, arguments), instanceClasses); };
                    control.mRootElement.className = control.GetClassName();
                }
                control.SetPosition(0, 0, targetWidth, rowH);
                if (scale !== 1 && typeof control.SetScale === "function") {
                    control.mRootElement.style.webkitTransformOrigin = "0 0";
                    control.SetScale(scale);
                }
                const textControls: any[] = [];
                const kids = control.mChildren || [];
                for (let i = 0; i < kids.length; i += 1) {
                    if (kids[i] && typeof kids[i].SetText === "function") { textControls.push(kids[i]); }
                }
                const treeLeftPad = (outerNode.nativeTreeFolder || outerNode.hasExpander) ? 24 : 11;
                if (textControls.length === 0 && fullLabel.length > 0 && typeof scrui.cText === "function" && !outerNode.nativeDecor && !outerNode.nativeInput) {
                    const leftPad = isTreeRow ? treeLeftPad : 8;
                    const createdTxt = new scrui.cText(0, leftPad, Math.max(0, Math.round((rowH - 16) / 2)), Math.max(40, srcW - leftPad - 8), 16, control);
                    if (typeof createdTxt.SetIgnoreMouse === "function") { createdTxt.SetIgnoreMouse(true); }
                    if (typeof createdTxt.SetTextWrap === "function") { createdTxt.SetTextWrap(false); }
                    if (typeof createdTxt.SetTextOverflowEllipsis === "function") { createdTxt.SetTextOverflowEllipsis(true); }
                    if (typeof createdTxt.SetTextStyle === "function") {
                        createdTxt.SetTextStyle(outerNode.nativeTreeFolder ? "Header_12_Left_Upper" : (isTreeRow ? "Body_Bold_14_Left" : "Head_12_Cr_Vmid_UC"));
                    }
                    textControls.push(createdTxt);
                }
                const text = textControls[0];
                if (text && (outerNode.label !== undefined && outerNode.label !== null || outerNode.badge || outerNode.nativeTab || isTreeRow)) {
                    for (let i = 0; i < textControls.length; i += 1) {
                        textControls[i].SetText(fullLabel);
                        if (outerNode.nativeTab && textControls.length === 2 && typeof textControls[i].SetVisibility === "function") {
                            textControls[i].SetVisibility(outerNode.selected ? i === 0 : i === 1);
                        }
                    }
                    if (isTreeRow) {
                        for (let i = 0; i < textControls.length; i += 1) {
                            const tc = textControls[i];
                            if (typeof tc.SetIgnoreMouse === "function") { tc.SetIgnoreMouse(true); }
                            if (typeof tc.SetTextWrap === "function") { tc.SetTextWrap(false); }
                            if (typeof tc.SetTextOverflowEllipsis === "function") { tc.SetTextOverflowEllipsis(true); }
                            if (typeof tc.SetTextStyle === "function") {
                                tc.SetTextStyle(outerNode.nativeTreeFolder ? "Header_12_Left_Upper" : "Body_Bold_14_Left");
                            }
                            if (typeof tc.SetTextColor === "function") {
                                tc.SetTextColor(outerNode.selected ? "rgb(255, 255, 255)" : (outerNode.nativeTreeFolder ? "rgb(38, 94, 148)" : "rgb(45, 72, 98)"));
                            }
                            if (typeof tc.SetPosition === "function") {
                                tc.SetPosition(treeLeftPad, Math.max(0, Math.round((rowH - 16) / 2)), Math.max(40, srcW - treeLeftPad - 8), 16);
                            }
                            if (typeof tc.SetPinning === "function" && scrui.cControlBase) {
                                tc.SetPinning(scrui.cControlBase.kPinStretch || 2, scrui.cControlBase.kPinLeft || 0);
                            }
                            if (tc.mTextElement && tc.mTextElement.style) {
                                tc.mTextElement.style.textAlign = "left";
                                tc.mTextElement.style.lineHeight = "16px";
                                tc.mTextElement.style.whiteSpace = "nowrap";
                                tc.mTextElement.style.overflow = "hidden";
                                tc.mTextElement.style.textOverflow = "ellipsis";
                            }
                        }
                    }
                    if (!outerNode.nativeTab && !isTreeRow && !outerNode.nativeDecor && !outerNode.nativeInput && outerNode.width === undefined && fullLabel && text.mTextElement && window.getComputedStyle) {
                        const canvas = doc.createElement("canvas");
                        const ctx2d = canvas.getContext && canvas.getContext("2d");
                        if (ctx2d) {
                            const cs = window.getComputedStyle(text.mTextElement, null);
                            ctx2d.font = [cs.fontStyle || "normal", cs.fontWeight || "normal", cs.fontSize || "12px", cs.fontFamily || "EAAGSimCityStdBk, sans-serif"].join(" ");
                            const measuredText = cs.textTransform === "uppercase" ? fullLabel.toUpperCase()
                                : cs.textTransform === "lowercase" ? fullLabel.toLowerCase() : fullLabel;
                            const measuredW = Math.ceil(ctx2d.measureText(measuredText).width);
                            if (measuredW + 28 > targetWidth) { targetWidth = measuredW + 28; }
                        }
                    }
                    if (!outerNode.nativeTab && !isTreeRow && !outerNode.nativeDecor && !outerNode.nativeInput) {
                        control.SetPosition(0, 0, targetWidth, srcH);
                        for (let i = 0; i < textControls.length; i += 1) {
                            const tc = textControls[i];
                            if (typeof tc.SetPinning === "function" && scrui.cControlBase) {
                                tc.SetPinning(scrui.cControlBase.kPinLeft || 0, tc.mVerticalPinType || 0);
                            }
                            if (typeof tc.SetPosition === "function") {
                                tc.SetPosition(6, typeof tc.mTop === "number" ? tc.mTop : Math.max(2, Math.round((srcH - 18) / 2)), Math.max(20, targetWidth - 12), tc.mHeight || 18);
                            }
                            if (tc.mTextElement && tc.mTextElement.style) {
                                tc.mTextElement.style.textAlign = "center";
                                tc.mTextElement.style.width = "100%";
                            }
                        }
                    }
                    if (scale < 1 && text.mTextElement && typeof text.SetScale === "function" && window.getComputedStyle) {
                        const fontSize = parseFloat(window.getComputedStyle(text.mTextElement, null).fontSize || "0");
                        if (fontSize > 0 && fontSize * scale < 10) {
                            text.SetScale(10 / (fontSize * scale));
                        }
                    }
                }
                if (typeof control.SetEnabled === "function") { control.SetEnabled(!outerNode.disabled); }
                if ((outerNode.nativeTab || isTreeRow) && typeof control.SetSelected === "function") {
                    control.SetSelected(outerNode.selected === true);
                }
                if (outerNode.tooltip && typeof control.SetTooltipText === "function") { control.SetTooltipText(String(outerNode.tooltip)); }
                const activate = function () {
                    if (outerNode.disabled) { return; }
                    if (outerNode.copyText && typeof (window as any).__simoderCopyText === "function") {
                        (window as any).__simoderCopyText(String(outerNode.copyText));
                    }
                    pushEvent(host, patchId, outerNode.action || "layout_click", outerNode.id, null);
                };
                if ((anchor || outerNode.nativeTab || outerNode.__nativeParentCtrl) && typeof control.RegisterEventCallback === "function") {
                    control.RegisterEventCallback(scrui.kMsgTypeButtonClicked, activate);
                }
                if (outerNode.style) {
                    applySafeNodeStyle(control.mRootElement, outerNode.style, textControls);
                }
                if (!outerNode.nativeTab && !isTreeRow && !outerNode.nativeDecor && !outerNode.nativeInput) {
                    attachButtonOverlays(doc, control.mRootElement, outerNode);
                }
                host.nativeLayoutControls = host.nativeLayoutControls || [];
                host.nativeLayoutControls.push(control);
                control.__simoderScale = scale;
                const isActionButton = !outerNode.nativeTab && !isTreeRow && !outerNode.nativeDecor && !outerNode.nativeInput;
                const nativeWrap = doc.createElement("div");
                if (isActionButton) {
                    nativeWrap.className = "simoder-btn";
                    (nativeWrap as any).__simoderTriggerLabel = String(outerNode.label || "");
                    (nativeWrap as any).__simoderTriggerBadge = String(outerNode.badge || "");
                    (nativeWrap as any).__simoderActivate = activate;
                }
                nativeWrap.style.position = "relative";
                nativeWrap.style.width = isTreeRow ? "100%" : (targetWidth * scale) + "px";
                nativeWrap.style.height = (isTreeRow && outerNode.height > 0 ? outerNode.height : (srcH * scale)) + "px";
                nativeWrap.style.pointerEvents = "none";
                if (anchor) { nativeWrap.style.margin = "0"; }
                (nativeWrap as any).__nativeControl = control;
                (nativeWrap as any).__nativeSetText = function (value: string): void {
                    if (text && typeof text.SetText === "function") { text.SetText(value); }
                };
                (nativeWrap as any).__nativeAnchor = anchor;
                if (outerNode.__nativeParentCtrl) {
                    if (control.mRootElement.style) {
                        control.mRootElement.style.pointerEvents = "auto";
                    }
                    if (!control.mRootElement.onclick && !outerNode.disabled) {
                        control.mRootElement.onclick = activate;
                    }
                    if (outerNode.action && !outerNode.disabled && control.mRootElement.setAttribute) {
                        control.mRootElement.setAttribute("data-simoder-native-action", outerNode.action);
                    }
                } else if (!anchor) {
                    nativeWrap.style.display = isTreeRow ? "block" : "inline-block";
                    if (isTreeRow) {
                        control.__simoderFillWidth = true;
                        control.__simoderFillHeight = true;
                    }
                    control.mRootElement.style.pointerEvents = "auto";
                    if (outerNode.nativeDecor) {
                        nativeWrap.style.display = "block";
                        nativeWrap.style.width = "100%";
                        control.mRootElement.style.pointerEvents = "none";
                        control.__simoderFillWidth = true;
                    } else if (!outerNode.nativeInput && (outerNode.action || outerNode.nativeTab || isTreeRow)) {
                        const trigger = outerNode.nativeTab && typeof control.Private_OnClick === "function"
                            ? function () { if (!outerNode.disabled) { control.Private_OnClick(); } }
                            : activate;
                        control.mRootElement.onclick = trigger;
                        if (outerNode.action && !outerNode.disabled) {
                            control.mRootElement.setAttribute("data-simoder-native-action", outerNode.action);
                        }
                        control.mRootElement.setAttribute("role", outerNode.nativeTab ? "tab" : "button");
                        control.mRootElement.setAttribute("tabindex", outerNode.disabled ? "-1" : "0");
                        control.mRootElement.setAttribute("aria-disabled", outerNode.disabled ? "true" : "false");
                        control.mRootElement.onkeydown = function (event: any) {
                            if (event && (event.keyCode === 13 || event.keyCode === 32)) {
                                if (event.preventDefault) { event.preventDefault(); }
                                trigger();
                            }
                        };
                        if (outerNode.nativeTab || isTreeRow) {
                            control.mRootElement.onmouseover = function (event: any) {
                                const from = event && event.relatedTarget;
                                if ((!from || !control.mRootElement.contains(from)) && typeof control.Private_OnGainFocus === "function") { control.Private_OnGainFocus(null); }
                            };
                            control.mRootElement.onmouseout = function (event: any) {
                                const to = event && event.relatedTarget;
                                if ((!to || !control.mRootElement.contains(to)) && typeof control.Private_OnLoseFocus === "function") { control.Private_OnLoseFocus(null); }
                            };
                        }
                        if (outerNode.nativeTab) {
                            control.mRootElement.setAttribute("aria-selected", outerNode.selected ? "true" : "false");
                            nativeWrap.style.width = (100 / outerNode.tabCount) + "%";
                            control.__simoderTabCount = outerNode.tabCount;
                            control.__simoderFillWidth = true;
                            control.__simoderTabText = outerNode.selected && textControls.length === 2 ? textControls[0] : (textControls[1] || textControls[0]);
                            control.__simoderTabLabel = fullLabel;
                        }
                    } else if (outerNode.nativeInput) {
                        nativeWrap.style.display = "block";
                        nativeWrap.style.width = "100%";
                        control.__simoderFillWidth = true;
                    }
                    if (control.mImageElement && control.mImageElement.style) {
                        control.mImageElement.style.left = "0px";
                        control.mImageElement.style.top = "0px";
                    }
                    nativeWrap.appendChild(control.mRootElement);
                    control.__simoderModalWrapper = nativeWrap;
                }
                return nativeWrap;
            }
        }
    }


    const manager = typeof window !== "undefined" && (window as any).scrui && (window as any).scrui.gUIManager;
    const runtime = typeof window !== "undefined" && (window as any).scrui;
    const reason = !rawTree ? "resource missing" :
        !manager || !runtime.cControlBase || typeof runtime.cControlBase.Deserialize !== "function" ?
            "scrui runtime unavailable" : "scrui mount failed";
    return nativeControlUnavailable(doc, outerNode.id, layoutRef, reason);
}
