/**
 * Unified 4- and 8-state SimCity drawable controller (`css`, `nine_slice`, `image`)
 * matching `7D14BE70.js` (`cControlBase` / `cButton`) and OpenSCP `makeStateful`.
 * Strict ES5 runtime compatibility (no WeakMap/Set/Array.from).
 */

import { playNativeSound, playSoundById } from "../scrui-adapter";

function applyHoverScale(el: any, s: number): void {
    if (!el || !el.style) {
        return;
    }
    const tf = Math.abs(s - 1) < 0.002 ? "" : "scale(" + s.toFixed(3) + ")";
    el.style.webkitTransform = tf;
    el.style.WebkitTransform = tf;
    el.style.transform = tf;
    el.style.zIndex = s > 1.002 ? "5" : (el.__simoderBaseZIndex || "auto");
    el.__simoderCurScale = s;
}

function animateCloneScale(el: any, targetScale: number, durationMs: number): void {
    if (!el) {
        return;
    }
    if (el.__simoderScaleTimer && typeof clearInterval === "function") {
        clearInterval(el.__simoderScaleTimer);
        el.__simoderScaleTimer = null;
    }
    const startScale = typeof el.__simoderCurScale === "number" ? el.__simoderCurScale : 1;
    if (Math.abs(targetScale - startScale) < 0.001 || typeof setInterval !== "function" || durationMs <= 16) {
        applyHoverScale(el, targetScale);
        return;
    }
    const startTime = Date.now();
    el.__simoderScaleTimer = setInterval(function () {
        if (!el.parentNode) {
            if (el.__simoderScaleTimer && typeof clearInterval === "function") {
                clearInterval(el.__simoderScaleTimer);
                el.__simoderScaleTimer = null;
            }
            return;
        }
        const elapsed = Date.now() - startTime;
        const t = Math.min(1, Math.max(0, elapsed / durationMs));
        const eased = 1 - (1 - t) * (1 - t);
        applyHoverScale(el, startScale + (targetScale - startScale) * eased);
        if (t >= 1 && el.__simoderScaleTimer && typeof clearInterval === "function") {
            clearInterval(el.__simoderScaleTimer);
            el.__simoderScaleTimer = null;
        }
    }, 16);
}

export type GameDrawableKind = "css" | "nine_slice" | "image";

export interface GameDrawableSpec {
    kind: GameDrawableKind;
    states: string[];
    borderWidth?: number;
    selected?: boolean;
    disabled?: boolean;
    hoverScale?: number;
    host?: any;
    audio?: {
        on?: number | string | null;
        off?: number | string | null;
        down?: number | string | null;
        up?: number | string | null;
    } | null;
    onActivate?: () => void;
}

export const NINE_SLICE_PINS: string[] = [
    "pinTopLeft",
    "pinTop",
    "pinTopRight",
    "pinRight",
    "pinBottomRight",
    "pinBottom",
    "pinBottomLeft",
    "pinLeft",
    "pinCenter",
];

function clampStateIndex(stateIdx: number, len: number, selected: boolean): number {
    if (len <= 0) {
        return 0;
    }
    let target = stateIdx;
    if (selected) {
        if (stateIdx === 1) { target = 5; }
        else if (stateIdx === 2) { target = 6; }
        else if (stateIdx === 3) { target = 7; }
        else { target = 4; }
    }
    if (target >= len) {
        target = selected && len > 4 ? 4 : Math.min(stateIdx, len - 1);
    }
    return Math.max(0, Math.min(target, len - 1));
}

function splitTokens(raw: string): string[] {
    const out: string[] = [];
    const parts = String(raw || "").split(/\s+/);
    for (let i = 0; i < parts.length; i += 1) {
        if (parts[i]) {
            out.push(parts[i]);
        }
    }
    return out;
}

function collectDistinctTokens(states: string[]): string[] {
    const seen: { [tok: string]: boolean } = {};
    const out: string[] = [];
    for (let i = 0; i < states.length; i += 1) {
        const toks = splitTokens(states[i]);
        for (let j = 0; j < toks.length; j += 1) {
            if (!seen[toks[j]]) {
                seen[toks[j]] = true;
                out.push(toks[j]);
            }
        }
    }
    return out;
}

function resolveDrawableImageUrl(raw: string): string {
    if (!raw || raw.toLowerCase() === "none") {
        return "";
    }
    if (raw.indexOf("data:") === 0 || raw.indexOf("/game/asset/") === 0) {
        return raw;
    }
    if (typeof window !== "undefined" && (window as any).__simoderMockPhase === "app.window") {
        const clean = raw.replace(/^(\.\.\/)+/, "").replace(/^\/+/, "");
        return "/game/asset/" + clean;
    }
    return raw;
}

function cButtonStateClass(idx: number, selected: boolean): string {
    if (selected) {
        if (idx === 3) { return "cButtonSelectedDisabled"; }
        if (idx === 2) { return "cButtonSelectedDown"; }
        if (idx === 1) { return "cButtonSelectedRollover"; }
        return "cButtonSelectedNormal";
    }
    if (idx === 3) { return "cButtonDisabled"; }
    if (idx === 2) { return "cButtonDown"; }
    if (idx === 1) { return "cButtonRollover"; }
    return "cButtonNormal";
}

function applyCssClasses(el: HTMLElement, distinct: string[], activeStr: string, stateIdx: number, selected: boolean): void {
    const tokens = splitTokens(el.className || "");
    const kept: string[] = [];
    const removeMap: { [k: string]: boolean } = {};
    for (let i = 0; i < distinct.length; i += 1) {
        removeMap[distinct[i]] = true;
    }
    const cbtnStates = [
        "cButtonNormal", "cButtonRollover", "cButtonDown", "cButtonDisabled",
        "cButtonSelectedNormal", "cButtonSelectedRollover", "cButtonSelectedDown", "cButtonSelectedDisabled",
    ];
    let hasCButton = false;
    for (let i = 0; i < tokens.length; i += 1) {
        const t = tokens[i];
        if (t === "cButton") {
            hasCButton = true;
        }
        let isCBtnState = false;
        for (let k = 0; k < cbtnStates.length; k += 1) {
            if (t === cbtnStates[k]) {
                isCBtnState = true;
                break;
            }
        }
        if (!removeMap[t] && !isCBtnState) {
            kept.push(t);
        }
    }
    if (hasCButton) {
        kept.push(cButtonStateClass(stateIdx, selected));
    }
    const nextTokens = splitTokens(activeStr);
    for (let i = 0; i < nextTokens.length; i += 1) {
        kept.push(nextTokens[i]);
    }
    el.className = kept.join(" ");
}

function ensureNineSliceChildren(doc: Document, el: HTMLElement, stateClass: string): void {
    if (el.style && (!el.style.position || el.style.position === "static")) {
        el.style.position = "relative";
    }
    const existing: HTMLElement[] = [];
    if (el.childNodes) {
        for (let i = 0; i < el.childNodes.length; i += 1) {
            const ch = el.childNodes[i] as HTMLElement;
            if (ch && ch.getAttribute && ch.getAttribute("data-simoder-nineslice") === "1") {
                existing.push(ch);
            }
        }
    }
    if (existing.length === 9) {
        for (let i = 0; i < 9; i += 1) {
            existing[i].className = NINE_SLICE_PINS[i] + (stateClass ? " " + stateClass : "");
        }
        return;
    }
    const firstNonSlice = el.firstChild || null;
    for (let i = 0; i < NINE_SLICE_PINS.length; i += 1) {
        const piece = doc.createElement("div");
        piece.className = NINE_SLICE_PINS[i] + (stateClass ? " " + stateClass : "");
        if (piece.setAttribute) {
            piece.setAttribute("data-simoder-nineslice", "1");
        }
        if (piece.style) {
            piece.style.position = "absolute";
            piece.style.pointerEvents = "none";
        }
        if (firstNonSlice) {
            el.insertBefore(piece, firstNonSlice);
        } else {
            el.appendChild(piece);
        }
    }
}

/**
 * Attach a 4- or 8-state SimCity drawable (`css`, `nine_slice`, `image`) with optional
 * interactive hover/down/click/audio handling onto `el`.
 */
export function attachGameDrawable(doc: Document, el: HTMLElement, spec: GameDrawableSpec): HTMLElement {
    const states = spec.states || [];
    const selected = spec.selected === true;
    const isDisabled = spec.disabled === true;
    const distinctCss = spec.kind === "css" ? collectDistinctTokens(states) : [];

    if (el.style) {
        el.style.outline = "none";
        el.style.cursor = "";
    }

    const paintState = function (rawIdx: number) {
        const effectiveIdx = isDisabled ? 3 : rawIdx;
        const idx = clampStateIndex(effectiveIdx, states.length, selected);
        const val = states[idx] || states[0] || "";
        if (spec.kind === "css") {
            applyCssClasses(el, distinctCss, val, effectiveIdx, selected);
        } else if (spec.kind === "nine_slice") {
            ensureNineSliceChildren(doc, el, val);
        } else if (spec.kind === "image") {
            const url = resolveDrawableImageUrl(val);
            if (el.style) {
                el.style.backgroundImage = url ? "url('" + url + "')" : "none";
                el.style.backgroundSize = "100% 100%";
                el.style.backgroundRepeat = "no-repeat";
            }
        }
        if (spec.hoverScale && spec.hoverScale !== 1 && !isDisabled) {
            if (effectiveIdx === 1) {
                animateCloneScale(el, spec.hoverScale, 110);
            } else if (effectiveIdx === 2) {
                animateCloneScale(el, 0.985, 60);
            } else if (effectiveIdx === 0) {
                animateCloneScale(el, 1, 110);
            }
        }
    };

    const playAudio = function (kind: "on" | "off" | "down" | "up") {
        if (spec.audio) {
            const id = kind === "on"
                ? spec.audio.on
                : (kind === "off" ? spec.audio.off : (kind === "down" ? spec.audio.down : spec.audio.up));
            if (playSoundById(id || null)) {
                return;
            }
        }
        if (spec.host) {
            playNativeSound(spec.host, kind === "down" ? "down" : "hover");
        }
    };

    paintState(isDisabled ? 3 : 0);

    const interactive = typeof spec.onActivate === "function" || states.length > 1;
    if (!interactive) {
        return el;
    }

    el.onmouseover = function () {
        if (isDisabled || (el as any).__simoderHover) {
            return;
        }
        (el as any).__simoderHover = true;
        playAudio("on");
        paintState(1);
    };
    el.onmouseout = function (e: any) {
        const rel = e ? (e.relatedTarget || e.toElement) : null;
        if (rel && el.contains && (rel === el || el.contains(rel))) {
            return;
        }
        (el as any).__simoderHover = false;
        (el as any).__simoderDown = false;
        if (!isDisabled) {
            playAudio("off");
            paintState(0);
        }
    };
    el.onmousedown = function () {
        if (isDisabled) { return; }
        (el as any).__simoderDown = true;
        playAudio("down");
        paintState(2);
    };
    el.onmouseup = function () {
        if (isDisabled) { return; }
        (el as any).__simoderDown = false;
        playAudio("up");
        paintState((el as any).__simoderHover ? 1 : 0);
    };
    if (typeof spec.onActivate === "function") {
        const activate = spec.onActivate;
        el.onclick = function () {
            if (isDisabled) { return; }
            activate();
            if (typeof (el as any).blur === "function") {
                try { (el as any).blur(); } catch (_e) {}
            }
        };
    }

    return el;
}

