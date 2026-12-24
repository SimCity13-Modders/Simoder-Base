/**
 * Claim routing for unclaimed region boxes in the launcher region map.
 *
 * The retail map selector checks `creatorId == mUserID` before `isClaimed`. Every box in an
 * offline/custom region MetaData carries the local user as creator even when unclaimed, so an
 * unclaimed box opens the "my city" popup (PLAY) and never offers Claim. Playing it fails with
 * 102/10014, and a loaded unclaimed box leaves the region view without its city/player entry
 * (JSError + stuck loading). Route unclaimed selections to the unclaimed-city popup instead.
 *
 * The wrapper delegates to the retail selector after temporarily hiding only the "my city"
 * callback; retail keeps its own focus/coords preamble and falls through to the unclaimed
 * callback because an unclaimed box never takes the claimed/visit branch.
 */

/** Resolve the launcher's My Games UI handler from either supported owner path. */
export function resolveMyGamesHandler(sim: any): any {
    if (!sim) {
        return null;
    }
    return sim.gMyGamesUIHandler
        || (sim.cLauncher3D && sim.cLauncher3D.mPanels && sim.cLauncher3D.mPanels.MY_GAMES_PANEL && sim.cLauncher3D.mPanels.MY_GAMES_PANEL.uiHandler)
        || null;
}

/** Resolve one My Games tab, preferring the direct tab property and falling back to lookup helpers. */
export function resolveMyGamesTab(myGames: any, propName: string, tabKey: string): any {
    if (!myGames) {
        return null;
    }
    if (myGames[propName]) {
        return myGames[propName];
    }
    if (typeof myGames.GetTab === "function") {
        try {
            const tab = myGames.GetTab(tabKey);
            if (tab) {
                return tab;
            }
        } catch (_e) {}
    }
    return myGames.mTabs && myGames.mTabs[tabKey] ? myGames.mTabs[tabKey] : null;
}

const ROUTING_FLAG = "__simoderUnclaimedCityRouting";
/** Identifies this loaded bundle so a hot reload can replace an older wrapper on the prototype. */
const BUNDLE_TOKEN = {};

/** True when a region box is explicitly unclaimed (`false` or the retail string `"false"`). */
export function isUnclaimedCity(city: any): boolean {
    if (!city || typeof city !== "object") {
        return false;
    }
    return city.isClaimed === false || city.isClaimed === "false";
}

/**
 * Whether selecting `city` must open the unclaimed-city popup: the box is unclaimed, is not
 * broken/abandoned (those popups keep their retail priority), and the map exposes the unclaimed
 * selection callback.
 */
export function shouldRouteUnclaimedSelection(map: any, city: any): boolean {
    if (!map || !isUnclaimedCity(city) || typeof map.mOnCitySelect !== "function") {
        return false;
    }
    const isBroken = typeof map.IsBrokenCity === "function" && map.IsBrokenCity(city);
    const isAbandoned = typeof map.IsAbandonedCity === "function" && map.IsAbandonedCity(city);
    return !isBroken && !isAbandoned;
}

/** Call the retail selector with the own-city popup callback temporarily unavailable. */
function selectThroughRetailUnclaimedBranch(map: any, original: (city: any) => any, city: any): any {
    const hadOwn = Object.prototype.hasOwnProperty.call(map, "mOnCityDetails");
    const saved = map.mOnCityDetails;
    map.mOnCityDetails = undefined;
    try {
        return original.call(map, city);
    } finally {
        if (hadOwn) {
            map.mOnCityDetails = saved;
        } else {
            delete map.mOnCityDetails;
        }
    }
}

/**
 * Wrap `SelectCity` so unclaimed boxes bypass the creator-before-claim branch. Idempotent per
 * loaded bundle; a hot reload (`bundleToken`) replaces the previous wrapper while keeping the
 * original retail method underneath.
 */
export function installUnclaimedCitySelectionRouting(map: any, bundleToken?: object): boolean {
    if (!map || typeof map.SelectCity !== "function") {
        return false;
    }
    const token = bundleToken || BUNDLE_TOKEN;
    const target: any = map.constructor && map.constructor.prototype && map.constructor.prototype.SelectCity === map.SelectCity
        ? map.constructor.prototype
        : map;
    const existing = target[ROUTING_FLAG];
    if (existing && existing.bundle === token && existing.wrapper === target.SelectCity) {
        return false;
    }
    const original = existing && existing.wrapper === target.SelectCity ? existing.original : target.SelectCity;
    const wrapper = function (this: any, city: any) {
        if (shouldRouteUnclaimedSelection(this, city)) {
            return selectThroughRetailUnclaimedBranch(this, original, city);
        }
        return original.call(this, city);
    };
    target.SelectCity = wrapper;
    target[ROUTING_FLAG] = { bundle: token, original: original, wrapper: wrapper };
    return true;
}

/** Patch the region maps exposed by the launcher, if they already exist. */
export function installRegionMapClaimRouting(sim: any, bundleToken?: object): boolean {
    const myGames = resolveMyGamesHandler(sim);
    if (!myGames) {
        return false;
    }
    const tabs = [
        resolveMyGamesTab(myGames, "mContinueTab", "CONTINUE_TAB"),
        resolveMyGamesTab(myGames, "mCreateTab", "CREATE_TAB"),
    ];
    let installed = false;
    for (let i = 0; i < tabs.length; i += 1) {
        const map = tabs[i] && tabs[i].mOverviewMap;
        if (map && installUnclaimedCitySelectionRouting(map, bundleToken)) {
            installed = true;
        }
    }
    return installed;
}
