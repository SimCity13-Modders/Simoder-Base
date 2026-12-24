/**
 * Region view (`MY_GAMES_PANEL`) preview & region-tile anchoring for `region.actions`.
 * Keeps `region.actions` hidden when no region preview/grid is active.
 */

import { getUiManager } from "../scrui-adapter";
import {
    findRegionWindowRoot,
    hideRegionActions,
    mapCityUids,
    mapRootCandidate,
    mergeCityUids,
    pickRegionRoot,
    regionTemplateName,
    regionSlotPlacement,
    shouldShowRegionActions,
} from "./region-context";
import { resolveMyGamesHandler, resolveMyGamesTab } from "./region-map-claim";

/**
 * Live region identity from the game's map data, independent of any DOM preview in this view.
 *
 * Used when a sync tick lands in another EAWebKit document (for example the loading panel)
 * that has the game map data but no region preview root to position.
 */
export function findLiveRegionContext(): any | null {
    const sim = (window as any).simcity;
    if (!sim) {
        return null;
    }
    const myGames = resolveMyGamesHandler(sim);
    if (!myGames) {
        return null;
    }
    const tabs = [
        resolveMyGamesTab(myGames, "mContinueTab", "CONTINUE_TAB"),
        resolveMyGamesTab(myGames, "mCreateTab", "CREATE_TAB"),
    ];
    for (let i = 0; i < tabs.length; i += 1) {
        const tab = tabs[i];
        const map = tab && tab.mOverviewMap;
        const reg = map && map.mRegionData;
        if (!reg || !reg.id) {
            continue;
        }
        return {
            regionId: String(reg.id),
            regionName: String(reg.name || ""),
            sandbox: !!(reg.sandbox === true || reg.sandbox === "true"),
            templateName: regionTemplateName(reg),
            cityUids: mapCityUids(reg),
        };
    }
    return null;
}

export function findActiveRegionPreview(doc: Document): {
    rect: ClientRect;
    windowEl: any;
    regionId: string;
    regionName: string;
    sandbox: boolean;
    templateName: string | null;
    cityUids: { [boxId: string]: string };
    viewW: number;
    viewH: number;
} | null {
    const sim = (window as any).simcity;
    if (!sim) {
        return null;
    }
    const viewH = window.innerHeight || (doc.documentElement && doc.documentElement.clientHeight) || 720;
    const viewW = window.innerWidth || (doc.documentElement && doc.documentElement.clientWidth) || 1280;
    const myGames = resolveMyGamesHandler(sim);
    if (!myGames) {
        return null;
    }
    const mgr = getUiManager();
    const tabs = [
        resolveMyGamesTab(myGames, "mContinueTab", "CONTINUE_TAB"),
        resolveMyGamesTab(myGames, "mCreateTab", "CREATE_TAB"),
    ];
    for (let i = 0; i < tabs.length; i += 1) {
        const tab = tabs[i];
        if (!tab || !tab.mOverviewMap || !tab.mOverviewMap.mRegionData) {
            continue;
        }
        const mapCtrl = tab.mOverviewMap;
        const reg = mapCtrl.mRegionData;
        if (!reg.id) {
            continue;
        }
        let mapWin: any = null;
        if (i === 0 && mgr && typeof mgr.FindControlByID === "function") {
            mapWin = mgr.FindControlByID(237389748);
            if (mapWin && typeof mapWin.GetAbsoluteVisibility === "function" && !mapWin.GetAbsoluteVisibility()) {
                continue;
            }
        }
        // The launcher draws the region map inside a parent layout; the map controller has no
        // own root element and the legacy control 237586561 is a hidden template. Check every
        // known root (skipping controls explicitly marked hidden) and keep the first one whose
        // rect is the visible map frame. `regionDetails` is read once by positionRegionSlot.
        const candidates: any[] = [
            mapRootCandidate(mapCtrl.mParentLayout),
            mapRootCandidate(mapCtrl.mParentDivObj),
            mapRootCandidate(mapCtrl),
            mapCtrl.mRootLayout && mapRootCandidate(mapCtrl.mRootLayout),
            mapRootCandidate(mapCtrl.mParentControl),
        ];
        if (i === 0 && mgr && typeof mgr.FindControlByID === "function") {
            candidates.push(mapRootCandidate(mgr.FindControlByID(237586561)));
            if (mapWin) {
                candidates.push(mapRootCandidate(mapWin));
            }
        }
        const picked = pickRegionRoot(candidates, viewW, viewH);
        if (!picked) {
            continue;
        }
        return {
            rect: picked.rect,
            windowEl: findRegionWindowRoot(picked.root, viewW, viewH),
            regionId: String(reg.id),
            regionName: String(reg.name || ""),
            sandbox: !!(reg.sandbox === true || reg.sandbox === "true"),
            templateName: regionTemplateName(reg),
            cityUids: mapCityUids(reg),
            viewW,
            viewH,
        };
    }
    return null;
}

export function clearRegionTileButtons(doc: Document): void {
    if (!doc.querySelectorAll) {
        return;
    }
    const stale = doc.querySelectorAll("[data-simoder-slot='region.tile.btn']");
    for (let i = 0; i < stale.length; i += 1) {
        if (stale[i].parentNode) {
            stale[i].parentNode!.removeChild(stale[i]);
        }
    }
}

export function syncRegionTileButtons(host: any, doc: Document, container: HTMLElement): void {
    const sim = (window as any).simcity;
    if (!sim || !container || !container.querySelector) {
        clearRegionTileButtons(doc);
        return;
    }
    const mgr = getUiManager();
    const gridWin = mgr && typeof mgr.FindControlByID === "function" ? mgr.FindControlByID(237389708) : null;
    const gridVisible = gridWin && (typeof gridWin.GetAbsoluteVisibility === "function" ? !!gridWin.GetAbsoluteVisibility() : gridWin.mIsVisible === true);
    const myGames = resolveMyGamesHandler(sim);
    const contTab = resolveMyGamesTab(myGames, "mContinueTab", "CONTINUE_TAB");
    const cacheRegs =
        sim.cLauncher3D && sim.cLauncher3D.mDataCache && sim.cLauncher3D.mDataCache.mUserRegions && sim.cLauncher3D.mDataCache.mUserRegions.regions
            ? sim.cLauncher3D.mDataCache.mUserRegions.regions
            : null;
    if (!gridVisible || !contTab || !contTab.mRegionList || !cacheRegs || !cacheRegs.length) {
        clearRegionTileButtons(doc);
        return;
    }

    const triggerBtn = container.querySelector(".simoder-btn");
    const wrapper = container.querySelector("[data-simoder-patch]");
    if (!wrapper) {
        clearRegionTileButtons(doc);
        return;
    }
    const patchId = wrapper.getAttribute("data-simoder-patch")!;
    const emit = eventsForGeneration(Number(wrapper.getAttribute("data-simoder-generation")));
    const labelText = (triggerBtn && triggerBtn.textContent ? String(triggerBtn.textContent).replace(/^\s+|\s+$/g, "") : "") || "Mods";

    const mountedIds: { [id: string]: boolean } = {};
    for (let idx = 0; idx < cacheRegs.length && idx < contTab.mRegionList.length; idx += 1) {
        const tile = contTab.mRegionList[idx];
        const reg = cacheRegs[idx];
        if (!tile || !reg || !reg.id || typeof tile.FindControlByID !== "function") {
            continue;
        }
        const imgCtrl = tile.FindControlByID(236791249);
        const hostEl = imgCtrl && imgCtrl.mRootElement ? imgCtrl.mRootElement : tile.mRootElement;
        if (!hostEl) {
            continue;
        }
        const btnId = "simoder-region-tile-btn-" + String(reg.id);
        mountedIds[btnId] = true;
        let tileBtn = doc.getElementById(btnId) as HTMLButtonElement | null;
        if (!tileBtn || tileBtn.parentNode !== hostEl) {
            if (tileBtn && tileBtn.parentNode) {
                tileBtn.parentNode.removeChild(tileBtn);
            }
            tileBtn = doc.createElement("button") as HTMLButtonElement;
            tileBtn.type = "button";
            tileBtn.id = btnId;
            tileBtn.className = "simoder-region-tile-btn";
            tileBtn.setAttribute("data-simoder-slot", "region.tile.btn");
            hostEl.appendChild(tileBtn);
        }
        if (tileBtn.textContent !== labelText) {
            tileBtn.textContent = labelText;
        }
        const ctxPayload = JSON.stringify({
            regionId: String(reg.id),
            regionName: String(reg.name || ""),
            sandbox: !!(reg.sandbox === true || reg.sandbox === "true"),
        });
        tileBtn.onclick = (function (payload: string, pId: string) {
            return function (e: any) {
                if (e && e.stopPropagation) {
                    e.stopPropagation();
                }
                if (e) {
                    e.cancelBubble = true;
                }
                emit(host, pId, "open_region_mods", "mods_region_trigger_btn", payload);
            };
        })(ctxPayload, patchId);
    }

    if (doc.querySelectorAll) {
        const allTileBtns = doc.querySelectorAll("[data-simoder-slot='region.tile.btn']");
        for (let idx = 0; idx < allTileBtns.length; idx += 1) {
            const el = allTileBtns[idx] as HTMLElement;
            if (!mountedIds[el.id] && el.parentNode) {
                el.parentNode.removeChild(el);
            }
        }
    }
}

/** Box id -> city slot (`uid`) map of the region whose details were fetched. */
interface RegionDetails {
    templateName: string | null;
    cityUids: { [boxId: string]: string };
}

/**
 * Region template name and box -> city slot map from the same `RequestGameData` channel the
 * DevTool uses.
 *
 * `GetRegionDetails/<regionId>` repeats the canonical template key on the region root
 * (`template.name` / `templateName` / `regionTemplateName`) and on `boxes[0]`; display names
 * such as `template.localizedName` or the region's own `name` are never template keys.
 * `boxes[].id` is the box the player selects and `boxes[].uid` is the city slot whose save
 * directory (`<regionId>/<cityUid>/`) Simoder adopts an environment from.
 */
function regionDetails(regionId: string): RegionDetails | null {
    try {
        const sim = (window as any).simcity;
        const client = sim && sim.Client;
        if (!client || typeof client.RequestGameData !== "function") { return null; }
        const details = client.RequestGameData("GetRegionDetails/" + regionId);
        if (!details) { return null; }
        const firstBox = details.boxes && details.boxes.length > 0 ? details.boxes[0] : null;
        return {
            templateName: regionTemplateName(details) || regionTemplateName(firstBox),
            cityUids: mapCityUids(details),
        };
    } catch (_e) {
        return null;
    }
}

/**
 * Read one `gSessionManager` target from the game page.
 *
 * `mRegionTarget` and `mBoxTarget` are strings set when the player picks a region or a city in it.
 * `"0"` means "nothing selected yet" and is reported as absent, as is an empty string or a
 * missing session manager.
 */
function sessionTarget(name: string): string | null {
    try {
        const sim = (window as any).simcity;
        const manager = sim && sim.gSessionManager;
        const value = manager ? manager[name] : null;
        if (typeof value !== "string") { return null; }
        const trimmed = value.replace(/^\s+|\s+$/g, "");
        return trimmed === "" || trimmed === "0" ? null : trimmed;
    } catch (_e) {
        return null;
    }
}

/**
 * City slot (`uid`) of the city the player is entering, or `null` while it is unknown.
 *
 * The selection is only trusted when `mRegionTarget` still names the region whose `boxes[]`
 * produced the cached map; a different region's boxes cannot identify this region's city. The
 * lookup is therefore absent — not guessed — before the player picks a city, when the region
 * details never loaded, and while the session still reports `"0"`.
 */
export function resolveActiveCityUid(context: any): string | null {
    if (!context || !context.cityUids) { return null; }
    const regionTarget = sessionTarget("mRegionTarget");
    const boxTarget = sessionTarget("mBoxTarget");
    if (!regionTarget || !boxTarget || regionTarget !== String(context.regionId)) { return null; }
    const uid = context.cityUids[boxTarget];
    return typeof uid === "string" && uid !== "" ? uid : null;
}

export function positionRegionSlot(host: any, doc: Document, container: HTMLElement, viewName?: string): void {
    if (viewName && !shouldShowRegionActions(viewName)) {
        container.style.display = "none";
        hideRegionActions(doc);
        return;
    }
    syncRegionTileButtons(host, doc, container);
    const preview = findActiveRegionPreview(doc);
    if (!preview) {
        // Keep the last known region context: the city list is not always rendered as a region
        // preview, and dropping the context would make Simoder forget which region the player is
        // entering — the template name and the selected box's city slot are what it uses to
        // resolve a city environment.
        container.style.display = "none";
        return;
    }
    const details = regionDetails(preview.regionId);
    const previous = host.activeRegionContext;
    const sameRegion = !!(previous && previous.regionId === preview.regionId);
    const cityUids = mergeCityUids(
        sameRegion ? previous.cityUids : null,
        details ? details.cityUids : null,
        preview.cityUids,
    );
    const templateName =
        (details ? details.templateName : null) ||
        preview.templateName ||
        (sameRegion && previous.templateName ? previous.templateName : null);
    host.activeRegionContext = {
        regionId: preview.regionId,
        regionName: preview.regionName,
        sandbox: preview.sandbox,
        templateName: templateName || null,
        cityUids: cityUids,
    };
    container.style.display = "block";
    if (preview.windowEl) {
        if (container.parentNode !== preview.windowEl) {
            preview.windowEl.appendChild(container);
        }
        const wr = preview.windowEl.getBoundingClientRect();
        const pos = regionSlotPlacement(preview.rect, wr);
        container.style.position = "absolute";
        container.style.left = pos.left + "px";
        container.style.top = pos.top + "px";
        container.style.right = "auto";
        container.style.bottom = "auto";
        container.style.zIndex = "20";
    } else {
        if (container.parentNode !== doc.body) {
            doc.body.appendChild(container);
        }
        container.style.position = "fixed";
        container.style.left = Math.round(preview.rect.right - 138) + "px";
        container.style.top = Math.round(preview.rect.bottom - 38) + "px";
        container.style.right = "auto";
        container.style.bottom = "auto";
        container.style.zIndex = "99982";
    }
}
import { eventsForGeneration } from "../patch-events";
