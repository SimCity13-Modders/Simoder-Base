/** Count the work tracked by the game's launcher warm-up process. */

/** Stage and units taken from the launcher gate or the active request batch. */
export interface LauncherLoadingWork {
    stage: "launcher-panels" | "launcher-data";
    completed: number;
    total: number;
}

/** Read either the active data batch or the three controllers that gate it. */
export function observeLauncherLoadingWork(launcher: any): LauncherLoadingWork | null {
    if (!launcher || launcher.mPreloadDone === true) { return null; }
    const loader = launcher.mLoader;
    const entries = loader && loader.mPreloadEntries;
    const pending = loader && loader.mToPreload;
    if (loader && typeof loader.mPreloadId === "number" && loader.mPreloadId > 0
        && Array.isArray(entries) && Array.isArray(pending)
        && entries.length > 0 && entries.length <= 64 && pending.length === entries.length) {
        let completed = 0;
        for (let i = 0; i < entries.length; i += 1) {
            if (!entries[i] || typeof entries[i] !== "object") { return null; }
            if (pending[i] === null) { completed += 1; }
            else if (pending[i] !== entries[i]) { return null; }
        }
        return { stage: "launcher-data", completed: completed, total: entries.length };
    }
    const timers = launcher.mPreloadTimers;
    const panels = launcher.mPanels;
    if (!panels || !timers || timers.preload == null) { return null; }
    const gated = [panels.MY_GAMES_PANEL, panels.PROFILE_PANEL, panels.SIMCITYWORLD_MENU];
    let completed = 0;
    for (let i = 0; i < gated.length; i += 1) {
        if (!gated[i] || typeof gated[i] !== "object") { return null; }
        if (gated[i].controller) { completed += 1; }
    }
    // The timer handle can outlive the barrier. A fully open barrier no longer describes the stage.
    return completed < gated.length ? { stage: "launcher-panels", completed: completed, total: gated.length } : null;
}
