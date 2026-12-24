/**
 * Observes active SimCity EAWebKit phase, visible view identifiers, game locale (`mLocaleCode`),
 * and — while a loading surface is present — a coarse, truthful loading stage plus any measured
 * progress (0..1) when a reliable measurement exists.
 */

import { getUiManager } from "./scrui-adapter";
import { isCtrlVisible } from "./scrui-utils";
import {
    deriveLoadingStage,
    LoadingStage,
    LoadingSignals,
} from "./loading-status";
import { LauncherLoadingWork, observeLauncherLoadingWork } from "./launcher-loading-work";

/** Loading screen root control (clean-room observed control ID, not copied game source). */
const LOADING_PANEL_CONTROL_ID = 247149506;
/** Region-creation indicator toggled by the game's terrain export start and end handlers. */
const REGION_CREATION_CONTROL_ID = 254076741;
/** Startup curtain root, distinct from the city loading panel. */
const STARTUP_CURTAIN_CONTROL_ID = 247691120;
/** Vanilla loading quip and tip title bound the available space for the status. */
const LOADING_QUIP_CONTROL_ID = 247143573;
const LOADING_TIP_TITLE_CONTROL_ID = 248034197;

export interface LoadingObservation {
    /** True while a game loading surface is actually present (observed). */
    visible: boolean;
    /** Coarse stage derived only from observable signals. */
    stage: LoadingStage;
    /** Measured 0..1 ratio, or null when no reliable measurement is available. */
    progress: number | null;
    /** Verified unit counts for stages that expose their current work. */
    work?: LauncherLoadingWork;
}

export interface ViewObservation {
    phase: string;
    activeViews: string[];
    locale: string;
    loading: LoadingObservation | null;
    loadingFinalized: boolean | null;
    activeCityId: number | null;
}

/** Normalize a game numeric ID without accepting empty or malformed values. */
function gameId(value: unknown): number | null {
    if (typeof value === "string" && /^[0-9]{1,10}$/.test(value)) { value = Number(value); }
    return typeof value === "number" && isFinite(value) && Math.floor(value) === value
        && value >= 0 && value <= 4294967295 ? value : null;
}

/** Read the same finalized city identity used by the native session checks. */
export function observeCityReadiness(host: any, obs: ViewObservation): object | null {
    // Only the game document (region map / city HUD) can confirm a finalized city. During the
    // Play transition the engine also selects the separate loading/options panel document
    // (`WebKitPanel.html`), whose `simcity` has no `gMyGamesUIHandler` but still exposes the
    // previously finalized `ActiveCityUID`/`isLoadingFinalized` plus the map-selected box. Trusting
    // it there reports a spurious `ready` for the city being entered before its load starts,
    // which adopts the wrong environment and fails the load with `env-mismatch`.
    const sim = (window as any).simcity;
    if (!sim || !sim.gMyGamesUIHandler) {
        return null;
    }
    if ((obs.phase === "main.menu" && obs.activeCityId === 0)
        || (obs.loadingFinalized === false && obs.loading && obs.loading.visible)) {
        return { state: "not-ready" };
    }
    if (obs.loadingFinalized !== true || !obs.activeCityId
        || (obs.phase !== "ingame.hud" && obs.phase !== "ingame.options")) { return null; }
    const client = (window as any).Client;
    const cityUid = gameId(probeGameData(host, client, "ActiveCityUID"));
    const regionId = gameId(probeGameData(host, client, "RegionID"));
    if (!cityUid || !regionId) { return null; }
    return { state: "ready", cityId: obs.activeCityId, cityUid: cityUid, regionId: regionId };
}

function normalizeGameData(raw: any): any {
    let value = raw;
    if (typeof value === "string") {
        try {
            value = JSON.parse(value);
        } catch (_err) {
            /* keep the raw string when it is not JSON */
        }
    }
    if (value && value.json !== undefined) {
        value = value.json;
    }
    return value;
}

/** Synchronous, transient `RequestGameData` read that suppresses the telemetry hook. */
function probeGameData(host: any, client: any, key: string): any | null {
    if (!client || typeof client.RequestGameData !== "function") {
        return null;
    }
    host.simoderProbing = true;
    try {
        return normalizeGameData(client.RequestGameData(key));
    } catch (_err) {
        return null;
    } finally {
        host.simoderProbing = false;
    }
}

/**
 * Whether the city/region loading screen is actually present (observed).
 * Primary: `cLoadingScreenUIHandler.mRunning` flips true in `Show()` / false in `Hide()`.
 * Fallback: the loading panel root control's absolute visibility.
 */
function probeLoadingScreenVisible(sim: any, mgr: any): boolean {
    const handler = sim && sim.gLoadingScreenUIHandler;
    if (handler && typeof handler.mRunning === "boolean") {
        return handler.mRunning === true;
    }
    if (mgr && typeof mgr.FindControlByID === "function") {
        const panel = mgr.FindControlByID(LOADING_PANEL_CONTROL_ID);
        if (panel) {
            return isCtrlVisible(panel);
        }
    }
    return false;
}

/** Locate the current game's loading owner through SCRUI. */
export function getLoadingStatusOwner(): HTMLElement | null {
    const w = window as any;
    const sim = w.simcity;
    const mgr = getUiManager();
    const loading = sim && sim.gLoadingScreenUIHandler;
    const curtain = sim && sim.gCurtainUIHandler;
    const panelId = probeLoadingScreenVisible(sim, mgr) ? LOADING_PANEL_CONTROL_ID : STARTUP_CURTAIN_CONTROL_ID;
    const handler = panelId === LOADING_PANEL_CONTROL_ID ? loading : curtain;
    const panel = mgr && typeof mgr.FindControlByID === "function" ? mgr.FindControlByID(panelId) : null;
    const root = (panel && panel.mRootElement) || (handler && handler.mPanel && handler.mPanel.mRootElement);
    return root && typeof root.appendChild === "function" ? root : null;
}

/** Reserve space between the animated quip and the native tip panel. */
export function getCityLoadingStatusBand(viewportHeight: number): { top: number; bottom: number } | null {
    const sim = (window as any).simcity;
    if (!probeLoadingScreenVisible(sim, getUiManager())) { return null; }
    const handler = sim?.gLoadingScreenUIHandler;
    const bounds = (id: number): DOMRect | null => {
        const node = typeof handler?.FindControlByID === "function" ? handler.FindControlByID(id)?.mRootElement : null;
        const rect = node?.getBoundingClientRect?.();
        return rect && rect.top >= 0 && rect.bottom > rect.top && rect.bottom <= viewportHeight ? rect : null;
    };
    const quip = bounds(LOADING_QUIP_CONTROL_ID);
    const tips = bounds(LOADING_TIP_TITLE_CONTROL_ID);
    return {
        top: quip ? quip.bottom + 12 : viewportHeight * 0.57,
        bottom: tips ? tips.top - 18 : viewportHeight * 0.79,
    };
}

function collectLoadingSignals(host: any, sim: any, client: any, mgr: any): LoadingSignals {
    const preloadDone = !!(sim && sim.cLauncher3D && sim.cLauncher3D.mPreloadDone === true);
    const loadingScreenVisible = probeLoadingScreenVisible(sim, mgr);
    const handler = sim && sim.gLoadingScreenUIHandler;
    const regionCreation = loadingScreenVisible && typeof handler?.FindControlByID === "function"
        ? handler.FindControlByID(REGION_CREATION_CONTROL_ID) : null;
    let isLoadingFinalized: boolean | null = null;
    if (client && typeof client.RequestGameData === "function") {
        const finalized = probeGameData(host, client, "isLoadingFinalized");
        isLoadingFinalized = typeof finalized === "boolean" ? finalized : null;
    }
    return {
        preloadDone: preloadDone,
        launcherDataFinished: !!(sim && sim.cLauncher3D && sim.cLauncher3D.mIsPreloadFinished === true),
        loadingScreenVisible: loadingScreenVisible,
        regionTerrainVisible: typeof regionCreation?.GetAbsoluteVisibility === "function"
            && regionCreation.GetAbsoluteVisibility() === true,
        isLoadingFinalized: isLoadingFinalized,
        error: !preloadDone && !!(sim && sim.cLauncher3D && sim.cLauncher3D.mIsPreloadFinished === false),
    };
}

function detectPhase(signals: LoadingSignals, cityId: number | null): string {
    const w = window as any;
    if (typeof w.__simoderMockPhase === "string" && w.__simoderMockPhase.length > 0) {
        return w.__simoderMockPhase;
    }
    const sim = w.simcity || null;
    const client = w.Client || null;
    const mgr = getUiManager();

    if (sim && sim.gUpdater && client && typeof client.RequestUpdaterData === "function") {
        return "launcher.menu";
    }
    if (sim && sim.gCurtainUIHandler && sim.gCurtainUIHandler.mMoviePlaying === true) {
        return "intro";
    }

    if (client && typeof client.RequestGameData === "function") {
        // Launch-time preload curtain (observed): `cLauncher3D` exists and preload has not finished.
        if (sim && sim.cLauncher3D && signals.preloadDone !== true) {
            return "loading";
        }
        // City/region loading screen (observed). Fixes the conflation where a city load
        // previously fell through to `main.menu` because `isLoadingFinalized` was still false.
        if (signals.loadingScreenVisible) {
            return "loading";
        }
        if (signals.isLoadingFinalized === true) {
            if (cityId) {
                if (typeof sim?.IsOptionMenuVisible === "function") {
                    return sim.IsOptionMenuVisible() ? "ingame.options" : "ingame.hud";
                }
                if (mgr && typeof mgr.FindControlByID === "function") {
                    const escBtn = mgr.FindControlByID(212665064);
                    if (escBtn) {
                        return isCtrlVisible(escBtn) ? "ingame.options" : "ingame.hud";
                    }
                }
                return "ingame.options";
            }
            return "main.menu";
        }
        // Finalization unknown/not-yet-complete with no loading surface: fall through below.
    }
    if (sim && sim.cLauncher3D) {
        return sim.cLauncher3D.mPreloadDone === true ? "main.menu" : "loading";
    }
    return "cold";
}

export function observeCurrentViews(host: any): ViewObservation {
    const w = window as any;
    const mgr = getUiManager();
    let locale = "en-us";
    if (mgr && mgr.mLocaleManager && typeof mgr.mLocaleManager.mLocaleCode === "string" && mgr.mLocaleManager.mLocaleCode.length > 0) {
        locale = String(mgr.mLocaleManager.mLocaleCode);
    }

    const sim = w.simcity || null;
    const client = w.Client || null;
    const signals = collectLoadingSignals(host, sim, client, mgr);
    let cityId = signals.isLoadingFinalized === true
        ? gameId(probeGameData(host, client, "activeBoxId")) : null;
    const phase = detectPhase(signals, cityId);
    if (phase === "main.menu" && signals.isLoadingFinalized === false) {
        cityId = gameId(probeGameData(host, client, "activeBoxId"));
    }

    const activeViews: string[] = [];
    if (phase === "launcher.menu" || phase === "main.menu") {
        activeViews.push(phase);
    } else if (phase === "ingame.options") {
        activeViews.push("ingame.hud");
        activeViews.push("ingame.options");
    } else if (phase === "ingame.hud") {
        activeViews.push("ingame.hud");
    }

    let loading: LoadingObservation | null = null;
    if (phase === "loading") {
        const work = !signals.preloadDone && !signals.error
            ? observeLauncherLoadingWork(sim && sim.cLauncher3D) : null;
        loading = {
            visible: signals.loadingScreenVisible || !signals.preloadDone,
            stage: work ? work.stage : deriveLoadingStage(signals),
            progress: work ? work.completed / work.total : null,
        };
        if (work) { loading.work = work; }
    }

    return {
        phase: phase, activeViews: activeViews, locale: locale, loading: loading,
        loadingFinalized: signals.isLoadingFinalized, activeCityId: cityId,
    };
}
