/**
 * Declarative widget DOM renderer for `Simoder-Base` (strict ES5 compatible, no raw HTML,
 * zero custom imitations — every control delegates to genuine SimCity `.layout` / `scrui`).
 */

import { createNativeCloseButton, createNativeIconButton } from "../scrui-adapter";
import { attachGameDrawable } from "./drawable";
import {
    renderNativeCheckboxNode,
    renderNativeDropdownNode,
    renderNativeProgressNode,
    renderNativeSliderNode,
} from "./scrui-forms";
import { renderGameLayoutNode } from "./scrui-layout";
import { renderTreeFolderNode, renderTreeItemNode } from "./scrui-tree";
import { renderPreviewStageNode, renderSplitViewNode } from "./split-stage";
import { renderNativeTabsNode } from "./tabs";
import {
    renderCustomKeybindNode,
    renderCustomNotificationIndicatorNode,
    renderCustomRoundButtonNode,
    renderCustomWidgetNode,
} from "../custom/index";
import type { PatchEventWriter } from "../patch-events";

const DEFAULT_STANDARD_BUTTON = "0x17A4BA99#241725112";
const DEFAULT_CONFIRM_BUTTON = "0x0BDF6A39#250014816";
const DEFAULT_DANGER_BUTTON = "0x0BDF6A39#250014817";
const DEFAULT_TEXT_INPUT = "0x3C432A3C#226152775";

function appendSafeClassName(el: HTMLElement, rawClassName?: string | null): void {
    if (!el || typeof rawClassName !== "string" || !rawClassName) {
        return;
    }
    const safe = rawClassName.replace(/[^A-Za-z0-9 _-]/g, "").slice(0, 256).replace(/^\s+|\s+$/g, "");
    if (safe) {
        el.className = (el.className ? el.className + " " : "") + safe;
    }
}

function toCssProperty(prop: string): string {
    return String(prop || "").replace(/([A-Z])/g, function (_m: string, ch: string) {
        return "-" + ch.toLowerCase();
    });
}

function applySafeStyle(el: HTMLElement, rawStyle: any): void {
    if (!el || !el.style || !rawStyle || typeof rawStyle !== "object") {
        return;
    }
    const keys = Object.keys(rawStyle);
    for (let i = 0; i < keys.length && i < 32; i += 1) {
        const key = keys[i];
        if (!/^[A-Za-z][A-Za-z0-9-]{0,63}$/.test(key)) {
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
        const cssProp = toCssProperty(key);
        if (typeof (el.style as any).setProperty === "function") {
            (el.style as any).setProperty(cssProp, str, "");
        } else {
            (el.style as any)[key] = str;
        }
    }
}

function isIconButtonNode(kind: string, node: any): boolean {
    if (kind === "icon_button") {
        return true;
    }
    if (kind !== "button" || !node) {
        return false;
    }
    if (node.tone === "icon" || node.tone === "icon-inline" || node.tone === "minimize" || node.tone === "minimize-inline") {
        return true;
    }
    if (node.icon && !node.label) {
        return true;
    }
    return false;
}

function resolveButtonSource(node: any): string {
    if (node && typeof node.source === "string" && node.source.length > 0) {
        return node.source;
    }
    if (node && typeof node.value === "string" && node.value.length > 0) {
        return node.value;
    }
    const tone = node && typeof node.tone === "string" ? node.tone : "";
    if (tone === "danger") {
        return DEFAULT_DANGER_BUTTON;
    }
    if (tone === "primary" || tone === "confirm") {
        return DEFAULT_CONFIRM_BUTTON;
    }
    return DEFAULT_STANDARD_BUTTON;
}

/** @summary Render a node with the event writer captured by its owning patch. */
export function renderDeclarativeNode(host: any, doc: Document, patchId: string, node: any, pushEvent: PatchEventWriter): HTMLElement {
    const kind = (node && node.kind) || "panel";
    let el: HTMLElement;
    let childHost: HTMLElement | null = null;
    let footerHost: HTMLElement | null = null;
    let skipDefaultChildren = false;

    const customMatch = renderCustomWidgetNode(host, doc, patchId, node, function (childNode: any) {
        return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
    }, pushEvent);

    if (customMatch) {
        el = customMatch.el;
        skipDefaultChildren = customMatch.skipDefaultChildren;
    } else if (kind === "panel" && node && node.tone === "tree_folder") {
        skipDefaultChildren = true;
        el = renderTreeFolderNode(
            host,
            doc,
            patchId,
            node,
            function (childNode: any) {
                return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
            },
            pushEvent
        );
    } else if (kind === "panel" && node && node.tone === "tree_item") {
        skipDefaultChildren = true;
        el = renderTreeItemNode(
            host,
            doc,
            patchId,
            node,
            function (childNode: any) {
                return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
            },
            pushEvent
        );
    } else if (isIconButtonNode(kind, node)) {
        const tone = String(node.tone || "");
        const inferredVariant =
            node.variant ||
            (tone.indexOf("minimize") === 0 || node.icon === "minimize"
                ? "minimize"
                : tone.indexOf("close") === 0 || node.icon === "close"
                  ? "close"
                  : "custom");
        const inferredPlacement =
            node.placement ||
            (tone === "icon" || tone === "minimize" || tone === "close" ? "top-right" : undefined);
        if (inferredVariant === "custom") {
            el = renderCustomRoundButtonNode(host, doc, patchId, node, function (childNode: any) {
                return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
            }, pushEvent);
        } else {
            el = createNativeIconButton(host, doc, {
                variant: inferredVariant,
                icon: node.icon || null,
                shape: node.shape,
                size: node.size,
                placement: inferredPlacement,
                disabled: node.disabled === true,
                tooltip: node.tooltip || null,
                className: node.className || null,
                onActivate: function () {
                    pushEvent(host, patchId, node.action || "click", node.id || "icon_btn", null);
                },
            });
        }
    } else if (kind === "button" && (node.tone === "close" || node.tone === "close-inline")) {
        el = createNativeCloseButton(host, doc, {
            inline: node.tone === "close-inline",
            disabled: node.disabled === true,
            tooltip: node.tooltip || null,
            className: node.className || null,
            onActivate: function () {
                pushEvent(host, patchId, node.action || "close", node.id || "close_btn", null);
            },
        });
    } else if (kind === "button" || kind === "toolbar_button") {
        skipDefaultChildren = true;
        el = renderGameLayoutNode(
            host,
            doc,
            patchId,
            {
                value: resolveButtonSource(node),
                tone: "native",
                id: node.id,
                label: node.label,
                badge: node.badge,
                action: node.action || "click",
                tooltip: node.tooltip,
                disabled: node.disabled === true,
                width: node.width,
                height: node.height,
                anchor: node.anchor,
                copyText: node.text,
                className: node.className,
                style: node.style,
                children: node.children,
                __nativeRenderChild: function (childNode: any) {
                    return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
                },
            },
            pushEvent
        );
    } else if (kind === "toggle" || kind === "checkbox") {
        el = renderNativeCheckboxNode(host, doc, patchId, node, pushEvent);
    } else if (kind === "select") {
        el = renderNativeDropdownNode(host, doc, patchId, node, pushEvent);
    } else if (kind === "slider") {
        el = renderNativeSliderNode(host, doc, patchId, node, pushEvent);
    } else if (kind === "progress") {
        el = renderNativeProgressNode(host, doc, node);
    } else if (kind === "input") {
        el = doc.createElement("div");
        el.className = "simoder-field";
        if (node.label) {
            const lbl = doc.createElement("div");
            lbl.className = "simoder-field-label achievementModuleTitle";
            lbl.textContent = node.label;
            el.appendChild(lbl);
        }
        const inputSource = node.source || DEFAULT_TEXT_INPUT;
        const nativeInput: any = renderGameLayoutNode(
            host,
            doc,
            patchId,
            {
                value: inputSource,
                tone: "native",
                nativeInput: true,
                disabled: node.disabled,
                id: node.id,
                width: node.width,
                height: node.height,
            },
            pushEvent
        );
        const nativeControl = nativeInput && nativeInput.__nativeControl;
        const inp: HTMLInputElement | null = (nativeControl && nativeControl.mTextElement) || null;
        if (inp) {
            if (typeof nativeControl.SetMaxLength === "function") {
                nativeControl.SetMaxLength(1024);
            }
            inp.disabled = node.disabled === true;
            inp.value = node.value || "";
            if (node.placeholder) {
                inp.placeholder = node.placeholder;
            }
            let inputTimer: any = null;
            inp.oninput = function () {
                if (typeof setTimeout !== "function") { return; }
                if (inputTimer && typeof clearTimeout === "function") { clearTimeout(inputTimer); }
                inputTimer = setTimeout(function () {
                    pushEvent(host, patchId, node.action || "change", node.id, inp.value);
                }, 120);
            };
            const nativeChange = inp.onchange;
            inp.onchange = function (event: any) {
                if (nativeChange) { nativeChange.call(inp, event); }
                if (inputTimer && typeof clearTimeout === "function") { clearTimeout(inputTimer); inputTimer = null; }
                pushEvent(host, patchId, node.action || "change", node.id, inp.value);
            };
        }
        el.appendChild(nativeInput);
    } else if (kind === "split_view") {
        skipDefaultChildren = true;
        el = renderSplitViewNode(doc, node, patchId, function (childNode: any) {
            return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
        });
    } else if (kind === "preview_stage") {
        skipDefaultChildren = true;
        el = renderPreviewStageNode(doc, node, function (childNode: any) {
            return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
        });
    } else if (kind === "game_layout") {
        skipDefaultChildren = true;
        el = renderGameLayoutNode(
            host,
            doc,
            patchId,
            {
                value: node.value,
                tone: node.tone,
                id: node.id,
                label: node.label,
                badge: node.badge,
                action: node.action,
                tooltip: node.tooltip,
                disabled: node.disabled === true,
                width: node.width,
                height: node.height,
                anchor: node.anchor,
                copyText: node.text,
                className: node.className,
                style: node.style,
                children: node.children,
                __nativeRenderChild: function (childNode: any) {
                    return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
                },
            },
            pushEvent
        );
    } else if (kind === "notification_indicator") {
        if (node.source) {
            el = renderGameLayoutNode(
                host,
                doc,
                patchId,
                {
                    value: node.source,
                    tone: "native",
                    nativeDecor: true,
                    id: node.id,
                    label: node.label || node.text || node.badge,
                    width: node.width,
                    height: node.height,
                },
                pushEvent
            );
        } else {
            el = renderCustomNotificationIndicatorNode(doc, node);
        }
    } else if (kind === "tabs") {
        skipDefaultChildren = true;
        el = renderNativeTabsNode(
            host,
            doc,
            patchId,
            node,
            function (childNode: any) {
                return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
            },
            pushEvent
        );
    } else if (kind === "keybind") {
        skipDefaultChildren = true;
        el = renderCustomKeybindNode(
            host,
            doc,
            patchId,
            node,
            function (childNode: any) {
                return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
            },
            pushEvent
        );
    } else if (kind === "divider") {
        el = doc.createElement("div");
        el.className = "simoder-divider HUD_Palette_Divider";
    } else if (kind === "badge") {
        el = doc.createElement("span");
        el.className = "simoder-badge" + (node.tone === "primary" ? " simoder-badge-ok" : (node.tone === "muted" ? " simoder-badge-muted" : ""));
        el.textContent = node.label || node.text || "";
    } else if (kind === "text") {
        const isSelectable = node.selectable === true || node.tone === "code";
        el = doc.createElement("div");
        el.className = (node.tone === "muted" ? "simoder-text-muted Body_10_LT_Vmid_Grey"
            : node.tone === "title" ? "simoder-text-title achievementModuleTitle"
            : node.tone === "danger" ? "simoder-text simoder-text-danger"
            : node.tone === "code" ? "simoder-text simoder-text-code Panel_Recessed_Background"
            : "simoder-text textPalettePanelinfoTextDark") + (isSelectable ? " simoder-text-selectable" : "");
        el.textContent = node.text || node.label || "";
    } else if (kind === "modal" || kind === "window") {
        el = doc.createElement("div");
        const isWindow = kind === "window";
        el.className = (isWindow ? "simoder-window" : "simoder-modal") + " Panel_Background_AllRounded";
        if (!isWindow && el.style) {
            const vw = window.innerWidth || (doc.documentElement && doc.documentElement.clientWidth) || 1280;
            const vh = window.innerHeight || (doc.documentElement && doc.documentElement.clientHeight) || 720;
            if (vw > 0) {
                const modalW = Math.min(620, Math.max(300, vw - 48));
                el.style.width = modalW + "px";
                el.style.left = Math.round((vw - modalW) / 2) + "px";
                el.style.marginLeft = "0";
            }
            if (vh > 0) {
                const modalH = Math.min(520, Math.max(320, vh - 52));
                el.style.height = modalH + "px";
                el.style.top = Math.round((vh - modalH) / 2) + "px";
                el.style.bottom = "auto";
            }
        }
        const hdrBar = doc.createElement("div");
        hdrBar.className = (isWindow ? "simoder-window-header" : "simoder-modal-header") + " Panel_Header";
        const showClose = isWindow ? (node.closable !== false && !!node.action) : !!node.action;
        if (showClose) {
            const closeEl = createNativeCloseButton(host, doc, {
                inline: false,
                disabled: false,
                tooltip: node.tooltip || null,
                onActivate: function () {
                    pushEvent(host, patchId, node.action, "modal_header_close", null);
                },
            });
            if (closeEl.setAttribute) {
                closeEl.setAttribute("data-simoder-target", "modal_header_close");
            }
            hdrBar.appendChild(closeEl);
        }
        const titleSpan = doc.createElement("span");
        const isTitleSelectable = node.selectable === true;
        titleSpan.className = "simoder-modal-title textRegionHeader" + (isTitleSelectable ? " simoder-modal-title-selectable" : "");
        titleSpan.textContent = node.label || "";
        hdrBar.appendChild(titleSpan);
        el.appendChild(hdrBar);
        childHost = doc.createElement("div");
        childHost.className = (isWindow ? "simoder-window-body" : "simoder-modal-body") + " Panel_Background";
        el.appendChild(childHost);
        if (node.minimizable === true) {
            const targetBody = childHost;
            const minEl = createNativeIconButton(host, doc, {
                variant: "minimize",
                placement: "top-right",
                className: "simoder-minimize-btn",
                tooltip: "Minimize",
                onActivate: function () {
                    if (targetBody && targetBody.style) {
                        const isHidden = targetBody.style.display === "none";
                        targetBody.style.display = isHidden ? "block" : "none";
                    }
                    pushEvent(host, patchId, "window_minimize", node.id || "window", null);
                },
            });
            hdrBar.appendChild(minEl);
        }
        if (isWindow && el.style) {
            let curX = typeof node.defaultX === "number" ? node.defaultX : 120;
            let curY = typeof node.defaultY === "number" ? node.defaultY : 90;
            el.style.left = curX + "px";
            el.style.top = curY + "px";
            if (typeof node.width === "number" && node.width > 120) {
                el.style.width = node.width + "px";
            }
            if (typeof node.height === "number" && node.height > 80 && childHost.style) {
                childHost.style.maxHeight = Math.max(60, node.height - 40) + "px";
            }
            hdrBar.onmousedown = function (e: any) {
                const tgt = e ? (e.target || e.srcElement) : null;
                if (tgt && tgt.className && String(tgt.className).indexOf("simoder-close-btn") !== -1) { return; }
                if (e && e.preventDefault) { e.preventDefault(); }
                const startX = e ? e.clientX : 0;
                const startY = e ? e.clientY : 0;
                const origX = curX;
                const origY = curY;
                const onMove = function (me: any) {
                    curX = Math.max(0, origX + ((me ? me.clientX : 0) - startX));
                    curY = Math.max(0, origY + ((me ? me.clientY : 0) - startY));
                    el.style.left = curX + "px";
                    el.style.top = curY + "px";
                };
                const onUp = function () {
                    doc.removeEventListener("mousemove", onMove, true);
                    doc.removeEventListener("mouseup", onUp, true);
                };
                doc.addEventListener("mousemove", onMove, true);
                doc.addEventListener("mouseup", onUp, true);
            };
        }
        const mKids = node.children || [];
        let hasFooter = false;
        for (let i = 0; i < mKids.length; i += 1) {
            if (mKids[i] && mKids[i].kind === "row" && mKids[i].tone === "footer") {
                hasFooter = true;
                break;
            }
        }
        if (hasFooter) {
            footerHost = doc.createElement("div");
            footerHost.className = "simoder-modal-footer Panel_Footer";
            el.appendChild(footerHost);
        } else if (!isWindow) {
            childHost.className += " simoder-modal-body-nofooter";
        }
    } else if (kind === "hud_dock") {
        el = doc.createElement("div");
        el.className = "simoder-hud-dock Palette_tab";
    } else if (kind === "icon") {
        const iconSpan = doc.createElement("span");
        iconSpan.className = "simoder-icon";
        if (node.icon && String(node.icon).indexOf("javascript:") === -1) {
            const icImg = doc.createElement("img") as HTMLImageElement;
            icImg.src = String(node.icon);
            const iw = typeof node.width === "number" && node.width > 0 ? node.width : 20;
            const ih = typeof node.height === "number" && node.height > 0 ? node.height : 20;
            icImg.style.width = iw + "px";
            icImg.style.height = ih + "px";
            icImg.style.verticalAlign = "middle";
            iconSpan.appendChild(icImg);
        }
        if (node.tooltip && iconSpan.setAttribute) {
            iconSpan.setAttribute("title", String(node.tooltip));
        }
        el = iconSpan;
    } else if (kind === "row") {
        el = doc.createElement("div");
        if (node.tone === "window-controls") {
            el.className = "simoder-window-controls";
        } else if (node.tone === "pagination-dots") {
            el.className = "simoder-pagination-dots";
            const dOpts = node.options || [];
            const activeDotVal = node.value !== undefined && node.value !== null ? String(node.value) : "0";
            for (let di = 0; di < dOpts.length; di += 1) {
                const dVal = String(dOpts[di].value !== undefined ? dOpts[di].value : di);
                const dLbl = String(dOpts[di].label || ("Slide " + (di + 1)));
                const dBtn = doc.createElement("button") as HTMLButtonElement;
                dBtn.type = "button";
                dBtn.className = "simoder-dot-btn" + (dVal === activeDotVal ? " simoder-dot-btn-active" : "");
                dBtn.setAttribute("aria-label", dLbl);
                dBtn.setAttribute("title", dLbl);
                (function (capturedVal: string) {
                    dBtn.onclick = function () {
                        pushEvent(host, patchId, node.action || "select_slide", node.id || "pagination", capturedVal);
                    };
                })(dVal);
                el.appendChild(dBtn);
            }
        } else {
            el.className = "simoder-row";
        }
    } else {
        el = doc.createElement("div");
        if (node.tone === "scroll") {
            el.className = "simoder-panel-scroll Panel_Recessed_Background";
        } else {
            el.className = "simoder-panel"
                + (node.tone === "danger" ? " simoder-panel-danger Rollover_Recessed" : " BuildingRollover_Background_White");
        }
        if (node.drawable && node.drawable.states && node.drawable.states.length > 0) {
            attachGameDrawable(doc, el, {
                kind: node.drawable.kind,
                states: node.drawable.states,
                borderWidth: node.drawable.borderWidth,
                host: host,
            });
        }
        if (node.action && (node.tone === "closable" || node.closable === true)) {
            el.className += " simoder-has-close-btn";
            const panelClose = createNativeCloseButton(host, doc, {
                inline: false,
                disabled: false,
                tooltip: node.tooltip || null,
                onActivate: function () {
                    pushEvent(host, patchId, node.action, node.id || "panel_close", null);
                },
            });
            el.appendChild(panelClose);
        }
        if (node.label) {
            const pTitle = doc.createElement("div");
            pTitle.className = "simoder-text-title achievementModuleTitle" + (node.selectable === true ? " simoder-text-selectable" : "");
            pTitle.textContent = node.label;
            el.appendChild(pTitle);
        }
        if (node.text) {
            const pBody = doc.createElement("div");
            pBody.className = "simoder-text textPalettePanelinfoTextDark" + (node.selectable === true ? " simoder-text-selectable" : "");
            pBody.textContent = node.text;
            el.appendChild(pBody);
        }
    }

    if (node && node.id && el.setAttribute) {
        el.setAttribute("data-simoder-target", String(node.id));
    }
    if (node && node.className) {
        appendSafeClassName(el, node.className);
    }
    if (node && node.visible === false && el.style) {
        el.style.display = "none";
    }
    if (node && node.style) {
        applySafeStyle(el, node.style);
    }
    (el as any).__simoderStyleOverrides = (node && node.style && typeof node.style === "object") ? node.style : null;
    (el as any).__simoderExplicitWidth = (node && typeof node.width === "number" && node.width > 0) ? node.width : null;
    (el as any).__simoderExplicitHeight = (node && typeof node.height === "number" && node.height > 0) ? node.height : null;

    const kids = (!skipDefaultChildren && node && node.children) || [];
    for (let i = 0; i < kids.length; i += 1) {
        const kNode = kids[i];
        if ((kind === "modal" || kind === "window") && kNode && kNode.kind === "row" && kNode.tone === "footer" && footerHost) {
            footerHost.appendChild(renderDeclarativeNode(host, doc, patchId, kNode, pushEvent));
        } else {
            (childHost || el).appendChild(renderDeclarativeNode(host, doc, patchId, kNode, pushEvent));
        }
    }
    return el;
}
