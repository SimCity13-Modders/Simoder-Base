/**
 * Loading-window status model for `Simoder-Base` (strict ES5 compatible).
 *
 * Derives a coarse, truthful loading stage from observable signals only, normalizes any
 * measured progress (0..1) so a percentage is shown only when a reliable measurement exists,
 * and resolves a localized status label for the Base-owned loading window.
 *
 * The loading window is rendered directly by the applicator (independent of the Luau `i18n`
 * service), so this module carries a minimal `en`/`pl` mirror of the canonical keys below.
 * The authoritative localized strings live in `locs/*.toon` and are resolved through the same
 * `i18n.t(key, params?)` path for any Luau-driven consumer.
 */

import { pushConsoleLog } from "./bridge-telemetry";
import { getCityLoadingStatusBand } from "./phase-observer";
import type { LoadingObservation } from "./phase-observer";
import { renderNativeProgressNode } from "./reconciler/scrui-forms";

export type LoadingStage = "init" | "launcher-panels" | "launcher-data" | "waiting" | "region-terrain"
    | "finalizing" | "complete" | "error";

/** Observable signals used to derive a loading stage. All values are observed, never guessed. */
export interface LoadingSignals {
    /** `simcity.cLauncher3D.mPreloadDone === true` (observed preload completion). */
    preloadDone: boolean;
    /** The launcher confirmed that its startup data requests finished. */
    launcherDataFinished?: boolean;
    /** `simcity.gLoadingScreenUIHandler.mRunning === true` (observed city/region loading screen). */
    loadingScreenVisible: boolean;
    /** The game's region-creation indicator is visible inside the loading screen. */
    regionTerrainVisible: boolean;
    /** `RequestGameData("isLoadingFinalized") === true`, or null when unavailable. */
    isLoadingFinalized: boolean | null;
    /** The launcher reported a failed startup data request batch. */
    error: boolean;
}

/** Canonical i18n keys (mirror of `locs/*.toon`). */
export const LOADING_STATUS_KEYS: Readonly<Record<LoadingStage, string>> = {
    init: "loadingStatusInit",
    "launcher-panels": "loadingStatusLauncherPanels",
    "launcher-data": "loadingStatusLauncherData",
    waiting: "loadingStatusWaiting",
    "region-terrain": "loadingStatusRegionTerrain",
    finalizing: "loadingStatusFinalizing",
    complete: "loadingStatusComplete",
    error: "loadingStatusError",
};

interface LocaleTable {
    [key: string]: string;
}

const LOCALE_TABLE: Record<string, LocaleTable> = {
    en: {
        loadingStatusInit: "Initializing\u2026",
        loadingStatusLauncherPanels: "Preparing menu panels\u2026",
        loadingStatusLauncherData: "Preparing menu data\u2026",
        loadingStatusWaiting: "Loading\u2026",
        loadingStatusRegionTerrain: "Preparing region terrain\u2026",
        loadingStatusFinalizing: "Finalizing\u2026",
        loadingStatusComplete: "Ready",
        loadingStatusError: "Load failed",
    },
    pl: {
        loadingStatusInit: "Inicjalizacja\u2026",
        loadingStatusLauncherPanels: "Przygotowywanie paneli menu\u2026",
        loadingStatusLauncherData: "Przygotowywanie danych menu\u2026",
        loadingStatusWaiting: "Wczytywanie\u2026",
        loadingStatusRegionTerrain: "Przygotowywanie terenu regionu\u2026",
        loadingStatusFinalizing: "Ko\u0144czenie\u2026",
        loadingStatusComplete: "Gotowe",
        loadingStatusError: "Nie uda\u0142o si\u0119 wczyta\u0107",
    },
};

const DEFAULT_LOCALE = "en";

/** Reduce a BCP-47 locale (`en-us`, `pl-pl`) to its primary language tag (`en`, `pl`). */
export function primaryLanguage(locale: string): string {
    const raw = String(locale || "").toLowerCase();
    const dash = raw.indexOf("-");
    return dash === -1 ? raw : raw.slice(0, dash);
}

/**
 * Resolve the localized status label for a loading stage.
 * Falls back `game_locale -> primary_language -> en -> key`, matching the BCP-47 chain in
 * `scripts/services/i18n.luau` for the limited set of loading statuses.
 */
export function resolveLoadingStatusLabel(locale: string, stage: LoadingStage): string {
    const key = LOADING_STATUS_KEYS[stage];
    const lang = primaryLanguage(locale);
    const table = LOCALE_TABLE[lang] || LOCALE_TABLE[DEFAULT_LOCALE];
    return (table && table[key]) || key;
}

/**
 * Derive the coarse loading stage from observed signals.
 *
 * - `init`: preload has not finished yet (launch-time preload curtain).
 * - `waiting`: city/region loading screen is visible and finalization is not yet complete.
 * - `region-terrain`: the loading screen is displaying its terrain export indicator.
 * - `finalizing`: launcher data is ready or the engine has finished while the loading surface remains open.
 * - `error`: the launcher reported that its startup data request batch failed.
 * - `complete`: preload finished and no loading screen is visible (transition boundary).
 */
export function deriveLoadingStage(signals: LoadingSignals): LoadingStage {
    if (signals.error) {
        return "error";
    }
    if (!signals.preloadDone) {
        return signals.launcherDataFinished ? "finalizing" : "init";
    }
    if (signals.loadingScreenVisible) {
        if (signals.regionTerrainVisible) {
            return "region-terrain";
        }
        return signals.isLoadingFinalized === true ? "finalizing" : "waiting";
    }
    return "complete";
}

/** Position the `loading.status` slot between the city-loading quip and tips panels. */
export function positionLoadingStatus(doc: Document): void {
    const slot = doc.getElementById("simoder-slot-loading-loading_status");
    if (!slot) { return; }
    const band = getCityLoadingStatusBand(window.innerHeight || doc.documentElement.clientHeight);
    if (band) {
        slot.setAttribute("data-simoder-city-loading", "");
        slot.style.top = Math.round((band.top + band.bottom) / 2) + "px";
        const rect = slot.getBoundingClientRect();
        slot.style.visibility = band.bottom - band.top < rect.bottom - rect.top ? "hidden" : "";
    } else {
        slot.removeAttribute("data-simoder-city-loading");
        slot.style.top = "";
        slot.style.visibility = "";
    }
}

/** Render Base-owned loading status (localized stage + native progress bar) in `container`. */
export function renderLoadingStatus(
    host: any,
    doc: Document,
    obs: any,
    owner: HTMLElement | null,
    ensureContainer: () => HTMLElement
): void {
    if (!owner || !obs.loading) {
        return;
    }
    const progress: number | null = typeof obs.loading.progress === "number" ? obs.loading.progress : null;
    const container = ensureContainer();
    if (container.parentNode !== owner) { owner.appendChild(container); }

    const textEl = doc.createElement("div");
    textEl.className = "simoder-loading-status-text";
    textEl.textContent = resolveLoadingStatusLabel(obs.locale, obs.loading.stage);
    container.appendChild(textEl);

    const barEl = renderNativeProgressNode(host, doc, {
        source: "Layouts/Region/ProgressBar_horizontal.js",
        min: 0,
        max: 100,
        value: progress !== null ? Math.round(progress * 100) : 0,
        indeterminate: progress === null,
        width: 260,
    });
    container.appendChild(barEl);

    // Percentage is shown only with a reliable measurement; otherwise the bar stays indeterminate.
    if (progress !== null) {
        const pctEl = doc.createElement("div");
        pctEl.className = "simoder-loading-status-percent";
        pctEl.textContent = Math.round(progress * 100) + "%";
        container.appendChild(pctEl);
    }
    positionLoadingStatus(doc);
}

/** Report changes in the selected loading surface without collecting its text or game data. */
export function traceLoadingSurface(
    host: any,
    doc: Document,
    owner: HTMLElement | null,
    loading: LoadingObservation | null
): void {
    if (!loading) { host.lastLoadingTrace = ""; return; }
    const slot = doc.getElementById("simoder-slot-loading-loading_status");
    const native = slot && slot.querySelector("[data-simoder-source]");
    const attached = !!(slot && owner && slot.parentNode === owner);
    const inDocument = !!(slot && doc.documentElement && typeof doc.documentElement.contains === "function"
        && doc.documentElement.contains(slot));
    const rect = native && native.getBoundingClientRect();
    const visibleArea = !!(rect && rect.right > rect.left && rect.bottom > rect.top);
    let placement = "";
    if (slot?.getAttribute("data-simoder-city-loading") === "") {
        const band = getCityLoadingStatusBand(window.innerHeight || doc.documentElement.clientHeight);
        const slotRect = slot.getBoundingClientRect();
        const inBand = band && slotRect.top >= band.top - 1 && slotRect.bottom <= band.bottom + 1;
        placement = " cityBand=" + !!inBand + " shown=" + (slot.style.visibility !== "hidden");
    }
    const trace = "stage=" + loading.stage + " owner=" + !!owner + " attached=" + attached
        + " document=" + inDocument + " layout=" + !!(host.gameLayouts && host.gameLayouts["Layouts/Region/ProgressBar_horizontal.js"])
        + " native=" + !!native + " area=" + visibleArea + placement;
    if (trace !== host.lastLoadingTrace) {
        host.lastLoadingTrace = trace;
        pushConsoleLog(host, "debug", "Simoder::LoadingSurface", trace);
    }
}
