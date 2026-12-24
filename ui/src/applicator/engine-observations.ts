/** Allowlisted observations from the native game-to-EAWebKit bridge. */

const GAME_LOADED = 247678832;
const SIMULATION_BEAT = 237557144;
const REGION_UPDATED = 237568396;
const MAX_SAMPLES = 32;
const MAX_BEATS_PER_SAMPLE = 4096;

/** Transport observation with no raw engine arguments. */
type EngineObservation =
    { event: "game-loaded" } |
    { event: "region-updated" } |
    { event: "simulation-beats", count: number };

/** Record an allowed event ID after the original bridge handler returns. */
export function recordEngineObservation(host: any, id: unknown): void {
    if (id !== GAME_LOADED && id !== SIMULATION_BEAT && id !== REGION_UPDATED) { return; }
    const observations: EngineObservation[] = host.engineObservations || (host.engineObservations = []);
    const last = observations[observations.length - 1];
    if (id === SIMULATION_BEAT && last && last.event === "simulation-beats" && last.count < MAX_BEATS_PER_SAMPLE) {
        last.count += 1;
        return;
    }
    if (observations.length >= MAX_SAMPLES) { observations.shift(); }
    switch (id) {
    case GAME_LOADED: observations.push({ event: "game-loaded" }); break;
    case REGION_UPDATED: observations.push({ event: "region-updated" }); break;
    case SIMULATION_BEAT: observations.push({ event: "simulation-beats", count: 1 }); break;
    }
}

/** Transfer queued observations once to the Rust host. */
export function drainEngineObservations(host: any): EngineObservation[] {
    const observations = host.engineObservations || [];
    host.engineObservations = [];
    return observations;
}
