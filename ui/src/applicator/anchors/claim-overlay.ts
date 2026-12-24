/**
 * Claim City row composition and overlay application.
 *
 * The host publishes only raw validated claim data (template/region/city locale keys, deposit
 * ratings, transport access and ADR-0004 icon footprint) in the UI sync packet's `claimOverlay`
 * field. This module owns the presentation semantics: locale references, the retail Claim City
 * row shape, the loading-image name, the merge into `simcity.kRegionalDefaultCityInfo` (retail
 * rows are never overwritten), and the `mCityDefaultData` repair the launcher relies on.
 */

/** One city row of raw host-published claim data. */
export interface ClaimCityData {
    cityUid: number;
    nameKey: string;
    descriptionKey: string;
    ratings: { coal: number; ore: number; oil: number; water: number };
    access: { rail: boolean; shipping: boolean };
    iconWidthFraction: number;
    iconHeightFraction: number;
    cityExtentMeters: number;
}

/** One template row of raw host-published claim data. */
export interface ClaimTemplateData {
    template: string;
    regionNameKey: string;
    regionDescriptionKey: string;
    cities: ClaimCityData[];
}

/** Host-published claim overlay payload from the UI sync packet. */
export interface ClaimOverlayPayload {
    templates: ClaimTemplateData[];
}

/** Bounded result reported back to the host for logging. */
export interface ClaimOverlayStatus {
    status: "applied" | "registry-missing" | "error";
    templates: number;
    cities: number;
    message?: string;
}

/** Retail range of a claim-card deposit rating. */
export const RETAIL_MAX_CLAIM_RATING = 3;

/** Marker stamped on rows this overlay injected so a re-injection may refresh its own row. */
export const CLAIM_RATING_MARKER = "__simoderClaimRatings";

/**
 * Multiply a 32-bit value by the FNV-1 prime (`0x01000193`) modulo 2^32 without `Math.imul`.
 * EAWebKit's ES5 engine does not provide `Math.imul`; the 16-bit split keeps every intermediate
 * exact in IEEE-754 doubles.
 */
function fnv1Multiply(hash: number): number {
    const lo = hash & 0xffff;
    const hi = (hash >>> 16) & 0xffff;
    const product = lo * 0x0193;
    const high = (lo * 0x0100 + hi * 0x0193 + Math.floor(product / 0x10000)) & 0xffff;
    return ((high * 0x10000) + (product & 0xffff)) >>> 0;
}

/**
 * 32-bit GlassBox FNV-1 hash (multiply then XOR over ASCII-lowercased bytes), matching the retail
 * locale-table hash used by `scrui.ParseLocaleString`.
 */
export function fnv1NameHash(name: string): number {
    let hash = 0x811c9dc5;
    const lower = String(name).toLowerCase();
    for (let i = 0; i < lower.length; i += 1) {
        const code = lower.charCodeAt(i);
        const byte = code < 128 ? code : 0;
        hash = (fnv1Multiply(hash) ^ byte) >>> 0;
    }
    return hash >>> 0;
}

/** Locale reference the retail UI resolves through `scrui.ParseLocaleString`. */
export function localeReference(template: string, key: string): string {
    let hex = fnv1NameHash(key).toString(16);
    while (hex.length < 8) { hex = "0" + hex; }
    return template + ".json!0x" + hex;
}

/** Complete PNG file name the loading screen loads for a custom template. */
export function regionLoadingImage(template: string): string {
    return template + "_LoadingBackDrop.png";
}

function ratingText(value: number): string {
    const bounded = Math.min(Math.max(Math.floor(Number(value) || 0), 0), RETAIL_MAX_CLAIM_RATING);
    return String(bounded);
}

/** Retail registry boolean spelling (`"true"` / `"false"`). */
function boolText(value: boolean): string {
    return value ? "true" : "false";
}

/** The `cities` object entry for one raw city row. */
export function buildCityEntry(template: string, city: ClaimCityData): any {
    return {
        cityName: localeReference(template, city.nameKey),
        cityDescription: localeReference(template, city.descriptionKey),
        percentageBuildable: "0",
        residentialDesirability: "0",
        wind: "0",
        water: ratingText(city.ratings.water),
        coal: ratingText(city.ratings.coal),
        rawOre: ratingText(city.ratings.ore),
        crudeOil: ratingText(city.ratings.oil),
        tornadoes: "0",
        earthquakes: "0",
        rail: boolText(!!city.access.rail),
        shipping: boolText(!!city.access.shipping),
        resources: [],
    };
}

/** The `kRegionalDefaultCityInfo[template]` object entry for one template row. */
export function buildTemplateEntry(template: ClaimTemplateData): any {
    const cities: any = {};
    for (let i = 0; i < template.cities.length; i += 1) {
        const city = template.cities[i];
        cities[String(city.cityUid)] = buildCityEntry(template.template, city);
    }
    return {
        __simoderClaimRatings: 1,
        Enabled: 1,
        regionName: localeReference(template.template, template.regionNameKey),
        regionDescription: localeReference(template.template, template.regionDescriptionKey),
        regionLoadingImage: regionLoadingImage(template.template),
        labels: {},
        cities: cities,
    };
}

/** Total city rows in a payload. */
export function claimCityCount(payload: ClaimOverlayPayload): number {
    let count = 0;
    for (let i = 0; i < payload.templates.length; i += 1) {
        count += payload.templates[i].cities.length;
    }
    return count;
}

/**
 * Apply raw claim data to the active view and return a bounded status for host logging.
 *
 * Missing `simcity.kRegionalDefaultCityInfo` returns `registry-missing` without throwing; retail
 * rows are never overwritten (only absent or marker-stamped rows are written); a missing/empty
 * payload returns `null` (no-op, quiet).
 */
export function applyClaimOverlay(sim: any, payload: ClaimOverlayPayload | null | undefined): ClaimOverlayStatus | null {
    if (!payload || !payload.templates || payload.templates.length === 0) {
        return null;
    }
    if (!sim || typeof sim !== "object" || typeof sim.kRegionalDefaultCityInfo !== "object" || sim.kRegionalDefaultCityInfo === null) {
        return { status: "registry-missing", templates: 0, cities: 0 };
    }
    try {
        const registry: any = sim.kRegionalDefaultCityInfo;
        const entries: any = {};
        const names: string[] = [];
        for (let i = 0; i < payload.templates.length; i += 1) {
            const template = payload.templates[i];
            if (!template || !template.template) {
                continue;
            }
            entries[template.template] = buildTemplateEntry(template);
            names.push(template.template);
        }
        for (let i = 0; i < names.length; i += 1) {
            const name = names[i];
            const existing = Object.prototype.hasOwnProperty.call(registry, name) ? registry[name] : null;
            if (!Object.prototype.hasOwnProperty.call(registry, name)
                || (existing && existing[CLAIM_RATING_MARKER] === 1)) {
                registry[name] = entries[name];
            }
        }
        const handler = sim.gGlobalUIHandler && sim.gGlobalUIHandler.mRegionViewUIHandler;
        if (handler && handler.mRegionData && !handler.mRegionData.mCityDefaultData) {
            const regionData = handler.mRegionData;
            const row = regionData.mRegionTypeName ? registry[regionData.mRegionTypeName] : null;
            if (row) {
                regionData.mCityDefaultData = row;
            }
        }
        return { status: "applied", templates: names.length, cities: claimCityCount(payload) };
    } catch (err: any) {
        return {
            status: "error",
            templates: 0,
            cities: 0,
            message: String((err && err.message) || err).slice(0, 160),
        };
    }
}