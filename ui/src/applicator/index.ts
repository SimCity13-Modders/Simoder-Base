/// <reference path="./css.d.ts" />
/**
 * Modular strict-ES5 entry point for the EAWebKit DOM patch applicator.
 */

import stylesCss from "./styles.css";
import { installEngineObservationHook, installTelemetryHooks } from "./bridge-telemetry";
import { drainEngineObservations } from "./engine-observations";
import { getLoadingStatusOwner, observeCityReadiness, observeCurrentViews } from "./phase-observer";
import { attachModalSentinel, getUiManager, installCameraInputGuard } from "./scrui-adapter";
import { applyModifyProps, resolvePatchTarget } from "./anchors/control-target";
import { positionLauncherSlot } from "./anchors/launcher";
import { positionAfterText } from "./anchors/native-anchor";
import { clearRegionTileButtons, findLiveRegionContext, positionRegionSlot, resolveActiveCityUid } from "./anchors/region-view";
import { forgetRememberedRegionContext, hideRegionActions, rememberRegionContext, resolveReportedRegionContext, shouldClearRegionContext } from "./anchors/region-context";
import { installRegionMapClaimRouting } from "./anchors/region-map-claim";
import { applyClaimOverlay } from "./anchors/claim-overlay";
import { applyUiActions } from "./ui-actions";
import { nativeTabMinWidth, nativeTabWidths } from "./reconciler/native-tab-sizing";
import { renderDeclarativeNode } from "./reconciler/widgets";
import { restoreLivePatches, syncScruiPatches } from "./reconciler/scrui-patcher";
import { isNativeChromePatch } from "./anchors/scrui-target";
import type { ScruiPatchDescriptor } from "./anchors/scrui-target";
import { positionLoadingStatus, renderLoadingStatus, traceLoadingSurface } from "./loading-status";
import { eventsForGeneration } from "./patch-events";
import { applyUiLimits, uiLimitsTelemetry } from "./limits";
import { releaseMountLayouts } from "./reconciler/native-layout-registry";
import { preserveSplitDrawerScroll } from "./reconciler/split-stage";
import { closeCustomComboPortal, syncCustomLayouts } from "./custom/index";
import { composeGameCss, composeRawGameLayouts, defaultAppWindowAssetsRequest, defaultLauncherAssetsRequest } from "./game-assets/index";
import type { GameAssetsRequest, RawGameCssBundle } from "./game-assets/index";

function ensureStyles(doc: Document): void {
    const existing = doc.getElementById("simoder-ui-styles");
    if (existing) {
        if (existing.textContent !== stylesCss) {
            existing.textContent = stylesCss;
        }
        return;
    }
    const style = doc.createElement("style");
    style.id = "simoder-ui-styles";
    style.textContent = stylesCss;
    (doc.head || doc.body).appendChild(style);
}

function ensureGameStylesFallback(doc: Document, gameCss: string): boolean {
    if (!gameCss) {
        return false;
    }
    const existing = doc.getElementById("simoder-game-css-fallback");
    if (existing) {
        if (existing.textContent !== gameCss) {
            existing.textContent = gameCss;
            return true;
        }
        return false;
    }
    const style = doc.createElement("style");
    style.id = "simoder-game-css-fallback";
    style.textContent = gameCss;
    (doc.head || doc.body).appendChild(style);
    return true;
}


function isAppWindowContext(): boolean {
    return typeof window !== "undefined" && !!(window as any).__simoderAppWindowId;
}

/** Fetch raw CSS/font payload from the AppWindow host raw-asset endpoint (same-origin XHR). */
function fetchRawGameAssets(request: GameAssetsRequest): RawGameCssBundle | null {
    if (typeof XMLHttpRequest === "undefined") { return null; }
    const sheets: string[] = [];
    for (let i = 0; i < request.stylesheets.length; i += 1) {
        let hex = request.stylesheets[i].toString(16).toUpperCase();
        while (hex.length < 8) { hex = "0" + hex; }
        sheets.push(hex);
    }
    let url = "/game/raw/assets.json?mode=" + request.mode + "&stylesheets=" + sheets.join(",");
    if (request.fonts) { url += "&fonts=1"; }
    try {
        const xhr = new XMLHttpRequest();
        xhr.open("GET", url, false);
        xhr.send(null);
        if (xhr.status !== 200 || !xhr.responseText) { return null; }
        return JSON.parse(xhr.responseText);
    } catch (_e) {
        return null;
    }
}

/** Resolve the raw asset request Base must ask the host for, if any. */
function assetRequestFor(host: any, doc: Document, request: GameAssetsRequest | null): GameAssetsRequest | null {
    if (request) { return request; }
    if (hasNativeGameStyles(doc)) { return null; }
    return isAppWindowContext() ? defaultAppWindowAssetsRequest() : defaultLauncherAssetsRequest();
}

function hasNativeGameStyles(doc: Document): boolean {
    if (doc.getElementById("simoder-game-css-fallback")) {
        return true;
    }
    const sheets = (doc as any).styleSheets;
    if (sheets && sheets.length) {
        for (let i = 0; i < sheets.length; i += 1) {
            try {
                const rules = sheets[i].cssRules || sheets[i].rules;
                if (!rules) { continue; }
                for (let j = 0; j < Math.min(rules.length, 16); j += 1) {
                    const sel = rules[j] && rules[j].selectorText;
                    if (sel === ".windowStyles" || sel === ".Panel_Background") {
                        return true;
                    }
                }
            } catch (_e) {}
        }
    }
    return false;
}

function slotClassFor(viewName: string, slotName: string): string {
    if (slotName === "window.root") { return "simoder-app-window-slot"; }
    if (slotName === "modal.overlay") { return "simoder-modal-slot"; }
    if (slotName === "region.actions") { return "simoder-slot-region"; }
    if (slotName === "loading.status") { return "simoder-slot-loading"; }
    if (slotName === "hud.top") { return "simoder-slot-hud-top"; }
    if (slotName === "hud.dock") { return "simoder-slot-hud-dock"; }
    if (slotName === "hud.windows") { return "simoder-slot-hud-windows"; }
    if (viewName === "launcher.menu") { return "simoder-slot-launcher"; }
    if (viewName === "main.menu") { return "simoder-slot-hub"; }
    return "simoder-slot-ingame";
}

function positionSlotContainer(host: any, doc: Document, container: HTMLElement, viewName: string, slotName: string): void {
    if (!container || !container.style) {
        return;
    }
    if (slotName === "region.actions") {
        positionRegionSlot(host, doc, container, viewName);
        return;
    }
    if (slotName !== "menu.actions") {
        return;
    }
    if (viewName === "launcher.menu") {
        let anchored = false;
        const manager = getUiManager();
        for (let i = 0; i < container.children.length; i += 1) {
            const wrapper: any = container.children[i];
            const spec = wrapper.__nativeAnchor;
            const target = spec && manager && manager.FindControlByID(spec.target);
            const panel = target && target.mParentControl && target.mParentControl.mRootElement;
            const text = target && target.mTextElement;
            if (!panel || !text || !text.getBoundingClientRect || !panel.getBoundingClientRect) { continue; }
            if (container.parentNode !== panel) { panel.appendChild(container); }
            const bounds = panel.getBoundingClientRect();
            const label = text.getBoundingClientRect();
            const textWidth = typeof target.GetTextWidth === "function" ? target.GetTextWidth() : label.width;
            const itemWidth = wrapper.offsetWidth;
            const itemHeight = wrapper.offsetHeight;
            const pos = positionAfterText(bounds.width, bounds.height, label.left - bounds.left,
                label.top - bounds.top, textWidth, label.height, itemWidth, itemHeight, spec.gap);
            container.style.position = "absolute";
            container.style.left = pos.x + "px";
            container.style.top = pos.y + "px";
            container.style.bottom = "auto";
            container.style.right = "auto";
            container.style.zIndex = "5";
            anchored = true;
            break;
        }
        if (!anchored) { positionLauncherSlot(doc, container); }
        // @summary Keep the game's hit-test coordinates aligned with the slot.
        for (let i = 0; i < container.children.length; i += 1) {
            const wrapper: any = container.children[i];
            const control = wrapper.__nativeControl;
            const root = control && control.mParentControl && control.mParentControl.mRootElement;
            if (root && root.getBoundingClientRect && wrapper.getBoundingClientRect) {
                container.style.pointerEvents = "none";
                const a = wrapper.getBoundingClientRect();
                const b = root.getBoundingClientRect();
                control.SetPosition(Math.round(a.left - b.left), Math.round(a.top - b.top), control.mWidth, control.mHeight);
            }
        }
    }
}

/** @summary Synchronize native modal control hit testing with its current DOM position. */
function syncNativeModalControls(host: any): void {
    const controls = host.nativeLayoutControls || [];
    for (let i = 0; i < controls.length; i += 1) {
        const control = controls[i];
        const wrap = control && control.__simoderModalWrapper;
        const parent = control && control.mParentControl && control.mParentControl.mRootElement;
        if (!wrap || !wrap.parentNode || !parent || !wrap.getBoundingClientRect || !parent.getBoundingClientRect) { continue; }
        const b = parent.getBoundingClientRect();
        if (control.__simoderTabLabel && wrap.parentNode && (wrap.parentNode as any).__simoderTabsSizedWidth !== (wrap.parentNode as HTMLElement).clientWidth) {
            const row: any = wrap.parentNode;
            const canvas = wrap.ownerDocument.createElement("canvas");
            const context = canvas.getContext && canvas.getContext("2d");
            if (context && window.getComputedStyle && row.clientWidth > 0) {
                const available = row.clientWidth;
                const sizes: any[] = [];
                const minimums: number[] = [];
                for (let j = 0; j < row.children.length; j += 1) {
                    const item: any = row.children[j];
                    const tab = item.__nativeControl;
                    const textControl = tab && tab.__simoderTabText;
                    const label = textControl && textControl.mTextElement;
                    if (!tab || !label) { continue; }
                    const style = window.getComputedStyle(label, null);
                    context.font = [style.fontStyle || "normal", style.fontWeight || "normal", style.fontSize || "12px", style.fontFamily || "sans-serif"].join(" ");
                    const measuredText = style.textTransform === "uppercase" ? tab.__simoderTabLabel.toUpperCase()
                        : style.textTransform === "lowercase" ? tab.__simoderTabLabel.toLowerCase() : tab.__simoderTabLabel;
                    const measuredWidth = context.measureText(measuredText).width;
                    const minimum = nativeTabMinWidth(measuredWidth, available);
                    minimums.push(minimum);
                    sizes.push({ item: item, tab: tab, text: textControl, width: measuredWidth, minimum: minimum });
                }
                const widths = nativeTabWidths(minimums, available);
                for (let j = 0; j < sizes.length; j += 1) {
                    const entry = sizes[j];
                    entry.item.style.width = widths[j] + "px";
                    entry.item.style.minWidth = entry.minimum + "px";
                    if (typeof entry.text.SetTextOverflowEllipsis === "function") { entry.text.SetTextOverflowEllipsis(entry.width + 20 > available); }
                    if (entry.width + 20 > available) { entry.tab.mRootElement.setAttribute("title", entry.tab.__simoderTabLabel); }
                    else { entry.tab.mRootElement.removeAttribute("title"); }
                }
                row.__simoderTabsSizedWidth = available;
            }
        }
        // @summary Measure after the row has been sized so the first tab uses its final width immediately.
        const a = wrap.getBoundingClientRect();
        const scale = control.__simoderScale || 1;
        control.SetPosition(Math.round(a.left - b.left), Math.round(a.top - b.top), control.__simoderFillWidth ? Math.round(a.width / scale) : control.mWidth, control.__simoderFillHeight ? Math.round(a.height / scale) : control.mHeight);
        control.mRootElement.style.left = "0px";
        control.mRootElement.style.top = "0px";
    }
}

function ensureSlotContainer(host: any, doc: Document, viewName: string, slotName: string): HTMLElement {
    const slotDomId = "simoder-slot-" + viewName.replace(/[^a-zA-Z0-9_-]/g, "_") + "-" + slotName.replace(/[^a-zA-Z0-9_-]/g, "_");
    const existing = doc.getElementById(slotDomId);
    if (existing) {
        positionSlotContainer(host, doc, existing, viewName, slotName);
        return existing;
    }
    const container = doc.createElement("div");
    container.id = slotDomId;
    container.setAttribute("data-simoder-slot", slotName);
    container.setAttribute("data-simoder-view", viewName);
    container.className = slotClassFor(viewName, slotName);
    if (slotName === "modal.overlay") {
        attachModalSentinel(container);
        const stopModalMouseProp = function (e: any): void {
            if (e && e.stopPropagation) { e.stopPropagation(); }
            if (e) { e.cancelBubble = true; }
        };
        (container as any).onmousedown = stopModalMouseProp;
        (container as any).onmouseup = stopModalMouseProp;
        (container as any).onmousemove = stopModalMouseProp;
        (container as any).oncontextmenu = stopModalMouseProp;
        (container as any).onmousewheel = stopModalMouseProp;
        container.onclick = function (e: any) {
            const tgt = e ? (e.target || e.srcElement) : null;
            if (tgt === container && host.activeModalClose) {
                host.activeModalClose.emit(host, host.activeModalClose.patchId, host.activeModalClose.action, "modal_backdrop_close", null);
            }
        };
    }
    doc.body.appendChild(container);
    positionSlotContainer(host, doc, container, viewName, slotName);
    return container;
}

function fitModalScrollPanels(host: any, doc: Document): void {
    if (!doc.querySelectorAll) { return; }
    const bodies = doc.querySelectorAll(".simoder-modal-body");
    for (let bi = 0; bi < bodies.length; bi += 1) {
        const bodyEl = bodies[bi] as HTMLElement;
        if (!bodyEl || typeof bodyEl.getBoundingClientRect !== "function" || !bodyEl.querySelectorAll) { continue; }
        const bodyRect = bodyEl.getBoundingClientRect();
        if (!bodyRect || bodyRect.height <= 0) { continue; }
        const scrolls = bodyEl.querySelectorAll(".simoder-panel-scroll");
        for (let si = 0; si < scrolls.length; si += 1) {
            const scrollEl = scrolls[si] as HTMLElement;
            if (!scrollEl || typeof scrollEl.getBoundingClientRect !== "function") { continue; }
            const sr = scrollEl.getBoundingClientRect();
            if (!sr || sr.width <= 0) { continue; }
            let avail = Math.floor(bodyRect.bottom - sr.top - 12);
            if (avail < 80) { avail = 80; }
            scrollEl.style.maxHeight = avail + "px";
        }
    }
    host.lastModalFitH = window.innerHeight || 0;
}

export default function applyPatch(rawPacket: string): string {
    try {
        const packet = JSON.parse(rawPacket);
        if (!window || !window.document) {
            return JSON.stringify({ ok: false, error: "DOM document unavailable" });
        }
        const doc = window.document;
        const w = window as any;
        if (!w.__simoderUiHost) {
            w.__simoderUiHost = {
                revision: -1,
                reloadGen: -1,
                lastPhase: "",
                currentPhase: "",
                events: [],
                consoleLogs: [],
                activeModalClose: null,
                activeRegionContext: null,
                escBound: false,
                simoderProbing: false,
            };
        }
        const host = w.__simoderUiHost;
        applyUiLimits(host, packet);
        host.consoleLogs = host.consoleLogs || [];
        // Generic page-side hook for the host QA transport: the host forwards a requested
        // action id without interpreting it; Base owns the action semantics (for example
        // `intro.skip`). The hook is idempotent and refreshed on every sync.
        w.__simoderBaseUiAction = function (actionId: any, enabled: any) {
            const actions: any = {};
            actions[String(actionId)] = enabled === true;
            return applyUiActions(host, { uiActions: actions });
        };
        const obs = observeCurrentViews(host);
        // The calling document's phase, read by action payload selection (region-context.ts).
        host.currentPhase = obs.phase;
        if (obs.phase !== "main.menu") {
            // The region actions slot lives inside the region window; hide it as soon as the
            // game leaves the menu so it cannot leak over the loading screen.
            hideRegionActions(doc);
        }
        // The remembered copy may still feed reported region context in `ingame.options`;
        // `open_region_mods` action values ignore it outside `main.menu`/`loading` (region-context.ts).
        if (obs.phase !== "main.menu" && obs.phase !== "loading" && obs.phase !== "ingame.options" && obs.phase.indexOf("ingame.") !== 0) {
            forgetRememberedRegionContext();
        }
        if (packet.op === "observe") {
            const observedContext = resolveReportedRegionContext(host, obs.phase, findLiveRegionContext);
            if (observedContext && (obs.phase === "main.menu" || obs.phase === "loading")) {
                rememberRegionContext(observedContext);
            }
            syncCustomLayouts(host, doc);
            syncNativeModalControls(host);
            return JSON.stringify({
                ok: true,
                observation: obs,
                events: [],
                consoleLogs: [],
                activeRegionId: (observedContext && observedContext.regionId) ? String(observedContext.regionId) : null,
                activeRegionTemplate: (observedContext && observedContext.templateName) ? String(observedContext.templateName) : null,
                activeCityUid: resolveActiveCityUid(observedContext),
                needsGameCss: !hasNativeGameStyles(doc),
                gameAssetsRequestV1: assetRequestFor(host, doc, null),
            });
        }
        if (!doc.body) {
            return JSON.stringify({ ok: false, error: "document.body unavailable" });
        }
        installTelemetryHooks(host);
        installCameraInputGuard();
        if (!host.customResizeBound && typeof window.addEventListener === "function") {
            host.customResizeBound = true;
            window.addEventListener("resize", function () {
                syncCustomLayouts(host, doc);
                positionLoadingStatus(doc);
            }, false);
        }
        installEngineObservationHook(host, getUiManager());

        let gameLayoutsChanged = false;
        if (packet.op === "sync") {
            let layouts: any = {};
            if (packet.gameLayoutsRaw && typeof packet.gameLayoutsRaw === "object") {
                layouts = composeRawGameLayouts(packet.gameLayoutsRaw);
            } else if (packet.gameLayouts && typeof packet.gameLayouts === "object") {
                layouts = packet.gameLayouts;
            }
            const layoutFingerprint = JSON.stringify(layouts);
            gameLayoutsChanged = host.gameLayoutFingerprint !== layoutFingerprint;
            host.gameLayoutFingerprint = layoutFingerprint;
            host.gameLayouts = layouts;
        }
        let gameCssChanged = false;
        let assetsRequest: GameAssetsRequest | null = null;
        const rawCss: RawGameCssBundle | null = packet.gameCssRaw && typeof packet.gameCssRaw === "object" ? packet.gameCssRaw : null;
        if (rawCss) {
            const composed = composeGameCss(rawCss);
            const pending = host.pendingGameAssetRequest as GameAssetsRequest | null;
            const sameAsPending = !!pending && composed.missingAssets.length > 0 && pending.assets.join("|") === composed.missingAssets.join("|");
            if (composed.missingAssets.length === 0 || sameAsPending) {
                host.pendingGameAssetRequest = null;
                if (composed.css) {
                    gameCssChanged = ensureGameStylesFallback(doc, composed.css);
                }
            } else {
                assetsRequest = { stylesheets: [], fonts: false, assets: composed.missingAssets.slice(), mode: "inline" };
                host.pendingGameAssetRequest = assetsRequest;
            }
        } else if (typeof packet.gameCss === "string" && packet.gameCss.length > 0) {
            gameCssChanged = ensureGameStylesFallback(doc, packet.gameCss);
        } else if (isAppWindowContext() && !hasNativeGameStyles(doc)) {
            const fetched = fetchRawGameAssets(defaultAppWindowAssetsRequest());
            if (fetched) {
                const composed = composeGameCss(fetched);
                if (composed.css) {
                    gameCssChanged = ensureGameStylesFallback(doc, composed.css);
                }
            }
        }

        applyUiActions(host, packet);
        const claimOverlayV1 = applyClaimOverlay((window as any).simcity, packet.claimOverlay);

        if (!host.escBound && doc.addEventListener) {
            host.escBound = true;
            doc.addEventListener("keydown", function (e: any) {
                if (host.keybindCaptureActive) { return; }
                const code = e ? (e.keyCode || e.which) : 0;
                if (code === 27 && host.activeModalClose) {
                    host.activeModalClose.emit(host, host.activeModalClose.patchId, host.activeModalClose.action, "modal_escape_close", null);
                }
            }, false);
        }

        const patches: any[] = packet.patches || [];
        const active: any[] = [];
        for (let i = 0; i < patches.length; i += 1) {
            if (patches[i].view === obs.phase || patches[i].view === "*" || obs.activeViews.indexOf(patches[i].view) !== -1) {
                active.push(patches[i]);
            }
        }
        // @summary Native-chrome patches stay registered regardless of phase so panels that the
        // game constructs ahead of time (city HUD, ESC menu, hub layout) are patched frame 0.
        const nativeItems: ScruiPatchDescriptor[] = [];
        for (let i = 0; i < patches.length; i += 1) {
            const candidate = patches[i];
            if (!isNativeChromePatch(candidate)) {
                continue;
            }
            nativeItems.push({
                patchId: candidate.patchId,
                ownerModId: candidate.ownerModId,
                ownerGeneration: candidate.ownerGeneration,
                view: candidate.view,
                slot: candidate.slot || "menu.actions",
                op: candidate.op || "append",
                target: candidate.target,
                priority: candidate.priority,
                node: candidate.node,
                emit: eventsForGeneration(candidate.ownerGeneration),
            });
        }
        host.activeNativePatches = nativeItems;

        const reqReloadGen = typeof packet.reloadGen === "number" ? packet.reloadGen : 0;
        let needsReconcile = gameCssChanged || gameLayoutsChanged || host.revision !== packet.revision || host.lastPhase !== obs.phase || host.reloadGen !== reqReloadGen;
        const loadingStage = obs.loading ? obs.loading.stage : "";
        const loadingProgress = obs.loading ? obs.loading.progress : null;
        const loadingOwner = obs.loading && obs.loading.visible ? getLoadingStatusOwner() : null;
        const loadingSlot = loadingOwner ? doc.getElementById("simoder-slot-loading-loading_status") : null;
        if (host.lastLoadingStage !== loadingStage || host.lastLoadingProgress !== loadingProgress
            || host.lastLoadingOwner !== loadingOwner
            || (loadingOwner && (!loadingSlot || loadingSlot.parentNode !== loadingOwner))
            || (obs.loading && host.lastLoadingLocale !== obs.locale)) {
            needsReconcile = true;
        }
        let missingDomPatch = false;
        for (let i = 0; i < active.length; i += 1) {
            if (!isNativeChromePatch(active[i]) && active[i].op !== "modify_props") {
                if (!doc.getElementById("simoder-patch-" + active[i].patchId)) {
                    missingDomPatch = true;
                }
                break;
            }
        }
        if (!needsReconcile && missingDomPatch) {
            needsReconcile = true;
        }

        // Keep the region identity through `loading`: Simoder needs the active region while the
        // engine opens the saved site-0 state (shared donor alias) for a city load.
        if (shouldClearRegionContext(obs.phase)) {
            clearRegionTileButtons(doc);
            host.activeRegionContext = null;
        }
        // Unclaimed custom-region boxes carry the local creatorId; keep Claim reachable.
        installRegionMapClaimRouting((window as any).simcity);
        if (obs.phase !== "ingame.options") {
            restoreLivePatches(host, obs.phase);
        }

        if (needsReconcile) {
            ensureStyles(doc);
            const restoreDrawerScroll = preserveSplitDrawerScroll(doc);
            let focusRestore: { target: string; value: string; start: number; end: number } | null = null;
            const activeEl = doc.activeElement as HTMLInputElement | null;
            if (activeEl && activeEl.tagName === "INPUT" && (!activeEl.type || String(activeEl.type).toLowerCase() === "text")) {
                let curTarget: any = activeEl;
                while (curTarget && curTarget.getAttribute && !curTarget.getAttribute("data-simoder-target")) {
                    curTarget = curTarget.parentNode;
                }
                if (curTarget && curTarget.getAttribute && curTarget.getAttribute("data-simoder-target")) {
                    focusRestore = {
                        target: String(curTarget.getAttribute("data-simoder-target")),
                        value: String(activeEl.value),
                        start: activeEl.selectionStart || 0,
                        end: activeEl.selectionEnd || 0,
                    };
                }
            }
            // @summary Save the native input focus before scrui destruction blurs it.
            if (host.nativeLayoutControls) {
                for (let i = 0; i < host.nativeLayoutControls.length; i += 1) {
                    const control = host.nativeLayoutControls[i];
                    if (control && typeof control.DestroyControl === "function") { control.DestroyControl(); }
                }
                host.nativeLayoutControls = [];
            }
            releaseMountLayouts(host);
            closeCustomComboPortal(host, doc);
            host.activeModalClose = null;
            const renderNativeChild = function (patchId: string, childNode: any, emitFn: any): HTMLElement {
                return renderDeclarativeNode(host, doc, patchId, childNode, emitFn);
            };
            const oldSlots = doc.querySelectorAll ? doc.querySelectorAll("[data-simoder-slot]") : [];
            for (let i = 0; i < oldSlots.length; i += 1) {
                if (oldSlots[i].parentNode) {
                    oldSlots[i].parentNode!.removeChild(oldSlots[i]);
                }
            }
            const uiMgr = getUiManager();
            if (uiMgr && uiMgr.mControlUnderMouse && uiMgr.mControlUnderMouse.__simoderModalSentinel && typeof uiMgr.SetControlUnderMouse === "function") {
                uiMgr.SetControlUnderMouse(null);
            }
            for (let i = 0; i < active.length; i += 1) {
                const p = active[i];
                if (isNativeChromePatch(p)) {
                    continue;
                }
                if (p.op === "modify_props") {
                    applyModifyProps(resolvePatchTarget(doc, p.target), p.node);
                    continue;
                }
                const emit = eventsForGeneration(p.ownerGeneration);
                const slotName = p.slot || "menu.actions";
                if (p.slot === "modal.overlay" && p.node && p.node.action) {
                    host.activeModalClose = { patchId: p.patchId, action: p.node.action, emit: emit };
                }
                const container = ensureSlotContainer(host, doc, obs.phase, slotName);
                const wrapper = renderDeclarativeNode(host, doc, p.patchId, p.node, emit);
                wrapper.id = "simoder-patch-" + p.patchId;
                wrapper.setAttribute("data-simoder-patch", p.patchId);
                wrapper.setAttribute("data-simoder-generation", String(p.ownerGeneration));
                if (p.op === "prepend" && container.firstChild) {
                    container.insertBefore(wrapper, container.firstChild);
                } else if (p.op === "insert_before" && p.target && container.querySelector) {
                    const beforeRef = container.querySelector("[data-simoder-target='" + String(p.target) + "']");
                    if (beforeRef && beforeRef.parentNode === container) {
                        container.insertBefore(wrapper, beforeRef);
                    } else {
                        container.appendChild(wrapper);
                    }
                } else if (p.op === "insert_after" && p.target && container.querySelector) {
                    const afterRef = container.querySelector("[data-simoder-target='" + String(p.target) + "']");
                    if (afterRef && afterRef.parentNode === container) {
                        container.insertBefore(wrapper, afterRef.nextSibling);
                    } else {
                        container.appendChild(wrapper);
                    }
                } else {
                    container.appendChild(wrapper);
                }
                positionSlotContainer(host, doc, container, obs.phase, slotName);
            }
            syncScruiPatches(host, doc, nativeItems, renderNativeChild, true, obs.phase, obs.activeViews);
            renderLoadingStatus(host, doc, obs, loadingOwner, function () {
                return ensureSlotContainer(host, doc, "loading", "loading.status");
            });
            fitModalScrollPanels(host, doc);
            syncCustomLayouts(host, doc);
            if (typeof setTimeout === "function") {
                setTimeout(function () {
                    syncCustomLayouts(host, doc);
                }, 0);
            }
            host.revision = packet.revision;
            host.reloadGen = reqReloadGen;
            host.lastPhase = obs.phase;
            host.lastLoadingStage = loadingStage;
            host.lastLoadingProgress = loadingProgress;
            host.lastLoadingLocale = obs.locale;
            host.lastLoadingOwner = loadingOwner;
            if (focusRestore && doc.querySelector) {
                const restoredWrap = doc.querySelector("[data-simoder-target='" + focusRestore.target.replace(/'/g, "") + "']");
                const restoredInp = restoredWrap && restoredWrap.querySelector ? (restoredWrap.querySelector("input") as HTMLInputElement | null) : null;
                if (restoredInp && typeof restoredInp.focus === "function") {
                    try {
                        if (restoredInp.value !== focusRestore.value) {
                            restoredInp.value = focusRestore.value;
                        }
                        restoredInp.focus();
                        if (typeof restoredInp.setSelectionRange === "function") {
                            const valLen = restoredInp.value ? restoredInp.value.length : 0;
                            restoredInp.setSelectionRange(Math.min(focusRestore.start, valLen), Math.min(focusRestore.end, valLen));
                        }
                    } catch (_e) {}
                }
            }
            restoreDrawerScroll();
        } else {
            const safePhase = obs.phase.replace(/[^a-zA-Z0-9_-]/g, "_");
            const renderNativeChild = function (patchId: string, childNode: any, emitFn: any): HTMLElement {
                return renderDeclarativeNode(host, doc, patchId, childNode, emitFn);
            };
            syncScruiPatches(host, doc, host.activeNativePatches || [], renderNativeChild, false, obs.phase, obs.activeViews);
            const regionSlot = doc.getElementById("simoder-slot-" + safePhase + "-region_actions");
            if (regionSlot) {
                positionSlotContainer(host, doc, regionSlot, obs.phase, "region.actions");
            }
            if (host.activeModalClose && (window.innerHeight || 0) !== host.lastModalFitH) {
                fitModalScrollPanels(host, doc);
            }
            syncCustomLayouts(host, doc);
        }

        syncNativeModalControls(host);
        const reportedContext = resolveReportedRegionContext(host, obs.phase, findLiveRegionContext);
        if (reportedContext && (obs.phase === "main.menu" || obs.phase === "loading")) {
            rememberRegionContext(reportedContext);
        }
        if (needsReconcile) { traceLoadingSurface(host, doc, loadingOwner, obs.loading); }
        return JSON.stringify({
            ok: true,
            observation: obs,
            events: host.events.splice(0, host.events.length),
            engineEventsV1: drainEngineObservations(host),
            claimOverlayV1: claimOverlayV1,
            cityReadinessV1: observeCityReadiness(host, obs),
            loadingWorkV1: obs.loading && obs.loading.work ? obs.loading.work : null,
            loadingStageV1: obs.loading ? obs.loading.stage : null,
            consoleLogs: host.consoleLogs.splice(0, host.consoleLogs.length),
            activeRegionId: (reportedContext && reportedContext.regionId) ? String(reportedContext.regionId) : null,
            activeRegionTemplate: (reportedContext && reportedContext.templateName) ? String(reportedContext.templateName) : null,
            activeCityUid: resolveActiveCityUid(reportedContext),
            needsGameCss: !hasNativeGameStyles(doc),
            gameAssetsRequestV1: assetRequestFor(host, doc, assetsRequest),
            limitsTelemetry: uiLimitsTelemetry(host),
        });
    } catch (err: any) {
        return JSON.stringify({ ok: false, error: String((err && err.message) || err) });
    }
}
