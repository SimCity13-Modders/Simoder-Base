/**
 * Mod-requested UI actions from the host sync packet.
 *
 * Host carries only an owner-bound, generic map `uiActions: { [actionId]: true }`; the semantics
 * of each action id are owned here (Base UI). The closed id set currently contains
 * `"intro.skip"`. Unknown ids are ignored. The legacy `skipIntro` boolean is accepted as an
 * alias for `"intro.skip"` during the transition.
 */

/** Generic mod-requested UI action id that skips the startup intro movie. */
export const UI_ACTION_INTRO_SKIP = "intro.skip";

/** Whether the packet requests skipping the startup intro movie. */
export function requestsIntroSkip(packet: any): boolean {
    if (!packet || typeof packet !== "object") {
        return false;
    }
    const actions = packet.uiActions && typeof packet.uiActions === "object" ? packet.uiActions : null;
    if (actions && actions[UI_ACTION_INTRO_SKIP] === true) {
        return true;
    }
    return packet.skipIntro === true;
}

/**
 * Apply the requested intro-skip behavior in the game page. Returns `true` when the request was
 * present and the game globals were reachable; all game behavior stays in this Base module.
 */
export function applyUiActions(host: any, packet: any): boolean {
    if (!requestsIntroSkip(packet)) {
        return false;
    }
    const w = window as any;
    const sim = w.simcity || null;
    if (!sim) {
        return false;
    }
    if (sim.cLauncher3D) {
        sim.cLauncher3D.mSkipIntroMovie = true;
    }
    if (sim.gSessionManager && typeof sim.gSessionManager.SetSkipMovie === "function") {
        sim.gSessionManager.SetSkipMovie(true);
    }
    if (!host.skipIntroPatched && sim.cCurtainUIHandler && sim.cCurtainUIHandler.prototype) {
        host.skipIntroPatched = true;
        const curtainProto = sim.cCurtainUIHandler.prototype;
        curtainProto.Show = function () {
            if (sim.cLauncher3D) { sim.cLauncher3D.mSkipIntroMovie = true; }
            if (sim.gSessionManager && typeof sim.gSessionManager.SetSkipMovie === "function") {
                sim.gSessionManager.SetSkipMovie(true);
            }
            if (typeof this.OnIntroMovieStop === "function") {
                this.OnIntroMovieStop();
            }
        };
        curtainProto.PlayIntroMovie = function () {
            this.mMoviePlaying = false;
            if (typeof this.DestroyListeners === "function") { this.DestroyListeners(); }
            if (typeof this.OnIntroMovieStop === "function") { this.OnIntroMovieStop(); }
        };
    }
    if (sim.gCurtainUIHandler && sim.gCurtainUIHandler.mMoviePlaying && typeof sim.gCurtainUIHandler.StopIntroMovie === "function") {
        sim.gCurtainUIHandler.StopIntroMovie();
    }
    return true;
}
