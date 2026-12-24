/**
 * Anchors the `launcher.menu` slot beside the native "View Updates" footer link
 * without overlapping the green progress bar.
 */

import { isSimoderNode } from "../scrui-utils";

export function positionLauncherSlot(doc: Document, container: HTMLElement): void {
    if (!doc.getElementsByTagName || !container.style) {
        return;
    }
    container.style.display = "block";
    const viewH = window.innerHeight || (doc.documentElement && doc.documentElement.clientHeight) || 720;
    const viewW = window.innerWidth || (doc.documentElement && doc.documentElement.clientWidth) || 1280;
    const tags = ["a", "button", "div", "span"];
    let bestRect: ClientRect | null = null;
    let bestEl: HTMLElement | null = null;

    for (let t = 0; t < tags.length; t += 1) {
        const els = doc.getElementsByTagName(tags[t]);
        for (let i = 0; i < els.length; i += 1) {
            const el = els[i] as HTMLElement;
            if (isSimoderNode(el) || typeof el.getBoundingClientRect !== "function") {
                continue;
            }
            const rect = el.getBoundingClientRect();
            if (!rect || rect.width < 40 || rect.width > 260 || rect.height < 10 || rect.height > 44) {
                continue;
            }
            if (rect.top < viewH * 0.84 || rect.left < viewW * 0.14 || rect.right > viewW * 0.55) {
                continue;
            }
            const txt = el.textContent ? String(el.textContent).replace(/^\s+|\s+$/g, "") : "";
            if (txt.length === 0 || txt.length > 48 || txt.indexOf("2013") !== -1) {
                continue;
            }
            const lower = txt.toLowerCase();
            if (lower.indexOf("update") !== -1 || lower.indexOf("aktualiz") !== -1 || el.tagName === "A") {
                bestRect = rect;
                bestEl = el;
                break;
            }
            if (!bestRect || rect.top > bestRect.top) {
                bestRect = rect;
                bestEl = el;
            }
        }
        if (bestEl && bestEl.tagName === "A") {
            break;
        }
    }

    if (bestRect) {
        let targetLeft = Math.round(bestRect.right + 18);
        const maxRight = Math.round(viewW - 265);
        if (targetLeft > maxRight) { targetLeft = maxRight; }
        if (targetLeft < 180) { targetLeft = 180; }
        const itemHeight = container.firstElementChild ? (container.firstElementChild as HTMLElement).offsetHeight : 22;
        const targetTop = itemHeight > bestRect.height
            ? Math.max(0, Math.round(bestRect.top - itemHeight - 48))
            : Math.round(bestRect.top + (bestRect.height - itemHeight) / 2);
        const hostParent = bestEl ? ((bestEl as any).offsetParent || bestEl.parentNode) : null;
        if (hostParent && hostParent !== doc.body && hostParent !== doc.documentElement && typeof hostParent.getBoundingClientRect === "function") {
            if (container.parentNode !== hostParent) {
                hostParent.appendChild(container);
            }
            const pRect = hostParent.getBoundingClientRect();
            container.style.position = "absolute";
            container.style.zIndex = "5";
            container.style.left = Math.round(targetLeft - pRect.left) + "px";
            container.style.right = "auto";
            container.style.top = Math.round(targetTop - pRect.top) + "px";
            container.style.bottom = "auto";
        } else {
            container.style.position = "fixed";
            container.style.zIndex = "10";
            container.style.left = targetLeft + "px";
            container.style.right = "auto";
            container.style.top = targetTop + "px";
            container.style.bottom = "auto";
        }
    }
}
