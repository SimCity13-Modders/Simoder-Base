/**
 * Pure helpers for the region identity the Base UI reports to Simoder.
 *
 * The host needs the active region id and canonical template key while the player is in the
 * Resume Game region map so a saved custom region's shared alias can open its profile-side
 * site-0 state; during the loading transition that identity must survive the phase change.
 */


/** Canonical template key carried by a region/map object. Display/localized names are never returned. */
export function regionTemplateName(regionData: any): string | null {
    if (!regionData || typeof regionData !== "object") {
        return null;
    }
    const candidates = [
        regionData.template && regionData.template.name,
        regionData.templateName,
        regionData.regionTemplateName,
        regionData.boxes && regionData.boxes.length > 0 && regionData.boxes[0] && regionData.boxes[0].regionTemplateName,
    ];
    for (let i = 0; i < candidates.length; i += 1) {
        const value = candidates[i];
        if (typeof value === "string" && value !== "") {
            return value;
        }
    }
    return null;
}

/** Map every region box with both an id and a uid to `boxId -> cityUid`. */
export function mapCityUids(regionData: any): { [boxId: string]: string } {
    const out: { [boxId: string]: string } = {};
    const boxes = regionData && regionData.boxes;
    if (!boxes || typeof boxes.length !== "number") {
        return out;
    }
    for (let i = 0; i < boxes.length; i += 1) {
        const box = boxes[i];
        if (!box || box.id === undefined || box.id === null || box.uid === undefined || box.uid === null) {
            continue;
        }
        const boxId = String(box.id);
        const uid = String(box.uid);
        if (boxId === "" || uid === "" || uid === "0") {
            continue;
        }
        out[boxId] = uid;
    }
    return out;
}

/** Merge box->uid maps; later sources win for the same box id. */
export function mergeCityUids(...maps: ({ [boxId: string]: string } | null | undefined)[]): { [boxId: string]: string } {
    const out: { [boxId: string]: string } = {};
    for (let i = 0; i < maps.length; i += 1) {
        const source = maps[i];
        if (!source) {
            continue;
        }
        const keys = Object.keys(source);
        for (let k = 0; k < keys.length; k += 1) {
            const key = keys[k];
            const value = source[key];
            if (value !== undefined && value !== null && String(value) !== "") {
                out[key] = String(value);
            }
        }
    }
    return out;
}

/**
 * The root element of a control/layout that is not explicitly hidden. A hidden-but-laid-out
 * parent must not publish a region from its sized child frame. Accepts a DOM element directly
 * (retail uses one for `mParentDivObj`) and honours the control visibility API when present.
 */
export function mapRootCandidate(control: any): any {
    if (!control || control.mIsVisible === false) {
        return null;
    }
    if (typeof control.GetAbsoluteVisibility === "function") {
        try {
            if (!control.GetAbsoluteVisibility()) {
                return null;
            }
        } catch (_e) {}
    }
    if (control.mRootElement) {
        return control.mRootElement;
    }
    return typeof control.getBoundingClientRect === "function" ? control : null;
}

/** Whether a root rect has a real map-sized frame; hidden templates report a 0×0 rect. */
function rectHasRegionMapSize(rect: any): boolean {
    return !!rect && rect.width >= 180 && rect.height >= 120;
}

/** Whether a map-sized frame fits inside the current viewport. */
function rectInViewport(rect: any, viewW: number, viewH: number): boolean {
    return rectHasRegionMapSize(rect)
        && rect.right <= viewW + 4 && rect.bottom <= viewH + 4
        && rect.left >= 0 && rect.top >= 0;
}

/**
 * First candidate root with an on-screen region map frame; if the launcher lays the map out
 * outside the reported viewport (different DPI/layout coordinates), fall back to the first root
 * with a real map-sized frame instead of dropping the region identity.
 */
export function pickRegionRoot(candidates: any[], viewW: number, viewH: number): { rect: any; root: any } | null {
    let fallback: { rect: any; root: any } | null = null;
    for (let i = 0; i < candidates.length; i += 1) {
        const root = candidates[i];
        if (!root || typeof root.getBoundingClientRect !== "function") {
            continue;
        }
        let rect: any = null;
        try {
            rect = root.getBoundingClientRect();
        } catch (_e) {
            rect = null;
        }
        if (rectInViewport(rect, viewW, viewH)) {
            return { rect: rect, root: root };
        }
        if (!fallback && rectHasRegionMapSize(rect)) {
            fallback = { rect: rect, root: root };
        }
    }
    return fallback;
}

/**
 * Keep the last reported region identity through `loading`; clear it on every other screen
 * (city HUD, options, launcher, intro). Within `main.menu` the last context also survives a
 * sync tick without a preview so the city-list path keeps its region identity.
 */
export function shouldClearRegionContext(phase: string): boolean {
    return phase !== "main.menu" && phase !== "loading";
}

/** Whether the region actions slot may be shown for a UI phase (only the main-menu region view). */
export function shouldShowRegionActions(phase: string): boolean {
    return phase === "main.menu";
}

/**
 * Outermost `.cWindow` element that frames the region map (never the full-screen root window),
 * so the region actions slot can be mounted inside the visible window. A fixed body slot outlives
 * the window and leaks onto the loading screen while the old window fades out.
 */
export function findRegionWindowRoot(rootEl: any, viewW: number, viewH: number): any {
    if (!rootEl) {
        return null;
    }
    let win: any = null;
    let p = rootEl.parentElement;
    while (p && p.parentElement && p.tagName !== "BODY") {
        const cls = String(p.className || "");
        if (cls.indexOf("cWindow") >= 0 && typeof p.getBoundingClientRect === "function") {
            const r = p.getBoundingClientRect();
            if (r && r.width >= 200 && r.height >= 150 && !(r.width >= viewW - 4 && r.height >= viewH - 4)) {
                win = p;
            }
        }
        p = p.parentElement;
    }
    return win;
}

/** Window-relative placement for the region actions trigger, clamped inside the window bounds. */
export function regionSlotPlacement(previewRect: any, windowRect: any): { left: number; top: number } {
    const left = Math.max(0, Math.min(
        Math.round(previewRect.right - 138 - windowRect.left),
        Math.max(0, Math.round(windowRect.width - 134)),
    ));
    const top = Math.max(0, Math.min(
        Math.round(previewRect.bottom - 38 - windowRect.top),
        Math.max(0, Math.round(windowRect.height - 36)),
    ));
    return { left: left, top: top };
}
/** Hide every region actions slot immediately (loading/other views) and drop its tile buttons. */
export function hideRegionActions(doc: Document): void {
    if (!doc || !doc.querySelectorAll) {
        return;
    }
    const slots = doc.querySelectorAll(".simoder-slot-region");
    for (let i = 0; i < slots.length; i += 1) {
        const el = slots[i] as HTMLElement;
        if (el && el.style) {
            el.style.display = "none";
        }
    }
    const tiles = doc.querySelectorAll("[data-simoder-slot='region.tile.btn']");
    for (let i = 0; i < tiles.length; i += 1) {
        const el = tiles[i] as HTMLElement;
        if (el && el.parentNode) {
            el.parentNode.removeChild(el);
        }
    }
}


const REGION_STORAGE_KEY = "simoder.activeRegion.v1";

/** Shared EAWebKit storage (all game views read the same `localStorage`). */
function regionStorage(): any {
    try {
        return (window as any).localStorage || null;
    } catch (_e) {
        return null;
    }
}

/** Persist the last region identity the player selected so another view can report it during load. */
export function rememberRegionContext(context: any): void {
    if (!context || !context.regionId) {
        return;
    }
    const store = regionStorage();
    if (!store) {
        return;
    }
    try {
        store.setItem(REGION_STORAGE_KEY, JSON.stringify({
            regionId: String(context.regionId),
            regionName: String(context.regionName || ""),
            sandbox: !!context.sandbox,
            templateName: context.templateName ? String(context.templateName) : null,
            cityUids: context.cityUids || {},
        }));
    } catch (_e) {
        // Storage can be unavailable or full; the live host context remains authoritative.
    }
}

/** Drop the persisted identity when the game returns to a non-game screen (launcher/intro). */
export function forgetRememberedRegionContext(): void {
    const store = regionStorage();
    if (!store) {
        return;
    }
    try {
        store.removeItem(REGION_STORAGE_KEY);
    } catch (_e) {
        // Best effort only.
    }
}

/** Last region identity persisted by the region view, or `null` when none was stored. */
export function readRememberedRegionContext(): any | null {
    const store = regionStorage();
    if (!store) {
        return null;
    }
    try {
        const raw = store.getItem(REGION_STORAGE_KEY);
        if (!raw) {
            return null;
        }
        const parsed = JSON.parse(raw);
        if (!parsed || !parsed.regionId) {
            return null;
        }
        return {
            regionId: String(parsed.regionId),
            regionName: String(parsed.regionName || ""),
            sandbox: !!parsed.sandbox,
            templateName: parsed.templateName ? String(parsed.templateName) : null,
            cityUids: parsed.cityUids || {},
        };
    } catch (_e) {
        return null;
    }
}

/** Longest region id carried in an action event value; bounds the host event queue and handler scan. */
export const REGION_ACTION_ID_MAX = 64;

/** Longest region display name carried in an action event value. */
export const REGION_ACTION_NAME_MAX = 128;

/** The only action whose event value carries region identity; `mods-ui.luau` parses it. */
export const OPEN_REGION_MODS_ACTION = "open_region_mods";

/**
 * Phases where the remembered region identity may stand in for a missing live context: the
 * region-selection view (`main.menu`) and the loading document before live context is reported.
 */
function allowsRememberedRegionFallback(phase: string): boolean {
    return phase === "main.menu" || phase === "loading";
}

/** Last observed view phase of the calling document; empty when none has been observed yet. */
function actionPhase(host: any): string {
    if (!host || typeof host !== "object") {
        return "";
    }
    const phase = host.currentPhase || host.lastPhase;
    return typeof phase === "string" ? phase : "";
}

/**
 * Sanitize and bound one region payload field. Control characters become spaces, and quotes/
 * backslashes are removed because the Luau handler scans the JSON with quoted-string patterns.
 */
function regionPayloadField(value: any, maxLength: number): string {
    let text = "";
    try {
        text = value === undefined || value === null ? "" : String(value);
    } catch (_e) {
        return "";
    }
    let bounded = text
        .replace(/[\u0000-\u001f\u007f]+/g, " ")
        .replace(/["\\]/g, "")
        .replace(/^\s+|\s+$/g, "")
        .slice(0, maxLength);
    if (bounded.length > 0) {
        const last = bounded.charCodeAt(bounded.length - 1);
        if (last >= 0xd800 && last <= 0xdbff) {
            bounded = bounded.slice(0, -1);
        }
    }
    return bounded.replace(/^\s+|\s+$/g, "");
}

/**
 * Event value for a mods-ui button action.
 *
 * `open_region_mods` needs the selected region so the Mods UI opens that region's mod list instead
 * of the `default` region. The live host context is authoritative in every view (Base sets it
 * before the region slot is shown). The remembered `localStorage` identity is consulted only as a
 * fallback in the region-selection (`main.menu`) and `loading` phases, where another EAWebKit
 * document or a pre-report tick may have no live context yet; `ingame.options`/`ingame.*`,
 * launcher/intro, app windows and any unknown phase never inherit it, so a stale remembered region
 * cannot be emitted from a non-region view. Both fields are sanitized, bounded and encoded as
 * compact JSON so an unusual name cannot break the handler's quoted-field scan. Every other action
 * is independent of region context.
 */
export function regionActionEventValue(host: any, action: string | null | undefined): string | null {
    if (String(action || "") !== OPEN_REGION_MODS_ACTION) {
        return null;
    }
    const live = host && host.activeRegionContext && typeof host.activeRegionContext === "object"
        ? host.activeRegionContext
        : null;
    const liveUsable = !!(live && live.regionId !== undefined && live.regionId !== null && String(live.regionId) !== "");
    let context = liveUsable ? live : null;
    if (!context && allowsRememberedRegionFallback(actionPhase(host))) {
        context = readRememberedRegionContext();
    }
    if (!context || context.regionId === undefined || context.regionId === null) {
        return null;
    }
    const regionId = regionPayloadField(context.regionId, REGION_ACTION_ID_MAX);
    if (regionId === "") {
        return null;
    }
    return JSON.stringify({
        regionId: regionId,
        regionName: regionPayloadField(context.regionName, REGION_ACTION_NAME_MAX),
    });
}

/**
 * Whether a value is already a region context payload (for example the per-tile button JSON).
 * The shared event writer keeps such explicit payloads verbatim instead of re-deriving them.
 */
export function isRegionContextPayload(value: any): boolean {
    if (typeof value !== "string" || value.length < 15 || value.length > 4096 || value.indexOf("{\"regionId\":") !== 0) {
        return false;
    }
    try {
        const parsed = JSON.parse(value);
        return !!parsed && typeof parsed === "object"
            && typeof parsed.regionId === "string" && parsed.regionId !== "";
    } catch (_e) {
        return false;
    }
}

/**
 * Region identity to report for a UI view that has no live preview of its own.
 *
 * During a city load the engine may select a different EAWebKit document (`WebKitPanel.html`,
 * the loading/options panel) for sync ticks. That document keeps its own `window.__simoderUiHost`,
 * so its `activeRegionContext` is empty, and its `simcity` exposes no launcher map; reporting
 * `null` from it would make the host drop the active region right before the load dispatch reads
 * the region alias. `mapFallback` lets the caller offer the live game map identity when
 * available; otherwise the region view's last-selected identity is read from the shared
 * `localStorage` that all EAWebKit documents see. Only the region view and the loading transition
 * are covered — in the city HUD the context stays cleared as before, and non-game screens never
 * inherit a stale map identity.
 */
export function resolveReportedRegionContext(host: any, phase: string, mapFallback?: () => any | null): any | null {
    if (host && host.activeRegionContext) {
        return host.activeRegionContext;
    }
    if (phase !== "main.menu" && phase !== "loading" && phase !== "ingame.options") {
        return null;
    }
    if (mapFallback) {
        const live = mapFallback();
        if (live) {
            return live;
        }
    }
    return readRememberedRegionContext();
}
