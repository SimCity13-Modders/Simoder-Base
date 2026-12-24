(function(packetText) {
  "use strict";
  var __modules = {
  "./anchors/claim-overlay": function(exports, module, require) {
"use strict";
/**
 * Claim City row composition and overlay application.
 *
 * The host publishes only raw validated claim data (template/region/city locale keys, deposit
 * ratings, transport access and ADR-0004 icon footprint) in the UI sync packet's `claimOverlay`
 * field. This module owns the presentation semantics: locale references, the retail Claim City
 * row shape, the loading-image name, the merge into `simcity.kRegionalDefaultCityInfo` (retail
 * rows are never overwritten), and the `mCityDefaultData` repair the launcher relies on.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.CLAIM_RATING_MARKER = exports.RETAIL_MAX_CLAIM_RATING = void 0;
exports.fnv1NameHash = fnv1NameHash;
exports.localeReference = localeReference;
exports.regionLoadingImage = regionLoadingImage;
exports.buildCityEntry = buildCityEntry;
exports.buildTemplateEntry = buildTemplateEntry;
exports.claimCityCount = claimCityCount;
exports.applyClaimOverlay = applyClaimOverlay;
/** Retail range of a claim-card deposit rating. */
exports.RETAIL_MAX_CLAIM_RATING = 3;
/** Marker stamped on rows this overlay injected so a re-injection may refresh its own row. */
exports.CLAIM_RATING_MARKER = "__simoderClaimRatings";
/**
 * Multiply a 32-bit value by the FNV-1 prime (`0x01000193`) modulo 2^32 without `Math.imul`.
 * EAWebKit's ES5 engine does not provide `Math.imul`; the 16-bit split keeps every intermediate
 * exact in IEEE-754 doubles.
 */
function fnv1Multiply(hash) {
    var lo = hash & 0xffff;
    var hi = (hash >>> 16) & 0xffff;
    var product = lo * 0x0193;
    var high = (lo * 0x0100 + hi * 0x0193 + Math.floor(product / 0x10000)) & 0xffff;
    return ((high * 0x10000) + (product & 0xffff)) >>> 0;
}
/**
 * 32-bit GlassBox FNV-1 hash (multiply then XOR over ASCII-lowercased bytes), matching the retail
 * locale-table hash used by `scrui.ParseLocaleString`.
 */
function fnv1NameHash(name) {
    var hash = 0x811c9dc5;
    var lower = String(name).toLowerCase();
    for (var i = 0; i < lower.length; i += 1) {
        var code = lower.charCodeAt(i);
        var byte = code < 128 ? code : 0;
        hash = (fnv1Multiply(hash) ^ byte) >>> 0;
    }
    return hash >>> 0;
}
/** Locale reference the retail UI resolves through `scrui.ParseLocaleString`. */
function localeReference(template, key) {
    var hex = fnv1NameHash(key).toString(16);
    while (hex.length < 8) {
        hex = "0" + hex;
    }
    return template + ".json!0x" + hex;
}
/** Complete PNG file name the loading screen loads for a custom template. */
function regionLoadingImage(template) {
    return template + "_LoadingBackDrop.png";
}
function ratingText(value) {
    var bounded = Math.min(Math.max(Math.floor(Number(value) || 0), 0), exports.RETAIL_MAX_CLAIM_RATING);
    return String(bounded);
}
/** Retail registry boolean spelling (`"true"` / `"false"`). */
function boolText(value) {
    return value ? "true" : "false";
}
/** The `cities` object entry for one raw city row. */
function buildCityEntry(template, city) {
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
function buildTemplateEntry(template) {
    var cities = {};
    for (var i = 0; i < template.cities.length; i += 1) {
        var city = template.cities[i];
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
function claimCityCount(payload) {
    var count = 0;
    for (var i = 0; i < payload.templates.length; i += 1) {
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
function applyClaimOverlay(sim, payload) {
    if (!payload || !payload.templates || payload.templates.length === 0) {
        return null;
    }
    if (!sim || typeof sim !== "object" || typeof sim.kRegionalDefaultCityInfo !== "object" || sim.kRegionalDefaultCityInfo === null) {
        return { status: "registry-missing", templates: 0, cities: 0 };
    }
    try {
        var registry = sim.kRegionalDefaultCityInfo;
        var entries = {};
        var names = [];
        for (var i = 0; i < payload.templates.length; i += 1) {
            var template = payload.templates[i];
            if (!template || !template.template) {
                continue;
            }
            entries[template.template] = buildTemplateEntry(template);
            names.push(template.template);
        }
        for (var i = 0; i < names.length; i += 1) {
            var name_1 = names[i];
            var existing = Object.prototype.hasOwnProperty.call(registry, name_1) ? registry[name_1] : null;
            if (!Object.prototype.hasOwnProperty.call(registry, name_1)
                || (existing && existing[exports.CLAIM_RATING_MARKER] === 1)) {
                registry[name_1] = entries[name_1];
            }
        }
        var handler = sim.gGlobalUIHandler && sim.gGlobalUIHandler.mRegionViewUIHandler;
        if (handler && handler.mRegionData && !handler.mRegionData.mCityDefaultData) {
            var regionData = handler.mRegionData;
            var row = regionData.mRegionTypeName ? registry[regionData.mRegionTypeName] : null;
            if (row) {
                regionData.mCityDefaultData = row;
            }
        }
        return { status: "applied", templates: names.length, cities: claimCityCount(payload) };
    }
    catch (err) {
        return {
            status: "error",
            templates: 0,
            cities: 0,
            message: String((err && err.message) || err).slice(0, 160),
        };
    }
}
  },
  "./anchors/control-target": function(exports, module, require) {
"use strict";
/**
 * Tier-2 anchor resolution (`control:<id>`, `selector:<css>`, `patch:<id>`) and
 * reversible `modify_props` mutations on existing game controls.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolvePatchTarget = resolvePatchTarget;
exports.applyModifyProps = applyModifyProps;
var scrui_adapter_1 = require("../scrui-adapter");
function resolvePatchTarget(doc, targetSpec) {
    if (!targetSpec || typeof targetSpec !== "string") {
        return { element: null, control: null };
    }
    if (targetSpec.indexOf("control:") === 0) {
        var rawId = Number(targetSpec.slice(8));
        var mgr = (0, scrui_adapter_1.getUiManager)();
        if (!isNaN(rawId) && mgr && typeof mgr.FindControlByID === "function") {
            var ctrl = mgr.FindControlByID(rawId);
            if (ctrl && ctrl.mRootElement) {
                return { element: ctrl.mRootElement, control: ctrl };
            }
        }
        return { element: null, control: null };
    }
    if (targetSpec.indexOf("selector:") === 0 && doc.querySelector) {
        var sel = targetSpec.slice(9);
        try {
            var found = doc.querySelector(sel);
            return { element: found, control: found ? found.mControl || null : null };
        }
        catch (_e) {
            return { element: null, control: null };
        }
    }
    if (doc.querySelector) {
        var clean = targetSpec.replace(/[^A-Za-z0-9_.-]/g, "");
        var el = doc.querySelector("[data-simoder-target='" + clean + "']");
        return { element: el, control: null };
    }
    return { element: null, control: null };
}
function applyModifyProps(target, node) {
    var el = target.element;
    if (!el || !node) {
        return;
    }
    if (typeof node.visible === "boolean" && el.style) {
        el.style.display = node.visible ? "" : "none";
    }
    if (typeof node.disabled === "boolean") {
        el.disabled = node.disabled;
    }
    if (typeof node.label === "string" && el.textContent !== undefined) {
        el.textContent = node.label;
    }
    else if (typeof node.text === "string" && el.textContent !== undefined) {
        el.textContent = node.text;
    }
    if (typeof node.className === "string" && node.className.length > 0) {
        var safe = node.className.replace(/[^A-Za-z0-9 _-]/g, "").slice(0, 256);
        if (safe && String(el.className || "").indexOf(safe) === -1) {
            el.className = (el.className ? el.className + " " : "") + safe;
        }
    }
}
  },
  "./anchors/launcher": function(exports, module, require) {
"use strict";
/**
 * Anchors the `launcher.menu` slot beside the native "View Updates" footer link
 * without overlapping the green progress bar.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.positionLauncherSlot = positionLauncherSlot;
var scrui_utils_1 = require("../scrui-utils");
function positionLauncherSlot(doc, container) {
    if (!doc.getElementsByTagName || !container.style) {
        return;
    }
    container.style.display = "block";
    var viewH = window.innerHeight || (doc.documentElement && doc.documentElement.clientHeight) || 720;
    var viewW = window.innerWidth || (doc.documentElement && doc.documentElement.clientWidth) || 1280;
    var tags = ["a", "button", "div", "span"];
    var bestRect = null;
    var bestEl = null;
    for (var t = 0; t < tags.length; t += 1) {
        var els = doc.getElementsByTagName(tags[t]);
        for (var i = 0; i < els.length; i += 1) {
            var el = els[i];
            if ((0, scrui_utils_1.isSimoderNode)(el) || typeof el.getBoundingClientRect !== "function") {
                continue;
            }
            var rect = el.getBoundingClientRect();
            if (!rect || rect.width < 40 || rect.width > 260 || rect.height < 10 || rect.height > 44) {
                continue;
            }
            if (rect.top < viewH * 0.84 || rect.left < viewW * 0.14 || rect.right > viewW * 0.55) {
                continue;
            }
            var txt = el.textContent ? String(el.textContent).replace(/^\s+|\s+$/g, "") : "";
            if (txt.length === 0 || txt.length > 48 || txt.indexOf("2013") !== -1) {
                continue;
            }
            var lower = txt.toLowerCase();
            if (lower.indexOf("update") !== -1 || lower.indexOf("aktualiz") !== -1 || el.tagName === "A") {
                bestRect = rect;
                bestEl = el;
                break;
            }
            if (!bestRect || rect.top > bestRect.top) {
                bestRect = rect;
                bestEl = el;
            }
        }
        if (bestEl && bestEl.tagName === "A") {
            break;
        }
    }
    if (bestRect) {
        var targetLeft = Math.round(bestRect.right + 18);
        var maxRight = Math.round(viewW - 265);
        if (targetLeft > maxRight) {
            targetLeft = maxRight;
        }
        if (targetLeft < 180) {
            targetLeft = 180;
        }
        var itemHeight = container.firstElementChild ? container.firstElementChild.offsetHeight : 22;
        var targetTop = itemHeight > bestRect.height
            ? Math.max(0, Math.round(bestRect.top - itemHeight - 48))
            : Math.round(bestRect.top + (bestRect.height - itemHeight) / 2);
        var hostParent = bestEl ? (bestEl.offsetParent || bestEl.parentNode) : null;
        if (hostParent && hostParent !== doc.body && hostParent !== doc.documentElement && typeof hostParent.getBoundingClientRect === "function") {
            if (container.parentNode !== hostParent) {
                hostParent.appendChild(container);
            }
            var pRect = hostParent.getBoundingClientRect();
            container.style.position = "absolute";
            container.style.zIndex = "5";
            container.style.left = Math.round(targetLeft - pRect.left) + "px";
            container.style.right = "auto";
            container.style.top = Math.round(targetTop - pRect.top) + "px";
            container.style.bottom = "auto";
        }
        else {
            container.style.position = "fixed";
            container.style.zIndex = "10";
            container.style.left = targetLeft + "px";
            container.style.right = "auto";
            container.style.top = targetTop + "px";
            container.style.bottom = "auto";
        }
    }
}
  },
  "./anchors/native-anchor": function(exports, module, require) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.positionAfterText = positionAfterText;
/** @summary Place an instance after a measured localized label within its panel. */
function positionAfterText(panelWidth, panelHeight, left, top, textWidth, textHeight, itemWidth, itemHeight, gap) {
    var x = left + textWidth + gap;
    var y = top + (textHeight - itemHeight) / 2;
    if (x + itemWidth > panelWidth) {
        x = left;
        var below = top + textHeight + gap;
        y = below + itemHeight <= panelHeight ? below : Math.max(0, top - itemHeight - gap);
    }
    return { x: Math.round(x), y: Math.round(y) };
}
  },
  "./anchors/region-context": function(exports, module, require) {
"use strict";
/**
 * Pure helpers for the region identity the Base UI reports to Simoder.
 *
 * The host needs the active region id and canonical template key while the player is in the
 * Resume Game region map so a saved custom region's shared alias can open its profile-side
 * site-0 state; during the loading transition that identity must survive the phase change.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.OPEN_REGION_MODS_ACTION = exports.REGION_ACTION_NAME_MAX = exports.REGION_ACTION_ID_MAX = void 0;
exports.regionTemplateName = regionTemplateName;
exports.mapCityUids = mapCityUids;
exports.mergeCityUids = mergeCityUids;
exports.mapRootCandidate = mapRootCandidate;
exports.pickRegionRoot = pickRegionRoot;
exports.shouldClearRegionContext = shouldClearRegionContext;
exports.shouldShowRegionActions = shouldShowRegionActions;
exports.findRegionWindowRoot = findRegionWindowRoot;
exports.regionSlotPlacement = regionSlotPlacement;
exports.hideRegionActions = hideRegionActions;
exports.rememberRegionContext = rememberRegionContext;
exports.forgetRememberedRegionContext = forgetRememberedRegionContext;
exports.readRememberedRegionContext = readRememberedRegionContext;
exports.regionActionEventValue = regionActionEventValue;
exports.isRegionContextPayload = isRegionContextPayload;
exports.resolveReportedRegionContext = resolveReportedRegionContext;
/** Canonical template key carried by a region/map object. Display/localized names are never returned. */
function regionTemplateName(regionData) {
    if (!regionData || typeof regionData !== "object") {
        return null;
    }
    var candidates = [
        regionData.template && regionData.template.name,
        regionData.templateName,
        regionData.regionTemplateName,
        regionData.boxes && regionData.boxes.length > 0 && regionData.boxes[0] && regionData.boxes[0].regionTemplateName,
    ];
    for (var i = 0; i < candidates.length; i += 1) {
        var value = candidates[i];
        if (typeof value === "string" && value !== "") {
            return value;
        }
    }
    return null;
}
/** Map every region box with both an id and a uid to `boxId -> cityUid`. */
function mapCityUids(regionData) {
    var out = {};
    var boxes = regionData && regionData.boxes;
    if (!boxes || typeof boxes.length !== "number") {
        return out;
    }
    for (var i = 0; i < boxes.length; i += 1) {
        var box = boxes[i];
        if (!box || box.id === undefined || box.id === null || box.uid === undefined || box.uid === null) {
            continue;
        }
        var boxId = String(box.id);
        var uid = String(box.uid);
        if (boxId === "" || uid === "" || uid === "0") {
            continue;
        }
        out[boxId] = uid;
    }
    return out;
}
/** Merge box->uid maps; later sources win for the same box id. */
function mergeCityUids() {
    var maps = [];
    for (var _i = 0; _i < arguments.length; _i++) {
        maps[_i] = arguments[_i];
    }
    var out = {};
    for (var i = 0; i < maps.length; i += 1) {
        var source = maps[i];
        if (!source) {
            continue;
        }
        var keys = Object.keys(source);
        for (var k = 0; k < keys.length; k += 1) {
            var key = keys[k];
            var value = source[key];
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
function mapRootCandidate(control) {
    if (!control || control.mIsVisible === false) {
        return null;
    }
    if (typeof control.GetAbsoluteVisibility === "function") {
        try {
            if (!control.GetAbsoluteVisibility()) {
                return null;
            }
        }
        catch (_e) { }
    }
    if (control.mRootElement) {
        return control.mRootElement;
    }
    return typeof control.getBoundingClientRect === "function" ? control : null;
}
/** Whether a root rect has a real map-sized frame; hidden templates report a 0×0 rect. */
function rectHasRegionMapSize(rect) {
    return !!rect && rect.width >= 180 && rect.height >= 120;
}
/** Whether a map-sized frame fits inside the current viewport. */
function rectInViewport(rect, viewW, viewH) {
    return rectHasRegionMapSize(rect)
        && rect.right <= viewW + 4 && rect.bottom <= viewH + 4
        && rect.left >= 0 && rect.top >= 0;
}
/**
 * First candidate root with an on-screen region map frame; if the launcher lays the map out
 * outside the reported viewport (different DPI/layout coordinates), fall back to the first root
 * with a real map-sized frame instead of dropping the region identity.
 */
function pickRegionRoot(candidates, viewW, viewH) {
    var fallback = null;
    for (var i = 0; i < candidates.length; i += 1) {
        var root = candidates[i];
        if (!root || typeof root.getBoundingClientRect !== "function") {
            continue;
        }
        var rect = null;
        try {
            rect = root.getBoundingClientRect();
        }
        catch (_e) {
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
function shouldClearRegionContext(phase) {
    return phase !== "main.menu" && phase !== "loading";
}
/** Whether the region actions slot may be shown for a UI phase (only the main-menu region view). */
function shouldShowRegionActions(phase) {
    return phase === "main.menu";
}
/**
 * Outermost `.cWindow` element that frames the region map (never the full-screen root window),
 * so the region actions slot can be mounted inside the visible window. A fixed body slot outlives
 * the window and leaks onto the loading screen while the old window fades out.
 */
function findRegionWindowRoot(rootEl, viewW, viewH) {
    if (!rootEl) {
        return null;
    }
    var win = null;
    var p = rootEl.parentElement;
    while (p && p.parentElement && p.tagName !== "BODY") {
        var cls = String(p.className || "");
        if (cls.indexOf("cWindow") >= 0 && typeof p.getBoundingClientRect === "function") {
            var r = p.getBoundingClientRect();
            if (r && r.width >= 200 && r.height >= 150 && !(r.width >= viewW - 4 && r.height >= viewH - 4)) {
                win = p;
            }
        }
        p = p.parentElement;
    }
    return win;
}
/** Window-relative placement for the region actions trigger, clamped inside the window bounds. */
function regionSlotPlacement(previewRect, windowRect) {
    var left = Math.max(0, Math.min(Math.round(previewRect.right - 138 - windowRect.left), Math.max(0, Math.round(windowRect.width - 134))));
    var top = Math.max(0, Math.min(Math.round(previewRect.bottom - 38 - windowRect.top), Math.max(0, Math.round(windowRect.height - 36))));
    return { left: left, top: top };
}
/** Hide every region actions slot immediately (loading/other views) and drop its tile buttons. */
function hideRegionActions(doc) {
    if (!doc || !doc.querySelectorAll) {
        return;
    }
    var slots = doc.querySelectorAll(".simoder-slot-region");
    for (var i = 0; i < slots.length; i += 1) {
        var el = slots[i];
        if (el && el.style) {
            el.style.display = "none";
        }
    }
    var tiles = doc.querySelectorAll("[data-simoder-slot='region.tile.btn']");
    for (var i = 0; i < tiles.length; i += 1) {
        var el = tiles[i];
        if (el && el.parentNode) {
            el.parentNode.removeChild(el);
        }
    }
}
var REGION_STORAGE_KEY = "simoder.activeRegion.v1";
/** Shared EAWebKit storage (all game views read the same `localStorage`). */
function regionStorage() {
    try {
        return window.localStorage || null;
    }
    catch (_e) {
        return null;
    }
}
/** Persist the last region identity the player selected so another view can report it during load. */
function rememberRegionContext(context) {
    if (!context || !context.regionId) {
        return;
    }
    var store = regionStorage();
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
    }
    catch (_e) {
        // Storage can be unavailable or full; the live host context remains authoritative.
    }
}
/** Drop the persisted identity when the game returns to a non-game screen (launcher/intro). */
function forgetRememberedRegionContext() {
    var store = regionStorage();
    if (!store) {
        return;
    }
    try {
        store.removeItem(REGION_STORAGE_KEY);
    }
    catch (_e) {
        // Best effort only.
    }
}
/** Last region identity persisted by the region view, or `null` when none was stored. */
function readRememberedRegionContext() {
    var store = regionStorage();
    if (!store) {
        return null;
    }
    try {
        var raw = store.getItem(REGION_STORAGE_KEY);
        if (!raw) {
            return null;
        }
        var parsed = JSON.parse(raw);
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
    }
    catch (_e) {
        return null;
    }
}
/** Longest region id carried in an action event value; bounds the host event queue and handler scan. */
exports.REGION_ACTION_ID_MAX = 64;
/** Longest region display name carried in an action event value. */
exports.REGION_ACTION_NAME_MAX = 128;
/** The only action whose event value carries region identity; `mods-ui.luau` parses it. */
exports.OPEN_REGION_MODS_ACTION = "open_region_mods";
/**
 * Phases where the remembered region identity may stand in for a missing live context: the
 * region-selection view (`main.menu`) and the loading document before live context is reported.
 */
function allowsRememberedRegionFallback(phase) {
    return phase === "main.menu" || phase === "loading";
}
/** Last observed view phase of the calling document; empty when none has been observed yet. */
function actionPhase(host) {
    if (!host || typeof host !== "object") {
        return "";
    }
    var phase = host.currentPhase || host.lastPhase;
    return typeof phase === "string" ? phase : "";
}
/**
 * Sanitize and bound one region payload field. Control characters become spaces, and quotes/
 * backslashes are removed because the Luau handler scans the JSON with quoted-string patterns.
 */
function regionPayloadField(value, maxLength) {
    var text = "";
    try {
        text = value === undefined || value === null ? "" : String(value);
    }
    catch (_e) {
        return "";
    }
    var bounded = text
        .replace(/[\u0000-\u001f\u007f]+/g, " ")
        .replace(/["\\]/g, "")
        .replace(/^\s+|\s+$/g, "")
        .slice(0, maxLength);
    if (bounded.length > 0) {
        var last = bounded.charCodeAt(bounded.length - 1);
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
function regionActionEventValue(host, action) {
    if (String(action || "") !== exports.OPEN_REGION_MODS_ACTION) {
        return null;
    }
    var live = host && host.activeRegionContext && typeof host.activeRegionContext === "object"
        ? host.activeRegionContext
        : null;
    var liveUsable = !!(live && live.regionId !== undefined && live.regionId !== null && String(live.regionId) !== "");
    var context = liveUsable ? live : null;
    if (!context && allowsRememberedRegionFallback(actionPhase(host))) {
        context = readRememberedRegionContext();
    }
    if (!context || context.regionId === undefined || context.regionId === null) {
        return null;
    }
    var regionId = regionPayloadField(context.regionId, exports.REGION_ACTION_ID_MAX);
    if (regionId === "") {
        return null;
    }
    return JSON.stringify({
        regionId: regionId,
        regionName: regionPayloadField(context.regionName, exports.REGION_ACTION_NAME_MAX),
    });
}
/**
 * Whether a value is already a region context payload (for example the per-tile button JSON).
 * The shared event writer keeps such explicit payloads verbatim instead of re-deriving them.
 */
function isRegionContextPayload(value) {
    if (typeof value !== "string" || value.length < 15 || value.length > 4096 || value.indexOf("{\"regionId\":") !== 0) {
        return false;
    }
    try {
        var parsed = JSON.parse(value);
        return !!parsed && typeof parsed === "object"
            && typeof parsed.regionId === "string" && parsed.regionId !== "";
    }
    catch (_e) {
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
function resolveReportedRegionContext(host, phase, mapFallback) {
    if (host && host.activeRegionContext) {
        return host.activeRegionContext;
    }
    if (phase !== "main.menu" && phase !== "loading" && phase !== "ingame.options") {
        return null;
    }
    if (mapFallback) {
        var live = mapFallback();
        if (live) {
            return live;
        }
    }
    return readRememberedRegionContext();
}
  },
  "./anchors/region-map-claim": function(exports, module, require) {
"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveMyGamesHandler = resolveMyGamesHandler;
exports.resolveMyGamesTab = resolveMyGamesTab;
exports.isUnclaimedCity = isUnclaimedCity;
exports.shouldRouteUnclaimedSelection = shouldRouteUnclaimedSelection;
exports.installUnclaimedCitySelectionRouting = installUnclaimedCitySelectionRouting;
exports.installRegionMapClaimRouting = installRegionMapClaimRouting;
/** Resolve the launcher's My Games UI handler from either supported owner path. */
function resolveMyGamesHandler(sim) {
    if (!sim) {
        return null;
    }
    return sim.gMyGamesUIHandler
        || (sim.cLauncher3D && sim.cLauncher3D.mPanels && sim.cLauncher3D.mPanels.MY_GAMES_PANEL && sim.cLauncher3D.mPanels.MY_GAMES_PANEL.uiHandler)
        || null;
}
/** Resolve one My Games tab, preferring the direct tab property and falling back to lookup helpers. */
function resolveMyGamesTab(myGames, propName, tabKey) {
    if (!myGames) {
        return null;
    }
    if (myGames[propName]) {
        return myGames[propName];
    }
    if (typeof myGames.GetTab === "function") {
        try {
            var tab = myGames.GetTab(tabKey);
            if (tab) {
                return tab;
            }
        }
        catch (_e) { }
    }
    return myGames.mTabs && myGames.mTabs[tabKey] ? myGames.mTabs[tabKey] : null;
}
var ROUTING_FLAG = "__simoderUnclaimedCityRouting";
/** Identifies this loaded bundle so a hot reload can replace an older wrapper on the prototype. */
var BUNDLE_TOKEN = {};
/** True when a region box is explicitly unclaimed (`false` or the retail string `"false"`). */
function isUnclaimedCity(city) {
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
function shouldRouteUnclaimedSelection(map, city) {
    if (!map || !isUnclaimedCity(city) || typeof map.mOnCitySelect !== "function") {
        return false;
    }
    var isBroken = typeof map.IsBrokenCity === "function" && map.IsBrokenCity(city);
    var isAbandoned = typeof map.IsAbandonedCity === "function" && map.IsAbandonedCity(city);
    return !isBroken && !isAbandoned;
}
/** Call the retail selector with the own-city popup callback temporarily unavailable. */
function selectThroughRetailUnclaimedBranch(map, original, city) {
    var hadOwn = Object.prototype.hasOwnProperty.call(map, "mOnCityDetails");
    var saved = map.mOnCityDetails;
    map.mOnCityDetails = undefined;
    try {
        return original.call(map, city);
    }
    finally {
        if (hadOwn) {
            map.mOnCityDetails = saved;
        }
        else {
            delete map.mOnCityDetails;
        }
    }
}
/**
 * Wrap `SelectCity` so unclaimed boxes bypass the creator-before-claim branch. Idempotent per
 * loaded bundle; a hot reload (`bundleToken`) replaces the previous wrapper while keeping the
 * original retail method underneath.
 */
function installUnclaimedCitySelectionRouting(map, bundleToken) {
    if (!map || typeof map.SelectCity !== "function") {
        return false;
    }
    var token = bundleToken || BUNDLE_TOKEN;
    var target = map.constructor && map.constructor.prototype && map.constructor.prototype.SelectCity === map.SelectCity
        ? map.constructor.prototype
        : map;
    var existing = target[ROUTING_FLAG];
    if (existing && existing.bundle === token && existing.wrapper === target.SelectCity) {
        return false;
    }
    var original = existing && existing.wrapper === target.SelectCity ? existing.original : target.SelectCity;
    var wrapper = function (city) {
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
function installRegionMapClaimRouting(sim, bundleToken) {
    var myGames = resolveMyGamesHandler(sim);
    if (!myGames) {
        return false;
    }
    var tabs = [
        resolveMyGamesTab(myGames, "mContinueTab", "CONTINUE_TAB"),
        resolveMyGamesTab(myGames, "mCreateTab", "CREATE_TAB"),
    ];
    var installed = false;
    for (var i = 0; i < tabs.length; i += 1) {
        var map = tabs[i] && tabs[i].mOverviewMap;
        if (map && installUnclaimedCitySelectionRouting(map, bundleToken)) {
            installed = true;
        }
    }
    return installed;
}
  },
  "./anchors/region-view": function(exports, module, require) {
"use strict";
/**
 * Region view (`MY_GAMES_PANEL`) preview & region-tile anchoring for `region.actions`.
 * Keeps `region.actions` hidden when no region preview/grid is active.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.findLiveRegionContext = findLiveRegionContext;
exports.findActiveRegionPreview = findActiveRegionPreview;
exports.clearRegionTileButtons = clearRegionTileButtons;
exports.syncRegionTileButtons = syncRegionTileButtons;
exports.resolveActiveCityUid = resolveActiveCityUid;
exports.positionRegionSlot = positionRegionSlot;
var scrui_adapter_1 = require("../scrui-adapter");
var region_context_1 = require("./region-context");
var region_map_claim_1 = require("./region-map-claim");
/**
 * Live region identity from the game's map data, independent of any DOM preview in this view.
 *
 * Used when a sync tick lands in another EAWebKit document (for example the loading panel)
 * that has the game map data but no region preview root to position.
 */
function findLiveRegionContext() {
    var sim = window.simcity;
    if (!sim) {
        return null;
    }
    var myGames = (0, region_map_claim_1.resolveMyGamesHandler)(sim);
    if (!myGames) {
        return null;
    }
    var tabs = [
        (0, region_map_claim_1.resolveMyGamesTab)(myGames, "mContinueTab", "CONTINUE_TAB"),
        (0, region_map_claim_1.resolveMyGamesTab)(myGames, "mCreateTab", "CREATE_TAB"),
    ];
    for (var i = 0; i < tabs.length; i += 1) {
        var tab = tabs[i];
        var map = tab && tab.mOverviewMap;
        var reg = map && map.mRegionData;
        if (!reg || !reg.id) {
            continue;
        }
        return {
            regionId: String(reg.id),
            regionName: String(reg.name || ""),
            sandbox: !!(reg.sandbox === true || reg.sandbox === "true"),
            templateName: (0, region_context_1.regionTemplateName)(reg),
            cityUids: (0, region_context_1.mapCityUids)(reg),
        };
    }
    return null;
}
function findActiveRegionPreview(doc) {
    var sim = window.simcity;
    if (!sim) {
        return null;
    }
    var viewH = window.innerHeight || (doc.documentElement && doc.documentElement.clientHeight) || 720;
    var viewW = window.innerWidth || (doc.documentElement && doc.documentElement.clientWidth) || 1280;
    var myGames = (0, region_map_claim_1.resolveMyGamesHandler)(sim);
    if (!myGames) {
        return null;
    }
    var mgr = (0, scrui_adapter_1.getUiManager)();
    var tabs = [
        (0, region_map_claim_1.resolveMyGamesTab)(myGames, "mContinueTab", "CONTINUE_TAB"),
        (0, region_map_claim_1.resolveMyGamesTab)(myGames, "mCreateTab", "CREATE_TAB"),
    ];
    for (var i = 0; i < tabs.length; i += 1) {
        var tab = tabs[i];
        if (!tab || !tab.mOverviewMap || !tab.mOverviewMap.mRegionData) {
            continue;
        }
        var mapCtrl = tab.mOverviewMap;
        var reg = mapCtrl.mRegionData;
        if (!reg.id) {
            continue;
        }
        var mapWin = null;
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
        var candidates = [
            (0, region_context_1.mapRootCandidate)(mapCtrl.mParentLayout),
            (0, region_context_1.mapRootCandidate)(mapCtrl.mParentDivObj),
            (0, region_context_1.mapRootCandidate)(mapCtrl),
            mapCtrl.mRootLayout && (0, region_context_1.mapRootCandidate)(mapCtrl.mRootLayout),
            (0, region_context_1.mapRootCandidate)(mapCtrl.mParentControl),
        ];
        if (i === 0 && mgr && typeof mgr.FindControlByID === "function") {
            candidates.push((0, region_context_1.mapRootCandidate)(mgr.FindControlByID(237586561)));
            if (mapWin) {
                candidates.push((0, region_context_1.mapRootCandidate)(mapWin));
            }
        }
        var picked = (0, region_context_1.pickRegionRoot)(candidates, viewW, viewH);
        if (!picked) {
            continue;
        }
        return {
            rect: picked.rect,
            windowEl: (0, region_context_1.findRegionWindowRoot)(picked.root, viewW, viewH),
            regionId: String(reg.id),
            regionName: String(reg.name || ""),
            sandbox: !!(reg.sandbox === true || reg.sandbox === "true"),
            templateName: (0, region_context_1.regionTemplateName)(reg),
            cityUids: (0, region_context_1.mapCityUids)(reg),
            viewW: viewW,
            viewH: viewH,
        };
    }
    return null;
}
function clearRegionTileButtons(doc) {
    if (!doc.querySelectorAll) {
        return;
    }
    var stale = doc.querySelectorAll("[data-simoder-slot='region.tile.btn']");
    for (var i = 0; i < stale.length; i += 1) {
        if (stale[i].parentNode) {
            stale[i].parentNode.removeChild(stale[i]);
        }
    }
}
function syncRegionTileButtons(host, doc, container) {
    var sim = window.simcity;
    if (!sim || !container || !container.querySelector) {
        clearRegionTileButtons(doc);
        return;
    }
    var mgr = (0, scrui_adapter_1.getUiManager)();
    var gridWin = mgr && typeof mgr.FindControlByID === "function" ? mgr.FindControlByID(237389708) : null;
    var gridVisible = gridWin && (typeof gridWin.GetAbsoluteVisibility === "function" ? !!gridWin.GetAbsoluteVisibility() : gridWin.mIsVisible === true);
    var myGames = (0, region_map_claim_1.resolveMyGamesHandler)(sim);
    var contTab = (0, region_map_claim_1.resolveMyGamesTab)(myGames, "mContinueTab", "CONTINUE_TAB");
    var cacheRegs = sim.cLauncher3D && sim.cLauncher3D.mDataCache && sim.cLauncher3D.mDataCache.mUserRegions && sim.cLauncher3D.mDataCache.mUserRegions.regions
        ? sim.cLauncher3D.mDataCache.mUserRegions.regions
        : null;
    if (!gridVisible || !contTab || !contTab.mRegionList || !cacheRegs || !cacheRegs.length) {
        clearRegionTileButtons(doc);
        return;
    }
    var triggerBtn = container.querySelector(".simoder-btn");
    var wrapper = container.querySelector("[data-simoder-patch]");
    if (!wrapper) {
        clearRegionTileButtons(doc);
        return;
    }
    var patchId = wrapper.getAttribute("data-simoder-patch");
    var emit = (0, patch_events_1.eventsForGeneration)(Number(wrapper.getAttribute("data-simoder-generation")));
    var labelText = (triggerBtn && triggerBtn.textContent ? String(triggerBtn.textContent).replace(/^\s+|\s+$/g, "") : "") || "Mods";
    var mountedIds = {};
    for (var idx = 0; idx < cacheRegs.length && idx < contTab.mRegionList.length; idx += 1) {
        var tile = contTab.mRegionList[idx];
        var reg = cacheRegs[idx];
        if (!tile || !reg || !reg.id || typeof tile.FindControlByID !== "function") {
            continue;
        }
        var imgCtrl = tile.FindControlByID(236791249);
        var hostEl = imgCtrl && imgCtrl.mRootElement ? imgCtrl.mRootElement : tile.mRootElement;
        if (!hostEl) {
            continue;
        }
        var btnId = "simoder-region-tile-btn-" + String(reg.id);
        mountedIds[btnId] = true;
        var tileBtn = doc.getElementById(btnId);
        if (!tileBtn || tileBtn.parentNode !== hostEl) {
            if (tileBtn && tileBtn.parentNode) {
                tileBtn.parentNode.removeChild(tileBtn);
            }
            tileBtn = doc.createElement("button");
            tileBtn.type = "button";
            tileBtn.id = btnId;
            tileBtn.className = "simoder-region-tile-btn";
            tileBtn.setAttribute("data-simoder-slot", "region.tile.btn");
            hostEl.appendChild(tileBtn);
        }
        if (tileBtn.textContent !== labelText) {
            tileBtn.textContent = labelText;
        }
        var ctxPayload = JSON.stringify({
            regionId: String(reg.id),
            regionName: String(reg.name || ""),
            sandbox: !!(reg.sandbox === true || reg.sandbox === "true"),
        });
        tileBtn.onclick = (function (payload, pId) {
            return function (e) {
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
        var allTileBtns = doc.querySelectorAll("[data-simoder-slot='region.tile.btn']");
        for (var idx = 0; idx < allTileBtns.length; idx += 1) {
            var el = allTileBtns[idx];
            if (!mountedIds[el.id] && el.parentNode) {
                el.parentNode.removeChild(el);
            }
        }
    }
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
function regionDetails(regionId) {
    try {
        var sim = window.simcity;
        var client = sim && sim.Client;
        if (!client || typeof client.RequestGameData !== "function") {
            return null;
        }
        var details = client.RequestGameData("GetRegionDetails/" + regionId);
        if (!details) {
            return null;
        }
        var firstBox = details.boxes && details.boxes.length > 0 ? details.boxes[0] : null;
        return {
            templateName: (0, region_context_1.regionTemplateName)(details) || (0, region_context_1.regionTemplateName)(firstBox),
            cityUids: (0, region_context_1.mapCityUids)(details),
        };
    }
    catch (_e) {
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
function sessionTarget(name) {
    try {
        var sim = window.simcity;
        var manager = sim && sim.gSessionManager;
        var value = manager ? manager[name] : null;
        if (typeof value !== "string") {
            return null;
        }
        var trimmed = value.replace(/^\s+|\s+$/g, "");
        return trimmed === "" || trimmed === "0" ? null : trimmed;
    }
    catch (_e) {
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
function resolveActiveCityUid(context) {
    if (!context || !context.cityUids) {
        return null;
    }
    var regionTarget = sessionTarget("mRegionTarget");
    var boxTarget = sessionTarget("mBoxTarget");
    if (!regionTarget || !boxTarget || regionTarget !== String(context.regionId)) {
        return null;
    }
    var uid = context.cityUids[boxTarget];
    return typeof uid === "string" && uid !== "" ? uid : null;
}
function positionRegionSlot(host, doc, container, viewName) {
    if (viewName && !(0, region_context_1.shouldShowRegionActions)(viewName)) {
        container.style.display = "none";
        (0, region_context_1.hideRegionActions)(doc);
        return;
    }
    syncRegionTileButtons(host, doc, container);
    var preview = findActiveRegionPreview(doc);
    if (!preview) {
        // Keep the last known region context: the city list is not always rendered as a region
        // preview, and dropping the context would make Simoder forget which region the player is
        // entering — the template name and the selected box's city slot are what it uses to
        // resolve a city environment.
        container.style.display = "none";
        return;
    }
    var details = regionDetails(preview.regionId);
    var previous = host.activeRegionContext;
    var sameRegion = !!(previous && previous.regionId === preview.regionId);
    var cityUids = (0, region_context_1.mergeCityUids)(sameRegion ? previous.cityUids : null, details ? details.cityUids : null, preview.cityUids);
    var templateName = (details ? details.templateName : null) ||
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
        var wr = preview.windowEl.getBoundingClientRect();
        var pos = (0, region_context_1.regionSlotPlacement)(preview.rect, wr);
        container.style.position = "absolute";
        container.style.left = pos.left + "px";
        container.style.top = pos.top + "px";
        container.style.right = "auto";
        container.style.bottom = "auto";
        container.style.zIndex = "20";
    }
    else {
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
var patch_events_1 = require("../patch-events");
  },
  "./anchors/scrui-target": function(exports, module, require) {
"use strict";
/**
 * Patch descriptor, universal target resolution and template inheritance for the `scrui`
 * patching framework.
 *
 * A patch may target a native panel by:
 * - `control:<controlID>` — the native control with that `controlID`,
 * - `layout:<layoutRef>` / `layout:<layoutRef>#<controlID>` — a declarative layout reference,
 * - a backward-compatible slot alias (`ingame.options` / `main.menu` + `menu.actions`).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.SLOT_ALIASES = void 0;
exports.resolveSlotAlias = resolveSlotAlias;
exports.parseTarget = parseTarget;
exports.isNativeChromePatch = isNativeChromePatch;
exports.isInsertOp = isInsertOp;
exports.orderPatches = orderPatches;
exports.detectRowGap = detectRowGap;
exports.findLayoutPathForTree = findLayoutPathForTree;
exports.findTreeNodeByControlId = findTreeNodeByControlId;
exports.findTreeNodeParent = findTreeNodeParent;
exports.findTreeNodeByStyleClass = findTreeNodeByStyleClass;
exports.cloneTree = cloneTree;
exports.nextTreeInstanceId = nextTreeInstanceId;
exports.resolveTemplateDefinition = resolveTemplateDefinition;
exports.sanitizeTemplateDefinition = sanitizeTemplateDefinition;
exports.applyTemplateLabel = applyTemplateLabel;
exports.applyTemplateOverrides = applyTemplateOverrides;
var scrui_utils_1 = require("../scrui-utils");
/** @summary Anchor a legacy slot patch to its native ESC/main-menu control. */
exports.SLOT_ALIASES = [
    {
        view: "ingame.options",
        slot: "menu.actions",
        targetControlId: 212665064,
        templateControlId: 212665064,
        defaultLayoutRef: "Layouts/GlobalUI2.js#212665064",
        rowGap: 6,
        defaultOp: "insert_after",
    },
    {
        view: "main.menu",
        slot: "menu.actions",
        containerControlId: 241896001,
        targetClassName: "FE_MainMenu_ButtonContainer",
        templateControlId: 237051648,
        defaultLayoutRef: "0x4C4E6600#237051648",
        rowGap: -12,
        defaultOp: "append",
    },
];
/** @summary Operations that create native controls inside a `scrui` container. */
var INSERT_OPS = ["prepend", "append", "insert_before", "insert_after"];
/** @summary Operations handled by the native `scrui` patcher. */
var NATIVE_OPS = ["prepend", "append", "insert_before", "insert_after", "replace", "remove", "modify_props"];
/** @summary Find the alias for a legacy view/slot pair, if one is registered. */
function resolveSlotAlias(patch) {
    var slot = patch.slot || "menu.actions";
    for (var i = 0; i < exports.SLOT_ALIASES.length; i += 1) {
        var alias = exports.SLOT_ALIASES[i];
        if (patch.view === alias.view && slot === alias.slot) {
            return alias;
        }
    }
    return null;
}
/** @summary Parse a `control:` or `layout:` target specification. */
function parseTarget(target) {
    if (!target || typeof target !== "string") {
        return null;
    }
    if (target.indexOf("control:") === 0) {
        var n = Number(target.slice(8));
        return { kind: "control", controlId: isFinite(n) ? n : null, layoutRef: "" };
    }
    if (target.indexOf("layout:") === 0) {
        var raw = target.slice(7);
        var hashIdx = raw.lastIndexOf("#");
        if (hashIdx === -1) {
            return { kind: "layout", controlId: null, layoutRef: raw };
        }
        var n = Number(raw.slice(hashIdx + 1));
        return { kind: "layout", controlId: isFinite(n) ? n : null, layoutRef: raw.slice(0, hashIdx) };
    }
    return null;
}
/** @summary Report whether a patch installs or edits real game controls. */
function isNativeChromePatch(patch) {
    if (!patch) {
        return false;
    }
    if (!patch.node && patch.op !== "remove") {
        return false;
    }
    var slot = patch.slot || "";
    var op = String(patch.op || "append");
    if (slot === "menu.actions" && (patch.view === "ingame.options" || patch.view === "main.menu")) {
        return true;
    }
    if (NATIVE_OPS.indexOf(op) === -1) {
        return false;
    }
    if (parseTarget(patch.target) !== null) {
        return true;
    }
    // Sibling-ordering operations decorate another native patch by its patch id.
    return slot === "menu.actions" && (op === "insert_before" || op === "insert_after") && !!patch.target;
}
/** @summary Report whether an operation inserts a new native control. */
function isInsertOp(op) {
    return INSERT_OPS.indexOf(String(op || "")) !== -1;
}
/** @summary Order patches deterministically by priority and splice operations. */
function orderPatches(patches, defaultOp) {
    var indexed = [];
    for (var i = 0; i < patches.length; i += 1) {
        indexed.push({ patch: patches[i], index: i });
    }
    indexed.sort(function (a, b) {
        var delta = Number(a.patch.priority || 0) - Number(b.patch.priority || 0);
        return delta !== 0 ? delta : a.index - b.index;
    });
    var sorted = [];
    for (var i = 0; i < indexed.length; i += 1) {
        sorted.push(indexed[i].patch);
    }
    var ordered = [];
    for (var i = 0; i < sorted.length; i += 1) {
        var patch = sorted[i];
        var op = patch.op || defaultOp;
        if (op === "prepend") {
            ordered.unshift(patch);
            continue;
        }
        if ((op === "insert_before" || op === "insert_after") && patch.target) {
            var matchIdx = -1;
            for (var j = 0; j < ordered.length; j += 1) {
                var candidate = ordered[j];
                if (candidate.patchId === patch.target || (candidate.node && candidate.node.id === patch.target)) {
                    matchIdx = j;
                    break;
                }
            }
            if (matchIdx !== -1) {
                ordered.splice(op === "insert_after" ? matchIdx + 1 : matchIdx, 0, patch);
                continue;
            }
        }
        ordered.push(patch);
    }
    return ordered;
}
/** @summary Derive the row gap from a sorted list of `{top,height}` sibling boxes. */
function detectRowGap(boxes, fallback) {
    if (boxes.length < 2) {
        return fallback;
    }
    var sorted = boxes.slice().sort(function (a, b) {
        return a.top - b.top;
    });
    if (sorted[1].top - sorted[0].top < 16) {
        return fallback;
    }
    var gap = Math.round((sorted[1].top - (sorted[0].top + sorted[0].height)) * 10) / 10;
    if (gap >= -24 && gap <= 48) {
        return gap;
    }
    return fallback;
}
/** @summary Resolve the layout path whose cached/declared tree is the given object. */
function findLayoutPathForTree(host, tree) {
    if (!tree || typeof tree !== "object") {
        return "";
    }
    var layouts = (host && host.gameLayouts) || {};
    var keys = Object.keys(layouts);
    for (var i = 0; i < keys.length; i += 1) {
        if (layouts[keys[i]] === tree) {
            return keys[i];
        }
    }
    var scrui = (0, scrui_utils_1.getScrui)();
    var cached = scrui && scrui.gUIManager ? scrui.gUIManager.mCachedLayouts : null;
    if (cached && typeof cached === "object") {
        var cacheKeys = Object.keys(cached);
        for (var i = 0; i < cacheKeys.length; i += 1) {
            if (cached[cacheKeys[i]] === tree) {
                return cacheKeys[i];
            }
        }
    }
    return "";
}
/** @summary Depth-first search for a raw layout node by native `controlID`. */
function findTreeNodeByControlId(root, controlId) {
    if (!root || typeof root !== "object" || !isFinite(controlId)) {
        return null;
    }
    if (Number(root.controlID) === controlId) {
        return root;
    }
    var children = Array.isArray(root.children) ? root.children : [];
    for (var i = 0; i < children.length; i += 1) {
        var found = findTreeNodeByControlId(children[i], controlId);
        if (found) {
            return found;
        }
    }
    return null;
}
/** @summary Find the raw layout parent node of a descendant node. */
function findTreeNodeParent(root, target) {
    if (!root || !target) {
        return null;
    }
    var children = Array.isArray(root.children) ? root.children : [];
    for (var i = 0; i < children.length; i += 1) {
        if (children[i] === target) {
            return root;
        }
        var found = findTreeNodeParent(children[i], target);
        if (found) {
            return found;
        }
    }
    return null;
}
/** @summary Find a raw layout node whose drawable style list contains a CSS class. */
function findTreeNodeByStyleClass(root, className) {
    if (!root || typeof root !== "object" || !className) {
        return null;
    }
    var drawable = root.drawable || {};
    var styles = drawable.cssStyles || drawable.nineSliceStyles || drawable.images || [];
    for (var i = 0; i < styles.length; i += 1) {
        if (String(styles[i]).indexOf(className) !== -1) {
            return root;
        }
    }
    var children = Array.isArray(root.children) ? root.children : [];
    for (var i = 0; i < children.length; i += 1) {
        var found = findTreeNodeByStyleClass(children[i], className);
        if (found) {
            return found;
        }
    }
    return null;
}
/** @summary Clone a raw layout/template tree for mutation. */
function cloneTree(tree) {
    return tree ? JSON.parse(JSON.stringify(tree)) : null;
}
/** @summary Next unused `instanceID` inside a raw layout tree. */
function nextTreeInstanceId(tree, start) {
    var maxId = Math.max(0, Math.floor(start));
    var queue = tree ? [tree] : [];
    while (queue.length > 0) {
        var node = queue.shift();
        if (!node || typeof node !== "object") {
            continue;
        }
        var id = Number(node.instanceID);
        if (isFinite(id) && id > maxId) {
            maxId = id;
        }
        var children = Array.isArray(node.children) ? node.children : [];
        for (var i = 0; i < children.length; i += 1) {
            queue.push(children[i]);
        }
    }
    return maxId + 1;
}
/** @summary Resolve a raw template definition from `host.gameLayouts` or `mCachedLayouts`. */
function resolveTemplateDefinition(host, reference) {
    if (!reference) {
        return null;
    }
    var hashIdx = reference.lastIndexOf("#");
    var fileRef = hashIdx === -1 ? reference : reference.slice(0, hashIdx);
    var controlId = hashIdx === -1 ? null : Number(reference.slice(hashIdx + 1));
    var layouts = (host && host.gameLayouts) || {};
    var scrui = (0, scrui_utils_1.getScrui)();
    var cached = scrui && scrui.gUIManager ? scrui.gUIManager.mCachedLayouts : null;
    var candidates = [reference, fileRef];
    for (var i = 0; i < candidates.length; i += 1) {
        var key = candidates[i];
        var root = layouts[key] || (cached ? cached[key] : null);
        if (!root && cached) {
            var keys = Object.keys(cached);
            for (var k = 0; k < keys.length; k += 1) {
                var tail = keys[k].lastIndexOf("!");
                var instance = tail === -1 ? "" : keys[k].slice(tail + 1).split(".")[0];
                if (instance && key.indexOf(instance) !== -1) {
                    root = cached[keys[k]];
                    break;
                }
            }
        }
        if (!root) {
            continue;
        }
        if (controlId !== null && isFinite(controlId)) {
            var found = findTreeNodeByControlId(root, controlId);
            if (found) {
                return cloneTree(found);
            }
        }
        return cloneTree(root);
    }
    return null;
}
/** @summary Remove identifiers/animations from a cloned template before re-instantiation. */
function sanitizeTemplateDefinition(def) {
    if (!def || typeof def !== "object") {
        return null;
    }
    delete def.controlID;
    delete def.animations;
    delete def.exposedProperties;
    delete def.layoutPath;
    delete def.comment;
    delete def.userData;
    def.visibility = true;
    return def;
}
/** @summary Set the visible label of a button-like template definition. */
function applyTemplateLabel(def, label) {
    if (!def || (!label && label !== "")) {
        return;
    }
    var text = String(label);
    var queue = [def];
    var firstText = null;
    while (queue.length > 0) {
        var node = queue.shift();
        if (!node || typeof node !== "object") {
            continue;
        }
        if (node.type === "cText" && !firstText) {
            firstText = node;
            break;
        }
        var children = Array.isArray(node.children) ? node.children : [];
        for (var i = 0; i < children.length; i += 1) {
            queue.push(children[i]);
        }
    }
    if (!firstText) {
        return;
    }
    delete firstText.localeString;
    delete firstText.tooltipLocaleString;
    delete firstText.placeholderLocaleString;
    firstText.text = text;
}
/** @summary Apply explicit patch overrides onto a template definition. */
function applyTemplateOverrides(def, patch, width, height, instanceId) {
    var node = patch.node || {};
    var origWidth = Number(def.width || width);
    var finalWidth = typeof node.width === "number" && node.width > 0 ? node.width : width;
    var finalHeight = typeof node.height === "number" && node.height > 0 ? node.height : height;
    def.instanceID = instanceId;
    def.left = typeof node.left === "number" ? node.left : 0;
    def.top = 0;
    def.width = finalWidth;
    def.height = finalHeight;
    if (finalWidth !== origWidth && Array.isArray(def.children)) {
        var deltaW = finalWidth - origWidth;
        for (var i = 0; i < def.children.length; i += 1) {
            var ch = def.children[i];
            if (ch && ch.type === "cText" && typeof ch.width === "number") {
                ch.width = Math.max(20, ch.width + deltaW);
            }
        }
    }
    def.visibility = node.visible !== false;
    if (node.disabled === true) {
        def.enabled = false;
    }
    if (typeof node.label === "string" || typeof node.text === "string") {
        applyTemplateLabel(def, typeof node.label === "string" ? node.label : String(node.text));
    }
    def.userData = { simoderPatchId: patch.patchId, simoderGeneration: patch.ownerGeneration };
}
  },
  "./bridge-capture": function(exports, module, require) {
"use strict";
/** Bounded, privacy-preserving observations from the EAWebKit JavaScript bridge. */
Object.defineProperty(exports, "__esModule", { value: true });
exports.bridgeCapture = bridgeCapture;
exports.beginBridgeCall = beginBridgeCall;
exports.endBridgeCall = endBridgeCall;
exports.recordBridgeEvent = recordBridgeEvent;
exports.recordBridgeConsole = recordBridgeConsole;
var limits_1 = require("./limits");
var CHANNELS = ["command", "query", "clock", "clockResult", "other", "console", "result", "event", "mutation", "mutationResult", "template", "templateResult", "region", "regionResult"];
var KNOWN_OPERATIONS = ["periodTimes", "gamespeed", "RegionTemplates", "GetRegionDetails", "LatestBox", "activeBoxId", "ActiveCityUID", "RegionID", "SaveLocalGame", "SaveRegionAs", "UpdateBoxName", "UpdateRegionName", "CreateRegion", "CreateBox", "ClaimBox", "selectTool", "deselecttool", "RoadDrawType", "camera"];
/** Initialize one capture for the lifetime of the current UI host. */
function bridgeCapture(host) {
    if (!host.bridgeCapture || host.bridgeCapture.version !== 1) {
        var counts = {};
        for (var i = 0; i < CHANNELS.length; i += 1) {
            counts[CHANNELS[i]] = { observed: 0, retained: 0, dropped: 0 };
        }
        host.bridgeCapture = {
            version: 1, nextSequence: 1, records: [], counts: counts, pendingQueries: 0,
            hooks: { command: false, scruiCommand: false, query: false, event: false, other: false, console: false },
            clock: { gameClockSeconds: null, clockObservedAt: null, previousClockSeconds: null, previousClockObservedAt: null, paused: null, speedObservedAt: null },
        };
    }
    return host.bridgeCapture;
}
/** Retain an event without storing raw arguments or private game data. */
function record(host, channel, operation, sequence, returned) {
    var capture = bridgeCapture(host);
    var stats = capture.counts[channel];
    if (!stats) {
        return null;
    }
    stats.observed += 1;
    var maxRecords = (0, limits_1.ensureUiLimits)(host).events.bridgeRecords;
    if (capture.records.length >= maxRecords) {
        // Evict from the largest channel to preserve less frequent observations.
        var largestChannel = "";
        var largestCount = 0;
        for (var i = 0; i < CHANNELS.length; i += 1) {
            var count = capture.counts[CHANNELS[i]].retained;
            if (count > largestCount) {
                largestCount = count;
                largestChannel = CHANNELS[i];
            }
        }
        var oldest = 0;
        while (oldest < capture.records.length && capture.records[oldest].channel !== largestChannel) {
            oldest += 1;
        }
        var removed = capture.records.splice(oldest < capture.records.length ? oldest : 0, 1)[0];
        if (removed && capture.counts[removed.channel]) {
            capture.counts[removed.channel].retained -= 1;
            capture.counts[removed.channel].dropped += 1;
        }
    }
    var entry = { sequence: sequence, channel: channel, operation: operation, observedAt: Date.now(), returned: returned };
    capture.records.push(entry);
    stats.retained += 1;
    return entry;
}
/** Classify a query using the shared channel names of the native observer. */
function queryChannel(head) {
    if (head === "periodTimes" || head === "gamespeed") {
        return "clock";
    }
    if (head === "RegionTemplates") {
        return "template";
    }
    if (head === "GetRegionDetails" || head === "LatestBox" || head === "activeBoxId" || head === "ActiveCityUID" || head === "RegionID") {
        return "region";
    }
    if (head === "SaveLocalGame" || head === "SaveRegionAs" || head === "UpdateBoxName" || head === "UpdateRegionName" || head === "CreateRegion" || head === "CreateBox" || head === "ClaimBox") {
        return "mutation";
    }
    return "query";
}
/** Retain only a bounded operation name, never query parameters. */
function operationHead(raw) {
    if (typeof raw !== "string") {
        return "<unknown>";
    }
    var head = raw.split("/")[0];
    return KNOWN_OPERATIONS.indexOf(head) >= 0 ? head : "<redacted>";
}
/** Record a synchronous bridge invocation and return its correlation token. */
function beginBridgeCall(host, method, argument) {
    var capture = bridgeCapture(host);
    var head = operationHead(argument);
    var channel = method === "RequestGameData" ? queryChannel(head) : method === "PostGameCommand" ? "command" : "other";
    var sequence = capture.nextSequence++;
    var entry = record(host, channel, head, sequence, null);
    if (method === "RequestGameData") {
        capture.pendingQueries += 1;
    }
    return { channel: channel, operation: head, sequence: sequence, query: argument, entry: entry };
}
/** Record a completed query and update the optional clock from numeric observations. */
function endBridgeCall(host, token, returned, value) {
    var channel = token.channel;
    if (channel !== "command" && channel !== "other") {
        var resultChannel = channel === "query" ? "result" : channel + "Result";
        record(host, resultChannel, token.operation, token.sequence, returned);
        var capture = bridgeCapture(host);
        capture.pendingQueries = Math.max(0, capture.pendingQueries - 1);
    }
    else if (token.entry) {
        token.entry.returned = returned;
    }
    if (!returned || channel !== "clock") {
        return;
    }
    try {
        var decoded = typeof value === "string" ? JSON.parse(value) : value;
        if (Object.prototype.toString.call(decoded) === "[object Array]" && decoded.length === 1) {
            decoded = decoded[0];
        }
        if (decoded && typeof decoded === "object" && decoded.json !== undefined) {
            decoded = decoded.json;
        }
        var clock = bridgeCapture(host).clock;
        if (token.query === "periodTimes/0" && typeof decoded === "number" && isFinite(decoded) && decoded >= 0 && decoded <= 1) {
            clock.previousClockSeconds = clock.gameClockSeconds;
            clock.previousClockObservedAt = clock.clockObservedAt;
            clock.gameClockSeconds = (decoded % 1) * 86400;
            clock.clockObservedAt = Date.now();
        }
        else if (token.query === "gamespeed" && typeof decoded === "number") {
            if (decoded === 182362487) {
                clock.paused = true;
            }
            else if (decoded === 182362527 || decoded === 182362531 || decoded === 182362534) {
                clock.paused = false;
            }
            else {
                clock.paused = null;
            }
            clock.speedObservedAt = Date.now();
        }
    }
    catch (_e) { /* Invalid clock data is an unknown observation. */ }
}
/** Record a reverse UI event without retaining its payload. */
function recordBridgeEvent(host, eventId) {
    var capture = bridgeCapture(host);
    var operation = typeof eventId === "number" && isFinite(eventId) ? String(eventId) : "<unknown>";
    record(host, "event", operation, capture.nextSequence++, null);
}
/** Record a console occurrence without retaining potentially sensitive text. */
function recordBridgeConsole(host) {
    var capture = bridgeCapture(host);
    record(host, "console", "console", capture.nextSequence++, null);
}
  },
  "./bridge-telemetry": function(exports, module, require) {
"use strict";
/**
 * Captures EAWebKit console logs, window errors, and late-bound `window.Client`,
 * `window.scrui`, and `window.simcity` telemetry/bridge calls.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.installEngineObservationHook = installEngineObservationHook;
exports.pushConsoleLog = pushConsoleLog;
exports.installTelemetryHooks = installTelemetryHooks;
var bridge_capture_1 = require("./bridge-capture");
var engine_observations_1 = require("./engine-observations");
var limits_1 = require("./limits");
function formatArgs(args) {
    var out = [];
    for (var i = 0; i < args.length; i += 1) {
        var v = args[i];
        if (typeof v === "string") {
            out.push(v);
        }
        else {
            try {
                out.push(JSON.stringify(v));
            }
            catch (_e) {
                out.push(String(v));
            }
        }
    }
    return out.join(" ");
}
function tryWrap(obj, name, makeFn, captureHost, revision) {
    if (revision === void 0) { revision = 1; }
    if (!obj || typeof obj[name] !== "function") {
        return false;
    }
    var matches = function (fn) { return !!fn && fn.__simoderWrapped === true
        && (!captureHost || (fn.__simoderCaptureHost === captureHost
            && (fn.__simoderCaptureRevision || 1) === revision)); };
    if (matches(obj[name])) {
        return true;
    }
    var orig = captureHost && obj[name].__simoderCaptureV1 === true
        ? obj[name].__simoderCaptureOriginal : obj[name];
    var wrapped = makeFn(orig);
    wrapped.__simoderWrapped = true;
    if (captureHost) {
        wrapped.__simoderCaptureV1 = true;
        wrapped.__simoderCaptureRevision = revision;
        wrapped.__simoderCaptureHost = captureHost;
        wrapped.__simoderCaptureOriginal = orig;
    }
    try {
        obj[name] = wrapped;
    }
    catch (_e) { }
    return matches(obj[name]);
}
/** Observe the shared dispatch point for queued and direct native game events. */
function installEngineObservationHook(host, manager) {
    return tryWrap(manager, "ReceiveGameEvent", function (orig) { return function () {
        var result = orig.apply(this, arguments);
        try {
            (0, engine_observations_1.recordEngineObservation)(host, arguments[0]);
        }
        catch (_e) { }
        return result;
    }; }, host);
}
/** Observe a synchronous call while preserving its original return value and exception. */
function observedCall(host, method, orig, receiver, args) {
    var token = null;
    if (!host.simoderProbing && !host.bridgeCaptureDepth) {
        try {
            token = (0, bridge_capture_1.beginBridgeCall)(host, method, args[0]);
        }
        catch (_e) { }
    }
    host.bridgeCaptureDepth = (host.bridgeCaptureDepth || 0) + 1;
    try {
        var result = orig.apply(receiver, args);
        if (token) {
            try {
                (0, bridge_capture_1.endBridgeCall)(host, token, true, result);
            }
            catch (_e) { }
        }
        return result;
    }
    catch (error) {
        if (token) {
            try {
                (0, bridge_capture_1.endBridgeCall)(host, token, false, null);
            }
            catch (_e) { }
        }
        throw error;
    }
    finally {
        host.bridgeCaptureDepth -= 1;
    }
}
function pushConsoleLog(host, level, source, message) {
    if (source === "EAWebKit::Console") {
        try {
            (0, bridge_capture_1.recordBridgeConsole)(host);
        }
        catch (_e) { }
    }
    var limits = (0, limits_1.ensureUiLimits)(host).events;
    host.consoleLogs = host.consoleLogs || [];
    if (host.consoleLogs.length >= limits.consoleLogEntries) {
        (0, limits_1.recordLimitDrop)(host, "consoleLogsDropped");
        return;
    }
    var text = String(message === undefined || message === null ? "" : message);
    if (text.length > limits.consoleMessageLength) {
        text = text.substring(0, limits.consoleMessageLength) + "...";
        (0, limits_1.recordLimitTruncation)(host, "consoleLogsTruncated");
    }
    host.consoleLogs.push({ level: String(level || "info"), source: String(source), message: text });
}
function installTelemetryHooks(host) {
    var w = window;
    var capture = (0, bridge_capture_1.bridgeCapture)(host);
    capture.hooks.command = false;
    capture.hooks.scruiCommand = false;
    capture.hooks.query = false;
    capture.hooks.event = false;
    capture.hooks.other = false;
    capture.hooks.console = false;
    if (w.console) {
        var levels = ["log", "info", "warn", "error", "debug"];
        var _loop_1 = function (i) {
            var method = levels[i];
            var mapped = method === "log" ? "info" : method;
            var installed = tryWrap(w.console, method, function (orig) { return function () {
                try {
                    pushConsoleLog(host, mapped, "EAWebKit::Console", formatArgs(arguments));
                }
                catch (_e) { }
                return orig.apply(this, arguments);
            }; }, host);
            capture.hooks.console = capture.hooks.console || installed;
        };
        for (var i = 0; i < levels.length; i += 1) {
            _loop_1(i);
        }
    }
    if (!host.errorLogHooked) {
        host.errorLogHooked = true;
        var prev_1 = w.onerror;
        w.onerror = function (msg, url, line) {
            try {
                pushConsoleLog(host, "error", "EAWebKit::Console", String(msg || "Script error") + (url ? " (" + url + ":" + (line || 0) + ")" : ""));
            }
            catch (_e) { }
            if (typeof prev_1 === "function") {
                return prev_1.apply(this, arguments);
            }
            return false;
        };
    }
    if (w.Client) {
        capture.hooks.command = tryWrap(w.Client, "PostGameCommand", function (orig) { return function () {
            if (!host.simoderProbing && !orig.__simoderWrapped) {
                try {
                    pushConsoleLog(host, "debug", "EAWebKit::ClientBridge", "PostGameCommand(" + formatArgs(arguments) + ")");
                }
                catch (_e) { }
            }
            return observedCall(host, "PostGameCommand", orig, this, arguments);
        }; }, host);
        capture.hooks.other = tryWrap(w.Client, "SendGameAction", function (orig) { return function () {
            if (!orig.__simoderWrapped) {
                try {
                    pushConsoleLog(host, "debug", "EAWebKit::ClientBridge", "SendGameAction(" + formatArgs(arguments) + ")");
                }
                catch (_e) { }
            }
            return observedCall(host, "SendGameAction", orig, this, arguments);
        }; }, host);
        capture.hooks.query = tryWrap(w.Client, "RequestGameData", function (orig) { return function (q) {
            if (!orig.__simoderWrapped && !host.simoderProbing && typeof q === "string" && q !== "periodTimes/0" && q !== "gamespeed") {
                try {
                    pushConsoleLog(host, "trace", "EAWebKit::ClientBridge", "RequestGameData(" + formatArgs(arguments) + ")");
                }
                catch (_e) { }
            }
            return observedCall(host, "RequestGameData", orig, this, arguments);
        }; }, host);
    }
    if (w.scrui) {
        capture.hooks.scruiCommand = tryWrap(w.scrui, "gClient_PostGameCommand", function (orig) { return function () {
            if (!host.simoderProbing && !orig.__simoderWrapped) {
                try {
                    pushConsoleLog(host, "debug", "EAWebKit::ClientBridge", "PostGameCommand(" + formatArgs(arguments) + ")");
                }
                catch (_e) { }
            }
            return observedCall(host, "PostGameCommand", orig, this, arguments);
        }; }, host);
        if (w.scrui.cUIManager) {
            capture.hooks.event = tryWrap(w.scrui.cUIManager, "ReceiveGameEventFromClient", function (orig) { return function () {
                if (!orig.__simoderWrapped) {
                    try {
                        pushConsoleLog(host, "debug", "EAWebKit::GameEvent", "ReceiveGameEventFromClient(" + formatArgs(arguments) + ")");
                    }
                    catch (_e) { }
                }
                try {
                    (0, bridge_capture_1.recordBridgeEvent)(host, arguments[0]);
                }
                catch (_e) { }
                return orig.apply(this, arguments);
            }; }, host, 3);
        }
    }
    if (w.simcity) {
        tryWrap(w.simcity, "AddTelemetry", function (orig) { return function () {
            try {
                pushConsoleLog(host, "debug", "EAWebKit::Telemetry", "AddTelemetry(" + formatArgs(arguments) + ")");
            }
            catch (_e) { }
            return orig.apply(this, arguments);
        }; });
    }
}
  },
  "./custom/accordion": function(exports, module, require) {
"use strict";
/**
 * Game-styled `Custom.Accordion` & `Custom.AccordionItem` (`kind: "accordion"` / `"custom_accordion"`)
 * backed by SimCity `FE_Accordion_*` CSS states, rotating chevrons, single/multiple modes,
 * nesting, and `play_entry_open` / `play_entry_close` audio.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderCustomAccordionNode = renderCustomAccordionNode;
var cva_1 = require("../utils/cva");
var drawable_1 = require("../reconciler/drawable");
var buttons_1 = require("./buttons");
var ACCORDION_STATES = [
    "FE_Accordion_Off_Normal",
    "FE_Accordion_Off_Over",
    "FE_Accordion_Off_Normal",
    "FE_Accordion_Off_Normal",
    "FE_Accordion_On_Normal",
    "FE_Accordion_On_Over",
    "FE_Accordion_On_Normal",
    "FE_Accordion_On_Normal",
];
function getAccordionMemory(host, key) {
    if (!host) {
        return {};
    }
    if (!host.__simoderAccordionState) {
        host.__simoderAccordionState = {};
    }
    if (!host.__simoderAccordionState[key]) {
        host.__simoderAccordionState[key] = {};
    }
    return host.__simoderAccordionState[key];
}
function arrayContains(arr, val) {
    for (var i = 0; i < arr.length; i += 1) {
        if (String(arr[i]) === val) {
            return true;
        }
    }
    return false;
}
/**
 * Render `Custom.Accordion` (`kind: "accordion"` / `"custom_accordion"`).
 */
function renderCustomAccordionNode(host, doc, patchId, node, renderChild, pushEvent) {
    var multiple = node.multiple === true;
    var items = Array.isArray(node.items) ? node.items : (Array.isArray(node.children) ? node.children : []);
    var accKey = patchId + ":" + String(node.id || "accordion");
    var mem = getAccordionMemory(host, accKey);
    var hasExpandedList = Array.isArray(node.expandedIds);
    var singleControlledId = node.value !== undefined && node.value !== null ? String(node.value) : null;
    var root = doc.createElement("div");
    root.className = "simoder-accordion";
    if (root.style && typeof node.width === "number" && node.width > 0) {
        root.style.width = Math.round(node.width) + "px";
    }
    var itemRefs = [];
    var applyVisualState = function (entry) {
        if (entry.header.setAttribute) {
            entry.header.setAttribute("aria-expanded", entry.expanded ? "true" : "false");
        }
        entry.body.style.display = entry.expanded ? "block" : "none";
        if (entry.chevronEl && entry.chevronEl.style) {
            entry.chevronEl.style.webkitTransform = entry.expanded ? "rotate(180deg)" : "rotate(0deg)";
            entry.chevronEl.style.transform = entry.expanded ? "rotate(180deg)" : "rotate(0deg)";
        }
    };
    var _loop_1 = function (i) {
        var item = items[i];
        if (!item || typeof item !== "object") {
            return "continue";
        }
        var itemId = String(item.id || ("item_" + i));
        var isExpanded = false;
        if (item.expanded !== undefined) {
            isExpanded = item.expanded === true;
        }
        else if (item.checked !== undefined) {
            isExpanded = item.checked === true;
        }
        else if (hasExpandedList) {
            isExpanded = arrayContains(node.expandedIds, itemId);
        }
        else if (singleControlledId !== null) {
            isExpanded = singleControlledId === itemId;
        }
        else if (mem[itemId] !== undefined) {
            isExpanded = mem[itemId] === true;
        }
        else if (item.defaultExpanded === true) {
            isExpanded = true;
            mem[itemId] = true;
        }
        var itemWrap = doc.createElement("div");
        itemWrap.className = "simoder-accordion-item";
        var header = doc.createElement("div");
        header.className = (0, cva_1.cx)("simoder-accordion-header", item.disabled === true ? "simoder-accordion-header-disabled" : undefined);
        if (header.setAttribute) {
            header.setAttribute("role", "button");
            header.setAttribute("tabindex", item.disabled === true ? "-1" : "0");
            header.setAttribute("data-simoder-accordion-id", itemId);
        }
        if (item.icon) {
            var ic = (0, buttons_1.renderCustomGlyph)(doc, String(item.icon), 14);
            if (ic) {
                if (ic.el.style) {
                    ic.el.style.position = "relative";
                    ic.el.style.display = "inline-block";
                    ic.el.style.verticalAlign = "middle";
                    ic.el.style.marginRight = "6px";
                }
                header.appendChild(ic.el);
            }
        }
        var titleSpan = doc.createElement("span");
        titleSpan.className = "simoder-accordion-title Header_12_Center_Lower";
        titleSpan.textContent = String(item.label || item.title || itemId);
        header.appendChild(titleSpan);
        if (item.badge !== undefined && item.badge !== null && String(item.badge) !== "") {
            var badge = doc.createElement("span");
            badge.className = "simoder-badge simoder-badge-muted";
            badge.textContent = String(item.badge);
            header.appendChild(badge);
        }
        var chevron = (0, buttons_1.renderCustomGlyph)(doc, "chevron-down", 14);
        if (chevron) {
            if (chevron.el.style) {
                chevron.el.style.left = "auto";
                chevron.el.style.right = "8px";
                chevron.el.style.top = "6px";
            }
            header.appendChild(chevron.el);
        }
        var body = doc.createElement("div");
        body.className = "simoder-accordion-body BuildingRollover_Background_White simoder-sharp-surface";
        var bodyKids = Array.isArray(item.children) ? item.children : [];
        for (var ci = 0; ci < bodyKids.length; ci += 1) {
            body.appendChild(renderChild(bodyKids[ci]));
        }
        var entry = {
            id: itemId,
            header: header,
            body: body,
            chevronEl: chevron ? chevron.el : null,
            expanded: isExpanded,
        };
        itemRefs.push(entry);
        applyVisualState(entry);
        var toggleItem = function () {
            if (item.disabled === true) {
                return;
            }
            var nextExpanded = !entry.expanded;
            if (!multiple && nextExpanded) {
                for (var j = 0; j < itemRefs.length; j += 1) {
                    if (itemRefs[j] !== entry) {
                        itemRefs[j].expanded = false;
                        mem[itemRefs[j].id] = false;
                        applyVisualState(itemRefs[j]);
                    }
                }
            }
            entry.expanded = nextExpanded;
            mem[itemId] = nextExpanded;
            applyVisualState(entry);
            pushEvent(host, patchId, item.action || node.action || "accordion_toggle", itemId, String(nextExpanded));
        };
        (0, drawable_1.attachGameDrawable)(doc, header, {
            kind: "css",
            states: ACCORDION_STATES,
            selected: isExpanded,
            disabled: item.disabled === true,
            host: host,
            audio: {
                on: "play_entry_rollover",
                down: isExpanded ? "play_entry_close" : "play_entry_open",
            },
            onActivate: toggleItem,
        });
        header.onkeydown = function (e) {
            var code = e ? (e.keyCode || e.which) : 0;
            if (code === 13 || code === 32) {
                if (e && e.preventDefault) {
                    e.preventDefault();
                }
                toggleItem();
            }
        };
        itemWrap.appendChild(header);
        itemWrap.appendChild(body);
        root.appendChild(itemWrap);
    };
    for (var i = 0; i < items.length; i += 1) {
        _loop_1(i);
    }
    return root;
}
  },
  "./custom/buttons": function(exports, module, require) {
"use strict";
/**
 * Scalable `Custom` buttons (`RoundButton`, `Button`, `WindowControls`, `AppBar`)
 * with 1:1 Vanilla fidelity at baseline dimensions and crisp 9-slice/vector scaling.
 * Strict ES5 runtime compatibility.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.getButtonPreset = getButtonPreset;
exports.renderCustomGlyph = renderCustomGlyph;
exports.renderCustomRoundButtonNode = renderCustomRoundButtonNode;
exports.renderCustomButtonNode = renderCustomButtonNode;
var cva_1 = require("../utils/cva");
var drawable_1 = require("./drawable");
var STATE_GLYPH_COLORS = [
    "rgb(94, 94, 102)",
    "#ffffff",
    "#ffffff",
    "rgb(195, 195, 195)",
];
var ICON_GLYPH_MAP = {
    close: { glyph: "\u00D7", label: "Close" },
    minimize: { glyph: "\u2212", label: "Minimize" },
    maximize: { glyph: "\u25A1", label: "Maximize" },
    restore: { glyph: "\u29C9", label: "Restore" },
    "chevron-up": { glyph: "\u25B4", label: "Collapse" },
    "chevron-down": { glyph: "\u25BE", label: "Expand" },
    "chevron-left": { glyph: "\u2039", label: "Previous" },
    "chevron-right": { glyph: "\u203A", label: "Next" },
    play: { glyph: "\u25B6", label: "Play" },
    settings: { glyph: "\u2699", label: "Settings" },
    refresh: { glyph: "\u21BB", label: "Refresh" },
    check: { glyph: "\u2713", label: "Confirm" },
    plus: { glyph: "+", label: "Add" },
    warning: { glyph: "\u26A0", label: "Warning" },
};
var STANDARD_BUTTON_IMAGES = [
    "Graphics/Common/Buttons/Button_Standard_Medium_Normal.png",
    "Graphics/Common/Buttons/Button_Standard_Medium_Highlighted.png",
    "Graphics/Common/Buttons/Button_Standard_Medium_Selected.png",
    "Graphics/Common/Buttons/Button_Standard_Medium_Disabled.png",
];
var PLAY_BUTTON_IMAGES = [
    "Graphics/Common/Buttons/Button_HUB_Main_Normal.png",
    "Graphics/Common/Buttons/Button_HUB_Main_Highlighted.png",
    "Graphics/Common/Buttons/Button_HUB_Main_Highlighted.png",
    "Graphics/Common/Buttons/Button_HUB_Main_Normal.png",
];
function getButtonPreset(variant) {
    if (variant === "confirm" || variant === "primary") {
        return {
            images: STANDARD_BUTTON_IMAGES,
            baseW: 110,
            baseH: 25,
            insets: { top: 11, right: 18, bottom: 11, left: 18 },
            textClass: "LeaderboardButton_UC",
            normalColor: "rgb(0, 128, 0)",
            downColor: "#ffffff",
            disabledColor: "rgba(120, 130, 140, 0.75)",
            audioOn: "play_rollover",
            audioDown: "play_clickb",
        };
    }
    if (variant === "danger") {
        return {
            images: STANDARD_BUTTON_IMAGES,
            baseW: 110,
            baseH: 25,
            insets: { top: 11, right: 18, bottom: 11, left: 18 },
            textClass: "LeaderboardButton_UC",
            normalColor: "rgb(206, 15, 15)",
            downColor: "#ffffff",
            disabledColor: "rgba(120, 130, 140, 0.75)",
            audioOn: "play_rollover",
            audioDown: "play_clickb",
        };
    }
    if (variant === "play") {
        return {
            images: PLAY_BUTTON_IMAGES,
            baseW: 300,
            baseH: 74,
            insets: { top: 24, right: 38, bottom: 24, left: 38 },
            textClass: "Header_20_Center_Upper",
            normalColor: "rgb(38, 94, 148)",
            downColor: "rgb(25, 68, 112)",
            disabledColor: "rgba(120, 130, 140, 0.75)",
            audioOn: "play_rollover",
            audioDown: "play_click",
        };
    }
    return {
        images: STANDARD_BUTTON_IMAGES,
        baseW: 130,
        baseH: 28,
        insets: { top: 12, right: 20, bottom: 12, left: 20 },
        textClass: "Head_12_Cr_Vmid_UC",
        normalColor: "rgb(38, 94, 148)",
        downColor: "#ffffff",
        disabledColor: "rgba(120, 130, 140, 0.75)",
        audioOn: "play_rolloverd",
        audioDown: "play_clickd",
    };
}
function measureTextPx(doc, text, font) {
    if (!text) {
        return 0;
    }
    try {
        var canvas = doc.createElement("canvas");
        var ctx = canvas && typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
        if (ctx) {
            ctx.font = font;
            return Math.ceil(ctx.measureText(text).width);
        }
    }
    catch (_e) { }
    return Math.ceil(text.length * 7.5);
}
function drawVectorGlyph(ctx, icon, size, color) {
    var s = size;
    var mid = s / 2;
    var stroke = Math.max(1.4, s * 0.085);
    ctx.clearRect(0, 0, s, s);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = stroke;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (icon === "close") {
        var r = s * 0.22;
        ctx.beginPath();
        ctx.moveTo(mid - r, mid - r);
        ctx.lineTo(mid + r, mid + r);
        ctx.moveTo(mid + r, mid - r);
        ctx.lineTo(mid - r, mid + r);
        ctx.stroke();
        return true;
    }
    if (icon === "minimize") {
        var r = s * 0.24;
        var y = Math.round(mid + s * 0.08) + 0.5;
        ctx.beginPath();
        ctx.moveTo(mid - r, y);
        ctx.lineTo(mid + r, y);
        ctx.stroke();
        return true;
    }
    if (icon === "maximize") {
        var pad = Math.round(s * 0.28) + 0.5;
        var box = Math.max(4, s - pad * 2);
        ctx.strokeRect(pad, pad, box, box);
        ctx.fillRect(pad, pad, box, Math.max(1.5, Math.round(s * 0.1)));
        return true;
    }
    if (icon === "restore") {
        var p = Math.round(s * 0.25) + 0.5;
        var box = Math.max(4, Math.round(s * 0.38));
        var shift = Math.max(2, Math.round(s * 0.12));
        ctx.strokeRect(p + shift, p, box, box);
        ctx.strokeRect(p, p + shift, box, box);
        ctx.fillRect(p, p + shift, box, Math.max(1.5, Math.round(s * 0.08)));
        return true;
    }
    if (icon === "chevron-up" || icon === "chevron-down" || icon === "chevron-left" || icon === "chevron-right") {
        var dx = s * 0.2;
        var dy = s * 0.14;
        ctx.beginPath();
        if (icon === "chevron-down") {
            ctx.moveTo(mid - dx, mid - dy * 0.6);
            ctx.lineTo(mid, mid + dy);
            ctx.lineTo(mid + dx, mid - dy * 0.6);
        }
        else if (icon === "chevron-up") {
            ctx.moveTo(mid - dx, mid + dy * 0.6);
            ctx.lineTo(mid, mid - dy);
            ctx.lineTo(mid + dx, mid + dy * 0.6);
        }
        else if (icon === "chevron-left") {
            ctx.moveTo(mid + dy * 0.6, mid - dx);
            ctx.lineTo(mid - dy, mid);
            ctx.lineTo(mid + dy * 0.6, mid + dx);
        }
        else {
            ctx.moveTo(mid - dy * 0.6, mid - dx);
            ctx.lineTo(mid + dy, mid);
            ctx.lineTo(mid - dy * 0.6, mid + dx);
        }
        ctx.stroke();
        return true;
    }
    if (icon === "plus") {
        var r = s * 0.23;
        ctx.beginPath();
        ctx.moveTo(mid - r, mid);
        ctx.lineTo(mid + r, mid);
        ctx.moveTo(mid, mid - r);
        ctx.lineTo(mid, mid + r);
        ctx.stroke();
        return true;
    }
    if (icon === "check") {
        ctx.beginPath();
        ctx.moveTo(s * 0.27, s * 0.53);
        ctx.lineTo(s * 0.44, s * 0.7);
        ctx.lineTo(s * 0.74, s * 0.33);
        ctx.stroke();
        return true;
    }
    if (icon === "play") {
        ctx.beginPath();
        ctx.moveTo(s * 0.36, s * 0.28);
        ctx.lineTo(s * 0.72, mid);
        ctx.lineTo(s * 0.36, s * 0.72);
        ctx.closePath();
        ctx.fill();
        return true;
    }
    return false;
}
function renderCustomGlyph(doc, icon, sizePx) {
    if (!icon) {
        return null;
    }
    var key = String(icon);
    if (key.indexOf("/") !== -1 || key.indexOf("data:") === 0) {
        var img_1 = doc.createElement("img");
        img_1.className = "simoder-custom-glyph-img";
        img_1.src = (0, drawable_1.resolveGameAssetUrl)(key);
        if (img_1.setAttribute) {
            img_1.setAttribute("alt", "");
            img_1.setAttribute("draggable", "false");
            img_1.setAttribute("data-simoder-icon", key);
        }
        if (img_1.style) {
            var dim = Math.max(10, Math.round(sizePx * 0.58));
            img_1.style.width = dim + "px";
            img_1.style.height = dim + "px";
            img_1.style.position = "absolute";
            img_1.style.left = Math.round((sizePx - dim) / 2) + "px";
            img_1.style.top = Math.round((sizePx - dim) / 2) + "px";
            img_1.style.pointerEvents = "none";
        }
        return {
            el: img_1,
            updateState: function (idx) {
                if (img_1.style) {
                    img_1.style.opacity = idx === 3 ? "0.45" : "1";
                }
            },
        };
    }
    var canvas = doc.createElement("canvas");
    var ctx = canvas && typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
    if (ctx && drawVectorGlyph(ctx, key, sizePx, STATE_GLYPH_COLORS[0])) {
        canvas.width = sizePx;
        canvas.height = sizePx;
        canvas.className = "simoder-custom-glyph-canvas";
        if (canvas.setAttribute) {
            canvas.setAttribute("data-simoder-icon", key);
        }
        if (canvas.style) {
            canvas.style.position = "absolute";
            canvas.style.left = "0px";
            canvas.style.top = "0px";
            canvas.style.width = sizePx + "px";
            canvas.style.height = sizePx + "px";
            canvas.style.pointerEvents = "none";
        }
        return {
            el: canvas,
            updateState: function (idx) {
                drawVectorGlyph(ctx, key, sizePx, STATE_GLYPH_COLORS[idx] || STATE_GLYPH_COLORS[0]);
            },
        };
    }
    var span = doc.createElement("span");
    span.className = "simoder-custom-glyph";
    if (span.setAttribute) {
        span.setAttribute("data-simoder-icon", key);
    }
    var entry = ICON_GLYPH_MAP[key];
    span.textContent = entry ? entry.glyph : key;
    if (span.style) {
        span.style.display = "block";
        span.style.width = sizePx + "px";
        span.style.height = sizePx + "px";
        span.style.lineHeight = sizePx + "px";
        span.style.textAlign = "center";
        span.style.fontSize = Math.max(10, Math.round(sizePx * 0.58)) + "px";
        span.style.color = STATE_GLYPH_COLORS[0];
        span.style.pointerEvents = "none";
    }
    return {
        el: span,
        updateState: function (idx) {
            if (span.style) {
                span.style.color = STATE_GLYPH_COLORS[idx] || STATE_GLYPH_COLORS[0];
            }
        },
    };
}
/**
 * Render `Custom.RoundButton` (`kind: "custom_round_button"` / `"custom_icon_button"`).
 * Without `icon`, renders a clean 4-state sphere identical to Vanilla `Close` without `'×'`.
 */
function renderCustomRoundButtonNode(host, doc, patchId, node, renderChild, pushEvent) {
    var size = String(node.size || "md");
    var defaultSize = size === "sm" ? 18 : (size === "lg" ? 28 : 22);
    var sizePx = typeof node.width === "number" && node.width > 0
        ? Math.round(node.width)
        : (typeof node.height === "number" && node.height > 0 ? Math.round(node.height) : defaultSize);
    var shape = node.shape === "square" ? "square" : "round";
    var placement = node.placement === "top-right" ? "top-right" : "inline";
    var isDisabled = node.disabled === true;
    var iconKey = node.icon !== undefined && node.icon !== null && String(node.icon).length > 0
        ? String(node.icon)
        : null;
    var root = doc.createElement("div");
    root.className = (0, cva_1.cx)("simoder-custom-round-btn", shape === "round" ? "simoder-icon-btn-round" : "simoder-icon-btn-square", placement === "top-right" ? "simoder-close-btn" : "simoder-close-btn simoder-close-btn-inline", isDisabled ? "simoder-close-btn-disabled" : undefined);
    if (root.setAttribute) {
        root.setAttribute("role", "button");
        root.setAttribute("tabindex", isDisabled ? "-1" : "0");
        var reg = iconKey ? ICON_GLYPH_MAP[iconKey] : null;
        root.setAttribute("aria-label", String(node.tooltip || (reg ? reg.label : "Button")));
        if (node.action && !isDisabled) {
            root.setAttribute("data-simoder-native-action", String(node.action));
        }
        if (node.tooltip) {
            root.setAttribute("title", String(node.tooltip));
        }
        if (iconKey) {
            root.setAttribute("data-simoder-icon", iconKey);
        }
    }
    if (root.style) {
        root.style.position = placement === "top-right" ? "absolute" : "relative";
        root.style.width = sizePx + "px";
        root.style.height = sizePx + "px";
        root.style.borderRadius = shape === "round" ? "9999px" : "4px";
        root.style.cursor = isDisabled ? "default" : "pointer";
    }
    var glyph = renderCustomGlyph(doc, iconKey, sizePx);
    if (glyph) {
        root.appendChild(glyph.el);
    }
    var children = Array.isArray(node.children) ? node.children : [];
    for (var i = 0; i < children.length; i += 1) {
        root.appendChild(renderChild(children[i]));
    }
    var onActivate = function () {
        if (isDisabled) {
            return;
        }
        if (node.nativeMaximize === true && typeof window !== "undefined") {
            var wh = window.__simoderWindowHost;
            if (wh && typeof wh.toggleMaximize === "function") {
                wh.toggleMaximize();
            }
        }
        pushEvent(host, patchId, node.action || "click", node.id || "round_btn", null);
    };
    return (0, drawable_1.attachCleanRoundButtonDrawable)(doc, root, {
        sizePx: sizePx,
        disabled: isDisabled,
        selected: node.selected === true || node.checked === true,
        host: host,
        audio: {
            on: "play_rolloverb",
            down: iconKey === "close" ? "play_close" : "play_clickb",
        },
        onActivate: onActivate,
        onStateChange: function (idx) {
            if (glyph) {
                glyph.updateState(idx);
            }
        },
    });
}
/**
 * Render `Custom.Button` (`kind: "custom_button"`) with 1:1 Vanilla parity at baseline
 * dimensions and 9-slice scaling without image stretching when resized.
 */
function renderCustomButtonNode(host, doc, patchId, node, renderChild, pushEvent) {
    var variant = String(node.variant || node.tone || "standard");
    var preset = getButtonPreset(variant);
    var isDisabled = node.disabled === true;
    var labelText = String(node.label || "") + (node.badge ? " (" + String(node.badge) + ")" : "");
    var targetH = typeof node.height === "number" && node.height > 0
        ? Math.round(node.height)
        : (node.appearance && typeof node.appearance.height === "number" && node.appearance.height > 0
            ? Math.round(node.appearance.height)
            : preset.baseH);
    var targetW = typeof node.width === "number" && node.width > 0 ? Math.round(node.width) : preset.baseW;
    if (node.width === undefined && labelText) {
        var measured = measureTextPx(doc, labelText.toUpperCase(), "bold 12px EAAGSimCityStdBk, Arial, sans-serif");
        var iconPad = node.icon ? 20 : 0;
        if (measured + 28 + iconPad > targetW) {
            targetW = measured + 28 + iconPad;
        }
    }
    var root = doc.createElement("div");
    root.className = (0, cva_1.cx)("simoder-btn simoder-custom-btn", isDisabled ? "simoder-custom-btn-disabled" : undefined);
    if (root.setAttribute) {
        root.setAttribute("role", "button");
        root.setAttribute("tabindex", isDisabled ? "-1" : "0");
        root.setAttribute("aria-disabled", isDisabled ? "true" : "false");
        if (node.action && !isDisabled) {
            root.setAttribute("data-simoder-native-action", String(node.action));
        }
        if (node.tooltip) {
            root.setAttribute("title", String(node.tooltip));
        }
    }
    if (root.style) {
        root.style.position = "relative";
        root.style.display = "inline-block";
        root.style.verticalAlign = "middle";
        root.style.width = targetW + "px";
        root.style.height = targetH + "px";
        root.style.lineHeight = targetH + "px";
        root.style.boxSizing = "border-box";
        root.style.textAlign = "center";
        root.style.cursor = isDisabled ? "default" : "pointer";
        root.style.overflow = "hidden";
    }
    var glyph = null;
    if (node.icon) {
        var gSize = Math.max(12, Math.min(20, targetH - 6));
        glyph = renderCustomGlyph(doc, String(node.icon), gSize);
        if (glyph) {
            if (glyph.el.style) {
                glyph.el.style.left = "10px";
                glyph.el.style.top = Math.round((targetH - gSize) / 2) + "px";
            }
            root.appendChild(glyph.el);
        }
    }
    var lbl = doc.createElement("span");
    lbl.className = (0, cva_1.cx)("simoder-custom-btn-label", preset.textClass);
    lbl.textContent = labelText;
    if (lbl.style) {
        lbl.style.position = "relative";
        lbl.style.zIndex = "2";
        lbl.style.display = "block";
        lbl.style.width = "100%";
        lbl.style.height = targetH + "px";
        lbl.style.lineHeight = targetH + "px";
        lbl.style.padding = node.icon ? "0 12px 0 28px" : "0 12px";
        lbl.style.boxSizing = "border-box";
        lbl.style.whiteSpace = "nowrap";
        lbl.style.overflow = "hidden";
        lbl.style.textOverflow = "ellipsis";
        lbl.style.pointerEvents = "none";
        lbl.style.color = isDisabled ? preset.disabledColor : preset.normalColor;
    }
    root.appendChild(lbl);
    var children = Array.isArray(node.children) ? node.children : [];
    for (var i = 0; i < children.length; i += 1) {
        root.appendChild(renderChild(children[i]));
    }
    var activate = function () {
        if (isDisabled) {
            return;
        }
        if (node.text && typeof window.__simoderCopyText === "function") {
            window.__simoderCopyText(String(node.text));
        }
        pushEvent(host, patchId, node.action || "click", node.id || "custom_btn", null);
    };
    root.__simoderTriggerLabel = String(node.label || "");
    root.__simoderTriggerBadge = String(node.badge || "");
    root.__simoderActivate = activate;
    return (0, drawable_1.attachScalableImageStates)(doc, root, {
        states: preset.images,
        baselineWidth: preset.baseW,
        baselineHeight: preset.baseH,
        targetWidth: targetW,
        targetHeight: targetH,
        insets: preset.insets,
        selected: node.checked === true || node.selected === true,
        disabled: isDisabled,
        host: host,
        audio: { on: preset.audioOn, down: preset.audioDown },
        onActivate: activate,
        onStateChange: function (idx) {
            if (lbl.style) {
                lbl.style.color = idx === 3
                    ? preset.disabledColor
                    : (idx === 2 ? preset.downColor : preset.normalColor);
            }
            if (glyph) {
                glyph.updateState(idx);
            }
        },
    });
}
/**
 * Render the Launcher `Close-Button_Tab.png` window controls tray (`kind: "custom_window_controls"`).
 * At `N = 2` (`Minimize` + `Close`) with `22px` buttons, width is `106×33` (1:1 Vanilla).
 * With `Maximize/Restore` (`N = 3`), width scales cleanly via 9-slice to `133×33`.
 */
  },
  "./custom/chrome": function(exports, module, require) {
"use strict";
/**
 * Launcher-style window chrome (`WindowControls` `Close-Button_Tab.png` tray and pinned `AppBar`)
 * for `Simoder-Base` `Custom.*` suite (strict ES5 compatible).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderCustomWindowControlsNode = renderCustomWindowControlsNode;
exports.renderCustomAppBarNode = renderCustomAppBarNode;
var buttons_1 = require("./buttons");
var drawable_1 = require("./drawable");
var WINDOW_TAB_IMAGES = [
    "Graphics/Launcher/Close-Button_Tab.png",
];
/**
 * Render the Launcher `Close-Button_Tab.png` window controls tray (`kind: "custom_window_controls"`).
 * At `N = 2` (`Minimize` + `Close`) with `22px` buttons, width is `106×33` (1:1 Vanilla).
 * With `Maximize/Restore` (`N = 3`), width scales cleanly via 9-slice to `133×33`.
 */
function renderCustomWindowControlsNode(host, doc, patchId, node, renderChild, pushEvent) {
    var btnSize = typeof node.buttonSize === "number" && node.buttonSize > 0 ? Math.round(node.buttonSize) : 22;
    var gap = Math.max(3, Math.round(btnSize * 0.22));
    var leftPad = Math.round(btnSize * 1.82);
    var rightPad = Math.round(btnSize * 0.77);
    var trayH = typeof node.height === "number" && node.height > 0 ? Math.round(node.height) : Math.round(btnSize * 1.5);
    var winHost = typeof window !== "undefined" ? window.__simoderWindowHost : null;
    var isMaximized = node.maximized === true || (winHost && typeof winHost.isMaximized === "function" && winHost.isMaximized() === true);
    var buttonEls = [];
    var explicitChildren = Array.isArray(node.children) ? node.children : [];
    if (explicitChildren.length > 0) {
        for (var i = 0; i < explicitChildren.length; i += 1) {
            buttonEls.push(renderChild(explicitChildren[i]));
        }
    }
    else {
        if (node.minimizable !== false) {
            buttonEls.push((0, buttons_1.renderCustomRoundButtonNode)(host, doc, patchId, {
                id: node.minimizeId || "window_minimize",
                action: node.minimizeAction || "minimize",
                icon: "minimize",
                width: btnSize,
                height: btnSize,
                tooltip: node.minimizeTooltip || "Minimize",
            }, renderChild, pushEvent));
        }
        if (node.maximizable === true) {
            buttonEls.push((0, buttons_1.renderCustomRoundButtonNode)(host, doc, patchId, {
                id: node.maximizeId || "window_maximize",
                action: node.maximizeAction || "maximize",
                icon: isMaximized ? "restore" : "maximize",
                width: btnSize,
                height: btnSize,
                nativeMaximize: node.nativeMaximize !== false,
                tooltip: isMaximized ? (node.restoreTooltip || "Restore") : (node.maximizeTooltip || "Maximize"),
            }, renderChild, pushEvent));
        }
        if (node.closable !== false) {
            buttonEls.push((0, buttons_1.renderCustomRoundButtonNode)(host, doc, patchId, {
                id: node.closeId || "window_close",
                action: node.closeAction || "close",
                icon: "close",
                width: btnSize,
                height: btnSize,
                tooltip: node.closeTooltip || "Close",
            }, renderChild, pushEvent));
        }
    }
    var count = Math.max(1, buttonEls.length);
    var autoW = leftPad + count * btnSize + (count - 1) * gap + rightPad;
    var trayW = typeof node.width === "number" && node.width > 0 ? Math.round(node.width) : autoW;
    var tray = doc.createElement("div");
    tray.className = "simoder-window-controls-tray";
    if (tray.style) {
        tray.style.position = node.inline === true ? "relative" : "absolute";
        if (node.inline !== true) {
            tray.style.top = "0px";
            tray.style.right = "0px";
        }
        tray.style.display = node.inline === true ? "inline-block" : "block";
        tray.style.width = trayW + "px";
        tray.style.height = trayH + "px";
        tray.style.boxSizing = "border-box";
    }
    (0, drawable_1.attachScalableImageStates)(doc, tray, {
        states: WINDOW_TAB_IMAGES,
        baselineWidth: 106,
        baselineHeight: 33,
        targetWidth: trayW,
        targetHeight: trayH,
        insets: { top: 6, right: 12, bottom: 8, left: 34 },
        interactive: false,
        host: host,
    });
    var btnTop = Math.max(2, Math.round((trayH - btnSize) / 2));
    for (var i = 0; i < buttonEls.length; i += 1) {
        var btn = buttonEls[i];
        if (btn && btn.style) {
            btn.style.position = "absolute";
            btn.style.top = btnTop + "px";
            btn.style.left = (leftPad + i * (btnSize + gap)) + "px";
            btn.style.right = "auto";
            btn.style.zIndex = "3";
        }
        tray.appendChild(btn);
    }
    return tray;
}
/**
 * Render a pinned full-width Launcher-style `AppBar` (`kind: "custom_app_bar"` / `"app_bar"`).
 * Supports native window dragging, `dblclick` maximize/restore, integrated toolbar, and
 * top-right `Close-Button_Tab.png` window controls.
 */
function renderCustomAppBarNode(host, doc, patchId, node, renderChild, pushEvent) {
    var bar = doc.createElement("div");
    bar.className = "simoder-custom-appbar Panel_Header simoder-sharp-header";
    var dragTargetId = String(node.dragTarget || node.titleId || (node.id ? node.id + "_drag" : "appbar_drag_target"));
    var topStrip = doc.createElement("div");
    topStrip.className = "simoder-custom-appbar-top";
    topStrip.id = dragTargetId;
    if (topStrip.setAttribute) {
        topStrip.setAttribute("data-simoder-target", dragTargetId);
    }
    var titleSpan = doc.createElement("span");
    titleSpan.className = "simoder-custom-appbar-title textRegionHeader";
    titleSpan.textContent = String(node.title || node.label || "");
    topStrip.appendChild(titleSpan);
    topStrip.onmousedown = function (e) {
        if (e && e.defaultPrevented) {
            return;
        }
        var tgt = e ? (e.target || e.srcElement) : null;
        if (tgt && tgt.closest && tgt.closest("button,input,select,textarea,[role='button'],.simoder-window-controls-tray")) {
            return;
        }
        var wh = typeof window !== "undefined" ? window.__simoderWindowHost : null;
        if (wh && typeof wh.drag === "function") {
            wh.drag();
        }
        else if (wh && typeof wh.dragWindow === "function") {
            wh.dragWindow();
        }
    };
    topStrip.ondblclick = function (e) {
        if (e && e.defaultPrevented) {
            return;
        }
        var tgt = e ? (e.target || e.srcElement) : null;
        if (tgt && tgt.closest && tgt.closest("button,input,select,textarea,[role='button'],.simoder-window-controls-tray")) {
            return;
        }
        var wh = typeof window !== "undefined" ? window.__simoderWindowHost : null;
        if (wh && typeof wh.toggleMaximize === "function") {
            wh.toggleMaximize();
        }
        if (node.maximizeAction) {
            pushEvent(host, patchId, node.maximizeAction, dragTargetId, null);
        }
    };
    bar.appendChild(topStrip);
    var wcSpec = node.windowControls && typeof node.windowControls === "object"
        ? node.windowControls
        : (node.closable !== false || node.minimizable || node.maximizable
            ? {
                minimizable: node.minimizable !== false,
                maximizable: node.maximizable === true,
                maximized: node.maximized === true,
                closable: node.closable !== false,
                minimizeId: node.minimizeId,
                minimizeAction: node.minimizeAction,
                maximizeId: node.maximizeId,
                maximizeAction: node.maximizeAction,
                closeId: node.closeId,
                closeAction: node.closeAction,
            }
            : null);
    if (wcSpec) {
        var controls = renderCustomWindowControlsNode(host, doc, patchId, wcSpec, renderChild, pushEvent);
        bar.appendChild(controls);
    }
    var toolbarNodes = Array.isArray(node.toolbar) ? node.toolbar : (Array.isArray(node.children) ? node.children : []);
    if (toolbarNodes.length > 0) {
        var tb = doc.createElement("div");
        tb.className = "simoder-custom-appbar-toolbar";
        for (var i = 0; i < toolbarNodes.length; i += 1) {
            tb.appendChild(renderChild(toolbarNodes[i]));
        }
        bar.appendChild(tb);
    }
    return bar;
}
  },
  "./custom/drawable": function(exports, module, require) {
"use strict";
/**
 * Scalable 4/8-state image, 9-slice, and clean round-button drawable engine
 * for `Simoder-Base` custom UI primitives (strict ES5 compatible).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveGameAssetUrl = resolveGameAssetUrl;
exports.attachScalableImageStates = attachScalableImageStates;
exports.attachCleanRoundButtonDrawable = attachCleanRoundButtonDrawable;
var scrui_adapter_1 = require("../scrui-adapter");
var CLOSE_STATE_IMAGES = [
    "Graphics/Common/Buttons/Button_Close_Window_Normal.png",
    "Graphics/Common/Buttons/Button_Close_Window_Highlight.png",
    "Graphics/Common/Buttons/Button_Close_Window_Selected.png",
    "Graphics/Common/Buttons/Button_Close_Window_Disabled.png",
];
var MINIMIZE_STATE_IMAGES = [
    "Graphics/Common/Buttons/Button_Minimize_Window_Normal.png",
    "Graphics/Common/Buttons/Button_Minimize_Window_Highlight.png",
    "Graphics/Common/Buttons/Button_Minimize_Window_Selected.png",
    "Graphics/Common/Buttons/Button_Minimize_Window_Disabled.png",
];
var MAX_CACHE_ENTRIES = 256;
function resolveGameAssetUrl(raw) {
    if (!raw || String(raw).toLowerCase() === "none") {
        return "";
    }
    var str = String(raw);
    if (str.indexOf("data:") === 0 || str.indexOf("/game/asset/") === 0) {
        return str;
    }
    var clean = str.replace(/^(\.\.\/)+/, "").replace(/^\/+/, "");
    if (typeof window !== "undefined" && window.__simoderMockPhase === "app.window") {
        return "/game/asset/" + clean;
    }
    return clean;
}
function getCache(host, prop) {
    if (!host) {
        return { keys: [], map: {} };
    }
    if (!host[prop]) {
        host[prop] = { keys: [], map: {} };
    }
    return host[prop];
}
function cacheSet(cache, key, val) {
    if (cache.map[key] === undefined) {
        if (cache.keys.length >= MAX_CACHE_ENTRIES) {
            var oldest = cache.keys.shift();
            if (oldest !== undefined) {
                delete cache.map[oldest];
            }
        }
        cache.keys.push(key);
    }
    cache.map[key] = val;
}
function loadCachedImage(host, url, onLoad) {
    if (!url || typeof Image === "undefined") {
        return null;
    }
    var cache = getCache(host, "__simoderCustomImageCache");
    var existing = cache.map[url];
    if (existing) {
        if (existing.complete && existing.naturalWidth > 0) {
            return existing;
        }
        if (existing.__waiters) {
            existing.__waiters.push(onLoad);
        }
        return null;
    }
    var img = new Image();
    img.__waiters = [onLoad];
    img.onload = function () {
        var waiters = img.__waiters || [];
        img.__waiters = null;
        for (var i = 0; i < waiters.length; i += 1) {
            try {
                waiters[i](img);
            }
            catch (_e) { }
        }
    };
    img.onerror = function () {
        img.__waiters = null;
    };
    cacheSet(cache, url, img);
    img.src = url;
    if (img.complete && img.naturalWidth > 0) {
        img.__waiters = null;
        return img;
    }
    return null;
}
function clampStateIndex(stateIdx, len, selected) {
    if (len <= 0) {
        return 0;
    }
    var target = stateIdx;
    if (selected) {
        if (stateIdx === 1) {
            target = 5;
        }
        else if (stateIdx === 2) {
            target = 6;
        }
        else if (stateIdx === 3) {
            target = 7;
        }
        else {
            target = 4;
        }
    }
    if (target >= len) {
        target = selected && len > 4 ? 4 : Math.min(stateIdx, len - 1);
    }
    return Math.max(0, Math.min(target, len - 1));
}
function clearSlicePieces(el) {
    if (!el || !el.childNodes) {
        return;
    }
    for (var i = el.childNodes.length - 1; i >= 0; i -= 1) {
        var ch = el.childNodes[i];
        if (ch && ch.getAttribute && ch.getAttribute("data-simoder-slice-piece") !== null) {
            el.removeChild(ch);
        }
    }
}
function clampInsets(insets, w, h) {
    var left = Math.max(0, Math.round(insets.left));
    var right = Math.max(0, Math.round(insets.right));
    var top = Math.max(0, Math.round(insets.top));
    var bottom = Math.max(0, Math.round(insets.bottom));
    if (left + right > w) {
        var halfW = Math.floor(w / 2);
        left = Math.min(left, halfW);
        right = Math.min(right, w - left);
    }
    if (top + bottom > h) {
        var halfH = Math.floor(h / 2);
        top = Math.min(top, halfH);
        bottom = Math.min(bottom, h - top);
    }
    return { top: top, right: right, bottom: bottom, left: left };
}
function renderNineSliceCanvasDataUrl(doc, host, img, url, baseW, baseH, targetW, targetH, insets) {
    var cache = getCache(host, "__simoderNineSliceUrlCache");
    var key = [url, targetW, targetH, insets.top, insets.right, insets.bottom, insets.left].join("|");
    if (cache.map[key]) {
        return cache.map[key];
    }
    try {
        var canvas = doc.createElement("canvas");
        if (!canvas || typeof canvas.getContext !== "function") {
            return null;
        }
        canvas.width = targetW;
        canvas.height = targetH;
        var ctx = canvas.getContext("2d");
        if (!ctx || typeof ctx.drawImage !== "function") {
            return null;
        }
        var natW = img.naturalWidth || baseW;
        var natH = img.naturalHeight || baseH;
        var sxScale = baseW > 0 ? natW / baseW : 1;
        var syScale = baseH > 0 ? natH / baseH : 1;
        var srcL = Math.max(0, Math.min(Math.floor(natW / 2), Math.round(insets.left * sxScale)));
        var srcR = Math.max(0, Math.min(Math.floor(natW / 2), Math.round(insets.right * sxScale)));
        var srcT = Math.max(0, Math.min(Math.floor(natH / 2), Math.round(insets.top * syScale)));
        var srcB = Math.max(0, Math.min(Math.floor(natH / 2), Math.round(insets.bottom * syScale)));
        var srcMidW = Math.max(1, natW - srcL - srcR);
        var srcMidH = Math.max(1, natH - srcT - srcB);
        var dst = clampInsets(insets, targetW, targetH);
        var dstMidW = Math.max(0, targetW - dst.left - dst.right);
        var dstMidH = Math.max(0, targetH - dst.top - dst.bottom);
        var sx = [0, srcL, natW - srcR];
        var sw = [srcL, srcMidW, srcR];
        var sy = [0, srcT, natH - srcB];
        var sh = [srcT, srcMidH, srcB];
        var dx = [0, dst.left, targetW - dst.right];
        var dw = [dst.left, dstMidW, dst.right];
        var dy = [0, dst.top, targetH - dst.bottom];
        var dh = [dst.top, dstMidH, dst.bottom];
        for (var r = 0; r < 3; r += 1) {
            if (sh[r] <= 0 || dh[r] <= 0) {
                continue;
            }
            for (var c = 0; c < 3; c += 1) {
                if (sw[c] <= 0 || dw[c] <= 0) {
                    continue;
                }
                ctx.drawImage(img, sx[c], sy[r], sw[c], sh[r], dx[c], dy[r], dw[c], dh[r]);
            }
        }
        var dataUrl = canvas.toDataURL("image/png");
        cacheSet(cache, key, dataUrl);
        return dataUrl;
    }
    catch (_e) {
        return null;
    }
}
function renderNineSliceDomFallback(doc, el, url, baseW, baseH, targetW, targetH, insets) {
    clearSlicePieces(el);
    if (!url) {
        return;
    }
    var dst = clampInsets(insets, targetW, targetH);
    var dstMidW = Math.max(0, targetW - dst.left - dst.right);
    var dstMidH = Math.max(0, targetH - dst.top - dst.bottom);
    var srcMidW = Math.max(1, baseW - insets.left - insets.right);
    var srcMidH = Math.max(1, baseH - insets.top - insets.bottom);
    var scaleX = dstMidW > 0 ? dstMidW / srcMidW : 1;
    var scaleY = dstMidH > 0 ? dstMidH / srcMidH : 1;
    var dx = [0, dst.left, targetW - dst.right];
    var dw = [dst.left, dstMidW, dst.right];
    var dy = [0, dst.top, targetH - dst.bottom];
    var dh = [dst.top, dstMidH, dst.bottom];
    var firstNonSlice = el.firstChild || null;
    var idx = 0;
    for (var r = 0; r < 3; r += 1) {
        for (var c = 0; c < 3; c += 1) {
            if (dw[c] <= 0 || dh[r] <= 0) {
                idx += 1;
                continue;
            }
            var piece = doc.createElement("div");
            if (piece.setAttribute) {
                piece.setAttribute("data-simoder-slice-piece", String(idx));
            }
            if (piece.style) {
                piece.style.position = "absolute";
                piece.style.left = dx[c] + "px";
                piece.style.top = dy[r] + "px";
                piece.style.width = dw[c] + "px";
                piece.style.height = dh[r] + "px";
                piece.style.pointerEvents = "none";
                piece.style.backgroundImage = "url('" + url + "')";
                piece.style.backgroundRepeat = "no-repeat";
                var bgW = c === 1 ? Math.round(baseW * scaleX) : baseW;
                var bgH = r === 1 ? Math.round(baseH * scaleY) : baseH;
                var bgX = c === 0 ? 0 : (c === 1 ? -Math.round(insets.left * scaleX) : -(baseW - dst.right));
                var bgY = r === 0 ? 0 : (r === 1 ? -Math.round(insets.top * scaleY) : -(baseH - dst.bottom));
                piece.style.backgroundSize = bgW + "px " + bgH + "px";
                piece.style.backgroundPosition = bgX + "px " + bgY + "px";
            }
            if (firstNonSlice) {
                el.insertBefore(piece, firstNonSlice);
            }
            else {
                el.appendChild(piece);
            }
            idx += 1;
        }
    }
}
function playDrawableAudio(host, audio, kind) {
    if (audio) {
        var direct = kind === "on"
            ? audio.on
            : (kind === "off" ? audio.off : (kind === "down" ? audio.down : audio.up));
        if ((0, scrui_adapter_1.playSoundById)(direct || null)) {
            return;
        }
    }
    if (host) {
        if (kind === "on") {
            (0, scrui_adapter_1.playNativeSound)(host, "hover");
        }
        else if (kind === "down") {
            (0, scrui_adapter_1.playNativeSound)(host, "down");
        }
    }
}
function attachButtonInputHandlers(el, disabled, host, audio, paint, onActivate) {
    if (disabled) {
        paint(3);
        return;
    }
    paint(0);
    el.onmouseover = function () {
        if (el.__simoderHover) {
            return;
        }
        el.__simoderHover = true;
        playDrawableAudio(host, audio, "on");
        paint(el.__simoderDown ? 2 : 1);
    };
    el.onmouseout = function (e) {
        var rel = e ? (e.relatedTarget || e.toElement) : null;
        if (rel && el.contains && (rel === el || el.contains(rel))) {
            return;
        }
        if (el.__simoderHover) {
            el.__simoderHover = false;
            el.__simoderDown = false;
            playDrawableAudio(host, audio, "off");
            paint(0);
        }
    };
    el.onmousedown = function (e) {
        if (e && typeof e.button === "number" && e.button !== 0) {
            return;
        }
        el.__simoderDown = true;
        el.__simoderPlayedDown = true;
        playDrawableAudio(host, audio, "down");
        paint(2);
    };
    el.onmouseup = function () {
        if (el.__simoderDown) {
            el.__simoderDown = false;
            playDrawableAudio(host, audio, "up");
            paint(el.__simoderHover ? 1 : 0);
        }
    };
    if (typeof onActivate === "function") {
        el.onclick = function () {
            if (!el.__simoderPlayedDown) {
                playDrawableAudio(host, audio, "down");
            }
            el.__simoderPlayedDown = false;
            onActivate();
            if (typeof el.blur === "function") {
                try {
                    el.blur();
                }
                catch (_e) { }
            }
        };
        el.onkeydown = function (e) {
            var code = e ? (e.keyCode || e.which) : 0;
            if (code === 13 || code === 32) {
                if (e && e.preventDefault) {
                    e.preventDefault();
                }
                playDrawableAudio(host, audio, "down");
                onActivate();
            }
        };
    }
}
/**
 * Attach a 4/8-state game image onto `el` using strict 1:1 rendering at Vanilla dimensions
 * and automatic 9-slice scaling when `targetWidth` or `targetHeight` differs.
 */
function attachScalableImageStates(doc, el, spec) {
    var states = spec.states || [];
    var baseW = Math.max(1, Math.round(spec.baselineWidth));
    var baseH = Math.max(1, Math.round(spec.baselineHeight));
    var targetW = Math.max(1, Math.round(spec.targetWidth || baseW));
    var targetH = Math.max(1, Math.round(spec.targetHeight || baseH));
    var isOneToOne = targetW === baseW && targetH === baseH;
    var defaultCap = Math.max(4, Math.floor(Math.min(baseW, baseH) * 0.42));
    var insets = spec.insets || {
        top: defaultCap,
        right: defaultCap,
        bottom: defaultCap,
        left: defaultCap,
    };
    if (el.setAttribute) {
        el.setAttribute("data-simoder-slice-mode", isOneToOne ? "1to1" : "9slice");
    }
    if (el.style) {
        el.style.outline = "none";
        if (!el.style.position || el.style.position === "static") {
            el.style.position = "relative";
        }
    }
    var currentEffective = spec.disabled ? 3 : 0;
    var paint = function (rawIdx) {
        var effective = spec.disabled ? 3 : rawIdx;
        currentEffective = effective;
        var idx = clampStateIndex(effective, states.length, spec.selected === true);
        var url = resolveGameAssetUrl(states[idx] || states[0] || "");
        if (typeof spec.onStateChange === "function") {
            spec.onStateChange(effective);
        }
        if (isOneToOne || !url) {
            clearSlicePieces(el);
            if (el.style) {
                el.style.backgroundImage = url ? "url('" + url + "')" : "none";
                el.style.backgroundSize = "100% 100%";
                el.style.backgroundRepeat = "no-repeat";
                el.style.backgroundPosition = "0 0";
            }
            return;
        }
        var loaded = loadCachedImage(spec.host, url, function () {
            if (currentEffective === effective) {
                paint(effective);
            }
        });
        if (loaded) {
            var slicedUrl = renderNineSliceCanvasDataUrl(doc, spec.host, loaded, url, baseW, baseH, targetW, targetH, insets);
            if (slicedUrl && el.style) {
                clearSlicePieces(el);
                el.style.backgroundImage = "url('" + slicedUrl + "')";
                el.style.backgroundSize = "100% 100%";
                el.style.backgroundRepeat = "no-repeat";
                el.style.backgroundPosition = "0 0";
                return;
            }
        }
        if (el.style) {
            el.style.backgroundImage = "none";
        }
        renderNineSliceDomFallback(doc, el, url, baseW, baseH, targetW, targetH, insets);
    };
    var interactive = spec.interactive !== undefined
        ? spec.interactive
        : (typeof spec.onActivate === "function" || states.length > 1);
    if (!interactive) {
        paint(spec.disabled ? 3 : 0);
        return el;
    }
    attachButtonInputHandlers(el, spec.disabled === true, spec.host, spec.audio, paint, spec.onActivate);
    return el;
}
function buildCleanRoundDataUrl(doc, host, closeImg, minImg, stateIdx, targetSize) {
    var cache = getCache(host, "__simoderCleanRoundCache");
    var key = String(stateIdx) + ":" + String(targetSize);
    if (cache.map[key]) {
        return cache.map[key];
    }
    try {
        var w = 55;
        var h = 55;
        var tmpC = doc.createElement("canvas");
        var tmpM = doc.createElement("canvas");
        var out = doc.createElement("canvas");
        if (!tmpC || !tmpM || !out || typeof tmpC.getContext !== "function") {
            return null;
        }
        tmpC.width = w;
        tmpC.height = h;
        tmpM.width = w;
        tmpM.height = h;
        var ctxC = tmpC.getContext("2d");
        var ctxM = tmpM.getContext("2d");
        var ctxOut = out.getContext("2d");
        if (!ctxC || !ctxM || !ctxOut || typeof ctxC.getImageData !== "function") {
            return null;
        }
        ctxC.drawImage(closeImg, 0, 0, w, h);
        ctxM.drawImage(minImg, 0, 0, w, h);
        var pxC = ctxC.getImageData(0, 0, w, h).data;
        var pxM = ctxM.getImageData(0, 0, w, h).data;
        var cleanImg = ctxC.createImageData(w, h);
        var dst = cleanImg.data;
        for (var y = 0; y < h; y += 1) {
            for (var x = 0; x < w; x += 1) {
                var off = (y * w + x) * 4;
                if (y < 29 || y > 34) {
                    dst[off] = pxM[off];
                    dst[off + 1] = pxM[off + 1];
                    dst[off + 2] = pxM[off + 2];
                    dst[off + 3] = pxM[off + 3];
                }
                else if (x < 12 || x > 42 || Math.abs(Math.abs(x - 27) - (y - 27)) > 4) {
                    dst[off] = pxC[off];
                    dst[off + 1] = pxC[off + 1];
                    dst[off + 2] = pxC[off + 2];
                    dst[off + 3] = pxC[off + 3];
                }
                else {
                    var t = (y - 28) / 7;
                    var topOff = (28 * w + x) * 4;
                    var botOff = (35 * w + x) * 4;
                    dst[off] = Math.round(pxM[topOff] + (pxM[botOff] - pxM[topOff]) * t);
                    dst[off + 1] = Math.round(pxM[topOff + 1] + (pxM[botOff + 1] - pxM[topOff + 1]) * t);
                    dst[off + 2] = Math.round(pxM[topOff + 2] + (pxM[botOff + 2] - pxM[topOff + 2]) * t);
                    dst[off + 3] = Math.round(pxM[topOff + 3] + (pxM[botOff + 3] - pxM[topOff + 3]) * t);
                }
            }
        }
        ctxC.putImageData(cleanImg, 0, 0);
        out.width = targetSize;
        out.height = targetSize;
        ctxOut.drawImage(tmpC, 0, 0, targetSize, targetSize);
        var url = out.toDataURL("image/png");
        cacheSet(cache, key, url);
        return url;
    }
    catch (_e) {
        return null;
    }
}
/**
 * Attach a 4-state generic round button sphere reconstructed cleanly without `'×'` or `'−'`.
 * At `22px` it matches Vanilla `Close` 1:1; at any other size it scales crisply in canvas.
 */
function attachCleanRoundButtonDrawable(doc, el, spec) {
    var sizePx = Math.max(12, Math.round(spec.sizePx || 22));
    var isOneToOne = sizePx === 22;
    if (el.setAttribute) {
        el.setAttribute("data-simoder-slice-mode", isOneToOne ? "1to1" : "scaled");
    }
    if (el.style) {
        el.style.outline = "none";
        el.style.width = sizePx + "px";
        el.style.height = sizePx + "px";
    }
    var currentEffective = spec.disabled ? 3 : 0;
    var paint = function (rawIdx) {
        var effective = spec.disabled ? 3 : rawIdx;
        currentEffective = effective;
        if (typeof spec.onStateChange === "function") {
            spec.onStateChange(effective);
        }
        var closeUrl = resolveGameAssetUrl(CLOSE_STATE_IMAGES[effective]);
        var minUrl = resolveGameAssetUrl(MINIMIZE_STATE_IMAGES[effective]);
        var triggerRepaint = function () {
            if (currentEffective === effective) {
                paint(effective);
            }
        };
        var closeImg = loadCachedImage(spec.host, closeUrl, triggerRepaint);
        var minImg = loadCachedImage(spec.host, minUrl, triggerRepaint);
        if (closeImg && minImg) {
            var cleanUrl = buildCleanRoundDataUrl(doc, spec.host, closeImg, minImg, effective, sizePx);
            if (cleanUrl && el.style) {
                el.style.backgroundImage = "url('" + cleanUrl + "')";
                el.style.backgroundSize = "100% 100%";
                el.style.backgroundRepeat = "no-repeat";
                return;
            }
        }
        if (el.style) {
            el.style.backgroundImage = minUrl ? "url('" + minUrl + "')" : "none";
            el.style.backgroundSize = "100% 100%";
            el.style.backgroundRepeat = "no-repeat";
        }
    };
    attachButtonInputHandlers(el, spec.disabled === true, spec.host, spec.audio, paint, spec.onActivate);
    return el;
}
  },
  "./custom/forms": function(exports, module, require) {
"use strict";
/**
 * Scalable `Custom` form widgets (`ComboBox` with portal, standalone `Slider`,
 * and `Keybind` capture) for `Simoder-Base` (strict ES5 compatible).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.closeCustomComboPortal = closeCustomComboPortal;
exports.positionCustomComboPortal = positionCustomComboPortal;
exports.renderCustomComboBoxNode = renderCustomComboBoxNode;
exports.renderCustomSliderNode = renderCustomSliderNode;
exports.renderCustomKeybindNode = renderCustomKeybindNode;
var cva_1 = require("../utils/cva");
var slider_drag_1 = require("../utils/slider-drag");
var scrui_adapter_1 = require("../scrui-adapter");
var buttons_1 = require("./buttons");
var drawable_1 = require("./drawable");
function closeCustomComboPortal(host, doc) {
    if (host) {
        host.__simoderOpenComboId = null;
        host.__simoderOpenComboTrigger = null;
    }
    if (!doc) {
        return;
    }
    var portal = doc.getElementById("simoder-combobox-portal");
    if (portal && portal.parentNode) {
        portal.parentNode.removeChild(portal);
    }
    if (host && host.__simoderComboOutsideHandler && doc.removeEventListener) {
        doc.removeEventListener("mousedown", host.__simoderComboOutsideHandler, true);
        host.__simoderComboOutsideHandler = null;
    }
}
function positionCustomComboPortal(host, doc) {
    if (!host || !doc) {
        return;
    }
    var portal = doc.getElementById("simoder-combobox-portal");
    var trigger = host.__simoderOpenComboTrigger;
    if (!portal || !trigger || typeof trigger.getBoundingClientRect !== "function" || !portal.style) {
        return;
    }
    var rect = trigger.getBoundingClientRect();
    var vh = (typeof window !== "undefined" && window.innerHeight) || (doc.documentElement && doc.documentElement.clientHeight) || 720;
    var vw = (typeof window !== "undefined" && window.innerWidth) || (doc.documentElement && doc.documentElement.clientWidth) || 1280;
    var width = Math.max(120, Math.round(rect.width || 195));
    var estH = Math.min(240, Math.max(32, portal.children ? portal.children.length * 26 + 4 : 120));
    var openAbove = rect.bottom + estH > vh - 8 && rect.top > estH + 8;
    portal.style.left = Math.max(4, Math.min(vw - width - 4, Math.round(rect.left))) + "px";
    portal.style.width = width + "px";
    if (openAbove) {
        portal.style.top = "auto";
        portal.style.bottom = Math.max(4, Math.round(vh - rect.top + 2)) + "px";
    }
    else {
        portal.style.bottom = "auto";
        portal.style.top = Math.round(rect.bottom + 2) + "px";
    }
}
/**
 * Render `Custom.ComboBox` (`kind: "custom_combo_box"` / `"combo_box"`) built on top of
 * `Custom.Button` (`130x28` standard preset) with 9-slice scaling, etched bevel divider,
 * rotating chevron, and a `document.body` floating portal.
 */
function renderCustomComboBoxNode(host, doc, patchId, node, pushEvent) {
    var isDisabled = node.disabled === true;
    var opts = Array.isArray(node.options) ? node.options : [];
    var curVal = node.value !== undefined && node.value !== null ? String(node.value) : "";
    var comboKey = patchId + ":" + String(node.id || "combobox");
    var boxW = typeof node.width === "number" && node.width > 60 ? Math.round(node.width) : 195;
    var boxH = typeof node.height === "number" && node.height > 18 ? Math.round(node.height) : 28;
    var btnPreset = (0, buttons_1.getButtonPreset)("standard");
    var selectedIdx = -1;
    var displayLabel = String(node.placeholder || "");
    for (var i = 0; i < opts.length; i += 1) {
        if (String(opts[i].value) === curVal) {
            selectedIdx = i;
            displayLabel = String(opts[i].label || opts[i].value || "");
            break;
        }
    }
    if (selectedIdx === -1 && opts.length > 0 && !node.placeholder) {
        selectedIdx = 0;
        displayLabel = String(opts[0].label || opts[0].value || "");
    }
    var outer = doc.createElement("div");
    outer.className = (0, cva_1.cx)("simoder-field simoder-custom-combobox", isDisabled ? "simoder-custom-combobox-disabled" : undefined);
    if (outer.style) {
        outer.style.display = node.label ? "block" : "inline-block";
        outer.style.verticalAlign = "middle";
        outer.style.width = boxW + "px";
    }
    if (node.label) {
        var lbl = doc.createElement("div");
        lbl.className = "simoder-field-label achievementModuleTitle";
        lbl.textContent = String(node.label);
        outer.appendChild(lbl);
    }
    var trigger = doc.createElement("div");
    trigger.className = "simoder-custom-combobox-trigger";
    if (trigger.setAttribute) {
        trigger.setAttribute("role", "combobox");
        trigger.setAttribute("aria-haspopup", "listbox");
        trigger.setAttribute("aria-expanded", "false");
        trigger.setAttribute("tabindex", isDisabled ? "-1" : "0");
        if (node.tooltip) {
            trigger.setAttribute("title", String(node.tooltip));
        }
    }
    if (trigger.style) {
        trigger.style.position = "relative";
        trigger.style.width = boxW + "px";
        trigger.style.height = boxH + "px";
        trigger.style.lineHeight = boxH + "px";
        trigger.style.boxSizing = "border-box";
        trigger.style.cursor = isDisabled ? "default" : "pointer";
        trigger.style.overflow = "hidden";
    }
    var textEl = doc.createElement("span");
    textEl.className = "simoder-custom-combobox-text Header_14_Left_Lower";
    textEl.textContent = displayLabel;
    if (textEl.style) {
        textEl.style.position = "relative";
        textEl.style.zIndex = "2";
        textEl.style.display = "block";
        textEl.style.padding = "0 34px 0 12px";
        textEl.style.height = boxH + "px";
        textEl.style.lineHeight = boxH + "px";
        textEl.style.textAlign = "left";
        textEl.style.whiteSpace = "nowrap";
        textEl.style.overflow = "hidden";
        textEl.style.textOverflow = "ellipsis";
        textEl.style.pointerEvents = "none";
        textEl.style.color = isDisabled ? btnPreset.disabledColor : btnPreset.normalColor;
    }
    trigger.appendChild(textEl);
    var divLine1 = doc.createElement("div");
    divLine1.className = "simoder-custom-combobox-sep-dark";
    if (divLine1.style) {
        divLine1.style.position = "absolute";
        divLine1.style.right = "29px";
        divLine1.style.top = "5px";
        divLine1.style.bottom = "5px";
        divLine1.style.width = "1px";
        divLine1.style.zIndex = "2";
        divLine1.style.pointerEvents = "none";
    }
    trigger.appendChild(divLine1);
    var divLine2 = doc.createElement("div");
    divLine2.className = "simoder-custom-combobox-sep-light";
    if (divLine2.style) {
        divLine2.style.position = "absolute";
        divLine2.style.right = "28px";
        divLine2.style.top = "5px";
        divLine2.style.bottom = "5px";
        divLine2.style.width = "1px";
        divLine2.style.zIndex = "2";
        divLine2.style.pointerEvents = "none";
    }
    trigger.appendChild(divLine2);
    var chevSize = Math.max(14, Math.min(22, boxH - 6));
    var chevron = (0, buttons_1.renderCustomGlyph)(doc, "chevron-down", chevSize);
    if (chevron) {
        if (chevron.el.style) {
            chevron.el.style.left = "auto";
            chevron.el.style.right = "4px";
            chevron.el.style.top = Math.round((boxH - chevSize) / 2) + "px";
            chevron.el.style.zIndex = "2";
        }
        trigger.appendChild(chevron.el);
    }
    var highlightIdx = selectedIdx >= 0 ? selectedIdx : 0;
    var setExpandedVisual = function (open) {
        if (trigger.setAttribute) {
            trigger.setAttribute("aria-expanded", open ? "true" : "false");
        }
        if (chevron && chevron.el && chevron.el.style) {
            chevron.el.style.webkitTransform = open ? "rotate(180deg)" : "rotate(0deg)";
            chevron.el.style.transform = open ? "rotate(180deg)" : "rotate(0deg)";
        }
    };
    var selectOption = function (idx) {
        var opt = opts[idx];
        if (!opt) {
            return;
        }
        (0, scrui_adapter_1.playSoundById)("play_clickb");
        textEl.textContent = String(opt.label || opt.value || "");
        setExpandedVisual(false);
        closeCustomComboPortal(host, doc);
        pushEvent(host, patchId, node.action || "change", node.id || "combobox", String(opt.value));
    };
    var openMenu = function () {
        if (isDisabled || opts.length === 0 || !doc.body) {
            return;
        }
        if (host && host.__simoderOpenComboId === comboKey) {
            setExpandedVisual(false);
            closeCustomComboPortal(host, doc);
            return;
        }
        closeCustomComboPortal(host, doc);
        if (host) {
            host.__simoderOpenComboId = comboKey;
            host.__simoderOpenComboTrigger = trigger;
        }
        setExpandedVisual(true);
        var portal = doc.createElement("div");
        portal.id = "simoder-combobox-portal";
        portal.className = "simoder-combobox-portal Panel_Background_AllSharp";
        if (portal.setAttribute) {
            portal.setAttribute("role", "listbox");
            portal.setAttribute("data-simoder-combo-owner", comboKey);
        }
        if (portal.style) {
            portal.style.position = "fixed";
            portal.style.zIndex = "100020";
            portal.style.maxHeight = "240px";
            portal.style.overflowY = "auto";
            portal.style.boxSizing = "border-box";
        }
        var rowEls = [];
        var refreshHighlight = function () {
            for (var ri = 0; ri < rowEls.length; ri += 1) {
                var isSel = ri === selectedIdx;
                var isHi = ri === highlightIdx;
                rowEls[ri].className = (0, cva_1.cx)("simoder-combobox-option", isSel ? "simoder-combobox-option-selected" : undefined, isHi ? "simoder-combobox-option-active" : undefined);
            }
        };
        var _loop_1 = function (i) {
            var item = doc.createElement("div");
            item.className = "simoder-combobox-option";
            item.textContent = String(opts[i].label || opts[i].value || "");
            if (item.setAttribute) {
                item.setAttribute("role", "option");
                item.setAttribute("data-simoder-option-value", String(opts[i].value));
                item.setAttribute("aria-selected", i === selectedIdx ? "true" : "false");
            }
            (function (idx) {
                item.onmouseover = function () {
                    highlightIdx = idx;
                    (0, scrui_adapter_1.playSoundById)("play_rolloverb");
                    refreshHighlight();
                };
                item.onmousedown = function (e) {
                    if (e && e.stopPropagation) {
                        e.stopPropagation();
                    }
                    selectOption(idx);
                };
            })(i);
            rowEls.push(item);
            portal.appendChild(item);
        };
        for (var i = 0; i < opts.length; i += 1) {
            _loop_1(i);
        }
        refreshHighlight();
        doc.body.appendChild(portal);
        positionCustomComboPortal(host, doc);
        if (doc.addEventListener && host) {
            var onOutside = function (e) {
                var tgt = e ? (e.target || e.srcElement) : null;
                if (tgt && ((portal.contains && portal.contains(tgt)) || tgt === trigger || (trigger.contains && trigger.contains(tgt)))) {
                    return;
                }
                setExpandedVisual(false);
                closeCustomComboPortal(host, doc);
            };
            host.__simoderComboOutsideHandler = onOutside;
            doc.addEventListener("mousedown", onOutside, true);
        }
    };
    (0, drawable_1.attachScalableImageStates)(doc, trigger, {
        states: btnPreset.images,
        baselineWidth: btnPreset.baseW,
        baselineHeight: btnPreset.baseH,
        targetWidth: boxW,
        targetHeight: boxH,
        insets: btnPreset.insets,
        disabled: isDisabled,
        host: host,
        audio: { on: "play_rolloverb", down: "play_clickb" },
        onActivate: openMenu,
        onStateChange: function (idx) {
            if (textEl.style) {
                textEl.style.color = idx === 3
                    ? btnPreset.disabledColor
                    : (idx === 2 ? btnPreset.downColor : btnPreset.normalColor);
            }
            if (chevron) {
                chevron.updateState(idx);
            }
        },
    });
    trigger.onkeydown = function (e) {
        if (isDisabled) {
            return;
        }
        var code = e ? (e.keyCode || e.which) : 0;
        var isOpen = host && host.__simoderOpenComboId === comboKey;
        if (code === 40) {
            if (e && e.preventDefault) {
                e.preventDefault();
            }
            if (!isOpen) {
                openMenu();
            }
            else if (opts.length > 0) {
                highlightIdx = Math.min(opts.length - 1, highlightIdx + 1);
                var portal = doc.getElementById("simoder-combobox-portal");
                if (portal && portal.children) {
                    for (var i = 0; i < portal.children.length; i += 1) {
                        portal.children[i].className = (0, cva_1.cx)("simoder-combobox-option", i === selectedIdx ? "simoder-combobox-option-selected" : undefined, i === highlightIdx ? "simoder-combobox-option-active" : undefined);
                    }
                }
            }
        }
        else if (code === 38) {
            if (e && e.preventDefault) {
                e.preventDefault();
            }
            if (isOpen && opts.length > 0) {
                highlightIdx = Math.max(0, highlightIdx - 1);
                var portal = doc.getElementById("simoder-combobox-portal");
                if (portal && portal.children) {
                    for (var i = 0; i < portal.children.length; i += 1) {
                        portal.children[i].className = (0, cva_1.cx)("simoder-combobox-option", i === selectedIdx ? "simoder-combobox-option-selected" : undefined, i === highlightIdx ? "simoder-combobox-option-active" : undefined);
                    }
                }
            }
        }
        else if (code === 13 || code === 32) {
            if (e && e.preventDefault) {
                e.preventDefault();
            }
            if (isOpen && opts[highlightIdx]) {
                selectOption(highlightIdx);
            }
            else {
                openMenu();
            }
        }
        else if (code === 27 && isOpen) {
            if (e && e.preventDefault) {
                e.preventDefault();
            }
            setExpandedVisual(false);
            closeCustomComboPortal(host, doc);
        }
    };
    outer.appendChild(trigger);
    return outer;
}
/**
 * Render standalone interactive `Custom.Slider` (`kind: "custom_slider"`) matching
 * `Layouts/GlobalUI/SettingsSlider.js` (`195×11` track + `27×27` `Button_Slider.png` knob).
 * Captures `startRect` on `mousedown` so DOM detachment during live re-render cannot jump to `max`.
 */
function renderCustomSliderNode(host, doc, patchId, node, pushEvent) {
    var isDisabled = node.disabled === true;
    var min = typeof node.min === "number" ? node.min : 0;
    var max = typeof node.max === "number" && node.max > min ? node.max : min + 100;
    var step = typeof node.step === "number" && node.step > 0 ? node.step : 1;
    var currentVal = Number(node.value !== undefined && node.value !== null ? node.value : min);
    if (isNaN(currentVal)) {
        currentVal = min;
    }
    currentVal = Math.max(min, Math.min(max, currentVal));
    var trackW = typeof node.width === "number" && node.width > 40 ? Math.round(node.width) : 195;
    var trackH = typeof node.height === "number" && node.height >= 6 ? Math.round(node.height) : 11;
    var knobSize = Math.max(16, Math.round(trackH * (27 / 11)));
    var wrapH = Math.max(28, knobSize + 2);
    var outer = doc.createElement("div");
    outer.className = (0, cva_1.cx)("simoder-field simoder-custom-slider", isDisabled ? "simoder-custom-slider-disabled" : undefined);
    if (outer.style) {
        outer.style.width = trackW + "px";
        outer.style.textAlign = "left";
    }
    var labelEl = null;
    if (node.label) {
        labelEl = doc.createElement("div");
        labelEl.className = "simoder-field-label achievementModuleTitle";
        labelEl.textContent = String(node.label) + ": " + String(currentVal);
        outer.appendChild(labelEl);
    }
    var controlBox = doc.createElement("div");
    controlBox.className = "simoder-custom-slider-box";
    if (controlBox.setAttribute) {
        controlBox.setAttribute("role", "slider");
        controlBox.setAttribute("aria-valuemin", String(min));
        controlBox.setAttribute("aria-valuemax", String(max));
        controlBox.setAttribute("aria-valuenow", String(currentVal));
        controlBox.setAttribute("tabindex", isDisabled ? "-1" : "0");
    }
    if (controlBox.style) {
        controlBox.style.position = "relative";
        controlBox.style.width = trackW + "px";
        controlBox.style.height = wrapH + "px";
        controlBox.style.cursor = isDisabled ? "default" : "pointer";
    }
    var track = doc.createElement("div");
    track.className = "BarChart_Backing simoder-custom-slider-track";
    if (track.style) {
        track.style.position = "absolute";
        track.style.left = "0px";
        track.style.top = Math.round((wrapH - trackH) / 2) + "px";
        track.style.width = trackW + "px";
        track.style.height = trackH + "px";
        track.style.borderRadius = Math.round(trackH / 2) + "px";
        track.style.overflow = "hidden";
    }
    var fill = doc.createElement("div");
    fill.className = "simoder-custom-slider-fill";
    if (fill.style) {
        fill.style.position = "absolute";
        fill.style.left = "0px";
        fill.style.top = "0px";
        fill.style.height = trackH + "px";
    }
    track.appendChild(fill);
    controlBox.appendChild(track);
    var knob = doc.createElement("div");
    knob.className = "simoder-custom-slider-knob";
    if (knob.style) {
        knob.style.position = "absolute";
        knob.style.top = Math.round((wrapH - knobSize) / 2) + "px";
        knob.style.width = knobSize + "px";
        knob.style.height = knobSize + "px";
        knob.style.backgroundImage = "url('" + (0, drawable_1.resolveGameAssetUrl)("Graphics/Common/Buttons/Button_Slider.png") + "')";
        knob.style.backgroundSize = "100% 100%";
        knob.style.backgroundRepeat = "no-repeat";
        knob.style.pointerEvents = "none";
    }
    controlBox.appendChild(knob);
    var syncVisual = function (val) {
        var ratio = max > min ? Math.max(0, Math.min(1, (val - min) / (max - min))) : 0;
        var travel = Math.max(1, trackW - knobSize);
        var knobX = Math.round(ratio * travel);
        if (knob.style) {
            knob.style.left = knobX + "px";
        }
        if (fill.style) {
            fill.style.width = Math.round(knobX + knobSize / 2) + "px";
        }
        if (controlBox.setAttribute) {
            controlBox.setAttribute("aria-valuenow", String(val));
        }
        if (labelEl) {
            labelEl.textContent = String(node.label) + ": " + String(val);
        }
    };
    (0, slider_drag_1.attachLiveSliderBehavior)({
        host: host,
        doc: doc,
        patchId: patchId,
        sliderId: node.id || "slider",
        action: node.action || "change",
        min: min,
        max: max,
        step: step,
        initialValue: currentVal,
        disabled: isDisabled,
        fallbackTrackWidth: trackW,
        fallbackKnobWidth: knobSize,
        interactiveEl: controlBox,
        getTrackRect: function () {
            return typeof controlBox.getBoundingClientRect === "function"
                ? controlBox.getBoundingClientRect()
                : { left: 0, width: trackW };
        },
        getKnobWidth: function () {
            var knobRect = typeof knob.getBoundingClientRect === "function" ? knob.getBoundingClientRect() : null;
            return knobRect ? knobRect.width : knobSize;
        },
        syncVisual: syncVisual,
        pushEvent: pushEvent,
    });
    outer.appendChild(controlBox);
    return outer;
}
function keyTokenFromEvent(e) {
    var c = e ? (e.keyCode || e.which) : 0;
    if (c >= 65 && c <= 90) {
        return String.fromCharCode(c);
    }
    if (c >= 48 && c <= 57) {
        return String.fromCharCode(c);
    }
    if (c >= 112 && c <= 123) {
        return "F" + String(c - 111);
    }
    var map = {
        32: "Space", 13: "Enter", 9: "Tab", 27: "Esc", 8: "Backspace",
        46: "Delete", 45: "Insert", 36: "Home", 35: "End", 33: "PageUp",
        34: "PageDown", 38: "Up", 40: "Down", 37: "Left", 39: "Right",
        192: "Backquote", 189: "Minus", 187: "Equal", 219: "BracketLeft",
        221: "BracketRight", 186: "Semicolon", 222: "Quote", 188: "Comma",
        190: "Period", 191: "Slash", 220: "Backslash",
    };
    return map[c] || null;
}
/**
 * Render `Custom.Keybind` (`kind: "custom_keybind"` / `"keybind"`) with optional
 * field label, `Custom.Button` chord display, and live keyboard chord capture.
 */
function renderCustomKeybindNode(host, doc, patchId, node, renderChild, pushEvent) {
    var isDisabled = node.disabled === true;
    var unboundText = String(node.placeholder || "Unbound");
    var displayChord = (node.value && String(node.value).length > 0) ? String(node.value) : unboundText;
    var kbKey = patchId + ":" + String(node.id || "keybind");
    var isCapturing = !!(host && host.keybindCaptureActive === kbKey);
    var outer = doc.createElement("div");
    outer.className = "simoder-field simoder-custom-keybind";
    if (node.label) {
        var lbl = doc.createElement("div");
        lbl.className = "simoder-field-label achievementModuleTitle";
        lbl.textContent = String(node.label);
        outer.appendChild(lbl);
    }
    var btn = (0, buttons_1.renderCustomButtonNode)(host, doc, patchId, {
        id: node.id,
        label: isCapturing ? "Press key..." : displayChord,
        variant: isCapturing ? "confirm" : "standard",
        selected: isCapturing,
        disabled: isDisabled,
        width: typeof node.width === "number" && node.width > 60 ? node.width : 170,
        height: typeof node.height === "number" && node.height >= 20 ? node.height : 28,
        action: node.action || "rebind_key",
    }, renderChild, function () {
        if (isDisabled || (host && host.keybindCaptureActive)) {
            return;
        }
        if (host) {
            host.keybindCaptureActive = kbKey;
        }
        var lblSpan = btn.querySelector ? btn.querySelector(".simoder-custom-btn-label") : null;
        var setChordText = function (val) {
            if (lblSpan) {
                lblSpan.textContent = val;
            }
        };
        setChordText("Press key...");
        var onKey = function (e) {
            var c = e ? (e.keyCode || e.which) : 0;
            if (c === 16 || c === 17 || c === 18 || c === 91 || c === 92) {
                if (e && e.preventDefault) {
                    e.preventDefault();
                }
                if (e && e.stopPropagation) {
                    e.stopPropagation();
                }
                return;
            }
            if (e && e.preventDefault) {
                e.preventDefault();
            }
            if (e && e.stopPropagation) {
                e.stopPropagation();
            }
            if (e && e.stopImmediatePropagation) {
                e.stopImmediatePropagation();
            }
            if (doc.removeEventListener) {
                doc.removeEventListener("keydown", onKey, true);
            }
            if (host) {
                host.keybindCaptureActive = null;
            }
            if (c === 27) {
                setChordText(displayChord);
                return;
            }
            if (c === 8 && !e.ctrlKey && !e.altKey && !e.shiftKey) {
                setChordText(unboundText);
                pushEvent(host, patchId, node.action || "rebind_key", node.id, "");
                return;
            }
            var tok = keyTokenFromEvent(e);
            if (!tok) {
                setChordText(displayChord);
                return;
            }
            var parts = [];
            if (e.ctrlKey) {
                parts.push("Ctrl");
            }
            if (e.altKey) {
                parts.push("Alt");
            }
            if (e.shiftKey) {
                parts.push("Shift");
            }
            parts.push(tok);
            var chord = parts.join("+");
            setChordText(chord);
            pushEvent(host, patchId, node.action || "rebind_key", node.id, chord);
        };
        if (doc.addEventListener) {
            doc.addEventListener("keydown", onKey, true);
        }
    });
    outer.appendChild(btn);
    return outer;
}
  },
  "./custom/index": function(exports, module, require) {
"use strict";
/**
 * Router and layout synchronizer for `Simoder-Base` `Custom.*` components
 * (strict ES5 compatible).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderCustomAccordionNode = exports.renderCustomTreeTableNode = exports.renderCustomTabsNode = exports.renderCustomCarouselNode = exports.renderCustomPaginationDotsNode = exports.renderCustomNotificationIndicatorNode = exports.renderCustomProgressBarNode = exports.renderCustomSliderNode = exports.renderCustomKeybindNode = exports.renderCustomComboBoxNode = exports.renderCustomWindowControlsNode = exports.renderCustomRoundButtonNode = exports.renderCustomButtonNode = exports.renderCustomAppBarNode = exports.positionCustomComboPortal = exports.closeCustomComboPortal = void 0;
exports.renderCustomWidgetNode = renderCustomWidgetNode;
exports.syncCustomLayouts = syncCustomLayouts;
var buttons_1 = require("./buttons");
Object.defineProperty(exports, "renderCustomButtonNode", { enumerable: true, get: function () { return buttons_1.renderCustomButtonNode; } });
Object.defineProperty(exports, "renderCustomRoundButtonNode", { enumerable: true, get: function () { return buttons_1.renderCustomRoundButtonNode; } });
var chrome_1 = require("./chrome");
Object.defineProperty(exports, "renderCustomAppBarNode", { enumerable: true, get: function () { return chrome_1.renderCustomAppBarNode; } });
Object.defineProperty(exports, "renderCustomWindowControlsNode", { enumerable: true, get: function () { return chrome_1.renderCustomWindowControlsNode; } });
var forms_1 = require("./forms");
Object.defineProperty(exports, "closeCustomComboPortal", { enumerable: true, get: function () { return forms_1.closeCustomComboPortal; } });
Object.defineProperty(exports, "positionCustomComboPortal", { enumerable: true, get: function () { return forms_1.positionCustomComboPortal; } });
Object.defineProperty(exports, "renderCustomComboBoxNode", { enumerable: true, get: function () { return forms_1.renderCustomComboBoxNode; } });
Object.defineProperty(exports, "renderCustomKeybindNode", { enumerable: true, get: function () { return forms_1.renderCustomKeybindNode; } });
Object.defineProperty(exports, "renderCustomSliderNode", { enumerable: true, get: function () { return forms_1.renderCustomSliderNode; } });
var indicators_1 = require("./indicators");
Object.defineProperty(exports, "renderCustomCarouselNode", { enumerable: true, get: function () { return indicators_1.renderCustomCarouselNode; } });
Object.defineProperty(exports, "renderCustomNotificationIndicatorNode", { enumerable: true, get: function () { return indicators_1.renderCustomNotificationIndicatorNode; } });
Object.defineProperty(exports, "renderCustomPaginationDotsNode", { enumerable: true, get: function () { return indicators_1.renderCustomPaginationDotsNode; } });
Object.defineProperty(exports, "renderCustomProgressBarNode", { enumerable: true, get: function () { return indicators_1.renderCustomProgressBarNode; } });
var tabs_1 = require("./tabs");
Object.defineProperty(exports, "renderCustomTabsNode", { enumerable: true, get: function () { return tabs_1.renderCustomTabsNode; } });
var treetable_1 = require("./treetable");
Object.defineProperty(exports, "renderCustomTreeTableNode", { enumerable: true, get: function () { return treetable_1.renderCustomTreeTableNode; } });
var accordion_1 = require("./accordion");
Object.defineProperty(exports, "renderCustomAccordionNode", { enumerable: true, get: function () { return accordion_1.renderCustomAccordionNode; } });
function renderLauncherShellNode(doc, node, renderChild) {
    var shell = doc.createElement("div");
    shell.className = "simoder-launcher-shell Panel_Background_AllSharp";
    var barSpec = node.appBar || null;
    var kids = Array.isArray(node.children) ? node.children : [];
    var headerNode = barSpec || kids[0] || null;
    var bodyNodes = barSpec ? kids : kids.slice(1);
    var barEl = null;
    if (headerNode) {
        barEl = renderChild(headerNode);
        shell.appendChild(barEl);
    }
    var bodyWrap = doc.createElement("div");
    bodyWrap.className = "simoder-launcher-shell-body";
    if (bodyWrap.setAttribute) {
        bodyWrap.setAttribute("data-simoder-shell-body", "1");
    }
    var defaultTop = headerNode && (Array.isArray(headerNode.toolbar) && headerNode.toolbar.length > 0 || Array.isArray(headerNode.children) && headerNode.children.length > 0)
        ? 70
        : 34;
    if (bodyWrap.style) {
        bodyWrap.style.top = (barEl && barEl.offsetHeight > 0 ? barEl.offsetHeight : defaultTop) + "px";
    }
    for (var i = 0; i < bodyNodes.length; i += 1) {
        bodyWrap.appendChild(renderChild(bodyNodes[i]));
    }
    shell.appendChild(bodyWrap);
    return shell;
}
/**
 * Render a `Custom.*` declarative node if `node.kind` belongs to the custom suite.
 * Returns `null` for standard Vanilla/modal nodes.
 */
function renderCustomWidgetNode(host, doc, patchId, node, renderChild, pushEvent) {
    var kind = node && node.kind ? String(node.kind) : "";
    if (!kind) {
        return null;
    }
    if (kind === "custom_round_button" || kind === "custom_icon_button") {
        return {
            el: (0, buttons_1.renderCustomRoundButtonNode)(host, doc, patchId, node, renderChild, pushEvent),
            skipDefaultChildren: true,
        };
    }
    if (kind === "custom_button") {
        return {
            el: (0, buttons_1.renderCustomButtonNode)(host, doc, patchId, node, renderChild, pushEvent),
            skipDefaultChildren: true,
        };
    }
    if (kind === "custom_window_controls") {
        return {
            el: (0, chrome_1.renderCustomWindowControlsNode)(host, doc, patchId, node, renderChild, pushEvent),
            skipDefaultChildren: true,
        };
    }
    if (kind === "custom_app_bar" || kind === "app_bar") {
        return {
            el: (0, chrome_1.renderCustomAppBarNode)(host, doc, patchId, node, renderChild, pushEvent),
            skipDefaultChildren: true,
        };
    }
    if (kind === "custom_combo_box" || kind === "combo_box") {
        return {
            el: (0, forms_1.renderCustomComboBoxNode)(host, doc, patchId, node, pushEvent),
            skipDefaultChildren: true,
        };
    }
    if (kind === "custom_slider") {
        return {
            el: (0, forms_1.renderCustomSliderNode)(host, doc, patchId, node, pushEvent),
            skipDefaultChildren: true,
        };
    }
    if (kind === "custom_keybind") {
        return {
            el: (0, forms_1.renderCustomKeybindNode)(host, doc, patchId, node, renderChild, pushEvent),
            skipDefaultChildren: true,
        };
    }
    if (kind === "custom_progress" || kind === "custom_progress_bar") {
        return {
            el: (0, indicators_1.renderCustomProgressBarNode)(doc, node),
            skipDefaultChildren: true,
        };
    }
    if (kind === "custom_notification_indicator") {
        return {
            el: (0, indicators_1.renderCustomNotificationIndicatorNode)(doc, node),
            skipDefaultChildren: true,
        };
    }
    if (kind === "custom_pagination_dots") {
        return {
            el: (0, indicators_1.renderCustomPaginationDotsNode)(host, doc, patchId, node, pushEvent),
            skipDefaultChildren: true,
        };
    }
    if (kind === "custom_carousel") {
        return {
            el: (0, indicators_1.renderCustomCarouselNode)(host, doc, patchId, node, renderChild, pushEvent),
            skipDefaultChildren: true,
        };
    }
    if (kind === "custom_tabs" || kind === "custom_palette_tabs") {
        return {
            el: (0, tabs_1.renderCustomTabsNode)(host, doc, patchId, node, renderChild, pushEvent),
            skipDefaultChildren: true,
        };
    }
    if (kind === "tree_table" || kind === "custom_tree_table") {
        return {
            el: (0, treetable_1.renderCustomTreeTableNode)(host, doc, patchId, node, renderChild, pushEvent),
            skipDefaultChildren: true,
        };
    }
    if (kind === "accordion" || kind === "custom_accordion") {
        return {
            el: (0, accordion_1.renderCustomAccordionNode)(host, doc, patchId, node, renderChild, pushEvent),
            skipDefaultChildren: true,
        };
    }
    if (kind === "launcher_shell" || kind === "app_shell") {
        return {
            el: renderLauncherShellNode(doc, node, renderChild),
            skipDefaultChildren: true,
        };
    }
    return null;
}
/**
 * Synchronize pinned `launcher_shell` body top offsets, `.simoder-nav-drawer` `TreeTable`
 * top offsets, and any open `ComboBox` portal.
 */
function syncCustomLayouts(host, doc) {
    if (!doc || !doc.querySelectorAll) {
        return;
    }
    var shells = doc.querySelectorAll(".simoder-launcher-shell");
    for (var i = 0; i < shells.length; i += 1) {
        var shell = shells[i];
        var kids = shell.children;
        if (!kids || kids.length < 2) {
            continue;
        }
        var bar = kids[0];
        var body = kids[1];
        if (bar && body && body.style) {
            var h = bar.offsetHeight || (typeof bar.getBoundingClientRect === "function" ? Math.round(bar.getBoundingClientRect().height) : 0);
            if (h > 0) {
                body.style.top = h + "px";
            }
        }
    }
    var drawers = doc.querySelectorAll(".simoder-nav-drawer");
    for (var i = 0; i < drawers.length; i += 1) {
        var drawer = drawers[i];
        if (!drawer || !drawer.querySelector) {
            continue;
        }
        var field = drawer.querySelector(".simoder-field");
        var tt = drawer.querySelector(".simoder-treetable");
        if (field && tt && tt.style) {
            var fh = field.offsetHeight || (typeof field.getBoundingClientRect === "function" ? Math.round(field.getBoundingClientRect().height) : 0);
            if (fh > 0) {
                var topPx = (typeof field.offsetTop === "number" ? field.offsetTop : 6) + fh + 6;
                tt.style.top = topPx + "px";
            }
        }
    }
    (0, forms_1.positionCustomComboPortal)(host, doc);
}
  },
  "./custom/indicators": function(exports, module, require) {
"use strict";
/**
 * Scalable `Custom` indicator widgets (`ProgressBar`, `NotificationIndicator`,
 * `PaginationDots`, `Carousel`) for `Simoder-Base` (strict ES5 compatible).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderCustomProgressBarNode = renderCustomProgressBarNode;
exports.renderCustomNotificationIndicatorNode = renderCustomNotificationIndicatorNode;
exports.renderCustomPaginationDotsNode = renderCustomPaginationDotsNode;
exports.renderCustomCarouselNode = renderCustomCarouselNode;
var cva_1 = require("../utils/cva");
var drawable_1 = require("./drawable");
var CAROUSEL_DOT_IMAGES = [
    "Graphics/Common/Buttons/Button_Carousel_Normal.png",
    "Graphics/Common/Buttons/Button_Carousel_Highlighted.png",
    "Graphics/Common/Buttons/Button_Carousel_Selected.png",
    "Graphics/Common/Buttons/Button_Carousel_Selected_Disabled.png",
    "Graphics/Common/Buttons/Button_Carousel_Selected.png",
    "Graphics/Common/Buttons/Button_Carousel_Selected_High.png",
    "Graphics/Common/Buttons/Button_Carousel_Highlighted.png",
    "Graphics/Common/Buttons/Button_Carousel_Selected_Disabled.png",
];
/**
 * Render scalable `Custom.ProgressBar` (`kind: "custom_progress"` / `"custom_progress_bar"`).
 */
function renderCustomProgressBarNode(doc, node) {
    var pMin = typeof node.min === "number" ? node.min : 0;
    var pMax = typeof node.max === "number" && node.max > pMin ? node.max : pMin + 100;
    var pCur = Number(node.value !== undefined && node.value !== null ? node.value : pMin);
    if (isNaN(pCur)) {
        pCur = pMin;
    }
    var ratio = Math.max(0, Math.min(1, (pCur - pMin) / (pMax - pMin)));
    var pct = Math.round(ratio * 100);
    var barW = typeof node.width === "number" && node.width > 30 ? Math.round(node.width) : 260;
    var barH = typeof node.height === "number" && node.height >= 6 ? Math.round(node.height) : 15;
    var isOneToOne = barW === 260 && barH === 15;
    var outer = doc.createElement("div");
    outer.className = "simoder-field simoder-custom-progress";
    if (outer.setAttribute) {
        outer.setAttribute("data-simoder-slice-mode", isOneToOne ? "1to1" : "scaled");
    }
    if (node.label) {
        var lbl = doc.createElement("div");
        lbl.className = "simoder-field-label achievementModuleTitle";
        lbl.textContent = String(node.label) + " (" + pct + "%)";
        outer.appendChild(lbl);
    }
    var track = doc.createElement("div");
    track.className = "GreatWorks_ProgressBarBackdrop simoder-custom-progress-track";
    if (track.style) {
        track.style.position = "relative";
        track.style.width = barW + "px";
        track.style.height = barH + "px";
        track.style.overflow = "hidden";
        track.style.borderRadius = Math.round(barH / 2) + "px";
        track.style.boxSizing = "border-box";
    }
    var fill = doc.createElement("div");
    fill.className = (node.tone === "danger" ? "GreatWorks_ProgressBarRed" : "GreatWorks_ProgressBarGreen") + " simoder-custom-progress-fill";
    if (fill.style) {
        fill.style.position = "absolute";
        fill.style.left = "0px";
        fill.style.top = "0px";
        fill.style.width = Math.max(0, Math.round(barW * ratio)) + "px";
        fill.style.height = barH + "px";
        fill.style.borderRadius = Math.round(barH / 2) + "px";
    }
    track.appendChild(fill);
    outer.appendChild(track);
    return outer;
}
/**
 * Render `Custom.NotificationIndicator` (`kind: "custom_notification_indicator"`),
 * inline by default and corner-pinned when nested inside a button or tab.
 */
function renderCustomNotificationIndicatorNode(doc, node) {
    var rawCount = node.count !== undefined && node.count !== null ? String(node.count) : "";
    var text = String(node.label || node.text || node.badge || rawCount);
    var h = typeof node.height === "number" && node.height >= 10 ? Math.round(node.height) : 14;
    var minW = typeof node.width === "number" && node.width >= 10 ? Math.round(node.width) : h;
    var badge = doc.createElement("span");
    badge.className = "NotificationBG simoder-custom-notification";
    badge.textContent = text;
    if (badge.setAttribute) {
        badge.setAttribute("data-simoder-slice-mode", (h === 14 && minW === 14) ? "1to1" : "scaled");
    }
    if (badge.style) {
        badge.style.position = "relative";
        badge.style.display = "inline-block";
        badge.style.verticalAlign = "middle";
        badge.style.minWidth = minW + "px";
        badge.style.height = h + "px";
        badge.style.lineHeight = h + "px";
        badge.style.padding = text.length > 0 ? "0 " + Math.max(4, Math.round(h * 0.28)) + "px" : "0px";
        badge.style.borderRadius = Math.round(h / 2) + "px";
        badge.style.fontSize = Math.max(9, Math.round(h * 0.68)) + "px";
        badge.style.fontWeight = "bold";
        badge.style.color = "#ffffff";
        badge.style.textAlign = "center";
        badge.style.boxSizing = "border-box";
    }
    return badge;
}
/**
 * Render `Custom.PaginationDots` (`kind: "custom_pagination_dots"`) using Launcher's
 * `Button_Carousel_*.png` (`16×16` baseline from `Advertisement_button.js`).
 */
function renderCustomPaginationDotsNode(host, doc, patchId, node, pushEvent) {
    var opts = Array.isArray(node.options) ? node.options : [];
    var activeVal = node.value !== undefined && node.value !== null ? String(node.value) : "0";
    var dotSize = typeof node.dotSize === "number" && node.dotSize >= 8
        ? Math.round(node.dotSize)
        : (typeof node.height === "number" && node.height >= 8 ? Math.round(node.height) : 16);
    var row = doc.createElement("div");
    row.className = "simoder-pagination-dots simoder-custom-pagination-dots";
    if (row.setAttribute) {
        row.setAttribute("data-simoder-slice-mode", dotSize === 16 ? "1to1" : "scaled");
    }
    var _loop_1 = function (i) {
        var dVal = String(opts[i].value !== undefined ? opts[i].value : i);
        var dLbl = String(opts[i].label || ("Slide " + (i + 1)));
        var isActive = dVal === activeVal;
        var dot = doc.createElement("div");
        dot.className = (0, cva_1.cx)("simoder-custom-dot", isActive ? "simoder-custom-dot-active" : undefined);
        if (dot.setAttribute) {
            dot.setAttribute("role", "button");
            dot.setAttribute("tabindex", "0");
            dot.setAttribute("aria-label", dLbl);
            dot.setAttribute("title", dLbl);
        }
        if (dot.style) {
            dot.style.display = "inline-block";
            dot.style.width = dotSize + "px";
            dot.style.height = dotSize + "px";
            dot.style.margin = "0 4px";
            dot.style.cursor = "pointer";
            dot.style.verticalAlign = "middle";
        }
        (function (capturedVal) {
            (0, drawable_1.attachScalableImageStates)(doc, dot, {
                states: CAROUSEL_DOT_IMAGES,
                baselineWidth: dotSize,
                baselineHeight: dotSize,
                targetWidth: dotSize,
                targetHeight: dotSize,
                selected: isActive,
                host: host,
                audio: { on: "play_rolloverd", down: "play_clickc" },
                onActivate: function () {
                    pushEvent(host, patchId, node.action || "select_slide", node.id || "pagination", capturedVal);
                },
            });
        })(dVal);
        row.appendChild(dot);
    };
    for (var i = 0; i < opts.length; i += 1) {
        _loop_1(i);
    }
    return row;
}
/**
 * Render `Custom.Carousel` (`kind: "custom_carousel"`).
 */
function renderCustomCarouselNode(host, doc, patchId, node, renderChild, pushEvent) {
    var panel = doc.createElement("div");
    panel.className = "simoder-panel BuildingRollover_Background_White simoder-sharp-surface";
    if (node.label) {
        var title = doc.createElement("div");
        title.className = "simoder-text-title achievementModuleTitle";
        title.textContent = String(node.label);
        panel.appendChild(title);
    }
    var slides = Array.isArray(node.slides) && node.slides.length > 0
        ? node.slides
        : (Array.isArray(node.children) ? node.children : []);
    var activeIndex = typeof node.activeIndex === "number"
        ? node.activeIndex
        : (node.value !== undefined ? Number(node.value) || 0 : 0);
    var activeSlide = slides[activeIndex] || slides[0];
    if (activeSlide) {
        panel.appendChild(renderChild(activeSlide));
    }
    var dotOpts = [];
    for (var i = 0; i < slides.length; i += 1) {
        dotOpts.push({ value: String(i), label: "Slide " + (i + 1) });
    }
    panel.appendChild(renderCustomPaginationDotsNode(host, doc, patchId, {
        id: node.dotsId || (node.id ? node.id + "_dots" : "carousel_dots"),
        action: node.action || "select_slide",
        value: String(activeIndex),
        dotSize: node.dotSize,
        options: dotOpts,
    }, pushEvent));
    return panel;
}
  },
  "./custom/tabs": function(exports, module, require) {
"use strict";
/**
 * Scalable `Custom.Tabs` (`kind: "custom_tabs"`) backed by 9-slice `Custom.Button` tabs
 * (zero image stretching) for `Simoder-Base` (strict ES5 compatible).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderCustomTabsNode = renderCustomTabsNode;
var cva_1 = require("../utils/cva");
var buttons_1 = require("./buttons");
var indicators_1 = require("./indicators");
/**
 * Render `Custom.Tabs` (`kind: "custom_tabs"`).
 */
function renderCustomTabsNode(host, doc, patchId, node, renderChild, pushEvent) {
    var variant = String(node.tone || node.variant || "palette");
    var root = doc.createElement("div");
    root.className = (0, cva_1.cx)("simoder-tabs simoder-custom-tabs", variant === "palette" ? "simoder-custom-tabs-palette" : "simoder-custom-tabs-horizontal");
    var tabBar = doc.createElement("div");
    tabBar.className = variant === "palette"
        ? "simoder-tab-bar simoder-custom-tabs-bar Panel_Recessed_Background"
        : "simoder-tab-bar simoder-custom-tabs-bar";
    if (tabBar.setAttribute) {
        tabBar.setAttribute("role", "tablist");
    }
    if (tabBar.style) {
        tabBar.style.display = "block";
        tabBar.style.padding = variant === "palette" ? "5px 6px" : "2px 0";
        tabBar.style.boxSizing = "border-box";
    }
    var rawKids = Array.isArray(node.tabs) ? node.tabs : (Array.isArray(node.children) ? node.children : []);
    var tabs = [];
    for (var i = 0; i < rawKids.length; i += 1) {
        var ch = rawKids[i];
        if (ch && ch.kind !== "game_layout") {
            tabs.push(ch);
        }
    }
    var activeId = (node && node.value !== undefined && node.value !== null)
        ? String(node.value)
        : (tabs[0] && tabs[0].id ? String(tabs[0].id) : "");
    var activeTab = tabs[0] || null;
    for (var i = 0; i < tabs.length; i += 1) {
        if (tabs[i] && String(tabs[i].id || "") === activeId) {
            activeTab = tabs[i];
            break;
        }
    }
    var tabHeight = typeof node.height === "number" && node.height >= 20 ? Math.round(node.height) : 28;
    var minTabW = typeof node.width === "number" && node.width >= 60 ? Math.round(node.width) : 136;
    var _loop_1 = function (i) {
        var tn = tabs[i];
        if (!tn) {
            return "continue";
        }
        var tId = String(tn.id || ("tab_" + i));
        var isActive = tn === activeTab;
        var tabBtn = (0, buttons_1.renderCustomButtonNode)(host, doc, patchId, {
            id: tId,
            label: String(tn.label || tId),
            variant: isActive ? "confirm" : "standard",
            selected: isActive,
            disabled: tn.disabled === true,
            width: typeof tn.width === "number" && tn.width > 40 ? tn.width : minTabW,
            height: tabHeight,
            action: (node && node.action) || tn.action || "switch_tab",
        }, renderChild, function (evHost, evPatch, evAction, targetId) {
            pushEvent(evHost, evPatch, evAction, targetId, tId);
        });
        tabBtn.className = (0, cva_1.cx)(tabBtn.className, "simoder-custom-tab", isActive ? "simoder-custom-tab-active" : undefined);
        if (tabBtn.setAttribute) {
            tabBtn.setAttribute("role", "tab");
            tabBtn.setAttribute("aria-selected", isActive ? "true" : "false");
        }
        if (tabBtn.style) {
            tabBtn.style.display = "inline-block";
            tabBtn.style.verticalAlign = "middle";
            tabBtn.style.marginRight = "6px";
            tabBtn.style.marginBottom = "2px";
            tabBtn.style.overflow = "visible";
        }
        if (tn.badge !== undefined && tn.badge !== null && String(tn.badge) !== "") {
            var badgeEl = (0, indicators_1.renderCustomNotificationIndicatorNode)(doc, {
                count: tn.badge,
                height: 14,
                width: 14,
            });
            tabBtn.appendChild(badgeEl);
        }
        tabBar.appendChild(tabBtn);
    };
    for (var i = 0; i < tabs.length; i += 1) {
        _loop_1(i);
    }
    root.appendChild(tabBar);
    var tabBody = doc.createElement("div");
    tabBody.className = "simoder-tab-body";
    if (activeTab && Array.isArray(activeTab.children)) {
        for (var i = 0; i < activeTab.children.length; i += 1) {
            tabBody.appendChild(renderChild(activeTab.children[i]));
        }
    }
    root.appendChild(tabBody);
    return root;
}
  },
  "./custom/treetable": function(exports, module, require) {
"use strict";
/**
 * Tabular `Custom.TreeTable` (`kind: "tree_table"` / `"custom_tree_table"`)
 * with sticky column headers, visible vertical/horizontal grid lines, inline expand chevrons,
 * aligned secondary columns, and keyboard navigation (EAWebKit-2011-safe).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderCustomTreeTableNode = renderCustomTreeTableNode;
var cva_1 = require("../utils/cva");
var scrui_adapter_1 = require("../scrui-adapter");
var buttons_1 = require("./buttons");
function normalizeColumns(node) {
    var raw = Array.isArray(node.columns) ? node.columns : [];
    if (raw.length === 0) {
        return [{ key: "name", label: String(node.label || "Name"), align: "left" }];
    }
    var out = [];
    for (var i = 0; i < raw.length; i += 1) {
        var col = raw[i];
        if (typeof col === "string") {
            out.push({ key: "col_" + i, label: col, align: "left" });
        }
        else if (col && typeof col === "object") {
            out.push({
                key: String(col.key || ("col_" + i)),
                label: String(col.label || col.title || col.key || ""),
                width: col.width,
                align: col.align ? String(col.align) : "left",
            });
        }
    }
    return out.length > 0 ? out : [{ key: "name", label: "Name", align: "left" }];
}
function buildColGroup(doc, cols) {
    var cg = doc.createElement("colgroup");
    for (var i = 0; i < cols.length; i += 1) {
        var colEl = doc.createElement("col");
        if (colEl.style && cols[i].width !== undefined && cols[i].width !== null) {
            colEl.style.width = typeof cols[i].width === "number" ? cols[i].width + "px" : String(cols[i].width);
        }
        cg.appendChild(colEl);
    }
    return cg;
}
/**
 * Render `Custom.TreeTable` (`kind: "tree_table"` / `"custom_tree_table"`).
 */
function renderCustomTreeTableNode(host, doc, patchId, node, renderChild, pushEvent) {
    var cols = normalizeColumns(node);
    var showHeader = node.showHeader !== false;
    var selectedId = node.selectedId !== undefined && node.selectedId !== null
        ? String(node.selectedId)
        : (node.value !== undefined && node.value !== null ? String(node.value) : "");
    var defaultRowAction = String(node.action || "tree_select");
    var defaultExpandAction = String(node.expandAction || "tree_toggle");
    var root = doc.createElement("div");
    root.className = "simoder-treetable Panel_Recessed_Empty_Background_Square";
    if (root.setAttribute) {
        root.setAttribute("role", "treegrid");
        root.setAttribute("tabindex", "0");
    }
    if (root.style) {
        if (typeof node.width === "number" && node.width > 0) {
            root.style.width = Math.round(node.width) + "px";
        }
        if (typeof node.height === "number" && node.height > 0) {
            root.style.height = Math.round(node.height) + "px";
        }
    }
    var bodyWrap = doc.createElement("div");
    bodyWrap.className = "simoder-treetable-body";
    if (bodyWrap.setAttribute) {
        bodyWrap.setAttribute("data-simoder-treetable-body", JSON.stringify([patchId, String(node.id || "treetable")]));
    }
    if (bodyWrap.style && typeof node.maxHeight === "number" && node.maxHeight > 0) {
        bodyWrap.style.maxHeight = Math.round(node.maxHeight) + "px";
    }
    var bodyTable = doc.createElement("table");
    bodyTable.className = "simoder-treetable-grid";
    bodyTable.appendChild(buildColGroup(doc, cols));
    if (showHeader) {
        var thead = doc.createElement("thead");
        thead.className = "simoder-treetable-thead Panel_Header";
        var tr = doc.createElement("tr");
        for (var i = 0; i < cols.length; i += 1) {
            var th = doc.createElement("th");
            th.className = "simoder-treetable-th achievementModuleTitle";
            th.textContent = cols[i].label;
            if (th.style && cols[i].align) {
                th.style.textAlign = cols[i].align;
            }
            tr.appendChild(th);
        }
        thead.appendChild(tr);
        bodyTable.appendChild(thead);
    }
    var tbody = doc.createElement("tbody");
    var flatRows = [];
    var focusedIdx = -1;
    var appendRow = function (row, depth) {
        if (!row || typeof row !== "object") {
            return;
        }
        var rowId = String(row.id || "");
        var kids = Array.isArray(row.children) ? row.children : [];
        var hasKids = kids.length > 0 || row.expandable === true;
        var expanded = row.expanded !== undefined ? row.expanded === true : row.checked !== false;
        var isActive = row.active === true || row.selected === true || (selectedId !== "" && rowId === selectedId);
        var rowAction = String(row.action || defaultRowAction);
        var expandAction = String(row.expandAction || defaultExpandAction);
        var selectable = row.selectable !== false;
        var tr = doc.createElement("tr");
        tr.className = (0, cva_1.cx)("simoder-treetable-row", isActive ? "simoder-treetable-row-active Tab_Btm_On" : undefined, row.disabled === true ? "simoder-treetable-row-disabled" : undefined);
        if (tr.setAttribute) {
            tr.setAttribute("role", "row");
            tr.setAttribute("aria-level", String(depth + 1));
            if (hasKids) {
                tr.setAttribute("aria-expanded", expanded ? "true" : "false");
            }
            if (rowId) {
                tr.setAttribute("data-simoder-row-id", rowId);
            }
        }
        var rowIndex = flatRows.length;
        if (isActive) {
            focusedIdx = rowIndex;
        }
        flatRows.push({
            tr: tr,
            id: rowId,
            hasKids: hasKids,
            expanded: expanded,
            selectable: selectable,
            action: rowAction,
            expandAction: expandAction,
        });
        var hasBadge = row.badge !== undefined && row.badge !== null && String(row.badge) !== "";
        var labelText = String(row.label || row.text || "");
        var resolvedTooltip = row.tooltip
            ? String(row.tooltip)
            : (hasBadge ? labelText + " (" + String(row.badge) + ")" : labelText);
        if (resolvedTooltip && tr.setAttribute) {
            tr.setAttribute("title", resolvedTooltip);
        }
        // First column: tree indent + inline chevron + optional icon + label + optional badge
        var td0 = doc.createElement("td");
        td0.className = "simoder-treetable-cell simoder-treetable-cell-tree";
        if (resolvedTooltip && td0.setAttribute) {
            td0.setAttribute("title", resolvedTooltip);
        }
        var treeLine = doc.createElement("div");
        treeLine.className = "simoder-treetable-tree-line";
        if (treeLine.style) {
            treeLine.style.paddingLeft = Math.min(depth * 14, 98) + "px";
            if (hasBadge) {
                treeLine.style.position = "relative";
                treeLine.style.paddingRight = "30px";
            }
        }
        var expSlot = doc.createElement("span");
        expSlot.className = "simoder-treetable-expander";
        if (hasKids) {
            var chev = (0, buttons_1.renderCustomGlyph)(doc, expanded ? "chevron-down" : "chevron-right", 14);
            if (chev) {
                if (chev.el.style) {
                    chev.el.style.position = "relative";
                    chev.el.style.display = "inline-block";
                    chev.el.style.verticalAlign = "middle";
                }
                expSlot.appendChild(chev.el);
            }
            if (expSlot.setAttribute) {
                expSlot.setAttribute("role", "button");
                expSlot.setAttribute("aria-label", expanded ? "Collapse" : "Expand");
            }
            expSlot.onclick = function (e) {
                if (e && e.stopPropagation) {
                    e.stopPropagation();
                }
                if (row.disabled === true) {
                    return;
                }
                (0, scrui_adapter_1.playSoundById)("play_clickd");
                pushEvent(host, patchId, expandAction, rowId, String(!expanded));
            };
        }
        else {
            expSlot.className += " simoder-treetable-expander-empty";
        }
        treeLine.appendChild(expSlot);
        if (row.icon) {
            var ic = (0, buttons_1.renderCustomGlyph)(doc, String(row.icon), 14);
            if (ic) {
                if (ic.el.style) {
                    ic.el.style.position = "relative";
                    ic.el.style.display = "inline-block";
                    ic.el.style.verticalAlign = "middle";
                    ic.el.style.marginRight = "4px";
                }
                treeLine.appendChild(ic.el);
            }
        }
        var lbl = doc.createElement("span");
        lbl.className = "simoder-treetable-label";
        lbl.textContent = labelText;
        if (lbl.style) {
            lbl.style.display = "inline-block";
            lbl.style.maxWidth = row.icon ? "calc(100% - 40px)" : "calc(100% - 22px)";
            lbl.style.overflow = "hidden";
            lbl.style.textOverflow = "ellipsis";
            lbl.style.whiteSpace = "nowrap";
            lbl.style.verticalAlign = "middle";
        }
        if (resolvedTooltip && lbl.setAttribute) {
            lbl.setAttribute("title", resolvedTooltip);
        }
        treeLine.appendChild(lbl);
        if (hasBadge) {
            var b = doc.createElement("span");
            b.className = "simoder-badge simoder-badge-muted simoder-treetable-badge";
            b.textContent = String(row.badge);
            treeLine.appendChild(b);
        }
        td0.appendChild(treeLine);
        tr.appendChild(td0);
        var cells = Array.isArray(row.cells) ? row.cells : [];
        for (var ci = 1; ci < cols.length; ci += 1) {
            var td = doc.createElement("td");
            td.className = "simoder-treetable-cell";
            if (td.style && cols[ci].align) {
                td.style.textAlign = cols[ci].align;
            }
            var cellVal = cells[ci - 1];
            if (cellVal && typeof cellVal === "object" && cellVal.kind) {
                td.appendChild(renderChild(cellVal));
            }
            else if (cellVal !== undefined && cellVal !== null) {
                var cellStr = String(cellVal);
                if (cellStr !== "" && td.setAttribute) {
                    td.setAttribute("title", cellStr);
                }
                var span = doc.createElement("span");
                span.className = "simoder-treetable-cell-text";
                span.textContent = cellStr;
                td.appendChild(span);
            }
            tr.appendChild(td);
        }
        if (row.disabled !== true) {
            tr.onclick = function () {
                (0, scrui_adapter_1.playSoundById)("play_clickd");
                if (!selectable && hasKids) {
                    pushEvent(host, patchId, expandAction, rowId, String(!expanded));
                }
                else {
                    pushEvent(host, patchId, rowAction, rowId, null);
                }
            };
        }
        tbody.appendChild(tr);
        if (hasKids && expanded) {
            for (var ki = 0; ki < kids.length; ki += 1) {
                appendRow(kids[ki], depth + 1);
            }
        }
    };
    var topRows = Array.isArray(node.rows) ? node.rows : (Array.isArray(node.children) ? node.children : []);
    for (var i = 0; i < topRows.length; i += 1) {
        appendRow(topRows[i], 0);
    }
    root.onkeydown = function (e) {
        if (flatRows.length === 0) {
            return;
        }
        var code = e ? (e.keyCode || e.which) : 0;
        if (code === 40) {
            if (e && e.preventDefault) {
                e.preventDefault();
            }
            focusedIdx = Math.min(flatRows.length - 1, focusedIdx + 1);
            var target = flatRows[focusedIdx];
            if (target) {
                (0, scrui_adapter_1.playSoundById)("play_rolloverd");
                pushEvent(host, patchId, target.action, target.id, null);
            }
        }
        else if (code === 38) {
            if (e && e.preventDefault) {
                e.preventDefault();
            }
            focusedIdx = Math.max(0, focusedIdx <= 0 ? 0 : focusedIdx - 1);
            var target = flatRows[focusedIdx];
            if (target) {
                (0, scrui_adapter_1.playSoundById)("play_rolloverd");
                pushEvent(host, patchId, target.action, target.id, null);
            }
        }
        else if (code === 39 && focusedIdx >= 0) {
            var cur = flatRows[focusedIdx];
            if (cur && cur.hasKids && !cur.expanded) {
                if (e && e.preventDefault) {
                    e.preventDefault();
                }
                pushEvent(host, patchId, cur.expandAction, cur.id, "true");
            }
        }
        else if (code === 37 && focusedIdx >= 0) {
            var cur = flatRows[focusedIdx];
            if (cur && cur.hasKids && cur.expanded) {
                if (e && e.preventDefault) {
                    e.preventDefault();
                }
                pushEvent(host, patchId, cur.expandAction, cur.id, "false");
            }
        }
        else if (code === 13 && focusedIdx >= 0) {
            var cur = flatRows[focusedIdx];
            if (cur) {
                if (e && e.preventDefault) {
                    e.preventDefault();
                }
                pushEvent(host, patchId, cur.action, cur.id, null);
            }
        }
    };
    bodyTable.appendChild(tbody);
    bodyWrap.appendChild(bodyTable);
    root.appendChild(bodyWrap);
    return root;
}
  },
  "./engine-observations": function(exports, module, require) {
"use strict";
/** Allowlisted observations from the native game-to-EAWebKit bridge. */
Object.defineProperty(exports, "__esModule", { value: true });
exports.recordEngineObservation = recordEngineObservation;
exports.drainEngineObservations = drainEngineObservations;
var GAME_LOADED = 247678832;
var SIMULATION_BEAT = 237557144;
var REGION_UPDATED = 237568396;
var MAX_SAMPLES = 32;
var MAX_BEATS_PER_SAMPLE = 4096;
/** Record an allowed event ID after the original bridge handler returns. */
function recordEngineObservation(host, id) {
    if (id !== GAME_LOADED && id !== SIMULATION_BEAT && id !== REGION_UPDATED) {
        return;
    }
    var observations = host.engineObservations || (host.engineObservations = []);
    var last = observations[observations.length - 1];
    if (id === SIMULATION_BEAT && last && last.event === "simulation-beats" && last.count < MAX_BEATS_PER_SAMPLE) {
        last.count += 1;
        return;
    }
    if (observations.length >= MAX_SAMPLES) {
        observations.shift();
    }
    switch (id) {
        case GAME_LOADED:
            observations.push({ event: "game-loaded" });
            break;
        case REGION_UPDATED:
            observations.push({ event: "region-updated" });
            break;
        case SIMULATION_BEAT:
            observations.push({ event: "simulation-beats", count: 1 });
            break;
    }
}
/** Transfer queued observations once to the Rust host. */
function drainEngineObservations(host) {
    var observations = host.engineObservations || [];
    host.engineObservations = [];
    return observations;
}
  },
  "./game-assets/config": function(exports, module, require) {
"use strict";
/**
 * @summary SimCity UI asset composition policy owned by Simoder-Base.
 *
 * The host only delivers raw `SimCityData` stylesheet text, font bytes, asset bytes and
 * `.layout` JSON. Which stylesheets form the HUD/Launcher cascade, which autogen classes are
 * retained, and how CSS/fonts/layouts are composed are Base UI semantics.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_LAYOUT_INLINE_NODES = exports.MAX_LAYOUT_INLINE_DEPTH = exports.GROUP_LAYOUT = exports.TYPE_LAYOUT = exports.LAUNCHER_ACTIVE_AUTOGEN_CLASSES = exports.COMPATIBILITY_HUD_STYLE_IDS = exports.COMPATIBILITY_BASE_STYLE_IDS = void 0;
/** Verified original authoring stylesheet instance IDs in `SimCityData` load order. */
exports.COMPATIBILITY_BASE_STYLE_IDS = [
    0x92319616, 0x40969046, 0x8145af53, 0xd743498e,
    0x0292afe2, 0x14d97bd3, 0x06dec864, 0xcd6dd755,
];
/** Full 12-stylesheet HUD + FrontEnd cascade order verified against `SimCity_App.package`. */
exports.COMPATIBILITY_HUD_STYLE_IDS = [
    0x92319616, 0x40969046, 0x24e582ba, 0x7f44f9ee,
    0x8145af53, 0x06dec864, 0xcd6dd755, 0x0292afe2,
    0xd743498e, 0x14d97bd3, 0x2cf7a6e3, 0x5d342a03,
];
/** Curated autogen 9-slice families retained in the compact Launcher fallback bundle. */
exports.LAUNCHER_ACTIVE_AUTOGEN_CLASSES = [
    "btn-genericNormal",
    "btn-genericRollover",
    "btn-genericDown",
    "btn-genericDisabled",
    "btn-generic-toggleNormal",
    "btn-generic-toggleRollover",
    "btn-generic-toggleDown",
    "btn-generic-toggleDisabled",
    "btn-generic-toggleSelectedNormal",
    "btn-generic-toggleSelectedRollover",
    "btn-generic-toggleSelectedDown",
    "btn-generic-toggleSelectedDisabled",
    "window",
    "rlvr-window",
    "popup_white_glass_style",
];
/** Layout type/group identifiers used only for validation and diagnostics. */
exports.TYPE_LAYOUT = 0x67771f5c;
exports.GROUP_LAYOUT = 0x0b074e5a;
/** Maximum recursive `.layout` inlining depth and total visited nodes. */
exports.MAX_LAYOUT_INLINE_DEPTH = 32;
exports.MAX_LAYOUT_INLINE_NODES = 4096;
  },
  "./game-assets/css": function(exports, module, require) {
"use strict";
/**
 * @summary Allowlist CSS sanitizer, legacy gradient conversion, autogen filtering and URL rewriting.
 *
 * Owned by Simoder-Base UI abstraction. Simoder only delivers raw stylesheet text and raw asset
 * bytes. Tokenization uses [`tokenizeCss`](./tokenizer), so comments, strings and escapes cannot
 * smuggle `url(`, braces or comments past validation.
 *
 * Accepted shapes are an allowlist:
 * - constructs: style rules, plus at-rules in [`ALLOWED_AT_RULES`] (`@import`, `@namespace` and
 *   unknown at-rules are removed);
 * - URLs: safe virtual game asset paths (relative or `/game/asset/`) and base64 image data URIs
 *   (`data:image/png|jpeg|gif;base64,...`). Everything else is neutralized to `about:blank`.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.sanitizeStylesheetText = sanitizeStylesheetText;
exports.detectStylesheetName = detectStylesheetName;
exports.compatibilityHudGradients = compatibilityHudGradients;
exports.activeAutogenStyles = activeAutogenStyles;
exports.sanitizeVirtualAssetPath = sanitizeVirtualAssetPath;
exports.rewriteCssAssetUrls = rewriteCssAssetUrls;
exports.inlineCssAssetDataUrls = inlineCssAssetDataUrls;
var tokenizer_1 = require("./tokenizer");
/** At-rules accepted in game stylesheets; all others are dropped with lenient recovery. */
var ALLOWED_AT_RULES = {
    "media": true, "keyframes": true, "-webkit-keyframes": true, "-moz-keyframes": true,
    "font-face": true, "page": true, "supports": true, "charset": true
};
var SAFE_DATA_IMAGE = /^data:image\/(?:png|jpeg|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
var SAFE_SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;
var DEGREE = /^-?(?:\d+(?:\.\d*)?|\.\d+)deg$/i;
function hasNewline(raw) {
    return raw.indexOf("\n") !== -1 || raw.indexOf("\r") !== -1 || raw.indexOf("\f") !== -1;
}
/** Remove CSS comments, malformed `\border` authoring lines and non-allowlisted at-rules. */
function sanitizeStylesheetText(rawCss) {
    var tokens = (0, tokenizer_1.tokenizeCss)(rawCss);
    var filtered = [];
    var atLineStart = true;
    var skippingLine = false;
    for (var i = 0; i < tokens.length; i += 1) {
        var token = tokens[i];
        if (token.type === "comment") {
            continue;
        }
        if (skippingLine) {
            if (token.type === "whitespace" && hasNewline(token.raw)) {
                skippingLine = false;
                atLineStart = true;
                filtered.push({ type: "whitespace", value: "\n", raw: "\n" });
            }
            continue;
        }
        if (atLineStart) {
            if (token.type === "whitespace") {
                filtered.push(token);
                if (hasNewline(token.raw)) {
                    atLineStart = true;
                }
                continue;
            }
            if (token.type === "ident" && token.raw.charAt(0) === "\\") {
                var name_1 = token.value.replace(/^\\+/, "").toLowerCase();
                if (name_1 === "border") {
                    skippingLine = true;
                    continue;
                }
            }
            atLineStart = false;
        }
        if (token.type === "bad-string") {
            continue;
        }
        filtered.push(token);
    }
    var allowed = [];
    for (var i = 0; i < filtered.length; i += 1) {
        var token = filtered[i];
        if (token.type === "at-keyword" && !ALLOWED_AT_RULES[token.value]) {
            // Lenient recovery: skip the whole statement or balanced block.
            var depth = 0;
            var j = i + 1;
            for (; j < filtered.length; j += 1) {
                var t = filtered[j];
                if (t.type === "lbrace") {
                    depth += 1;
                }
                else if (t.type === "rbrace") {
                    depth -= 1;
                    if (depth <= 0) {
                        j += 1;
                        break;
                    }
                }
                else if (t.type === "semicolon" && depth === 0) {
                    j += 1;
                    break;
                }
            }
            i = j - 1;
            continue;
        }
        allowed.push(token);
    }
    return (0, tokenizer_1.rawOf)(allowed);
}
/** Detect a display filename for an installed CSS resource from its header comment or `.autogen*` class. */
function detectStylesheetName(instance, rawCss) {
    var header = rawCss.slice(0, 512);
    var tokens = (0, tokenizer_1.tokenizeCss)(header);
    var words = [];
    for (var i = 0; i < tokens.length; i += 1) {
        var t = tokens[i];
        if (t.type === "comment") {
            var parts = t.value.split(/[\s*{}/,]+/);
            for (var j = 0; j < parts.length; j += 1) {
                if (parts[j]) {
                    words.push(parts[j]);
                }
            }
        }
    }
    for (var i = 0; i < words.length; i += 1) {
        var word = words[i];
        var lower = word.toLowerCase();
        if (lower.length > 4 && lower.slice(-4) === ".css") {
            return word.replace(/,+$/, "");
        }
        if (word.charAt(0) === "." && word.length > 8 && word.slice(1, 8).toLowerCase() === "autogen" && /^[A-Za-z0-9._-]+$/.test(word.slice(1))) {
            return word.slice(1) + ".css";
        }
    }
    for (var i = 0; i < tokens.length; i += 1) {
        var t = tokens[i];
        if ((t.type === "ident" || t.type === "hash") && t.value.toLowerCase().indexOf("autogen") === 0 && /^[A-Za-z0-9._-]+$/.test(t.value)) {
            return t.value + ".css";
        }
    }
    var hex = instance.toString(16).toUpperCase();
    while (hex.length < 8) {
        hex = "0" + hex;
    }
    return hex + ".css";
}
/** Convert legacy `-moz-linear-gradient(...)` functions to standard `linear-gradient(...)`. */
function compatibilityHudGradients(css) {
    var tokens = (0, tokenizer_1.tokenizeCss)(css);
    var out = "";
    var i = 0;
    while (i < tokens.length) {
        var token = tokens[i];
        if (token.type !== "function" || token.value !== "-moz-linear-gradient") {
            out += token.raw;
            i += 1;
            continue;
        }
        var depth = 1;
        var j = i + 1;
        var comma = -1;
        while (j < tokens.length && depth > 0) {
            var t = tokens[j];
            if (t.type === "function" || t.type === "lparen") {
                depth += 1;
            }
            else if (t.type === "rparen") {
                depth -= 1;
            }
            else if (t.type === "comma" && depth === 1 && comma === -1) {
                comma = j;
            }
            if (depth > 0) {
                j += 1;
            }
        }
        if (depth !== 0 || comma === -1) {
            out += token.raw;
            i += 1;
            continue;
        }
        var dirTokens = tokens.slice(i + 1, comma);
        var dir = "180deg";
        for (var k = dirTokens.length - 1; k >= 0; k -= 1) {
            if (dirTokens[k].type === "whitespace") {
                continue;
            }
            if (DEGREE.test(dirTokens[k].raw)) {
                dir = dirTokens[k].raw;
            }
            break;
        }
        var stops = "";
        for (var k = comma + 1; k < j; k += 1) {
            var t = tokens[k];
            if (t.type === "whitespace") {
                if (stops.length > 0 && stops.charAt(stops.length - 1) !== " ") {
                    stops += " ";
                }
            }
            else {
                stops += t.raw;
            }
        }
        stops = stops.replace(/^\s+|\s+$/g, "");
        if (!stops) {
            out += token.raw;
            i += 1;
            continue;
        }
        out += "linear-gradient(" + dir + ", " + stops + ")";
        i = j + 1;
    }
    return out;
}
/** Retain flat `autogen*` CSS rules whose selector references an active class. */
function activeAutogenStyles(css, activeClasses) {
    var tokens = (0, tokenizer_1.tokenizeCss)(sanitizeStylesheetText(css));
    var out = "";
    var i = 0;
    while (i < tokens.length) {
        var token = tokens[i];
        if (token.type === "whitespace") {
            i += 1;
            continue;
        }
        if (token.type === "at-keyword") {
            var depth_1 = 0;
            var j = i + 1;
            for (; j < tokens.length; j += 1) {
                var t = tokens[j];
                if (t.type === "lbrace") {
                    depth_1 += 1;
                }
                else if (t.type === "rbrace") {
                    depth_1 -= 1;
                    if (depth_1 <= 0) {
                        j += 1;
                        break;
                    }
                }
                else if (t.type === "semicolon" && depth_1 === 0) {
                    j += 1;
                    break;
                }
            }
            i = j;
            continue;
        }
        var selectorStart = i;
        var open_1 = -1;
        var paren = 0;
        for (var j = i; j < tokens.length; j += 1) {
            var t = tokens[j];
            if (t.type === "lparen" || t.type === "function") {
                paren += 1;
            }
            else if (t.type === "rparen") {
                paren -= 1;
            }
            else if (t.type === "lbrace" && paren <= 0) {
                open_1 = j;
                break;
            }
            else if (t.type === "semicolon" && paren <= 0) {
                break;
            }
        }
        if (open_1 === -1) {
            break;
        }
        var depth = 1;
        var close_1 = -1;
        var nested = false;
        for (var j = open_1 + 1; j < tokens.length; j += 1) {
            var t = tokens[j];
            if (t.type === "lbrace") {
                depth += 1;
                nested = true;
            }
            else if (t.type === "rbrace") {
                depth -= 1;
                if (depth === 0) {
                    close_1 = j;
                    break;
                }
            }
        }
        if (close_1 === -1) {
            break;
        }
        var selectorTokens = tokens.slice(selectorStart, open_1);
        var bodyTokens = tokens.slice(open_1 + 1, close_1);
        i = close_1 + 1;
        if (nested || selectorTokens.length === 0) {
            continue;
        }
        var matches = false;
        for (var k = 0; k < selectorTokens.length - 1; k += 1) {
            if (selectorTokens[k].type === "delim" && selectorTokens[k].value === "." && selectorTokens[k + 1].type === "ident") {
                if (activeClasses[selectorTokens[k + 1].value]) {
                    matches = true;
                    break;
                }
            }
        }
        if (!matches) {
            continue;
        }
        out += (0, tokenizer_1.rawOf)(selectorTokens).replace(/^\s+|\s+$/g, "") + "{" + (0, tokenizer_1.rawOf)(bodyTokens).replace(/^\s+|\s+$/g, "") + "}\n";
    }
    return out;
}
/** Allowlist a virtual game UI asset path, rejecting traversal, URLs, schemes and non-allowlisted characters. */
function sanitizeVirtualAssetPath(reference) {
    if (typeof reference !== "string") {
        return null;
    }
    var trimmed = reference.replace(/^\s+|\s+$/g, "");
    if (!trimmed || trimmed.length > 512) {
        return null;
    }
    var stripped = trimmed;
    if (stripped.indexOf("/game/asset/") === 0) {
        stripped = stripped.slice("/game/asset/".length);
    }
    else if (stripped.indexOf("/game-ui/") === 0) {
        stripped = stripped.slice("/game-ui/".length);
    }
    else if (stripped.charAt(0) === "/") {
        stripped = stripped.replace(/^\/+/, "");
    }
    var parts = stripped.split("/");
    var clean = [];
    for (var i = 0; i < parts.length; i += 1) {
        var seg = parts[i];
        if (!seg) {
            continue;
        }
        if (seg === "." || seg === ".." || seg.charAt(0) === ".") {
            return null;
        }
        if (!SAFE_SEGMENT.test(seg)) {
            return null;
        }
        clean.push(seg);
    }
    if (clean.length === 0) {
        return null;
    }
    return clean.join("/");
}
/** Resolve one CSS URL value into an allowlisted replacement, or `about:blank` + optional missing asset. */
function resolveUrl(rawArg, mode, resolve) {
    var arg = rawArg.replace(/^\s+|\s+$/g, "");
    if (SAFE_DATA_IMAGE.test(arg)) {
        return { replacement: arg, missing: null };
    }
    if (arg.indexOf("/game/asset/") === 0) {
        var safe = sanitizeVirtualAssetPath(arg);
        return safe ? { replacement: "/game/asset/" + safe, missing: null } : { replacement: "about:blank", missing: null };
    }
    var relative = arg;
    if (relative.indexOf("../") === 0) {
        relative = relative.slice(3);
    }
    var clean = sanitizeVirtualAssetPath(relative);
    if (!clean) {
        return { replacement: "about:blank", missing: null };
    }
    if (mode === "rewrite") {
        return { replacement: "/game/asset/" + clean, missing: null };
    }
    var resolved = resolve ? resolve(clean) : null;
    if (resolved) {
        return { replacement: resolved, missing: null };
    }
    return { replacement: "about:blank", missing: clean };
}
function transformCssUrls(css, mode, resolve) {
    var tokens = (0, tokenizer_1.tokenizeCss)(css);
    var out = "";
    var missing = [];
    var i = 0;
    while (i < tokens.length) {
        var token = tokens[i];
        var rawArg = null;
        var consumed = 1;
        var isUrl = false;
        if (token.type === "url") {
            rawArg = token.value;
            isUrl = true;
        }
        else if (token.type === "function" && token.value === "url") {
            isUrl = true;
            var j = i + 1;
            while (j < tokens.length && tokens[j].type === "whitespace") {
                j += 1;
            }
            if (j < tokens.length && tokens[j].type === "string") {
                rawArg = tokens[j].value;
                j += 1;
                while (j < tokens.length && tokens[j].type === "whitespace") {
                    j += 1;
                }
                if (j < tokens.length && tokens[j].type === "rparen") {
                    consumed = j - i + 1;
                }
            }
        }
        if (token.type === "bad-url") {
            out += "url(\"about:blank\")";
            i += 1;
            continue;
        }
        if (!isUrl || rawArg === null) {
            out += token.raw;
            i += 1;
            continue;
        }
        var resolved = resolveUrl(rawArg, mode, resolve);
        if (resolved.missing !== null && missing.indexOf(resolved.missing) === -1) {
            missing.push(resolved.missing);
        }
        out += "url(\"" + resolved.replacement + "\")";
        i += consumed;
    }
    return { css: out, missing: missing };
}
/** Rewrite relative `url(...)` references to `/game/asset/<path>` for AppWindow/WebView2 stages. */
function rewriteCssAssetUrls(css) {
    return transformCssUrls(css, "rewrite");
}
/** Inline relative `url(...)` references as `data:` URIs; reports paths the resolver could not supply. */
function inlineCssAssetDataUrls(css, resolve) {
    return transformCssUrls(css, "inline", resolve);
}
  },
  "./game-assets/fonts": function(exports, module, require) {
"use strict";
/**
 * @summary OpenType/TrueType metadata reader and `@font-face` generator owned by Simoder-Base UI.
 *
 * Simoder only delivers raw font bytes; family/weight/italic extraction and CSS rule generation
 * are UI abstraction semantics.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseOpenTypeDescriptor = parseOpenTypeDescriptor;
exports.formatFontFaceCss = formatFontFaceCss;
var SAFE_FONT_NAME = /^[A-Za-z0-9 _.()\-]+$/;
function readU16Be(bytes, offset) {
    if (offset < 0 || offset + 2 > bytes.length) {
        return null;
    }
    return (bytes[offset] << 8) | bytes[offset + 1];
}
function readU32Be(bytes, offset) {
    if (offset < 0 || offset + 4 > bytes.length) {
        return null;
    }
    return ((bytes[offset] * 0x1000000) + (bytes[offset + 1] << 16) + (bytes[offset + 2] << 8) + bytes[offset + 3]);
}
function bytesEqual(bytes, offset, expected) {
    if (offset < 0 || offset + expected.length > bytes.length) {
        return false;
    }
    for (var i = 0; i < expected.length; i += 1) {
        if (bytes[offset + i] !== expected[i]) {
            return false;
        }
    }
    return true;
}
function decodeNameString(platformId, raw) {
    var decoded = "";
    if (platformId === 0 || platformId === 3) {
        if (raw.length % 2 !== 0) {
            return null;
        }
        for (var i = 0; i < raw.length; i += 2) {
            var code = (raw[i] << 8) | raw[i + 1];
            if (code === 0) {
                continue;
            }
            decoded += String.fromCharCode(code);
        }
    }
    else if (platformId === 1) {
        for (var i = 0; i < raw.length; i += 1) {
            decoded += String.fromCharCode(raw[i]);
        }
    }
    else {
        return null;
    }
    var trimmed = decoded.replace(/^[\u0000\s]+|[\u0000\s]+$/g, "");
    if (!trimmed || trimmed.length > 128 || !SAFE_FONT_NAME.test(trimmed)) {
        return null;
    }
    return trimmed;
}
/** Inspect raw OpenType/TrueType bytes and extract CSS family, weight, style and container format. */
function parseOpenTypeDescriptor(instance, bytes) {
    if (!bytes || bytes.length < 12) {
        return null;
    }
    var mime = "";
    var ext = "";
    if (bytesEqual(bytes, 0, [0x00, 0x01, 0x00, 0x00]) || bytesEqual(bytes, 0, [0x74, 0x72, 0x75, 0x65])) {
        mime = "font/ttf";
        ext = "ttf";
    }
    else if (bytesEqual(bytes, 0, [0x4f, 0x54, 0x54, 0x4f])) {
        mime = "font/otf";
        ext = "otf";
    }
    else {
        return null;
    }
    var numTables = readU16Be(bytes, 4);
    if (numTables === null) {
        return null;
    }
    var nameTable = null;
    var os2Table = null;
    var records = Math.min(numTables, 64);
    for (var idx = 0; idx < records; idx += 1) {
        var rec = 12 + idx * 16;
        if (rec + 16 > bytes.length) {
            break;
        }
        var offset = readU32Be(bytes, rec + 8);
        var length_1 = readU32Be(bytes, rec + 12);
        if (offset === null || length_1 === null || offset + length_1 > bytes.length) {
            continue;
        }
        if (bytesEqual(bytes, rec, [0x6e, 0x61, 0x6d, 0x65])) {
            nameTable = [offset, length_1];
        }
        else if (bytesEqual(bytes, rec, [0x4f, 0x53, 0x2f, 0x32])) {
            os2Table = [offset, length_1];
        }
    }
    if (!nameTable) {
        return null;
    }
    var nameBuf = bytes.subarray(nameTable[0], nameTable[0] + nameTable[1]);
    var count = readU16Be(nameBuf, 2);
    var strStorage = readU16Be(nameBuf, 4);
    if (count === null || strStorage === null) {
        return null;
    }
    var family1 = null;
    var subfamily2 = null;
    var postscript6 = null;
    var typographic16 = null;
    var typographicSub17 = null;
    var recCount = Math.min(count, 256);
    var _loop_1 = function (idx) {
        var rec = 6 + idx * 12;
        var platformId = readU16Be(nameBuf, rec);
        if (platformId === null) {
            return "break";
        }
        var languageId = readU16Be(nameBuf, rec + 4) || 0;
        var nameId = readU16Be(nameBuf, rec + 6);
        var length_2 = readU16Be(nameBuf, rec + 8);
        var strOff = readU16Be(nameBuf, rec + 10);
        if (nameId === null || length_2 === null || strOff === null) {
            return "continue";
        }
        var start = strStorage + strOff;
        var end = start + length_2;
        if (start < 0 || end > nameBuf.length) {
            return "continue";
        }
        var text = decodeNameString(platformId, nameBuf.subarray(start, end));
        if (!text) {
            return "continue";
        }
        var prefer = platformId === 3 && (languageId === 0x0409 || languageId === 0);
        var assign = function (current) { return current === null || prefer ? text : current; };
        if (nameId === 1) {
            family1 = assign(family1);
        }
        else if (nameId === 2) {
            subfamily2 = assign(subfamily2);
        }
        else if (nameId === 6) {
            postscript6 = assign(postscript6);
        }
        else if (nameId === 16) {
            typographic16 = assign(typographic16);
        }
        else if (nameId === 17) {
            typographicSub17 = assign(typographicSub17);
        }
    };
    for (var idx = 0; idx < recCount; idx += 1) {
        var state_1 = _loop_1(idx);
        if (state_1 === "break")
            break;
    }
    var family = typographic16 || family1;
    if (!family) {
        return null;
    }
    var subLower = (typographicSub17 || subfamily2 || "").toLowerCase();
    var weight = 400;
    if (subLower.indexOf("bold") !== -1 || subLower.indexOf("black") !== -1 || subLower.indexOf("heavy") !== -1) {
        weight = 700;
    }
    else if (subLower.indexOf("medium") !== -1 || subLower.indexOf("semibold") !== -1 || subLower.indexOf("demi") !== -1) {
        weight = 600;
    }
    else if (subLower.indexOf("light") !== -1 || subLower.indexOf("thin") !== -1) {
        weight = 300;
    }
    if (os2Table && os2Table[1] >= 6) {
        var rawWeight = readU16Be(bytes, os2Table[0] + 4);
        if (rawWeight !== null && rawWeight >= 100 && rawWeight <= 900) {
            if (!(weight === 700 && rawWeight === 400)) {
                weight = rawWeight;
            }
        }
    }
    var italic = subLower.indexOf("italic") !== -1 || subLower.indexOf("oblique") !== -1;
    var postscriptName = postscript6 && postscript6.toLowerCase() !== family.toLowerCase() ? postscript6 : null;
    return { instance: instance, family: family, postscriptName: postscriptName, weight: weight, italic: italic, mime: mime, ext: ext };
}
/** Format `@font-face` CSS rules for a discovered descriptor. */
function formatFontFaceCss(desc) {
    var style = desc.italic ? "italic" : "normal";
    var fmt = desc.ext === "otf" ? "opentype" : "truetype";
    var hex = desc.instance.toString(16).toUpperCase();
    while (hex.length < 8) {
        hex = "0" + hex;
    }
    var url = "/game/font/" + hex + "." + desc.ext;
    var out = "@font-face { font-family: \"" + desc.family + "\"; src: url(\"" + url + "\") format(\"" + fmt + "\"); font-weight: " + desc.weight + "; font-style: " + style + "; }";
    if (desc.postscriptName) {
        out += "\n@font-face { font-family: \"" + desc.postscriptName + "\"; src: url(\"" + url + "\") format(\"" + fmt + "\"); font-weight: " + desc.weight + "; font-style: " + style + "; }";
    }
    return out;
}
  },
  "./game-assets/index": function(exports, module, require) {
"use strict";
/**
 * @summary Base-owned raw game asset composition entry points.
 *
 * Host contract: raw CSS text per stylesheet instance, raw font bytes, raw image bytes keyed by
 * virtual asset path, and raw `.layout` resources. Base owns every transformation and policy.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.LAUNCHER_ACTIVE_AUTOGEN_CLASSES = exports.COMPATIBILITY_HUD_STYLE_IDS = exports.COMPATIBILITY_BASE_STYLE_IDS = exports.sanitizeVirtualAssetPath = exports.sanitizeStylesheetText = exports.rewriteCssAssetUrls = exports.inlineCssAssetDataUrls = exports.detectStylesheetName = exports.compatibilityHudGradients = exports.activeAutogenStyles = exports.parseOpenTypeDescriptor = exports.formatFontFaceCss = exports.composeGameLayouts = void 0;
exports.decodeBase64 = decodeBase64;
exports.defaultLauncherAssetsRequest = defaultLauncherAssetsRequest;
exports.defaultAppWindowAssetsRequest = defaultAppWindowAssetsRequest;
exports.composeGameCss = composeGameCss;
exports.composeRawGameLayouts = composeRawGameLayouts;
var config_1 = require("./config");
var css_1 = require("./css");
var fonts_1 = require("./fonts");
var layouts_1 = require("./layouts");
var layouts_2 = require("./layouts");
Object.defineProperty(exports, "composeGameLayouts", { enumerable: true, get: function () { return layouts_2.composeGameLayouts; } });
var fonts_2 = require("./fonts");
Object.defineProperty(exports, "formatFontFaceCss", { enumerable: true, get: function () { return fonts_2.formatFontFaceCss; } });
Object.defineProperty(exports, "parseOpenTypeDescriptor", { enumerable: true, get: function () { return fonts_2.parseOpenTypeDescriptor; } });
var css_2 = require("./css");
Object.defineProperty(exports, "activeAutogenStyles", { enumerable: true, get: function () { return css_2.activeAutogenStyles; } });
Object.defineProperty(exports, "compatibilityHudGradients", { enumerable: true, get: function () { return css_2.compatibilityHudGradients; } });
Object.defineProperty(exports, "detectStylesheetName", { enumerable: true, get: function () { return css_2.detectStylesheetName; } });
Object.defineProperty(exports, "inlineCssAssetDataUrls", { enumerable: true, get: function () { return css_2.inlineCssAssetDataUrls; } });
Object.defineProperty(exports, "rewriteCssAssetUrls", { enumerable: true, get: function () { return css_2.rewriteCssAssetUrls; } });
Object.defineProperty(exports, "sanitizeStylesheetText", { enumerable: true, get: function () { return css_2.sanitizeStylesheetText; } });
Object.defineProperty(exports, "sanitizeVirtualAssetPath", { enumerable: true, get: function () { return css_2.sanitizeVirtualAssetPath; } });
var config_2 = require("./config");
Object.defineProperty(exports, "COMPATIBILITY_BASE_STYLE_IDS", { enumerable: true, get: function () { return config_2.COMPATIBILITY_BASE_STYLE_IDS; } });
Object.defineProperty(exports, "COMPATIBILITY_HUD_STYLE_IDS", { enumerable: true, get: function () { return config_2.COMPATIBILITY_HUD_STYLE_IDS; } });
Object.defineProperty(exports, "LAUNCHER_ACTIVE_AUTOGEN_CLASSES", { enumerable: true, get: function () { return config_2.LAUNCHER_ACTIVE_AUTOGEN_CLASSES; } });
var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
/** Decode base64 into bytes without relying on host/browser base64 globals. */
function decodeBase64(input) {
    var clean = (input || "").replace(/[^A-Za-z0-9+/=]/g, "");
    var out = [];
    var buffer = 0;
    var bits = 0;
    for (var i = 0; i < clean.length; i += 1) {
        var ch = clean.charAt(i);
        if (ch === "=") {
            break;
        }
        var value = B64.indexOf(ch);
        if (value === -1) {
            continue;
        }
        buffer = (buffer << 6) | value;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out.push((buffer >> bits) & 0xff);
        }
    }
    return new Uint8Array(out);
}
/** Parse an 8-digit hex instance identifier from a host key; returns 0 when malformed. */
function parseInstance(value) {
    var parsed = parseInt(String(value || "").replace(/^0x/i, ""), 16);
    return isFinite(parsed) ? parsed : 0;
}
/** Minimal request for the HUD/Launcher CSS fallback cascade. */
function defaultLauncherAssetsRequest() {
    return { stylesheets: config_1.COMPATIBILITY_HUD_STYLE_IDS.slice(), fonts: true, assets: [], mode: "inline" };
}
/** Minimal request for AppWindow stylesheets (URLs are rewritten, not inlined). */
function defaultAppWindowAssetsRequest() {
    return { stylesheets: config_1.COMPATIBILITY_HUD_STYLE_IDS.slice(), fonts: true, assets: [], mode: "rewrite" };
}
/** Compose game stylesheets and font faces from raw host inputs. */
function composeGameCss(raw) {
    var parts = [];
    var missing = [];
    var inlineMode = raw.mode === "inline";
    var fonts = raw.fonts || [];
    for (var i = 0; i < fonts.length; i += 1) {
        var font = fonts[i];
        try {
            var desc = (0, fonts_1.parseOpenTypeDescriptor)(parseInstance(font.instance), decodeBase64(font.bytesBase64));
            if (desc) {
                parts.push((0, fonts_1.formatFontFaceCss)(desc));
            }
        }
        catch (_e) { /* malformed font bytes are skipped */ }
    }
    var active = {};
    for (var i = 0; i < config_1.LAUNCHER_ACTIVE_AUTOGEN_CLASSES.length; i += 1) {
        active[config_1.LAUNCHER_ACTIVE_AUTOGEN_CLASSES[i]] = true;
    }
    var sheets = raw.stylesheets || [];
    var assets = raw.assets || {};
    for (var i = 0; i < sheets.length; i += 1) {
        var sheet = sheets[i];
        var instance = parseInstance(sheet.instance);
        var text = String(sheet.text || "");
        var display = (0, css_1.detectStylesheetName)(instance, text);
        var filtered = display.toLowerCase().indexOf("autogen") === 0 ? (0, css_1.activeAutogenStyles)(text, active) : (0, css_1.sanitizeStylesheetText)(text);
        if (!filtered.replace(/^\s+|\s+$/g, "")) {
            continue;
        }
        var grads = (0, css_1.compatibilityHudGradients)(filtered);
        if (inlineMode) {
            var result = (0, css_1.inlineCssAssetDataUrls)(grads, function (path) {
                var asset = assets[path];
                if (!asset || !asset.bytesBase64) {
                    return null;
                }
                return "data:" + asset.mime + ";base64," + asset.bytesBase64;
            });
            for (var m = 0; m < result.missing.length; m += 1) {
                if (missing.indexOf(result.missing[m]) === -1) {
                    missing.push(result.missing[m]);
                }
            }
            parts.push(result.css);
        }
        else {
            parts.push((0, css_1.rewriteCssAssetUrls)(grads).css);
        }
    }
    return { css: parts.join("\n"), missingAssets: missing };
}
/** Compose raw game layouts into the `host.gameLayouts` map consumed by native layout renderers. */
function composeRawGameLayouts(raw) {
    return (0, layouts_1.composeGameLayouts)(raw);
}
  },
  "./game-assets/layouts": function(exports, module, require) {
"use strict";
/**
 * @summary Declarative `.layout` reference resolution and bounded recursive `layoutPath` inlining.
 *
 * Owned by Simoder-Base UI. Simoder only delivers raw `.layout` JSON resources; control-ID
 * selection, module merging, child ID namespacing and cycle/depth bounds live here.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.fnv1Lower = fnv1Lower;
exports.resolveLayoutInstance = resolveLayoutInstance;
exports.composeLayoutTree = composeLayoutTree;
exports.composeGameLayouts = composeGameLayouts;
exports.isDeclarativeLayoutType = isDeclarativeLayoutType;
var config_1 = require("./config");
/** Multiply a 32-bit value by the FNV-1 prime modulo 2^32 without `Math.imul` (EAWebKit is ES5). */
function fnv1Multiply(hash) {
    var lo = hash & 0xffff;
    var hi = (hash >>> 16) & 0xffff;
    var product = lo * 0x0193;
    var high = (lo * 0x0100 + hi * 0x0193 + Math.floor(product / 0x10000)) & 0xffff;
    return ((high * 0x10000) + (product & 0xffff)) >>> 0;
}
/** Compute SimCity's lowercase FNV-1 filename-stem hash. */
function fnv1Lower(stem) {
    var lower = stem.toLowerCase();
    var h = 0x811c9dc5;
    for (var i = 0; i < lower.length; i += 1) {
        h = fnv1Multiply(h) ^ lower.charCodeAt(i);
    }
    return h >>> 0;
}
function hex8(value) {
    var hex = (value >>> 0).toString(16).toUpperCase();
    while (hex.length < 8) {
        hex = "0" + hex;
    }
    return hex;
}
function knownLayoutInstance(stem) {
    var lower = stem.toLowerCase();
    if (lower === "categorybuttonwithicon2") {
        return 0x33b37bae;
    }
    if (lower === "budgetbutton") {
        return 0xde286e0e;
    }
    return null;
}
/** Resolve a `.layout` reference (`"0x154B8B98"`, `"154B8B98"`, or `"Layouts/Palette/SpeedPanel.js"`). */
function resolveLayoutInstance(reference) {
    var trimmed = reference.replace(/^\s+|\s+$/g, "");
    if (!trimmed || trimmed.length > 256 || /[^\x00-\x7f]/.test(trimmed) || trimmed.indexOf("..") !== -1 || /[:?#%\u0000]/.test(trimmed)) {
        throw new Error("invalid layout reference '" + reference + "'");
    }
    var hexPart = null;
    if (trimmed.indexOf("0x") === 0 || trimmed.indexOf("0X") === 0) {
        hexPart = trimmed.slice(2);
    }
    if (hexPart !== null) {
        if (!/^[0-9a-fA-F]{1,8}$/.test(hexPart)) {
            throw new Error("invalid hex layout id '" + reference + "'");
        }
        return parseInt(hexPart, 16);
    }
    if (trimmed.length === 8 && /^[0-9a-fA-F]{8}$/.test(trimmed)) {
        return parseInt(trimmed, 16);
    }
    var parts = trimmed.split(/[\/\\]/);
    var name = parts[parts.length - 1] || "";
    var stem = "";
    if (name.length > 3 && name.slice(-3) === ".js") {
        stem = name.slice(0, -3);
    }
    else if (name.length > 5 && name.slice(-5) === ".json") {
        stem = name.slice(0, -5);
    }
    else {
        throw new Error("unsupported declarative layout reference '" + reference + "'");
    }
    if (!stem || !/^[A-Za-z0-9_\- ]+$/.test(stem)) {
        throw new Error("invalid layout filename '" + reference + "'");
    }
    var known = knownLayoutInstance(stem);
    return known !== null ? known : fnv1Lower(stem);
}
function cloneJson(value) {
    if (value === null || typeof value !== "object") {
        return value;
    }
    if (Array.isArray(value)) {
        var arr = [];
        for (var i = 0; i < value.length; i += 1) {
            arr.push(cloneJson(value[i]));
        }
        return arr;
    }
    var out = {};
    var keys = Object.keys(value);
    for (var i = 0; i < keys.length; i += 1) {
        out[keys[i]] = cloneJson(value[keys[i]]);
    }
    return out;
}
function rawResource(resources, reference) {
    if (Object.prototype.hasOwnProperty.call(resources, reference)) {
        return resources[reference];
    }
    try {
        var id = resolveLayoutInstance(reference);
        var upper = hex8(id);
        if (Object.prototype.hasOwnProperty.call(resources, upper)) {
            return resources[upper];
        }
        var lower = upper.toLowerCase();
        if (Object.prototype.hasOwnProperty.call(resources, lower)) {
            return resources[lower];
        }
    }
    catch (_e) { /* unresolved reference */ }
    return null;
}
function mergeModule(template, wrapper, path) {
    if (!template || typeof template !== "object" || Array.isArray(template)) {
        throw new Error("module template is not an object");
    }
    var result = {};
    var keys = Object.keys(template);
    for (var i = 0; i < keys.length; i += 1) {
        result[keys[i]] = cloneJson(template[keys[i]]);
    }
    var children = Array.isArray(result.children) ? result.children.slice() : [];
    if (Array.isArray(wrapper.children)) {
        for (var i = 0; i < wrapper.children.length; i += 1) {
            children.push(cloneJson(wrapper.children[i]));
        }
    }
    var wkeys = Object.keys(wrapper);
    for (var i = 0; i < wkeys.length; i += 1) {
        var key = wkeys[i];
        if (key !== "children" && key !== "exposedProperties" && key !== "layoutPath") {
            result[key] = cloneJson(wrapper[key]);
        }
    }
    result.children = children;
    result._module = path;
    return result;
}
function namespaceChildIds(node, prefix) {
    if (!node || typeof node !== "object") {
        return;
    }
    if (Object.prototype.hasOwnProperty.call(node, "instanceID")) {
        var idText = typeof node.instanceID === "string" ? node.instanceID : String(node.instanceID);
        node.instanceID = fnv1Lower(prefix + "::" + idText);
    }
    if (Array.isArray(node.children)) {
        for (var i = 0; i < node.children.length; i += 1) {
            namespaceChildIds(node.children[i], prefix);
        }
    }
}
function inlineNode(node, resources, stack, count) {
    count.value += 1;
    if (count.value > config_1.MAX_LAYOUT_INLINE_NODES || stack.length > config_1.MAX_LAYOUT_INLINE_DEPTH) {
        throw new Error("declarative layout graph exceeds preview bounds");
    }
    var path = node && typeof node.layoutPath === "string" ? node.layoutPath : "";
    if (path && path.toLowerCase() !== "none" && !node._module) {
        var modId = resolveLayoutInstance(path);
        for (var i = 0; i < stack.length; i += 1) {
            if (stack[i] === modId) {
                throw new Error("layout module cycle detected at '" + path + "'");
            }
        }
        var raw = rawResource(resources, path);
        if (!raw) {
            node._module = path;
            node._missing = true;
            node.children = [];
            return node;
        }
        stack.push(modId);
        var template = raw;
        var wrapperIdSource = node.instanceID !== undefined ? (typeof node.instanceID === "string" ? node.instanceID : String(node.instanceID)) : hex8(modId);
        var merged = mergeModule(template, node, path);
        if (Array.isArray(merged.children)) {
            for (var i = 0; i < merged.children.length; i += 1) {
                namespaceChildIds(merged.children[i], wrapperIdSource);
            }
        }
        merged = inlineNode(merged, resources, stack, count);
        stack.pop();
        return merged;
    }
    if (node && Array.isArray(node.children)) {
        for (var i = 0; i < node.children.length; i += 1) {
            node.children[i] = inlineNode(node.children[i], resources, stack, count);
        }
    }
    return node;
}
function findControlId(node, controlId) {
    if (!node || typeof node !== "object") {
        return null;
    }
    if (node.controlID === controlId) {
        return node;
    }
    if (Array.isArray(node.children)) {
        for (var i = 0; i < node.children.length; i += 1) {
            var found = findControlId(node.children[i], controlId);
            if (found) {
                return found;
            }
        }
    }
    return null;
}
/** Inline one raw layout reference, then select `#controlID` when requested. */
function composeLayoutTree(payload, reference) {
    var resources = payload.resources || {};
    var hash = reference.indexOf("#");
    var baseRef = hash === -1 ? reference : reference.slice(0, hash);
    var controlText = hash === -1 ? "" : reference.slice(hash + 1);
    var raw = rawResource(resources, baseRef);
    if (raw === null) {
        return null;
    }
    var inlined = inlineNode(cloneJson(raw), resources, [resolveLayoutInstance(baseRef)], { value: 0 });
    if (!controlText) {
        return inlined;
    }
    var controlId = parseInt(controlText, 10);
    if (!isFinite(controlId)) {
        return null;
    }
    return findControlId(inlined, controlId);
}
/** Compose all requested `gameLayouts` entries from host-delivered raw resources. */
function composeGameLayouts(payload) {
    var out = {};
    if (!payload || typeof payload !== "object") {
        return out;
    }
    var references = payload.references || {};
    var keys = Object.keys(references);
    for (var i = 0; i < keys.length; i += 1) {
        var key = keys[i];
        var target = references[key];
        try {
            var tree = composeLayoutTree(payload, target);
            if (tree !== null) {
                out[key] = tree;
            }
        }
        catch (_e) { /* unresolved/cyclic layout omitted like the raw resolver */ }
    }
    return out;
}
/** Exposed for diagnostics/tests: verify type/group identifiers match the declarative layout contract. */
function isDeclarativeLayoutType(typeId, groupId) {
    return typeId === config_1.TYPE_LAYOUT && groupId === config_1.GROUP_LAYOUT;
}
  },
  "./game-assets/tokenizer": function(exports, module, require) {
"use strict";
/**
 * @summary CSS Syntax Level 3 compatible tokenizer with lenient recovery for retail SimCity stylesheets.
 *
 * The tokenizer recognizes comments, quoted strings with escapes, unquoted `url(...)` tokens,
 * functions, identifiers, at-keywords, hashes, numbers and punctuation. It never scans raw text for
 * literal substrings: `url(`, `}` or `/*` inside a string or comment stay part of that token.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.tokenizeCss = tokenizeCss;
exports.rawOf = rawOf;
function isWhitespace(c) {
    return c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f";
}
function isNewline(c) {
    return c === "\n" || c === "\r" || c === "\f";
}
function isHex(c) {
    return (c >= "0" && c <= "9") || (c >= "a" && c <= "f") || (c >= "A" && c <= "F");
}
function isDigit(c) {
    return c >= "0" && c <= "9";
}
function isIdentStart(c) {
    var code = c.charCodeAt(0);
    return (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_" || code >= 0x80;
}
function isIdentChar(c) {
    return isIdentStart(c) || isDigit(c) || c === "-";
}
function isNameChar(c) {
    return isIdentChar(c) || isHex(c);
}
function fromCodePoint(code) {
    if (code <= 0 || code > 0x10ffff) {
        return "\ufffd";
    }
    if (code < 0x10000) {
        return String.fromCharCode(code);
    }
    var offset = code - 0x10000;
    return String.fromCharCode(0xd800 + (offset >> 10), 0xdc00 + (offset & 0x3ff));
}
/** Decode one CSS escape beginning at the backslash index, returning the value and next index. */
function consumeEscape(src, index) {
    var i = index + 1;
    if (i >= src.length) {
        return { value: "\ufffd", next: i };
    }
    if (isHex(src.charAt(i))) {
        var hex = "";
        while (i < src.length && hex.length < 6 && isHex(src.charAt(i))) {
            hex += src.charAt(i);
            i += 1;
        }
        if (i < src.length && isWhitespace(src.charAt(i))) {
            if (src.charAt(i) === "\r" && src.charAt(i + 1) === "\n") {
                i += 2;
            }
            else {
                i += 1;
            }
        }
        return { value: fromCodePoint(parseInt(hex, 16)), next: i };
    }
    if (isNewline(src.charAt(i))) {
        return { value: "", next: i + 1 };
    }
    return { value: src.charAt(i), next: i + 1 };
}
function startsIdent(src, index) {
    var c = src.charAt(index);
    if (c === "-") {
        var n = src.charAt(index + 1);
        return isIdentStart(n) || n === "-" || n === "\\";
    }
    if (c === "\\") {
        return index + 1 < src.length && !isNewline(src.charAt(index + 1));
    }
    return isIdentStart(c);
}
/** Consume an identifier (with escapes); returns the decoded value and next index. */
function consumeIdent(src, index) {
    var i = index;
    var value = "";
    while (i < src.length) {
        var c = src.charAt(i);
        if (isIdentChar(c)) {
            value += c;
            i += 1;
        }
        else if (c === "\\" && i + 1 < src.length && !isNewline(src.charAt(i + 1))) {
            var esc = consumeEscape(src, i);
            value += esc.value;
            i = esc.next;
        }
        else {
            break;
        }
    }
    return { value: value, next: i };
}
/** Consume a quoted string; a newline without escape yields a bad-string token. */
function consumeString(src, index, quote) {
    var i = index + 1;
    var value = "";
    var bad = false;
    while (i < src.length) {
        var c = src.charAt(i);
        if (c === quote) {
            i += 1;
            return { value: value, raw: src.slice(index, i), next: i, bad: false };
        }
        if (isNewline(c)) {
            bad = true;
            return { value: value, raw: src.slice(index, i), next: i, bad: true };
        }
        if (c === "\\") {
            if (i + 1 >= src.length) {
                i += 1;
                break;
            }
            var next = src.charAt(i + 1);
            if (isNewline(next)) {
                i += (next === "\r" && src.charAt(i + 2) === "\n") ? 3 : 2;
                continue;
            }
            var esc = consumeEscape(src, i);
            value += esc.value;
            i = esc.next;
            continue;
        }
        value += c;
        i += 1;
    }
    return { value: value, raw: src.slice(index, i), next: i, bad: bad };
}
/** Consume an unquoted url token body after `url(`; returns bad on invalid characters. */
function consumeUrl(src, index) {
    var i = index;
    while (i < src.length && isWhitespace(src.charAt(i))) {
        i += 1;
    }
    var value = "";
    while (i < src.length) {
        var c = src.charAt(i);
        if (c === ")") {
            i += 1;
            return { value: value, raw: src.slice(index, i), next: i, bad: false };
        }
        if (isWhitespace(c)) {
            var j = i;
            while (j < src.length && isWhitespace(src.charAt(j))) {
                j += 1;
            }
            if (j >= src.length) {
                return { value: value, raw: src.slice(index, j), next: j, bad: false };
            }
            if (src.charAt(j) === ")") {
                i = j + 1;
                return { value: value, raw: src.slice(index, i), next: i, bad: false };
            }
            while (j < src.length && src.charAt(j) !== ")") {
                j += 1;
            }
            if (j < src.length) {
                j += 1;
            }
            return { value: value, raw: src.slice(index, j), next: j, bad: true };
        }
        if (c === "\"" || c === "\x27" || c === "(" || c.charCodeAt(0) <= 0x1f && !isWhitespace(c)) {
            var j = i;
            while (j < src.length && src.charAt(j) !== ")") {
                j += 1;
            }
            if (j < src.length) {
                j += 1;
            }
            return { value: value, raw: src.slice(index, j), next: j, bad: true };
        }
        if (c === "\\") {
            if (i + 1 >= src.length || isNewline(src.charAt(i + 1))) {
                var j = i;
                while (j < src.length && src.charAt(j) !== ")") {
                    j += 1;
                }
                if (j < src.length) {
                    j += 1;
                }
                return { value: value, raw: src.slice(index, j), next: j, bad: true };
            }
            var esc = consumeEscape(src, i);
            value += esc.value;
            i = esc.next;
            continue;
        }
        value += c;
        i += 1;
    }
    return { value: value, raw: src.slice(index, i), next: i, bad: false };
}
/** Tokenize a stylesheet. Never throws on malformed input; recovery mirrors CSS Syntax error handling. */
function tokenizeCss(src) {
    var tokens = [];
    var i = 0;
    while (i < src.length) {
        var start = i;
        var c = src.charAt(i);
        if (c === "/" && src.charAt(i + 1) === "*") {
            var end = src.indexOf("*/", i + 2);
            i = end === -1 ? src.length : end + 2;
            tokens.push({ type: "comment", value: src.slice(start + 2, end === -1 ? src.length : end), raw: src.slice(start, i) });
            continue;
        }
        if (isWhitespace(c)) {
            while (i < src.length && isWhitespace(src.charAt(i))) {
                i += 1;
            }
            tokens.push({ type: "whitespace", value: " ", raw: src.slice(start, i) });
            continue;
        }
        if (c === "\"" || c === "\x27") {
            var s = consumeString(src, i, c);
            tokens.push({ type: s.bad ? "bad-string" : "string", value: s.value, raw: s.raw });
            i = s.next;
            continue;
        }
        if (c === "@" && startsIdent(src, i + 1)) {
            var id = consumeIdent(src, i + 1);
            i = id.next;
            tokens.push({ type: "at-keyword", value: id.value.toLowerCase(), raw: src.slice(start, i) });
            continue;
        }
        if (c === "#" && (isNameChar(src.charAt(i + 1)) || src.charAt(i + 1) === "\\")) {
            var id = consumeIdent(src, i + 1);
            i = id.next;
            tokens.push({ type: "hash", value: id.value, raw: src.slice(start, i) });
            continue;
        }
        if (isDigit(c) || (c === "." && isDigit(src.charAt(i + 1))) || ((c === "+" || c === "-") && (isDigit(src.charAt(i + 1)) || (src.charAt(i + 1) === "." && isDigit(src.charAt(i + 2)))))) {
            i += 1;
            while (i < src.length && (isDigit(src.charAt(i)) || (src.charAt(i) === "." && isDigit(src.charAt(i + 1))))) {
                i += 1;
            }
            if (startsIdent(src, i)) {
                var id = consumeIdent(src, i);
                i = id.next;
                tokens.push({ type: "dimension", value: src.slice(start, i), raw: src.slice(start, i) });
                continue;
            }
            if (src.charAt(i) === "%") {
                i += 1;
                tokens.push({ type: "percentage", value: src.slice(start, i), raw: src.slice(start, i) });
                continue;
            }
            tokens.push({ type: "number", value: src.slice(start, i), raw: src.slice(start, i) });
            continue;
        }
        if (startsIdent(src, i)) {
            var id = consumeIdent(src, i);
            var value = id.value;
            i = id.next;
            var lower = value.toLowerCase();
            if (lower === "url" && src.charAt(i) === "(") {
                var j = i + 1;
                while (j < src.length && isWhitespace(src.charAt(j))) {
                    j += 1;
                }
                var q = src.charAt(j);
                if (q === "\"" || q === "\x27") {
                    tokens.push({ type: "function", value: "url", raw: src.slice(start, i + 1) });
                    i += 1;
                    continue;
                }
                var u = consumeUrl(src, i + 1);
                i = u.next;
                tokens.push({ type: u.bad ? "bad-url" : "url", value: u.value, raw: src.slice(start, i) });
                continue;
            }
            if (src.charAt(i) === "(") {
                i += 1;
                tokens.push({ type: "function", value: lower, raw: src.slice(start, i) });
                continue;
            }
            tokens.push({ type: "ident", value: value, raw: src.slice(start, i) });
            continue;
        }
        var singles = {
            "{": "lbrace", "}": "rbrace", "(": "lparen", ")": "rparen",
            "[": "lbracket", "]": "rbracket", ":": "colon", ";": "semicolon",
            ",": "comma"
        };
        if (singles[c]) {
            i += 1;
            tokens.push({ type: singles[c], value: c, raw: c });
            continue;
        }
        i += 1;
        tokens.push({ type: "delim", value: c, raw: c });
    }
    return tokens;
}
/** Concatenate token spellings back into CSS source. */
function rawOf(tokens) {
    var out = "";
    for (var i = 0; i < tokens.length; i += 1) {
        out += tokens[i].raw;
    }
    return out;
}
  },
  "./index": function(exports, module, require) {
"use strict";
/// <reference path="./css.d.ts" />
/**
 * Modular strict-ES5 entry point for the EAWebKit DOM patch applicator.
 */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = applyPatch;
var styles_css_1 = __importDefault(require("./styles.css"));
var bridge_telemetry_1 = require("./bridge-telemetry");
var engine_observations_1 = require("./engine-observations");
var phase_observer_1 = require("./phase-observer");
var scrui_adapter_1 = require("./scrui-adapter");
var control_target_1 = require("./anchors/control-target");
var launcher_1 = require("./anchors/launcher");
var native_anchor_1 = require("./anchors/native-anchor");
var region_view_1 = require("./anchors/region-view");
var region_context_1 = require("./anchors/region-context");
var region_map_claim_1 = require("./anchors/region-map-claim");
var claim_overlay_1 = require("./anchors/claim-overlay");
var ui_actions_1 = require("./ui-actions");
var native_tab_sizing_1 = require("./reconciler/native-tab-sizing");
var widgets_1 = require("./reconciler/widgets");
var scrui_patcher_1 = require("./reconciler/scrui-patcher");
var scrui_target_1 = require("./anchors/scrui-target");
var loading_status_1 = require("./loading-status");
var patch_events_1 = require("./patch-events");
var limits_1 = require("./limits");
var native_layout_registry_1 = require("./reconciler/native-layout-registry");
var split_stage_1 = require("./reconciler/split-stage");
var index_1 = require("./custom/index");
var index_2 = require("./game-assets/index");
function ensureStyles(doc) {
    var existing = doc.getElementById("simoder-ui-styles");
    if (existing) {
        if (existing.textContent !== styles_css_1.default) {
            existing.textContent = styles_css_1.default;
        }
        return;
    }
    var style = doc.createElement("style");
    style.id = "simoder-ui-styles";
    style.textContent = styles_css_1.default;
    (doc.head || doc.body).appendChild(style);
}
function ensureGameStylesFallback(doc, gameCss) {
    if (!gameCss) {
        return false;
    }
    var existing = doc.getElementById("simoder-game-css-fallback");
    if (existing) {
        if (existing.textContent !== gameCss) {
            existing.textContent = gameCss;
            return true;
        }
        return false;
    }
    var style = doc.createElement("style");
    style.id = "simoder-game-css-fallback";
    style.textContent = gameCss;
    (doc.head || doc.body).appendChild(style);
    return true;
}
function isAppWindowContext() {
    return typeof window !== "undefined" && !!window.__simoderAppWindowId;
}
/** Fetch raw CSS/font payload from the AppWindow host raw-asset endpoint (same-origin XHR). */
function fetchRawGameAssets(request) {
    if (typeof XMLHttpRequest === "undefined") {
        return null;
    }
    var sheets = [];
    for (var i = 0; i < request.stylesheets.length; i += 1) {
        var hex = request.stylesheets[i].toString(16).toUpperCase();
        while (hex.length < 8) {
            hex = "0" + hex;
        }
        sheets.push(hex);
    }
    var url = "/game/raw/assets.json?mode=" + request.mode + "&stylesheets=" + sheets.join(",");
    if (request.fonts) {
        url += "&fonts=1";
    }
    try {
        var xhr = new XMLHttpRequest();
        xhr.open("GET", url, false);
        xhr.send(null);
        if (xhr.status !== 200 || !xhr.responseText) {
            return null;
        }
        return JSON.parse(xhr.responseText);
    }
    catch (_e) {
        return null;
    }
}
/** Resolve the raw asset request Base must ask the host for, if any. */
function assetRequestFor(host, doc, request) {
    if (request) {
        return request;
    }
    if (hasNativeGameStyles(doc)) {
        return null;
    }
    return isAppWindowContext() ? (0, index_2.defaultAppWindowAssetsRequest)() : (0, index_2.defaultLauncherAssetsRequest)();
}
function hasNativeGameStyles(doc) {
    if (doc.getElementById("simoder-game-css-fallback")) {
        return true;
    }
    var sheets = doc.styleSheets;
    if (sheets && sheets.length) {
        for (var i = 0; i < sheets.length; i += 1) {
            try {
                var rules = sheets[i].cssRules || sheets[i].rules;
                if (!rules) {
                    continue;
                }
                for (var j = 0; j < Math.min(rules.length, 16); j += 1) {
                    var sel = rules[j] && rules[j].selectorText;
                    if (sel === ".windowStyles" || sel === ".Panel_Background") {
                        return true;
                    }
                }
            }
            catch (_e) { }
        }
    }
    return false;
}
function slotClassFor(viewName, slotName) {
    if (slotName === "window.root") {
        return "simoder-app-window-slot";
    }
    if (slotName === "modal.overlay") {
        return "simoder-modal-slot";
    }
    if (slotName === "region.actions") {
        return "simoder-slot-region";
    }
    if (slotName === "loading.status") {
        return "simoder-slot-loading";
    }
    if (slotName === "hud.top") {
        return "simoder-slot-hud-top";
    }
    if (slotName === "hud.dock") {
        return "simoder-slot-hud-dock";
    }
    if (slotName === "hud.windows") {
        return "simoder-slot-hud-windows";
    }
    if (viewName === "launcher.menu") {
        return "simoder-slot-launcher";
    }
    if (viewName === "main.menu") {
        return "simoder-slot-hub";
    }
    return "simoder-slot-ingame";
}
function positionSlotContainer(host, doc, container, viewName, slotName) {
    if (!container || !container.style) {
        return;
    }
    if (slotName === "region.actions") {
        (0, region_view_1.positionRegionSlot)(host, doc, container, viewName);
        return;
    }
    if (slotName !== "menu.actions") {
        return;
    }
    if (viewName === "launcher.menu") {
        var anchored = false;
        var manager = (0, scrui_adapter_1.getUiManager)();
        for (var i = 0; i < container.children.length; i += 1) {
            var wrapper = container.children[i];
            var spec = wrapper.__nativeAnchor;
            var target = spec && manager && manager.FindControlByID(spec.target);
            var panel = target && target.mParentControl && target.mParentControl.mRootElement;
            var text = target && target.mTextElement;
            if (!panel || !text || !text.getBoundingClientRect || !panel.getBoundingClientRect) {
                continue;
            }
            if (container.parentNode !== panel) {
                panel.appendChild(container);
            }
            var bounds = panel.getBoundingClientRect();
            var label = text.getBoundingClientRect();
            var textWidth = typeof target.GetTextWidth === "function" ? target.GetTextWidth() : label.width;
            var itemWidth = wrapper.offsetWidth;
            var itemHeight = wrapper.offsetHeight;
            var pos = (0, native_anchor_1.positionAfterText)(bounds.width, bounds.height, label.left - bounds.left, label.top - bounds.top, textWidth, label.height, itemWidth, itemHeight, spec.gap);
            container.style.position = "absolute";
            container.style.left = pos.x + "px";
            container.style.top = pos.y + "px";
            container.style.bottom = "auto";
            container.style.right = "auto";
            container.style.zIndex = "5";
            anchored = true;
            break;
        }
        if (!anchored) {
            (0, launcher_1.positionLauncherSlot)(doc, container);
        }
        // @summary Keep the game's hit-test coordinates aligned with the slot.
        for (var i = 0; i < container.children.length; i += 1) {
            var wrapper = container.children[i];
            var control = wrapper.__nativeControl;
            var root = control && control.mParentControl && control.mParentControl.mRootElement;
            if (root && root.getBoundingClientRect && wrapper.getBoundingClientRect) {
                container.style.pointerEvents = "none";
                var a = wrapper.getBoundingClientRect();
                var b = root.getBoundingClientRect();
                control.SetPosition(Math.round(a.left - b.left), Math.round(a.top - b.top), control.mWidth, control.mHeight);
            }
        }
    }
}
/** @summary Synchronize native modal control hit testing with its current DOM position. */
function syncNativeModalControls(host) {
    var controls = host.nativeLayoutControls || [];
    for (var i = 0; i < controls.length; i += 1) {
        var control = controls[i];
        var wrap = control && control.__simoderModalWrapper;
        var parent_1 = control && control.mParentControl && control.mParentControl.mRootElement;
        if (!wrap || !wrap.parentNode || !parent_1 || !wrap.getBoundingClientRect || !parent_1.getBoundingClientRect) {
            continue;
        }
        var b = parent_1.getBoundingClientRect();
        if (control.__simoderTabLabel && wrap.parentNode && wrap.parentNode.__simoderTabsSizedWidth !== wrap.parentNode.clientWidth) {
            var row = wrap.parentNode;
            var canvas = wrap.ownerDocument.createElement("canvas");
            var context = canvas.getContext && canvas.getContext("2d");
            if (context && window.getComputedStyle && row.clientWidth > 0) {
                var available = row.clientWidth;
                var sizes = [];
                var minimums = [];
                for (var j = 0; j < row.children.length; j += 1) {
                    var item = row.children[j];
                    var tab = item.__nativeControl;
                    var textControl = tab && tab.__simoderTabText;
                    var label = textControl && textControl.mTextElement;
                    if (!tab || !label) {
                        continue;
                    }
                    var style = window.getComputedStyle(label, null);
                    context.font = [style.fontStyle || "normal", style.fontWeight || "normal", style.fontSize || "12px", style.fontFamily || "sans-serif"].join(" ");
                    var measuredText = style.textTransform === "uppercase" ? tab.__simoderTabLabel.toUpperCase()
                        : style.textTransform === "lowercase" ? tab.__simoderTabLabel.toLowerCase() : tab.__simoderTabLabel;
                    var measuredWidth = context.measureText(measuredText).width;
                    var minimum = (0, native_tab_sizing_1.nativeTabMinWidth)(measuredWidth, available);
                    minimums.push(minimum);
                    sizes.push({ item: item, tab: tab, text: textControl, width: measuredWidth, minimum: minimum });
                }
                var widths = (0, native_tab_sizing_1.nativeTabWidths)(minimums, available);
                for (var j = 0; j < sizes.length; j += 1) {
                    var entry = sizes[j];
                    entry.item.style.width = widths[j] + "px";
                    entry.item.style.minWidth = entry.minimum + "px";
                    if (typeof entry.text.SetTextOverflowEllipsis === "function") {
                        entry.text.SetTextOverflowEllipsis(entry.width + 20 > available);
                    }
                    if (entry.width + 20 > available) {
                        entry.tab.mRootElement.setAttribute("title", entry.tab.__simoderTabLabel);
                    }
                    else {
                        entry.tab.mRootElement.removeAttribute("title");
                    }
                }
                row.__simoderTabsSizedWidth = available;
            }
        }
        // @summary Measure after the row has been sized so the first tab uses its final width immediately.
        var a = wrap.getBoundingClientRect();
        var scale = control.__simoderScale || 1;
        control.SetPosition(Math.round(a.left - b.left), Math.round(a.top - b.top), control.__simoderFillWidth ? Math.round(a.width / scale) : control.mWidth, control.__simoderFillHeight ? Math.round(a.height / scale) : control.mHeight);
        control.mRootElement.style.left = "0px";
        control.mRootElement.style.top = "0px";
    }
}
function ensureSlotContainer(host, doc, viewName, slotName) {
    var slotDomId = "simoder-slot-" + viewName.replace(/[^a-zA-Z0-9_-]/g, "_") + "-" + slotName.replace(/[^a-zA-Z0-9_-]/g, "_");
    var existing = doc.getElementById(slotDomId);
    if (existing) {
        positionSlotContainer(host, doc, existing, viewName, slotName);
        return existing;
    }
    var container = doc.createElement("div");
    container.id = slotDomId;
    container.setAttribute("data-simoder-slot", slotName);
    container.setAttribute("data-simoder-view", viewName);
    container.className = slotClassFor(viewName, slotName);
    if (slotName === "modal.overlay") {
        (0, scrui_adapter_1.attachModalSentinel)(container);
        var stopModalMouseProp = function (e) {
            if (e && e.stopPropagation) {
                e.stopPropagation();
            }
            if (e) {
                e.cancelBubble = true;
            }
        };
        container.onmousedown = stopModalMouseProp;
        container.onmouseup = stopModalMouseProp;
        container.onmousemove = stopModalMouseProp;
        container.oncontextmenu = stopModalMouseProp;
        container.onmousewheel = stopModalMouseProp;
        container.onclick = function (e) {
            var tgt = e ? (e.target || e.srcElement) : null;
            if (tgt === container && host.activeModalClose) {
                host.activeModalClose.emit(host, host.activeModalClose.patchId, host.activeModalClose.action, "modal_backdrop_close", null);
            }
        };
    }
    doc.body.appendChild(container);
    positionSlotContainer(host, doc, container, viewName, slotName);
    return container;
}
function fitModalScrollPanels(host, doc) {
    if (!doc.querySelectorAll) {
        return;
    }
    var bodies = doc.querySelectorAll(".simoder-modal-body");
    for (var bi = 0; bi < bodies.length; bi += 1) {
        var bodyEl = bodies[bi];
        if (!bodyEl || typeof bodyEl.getBoundingClientRect !== "function" || !bodyEl.querySelectorAll) {
            continue;
        }
        var bodyRect = bodyEl.getBoundingClientRect();
        if (!bodyRect || bodyRect.height <= 0) {
            continue;
        }
        var scrolls = bodyEl.querySelectorAll(".simoder-panel-scroll");
        for (var si = 0; si < scrolls.length; si += 1) {
            var scrollEl = scrolls[si];
            if (!scrollEl || typeof scrollEl.getBoundingClientRect !== "function") {
                continue;
            }
            var sr = scrollEl.getBoundingClientRect();
            if (!sr || sr.width <= 0) {
                continue;
            }
            var avail = Math.floor(bodyRect.bottom - sr.top - 12);
            if (avail < 80) {
                avail = 80;
            }
            scrollEl.style.maxHeight = avail + "px";
        }
    }
    host.lastModalFitH = window.innerHeight || 0;
}
function applyPatch(rawPacket) {
    try {
        var packet = JSON.parse(rawPacket);
        if (!window || !window.document) {
            return JSON.stringify({ ok: false, error: "DOM document unavailable" });
        }
        var doc_1 = window.document;
        var w = window;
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
        var host_1 = w.__simoderUiHost;
        (0, limits_1.applyUiLimits)(host_1, packet);
        host_1.consoleLogs = host_1.consoleLogs || [];
        // Generic page-side hook for the host QA transport: the host forwards a requested
        // action id without interpreting it; Base owns the action semantics (for example
        // `intro.skip`). The hook is idempotent and refreshed on every sync.
        w.__simoderBaseUiAction = function (actionId, enabled) {
            var actions = {};
            actions[String(actionId)] = enabled === true;
            return (0, ui_actions_1.applyUiActions)(host_1, { uiActions: actions });
        };
        var obs = (0, phase_observer_1.observeCurrentViews)(host_1);
        // The calling document's phase, read by action payload selection (region-context.ts).
        host_1.currentPhase = obs.phase;
        if (obs.phase !== "main.menu") {
            // The region actions slot lives inside the region window; hide it as soon as the
            // game leaves the menu so it cannot leak over the loading screen.
            (0, region_context_1.hideRegionActions)(doc_1);
        }
        // The remembered copy may still feed reported region context in `ingame.options`;
        // `open_region_mods` action values ignore it outside `main.menu`/`loading` (region-context.ts).
        if (obs.phase !== "main.menu" && obs.phase !== "loading" && obs.phase !== "ingame.options" && obs.phase.indexOf("ingame.") !== 0) {
            (0, region_context_1.forgetRememberedRegionContext)();
        }
        if (packet.op === "observe") {
            var observedContext = (0, region_context_1.resolveReportedRegionContext)(host_1, obs.phase, region_view_1.findLiveRegionContext);
            if (observedContext && (obs.phase === "main.menu" || obs.phase === "loading")) {
                (0, region_context_1.rememberRegionContext)(observedContext);
            }
            (0, index_1.syncCustomLayouts)(host_1, doc_1);
            syncNativeModalControls(host_1);
            return JSON.stringify({
                ok: true,
                observation: obs,
                events: [],
                consoleLogs: [],
                activeRegionId: (observedContext && observedContext.regionId) ? String(observedContext.regionId) : null,
                activeRegionTemplate: (observedContext && observedContext.templateName) ? String(observedContext.templateName) : null,
                activeCityUid: (0, region_view_1.resolveActiveCityUid)(observedContext),
                needsGameCss: !hasNativeGameStyles(doc_1),
                gameAssetsRequestV1: assetRequestFor(host_1, doc_1, null),
            });
        }
        if (!doc_1.body) {
            return JSON.stringify({ ok: false, error: "document.body unavailable" });
        }
        (0, bridge_telemetry_1.installTelemetryHooks)(host_1);
        (0, scrui_adapter_1.installCameraInputGuard)();
        if (!host_1.customResizeBound && typeof window.addEventListener === "function") {
            host_1.customResizeBound = true;
            window.addEventListener("resize", function () {
                (0, index_1.syncCustomLayouts)(host_1, doc_1);
                (0, loading_status_1.positionLoadingStatus)(doc_1);
            }, false);
        }
        (0, bridge_telemetry_1.installEngineObservationHook)(host_1, (0, scrui_adapter_1.getUiManager)());
        var gameLayoutsChanged = false;
        if (packet.op === "sync") {
            var layouts = {};
            if (packet.gameLayoutsRaw && typeof packet.gameLayoutsRaw === "object") {
                layouts = (0, index_2.composeRawGameLayouts)(packet.gameLayoutsRaw);
            }
            else if (packet.gameLayouts && typeof packet.gameLayouts === "object") {
                layouts = packet.gameLayouts;
            }
            var layoutFingerprint = JSON.stringify(layouts);
            gameLayoutsChanged = host_1.gameLayoutFingerprint !== layoutFingerprint;
            host_1.gameLayoutFingerprint = layoutFingerprint;
            host_1.gameLayouts = layouts;
        }
        var gameCssChanged = false;
        var assetsRequest = null;
        var rawCss = packet.gameCssRaw && typeof packet.gameCssRaw === "object" ? packet.gameCssRaw : null;
        if (rawCss) {
            var composed = (0, index_2.composeGameCss)(rawCss);
            var pending = host_1.pendingGameAssetRequest;
            var sameAsPending = !!pending && composed.missingAssets.length > 0 && pending.assets.join("|") === composed.missingAssets.join("|");
            if (composed.missingAssets.length === 0 || sameAsPending) {
                host_1.pendingGameAssetRequest = null;
                if (composed.css) {
                    gameCssChanged = ensureGameStylesFallback(doc_1, composed.css);
                }
            }
            else {
                assetsRequest = { stylesheets: [], fonts: false, assets: composed.missingAssets.slice(), mode: "inline" };
                host_1.pendingGameAssetRequest = assetsRequest;
            }
        }
        else if (typeof packet.gameCss === "string" && packet.gameCss.length > 0) {
            gameCssChanged = ensureGameStylesFallback(doc_1, packet.gameCss);
        }
        else if (isAppWindowContext() && !hasNativeGameStyles(doc_1)) {
            var fetched = fetchRawGameAssets((0, index_2.defaultAppWindowAssetsRequest)());
            if (fetched) {
                var composed = (0, index_2.composeGameCss)(fetched);
                if (composed.css) {
                    gameCssChanged = ensureGameStylesFallback(doc_1, composed.css);
                }
            }
        }
        (0, ui_actions_1.applyUiActions)(host_1, packet);
        var claimOverlayV1 = (0, claim_overlay_1.applyClaimOverlay)(window.simcity, packet.claimOverlay);
        if (!host_1.escBound && doc_1.addEventListener) {
            host_1.escBound = true;
            doc_1.addEventListener("keydown", function (e) {
                if (host_1.keybindCaptureActive) {
                    return;
                }
                var code = e ? (e.keyCode || e.which) : 0;
                if (code === 27 && host_1.activeModalClose) {
                    host_1.activeModalClose.emit(host_1, host_1.activeModalClose.patchId, host_1.activeModalClose.action, "modal_escape_close", null);
                }
            }, false);
        }
        var patches = packet.patches || [];
        var active = [];
        for (var i = 0; i < patches.length; i += 1) {
            if (patches[i].view === obs.phase || patches[i].view === "*" || obs.activeViews.indexOf(patches[i].view) !== -1) {
                active.push(patches[i]);
            }
        }
        // @summary Native-chrome patches stay registered regardless of phase so panels that the
        // game constructs ahead of time (city HUD, ESC menu, hub layout) are patched frame 0.
        var nativeItems = [];
        for (var i = 0; i < patches.length; i += 1) {
            var candidate = patches[i];
            if (!(0, scrui_target_1.isNativeChromePatch)(candidate)) {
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
                emit: (0, patch_events_1.eventsForGeneration)(candidate.ownerGeneration),
            });
        }
        host_1.activeNativePatches = nativeItems;
        var reqReloadGen = typeof packet.reloadGen === "number" ? packet.reloadGen : 0;
        var needsReconcile = gameCssChanged || gameLayoutsChanged || host_1.revision !== packet.revision || host_1.lastPhase !== obs.phase || host_1.reloadGen !== reqReloadGen;
        var loadingStage = obs.loading ? obs.loading.stage : "";
        var loadingProgress = obs.loading ? obs.loading.progress : null;
        var loadingOwner = obs.loading && obs.loading.visible ? (0, phase_observer_1.getLoadingStatusOwner)() : null;
        var loadingSlot = loadingOwner ? doc_1.getElementById("simoder-slot-loading-loading_status") : null;
        if (host_1.lastLoadingStage !== loadingStage || host_1.lastLoadingProgress !== loadingProgress
            || host_1.lastLoadingOwner !== loadingOwner
            || (loadingOwner && (!loadingSlot || loadingSlot.parentNode !== loadingOwner))
            || (obs.loading && host_1.lastLoadingLocale !== obs.locale)) {
            needsReconcile = true;
        }
        var missingDomPatch = false;
        for (var i = 0; i < active.length; i += 1) {
            if (!(0, scrui_target_1.isNativeChromePatch)(active[i]) && active[i].op !== "modify_props") {
                if (!doc_1.getElementById("simoder-patch-" + active[i].patchId)) {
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
        if ((0, region_context_1.shouldClearRegionContext)(obs.phase)) {
            (0, region_view_1.clearRegionTileButtons)(doc_1);
            host_1.activeRegionContext = null;
        }
        // Unclaimed custom-region boxes carry the local creatorId; keep Claim reachable.
        (0, region_map_claim_1.installRegionMapClaimRouting)(window.simcity);
        if (obs.phase !== "ingame.options") {
            (0, scrui_patcher_1.restoreLivePatches)(host_1, obs.phase);
        }
        if (needsReconcile) {
            ensureStyles(doc_1);
            var restoreDrawerScroll = (0, split_stage_1.preserveSplitDrawerScroll)(doc_1);
            var focusRestore = null;
            var activeEl = doc_1.activeElement;
            if (activeEl && activeEl.tagName === "INPUT" && (!activeEl.type || String(activeEl.type).toLowerCase() === "text")) {
                var curTarget = activeEl;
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
            if (host_1.nativeLayoutControls) {
                for (var i = 0; i < host_1.nativeLayoutControls.length; i += 1) {
                    var control = host_1.nativeLayoutControls[i];
                    if (control && typeof control.DestroyControl === "function") {
                        control.DestroyControl();
                    }
                }
                host_1.nativeLayoutControls = [];
            }
            (0, native_layout_registry_1.releaseMountLayouts)(host_1);
            (0, index_1.closeCustomComboPortal)(host_1, doc_1);
            host_1.activeModalClose = null;
            var renderNativeChild = function (patchId, childNode, emitFn) {
                return (0, widgets_1.renderDeclarativeNode)(host_1, doc_1, patchId, childNode, emitFn);
            };
            var oldSlots = doc_1.querySelectorAll ? doc_1.querySelectorAll("[data-simoder-slot]") : [];
            for (var i = 0; i < oldSlots.length; i += 1) {
                if (oldSlots[i].parentNode) {
                    oldSlots[i].parentNode.removeChild(oldSlots[i]);
                }
            }
            var uiMgr = (0, scrui_adapter_1.getUiManager)();
            if (uiMgr && uiMgr.mControlUnderMouse && uiMgr.mControlUnderMouse.__simoderModalSentinel && typeof uiMgr.SetControlUnderMouse === "function") {
                uiMgr.SetControlUnderMouse(null);
            }
            for (var i = 0; i < active.length; i += 1) {
                var p = active[i];
                if ((0, scrui_target_1.isNativeChromePatch)(p)) {
                    continue;
                }
                if (p.op === "modify_props") {
                    (0, control_target_1.applyModifyProps)((0, control_target_1.resolvePatchTarget)(doc_1, p.target), p.node);
                    continue;
                }
                var emit = (0, patch_events_1.eventsForGeneration)(p.ownerGeneration);
                var slotName = p.slot || "menu.actions";
                if (p.slot === "modal.overlay" && p.node && p.node.action) {
                    host_1.activeModalClose = { patchId: p.patchId, action: p.node.action, emit: emit };
                }
                var container = ensureSlotContainer(host_1, doc_1, obs.phase, slotName);
                var wrapper = (0, widgets_1.renderDeclarativeNode)(host_1, doc_1, p.patchId, p.node, emit);
                wrapper.id = "simoder-patch-" + p.patchId;
                wrapper.setAttribute("data-simoder-patch", p.patchId);
                wrapper.setAttribute("data-simoder-generation", String(p.ownerGeneration));
                if (p.op === "prepend" && container.firstChild) {
                    container.insertBefore(wrapper, container.firstChild);
                }
                else if (p.op === "insert_before" && p.target && container.querySelector) {
                    var beforeRef = container.querySelector("[data-simoder-target='" + String(p.target) + "']");
                    if (beforeRef && beforeRef.parentNode === container) {
                        container.insertBefore(wrapper, beforeRef);
                    }
                    else {
                        container.appendChild(wrapper);
                    }
                }
                else if (p.op === "insert_after" && p.target && container.querySelector) {
                    var afterRef = container.querySelector("[data-simoder-target='" + String(p.target) + "']");
                    if (afterRef && afterRef.parentNode === container) {
                        container.insertBefore(wrapper, afterRef.nextSibling);
                    }
                    else {
                        container.appendChild(wrapper);
                    }
                }
                else {
                    container.appendChild(wrapper);
                }
                positionSlotContainer(host_1, doc_1, container, obs.phase, slotName);
            }
            (0, scrui_patcher_1.syncScruiPatches)(host_1, doc_1, nativeItems, renderNativeChild, true, obs.phase, obs.activeViews);
            (0, loading_status_1.renderLoadingStatus)(host_1, doc_1, obs, loadingOwner, function () {
                return ensureSlotContainer(host_1, doc_1, "loading", "loading.status");
            });
            fitModalScrollPanels(host_1, doc_1);
            (0, index_1.syncCustomLayouts)(host_1, doc_1);
            if (typeof setTimeout === "function") {
                setTimeout(function () {
                    (0, index_1.syncCustomLayouts)(host_1, doc_1);
                }, 0);
            }
            host_1.revision = packet.revision;
            host_1.reloadGen = reqReloadGen;
            host_1.lastPhase = obs.phase;
            host_1.lastLoadingStage = loadingStage;
            host_1.lastLoadingProgress = loadingProgress;
            host_1.lastLoadingLocale = obs.locale;
            host_1.lastLoadingOwner = loadingOwner;
            if (focusRestore && doc_1.querySelector) {
                var restoredWrap = doc_1.querySelector("[data-simoder-target='" + focusRestore.target.replace(/'/g, "") + "']");
                var restoredInp = restoredWrap && restoredWrap.querySelector ? restoredWrap.querySelector("input") : null;
                if (restoredInp && typeof restoredInp.focus === "function") {
                    try {
                        if (restoredInp.value !== focusRestore.value) {
                            restoredInp.value = focusRestore.value;
                        }
                        restoredInp.focus();
                        if (typeof restoredInp.setSelectionRange === "function") {
                            var valLen = restoredInp.value ? restoredInp.value.length : 0;
                            restoredInp.setSelectionRange(Math.min(focusRestore.start, valLen), Math.min(focusRestore.end, valLen));
                        }
                    }
                    catch (_e) { }
                }
            }
            restoreDrawerScroll();
        }
        else {
            var safePhase = obs.phase.replace(/[^a-zA-Z0-9_-]/g, "_");
            var renderNativeChild = function (patchId, childNode, emitFn) {
                return (0, widgets_1.renderDeclarativeNode)(host_1, doc_1, patchId, childNode, emitFn);
            };
            (0, scrui_patcher_1.syncScruiPatches)(host_1, doc_1, host_1.activeNativePatches || [], renderNativeChild, false, obs.phase, obs.activeViews);
            var regionSlot = doc_1.getElementById("simoder-slot-" + safePhase + "-region_actions");
            if (regionSlot) {
                positionSlotContainer(host_1, doc_1, regionSlot, obs.phase, "region.actions");
            }
            if (host_1.activeModalClose && (window.innerHeight || 0) !== host_1.lastModalFitH) {
                fitModalScrollPanels(host_1, doc_1);
            }
            (0, index_1.syncCustomLayouts)(host_1, doc_1);
        }
        syncNativeModalControls(host_1);
        var reportedContext = (0, region_context_1.resolveReportedRegionContext)(host_1, obs.phase, region_view_1.findLiveRegionContext);
        if (reportedContext && (obs.phase === "main.menu" || obs.phase === "loading")) {
            (0, region_context_1.rememberRegionContext)(reportedContext);
        }
        if (needsReconcile) {
            (0, loading_status_1.traceLoadingSurface)(host_1, doc_1, loadingOwner, obs.loading);
        }
        return JSON.stringify({
            ok: true,
            observation: obs,
            events: host_1.events.splice(0, host_1.events.length),
            engineEventsV1: (0, engine_observations_1.drainEngineObservations)(host_1),
            claimOverlayV1: claimOverlayV1,
            cityReadinessV1: (0, phase_observer_1.observeCityReadiness)(host_1, obs),
            loadingWorkV1: obs.loading && obs.loading.work ? obs.loading.work : null,
            loadingStageV1: obs.loading ? obs.loading.stage : null,
            consoleLogs: host_1.consoleLogs.splice(0, host_1.consoleLogs.length),
            activeRegionId: (reportedContext && reportedContext.regionId) ? String(reportedContext.regionId) : null,
            activeRegionTemplate: (reportedContext && reportedContext.templateName) ? String(reportedContext.templateName) : null,
            activeCityUid: (0, region_view_1.resolveActiveCityUid)(reportedContext),
            needsGameCss: !hasNativeGameStyles(doc_1),
            gameAssetsRequestV1: assetRequestFor(host_1, doc_1, assetsRequest),
            limitsTelemetry: (0, limits_1.uiLimitsTelemetry)(host_1),
        });
    }
    catch (err) {
        return JSON.stringify({ ok: false, error: String((err && err.message) || err) });
    }
}
  },
  "./launcher-loading-work": function(exports, module, require) {
"use strict";
/** Count the work tracked by the game's launcher warm-up process. */
Object.defineProperty(exports, "__esModule", { value: true });
exports.observeLauncherLoadingWork = observeLauncherLoadingWork;
/** Read either the active data batch or the three controllers that gate it. */
function observeLauncherLoadingWork(launcher) {
    if (!launcher || launcher.mPreloadDone === true) {
        return null;
    }
    var loader = launcher.mLoader;
    var entries = loader && loader.mPreloadEntries;
    var pending = loader && loader.mToPreload;
    if (loader && typeof loader.mPreloadId === "number" && loader.mPreloadId > 0
        && Array.isArray(entries) && Array.isArray(pending)
        && entries.length > 0 && entries.length <= 64 && pending.length === entries.length) {
        var completed_1 = 0;
        for (var i = 0; i < entries.length; i += 1) {
            if (!entries[i] || typeof entries[i] !== "object") {
                return null;
            }
            if (pending[i] === null) {
                completed_1 += 1;
            }
            else if (pending[i] !== entries[i]) {
                return null;
            }
        }
        return { stage: "launcher-data", completed: completed_1, total: entries.length };
    }
    var timers = launcher.mPreloadTimers;
    var panels = launcher.mPanels;
    if (!panels || !timers || timers.preload == null) {
        return null;
    }
    var gated = [panels.MY_GAMES_PANEL, panels.PROFILE_PANEL, panels.SIMCITYWORLD_MENU];
    var completed = 0;
    for (var i = 0; i < gated.length; i += 1) {
        if (!gated[i] || typeof gated[i] !== "object") {
            return null;
        }
        if (gated[i].controller) {
            completed += 1;
        }
    }
    // The timer handle can outlive the barrier. A fully open barrier no longer describes the stage.
    return completed < gated.length ? { stage: "launcher-panels", completed: completed, total: gated.length } : null;
}
  },
  "./limits": function(exports, module, require) {
"use strict";
/**
 * Host-provided Base UI budgets and observable drop/truncation telemetry.
 *
 * The host may supply `packet.limits.events` in a UI sync packet; values are validated, clamped
 * to the documented safe ranges, and invalid/unknown fields are reported. Without host-supplied
 * limits the documented defaults below apply. Event-queue drops and console-log drops/truncations
 * are counted so they are observable in `limitsTelemetry` instead of silently disappearing.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveUiLimits = resolveUiLimits;
exports.ensureUiLimits = ensureUiLimits;
exports.applyUiLimits = applyUiLimits;
exports.recordLimitDrop = recordLimitDrop;
exports.recordLimitTruncation = recordLimitTruncation;
exports.uiLimitsTelemetry = uiLimitsTelemetry;
var EVENT_SPECS = [
    { key: "queue", fallback: 64, min: 1, max: 4096 },
    { key: "consoleLogEntries", fallback: 64, min: 1, max: 4096 },
    { key: "consoleMessageLength", fallback: 512, min: 16, max: 16384 },
    { key: "bridgeRecords", fallback: 512, min: 16, max: 16384 },
];
var MAX_DIAGNOSTICS = 8;
/** Test whether a value is a finite integer. */
function isInteger(value) {
    return typeof value === "number" && isFinite(value) && Math.floor(value) === value;
}
/** Build one fresh default event-budget table. */
function defaultEvents() {
    return { queue: 64, consoleLogEntries: 64, consoleMessageLength: 512, bridgeRecords: 512 };
}
/** Append one bounded configuration diagnostic. */
function diagnose(config, kind, message) {
    config[kind] += 1;
    if (config.diagnostics.length < MAX_DIAGNOSTICS) {
        config.diagnostics.push(message);
    }
}
/** Validate and resolve host-provided UI limits against documented defaults and safe ranges. */
function resolveUiLimits(raw, config) {
    var resolved = { events: defaultEvents() };
    if (raw === undefined || raw === null) {
        return resolved;
    }
    if (typeof raw !== "object" || Object.prototype.toString.call(raw) === "[object Array]") {
        diagnose(config, "invalid", "limits: expected object");
        return resolved;
    }
    for (var area in raw) {
        if (!Object.prototype.hasOwnProperty.call(raw, area)) {
            continue;
        }
        if (area !== "events") {
            diagnose(config, "unknown", "limits." + area + ": unknown area");
        }
    }
    var events = raw.events;
    if (events === undefined || events === null) {
        return resolved;
    }
    if (typeof events !== "object" || Object.prototype.toString.call(events) === "[object Array]") {
        diagnose(config, "invalid", "limits.events: expected object");
        return resolved;
    }
    for (var i = 0; i < EVENT_SPECS.length; i += 1) {
        var spec = EVENT_SPECS[i];
        var value = events[spec.key];
        if (value === undefined || value === null) {
            continue;
        }
        var label = "limits.events." + spec.key;
        if (!isInteger(value)) {
            diagnose(config, "invalid", label + ": expected integer");
        }
        else if (value < spec.min || value > spec.max) {
            var clamped = Math.max(spec.min, Math.min(spec.max, value));
            resolved.events[spec.key] = clamped;
            diagnose(config, "clamped", label + ": " + String(value) + " -> " + String(clamped));
        }
        else {
            resolved.events[spec.key] = value;
        }
    }
    for (var key in events) {
        if (!Object.prototype.hasOwnProperty.call(events, key)) {
            continue;
        }
        var known = false;
        for (var i = 0; i < EVENT_SPECS.length; i += 1) {
            if (EVENT_SPECS[i].key === key) {
                known = true;
            }
        }
        if (!known) {
            diagnose(config, "unknown", "limits.events." + key + ": unknown limit");
        }
    }
    return resolved;
}
/** Ensure the drop/truncation counters exist on one UI host. */
function ensureTelemetry(host) {
    if (!host.limitsTelemetry) {
        host.limitsTelemetry = { eventQueueDropped: 0, consoleLogsDropped: 0, consoleLogsTruncated: 0 };
    }
    return host.limitsTelemetry;
}
/** Resolve or reuse the host budgets without requiring a new packet. */
function ensureUiLimits(host) {
    ensureTelemetry(host);
    if (!host.limits) {
        host.limitsConfig = { invalid: 0, clamped: 0, unknown: 0, diagnostics: [] };
        host.limits = resolveUiLimits(null, host.limitsConfig);
    }
    return host.limits;
}
/** Apply host-provided `packet.limits` (if present) before hooks or patches run. */
function applyUiLimits(host, packet) {
    ensureTelemetry(host);
    var source = packet && typeof packet === "object" ? packet.limits : null;
    if (source !== undefined && source !== null) {
        var config = { invalid: 0, clamped: 0, unknown: 0, diagnostics: [] };
        host.limitsConfig = config;
        host.limits = resolveUiLimits(source, config);
    }
    return ensureUiLimits(host);
}
/** Count one bounded event/log drop for observable telemetry. */
function recordLimitDrop(host, key, count) {
    if (count === void 0) { count = 1; }
    var telemetry = ensureTelemetry(host);
    telemetry[key] += count;
}
/** Count one bounded console-message truncation for observable telemetry. */
function recordLimitTruncation(host, key, count) {
    if (count === void 0) { count = 1; }
    var telemetry = ensureTelemetry(host);
    telemetry[key] += count;
}
/** Build a detached telemetry snapshot for the UI sync reply. */
function uiLimitsTelemetry(host) {
    var limits = ensureUiLimits(host);
    var telemetry = ensureTelemetry(host);
    var config = host.limitsConfig || { invalid: 0, clamped: 0, unknown: 0, diagnostics: [] };
    return {
        limits: {
            queue: limits.events.queue,
            consoleLogEntries: limits.events.consoleLogEntries,
            consoleMessageLength: limits.events.consoleMessageLength,
            bridgeRecords: limits.events.bridgeRecords,
        },
        config: {
            invalid: config.invalid,
            clamped: config.clamped,
            unknown: config.unknown,
            diagnostics: config.diagnostics.slice(0, MAX_DIAGNOSTICS),
        },
        eventQueueDropped: telemetry.eventQueueDropped,
        consoleLogsDropped: telemetry.consoleLogsDropped,
        consoleLogsTruncated: telemetry.consoleLogsTruncated,
    };
}
  },
  "./loading-status": function(exports, module, require) {
"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.LOADING_STATUS_KEYS = void 0;
exports.primaryLanguage = primaryLanguage;
exports.resolveLoadingStatusLabel = resolveLoadingStatusLabel;
exports.deriveLoadingStage = deriveLoadingStage;
exports.positionLoadingStatus = positionLoadingStatus;
exports.renderLoadingStatus = renderLoadingStatus;
exports.traceLoadingSurface = traceLoadingSurface;
var bridge_telemetry_1 = require("./bridge-telemetry");
var phase_observer_1 = require("./phase-observer");
var scrui_forms_1 = require("./reconciler/scrui-forms");
/** Canonical i18n keys (mirror of `locs/*.toon`). */
exports.LOADING_STATUS_KEYS = {
    init: "loadingStatusInit",
    "launcher-panels": "loadingStatusLauncherPanels",
    "launcher-data": "loadingStatusLauncherData",
    waiting: "loadingStatusWaiting",
    "region-terrain": "loadingStatusRegionTerrain",
    finalizing: "loadingStatusFinalizing",
    complete: "loadingStatusComplete",
    error: "loadingStatusError",
};
var LOCALE_TABLE = {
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
var DEFAULT_LOCALE = "en";
/** Reduce a BCP-47 locale (`en-us`, `pl-pl`) to its primary language tag (`en`, `pl`). */
function primaryLanguage(locale) {
    var raw = String(locale || "").toLowerCase();
    var dash = raw.indexOf("-");
    return dash === -1 ? raw : raw.slice(0, dash);
}
/**
 * Resolve the localized status label for a loading stage.
 * Falls back `game_locale -> primary_language -> en -> key`, matching the BCP-47 chain in
 * `scripts/services/i18n.luau` for the limited set of loading statuses.
 */
function resolveLoadingStatusLabel(locale, stage) {
    var key = exports.LOADING_STATUS_KEYS[stage];
    var lang = primaryLanguage(locale);
    var table = LOCALE_TABLE[lang] || LOCALE_TABLE[DEFAULT_LOCALE];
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
function deriveLoadingStage(signals) {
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
function positionLoadingStatus(doc) {
    var slot = doc.getElementById("simoder-slot-loading-loading_status");
    if (!slot) {
        return;
    }
    var band = (0, phase_observer_1.getCityLoadingStatusBand)(window.innerHeight || doc.documentElement.clientHeight);
    if (band) {
        slot.setAttribute("data-simoder-city-loading", "");
        slot.style.top = Math.round((band.top + band.bottom) / 2) + "px";
        var rect = slot.getBoundingClientRect();
        slot.style.visibility = band.bottom - band.top < rect.bottom - rect.top ? "hidden" : "";
    }
    else {
        slot.removeAttribute("data-simoder-city-loading");
        slot.style.top = "";
        slot.style.visibility = "";
    }
}
/** Render Base-owned loading status (localized stage + native progress bar) in `container`. */
function renderLoadingStatus(host, doc, obs, owner, ensureContainer) {
    if (!owner || !obs.loading) {
        return;
    }
    var progress = typeof obs.loading.progress === "number" ? obs.loading.progress : null;
    var container = ensureContainer();
    if (container.parentNode !== owner) {
        owner.appendChild(container);
    }
    var textEl = doc.createElement("div");
    textEl.className = "simoder-loading-status-text";
    textEl.textContent = resolveLoadingStatusLabel(obs.locale, obs.loading.stage);
    container.appendChild(textEl);
    var barEl = (0, scrui_forms_1.renderNativeProgressNode)(host, doc, {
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
        var pctEl = doc.createElement("div");
        pctEl.className = "simoder-loading-status-percent";
        pctEl.textContent = Math.round(progress * 100) + "%";
        container.appendChild(pctEl);
    }
    positionLoadingStatus(doc);
}
/** Report changes in the selected loading surface without collecting its text or game data. */
function traceLoadingSurface(host, doc, owner, loading) {
    if (!loading) {
        host.lastLoadingTrace = "";
        return;
    }
    var slot = doc.getElementById("simoder-slot-loading-loading_status");
    var native = slot && slot.querySelector("[data-simoder-source]");
    var attached = !!(slot && owner && slot.parentNode === owner);
    var inDocument = !!(slot && doc.documentElement && typeof doc.documentElement.contains === "function"
        && doc.documentElement.contains(slot));
    var rect = native && native.getBoundingClientRect();
    var visibleArea = !!(rect && rect.right > rect.left && rect.bottom > rect.top);
    var placement = "";
    if ((slot === null || slot === void 0 ? void 0 : slot.getAttribute("data-simoder-city-loading")) === "") {
        var band = (0, phase_observer_1.getCityLoadingStatusBand)(window.innerHeight || doc.documentElement.clientHeight);
        var slotRect = slot.getBoundingClientRect();
        var inBand = band && slotRect.top >= band.top - 1 && slotRect.bottom <= band.bottom + 1;
        placement = " cityBand=" + !!inBand + " shown=" + (slot.style.visibility !== "hidden");
    }
    var trace = "stage=" + loading.stage + " owner=" + !!owner + " attached=" + attached
        + " document=" + inDocument + " layout=" + !!(host.gameLayouts && host.gameLayouts["Layouts/Region/ProgressBar_horizontal.js"])
        + " native=" + !!native + " area=" + visibleArea + placement;
    if (trace !== host.lastLoadingTrace) {
        host.lastLoadingTrace = trace;
        (0, bridge_telemetry_1.pushConsoleLog)(host, "debug", "Simoder::LoadingSurface", trace);
    }
}
  },
  "./patch-events": function(exports, module, require) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.eventsForGeneration = eventsForGeneration;
var region_context_1 = require("./anchors/region-context");
var limits_1 = require("./limits");
/**
 * @summary Resolve one event value: `open_region_mods` always carries region identity, while every
 * other action keeps the exact value its emitter supplied.
 */
function resolveEventValue(host, action, value) {
    var explicit = value === undefined || value === null ? null : String(value);
    if (action !== region_context_1.OPEN_REGION_MODS_ACTION) {
        return explicit;
    }
    if (explicit !== null && (0, region_context_1.isRegionContextPayload)(explicit)) {
        return explicit;
    }
    return (0, region_context_1.regionActionEventValue)(host, action);
}
/**
 * @summary Keep the mounting generation on delayed callbacks, including callbacks after
 * reconciliation. This is the single event writer, so it also owns region-context payload
 * selection for every emitter that can raise a `mods-ui` action.
 */
function eventsForGeneration(ownerGeneration) {
    return function (host, patchId, action, targetId, value) {
        if (!action) {
            return;
        }
        host.events = host.events || [];
        var limits = (0, limits_1.ensureUiLimits)(host).events;
        if (host.events.length >= limits.queue) {
            (0, limits_1.recordLimitDrop)(host, "eventQueueDropped");
            return;
        }
        var actionName = String(action);
        host.events.push({
            patchId: String(patchId),
            ownerGeneration: ownerGeneration,
            action: actionName,
            targetId: targetId ? String(targetId) : null,
            value: resolveEventValue(host, actionName, value),
        });
        if (typeof window !== "undefined" && typeof window.__simoderNotifyEvent === "function") {
            window.__simoderNotifyEvent();
        }
    };
}
  },
  "./phase-observer": function(exports, module, require) {
"use strict";
/**
 * Observes active SimCity EAWebKit phase, visible view identifiers, game locale (`mLocaleCode`),
 * and — while a loading surface is present — a coarse, truthful loading stage plus any measured
 * progress (0..1) when a reliable measurement exists.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.observeCityReadiness = observeCityReadiness;
exports.getLoadingStatusOwner = getLoadingStatusOwner;
exports.getCityLoadingStatusBand = getCityLoadingStatusBand;
exports.observeCurrentViews = observeCurrentViews;
var scrui_adapter_1 = require("./scrui-adapter");
var scrui_utils_1 = require("./scrui-utils");
var loading_status_1 = require("./loading-status");
var launcher_loading_work_1 = require("./launcher-loading-work");
/** Loading screen root control (clean-room observed control ID, not copied game source). */
var LOADING_PANEL_CONTROL_ID = 247149506;
/** Region-creation indicator toggled by the game's terrain export start and end handlers. */
var REGION_CREATION_CONTROL_ID = 254076741;
/** Startup curtain root, distinct from the city loading panel. */
var STARTUP_CURTAIN_CONTROL_ID = 247691120;
/** Vanilla loading quip and tip title bound the available space for the status. */
var LOADING_QUIP_CONTROL_ID = 247143573;
var LOADING_TIP_TITLE_CONTROL_ID = 248034197;
/** Normalize a game numeric ID without accepting empty or malformed values. */
function gameId(value) {
    if (typeof value === "string" && /^[0-9]{1,10}$/.test(value)) {
        value = Number(value);
    }
    return typeof value === "number" && isFinite(value) && Math.floor(value) === value
        && value >= 0 && value <= 4294967295 ? value : null;
}
/** Read the same finalized city identity used by the native session checks. */
function observeCityReadiness(host, obs) {
    // Only the game document (region map / city HUD) can confirm a finalized city. During the
    // Play transition the engine also selects the separate loading/options panel document
    // (`WebKitPanel.html`), whose `simcity` has no `gMyGamesUIHandler` but still exposes the
    // previously finalized `ActiveCityUID`/`isLoadingFinalized` plus the map-selected box. Trusting
    // it there reports a spurious `ready` for the city being entered before its load starts,
    // which adopts the wrong environment and fails the load with `env-mismatch`.
    var sim = window.simcity;
    if (!sim || !sim.gMyGamesUIHandler) {
        return null;
    }
    if ((obs.phase === "main.menu" && obs.activeCityId === 0)
        || (obs.loadingFinalized === false && obs.loading && obs.loading.visible)) {
        return { state: "not-ready" };
    }
    if (obs.loadingFinalized !== true || !obs.activeCityId
        || (obs.phase !== "ingame.hud" && obs.phase !== "ingame.options")) {
        return null;
    }
    var client = window.Client;
    var cityUid = gameId(probeGameData(host, client, "ActiveCityUID"));
    var regionId = gameId(probeGameData(host, client, "RegionID"));
    if (!cityUid || !regionId) {
        return null;
    }
    return { state: "ready", cityId: obs.activeCityId, cityUid: cityUid, regionId: regionId };
}
function normalizeGameData(raw) {
    var value = raw;
    if (typeof value === "string") {
        try {
            value = JSON.parse(value);
        }
        catch (_err) {
            /* keep the raw string when it is not JSON */
        }
    }
    if (value && value.json !== undefined) {
        value = value.json;
    }
    return value;
}
/** Synchronous, transient `RequestGameData` read that suppresses the telemetry hook. */
function probeGameData(host, client, key) {
    if (!client || typeof client.RequestGameData !== "function") {
        return null;
    }
    host.simoderProbing = true;
    try {
        return normalizeGameData(client.RequestGameData(key));
    }
    catch (_err) {
        return null;
    }
    finally {
        host.simoderProbing = false;
    }
}
/**
 * Whether the city/region loading screen is actually present (observed).
 * Primary: `cLoadingScreenUIHandler.mRunning` flips true in `Show()` / false in `Hide()`.
 * Fallback: the loading panel root control's absolute visibility.
 */
function probeLoadingScreenVisible(sim, mgr) {
    var handler = sim && sim.gLoadingScreenUIHandler;
    if (handler && typeof handler.mRunning === "boolean") {
        return handler.mRunning === true;
    }
    if (mgr && typeof mgr.FindControlByID === "function") {
        var panel = mgr.FindControlByID(LOADING_PANEL_CONTROL_ID);
        if (panel) {
            return (0, scrui_utils_1.isCtrlVisible)(panel);
        }
    }
    return false;
}
/** Locate the current game's loading owner through SCRUI. */
function getLoadingStatusOwner() {
    var w = window;
    var sim = w.simcity;
    var mgr = (0, scrui_adapter_1.getUiManager)();
    var loading = sim && sim.gLoadingScreenUIHandler;
    var curtain = sim && sim.gCurtainUIHandler;
    var panelId = probeLoadingScreenVisible(sim, mgr) ? LOADING_PANEL_CONTROL_ID : STARTUP_CURTAIN_CONTROL_ID;
    var handler = panelId === LOADING_PANEL_CONTROL_ID ? loading : curtain;
    var panel = mgr && typeof mgr.FindControlByID === "function" ? mgr.FindControlByID(panelId) : null;
    var root = (panel && panel.mRootElement) || (handler && handler.mPanel && handler.mPanel.mRootElement);
    return root && typeof root.appendChild === "function" ? root : null;
}
/** Reserve space between the animated quip and the native tip panel. */
function getCityLoadingStatusBand(viewportHeight) {
    var sim = window.simcity;
    if (!probeLoadingScreenVisible(sim, (0, scrui_adapter_1.getUiManager)())) {
        return null;
    }
    var handler = sim === null || sim === void 0 ? void 0 : sim.gLoadingScreenUIHandler;
    var bounds = function (id) {
        var _a, _b;
        var node = typeof (handler === null || handler === void 0 ? void 0 : handler.FindControlByID) === "function" ? (_a = handler.FindControlByID(id)) === null || _a === void 0 ? void 0 : _a.mRootElement : null;
        var rect = (_b = node === null || node === void 0 ? void 0 : node.getBoundingClientRect) === null || _b === void 0 ? void 0 : _b.call(node);
        return rect && rect.top >= 0 && rect.bottom > rect.top && rect.bottom <= viewportHeight ? rect : null;
    };
    var quip = bounds(LOADING_QUIP_CONTROL_ID);
    var tips = bounds(LOADING_TIP_TITLE_CONTROL_ID);
    return {
        top: quip ? quip.bottom + 12 : viewportHeight * 0.57,
        bottom: tips ? tips.top - 18 : viewportHeight * 0.79,
    };
}
function collectLoadingSignals(host, sim, client, mgr) {
    var preloadDone = !!(sim && sim.cLauncher3D && sim.cLauncher3D.mPreloadDone === true);
    var loadingScreenVisible = probeLoadingScreenVisible(sim, mgr);
    var handler = sim && sim.gLoadingScreenUIHandler;
    var regionCreation = loadingScreenVisible && typeof (handler === null || handler === void 0 ? void 0 : handler.FindControlByID) === "function"
        ? handler.FindControlByID(REGION_CREATION_CONTROL_ID) : null;
    var isLoadingFinalized = null;
    if (client && typeof client.RequestGameData === "function") {
        var finalized = probeGameData(host, client, "isLoadingFinalized");
        isLoadingFinalized = typeof finalized === "boolean" ? finalized : null;
    }
    return {
        preloadDone: preloadDone,
        launcherDataFinished: !!(sim && sim.cLauncher3D && sim.cLauncher3D.mIsPreloadFinished === true),
        loadingScreenVisible: loadingScreenVisible,
        regionTerrainVisible: typeof (regionCreation === null || regionCreation === void 0 ? void 0 : regionCreation.GetAbsoluteVisibility) === "function"
            && regionCreation.GetAbsoluteVisibility() === true,
        isLoadingFinalized: isLoadingFinalized,
        error: !preloadDone && !!(sim && sim.cLauncher3D && sim.cLauncher3D.mIsPreloadFinished === false),
    };
}
function detectPhase(signals, cityId) {
    var w = window;
    if (typeof w.__simoderMockPhase === "string" && w.__simoderMockPhase.length > 0) {
        return w.__simoderMockPhase;
    }
    var sim = w.simcity || null;
    var client = w.Client || null;
    var mgr = (0, scrui_adapter_1.getUiManager)();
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
                if (typeof (sim === null || sim === void 0 ? void 0 : sim.IsOptionMenuVisible) === "function") {
                    return sim.IsOptionMenuVisible() ? "ingame.options" : "ingame.hud";
                }
                if (mgr && typeof mgr.FindControlByID === "function") {
                    var escBtn = mgr.FindControlByID(212665064);
                    if (escBtn) {
                        return (0, scrui_utils_1.isCtrlVisible)(escBtn) ? "ingame.options" : "ingame.hud";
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
function observeCurrentViews(host) {
    var w = window;
    var mgr = (0, scrui_adapter_1.getUiManager)();
    var locale = "en-us";
    if (mgr && mgr.mLocaleManager && typeof mgr.mLocaleManager.mLocaleCode === "string" && mgr.mLocaleManager.mLocaleCode.length > 0) {
        locale = String(mgr.mLocaleManager.mLocaleCode);
    }
    var sim = w.simcity || null;
    var client = w.Client || null;
    var signals = collectLoadingSignals(host, sim, client, mgr);
    var cityId = signals.isLoadingFinalized === true
        ? gameId(probeGameData(host, client, "activeBoxId")) : null;
    var phase = detectPhase(signals, cityId);
    if (phase === "main.menu" && signals.isLoadingFinalized === false) {
        cityId = gameId(probeGameData(host, client, "activeBoxId"));
    }
    var activeViews = [];
    if (phase === "launcher.menu" || phase === "main.menu") {
        activeViews.push(phase);
    }
    else if (phase === "ingame.options") {
        activeViews.push("ingame.hud");
        activeViews.push("ingame.options");
    }
    else if (phase === "ingame.hud") {
        activeViews.push("ingame.hud");
    }
    var loading = null;
    if (phase === "loading") {
        var work = !signals.preloadDone && !signals.error
            ? (0, launcher_loading_work_1.observeLauncherLoadingWork)(sim && sim.cLauncher3D) : null;
        loading = {
            visible: signals.loadingScreenVisible || !signals.preloadDone,
            stage: work ? work.stage : (0, loading_status_1.deriveLoadingStage)(signals),
            progress: work ? work.completed / work.total : null,
        };
        if (work) {
            loading.work = work;
        }
    }
    return {
        phase: phase, activeViews: activeViews, locale: locale, loading: loading,
        loadingFinalized: signals.isLoadingFinalized, activeCityId: cityId,
    };
}
  },
  "./reconciler/drawable": function(exports, module, require) {
"use strict";
/**
 * Unified 4- and 8-state SimCity drawable controller (`css`, `nine_slice`, `image`)
 * matching `7D14BE70.js` (`cControlBase` / `cButton`) and OpenSCP `makeStateful`.
 * Strict ES5 runtime compatibility (no WeakMap/Set/Array.from).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.NINE_SLICE_PINS = void 0;
exports.attachGameDrawable = attachGameDrawable;
var scrui_adapter_1 = require("../scrui-adapter");
function applyHoverScale(el, s) {
    if (!el || !el.style) {
        return;
    }
    var tf = Math.abs(s - 1) < 0.002 ? "" : "scale(" + s.toFixed(3) + ")";
    el.style.webkitTransform = tf;
    el.style.WebkitTransform = tf;
    el.style.transform = tf;
    el.style.zIndex = s > 1.002 ? "5" : (el.__simoderBaseZIndex || "auto");
    el.__simoderCurScale = s;
}
function animateCloneScale(el, targetScale, durationMs) {
    if (!el) {
        return;
    }
    if (el.__simoderScaleTimer && typeof clearInterval === "function") {
        clearInterval(el.__simoderScaleTimer);
        el.__simoderScaleTimer = null;
    }
    var startScale = typeof el.__simoderCurScale === "number" ? el.__simoderCurScale : 1;
    if (Math.abs(targetScale - startScale) < 0.001 || typeof setInterval !== "function" || durationMs <= 16) {
        applyHoverScale(el, targetScale);
        return;
    }
    var startTime = Date.now();
    el.__simoderScaleTimer = setInterval(function () {
        if (!el.parentNode) {
            if (el.__simoderScaleTimer && typeof clearInterval === "function") {
                clearInterval(el.__simoderScaleTimer);
                el.__simoderScaleTimer = null;
            }
            return;
        }
        var elapsed = Date.now() - startTime;
        var t = Math.min(1, Math.max(0, elapsed / durationMs));
        var eased = 1 - (1 - t) * (1 - t);
        applyHoverScale(el, startScale + (targetScale - startScale) * eased);
        if (t >= 1 && el.__simoderScaleTimer && typeof clearInterval === "function") {
            clearInterval(el.__simoderScaleTimer);
            el.__simoderScaleTimer = null;
        }
    }, 16);
}
exports.NINE_SLICE_PINS = [
    "pinTopLeft",
    "pinTop",
    "pinTopRight",
    "pinRight",
    "pinBottomRight",
    "pinBottom",
    "pinBottomLeft",
    "pinLeft",
    "pinCenter",
];
function clampStateIndex(stateIdx, len, selected) {
    if (len <= 0) {
        return 0;
    }
    var target = stateIdx;
    if (selected) {
        if (stateIdx === 1) {
            target = 5;
        }
        else if (stateIdx === 2) {
            target = 6;
        }
        else if (stateIdx === 3) {
            target = 7;
        }
        else {
            target = 4;
        }
    }
    if (target >= len) {
        target = selected && len > 4 ? 4 : Math.min(stateIdx, len - 1);
    }
    return Math.max(0, Math.min(target, len - 1));
}
function splitTokens(raw) {
    var out = [];
    var parts = String(raw || "").split(/\s+/);
    for (var i = 0; i < parts.length; i += 1) {
        if (parts[i]) {
            out.push(parts[i]);
        }
    }
    return out;
}
function collectDistinctTokens(states) {
    var seen = {};
    var out = [];
    for (var i = 0; i < states.length; i += 1) {
        var toks = splitTokens(states[i]);
        for (var j = 0; j < toks.length; j += 1) {
            if (!seen[toks[j]]) {
                seen[toks[j]] = true;
                out.push(toks[j]);
            }
        }
    }
    return out;
}
function resolveDrawableImageUrl(raw) {
    if (!raw || raw.toLowerCase() === "none") {
        return "";
    }
    if (raw.indexOf("data:") === 0 || raw.indexOf("/game/asset/") === 0) {
        return raw;
    }
    if (typeof window !== "undefined" && window.__simoderMockPhase === "app.window") {
        var clean = raw.replace(/^(\.\.\/)+/, "").replace(/^\/+/, "");
        return "/game/asset/" + clean;
    }
    return raw;
}
function cButtonStateClass(idx, selected) {
    if (selected) {
        if (idx === 3) {
            return "cButtonSelectedDisabled";
        }
        if (idx === 2) {
            return "cButtonSelectedDown";
        }
        if (idx === 1) {
            return "cButtonSelectedRollover";
        }
        return "cButtonSelectedNormal";
    }
    if (idx === 3) {
        return "cButtonDisabled";
    }
    if (idx === 2) {
        return "cButtonDown";
    }
    if (idx === 1) {
        return "cButtonRollover";
    }
    return "cButtonNormal";
}
function applyCssClasses(el, distinct, activeStr, stateIdx, selected) {
    var tokens = splitTokens(el.className || "");
    var kept = [];
    var removeMap = {};
    for (var i = 0; i < distinct.length; i += 1) {
        removeMap[distinct[i]] = true;
    }
    var cbtnStates = [
        "cButtonNormal", "cButtonRollover", "cButtonDown", "cButtonDisabled",
        "cButtonSelectedNormal", "cButtonSelectedRollover", "cButtonSelectedDown", "cButtonSelectedDisabled",
    ];
    var hasCButton = false;
    for (var i = 0; i < tokens.length; i += 1) {
        var t = tokens[i];
        if (t === "cButton") {
            hasCButton = true;
        }
        var isCBtnState = false;
        for (var k = 0; k < cbtnStates.length; k += 1) {
            if (t === cbtnStates[k]) {
                isCBtnState = true;
                break;
            }
        }
        if (!removeMap[t] && !isCBtnState) {
            kept.push(t);
        }
    }
    if (hasCButton) {
        kept.push(cButtonStateClass(stateIdx, selected));
    }
    var nextTokens = splitTokens(activeStr);
    for (var i = 0; i < nextTokens.length; i += 1) {
        kept.push(nextTokens[i]);
    }
    el.className = kept.join(" ");
}
function ensureNineSliceChildren(doc, el, stateClass) {
    if (el.style && (!el.style.position || el.style.position === "static")) {
        el.style.position = "relative";
    }
    var existing = [];
    if (el.childNodes) {
        for (var i = 0; i < el.childNodes.length; i += 1) {
            var ch = el.childNodes[i];
            if (ch && ch.getAttribute && ch.getAttribute("data-simoder-nineslice") === "1") {
                existing.push(ch);
            }
        }
    }
    if (existing.length === 9) {
        for (var i = 0; i < 9; i += 1) {
            existing[i].className = exports.NINE_SLICE_PINS[i] + (stateClass ? " " + stateClass : "");
        }
        return;
    }
    var firstNonSlice = el.firstChild || null;
    for (var i = 0; i < exports.NINE_SLICE_PINS.length; i += 1) {
        var piece = doc.createElement("div");
        piece.className = exports.NINE_SLICE_PINS[i] + (stateClass ? " " + stateClass : "");
        if (piece.setAttribute) {
            piece.setAttribute("data-simoder-nineslice", "1");
        }
        if (piece.style) {
            piece.style.position = "absolute";
            piece.style.pointerEvents = "none";
        }
        if (firstNonSlice) {
            el.insertBefore(piece, firstNonSlice);
        }
        else {
            el.appendChild(piece);
        }
    }
}
/**
 * Attach a 4- or 8-state SimCity drawable (`css`, `nine_slice`, `image`) with optional
 * interactive hover/down/click/audio handling onto `el`.
 */
function attachGameDrawable(doc, el, spec) {
    var states = spec.states || [];
    var selected = spec.selected === true;
    var isDisabled = spec.disabled === true;
    var distinctCss = spec.kind === "css" ? collectDistinctTokens(states) : [];
    if (el.style) {
        el.style.outline = "none";
        el.style.cursor = "";
    }
    var paintState = function (rawIdx) {
        var effectiveIdx = isDisabled ? 3 : rawIdx;
        var idx = clampStateIndex(effectiveIdx, states.length, selected);
        var val = states[idx] || states[0] || "";
        if (spec.kind === "css") {
            applyCssClasses(el, distinctCss, val, effectiveIdx, selected);
        }
        else if (spec.kind === "nine_slice") {
            ensureNineSliceChildren(doc, el, val);
        }
        else if (spec.kind === "image") {
            var url = resolveDrawableImageUrl(val);
            if (el.style) {
                el.style.backgroundImage = url ? "url('" + url + "')" : "none";
                el.style.backgroundSize = "100% 100%";
                el.style.backgroundRepeat = "no-repeat";
            }
        }
        if (spec.hoverScale && spec.hoverScale !== 1 && !isDisabled) {
            if (effectiveIdx === 1) {
                animateCloneScale(el, spec.hoverScale, 110);
            }
            else if (effectiveIdx === 2) {
                animateCloneScale(el, 0.985, 60);
            }
            else if (effectiveIdx === 0) {
                animateCloneScale(el, 1, 110);
            }
        }
    };
    var playAudio = function (kind) {
        if (spec.audio) {
            var id = kind === "on"
                ? spec.audio.on
                : (kind === "off" ? spec.audio.off : (kind === "down" ? spec.audio.down : spec.audio.up));
            if ((0, scrui_adapter_1.playSoundById)(id || null)) {
                return;
            }
        }
        if (spec.host) {
            (0, scrui_adapter_1.playNativeSound)(spec.host, kind === "down" ? "down" : "hover");
        }
    };
    paintState(isDisabled ? 3 : 0);
    var interactive = typeof spec.onActivate === "function" || states.length > 1;
    if (!interactive) {
        return el;
    }
    el.onmouseover = function () {
        if (isDisabled || el.__simoderHover) {
            return;
        }
        el.__simoderHover = true;
        playAudio("on");
        paintState(1);
    };
    el.onmouseout = function (e) {
        var rel = e ? (e.relatedTarget || e.toElement) : null;
        if (rel && el.contains && (rel === el || el.contains(rel))) {
            return;
        }
        el.__simoderHover = false;
        el.__simoderDown = false;
        if (!isDisabled) {
            playAudio("off");
            paintState(0);
        }
    };
    el.onmousedown = function () {
        if (isDisabled) {
            return;
        }
        el.__simoderDown = true;
        playAudio("down");
        paintState(2);
    };
    el.onmouseup = function () {
        if (isDisabled) {
            return;
        }
        el.__simoderDown = false;
        playAudio("up");
        paintState(el.__simoderHover ? 1 : 0);
    };
    if (typeof spec.onActivate === "function") {
        var activate_1 = spec.onActivate;
        el.onclick = function () {
            if (isDisabled) {
                return;
            }
            activate_1();
            if (typeof el.blur === "function") {
                try {
                    el.blur();
                }
                catch (_e) { }
            }
        };
    }
    return el;
}
  },
  "./reconciler/icon-button": function(exports, module, require) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.iconButtonVariants = exports.ICON_REGISTRY = void 0;
exports.attachNativeButtonBehavior = attachNativeButtonBehavior;
exports.createNativeIconButton = createNativeIconButton;
exports.createNativeCloseButton = createNativeCloseButton;
var scrui_layout_1 = require("./scrui-layout");
/**
 * Reusable round/square `IconButton` & `CloseButton` renderer backed by `cva` variants,
 * live `scrui` 4-state templates (`close` / `minimize`), and native UI audio events.
 */
var cva_1 = require("../utils/cva");
var scrui_adapter_1 = require("../scrui-adapter");
exports.ICON_REGISTRY = {
    close: { glyph: "\u00D7", label: "Close" },
    minimize: { glyph: "\u2212", label: "Minimize" },
    play: { glyph: "\u25B6", label: "Play" },
    settings: { glyph: "\u2699", label: "Settings" },
    refresh: { glyph: "\u21BB", label: "Refresh" },
    check: { glyph: "\u2713", label: "Confirm" },
    warning: { glyph: "\u26A0", label: "Warning" },
    plus: { glyph: "+", label: "Add" },
    "chevron-left": { glyph: "\u2039", label: "Previous" },
    "chevron-right": { glyph: "\u203A", label: "Next" },
};
exports.iconButtonVariants = (0, cva_1.cva)("simoder-icon-btn", {
    variants: {
        shape: {
            round: "simoder-icon-btn-round",
            square: "simoder-icon-btn-square",
        },
        size: {
            sm: "simoder-icon-btn-sm",
            md: "simoder-icon-btn-md",
            lg: "simoder-icon-btn-lg",
        },
        placement: {
            "top-right": "simoder-close-btn",
            inline: "simoder-close-btn simoder-close-btn-inline",
        },
    },
    defaultVariants: {
        shape: "round",
        size: "md",
        placement: "inline",
    },
});
/**
 * Attach shared 4-state (`Normal`, `Rollover`, `Down`, `Disabled`) mouse, keyboard,
 * and `scrui` audio behavior to any interactive button element.
 */
function attachNativeButtonBehavior(root, opts) {
    var isDisabled = opts.disabled === true;
    if (root && root.style) {
        root.style.outline = "none";
    }
    var setState = function (idx) {
        var stCls = idx === 3
            ? "cButtonDisabled"
            : (idx === 2 ? "cButtonDown" : (idx === 1 ? "cButtonRollover" : "cButtonNormal"));
        var nextCls = String(root.className || "").replace(/\bcButton(Normal|Rollover|Down|Disabled)\b/g, stCls);
        if (nextCls.indexOf(stCls) === -1) {
            nextCls += " " + stCls;
        }
        root.className = nextCls;
        if (opts.onStateChange) {
            opts.onStateChange(idx);
        }
    };
    var playSound = function (kind) {
        if (opts.audio) {
            var direct = kind === "on"
                ? opts.audio.on
                : (kind === "off" ? opts.audio.off : (kind === "down" ? opts.audio.down : opts.audio.up));
            if ((0, scrui_adapter_1.playSoundById)(direct || null)) {
                return;
            }
        }
        if (kind === "on") {
            (0, scrui_adapter_1.playNativeSound)(opts.host, "hover");
        }
        else if (kind === "down") {
            (0, scrui_adapter_1.playNativeSound)(opts.host, "down");
        }
    };
    if (isDisabled) {
        setState(3);
        return root;
    }
    root.onmouseover = function () {
        if (!root.__simoderHover) {
            root.__simoderHover = true;
            playSound("on");
        }
        setState(root.__simoderDown ? 2 : 1);
    };
    root.onmouseout = function (e) {
        var rel = e ? (e.relatedTarget || e.toElement) : null;
        if (rel && root.contains && (rel === root || root.contains(rel))) {
            return;
        }
        if (root.__simoderHover) {
            root.__simoderHover = false;
            root.__simoderDown = false;
            playSound("off");
            setState(0);
        }
    };
    root.onmousedown = function (e) {
        if (e && typeof e.button === "number" && e.button !== 0) {
            return;
        }
        root.__simoderDown = true;
        root.__simoderPlayedDown = true;
        playSound("down");
        setState(2);
    };
    root.onmouseup = function () {
        if (root.__simoderDown) {
            root.__simoderDown = false;
            playSound("up");
            setState(root.__simoderHover ? 1 : 0);
        }
    };
    root.onclick = function () {
        if (!root.__simoderPlayedDown) {
            playSound("down");
        }
        root.__simoderPlayedDown = false;
        opts.onActivate();
        if (typeof root.blur === "function") {
            try {
                root.blur();
            }
            catch (_e) { }
        }
    };
    root.onkeydown = function (e) {
        var code = e ? (e.keyCode || e.which) : 0;
        if (code === 13 || code === 32) {
            if (e && e.preventDefault) {
                e.preventDefault();
            }
            playSound("down");
            opts.onActivate();
        }
    };
    return root;
}
/**
 * Construct a reusable round/square icon button backed by `cva` variants,
 * live `scrui` 4-state templates (`close` / `minimize`), or custom icons/glyphs.
 */
function createNativeIconButton(host, doc, options) {
    var rawCls = options.className ? String(options.className) : "";
    var variant = options.variant || "custom";
    var shape = options.shape
        || (rawCls.indexOf("simoder-icon-btn-square") !== -1 ? "square" : "round");
    var size = options.size
        || (rawCls.indexOf("simoder-icon-btn-sm") !== -1 ? "sm" : (rawCls.indexOf("simoder-icon-btn-lg") !== -1 ? "lg" : "md"));
    var placement = options.placement
        || (options.inline || rawCls.indexOf("simoder-close-btn-inline") !== -1 ? "inline" : "top-right");
    var isDisabled = options.disabled === true;
    var sizePx = size === "sm" ? 18 : (size === "lg" ? 28 : 22);
    var variants = (0, exports.iconButtonVariants)({ shape: shape, size: size, placement: placement, className: rawCls });
    if (variant === "close" || variant === "minimize") {
        var control = (0, scrui_layout_1.renderGameLayoutNode)(host, doc, "", {
            value: variant === "close" ? "0xC3969E96#245250668" : "0xC3969E96#245250678",
            tone: "native",
            width: sizePx,
            height: sizePx,
            disabled: isDisabled,
            tooltip: options.tooltip || exports.ICON_REGISTRY[variant].label,
            action: "activate",
        }, options.onActivate);
        if (control.getAttribute("data-simoder-native-unavailable"))
            return control;
        control.className = variants;
        control.style.position = "";
        return control;
    }
    var root = doc.createElement("div");
    root.className = (0, exports.iconButtonVariants)({
        shape: shape,
        size: size,
        placement: placement,
        className: "cButton cButtonNormal " + rawCls,
    });
    var iconKey = options.icon || "";
    var regEntry = iconKey && exports.ICON_REGISTRY[iconKey] ? exports.ICON_REGISTRY[iconKey] : null;
    var ariaLabel = options.tooltip || (regEntry ? regEntry.label : (iconKey || "Button"));
    if (root.setAttribute) {
        root.setAttribute("role", "button");
        root.setAttribute("tabindex", isDisabled ? "-1" : "0");
        root.setAttribute("aria-label", String(ariaLabel));
        if (options.tooltip) {
            root.setAttribute("title", String(options.tooltip));
        }
    }
    if (root.style) {
        root.style.width = sizePx + "px";
        root.style.height = sizePx + "px";
        if (shape === "round") {
            root.style.borderRadius = "9999px";
        }
        else {
            root.style.borderRadius = "4px";
        }
    }
    var imgEl = null;
    if (options.icon && (options.icon.indexOf("/") !== -1 || options.icon.indexOf("data:") === 0)) {
        imgEl = doc.createElement("img");
        imgEl.className = "simoder-icon-btn-img";
        imgEl.src = options.icon;
        if (imgEl.setAttribute) {
            imgEl.setAttribute("alt", "");
            imgEl.setAttribute("draggable", "false");
        }
        root.appendChild(imgEl);
    }
    else {
        var glyph = doc.createElement("span");
        glyph.className = "simoder-close-btn-glyph simoder-icon-btn-glyph";
        glyph.textContent = regEntry ? regEntry.glyph : (options.icon || "\u00D7");
        root.appendChild(glyph);
    }
    return attachNativeButtonBehavior(root, {
        host: host,
        disabled: isDisabled,
        onActivate: options.onActivate,
    });
}
/**
 * Construct a reusable native-styled close button backed by live in-memory `scrui`
 * 4-state images (`Normal`, `Highlight`, `Selected`, `Disabled`) and UI audio events.
 */
function createNativeCloseButton(host, doc, options) {
    return createNativeIconButton(host, doc, {
        variant: "close",
        shape: "round",
        placement: options.inline ? "inline" : "top-right",
        inline: options.inline,
        disabled: options.disabled,
        tooltip: options.tooltip,
        className: options.className,
        onActivate: options.onActivate,
    });
}
  },
  "./reconciler/native-layout-registry": function(exports, module, require) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cloneMountLayout = cloneMountLayout;
exports.releaseMountLayouts = releaseMountLayouts;
exports.nativeControlUnavailable = nativeControlUnavailable;
exports.deserializeGameControl = deserializeGameControl;
/** @summary Clone an original layout and redirect its dependency paths to private registrations. */
function cloneMountLayout(host, manager, original) {
    var registrations = host.nativeLayoutRegistrations || (host.nativeLayoutRegistrations = []);
    var cache = manager && manager.mCachedLayouts;
    var layouts = host.gameLayouts;
    function clone(node) {
        var tree = JSON.parse(JSON.stringify(node));
        rewrite(tree);
        return tree;
    }
    function rewrite(node) {
        if (!node || typeof node !== "object")
            return;
        ["itemLayoutPath", "panelLayoutPath"].forEach(function (property) {
            var source = node[property];
            if (typeof source !== "string" || !cache || !layouts || !layouts[source])
                return;
            var registration;
            for (var i = 0; i < registrations.length; ++i) {
                if (registrations[i].source === source && registrations[i].cache === cache) {
                    registration = registrations[i];
                    break;
                }
            }
            if (!registration) {
                var key = void 0;
                do {
                    host.nativeLayoutSequence = (host.nativeLayoutSequence || 0) + 1;
                    key = "simoder/private/native-" + host.nativeLayoutSequence;
                } while (key in cache);
                registration = { source: source, key: key, tree: null, cache: cache };
                registrations.push(registration);
                registration.tree = clone(layouts[source]);
                cache[key] = registration.tree;
            }
            node[property] = registration.key;
        });
        var children = node.children || [];
        for (var i = 0; i < children.length; ++i)
            rewrite(children[i]);
    }
    return clone(original);
}
/** @summary Release only aliases still owned by the previous mount. */
function releaseMountLayouts(host) {
    var registrations = host.nativeLayoutRegistrations || [];
    for (var i = 0; i < registrations.length; ++i) {
        var registration = registrations[i];
        if (registration.cache[registration.key] === registration.tree) {
            delete registration.cache[registration.key];
        }
    }
    host.nativeLayoutRegistrations = [];
}
/** @summary Show an inert diagnostic when an original scrui control cannot be mounted. */
function nativeControlUnavailable(doc, id, source, reason) {
    if (typeof console !== "undefined" && typeof console.error === "function" && reason !== "scrui runtime unavailable") {
        console.error("[Simoder UI] Native control unavailable: " + (id || "(unnamed)") + " [" + (source || "missing source") + "] (" + reason + ")");
    }
    var diagnostic = doc.createElement("div");
    diagnostic.className = "simoder-text-muted";
    diagnostic.setAttribute("data-simoder-native-unavailable", reason);
    diagnostic.textContent = "Native game control unavailable: " + (id || "(unnamed)") + " [" + (source || "missing source") + "] (" + reason + ")";
    return diagnostic;
}
/** @summary Keep scrui deserialization failures local to the control being mounted. */
function deserializeGameControl(scrui, tree, parent, sourceRef) {
    try {
        return scrui.cControlBase.Deserialize(tree, parent);
    }
    catch (error) {
        if (typeof console !== "undefined" && typeof console.error === "function") {
            console.error("[Simoder UI] scrui.cControlBase.Deserialize threw for " + (sourceRef || (tree && tree.type) || "layout") + ":", error);
        }
        return null;
    }
}
  },
  "./reconciler/native-tab-sizing": function(exports, module, require) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.nativeTabMinWidth = nativeTabMinWidth;
exports.nativeTabWidths = nativeTabWidths;
/** @summary Calculate the minimum native tab width from its game-font text and available row width. */
function nativeTabMinWidth(textWidth, availableWidth) {
    return Math.min(Math.ceil(Math.max(0, textWidth) + 20), Math.max(0, availableWidth));
}
/** @summary Distribute remaining row space after accounting for each localized label. */
function nativeTabWidths(minimums, availableWidth) {
    var total = 0;
    for (var i = 0; i < minimums.length; i += 1) {
        total += minimums[i];
    }
    var extra = minimums.length ? Math.max(0, Math.floor((availableWidth - total - minimums.length) / minimums.length)) : 0;
    return minimums.map(function (width) { return width + extra; });
}
  },
  "./reconciler/scrui-fallback": function(exports, module, require) {
"use strict";
/**
 * Live fallback & HotReload alignment helpers for `scrui-patcher.ts`.
 *
 * Handles:
 * - Idempotent main-menu hub button alignment & upper translucent panel sizing (`HUB_ANIMATION_IDS`)
 * - Mounting patches whose target panel was already open when HotReload/reconcile fired
 * - Restoring live geometry adjustments across phase transitions
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.alignHubControlsToVisibleSiblings = alignHubControlsToVisibleSiblings;
exports.findAnimationRestProp = findAnimationRestProp;
exports.restoreLivePatches = restoreLivePatches;
exports.mountMissingLiveAliasOrTarget = mountMissingLiveAliasOrTarget;
var scrui_target_1 = require("../anchors/scrui-target");
var scrui_utils_1 = require("../scrui-utils");
var BTN_RESUME = 225389358;
var BTN_EXIT_TO_MAIN_MENU = 158422761;
var BTN_QUIT_SIMCITY = 246114684;
function alignHubControlsToVisibleSiblings(host) {
    var scrui = (0, scrui_utils_1.getScrui)();
    var mgr = scrui && scrui.gUIManager;
    if (!host || !mgr || typeof mgr.FindControlByID !== "function") {
        return;
    }
    var container = mgr.FindControlByID(241896001);
    if (!container || !Array.isArray(container.mChildren)) {
        return;
    }
    var injected = Array.isArray(host.__simoderHubControls)
        ? host.__simoderHubControls.filter(function (c) { return c && !c.mPrivate_IsDestroyed && c.mParentControl === container; })
        : [];
    if (injected.length === 0) {
        return;
    }
    var visNative = [];
    for (var i = 0; i < container.mChildren.length; i += 1) {
        var c = container.mChildren[i];
        var cls = c && c.mRootElement ? String(c.mRootElement.className || "") : "";
        if (c &&
            !(0, scrui_utils_1.isSimoderCtrl)(c) &&
            injected.indexOf(c) === -1 &&
            (0, scrui_utils_1.isCtrlVisible)(c) &&
            (cls.indexOf("cButton") !== -1 ||
                Number(c.mControlID) === 237051575 ||
                Number(c.mControlID) === 237051648 ||
                Number(c.mControlID) === 237051652)) {
            visNative.push(c);
        }
    }
    if (visNative.length === 0) {
        return;
    }
    visNative.sort(function (a, b) { return Number(a.mTop || 0) - Number(b.mTop || 0); });
    var pitch = visNative.length >= 2 ? Number(visNative[1].mTop || 0) - Number(visNative[0].mTop || 0) : 62;
    var step = pitch >= 40 && pitch <= 110 ? pitch : 62;
    var last = visNative[visNative.length - 1];
    var opacity = typeof last.mOpacity === "number" ? last.mOpacity : 1;
    for (var i = 0; i < injected.length; i += 1) {
        var ctrl = injected[i];
        var targetTop = Math.round((Number(last.mTop || 0) + step * (i + 1)) * 10) / 10;
        if (typeof ctrl.SetPosition === "function") {
            ctrl.SetPosition(Number(last.mLeft || 0), targetTop, Number(ctrl.mWidth || last.mWidth || 300), Number(ctrl.mHeight || last.mHeight || 74));
        }
        if (typeof ctrl.SetOpacity === "function") {
            ctrl.SetOpacity(opacity);
        }
    }
    var extraHeight = step * injected.length;
    if (typeof container.__simoderHubBaseH !== "number") {
        container.__simoderHubBaseH = Number(container.mHeight || 201);
    }
    (0, scrui_utils_1.setCtrlHeight)(container, Math.round(container.__simoderHubBaseH + extraHeight));
    // Only expand the upper translucent rounded background panels (top < 150), never lower panels (top >= 150).
    // Stop descending once a panel matches so stretch-pinned children (e.g. Rollover_Recessed inside TransparentWindowWithStroke) are not expanded twice.
    for (var i = 0; i < container.mChildren.length; i += 1) {
        var childWin = container.mChildren[i];
        if (!childWin || (0, scrui_utils_1.isSimoderCtrl)(childWin) || visNative.indexOf(childWin) !== -1 || Number(childWin.mTop || 0) >= 150) {
            continue;
        }
        var stack = [childWin];
        while (stack.length > 0) {
            var p = stack.shift();
            if (!p) {
                continue;
            }
            var style = (0, scrui_utils_1.getCtrlStyleNames)(p);
            var cls = p.mRootElement ? String(p.mRootElement.className || "") : "";
            if ((style.indexOf("TransparentWindowWithStroke") !== -1 ||
                style.indexOf("Rollover_Recessed") !== -1 ||
                cls.indexOf("TransparentWindowWithStroke") !== -1 ||
                cls.indexOf("Rollover_Recessed") !== -1) &&
                typeof p.SetHeight === "function") {
                if (typeof p.__simoderHubBaseH !== "number") {
                    p.__simoderHubBaseH = Number(p.mHeight || 0);
                }
                (0, scrui_utils_1.setCtrlHeight)(p, Math.round(p.__simoderHubBaseH + extraHeight));
                continue;
            }
            var ch = Array.isArray(p.mChildren) ? p.mChildren : [];
            for (var k = 0; k < ch.length; k += 1) {
                stack.push(ch[k]);
            }
        }
    }
}
function findAnimationRestProp(targetCtrl, rootCtrl, propNames) {
    var s = (0, scrui_utils_1.getScrui)();
    var mgr = s && s.gAnimationManager;
    var anims = mgr && Array.isArray(mgr.mAnimations) ? mgr.mAnimations.slice() : [];
    var q = rootCtrl ? [rootCtrl] : [];
    while (q.length > 0) {
        var cur = q.shift();
        if (!cur) {
            continue;
        }
        if (Array.isArray(cur.mTriggeredAnimations)) {
            for (var i = 0; i < cur.mTriggeredAnimations.length; i += 1) {
                anims.push(cur.mTriggeredAnimations[i]);
            }
        }
        if (Array.isArray(cur.mChildren)) {
            for (var i = 0; i < cur.mChildren.length; i += 1) {
                q.push(cur.mChildren[i]);
            }
        }
    }
    var best = null;
    for (var i = 0; i < anims.length; i += 1) {
        var tls = anims[i] && Array.isArray(anims[i].mControlTimelines) ? anims[i].mControlTimelines : [];
        for (var t = 0; t < tls.length; t += 1) {
            if (!tls[t] || tls[t].mAnimatedControl !== targetCtrl) {
                continue;
            }
            var pts = Array.isArray(tls[t].mPropertyTimelines) ? tls[t].mPropertyTimelines : [];
            for (var p = 0; p < pts.length; p += 1) {
                if (pts[p] && propNames.indexOf(String(pts[p].mPropertyID || "")) !== -1) {
                    var kfs = Array.isArray(pts[p].mKeyFrames) ? pts[p].mKeyFrames : [];
                    if (kfs.length > 0 && isFinite(Number(kfs[kfs.length - 1].mValue))) {
                        best = Number(kfs[kfs.length - 1].mValue);
                    }
                }
            }
        }
    }
    return best;
}
function restoreLivePatches(host, currentPhase) {
    var adjusted = host && Array.isArray(host.__simoderLiveAdjusted) ? host.__simoderLiveAdjusted : [];
    for (var i = 0; i < adjusted.length; i += 1) {
        var ctrl = adjusted[i];
        if (!ctrl || ctrl.mPrivate_IsDestroyed) {
            continue;
        }
        if (typeof ctrl.__simoderLiveBaseTop === "number" && typeof ctrl.__simoderLiveLastTop === "number" && Math.abs(Number(ctrl.mTop || 0) - ctrl.__simoderLiveLastTop) <= 1) {
            (0, scrui_utils_1.setCtrlTop)(ctrl, ctrl.__simoderLiveBaseTop);
        }
        if (typeof ctrl.__simoderLiveBaseH === "number" && typeof ctrl.__simoderLiveLastH === "number" && Math.abs(Number(ctrl.mHeight || 0) - ctrl.__simoderLiveLastH) <= 1) {
            (0, scrui_utils_1.setCtrlHeight)(ctrl, ctrl.__simoderLiveBaseH);
        }
        delete ctrl.__simoderLiveBaseTop;
        delete ctrl.__simoderLiveLastTop;
        delete ctrl.__simoderLiveBaseH;
        delete ctrl.__simoderLiveLastH;
    }
    if (host) {
        host.__simoderLiveAdjusted = [];
        if (currentPhase === undefined) {
            host.__simoderHubControls = [];
        }
    }
}
function mountMissingLiveAliasOrTarget(host, doc, patches, finalizeControl, currentPhase, activeViews) {
    var s = (0, scrui_utils_1.getScrui)();
    var mgr = s && s.gUIManager;
    if (!mgr || !s.cControlBase || typeof s.cControlBase.Deserialize !== "function") {
        return;
    }
    var origDeserialize = s.cControlBase.Deserialize.__simoderOriginal || s.cControlBase.Deserialize;
    var findById = mgr.FindControlByID || mgr.FindControl;
    if (typeof findById !== "function") {
        return;
    }
    var groups = Object.create(null);
    var keys = [];
    for (var i = 0; i < patches.length; i += 1) {
        var p = patches[i];
        if (!p || !p.node || p.node.visible === false || !(0, scrui_target_1.isInsertOp)(p.op || "append")) {
            continue;
        }
        if (p.view && p.view !== "*" && p.view !== currentPhase && (!activeViews || activeViews.indexOf(p.view) === -1)) {
            continue;
        }
        var alias = (0, scrui_target_1.resolveSlotAlias)(p);
        var parsed = (0, scrui_target_1.parseTarget)(p.target);
        var anchor = null;
        var parent_1 = null;
        var isHub = false;
        if (alias && alias.containerControlId) {
            var col = findById.call(mgr, alias.containerControlId);
            if (col && (0, scrui_utils_1.isCtrlVisible)(col) && Array.isArray(col.mChildren)) {
                var btns = col.mChildren.filter(function (c) { return c && !(0, scrui_utils_1.isSimoderCtrl)(c) && (0, scrui_utils_1.isCtrlVisible)(c) && String((c.mRootElement && c.mRootElement.className) || "").indexOf("cButton") !== -1; });
                btns.sort(function (a, b) { return Number(a.mTop || 0) - Number(b.mTop || 0); });
                if (btns.length > 0) {
                    parent_1 = col;
                    anchor = btns[btns.length - 1];
                    isHub = true;
                }
            }
        }
        else {
            var tid = parsed && parsed.controlId !== null ? parsed.controlId : alias && alias.targetControlId ? alias.targetControlId : null;
            if (tid !== null) {
                var found = findById.call(mgr, tid);
                if (found && (0, scrui_utils_1.isCtrlVisible)(found) && found.mParentControl) {
                    anchor = found;
                    parent_1 = found.mParentControl;
                }
            }
        }
        if (!anchor || !parent_1) {
            continue;
        }
        var key = (isHub ? "hub:" : "live:") + String(anchor.mControlID || i);
        if (!groups[key]) {
            groups[key] = { anchor: anchor, parent: parent_1, alias: alias, isHub: isHub, items: [] };
            keys.push(key);
        }
        groups[key].items.push(p);
    }
    var mountedNow = Object.create(null);
    host.nativeLayoutControls = host.nativeLayoutControls || [];
    host.__simoderLiveAdjusted = host.__simoderLiveAdjusted || [];
    for (var k = 0; k < keys.length; k += 1) {
        var g = groups[keys[k]];
        var ordered = (0, scrui_target_1.orderPatches)(g.items, g.alias ? g.alias.defaultOp : "append");
        var visSiblings = (Array.isArray(g.parent.mChildren) ? g.parent.mChildren : []).filter(function (c) { return c && (0, scrui_utils_1.isCtrlVisible)(c) && !(0, scrui_utils_1.isSimoderCtrl)(c); });
        var visBoxes = [];
        for (var i = 0; i < visSiblings.length; i += 1) {
            var c = visSiblings[i];
            var cTop = typeof c.__simoderOrigTop === "number" ? c.__simoderOrigTop : Number(c.mTop || 0);
            visBoxes.push({ top: cTop, height: Number(c.mHeight || 30) });
        }
        var gap = (0, scrui_target_1.detectRowGap)(visBoxes, g.alias ? g.alias.rowGap : 6);
        var anchorH = Number(g.anchor.mHeight || 30);
        var anchorW = Number(g.anchor.mWidth || 168);
        var anchorTop = (0, scrui_utils_1.readTrackedBaseTop)(g.anchor, null);
        var cursor = anchorTop + anchorH + gap;
        var totalShift = 0;
        for (var i = 0; i < ordered.length; i += 1) {
            var p = ordered[i];
            var explicitSource = p.node && typeof p.node.source === "string" && p.node.source.length > 0 ? p.node.source : "";
            var raw = (explicitSource ? (0, scrui_target_1.resolveTemplateDefinition)(host, explicitSource) : null)
                || (g.alias ? (0, scrui_target_1.resolveTemplateDefinition)(host, g.alias.defaultLayoutRef) : null)
                || (p.node && p.node.value ? (0, scrui_target_1.resolveTemplateDefinition)(host, String(p.node.value)) : null);
            if (!raw) {
                continue;
            }
            (0, scrui_target_1.sanitizeTemplateDefinition)(raw);
            var w = typeof p.node.width === "number" && p.node.width > 0 ? p.node.width : Number(raw.width || anchorW);
            var h = typeof p.node.height === "number" && p.node.height > 0 ? p.node.height : Number(raw.height || anchorH);
            (0, scrui_target_1.applyTemplateOverrides)(raw, p, w, h, 9000 + i);
            raw.left = Number(g.anchor.mLeft || 0);
            raw.top = Math.round(cursor * 10) / 10;
            host.__simoderSuppressTreePatch = true;
            var ctrl = null;
            try {
                ctrl = origDeserialize.call(s.cControlBase, raw, g.parent);
            }
            finally {
                host.__simoderSuppressTreePatch = false;
            }
            if (ctrl) {
                if (typeof ctrl.SetPosition === "function") {
                    ctrl.SetPosition(raw.left, raw.top, w, h);
                }
                if (ctrl.mRootElement && ctrl.mRootElement.setAttribute) {
                    ctrl.mRootElement.setAttribute("data-simoder-patch", p.patchId);
                    ctrl.mRootElement.setAttribute("data-simoder-generation", String(p.ownerGeneration));
                }
                finalizeControl(host, doc, ctrl, p);
                host.nativeLayoutControls.push(ctrl);
                mountedNow[p.patchId] = true;
                if (g.isHub) {
                    host.__simoderHubControls = host.__simoderHubControls || [];
                    host.__simoderHubControls.push(ctrl);
                }
            }
            cursor += h + gap;
            totalShift += h + gap;
        }
        if (g.isHub) {
            alignHubControlsToVisibleSiblings(host);
        }
        else if (totalShift > 0) {
            var pKids = Array.isArray(g.parent.mChildren) ? g.parent.mChildren : [];
            for (var i = 0; i < pKids.length; i += 1) {
                var ch = pKids[i];
                if (ch && ch !== g.anchor && !(0, scrui_utils_1.isSimoderCtrl)(ch) && (0, scrui_utils_1.readTrackedBaseTop)(ch, null) > anchorTop + 1) {
                    var bt = (0, scrui_utils_1.readTrackedBaseTop)(ch, null);
                    ch.__simoderLiveBaseTop = bt;
                    (0, scrui_utils_1.setCtrlTop)(ch, Math.round((bt + totalShift) * 10) / 10);
                    ch.__simoderLiveLastTop = Number(ch.mTop);
                    host.__simoderLiveAdjusted.push(ch);
                }
            }
            var fill = g.parent.mParentControl;
            if (fill && Array.isArray(fill.mChildren)) {
                var maxMid = 0;
                var bottomCtrls = [];
                var pBaseTop = (0, scrui_utils_1.readTrackedBaseTop)(g.parent, null);
                for (var i = 0; i < fill.mChildren.length; i += 1) {
                    var ch = fill.mChildren[i];
                    if (!ch || ch === g.parent || (0, scrui_utils_1.containsCtrl)(g.parent, ch) || (0, scrui_utils_1.isSimoderCtrl)(ch)) {
                        continue;
                    }
                    if ((0, scrui_utils_1.isHeaderCtrl)(ch)) {
                        if (typeof ch.__simoderOrigTop === "number") {
                            (0, scrui_utils_1.setCtrlTop)(ch, ch.__simoderOrigTop);
                            delete ch.__simoderOrigTop;
                        }
                        continue;
                    }
                    var id = Number(ch.mControlID !== undefined ? ch.mControlID : ch.mID);
                    if (id === BTN_RESUME || id === BTN_EXIT_TO_MAIN_MENU || id === BTN_QUIT_SIMCITY || (0, scrui_utils_1.findChildById)(ch, BTN_RESUME)) {
                        bottomCtrls.push(ch);
                        continue;
                    }
                    var bt = (0, scrui_utils_1.readTrackedBaseTop)(ch, null);
                    if (bt > pBaseTop + 1) {
                        ch.__simoderLiveBaseTop = bt;
                        (0, scrui_utils_1.setCtrlTop)(ch, Math.round((bt + totalShift) * 10) / 10);
                        ch.__simoderLiveLastTop = Number(ch.mTop);
                        host.__simoderLiveAdjusted.push(ch);
                        if ((0, scrui_utils_1.isCtrlVisible)(ch)) {
                            maxMid = Math.max(maxMid, bt + totalShift + Number(ch.mHeight || 0));
                        }
                    }
                }
                var bottomShift = totalShift;
                for (var i = 0; i < bottomCtrls.length; i += 1) {
                    var bc = bottomCtrls[i];
                    var bt = (0, scrui_utils_1.readTrackedBaseTop)(bc, findAnimationRestProp(bc, fill, ["controlTop", "top"]));
                    if (maxMid > 0 && bt + bottomShift < maxMid + 6) {
                        bottomShift = maxMid + 43.5 - bt;
                    }
                    bc.__simoderLiveBaseTop = bt;
                    (0, scrui_utils_1.setCtrlTop)(bc, Math.round((bt + bottomShift) * 10) / 10);
                    bc.__simoderLiveLastTop = Number(bc.mTop);
                    host.__simoderLiveAdjusted.push(bc);
                }
                if (typeof fill.SetHeight === "function" && typeof fill.mHeight === "number") {
                    var bh = (0, scrui_utils_1.readTrackedBaseHeight)(fill, findAnimationRestProp(fill, fill, ["controlHeight", "height"]));
                    fill.__simoderLiveBaseH = bh;
                    (0, scrui_utils_1.setCtrlHeight)(fill, Math.round(bh + bottomShift));
                    fill.__simoderLiveLastH = Number(fill.mHeight);
                    host.__simoderLiveAdjusted.push(fill);
                }
            }
        }
    }
    if (host && Array.isArray(host.__simoderPendingPatches)) {
        host.__simoderPendingPatches = host.__simoderPendingPatches.filter(function (p) { return !mountedNow[p.patchId]; });
    }
}
  },
  "./reconciler/scrui-forms": function(exports, module, require) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderNativeDropdownNode = renderNativeDropdownNode;
exports.renderNativeSliderNode = renderNativeSliderNode;
exports.renderNativeCheckboxNode = renderNativeCheckboxNode;
exports.renderNativeProgressNode = renderNativeProgressNode;
var native_layout_registry_1 = require("./native-layout-registry");
var scrui_adapter_1 = require("../scrui-adapter");
/**
 * Native SimCity form controls (`SettingsDropdown.js` `cDropDown`, `SettingsSlider.js`,
 * `SettingsCheckbox.js`, `ProgressBar_horizontal.js`, and `cTextInput`) instantiated
 * directly via `window.scrui.cControlBase.Deserialize`.
 */
var cva_1 = require("../utils/cva");
var slider_drag_1 = require("../utils/slider-drag");
function stripLocaleStringsDeep(node) {
    if (!node || typeof node !== "object") {
        return;
    }
    delete node.localeString;
    delete node.tooltipLocaleString;
    delete node.placeholderLocaleString;
    var kids = node.children || [];
    for (var i = 0; i < kids.length; i += 1) {
        stripLocaleStringsDeep(kids[i]);
    }
}
function zeroControlIdsDeep(node, keepIds) {
    if (!node || typeof node !== "object") {
        return;
    }
    if (typeof node.controlID === "number" && !keepIds[node.controlID]) {
        node.controlID = 0;
    }
    var kids = node.children || [];
    for (var i = 0; i < kids.length; i += 1) {
        zeroControlIdsDeep(kids[i], keepIds);
    }
}
function getScruiRoot() {
    var scrui = typeof window !== "undefined" ? window.scrui : null;
    var mgr = scrui && scrui.gUIManager;
    var parent = mgr && typeof mgr.GetRootWindow === "function" ? mgr.GetRootWindow() : null;
    if (!scrui || !parent || !scrui.cControlBase || typeof scrui.cControlBase.Deserialize !== "function") {
        return null;
    }
    return { scrui: scrui, parent: parent };
}
function registerTrackedControl(host, doc, control, w, h, className, sourceRef) {
    host.nativeLayoutControls = host.nativeLayoutControls || [];
    host.nativeLayoutControls.push(control);
    var wrap = doc.createElement("div");
    wrap.className = (0, cva_1.cx)("simoder-native-control", className);
    if (wrap.style) {
        wrap.style.position = "relative";
        wrap.style.display = "block";
        wrap.style.width = Math.round(w) + "px";
        wrap.style.height = Math.round(h) + "px";
        wrap.style.pointerEvents = "none";
    }
    if (control.mRootElement) {
        if (sourceRef && control.mRootElement.setAttribute) {
            control.mRootElement.setAttribute("data-simoder-source", sourceRef);
        }
        if (control.mRootElement.style) {
            control.mRootElement.style.pointerEvents = "auto";
            control.mRootElement.style.left = "0px";
            control.mRootElement.style.top = "0px";
        }
    }
    wrap.appendChild(control.mRootElement);
    wrap.__nativeControl = control;
    control.__simoderModalWrapper = wrap;
    return wrap;
}
function renderUnavailable(doc, label, ref) {
    var diag = doc.createElement("div");
    diag.className = "simoder-text-muted Body_10_LT_Vmid_Grey";
    diag.textContent = label + " unavailable (" + (ref || "missing source") + ")";
    return diag;
}
/** Render SimCity's `Layouts/GlobalUI/SettingsDropdown.js` (`scrui.cDropDown`, control `241695798`). */
function renderNativeDropdownNode(host, doc, patchId, node, pushEvent) {
    var sourceRef = String(node.source || "Layouts/GlobalUI/SettingsDropdown.js");
    var rawTree = host && host.gameLayouts ? host.gameLayouts[sourceRef] : null;
    var rt = getScruiRoot();
    var opts = Array.isArray(node.options) ? node.options : [];
    if (rt && rawTree) {
        var clone = (0, native_layout_registry_1.cloneMountLayout)(host, rt.scrui.gUIManager, rawTree);
        stripLocaleStringsDeep(clone);
        var hasLabel = typeof node.label === "string" && node.label.length > 0;
        var boxW = typeof node.width === "number" && node.width >= 100 ? Math.round(node.width) : 220;
        var ddSource = clone;
        if (clone.type !== "cDropDown") {
            var findHolder_1 = function (n) {
                if (!n || typeof n !== "object") {
                    return null;
                }
                if (n.controlID === 241696283) {
                    return n;
                }
                var ch = n.children || [];
                for (var i = 0; i < ch.length; i += 1) {
                    var f = findHolder_1(ch[i]);
                    if (f) {
                        return f;
                    }
                }
                return null;
            };
            var holder = findHolder_1(clone);
            if (holder && Array.isArray(holder.children)) {
                holder.left = 0;
                holder.top = 0;
                holder.horizontalPinType = 0;
                holder.width = boxW;
                holder.height = 28;
                var kept = [];
                for (var ci = 0; ci < holder.children.length; ci += 1) {
                    var ch = holder.children[ci];
                    if (!ch || ch.controlID === 241695679) {
                        continue;
                    }
                    if (ch.controlID === 241695798 || ch.type === "cDropDown") {
                        ch.left = 0;
                        ch.top = 1;
                        ch.width = boxW;
                        ch.horizontalPinType = 2;
                        if (Array.isArray(ch.children) && ch.children[0]) {
                            ch.children[0].width = Math.max(40, boxW - 28);
                            ch.children[0].horizontalPinType = 2;
                        }
                    }
                    else if (ch.instanceID === 6) {
                        ch.left = Math.max(20, boxW - 26);
                        ch.top = 6;
                        ch.horizontalPinType = 1;
                    }
                    kept.push(ch);
                }
                holder.children = kept;
                ddSource = holder;
            }
        }
        zeroControlIdsDeep(ddSource, { 241695679: true, 241695798: true, 246636721: true });
        ddSource.left = 0;
        ddSource.top = 0;
        ddSource.width = boxW;
        var control = (0, native_layout_registry_1.deserializeGameControl)(rt.scrui, ddSource, rt.parent, sourceRef);
        if (control && control.mRootElement) {
            var ddCtrl_1 = control.mType === "cDropDown" || typeof control.SetItemData === "function"
                ? control
                : (typeof control.FindControlByID === "function" ? control.FindControlByID(241695798) : null);
            var totalW = boxW;
            var totalH = ddSource.height || 28;
            control.SetPosition(0, 0, totalW, totalH);
            if (ddCtrl_1 && typeof ddCtrl_1.SetItemData === "function") {
                var itemLabels = [];
                var selIdx = 0;
                var curVal = node.value !== undefined && node.value !== null ? String(node.value) : "";
                for (var i = 0; i < opts.length; i += 1) {
                    itemLabels.push(String(opts[i].label || opts[i].value || ""));
                    if (String(opts[i].value) === curVal) {
                        selIdx = i;
                    }
                }
                ddCtrl_1.SetItemData(itemLabels);
                if (typeof ddCtrl_1.SetEnabled === "function") {
                    ddCtrl_1.SetEnabled(node.disabled !== true);
                }
                if (itemLabels.length > 0 && typeof ddCtrl_1.SetSelectedIndex === "function") {
                    ddCtrl_1.SetSelectedIndex(selIdx);
                }
                var choiceText = typeof ddCtrl_1.FindControlByID === "function" ? ddCtrl_1.FindControlByID(246636721) : null;
                if (choiceText && typeof choiceText.SetText === "function" && itemLabels[selIdx] !== undefined) {
                    choiceText.SetText(itemLabels[selIdx]);
                }
                var suppressInit_1 = false;
                var origSetSel_1 = ddCtrl_1.SetSelectedIndex;
                ddCtrl_1.SetSelectedIndex = function (idx) {
                    origSetSel_1.call(ddCtrl_1, idx);
                    if (!suppressInit_1 && opts[idx]) {
                        pushEvent(host, patchId, node.action || "change", node.id, String(opts[idx].value));
                    }
                };
                suppressInit_1 = true;
                if (itemLabels.length > 0) {
                    ddCtrl_1.SetSelectedIndex(selIdx);
                }
                suppressInit_1 = false;
                ddCtrl_1.mRootElement.style.pointerEvents = "auto";
                ddCtrl_1.mRootElement.style.cursor = "pointer";
                ddCtrl_1.mRootElement.onclick = function (ev) {
                    if (ev && ev.stopPropagation) {
                        ev.stopPropagation();
                    }
                    if (node.disabled === true) {
                        return;
                    }
                    if (typeof ddCtrl_1.Private_OnClick === "function") {
                        ddCtrl_1.Private_OnClick();
                    }
                };
            }
            var wrap = registerTrackedControl(host, doc, control, totalW, totalH, node.className, sourceRef);
            if (wrap.style) {
                wrap.style.maxWidth = "100%";
                if (!hasLabel) {
                    wrap.style.display = "inline-block";
                    wrap.style.verticalAlign = "middle";
                }
            }
            if (hasLabel) {
                var outer = doc.createElement("div");
                outer.className = "simoder-field";
                if (outer.style) {
                    outer.style.maxWidth = "100%";
                }
                var lbl = doc.createElement("div");
                lbl.className = "simoder-field-label achievementModuleTitle";
                lbl.textContent = String(node.label);
                outer.appendChild(lbl);
                outer.appendChild(wrap);
                return outer;
            }
            return wrap;
        }
    }
    return renderUnavailable(doc, "Dropdown", sourceRef);
}
/** Render SimCity's `Layouts/GlobalUI/SettingsSlider.js` (`242839779` bar + `242839808` knob). */
function findParentWithControlId(node, targetId) {
    if (!node || typeof node !== "object" || !Array.isArray(node.children)) {
        return null;
    }
    for (var i = 0; i < node.children.length; i += 1) {
        var ch = node.children[i];
        if (ch && Number(ch.controlID) === targetId) {
            return node;
        }
        var found = findParentWithControlId(ch, targetId);
        if (found) {
            return found;
        }
    }
    return null;
}
/** @summary Mount the original game slider (`Layouts/GlobalUI/SettingsSlider.js`) and connect drag + keyboard control. */
function renderNativeSliderNode(host, doc, patchId, node, pushEvent) {
    var sourceRef = String(node.source || "Layouts/GlobalUI/SettingsSlider.js");
    var rawTree = host && host.gameLayouts ? host.gameLayouts[sourceRef] : null;
    var rt = getScruiRoot();
    var isDisabled = node.disabled === true;
    var min = typeof node.min === "number" ? node.min : 0;
    var max = typeof node.max === "number" && node.max > min ? node.max : min + 100;
    var step = typeof node.step === "number" && node.step > 0 ? node.step : 1;
    var currentVal = Number(node.value !== undefined && node.value !== null ? node.value : min);
    if (isNaN(currentVal)) {
        currentVal = min;
    }
    currentVal = Math.max(min, Math.min(max, currentVal));
    if (rt && rawTree) {
        var clone = (0, native_layout_registry_1.cloneMountLayout)(host, rt.scrui.gUIManager, rawTree);
        stripLocaleStringsDeep(clone);
        var sliderHolder = findParentWithControlId(clone, 242839779) || clone;
        var barNode = findLayoutNodeById(sliderHolder, 242839779);
        var knobNode = findLayoutNodeById(sliderHolder, 242839808);
        if (Array.isArray(sliderHolder.children) && barNode && knobNode) {
            sliderHolder.children = [barNode, knobNode];
        }
        zeroControlIdsDeep(sliderHolder, { 242839779: true, 242839808: true });
        var trackW_1 = typeof node.width === "number" && node.width >= 60 ? Math.round(node.width) : 195;
        var origBarW = barNode && typeof barNode.width === "number" && barNode.width > 20 ? barNode.width : trackW_1;
        var origBarH = barNode && typeof barNode.height === "number" && barNode.height > 2 ? barNode.height : 11;
        var origKnobW = knobNode && typeof knobNode.width === "number" && knobNode.width > 4 ? knobNode.width : 27;
        var origKnobH = knobNode && typeof knobNode.height === "number" && knobNode.height > 4 ? knobNode.height : 27;
        var wrapH = Math.max(30, origKnobH + 2);
        var barTop = Math.round((wrapH - origBarH) / 2);
        var knobTop_1 = Math.round((wrapH - origKnobH) / 2);
        sliderHolder.left = 0;
        sliderHolder.top = 0;
        sliderHolder.width = origBarW;
        sliderHolder.height = wrapH;
        sliderHolder.horizontalPinType = 0;
        sliderHolder.verticalPinType = 0;
        if (barNode) {
            barNode.left = 0;
            barNode.top = barTop;
            barNode.width = origBarW;
            barNode.height = origBarH;
            barNode.horizontalPinType = 2;
            barNode.verticalPinType = 0;
        }
        if (knobNode) {
            knobNode.left = 0;
            knobNode.top = knobTop_1;
            knobNode.width = origKnobW;
            knobNode.height = origKnobH;
            knobNode.horizontalPinType = 0;
            knobNode.verticalPinType = 0;
        }
        var control_1 = (0, native_layout_registry_1.deserializeGameControl)(rt.scrui, sliderHolder, rt.parent, sourceRef);
        if (control_1 && control_1.mRootElement) {
            control_1.SetPosition(0, 0, trackW_1, wrapH);
            var barCtrl_1 = typeof control_1.FindControlByID === "function" ? control_1.FindControlByID(242839779) : null;
            var knobCtrl_1 = typeof control_1.FindControlByID === "function" ? control_1.FindControlByID(242839808) : null;
            if (barCtrl_1 && typeof barCtrl_1.SetPosition === "function") {
                barCtrl_1.SetPosition(0, barTop, trackW_1, origBarH);
            }
            if (control_1.mRootElement.style) {
                control_1.mRootElement.style.left = "0px";
                control_1.mRootElement.style.top = "0px";
                control_1.mRootElement.style.width = trackW_1 + "px";
                control_1.mRootElement.style.height = wrapH + "px";
            }
            if (barCtrl_1 && barCtrl_1.mRootElement && barCtrl_1.mRootElement.style) {
                barCtrl_1.mRootElement.style.left = "0px";
                barCtrl_1.mRootElement.style.top = barTop + "px";
                barCtrl_1.mRootElement.style.width = trackW_1 + "px";
            }
            var knobW_1 = knobCtrl_1 && typeof knobCtrl_1.mWidth === "number" && knobCtrl_1.mWidth > 4 ? knobCtrl_1.mWidth : origKnobW;
            var knobH_1 = knobCtrl_1 && typeof knobCtrl_1.mHeight === "number" && knobCtrl_1.mHeight > 4 ? knobCtrl_1.mHeight : origKnobH;
            var outer = doc.createElement("div");
            outer.className = (0, cva_1.cx)("simoder-field", node.className);
            if (outer.style) {
                outer.style.maxWidth = "100%";
                outer.style.textAlign = "left";
            }
            var labelEl_1 = null;
            if (node.label) {
                labelEl_1 = doc.createElement("div");
                labelEl_1.className = "simoder-field-label achievementModuleTitle";
                labelEl_1.textContent = String(node.label) + ": " + String(currentVal);
                outer.appendChild(labelEl_1);
            }
            var wrap_1 = registerTrackedControl(host, doc, control_1, trackW_1, wrapH, undefined, sourceRef);
            if (wrap_1.style) {
                wrap_1.style.pointerEvents = "auto";
                wrap_1.style.cursor = isDisabled ? "default" : "pointer";
            }
            control_1.mRootElement.style.pointerEvents = "auto";
            control_1.mRootElement.style.cursor = isDisabled ? "default" : "pointer";
            if (wrap_1.setAttribute) {
                wrap_1.setAttribute("role", "slider");
                wrap_1.setAttribute("aria-valuemin", String(min));
                wrap_1.setAttribute("aria-valuemax", String(max));
                wrap_1.setAttribute("aria-valuenow", String(currentVal));
                wrap_1.setAttribute("tabindex", isDisabled ? "-1" : "0");
            }
            if (typeof (knobCtrl_1 === null || knobCtrl_1 === void 0 ? void 0 : knobCtrl_1.SetEnabled) === "function") {
                knobCtrl_1.SetEnabled(!isDisabled);
            }
            (0, slider_drag_1.attachLiveSliderBehavior)({
                host: host,
                doc: doc,
                patchId: patchId,
                sliderId: node.id || "slider",
                action: node.action || "change",
                min: min,
                max: max,
                step: step,
                initialValue: currentVal,
                disabled: isDisabled,
                fallbackTrackWidth: trackW_1,
                fallbackKnobWidth: knobW_1,
                interactiveEl: wrap_1,
                getTrackRect: function () {
                    var measureEl = (barCtrl_1 && barCtrl_1.mRootElement) || control_1.mRootElement || wrap_1;
                    return typeof measureEl.getBoundingClientRect === "function"
                        ? measureEl.getBoundingClientRect()
                        : { left: 0, width: trackW_1 };
                },
                getKnobWidth: function () {
                    var knobRect = knobCtrl_1 && knobCtrl_1.mRootElement && typeof knobCtrl_1.mRootElement.getBoundingClientRect === "function"
                        ? knobCtrl_1.mRootElement.getBoundingClientRect()
                        : null;
                    return knobRect ? knobRect.width : knobW_1;
                },
                syncVisual: function (val) {
                    var ratio = max > min ? Math.max(0, Math.min(1, (val - min) / (max - min))) : 0;
                    var knobX = Math.round(ratio * Math.max(1, trackW_1 - knobW_1));
                    if (knobCtrl_1 && typeof knobCtrl_1.SetPosition === "function") {
                        knobCtrl_1.SetPosition(knobX, knobTop_1, knobW_1, knobH_1);
                    }
                    if (knobCtrl_1 && knobCtrl_1.mRootElement && knobCtrl_1.mRootElement.style) {
                        knobCtrl_1.mRootElement.style.left = knobX + "px";
                        knobCtrl_1.mRootElement.style.top = knobTop_1 + "px";
                    }
                    if (labelEl_1) {
                        labelEl_1.textContent = String(node.label) + ": " + String(val);
                    }
                    if (wrap_1.setAttribute) {
                        wrap_1.setAttribute("aria-valuenow", String(val));
                    }
                },
                pushEvent: pushEvent,
            });
            outer.appendChild(wrap_1);
            return outer;
        }
    }
    return (0, native_layout_registry_1.nativeControlUnavailable)(doc, node.id, sourceRef, !rawTree ? "resource missing" : (!rt ? "scrui runtime unavailable" : "scrui mount failed"));
}
function findLayoutNodeById(node, targetId) {
    if (!node || typeof node !== "object") {
        return null;
    }
    if (Number(node.controlID) === targetId || Number(node.id) === targetId) {
        return node;
    }
    var kids = Array.isArray(node.children) ? node.children : [];
    for (var i = 0; i < kids.length; i += 1) {
        var found = findLayoutNodeById(kids[i], targetId);
        if (found) {
            return found;
        }
    }
    return null;
}
/** @summary Mount the original game checkbox and connect its activation. */
function renderNativeCheckboxNode(host, doc, patchId, node, pushEvent) {
    var sourceRef = String(node.source || "Layouts/GlobalUI/SettingsCheckbox.js");
    var rawTree = host && host.gameLayouts ? host.gameLayouts[sourceRef] : null;
    var rt = getScruiRoot();
    var isChecked = node.checked === true;
    var isDisabled = node.disabled === true;
    if (rt && rawTree) {
        var clone = (0, native_layout_registry_1.cloneMountLayout)(host, rt.scrui.gUIManager, rawTree);
        stripLocaleStringsDeep(clone);
        var cbTree = findLayoutNodeById(clone, 242995460) || clone;
        zeroControlIdsDeep(cbTree, { 242995460: true });
        cbTree.left = 0;
        cbTree.top = 0;
        cbTree.width = 25;
        cbTree.height = 25;
        delete cbTree.horizontalPinType;
        delete cbTree.verticalPinType;
        var control = (0, native_layout_registry_1.deserializeGameControl)(rt.scrui, cbTree, rt.parent);
        if (control && control.mRootElement) {
            if (typeof control.SetPosition === "function") {
                control.SetPosition(0, 0, 25, 25);
            }
            var cbCtrl_1 = typeof control.FindControlByID === "function"
                ? (control.FindControlByID(242995460) || control)
                : control;
            if (typeof cbCtrl_1.SetEnabled === "function") {
                cbCtrl_1.SetEnabled(!isDisabled);
            }
            if (typeof cbCtrl_1.SetSelected === "function") {
                cbCtrl_1.SetSelected(isChecked);
            }
            var outer = doc.createElement("div");
            outer.className = "simoder-field simoder-checkbox-row" + (node.className ? " " + String(node.className) : "");
            if (outer.style) {
                if (typeof node.width === "number" && node.width > 60) {
                    outer.style.width = node.width + "px";
                }
                outer.style.maxWidth = "100%";
                outer.style.cursor = isDisabled ? "default" : "pointer";
            }
            var labelText = String(node.label || "");
            var lblSpan = doc.createElement("span");
            lblSpan.className = "simoder-checkbox-label achievementModuleTitle";
            lblSpan.textContent = labelText;
            outer.appendChild(lblSpan);
            var cbWrap = registerTrackedControl(host, doc, control, 25, 25, undefined, sourceRef);
            if (cbWrap.style) {
                cbWrap.style.position = labelText ? "absolute" : "relative";
                if (labelText) {
                    cbWrap.style.right = "4px";
                    cbWrap.style.top = "50%";
                    cbWrap.style.marginTop = "-12px";
                }
                cbWrap.style.display = "inline-block";
                cbWrap.style.width = "25px";
                cbWrap.style.height = "25px";
            }
            var toggle = function (ev) {
                if (ev && ev.stopPropagation) {
                    ev.stopPropagation();
                }
                if (isDisabled) {
                    return;
                }
                isChecked = !isChecked;
                (0, scrui_adapter_1.playSoundById)("play_clickd");
                if (typeof cbCtrl_1.SetSelected === "function") {
                    cbCtrl_1.SetSelected(isChecked);
                }
                pushEvent(host, patchId, node.action || "change", node.id, String(isChecked));
            };
            control.mRootElement.style.pointerEvents = "auto";
            control.mRootElement.style.cursor = isDisabled ? "default" : "pointer";
            control.mRootElement.onclick = toggle;
            outer.onclick = toggle;
            outer.appendChild(cbWrap);
            return outer;
        }
    }
    return renderUnavailable(doc, "Checkbox", sourceRef);
}
/** Render SimCity's `Layouts/Region/ProgressBar_horizontal.js` (`242323479` fill bar). */
function renderNativeProgressNode(host, doc, node) {
    var sourceRef = String(node.source || "Layouts/Region/ProgressBar_horizontal.js");
    var rawTree = host && host.gameLayouts ? host.gameLayouts[sourceRef] : null;
    var rt = getScruiRoot();
    // @summary Indeterminate shows no percentage and keeps the fill empty (never fabricate accuracy).
    var indeterminate = node.indeterminate === true;
    var pMin = typeof node.min === "number" ? node.min : 0;
    var pMax = typeof node.max === "number" && node.max > pMin ? node.max : pMin + 100;
    var pCur = Number(node.value !== undefined && node.value !== null ? node.value : pMin);
    if (isNaN(pCur)) {
        pCur = pMin;
    }
    var ratio = indeterminate ? 0 : Math.max(0, Math.min(1, (pCur - pMin) / (pMax - pMin)));
    var pct = Math.round(ratio * 100);
    var outer = doc.createElement("div");
    outer.className = (0, cva_1.cx)("simoder-field", node.className, indeterminate ? "simoder-progress-indeterminate" : undefined);
    if (node.label) {
        var lbl = doc.createElement("div");
        lbl.className = "simoder-field-label achievementModuleTitle";
        lbl.textContent = indeterminate ? String(node.label) : String(node.label) + " (" + pct + "%)";
        outer.appendChild(lbl);
    }
    if (rt && rawTree) {
        var clone = (0, native_layout_registry_1.cloneMountLayout)(host, rt.scrui.gUIManager, rawTree);
        stripLocaleStringsDeep(clone);
        zeroControlIdsDeep(clone, { 242323479: true });
        clone.left = 0;
        clone.top = 0;
        var barW = typeof node.width === "number" && node.width > 60 ? node.width : 260;
        var barH = typeof node.height === "number" && node.height >= 6 ? Math.round(node.height) : 20;
        var innerH = Math.max(6, Math.round(barH * 0.75));
        clone.width = barW;
        clone.height = barH;
        var control = (0, native_layout_registry_1.deserializeGameControl)(rt.scrui, clone, rt.parent);
        if (control && control.mRootElement) {
            control.SetPosition(0, 0, barW, barH);
            if (control.mChildren && control.mChildren[0] && typeof control.mChildren[0].SetPosition === "function") {
                control.mChildren[0].SetPosition(0, 0, barW, innerH);
            }
            var fillCtrl = typeof control.FindControlByID === "function" ? control.FindControlByID(242323479) : null;
            if (fillCtrl && typeof fillCtrl.SetPosition === "function") {
                fillCtrl.SetPosition(0, 0, Math.max(0, Math.round(barW * ratio)), innerH);
            }
            outer.appendChild(registerTrackedControl(host, doc, control, barW, barH, undefined, sourceRef));
            return outer;
        }
    }
    outer.appendChild(renderUnavailable(doc, "ProgressBar", sourceRef));
    return outer;
}
  },
  "./reconciler/scrui-layout": function(exports, module, require) {
"use strict";
/**
 * SimCity `.layout` (`UiNodeKind::GameLayout`) & native `window.scrui.cControlBase.Deserialize`
 * renderer.
 * Strict ES5 compatible.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.applySafeNodeStyle = applySafeNodeStyle;
exports.attachButtonOverlays = attachButtonOverlays;
exports.renderGameLayoutNode = renderGameLayoutNode;
var native_layout_registry_1 = require("./native-layout-registry");
var cva_1 = require("../utils/cva");
function stripLocaleRefsDeep(node) {
    if (!node || typeof node !== "object") {
        return;
    }
    delete node.localeString;
    delete node.tooltipLocaleString;
    delete node.placeholderLocaleString;
    var kids = node.children || [];
    for (var i = 0; i < kids.length; i += 1) {
        stripLocaleRefsDeep(kids[i]);
    }
}
function measureTextWidthPx(doc, text) {
    if (!text) {
        return 0;
    }
    try {
        var canvas = doc.createElement("canvas");
        var ctx2d = canvas && canvas.getContext && canvas.getContext("2d");
        if (ctx2d) {
            ctx2d.font = "bold 12px EAAGSimCityStdBk, Arial, Helvetica, sans-serif";
            return Math.ceil(ctx2d.measureText(text).width);
        }
    }
    catch (_e) { }
    return Math.ceil(text.length * 7.5);
}
function applySafeNodeStyle(el, rawStyle, textControls) {
    if (!el || !el.style || !rawStyle || typeof rawStyle !== "object") {
        return;
    }
    var textProps = {
        color: true,
        fontSize: true,
        fontWeight: true,
        fontFamily: true,
        fontStyle: true,
        letterSpacing: true,
        textTransform: true,
        textAlign: true,
    };
    var keys = Object.keys(rawStyle);
    for (var i = 0; i < keys.length && i < 32; i += 1) {
        var key = keys[i];
        if (!/^[A-Za-z][A-Za-z0-9-]{0,63}$/.test(key)) {
            continue;
        }
        if (key === "position" || key === "left" || key === "top" || key === "right" || key === "bottom") {
            continue;
        }
        var val = rawStyle[key];
        if (val === undefined || val === null) {
            continue;
        }
        var str = typeof val === "number" ? String(val) + "px" : String(val);
        if (!str || str.length > 128 || /[;{}<>]/.test(str) || /url\(|expression\(|javascript:|@import/i.test(str)) {
            continue;
        }
        var cssProp = String(key).replace(/([A-Z])/g, function (_m, ch) {
            return "-" + ch.toLowerCase();
        });
        if (typeof el.style.setProperty === "function") {
            el.style.setProperty(cssProp, str, "");
        }
        else {
            el.style[key] = str;
        }
        if (textProps[key]) {
            for (var ti = 0; ti < textControls.length; ti += 1) {
                var txtEl = textControls[ti] && textControls[ti].mTextElement;
                if (!txtEl || !txtEl.style) {
                    continue;
                }
                if (typeof txtEl.style.setProperty === "function") {
                    txtEl.style.setProperty(cssProp, str, "");
                }
                else {
                    txtEl.style[key] = str;
                }
            }
        }
    }
}
function attachButtonOverlays(doc, rootEl, outerNode) {
    if (!rootEl || typeof rootEl.appendChild !== "function") {
        return;
    }
    if (outerNode.badge) {
        var badgeEl = doc.createElement("span");
        badgeEl.className = "simoder-badge";
        badgeEl.textContent = String(outerNode.badge);
        if (badgeEl.style) {
            badgeEl.style.position = "absolute";
            badgeEl.style.top = "2px";
            badgeEl.style.right = "12px";
            badgeEl.style.zIndex = "5";
            badgeEl.style.pointerEvents = "none";
        }
        rootEl.appendChild(badgeEl);
    }
    if (Array.isArray(outerNode.children) && typeof outerNode.__nativeRenderChild === "function") {
        for (var i = 0; i < outerNode.children.length; i += 1) {
            var childEl = outerNode.__nativeRenderChild(outerNode.children[i]);
            if (!childEl) {
                continue;
            }
            if (childEl.style) {
                childEl.style.pointerEvents = "none";
                if (!childEl.style.position) {
                    childEl.style.position = "absolute";
                }
                if (!childEl.style.top && !childEl.style.bottom) {
                    childEl.style.top = "3px";
                }
                if (!childEl.style.right && !childEl.style.left) {
                    childEl.style.right = "8px";
                }
                if (!childEl.style.zIndex) {
                    childEl.style.zIndex = "6";
                }
            }
            rootEl.appendChild(childEl);
        }
    }
}
/**
 * Render a declarative SimCity `.layout` (`UiNodeKind::GameLayout`) inside `outerNode`
 * using `window.scrui.cControlBase.Deserialize`.
 */
function renderGameLayoutNode(host, doc, patchId, outerNode, pushEvent) {
    var layoutRef = String((outerNode && outerNode.value) || "");
    var rawTree = outerNode.__nativeRawTree || (host && host.gameLayouts ? host.gameLayouts[layoutRef] : null);
    if (rawTree) {
        var scrui = typeof window !== "undefined" ? window.scrui : null;
        var mgr = scrui && scrui.gUIManager;
        var anchorTarget = outerNode.anchor && mgr && mgr.FindControlByID && mgr.FindControlByID(outerNode.anchor.target);
        var anchor = anchorTarget ? outerNode.anchor : null;
        var parent_1 = outerNode.__nativeParentCtrl || (anchorTarget && anchorTarget.mParentControl) || (mgr && mgr.GetRootWindow && mgr.GetRootWindow());
        if (parent_1 && scrui.cControlBase && typeof scrui.cControlBase.Deserialize === "function") {
            var source = (0, native_layout_registry_1.cloneMountLayout)(host, mgr, rawTree);
            if ((outerNode.label !== undefined && outerNode.label !== null)
                || (outerNode.tooltip !== undefined && outerNode.tooltip !== null)
                || (typeof window !== "undefined" && !("Client" in window))) {
                stripLocaleRefsDeep(source);
            }
            source.controlID = 0;
            var isTreeRow = outerNode.nativeTreeFolder === true || outerNode.nativeTreeItem === true;
            if (isTreeRow && Array.isArray(source.children)) {
                var keptKids = [];
                for (var ci = 0; ci < source.children.length; ci += 1) {
                    var ch = source.children[ci];
                    if (!ch) {
                        continue;
                    }
                    if (ch.type === "cButton" || ch.desiredOpacity === 0) {
                        continue;
                    }
                    keptKids.push(ch);
                }
                source.children = keptKids;
            }
            if (outerNode.nativeTab || isTreeRow) {
                source.buttonType = 1;
            }
            var fullLabel = String(outerNode.label || "") + (outerNode.badge ? " (" + outerNode.badge + ")" : "");
            var srcW = source.width || 120;
            var srcH = source.height || 28;
            var rowH = isTreeRow && outerNode.height > 0 ? outerNode.height : srcH;
            var targetWidth = outerNode.width > 0 ? outerNode.width : srcW;
            if (!outerNode.nativeTab && !isTreeRow && !outerNode.nativeDecor && !outerNode.nativeInput && outerNode.width === undefined && fullLabel) {
                var estW = measureTextWidthPx(doc, fullLabel.toUpperCase()) + 32;
                if (estW > targetWidth) {
                    targetWidth = estW;
                }
            }
            var scale = !isTreeRow && outerNode.height > 0 && srcH > 0 ? outerNode.height / srcH : 1;
            var renderWidth = outerNode.width > 0 ? targetWidth : targetWidth * scale;
            targetWidth = renderWidth / scale;
            var control_1 = (0, native_layout_registry_1.deserializeGameControl)(scrui, source, parent_1, layoutRef);
            if (control_1 && control_1.mRootElement) {
                if (control_1.mRootElement.setAttribute && layoutRef) {
                    control_1.mRootElement.setAttribute("data-simoder-source", layoutRef);
                }
                if (outerNode.className && typeof control_1.GetClassName === "function") {
                    var instanceClasses_1 = String(outerNode.className).replace(/[^A-Za-z0-9 _-]/g, "").slice(0, 256);
                    var nativeClassName_1 = control_1.GetClassName;
                    control_1.GetClassName = function () { return (0, cva_1.cx)(nativeClassName_1.apply(this, arguments), instanceClasses_1); };
                    control_1.mRootElement.className = control_1.GetClassName();
                }
                control_1.SetPosition(0, 0, targetWidth, rowH);
                if (scale !== 1 && typeof control_1.SetScale === "function") {
                    control_1.mRootElement.style.webkitTransformOrigin = "0 0";
                    control_1.SetScale(scale);
                }
                var textControls = [];
                var kids = control_1.mChildren || [];
                for (var i = 0; i < kids.length; i += 1) {
                    if (kids[i] && typeof kids[i].SetText === "function") {
                        textControls.push(kids[i]);
                    }
                }
                var treeLeftPad = (outerNode.nativeTreeFolder || outerNode.hasExpander) ? 24 : 11;
                if (textControls.length === 0 && fullLabel.length > 0 && typeof scrui.cText === "function" && !outerNode.nativeDecor && !outerNode.nativeInput) {
                    var leftPad = isTreeRow ? treeLeftPad : 8;
                    var createdTxt = new scrui.cText(0, leftPad, Math.max(0, Math.round((rowH - 16) / 2)), Math.max(40, srcW - leftPad - 8), 16, control_1);
                    if (typeof createdTxt.SetIgnoreMouse === "function") {
                        createdTxt.SetIgnoreMouse(true);
                    }
                    if (typeof createdTxt.SetTextWrap === "function") {
                        createdTxt.SetTextWrap(false);
                    }
                    if (typeof createdTxt.SetTextOverflowEllipsis === "function") {
                        createdTxt.SetTextOverflowEllipsis(true);
                    }
                    if (typeof createdTxt.SetTextStyle === "function") {
                        createdTxt.SetTextStyle(outerNode.nativeTreeFolder ? "Header_12_Left_Upper" : (isTreeRow ? "Body_Bold_14_Left" : "Head_12_Cr_Vmid_UC"));
                    }
                    textControls.push(createdTxt);
                }
                var text_1 = textControls[0];
                if (text_1 && (outerNode.label !== undefined && outerNode.label !== null || outerNode.badge || outerNode.nativeTab || isTreeRow)) {
                    for (var i = 0; i < textControls.length; i += 1) {
                        textControls[i].SetText(fullLabel);
                        if (outerNode.nativeTab && textControls.length === 2 && typeof textControls[i].SetVisibility === "function") {
                            textControls[i].SetVisibility(outerNode.selected ? i === 0 : i === 1);
                        }
                    }
                    if (isTreeRow) {
                        for (var i = 0; i < textControls.length; i += 1) {
                            var tc = textControls[i];
                            if (typeof tc.SetIgnoreMouse === "function") {
                                tc.SetIgnoreMouse(true);
                            }
                            if (typeof tc.SetTextWrap === "function") {
                                tc.SetTextWrap(false);
                            }
                            if (typeof tc.SetTextOverflowEllipsis === "function") {
                                tc.SetTextOverflowEllipsis(true);
                            }
                            if (typeof tc.SetTextStyle === "function") {
                                tc.SetTextStyle(outerNode.nativeTreeFolder ? "Header_12_Left_Upper" : "Body_Bold_14_Left");
                            }
                            if (typeof tc.SetTextColor === "function") {
                                tc.SetTextColor(outerNode.selected ? "rgb(255, 255, 255)" : (outerNode.nativeTreeFolder ? "rgb(38, 94, 148)" : "rgb(45, 72, 98)"));
                            }
                            if (typeof tc.SetPosition === "function") {
                                tc.SetPosition(treeLeftPad, Math.max(0, Math.round((rowH - 16) / 2)), Math.max(40, srcW - treeLeftPad - 8), 16);
                            }
                            if (typeof tc.SetPinning === "function" && scrui.cControlBase) {
                                tc.SetPinning(scrui.cControlBase.kPinStretch || 2, scrui.cControlBase.kPinLeft || 0);
                            }
                            if (tc.mTextElement && tc.mTextElement.style) {
                                tc.mTextElement.style.textAlign = "left";
                                tc.mTextElement.style.lineHeight = "16px";
                                tc.mTextElement.style.whiteSpace = "nowrap";
                                tc.mTextElement.style.overflow = "hidden";
                                tc.mTextElement.style.textOverflow = "ellipsis";
                            }
                        }
                    }
                    if (!outerNode.nativeTab && !isTreeRow && !outerNode.nativeDecor && !outerNode.nativeInput && outerNode.width === undefined && fullLabel && text_1.mTextElement && window.getComputedStyle) {
                        var canvas = doc.createElement("canvas");
                        var ctx2d = canvas.getContext && canvas.getContext("2d");
                        if (ctx2d) {
                            var cs = window.getComputedStyle(text_1.mTextElement, null);
                            ctx2d.font = [cs.fontStyle || "normal", cs.fontWeight || "normal", cs.fontSize || "12px", cs.fontFamily || "EAAGSimCityStdBk, sans-serif"].join(" ");
                            var measuredText = cs.textTransform === "uppercase" ? fullLabel.toUpperCase()
                                : cs.textTransform === "lowercase" ? fullLabel.toLowerCase() : fullLabel;
                            var measuredW = Math.ceil(ctx2d.measureText(measuredText).width);
                            if (measuredW + 28 > targetWidth) {
                                targetWidth = measuredW + 28;
                            }
                        }
                    }
                    if (!outerNode.nativeTab && !isTreeRow && !outerNode.nativeDecor && !outerNode.nativeInput) {
                        control_1.SetPosition(0, 0, targetWidth, srcH);
                        for (var i = 0; i < textControls.length; i += 1) {
                            var tc = textControls[i];
                            if (typeof tc.SetPinning === "function" && scrui.cControlBase) {
                                tc.SetPinning(scrui.cControlBase.kPinLeft || 0, tc.mVerticalPinType || 0);
                            }
                            if (typeof tc.SetPosition === "function") {
                                tc.SetPosition(6, typeof tc.mTop === "number" ? tc.mTop : Math.max(2, Math.round((srcH - 18) / 2)), Math.max(20, targetWidth - 12), tc.mHeight || 18);
                            }
                            if (tc.mTextElement && tc.mTextElement.style) {
                                tc.mTextElement.style.textAlign = "center";
                                tc.mTextElement.style.width = "100%";
                            }
                        }
                    }
                    if (scale < 1 && text_1.mTextElement && typeof text_1.SetScale === "function" && window.getComputedStyle) {
                        var fontSize = parseFloat(window.getComputedStyle(text_1.mTextElement, null).fontSize || "0");
                        if (fontSize > 0 && fontSize * scale < 10) {
                            text_1.SetScale(10 / (fontSize * scale));
                        }
                    }
                }
                if (typeof control_1.SetEnabled === "function") {
                    control_1.SetEnabled(!outerNode.disabled);
                }
                if ((outerNode.nativeTab || isTreeRow) && typeof control_1.SetSelected === "function") {
                    control_1.SetSelected(outerNode.selected === true);
                }
                if (outerNode.tooltip && typeof control_1.SetTooltipText === "function") {
                    control_1.SetTooltipText(String(outerNode.tooltip));
                }
                var activate = function () {
                    if (outerNode.disabled) {
                        return;
                    }
                    if (outerNode.copyText && typeof window.__simoderCopyText === "function") {
                        window.__simoderCopyText(String(outerNode.copyText));
                    }
                    pushEvent(host, patchId, outerNode.action || "layout_click", outerNode.id, null);
                };
                if ((anchor || outerNode.nativeTab || outerNode.__nativeParentCtrl) && typeof control_1.RegisterEventCallback === "function") {
                    control_1.RegisterEventCallback(scrui.kMsgTypeButtonClicked, activate);
                }
                if (outerNode.style) {
                    applySafeNodeStyle(control_1.mRootElement, outerNode.style, textControls);
                }
                if (!outerNode.nativeTab && !isTreeRow && !outerNode.nativeDecor && !outerNode.nativeInput) {
                    attachButtonOverlays(doc, control_1.mRootElement, outerNode);
                }
                host.nativeLayoutControls = host.nativeLayoutControls || [];
                host.nativeLayoutControls.push(control_1);
                control_1.__simoderScale = scale;
                var isActionButton = !outerNode.nativeTab && !isTreeRow && !outerNode.nativeDecor && !outerNode.nativeInput;
                var nativeWrap = doc.createElement("div");
                if (isActionButton) {
                    nativeWrap.className = "simoder-btn";
                    nativeWrap.__simoderTriggerLabel = String(outerNode.label || "");
                    nativeWrap.__simoderTriggerBadge = String(outerNode.badge || "");
                    nativeWrap.__simoderActivate = activate;
                }
                nativeWrap.style.position = "relative";
                nativeWrap.style.width = isTreeRow ? "100%" : (targetWidth * scale) + "px";
                nativeWrap.style.height = (isTreeRow && outerNode.height > 0 ? outerNode.height : (srcH * scale)) + "px";
                nativeWrap.style.pointerEvents = "none";
                if (anchor) {
                    nativeWrap.style.margin = "0";
                }
                nativeWrap.__nativeControl = control_1;
                nativeWrap.__nativeSetText = function (value) {
                    if (text_1 && typeof text_1.SetText === "function") {
                        text_1.SetText(value);
                    }
                };
                nativeWrap.__nativeAnchor = anchor;
                if (outerNode.__nativeParentCtrl) {
                    if (control_1.mRootElement.style) {
                        control_1.mRootElement.style.pointerEvents = "auto";
                    }
                    if (!control_1.mRootElement.onclick && !outerNode.disabled) {
                        control_1.mRootElement.onclick = activate;
                    }
                    if (outerNode.action && !outerNode.disabled && control_1.mRootElement.setAttribute) {
                        control_1.mRootElement.setAttribute("data-simoder-native-action", outerNode.action);
                    }
                }
                else if (!anchor) {
                    nativeWrap.style.display = isTreeRow ? "block" : "inline-block";
                    if (isTreeRow) {
                        control_1.__simoderFillWidth = true;
                        control_1.__simoderFillHeight = true;
                    }
                    control_1.mRootElement.style.pointerEvents = "auto";
                    if (outerNode.nativeDecor) {
                        nativeWrap.style.display = "block";
                        nativeWrap.style.width = "100%";
                        control_1.mRootElement.style.pointerEvents = "none";
                        control_1.__simoderFillWidth = true;
                    }
                    else if (!outerNode.nativeInput && (outerNode.action || outerNode.nativeTab || isTreeRow)) {
                        var trigger_1 = outerNode.nativeTab && typeof control_1.Private_OnClick === "function"
                            ? function () { if (!outerNode.disabled) {
                                control_1.Private_OnClick();
                            } }
                            : activate;
                        control_1.mRootElement.onclick = trigger_1;
                        if (outerNode.action && !outerNode.disabled) {
                            control_1.mRootElement.setAttribute("data-simoder-native-action", outerNode.action);
                        }
                        control_1.mRootElement.setAttribute("role", outerNode.nativeTab ? "tab" : "button");
                        control_1.mRootElement.setAttribute("tabindex", outerNode.disabled ? "-1" : "0");
                        control_1.mRootElement.setAttribute("aria-disabled", outerNode.disabled ? "true" : "false");
                        control_1.mRootElement.onkeydown = function (event) {
                            if (event && (event.keyCode === 13 || event.keyCode === 32)) {
                                if (event.preventDefault) {
                                    event.preventDefault();
                                }
                                trigger_1();
                            }
                        };
                        if (outerNode.nativeTab || isTreeRow) {
                            control_1.mRootElement.onmouseover = function (event) {
                                var from = event && event.relatedTarget;
                                if ((!from || !control_1.mRootElement.contains(from)) && typeof control_1.Private_OnGainFocus === "function") {
                                    control_1.Private_OnGainFocus(null);
                                }
                            };
                            control_1.mRootElement.onmouseout = function (event) {
                                var to = event && event.relatedTarget;
                                if ((!to || !control_1.mRootElement.contains(to)) && typeof control_1.Private_OnLoseFocus === "function") {
                                    control_1.Private_OnLoseFocus(null);
                                }
                            };
                        }
                        if (outerNode.nativeTab) {
                            control_1.mRootElement.setAttribute("aria-selected", outerNode.selected ? "true" : "false");
                            nativeWrap.style.width = (100 / outerNode.tabCount) + "%";
                            control_1.__simoderTabCount = outerNode.tabCount;
                            control_1.__simoderFillWidth = true;
                            control_1.__simoderTabText = outerNode.selected && textControls.length === 2 ? textControls[0] : (textControls[1] || textControls[0]);
                            control_1.__simoderTabLabel = fullLabel;
                        }
                    }
                    else if (outerNode.nativeInput) {
                        nativeWrap.style.display = "block";
                        nativeWrap.style.width = "100%";
                        control_1.__simoderFillWidth = true;
                    }
                    if (control_1.mImageElement && control_1.mImageElement.style) {
                        control_1.mImageElement.style.left = "0px";
                        control_1.mImageElement.style.top = "0px";
                    }
                    nativeWrap.appendChild(control_1.mRootElement);
                    control_1.__simoderModalWrapper = nativeWrap;
                }
                return nativeWrap;
            }
        }
    }
    var manager = typeof window !== "undefined" && window.scrui && window.scrui.gUIManager;
    var runtime = typeof window !== "undefined" && window.scrui;
    var reason = !rawTree ? "resource missing" :
        !manager || !runtime.cControlBase || typeof runtime.cControlBase.Deserialize !== "function" ?
            "scrui runtime unavailable" : "scrui mount failed";
    return (0, native_layout_registry_1.nativeControlUnavailable)(doc, outerNode.id, layoutRef, reason);
}
  },
  "./reconciler/scrui-patcher": function(exports, module, require) {
"use strict";
/**
 * Universal `scrui` PreHook UI patching framework.
 *
 * Modifies raw `scrui` JSON layout trees inside `scrui.cControlBase.Deserialize` before native
 * controls or animations are instantiated, provides idempotent hub alignment during main-menu
 * open/close animations (`HUB_ANIMATION_IDS`), and delegates HotReload fallback mounting to
 * `scrui-fallback.ts`.
 */
var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.restoreLivePatches = void 0;
exports.installScruiPatchHook = installScruiPatchHook;
exports.syncScruiPatches = syncScruiPatches;
var scrui_target_1 = require("../anchors/scrui-target");
var scrui_layout_1 = require("./scrui-layout");
var scrui_tree_patch_1 = require("./scrui-tree-patch");
var scrui_fallback_1 = require("./scrui-fallback");
Object.defineProperty(exports, "restoreLivePatches", { enumerable: true, get: function () { return scrui_fallback_1.restoreLivePatches; } });
var scrui_utils_1 = require("../scrui-utils");
var HUB_ANIMATION_IDS = [241354926, 244749562, 253643031, 267879713, 267897006];
function patchesSignature(patches) {
    var parts = [];
    for (var i = 0; i < patches.length; i += 1) {
        var p = patches[i];
        parts.push([p.patchId, p.ownerGeneration, p.op, p.target || "", JSON.stringify(p.node || {})].join(":"));
    }
    parts.sort();
    return parts.join("|");
}
function nativePatches(patches) {
    var out = [];
    for (var i = 0; i < patches.length; i += 1) {
        if (patches[i] && (0, scrui_target_1.isNativeChromePatch)(patches[i])) {
            out.push(patches[i]);
        }
    }
    return out;
}
function patchesMatchingTree(tree, layoutPath, patches) {
    var out = [];
    for (var i = 0; i < patches.length; i += 1) {
        var patch = patches[i];
        if (!patch || (!patch.node && patch.op !== "remove")) {
            continue;
        }
        var alias = (0, scrui_target_1.resolveSlotAlias)(patch);
        var parsed = (0, scrui_target_1.parseTarget)(patch.target);
        var explicitId = parsed && parsed.controlId !== null ? parsed.controlId : null;
        if (explicitId !== null && (0, scrui_target_1.findTreeNodeByControlId)(tree, explicitId)) {
            out.push(patch);
            continue;
        }
        if (parsed && parsed.kind === "layout" && parsed.controlId === null) {
            if (layoutPath && (layoutPath === parsed.layoutRef || layoutPath.indexOf(parsed.layoutRef) !== -1)) {
                out.push(patch);
            }
            continue;
        }
        if (alias && alias.targetControlId && (0, scrui_target_1.findTreeNodeByControlId)(tree, alias.targetControlId)) {
            out.push(patch);
            continue;
        }
        if (alias && alias.containerControlId && (0, scrui_target_1.findTreeNodeByControlId)(tree, alias.containerControlId)) {
            out.push(patch);
            continue;
        }
        if (alias && alias.targetClassName && (0, scrui_target_1.findTreeNodeByStyleClass)(tree, alias.targetClassName)) {
            out.push(patch);
        }
    }
    var matchedIds = Object.create(null);
    for (var i = 0; i < out.length; i += 1) {
        matchedIds[out[i].patchId] = true;
        if (out[i].node && out[i].node.id) {
            matchedIds[String(out[i].node.id)] = true;
        }
    }
    for (var i = 0; i < patches.length; i += 1) {
        var p = patches[i];
        if (p && out.indexOf(p) === -1 && (p.op === "insert_before" || p.op === "insert_after") && p.target && matchedIds[p.target]) {
            out.push(p);
        }
    }
    return out;
}
function walkControls(root, visit) {
    if (!root || typeof root !== "object") {
        return;
    }
    visit(root);
    var children = Array.isArray(root.mChildren) ? root.mChildren : [];
    for (var i = 0; i < children.length; i += 1) {
        walkControls(children[i], visit);
    }
}
function finalizeInjectedControl(host, doc, ctrl, descriptor) {
    var node = descriptor.node || {};
    var textControls = [];
    var kids = Array.isArray(ctrl.mChildren) ? ctrl.mChildren : [];
    for (var i = 0; i < kids.length; i += 1) {
        if (kids[i] && typeof kids[i].SetText === "function") {
            textControls.push(kids[i]);
        }
    }
    var fullLabel = node.label !== undefined && node.label !== null
        ? String(node.label) + (node.badge ? " (" + node.badge + ")" : "")
        : null;
    if (fullLabel !== null) {
        for (var i = 0; i < textControls.length; i += 1) {
            textControls[i].SetText(fullLabel);
        }
    }
    if (typeof node.disabled === "boolean" && typeof ctrl.SetEnabled === "function") {
        ctrl.SetEnabled(!node.disabled);
    }
    if (node.tooltip && typeof ctrl.SetTooltipText === "function") {
        ctrl.SetTooltipText(String(node.tooltip));
    }
    if (node.style) {
        (0, scrui_layout_1.applySafeNodeStyle)(ctrl.mRootElement, node.style, textControls);
    }
    var scrui = (0, scrui_utils_1.getScrui)();
    var activate = function () {
        if (node.disabled) {
            return;
        }
        descriptor.emit(host, descriptor.patchId, node.action || "layout_click", node.id || null, null);
    };
    if (typeof ctrl.RegisterEventCallback === "function" && scrui) {
        ctrl.RegisterEventCallback(scrui.kMsgTypeButtonClicked, activate);
    }
    if (ctrl.mRootElement) {
        if (!ctrl.mRootElement.onclick && !node.disabled) {
            ctrl.mRootElement.onclick = activate;
        }
        if (node.action && ctrl.mRootElement.setAttribute) {
            ctrl.mRootElement.setAttribute("data-simoder-native-action", String(node.action));
        }
        if ((node.badge !== undefined && node.badge !== null) || Array.isArray(node.children)) {
            var renderChild_1 = host && host.__simoderRenderChild ? host.__simoderRenderChild : function () { return null; };
            (0, scrui_layout_1.attachButtonOverlays)(doc, ctrl.mRootElement, __assign(__assign({}, node), { __nativeRenderChild: function (childNode) {
                    return renderChild_1(descriptor.patchId, childNode, descriptor.emit);
                } }));
        }
    }
}
function registerAppliedTree(host, doc, rootCtrl, result, descriptors) {
    if (!host || !rootCtrl) {
        return;
    }
    host.__simoderTreePanels = Array.isArray(host.__simoderTreePanels) ? host.__simoderTreePanels : [];
    host.__simoderAdopted = Array.isArray(host.__simoderAdopted) ? host.__simoderAdopted : [];
    host.__simoderHubControls = Array.isArray(host.__simoderHubControls) ? host.__simoderHubControls : [];
    var descriptorByPatch = Object.create(null);
    for (var i = 0; i < descriptors.length; i += 1) {
        descriptorByPatch[descriptors[i].patchId] = descriptors[i];
    }
    var known = Object.create(null);
    for (var i = 0; i < host.__simoderAdopted.length; i += 1) {
        known[host.__simoderAdopted[i].patchId] = true;
    }
    walkControls(rootCtrl, function (ctrl) {
        var ud = ctrl && ctrl.mUserData;
        if (!ud || typeof ud !== "object") {
            return;
        }
        if (ud.simoderPatchId && !known[String(ud.simoderPatchId)]) {
            var patchId = String(ud.simoderPatchId);
            known[patchId] = true;
            if (ctrl.mRootElement && ctrl.mRootElement.setAttribute) {
                ctrl.mRootElement.setAttribute("data-simoder-patch", patchId);
                ctrl.mRootElement.setAttribute("data-simoder-generation", String(ud.simoderGeneration || 0));
            }
            var desc = descriptorByPatch[patchId];
            if (desc) {
                finalizeInjectedControl(host, doc, ctrl, desc);
            }
            var isHub = ud.simoderHubInjected === true || String(ud.simoderGroupKey || "").indexOf("alias:main.menu") === 0;
            host.__simoderAdopted.push({ control: ctrl, patchId: patchId, groupKey: String(ud.simoderGroupKey || ""), isMainMenu: isHub });
            if (isHub && host.__simoderHubControls.indexOf(ctrl) === -1) {
                host.__simoderHubControls.push(ctrl);
            }
        }
        if (ud.simoderShift && typeof ud.simoderShift === "object") {
            ctrl.__simoderBaseTop = Number(ud.simoderShift.baseTop);
            ctrl.__simoderAppliedTopShift = Number(ud.simoderShift.delta || 0);
            ctrl.__simoderLastSetTop = Number(ctrl.mTop);
            ctrl.__simoderTreeGroupKey = String(ud.simoderGroupKey || "");
            (0, scrui_utils_1.trackAdjusted)(host, ctrl);
        }
        if (ud.simoderHeightShift && typeof ud.simoderHeightShift === "object") {
            ctrl.__simoderBaseHeight = Number(ud.simoderHeightShift.baseHeight);
            ctrl.__simoderAppliedHeightShift = Number(ud.simoderHeightShift.delta || 0);
            ctrl.__simoderLastSetHeight = Number(ctrl.mHeight);
            ctrl.__simoderTreeGroupKey = String(ud.simoderGroupKey || "");
            (0, scrui_utils_1.trackAdjusted)(host, ctrl);
        }
    });
    host.__simoderTreePanels.push({ rootCtrl: rootCtrl, groups: result.groups });
}
function pruneAndTeardown(host, keepGroupKeys) {
    var panels = host && Array.isArray(host.__simoderTreePanels) ? host.__simoderTreePanels : [];
    var keptPanels = [];
    for (var i = 0; i < panels.length; i += 1) {
        if (panels[i] && panels[i].rootCtrl && !panels[i].rootCtrl.mPrivate_IsDestroyed) {
            keptPanels.push(panels[i]);
        }
    }
    if (host) {
        host.__simoderTreePanels = keptPanels;
    }
    var adopted = host && Array.isArray(host.__simoderAdopted) ? host.__simoderAdopted : [];
    var keptAdopted = [];
    for (var i = 0; i < adopted.length; i += 1) {
        var entry = adopted[i];
        if (!entry || !entry.control || entry.control.mPrivate_IsDestroyed) {
            continue;
        }
        if (keepGroupKeys && !keepGroupKeys[entry.groupKey]) {
            if (typeof entry.control.DestroyControl === "function") {
                try {
                    entry.control.DestroyControl();
                }
                catch (_e) { }
            }
            continue;
        }
        keptAdopted.push(entry);
    }
    if (host) {
        host.__simoderAdopted = keptAdopted;
        host.__simoderHubControls = keptAdopted.filter(function (e) { return e.isMainMenu; }).map(function (e) { return e.control; });
    }
    var adjusted = host && Array.isArray(host.__simoderContainerAdjusted) ? host.__simoderContainerAdjusted : [];
    var keptAdjusted = [];
    for (var i = 0; i < adjusted.length; i += 1) {
        var ctrl = adjusted[i];
        if (!ctrl || ctrl.mPrivate_IsDestroyed) {
            continue;
        }
        var gk = String(ctrl.__simoderTreeGroupKey || "");
        if (keepGroupKeys && gk && !keepGroupKeys[gk]) {
            if (typeof ctrl.__simoderBaseTop === "number") {
                (0, scrui_utils_1.setCtrlTop)(ctrl, ctrl.__simoderBaseTop);
            }
            if (typeof ctrl.__simoderBaseHeight === "number") {
                (0, scrui_utils_1.setCtrlHeight)(ctrl, ctrl.__simoderBaseHeight);
            }
            delete ctrl.__simoderBaseTop;
            delete ctrl.__simoderAppliedTopShift;
            delete ctrl.__simoderLastSetTop;
            delete ctrl.__simoderBaseHeight;
            delete ctrl.__simoderAppliedHeightShift;
            delete ctrl.__simoderLastSetHeight;
            delete ctrl.__simoderTreeGroupKey;
            continue;
        }
        keptAdjusted.push(ctrl);
    }
    if (host) {
        host.__simoderContainerAdjusted = keptAdjusted;
    }
}
function installScruiPatchHook(host, doc) {
    var scrui = (0, scrui_utils_1.getScrui)();
    if (!scrui) {
        return;
    }
    if (scrui.cControlBase && typeof scrui.cControlBase.Deserialize === "function" && !scrui.cControlBase.Deserialize.__simoderPatched) {
        var originalDeserialize_1 = scrui.cControlBase.Deserialize;
        var wrappedDeserialize = function (tree, parent, ctx) {
            var activeHost = host || (typeof window !== "undefined" ? window.__simoderUiHost : null);
            var workingTree = tree;
            var applied = null;
            var matchedPatches = [];
            if (activeHost && ctx === undefined && tree && typeof tree === "object" && !activeHost.__simoderSuppressTreePatch) {
                var allPatches = activeHost.__simoderScruiPatches || [];
                if (allPatches.length > 0) {
                    var layoutPath = (0, scrui_target_1.findLayoutPathForTree)(activeHost, tree);
                    matchedPatches = patchesMatchingTree(tree, layoutPath, allPatches);
                    if (matchedPatches.length > 0) {
                        try {
                            workingTree = (0, scrui_target_1.cloneTree)(tree);
                            applied = (0, scrui_tree_patch_1.applyPatchesToLayoutTree)(activeHost, workingTree, layoutPath, matchedPatches);
                            if (applied.groups.length === 0) {
                                workingTree = tree;
                                applied = null;
                            }
                        }
                        catch (_e) {
                            workingTree = tree;
                            applied = null;
                        }
                    }
                }
            }
            var control = originalDeserialize_1.call(this, workingTree, parent, ctx);
            if (applied && control) {
                registerAppliedTree(activeHost, doc, control, applied, matchedPatches);
            }
            return control;
        };
        wrappedDeserialize.__simoderPatched = true;
        wrappedDeserialize.__simoderOriginal = originalDeserialize_1;
        scrui.cControlBase.Deserialize = wrappedDeserialize;
    }
    if (scrui.cAnimation && scrui.cAnimation.prototype && typeof scrui.cAnimation.prototype.Update === "function" && !scrui.cAnimation.prototype.Update.__simoderPatched) {
        var originalUpdate_1 = scrui.cAnimation.prototype.Update;
        var wrappedUpdate = function () {
            var result = originalUpdate_1.apply(this, arguments);
            var activeHost = host || (typeof window !== "undefined" ? window.__simoderUiHost : null);
            if (activeHost && !activeHost.__simoderSuppressTreePatch && this && HUB_ANIMATION_IDS.indexOf(Number(this.mID)) !== -1) {
                (0, scrui_fallback_1.alignHubControlsToVisibleSiblings)(activeHost);
            }
            return result;
        };
        wrappedUpdate.__simoderPatched = true;
        scrui.cAnimation.prototype.Update = wrappedUpdate;
    }
}
function syncScruiPatches(host, doc, activePatches, renderChild, shouldReconcile, currentPhase, activeViews) {
    installScruiPatchHook(host, doc);
    if (!host) {
        return;
    }
    var patches = nativePatches(activePatches || []);
    host.__simoderScruiPatches = patches;
    host.__simoderRenderChild = renderChild;
    host.__simoderDoc = doc;
    if (!shouldReconcile) {
        var pending = Array.isArray(host.__simoderPendingPatches) ? host.__simoderPendingPatches : [];
        if (pending.length > 0) {
            (0, scrui_fallback_1.mountMissingLiveAliasOrTarget)(host, doc, pending, finalizeInjectedControl, currentPhase, activeViews);
        }
        return;
    }
    var panels = Array.isArray(host.__simoderTreePanels) ? host.__simoderTreePanels : [];
    var keepGroupKeys = Object.create(null);
    for (var p = 0; p < panels.length; p += 1) {
        var _loop_1 = function (g) {
            var grp = panels[p].groups[g];
            var current = patches.filter(function (c) { return grp.patchIds.indexOf(c.patchId) !== -1; });
            if (patchesSignature(current) === grp.signature && current.length === grp.patchIds.length) {
                keepGroupKeys[grp.groupKey] = true;
            }
        };
        for (var g = 0; g < panels[p].groups.length; g += 1) {
            _loop_1(g);
        }
    }
    pruneAndTeardown(host, keepGroupKeys);
    (0, scrui_fallback_1.restoreLivePatches)(host, currentPhase);
    var adoptedIds = Object.create(null);
    var adopted = Array.isArray(host.__simoderAdopted) ? host.__simoderAdopted : [];
    for (var i = 0; i < adopted.length; i += 1) {
        if (adopted[i] && adopted[i].control && !adopted[i].control.mPrivate_IsDestroyed) {
            adoptedIds[adopted[i].patchId] = true;
        }
    }
    var missing = patches.filter(function (p) { return !adoptedIds[p.patchId]; });
    host.__simoderPendingPatches = missing.slice();
    if (missing.length > 0) {
        (0, scrui_fallback_1.mountMissingLiveAliasOrTarget)(host, doc, missing, finalizeInjectedControl, currentPhase, activeViews);
    }
    if (currentPhase === "main.menu") {
        (0, scrui_fallback_1.alignHubControlsToVisibleSiblings)(host);
    }
}
  },
  "./reconciler/scrui-tree-flow": function(exports, module, require) {
"use strict";
/**
 * Pre-deserialization reflow & embedded animation keyframe helpers for `scrui-tree-patch.ts`.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.numeric = numeric;
exports.nodeTop = nodeTop;
exports.nodeHeight = nodeHeight;
exports.isVisibleTreeNode = isVisibleTreeNode;
exports.animationRestTop = animationRestTop;
exports.findFillPanelAncestor = findFillPanelAncestor;
exports.recordNodeShift = recordNodeShift;
exports.patchEmbeddedKeyframes = patchEmbeddedKeyframes;
exports.isHeaderNode = isHeaderNode;
exports.isBottomGroupNode = isBottomGroupNode;
exports.shiftPanelLower = shiftPanelLower;
var scrui_target_1 = require("../anchors/scrui-target");
var TOP_PROPERTIES = ["controlTop", "top"];
var HEIGHT_PROPERTIES = ["controlHeight", "height"];
var BOTTOM_GROUP_CLEARANCE = 43.5;
var BOTTOM_GROUP_GAP = 6;
function numeric(value) {
    var n = Number(value);
    return isFinite(n) ? n : null;
}
function nodeTop(node) {
    var top = numeric(node && node.top);
    return top === null ? 0 : top;
}
function nodeHeight(node) {
    var height = numeric(node && node.height);
    return height === null ? 30 : height;
}
function isVisibleTreeNode(node) {
    return !!node && typeof node === "object" && numeric(node.top) !== null && node.visibility !== false;
}
/** @summary Last keyframe value of a node's embedded controlTop timeline, if any. */
function animationRestTop(tree, node) {
    if (!node) {
        return null;
    }
    var id = Number(node.instanceID);
    if (!isFinite(id)) {
        return null;
    }
    var queue = tree ? [tree] : [];
    while (queue.length > 0) {
        var cur = queue.shift();
        if (!cur || typeof cur !== "object") {
            continue;
        }
        var animations = Array.isArray(cur.animations) ? cur.animations : [];
        for (var a = 0; a < animations.length; a += 1) {
            var timelines = animations[a] && Array.isArray(animations[a].controlTimelines) ? animations[a].controlTimelines : [];
            for (var i = 0; i < timelines.length; i += 1) {
                var timeline = timelines[i];
                if (Number(timeline && timeline.animatedControlIID) !== id) {
                    continue;
                }
                var properties = Array.isArray(timeline.propertyTimelines) ? timeline.propertyTimelines : [];
                for (var p = 0; p < properties.length; p += 1) {
                    if (String(properties[p].propertyID) !== "controlTop") {
                        continue;
                    }
                    var keyframes = Array.isArray(properties[p].keyFrames) ? properties[p].keyFrames : [];
                    if (keyframes.length === 0) {
                        break;
                    }
                    var last = numeric(keyframes[keyframes.length - 1].value);
                    if (last !== null) {
                        return last;
                    }
                }
            }
        }
        var children = Array.isArray(cur.children) ? cur.children : [];
        for (var i = 0; i < children.length; i += 1) {
            queue.push(children[i]);
        }
    }
    return null;
}
/** @summary Find the surrounding `Panel_flatFill` fill panel of a container node. */
function findFillPanelAncestor(tree, container) {
    var current = container;
    while (current && current !== tree) {
        var parent_1 = (0, scrui_target_1.findTreeNodeParent)(tree, current);
        if (!parent_1) {
            break;
        }
        var drawable = parent_1.drawable || {};
        var styles = drawable.cssStyles || drawable.nineSliceStyles || [];
        for (var i = 0; i < styles.length; i += 1) {
            var style = String(styles[i]);
            if (style.indexOf("Panel_flatFill") !== -1 || style.indexOf("FE_MainMenu") !== -1) {
                return parent_1;
            }
        }
        current = parent_1;
    }
    return null;
}
function recordNodeShift(node, baseTop, delta, groupKey) {
    var existing = node.userData && typeof node.userData === "object" ? node.userData : {};
    var previous = existing.simoderShift && typeof existing.simoderShift === "object" ? existing.simoderShift : null;
    existing.simoderShift = {
        baseTop: previous ? Number(previous.baseTop) : baseTop,
        delta: previous ? Number(previous.delta || 0) + delta : delta,
    };
    existing.simoderGroupKey = groupKey;
    node.userData = existing;
}
/** @summary Rewrite embedded animation keyframes for shifted top/height controls. */
function patchEmbeddedKeyframes(tree, topShifts, heightShifts) {
    var queue = tree ? [tree] : [];
    while (queue.length > 0) {
        var node = queue.shift();
        if (!node || typeof node !== "object") {
            continue;
        }
        var animations = Array.isArray(node.animations) ? node.animations : [];
        for (var a = 0; a < animations.length; a += 1) {
            var timelines = animations[a] && Array.isArray(animations[a].controlTimelines) ? animations[a].controlTimelines : [];
            for (var t = 0; t < timelines.length; t += 1) {
                var timeline = timelines[t];
                var animatedId = Number(timeline && timeline.animatedControlIID);
                var topDelta = 0;
                var heightDelta = 0;
                for (var s = 0; s < topShifts.length; s += 1) {
                    if (topShifts[s].instanceId === animatedId) {
                        topDelta += topShifts[s].delta;
                    }
                }
                for (var s = 0; s < heightShifts.length; s += 1) {
                    if (heightShifts[s].instanceId === animatedId) {
                        heightDelta += heightShifts[s].delta;
                    }
                }
                if (topDelta === 0 && heightDelta === 0) {
                    continue;
                }
                var propertyTimelines = Array.isArray(timeline.propertyTimelines) ? timeline.propertyTimelines : [];
                for (var p = 0; p < propertyTimelines.length; p += 1) {
                    var property = propertyTimelines[p];
                    var propertyId = String((property && property.propertyID) || "");
                    var isTop = TOP_PROPERTIES.indexOf(propertyId) !== -1;
                    var isHeight = HEIGHT_PROPERTIES.indexOf(propertyId) !== -1;
                    if (!isTop && !isHeight) {
                        continue;
                    }
                    var keyframes = Array.isArray(property.keyFrames) ? property.keyFrames : [];
                    for (var k = 0; k < keyframes.length; k += 1) {
                        var value = numeric(keyframes[k] && keyframes[k].value);
                        if (value === null) {
                            continue;
                        }
                        if (isTop) {
                            keyframes[k].value = Math.round((value + topDelta) * 10) / 10;
                        }
                        else if (heightDelta !== 0 && value > 100) {
                            keyframes[k].value = Math.round((value + heightDelta) * 10) / 10;
                        }
                    }
                }
            }
        }
        var children = Array.isArray(node.children) ? node.children : [];
        for (var c = 0; c < children.length; c += 1) {
            queue.push(children[c]);
        }
    }
}
function isHeaderNode(node) {
    var drawable = (node && node.drawable) || {};
    var styles = drawable.cssStyles || drawable.nineSliceStyles || [];
    for (var i = 0; i < styles.length; i += 1) {
        if (String(styles[i]).indexOf("FE_Header_BG") !== -1) {
            return true;
        }
    }
    return false;
}
function hasChildControlId(node, id) {
    if (!node || typeof node !== "object") {
        return false;
    }
    if (Number(node.controlID) === id) {
        return true;
    }
    var kids = Array.isArray(node.children) ? node.children : [];
    for (var i = 0; i < kids.length; i += 1) {
        if (hasChildControlId(kids[i], id)) {
            return true;
        }
    }
    return false;
}
function isBottomGroupNode(node) {
    if (!node || typeof node !== "object") {
        return false;
    }
    var id = Number(node.controlID);
    if (id === 225389358 || id === 158422761 || id === 246114684) {
        return true;
    }
    return hasChildControlId(node, 225389358);
}
/** @summary Shift the panel-level controls below the anchor group (Save/Load/divider/bottom). */
function shiftPanelLower(tree, fill, groupParent, totalShift, record, groupKey) {
    if (!fill) {
        return totalShift;
    }
    var kids = Array.isArray(fill.children) ? fill.children : [];
    var parentBottom = nodeTop(groupParent) + nodeHeight(groupParent);
    var maxMiddleBottom = 0;
    var bottomNodes = [];
    for (var i = 0; i < kids.length; i += 1) {
        var node = kids[i];
        if (!node || node === groupParent || isHeaderNode(node)) {
            continue;
        }
        if (isBottomGroupNode(node)) {
            bottomNodes.push(node);
            continue;
        }
        if (isVisibleTreeNode(node) && nodeTop(node) > parentBottom - 1) {
            var baseTop = nodeTop(node);
            node.top = Math.round((baseTop + totalShift) * 10) / 10;
            recordNodeShift(node, baseTop, totalShift, groupKey);
            record.shifted.push({ instanceId: Number(node.instanceID), baseTop: baseTop, delta: totalShift });
            var bottom = baseTop + totalShift + nodeHeight(node);
            if (bottom > maxMiddleBottom) {
                maxMiddleBottom = bottom;
            }
        }
    }
    var bottomExtra = totalShift;
    for (var i = 0; i < bottomNodes.length; i += 1) {
        var node = bottomNodes[i];
        var baseTop = nodeTop(node);
        var animRest = animationRestTop(tree, node);
        var effectiveBase = animRest !== null ? animRest : baseTop;
        if (maxMiddleBottom > 0 && effectiveBase + bottomExtra < maxMiddleBottom + BOTTOM_GROUP_GAP) {
            bottomExtra = maxMiddleBottom + BOTTOM_GROUP_CLEARANCE - effectiveBase;
        }
        node.top = Math.round((baseTop + bottomExtra) * 10) / 10;
        recordNodeShift(node, baseTop, bottomExtra, groupKey);
        record.shifted.push({ instanceId: Number(node.instanceID), baseTop: baseTop, delta: bottomExtra });
    }
    return bottomExtra;
}
  },
  "./reconciler/scrui-tree-patch": function(exports, module, require) {
"use strict";
/**
 * Pre-deserialization layout-tree transform for the universal `scrui` patcher.
 *
 * Runs inside the `scrui.cControlBase.Deserialize` hook on a private clone of the raw
 * layout tree, before any native control is instantiated. It injects cloned sibling
 * definitions, shifts the surrounding controls, grows the enclosing fill panel and rewrites
 * the embedded `cAnimation` keyframes so the panel renders at its final geometry from frame 0.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.applyPatchesToLayoutTree = applyPatchesToLayoutTree;
var scrui_target_1 = require("../anchors/scrui-target");
var scrui_tree_flow_1 = require("./scrui-tree-flow");
function signatureOf(patches) {
    var parts = [];
    for (var i = 0; i < patches.length; i += 1) {
        var patch = patches[i];
        parts.push([patch.patchId, patch.ownerGeneration, patch.op, patch.target || "", JSON.stringify(patch.node || {})].join(":"));
    }
    parts.sort();
    return parts.join("|");
}
function sameRef(a, b) {
    if (!a || !b) {
        return false;
    }
    var normalize = function (value) {
        return value.replace(/^0x/i, "").toLowerCase();
    };
    return normalize(a) === normalize(b);
}
function matchesLayout(patch, layoutPath, hasExplicitControlId) {
    var parsed = (0, scrui_target_1.parseTarget)(patch.target);
    if (!parsed || parsed.kind !== "layout" || hasExplicitControlId) {
        return true;
    }
    if (!layoutPath) {
        return false;
    }
    if (!parsed.layoutRef) {
        return true;
    }
    if (sameRef(parsed.layoutRef, layoutPath)) {
        return true;
    }
    var tail = layoutPath.lastIndexOf("!");
    if (tail !== -1) {
        var instance = layoutPath.slice(tail + 1).split(".")[0];
        if (instance && sameRef(parsed.layoutRef, instance)) {
            return true;
        }
    }
    return false;
}
/** @summary The hub buttons inside the main-menu button container. */
function hubButtonNodes(container) {
    var kids = Array.isArray(container.children) ? container.children : [];
    var out = [];
    for (var i = 0; i < kids.length; i += 1) {
        var kid = kids[i];
        if (!kid || kid.type !== "cButton") {
            continue;
        }
        var images = kid.drawable && Array.isArray(kid.drawable.images) ? kid.drawable.images : [];
        var isHub = images.length > 0 && String(images[0]).indexOf("Button_HUB") !== -1;
        var knownId = Number(kid.controlID);
        if (isHub || knownId === 237051575 || knownId === 237051648 || knownId === 237051652) {
            out.push(kid);
        }
    }
    return out;
}
function resolveAnchor(tree, patch, alias) {
    var parsed = (0, scrui_target_1.parseTarget)(patch.target);
    var explicitId = parsed && parsed.controlId !== null ? parsed.controlId : null;
    var targetId = explicitId !== null ? explicitId : alias && alias.targetControlId ? alias.targetControlId : null;
    if (targetId !== null) {
        var anchor = (0, scrui_target_1.findTreeNodeByControlId)(tree, targetId);
        if (!anchor) {
            return null;
        }
        var parent_1 = (0, scrui_target_1.findTreeNodeParent)(tree, anchor);
        return parent_1 ? { anchor: anchor, parent: parent_1, controlId: targetId, appendToBottom: false } : null;
    }
    if (parsed && parsed.kind === "layout" && parsed.controlId === null) {
        // A bare layout target anchors to the first identified child of that layout.
        var kids = Array.isArray(tree.children) ? tree.children : [];
        for (var i = 0; i < kids.length; i += 1) {
            var kid = kids[i];
            if (kid && kid.controlID !== undefined && (0, scrui_tree_flow_1.numeric)(kid.top) !== null) {
                return { anchor: kid, parent: tree, controlId: null, appendToBottom: false };
            }
        }
        return null;
    }
    if (alias && alias.containerControlId) {
        var container = (0, scrui_target_1.findTreeNodeByControlId)(tree, alias.containerControlId);
        if (!container) {
            return null;
        }
        var buttons = hubButtonNodes(container);
        if (buttons.length === 0) {
            return null;
        }
        buttons.sort(function (a, b) {
            return (0, scrui_tree_flow_1.nodeTop)(a) - (0, scrui_tree_flow_1.nodeTop)(b);
        });
        return { anchor: buttons[buttons.length - 1], parent: container, controlId: alias.containerControlId, appendToBottom: true };
    }
    if (alias && alias.targetClassName) {
        var anchor = (0, scrui_target_1.findTreeNodeByStyleClass)(tree, alias.targetClassName);
        if (!anchor) {
            return null;
        }
        var parent_2 = (0, scrui_target_1.findTreeNodeParent)(tree, anchor);
        return parent_2 ? { anchor: anchor, parent: parent_2, controlId: null, appendToBottom: false } : null;
    }
    return null;
}
function buildDefinition(host, tree, patch, templateNode, alias, anchorWidth, anchorHeight, groupKey) {
    var node = patch.node || {};
    var def = null;
    var explicitSource = typeof node.source === "string" && node.source.length > 0 ? node.source : "";
    if (explicitSource) {
        def = (0, scrui_target_1.resolveTemplateDefinition)(host, explicitSource);
        if (!def) {
            var hashIdx = explicitSource.lastIndexOf("#");
            var cid = hashIdx !== -1 ? Number(explicitSource.slice(hashIdx + 1)) : NaN;
            if (isFinite(cid)) {
                var matched = (0, scrui_target_1.findTreeNodeByControlId)(tree, cid);
                if (matched) {
                    def = (0, scrui_target_1.cloneTree)(matched);
                }
            }
        }
    }
    else {
        if (alias && alias.defaultLayoutRef) {
            def = (0, scrui_target_1.resolveTemplateDefinition)(host, alias.defaultLayoutRef);
        }
        if (!def && alias && alias.templateControlId) {
            var canonical = (0, scrui_target_1.findTreeNodeByControlId)(tree, alias.templateControlId);
            if (canonical) {
                def = (0, scrui_target_1.cloneTree)(canonical);
            }
        }
        if (!def) {
            def = (0, scrui_target_1.cloneTree)(templateNode);
        }
    }
    if (!def && typeof node.value === "string" && node.value.length > 0) {
        def = (0, scrui_target_1.resolveTemplateDefinition)(host, node.value);
    }
    if (!def) {
        return null;
    }
    (0, scrui_target_1.sanitizeTemplateDefinition)(def);
    var tplWidth = (0, scrui_tree_flow_1.numeric)(def.width) !== null ? Number(def.width) : anchorWidth;
    var tplHeight = (0, scrui_tree_flow_1.numeric)(def.height) !== null ? Number(def.height) : anchorHeight;
    var width = typeof node.width === "number" && node.width > 0 ? node.width : tplWidth;
    var height = typeof node.height === "number" && node.height > 0 ? node.height : tplHeight;
    def.instanceID = (0, scrui_target_1.nextTreeInstanceId)(tree, Math.max(1000, Number(def.instanceID || 0)));
    (0, scrui_target_1.applyTemplateOverrides)(def, patch, width, height, def.instanceID);
    if (!def.userData || typeof def.userData !== "object") {
        def.userData = {};
    }
    def.userData.simoderGroupKey = groupKey;
    return def;
}
function collectGroups(tree, layoutPath, patches) {
    var groups = [];
    var byKey = Object.create(null);
    var pending = [];
    for (var i = 0; i < patches.length; i += 1) {
        var patch = patches[i];
        if (!patch || (!patch.node && patch.op !== "remove")) {
            continue;
        }
        var alias = (0, scrui_target_1.resolveSlotAlias)(patch);
        var parsed = (0, scrui_target_1.parseTarget)(patch.target);
        if (!matchesLayout(patch, layoutPath, !!(parsed && parsed.controlId !== null))) {
            continue;
        }
        var resolved = resolveAnchor(tree, patch, alias);
        if (!resolved) {
            pending.push(patch);
            continue;
        }
        var key = alias
            ? "alias:" + alias.view + "." + alias.slot
            : parsed && parsed.kind === "layout"
                ? "layout:" + parsed.layoutRef + "#" + String(parsed.controlId === null ? "" : parsed.controlId)
                : "control:" + String(parsed && parsed.controlId !== null ? parsed.controlId : "?");
        if (byKey[key] === undefined) {
            byKey[key] = groups.length;
            groups.push({ key: key, anchor: resolved.anchor, parent: resolved.parent, alias: alias, patches: [], controlId: resolved.controlId, appendToBottom: resolved.appendToBottom });
        }
        groups[byKey[key]].patches.push(patch);
    }
    // Ordering-only operations (`insert_before`/`insert_after` a sibling patch id) join the
    // group of the patch they reference.
    if (pending.length > 0) {
        var groupByPatch = Object.create(null);
        for (var g = 0; g < groups.length; g += 1) {
            for (var p = 0; p < groups[g].patches.length; p += 1) {
                groupByPatch[groups[g].patches[p].patchId] = g;
                var nodeId = groups[g].patches[p].node && groups[g].patches[p].node.id;
                if (nodeId) {
                    groupByPatch[String(nodeId)] = g;
                }
            }
        }
        for (var i = 0; i < pending.length; i += 1) {
            var patch = pending[i];
            if ((patch.op === "insert_before" || patch.op === "insert_after") && patch.target && groupByPatch[patch.target] !== undefined) {
                groups[groupByPatch[patch.target]].patches.push(patch);
            }
        }
    }
    return groups;
}
function applyGroup(host, tree, group) {
    var parent = group.parent;
    var ordered = (0, scrui_target_1.orderPatches)(group.patches, group.alias ? group.alias.defaultOp : "insert_after");
    var rowGapFallback = group.alias ? group.alias.rowGap : 6;
    var anchorTop = (0, scrui_tree_flow_1.nodeTop)(group.anchor);
    var anchorHeight = (0, scrui_tree_flow_1.nodeHeight)(group.anchor);
    var anchorWidth = (0, scrui_tree_flow_1.numeric)(group.anchor.width) !== null ? Number(group.anchor.width) : 168;
    var anchorLeft = (0, scrui_tree_flow_1.numeric)(group.anchor.left) !== null ? Number(group.anchor.left) : 0;
    var record = {
        groupKey: group.key,
        anchorControlId: group.controlId,
        anchorInstanceId: (0, scrui_tree_flow_1.numeric)(group.anchor.instanceID),
        parentInstanceId: (0, scrui_tree_flow_1.numeric)(parent.instanceID),
        view: group.alias ? group.alias.view : group.patches[0].view || "",
        slot: group.alias ? group.alias.slot : group.patches[0].slot || "menu.actions",
        patchIds: [],
        signature: signatureOf(ordered),
        rowGap: rowGapFallback,
        inserted: [],
        shifted: [],
        background: null,
    };
    // --- Main-menu hub: append after the last hub button (frame-0, rides the container). ---
    if (group.appendToBottom) {
        var buttons = hubButtonNodes(parent).sort(function (a, b) {
            var ra = (0, scrui_tree_flow_1.animationRestTop)(tree, a);
            var rb = (0, scrui_tree_flow_1.animationRestTop)(tree, b);
            return (ra !== null ? ra : (0, scrui_tree_flow_1.nodeTop)(a)) - (rb !== null ? rb : (0, scrui_tree_flow_1.nodeTop)(b));
        });
        var restTop = (0, scrui_tree_flow_1.animationRestTop)(tree, group.anchor);
        var baseTop = restTop !== null ? restTop : anchorTop;
        var gap = group.alias ? group.alias.rowGap : -12;
        if (buttons.length >= 2) {
            var first = buttons[0];
            var second = buttons[1];
            var r0 = (0, scrui_tree_flow_1.animationRestTop)(tree, first);
            var r1 = (0, scrui_tree_flow_1.animationRestTop)(tree, second);
            var t0 = r0 !== null ? r0 : (0, scrui_tree_flow_1.nodeTop)(first);
            var t1 = r1 !== null ? r1 : (0, scrui_tree_flow_1.nodeTop)(second);
            var detected = Math.round((t1 - (t0 + (0, scrui_tree_flow_1.nodeHeight)(first))) * 10) / 10;
            if (detected >= -24 && detected <= 48) {
                gap = detected;
            }
        }
        var cursor = baseTop + anchorHeight + gap;
        for (var p = 0; p < ordered.length; p += 1) {
            var patch = ordered[p];
            var node = patch.node || {};
            record.patchIds.push(patch.patchId);
            if (!(0, scrui_target_1.isInsertOp)(patch.op || (group.alias ? group.alias.defaultOp : "append"))) {
                continue;
            }
            var def = buildDefinition(host, tree, patch, group.anchor, group.alias, anchorWidth, anchorHeight, group.key);
            if (!def) {
                continue;
            }
            var width = (0, scrui_tree_flow_1.numeric)(def.width) !== null ? Number(def.width) : anchorWidth;
            var height = (0, scrui_tree_flow_1.numeric)(def.height) !== null ? Number(def.height) : anchorHeight;
            def.left = anchorLeft;
            def.top = Math.round(cursor * 10) / 10;
            def.width = width;
            def.height = height;
            if (!def.userData || typeof def.userData !== "object") {
                def.userData = {};
            }
            def.userData.simoderHubInjected = true;
            parent.children.push(def);
            record.inserted.push({ instanceId: Number(def.instanceID), patchId: patch.patchId, top: Number(def.top), width: width, height: height });
            cursor += height + gap;
        }
        if (record.inserted.length === 0) {
            return null;
        }
        var baseHeight = (0, scrui_tree_flow_1.numeric)(parent.height) !== null ? Number(parent.height) : 0;
        var lastInserted = record.inserted[record.inserted.length - 1];
        var maxBottom = lastInserted ? lastInserted.top + lastInserted.height : cursor;
        var grownHeight = Math.max(baseHeight, Math.ceil(maxBottom));
        var deltaH = grownHeight - baseHeight;
        if (deltaH > 0) {
            parent.height = grownHeight;
            var existing = parent.userData && typeof parent.userData === "object" ? parent.userData : {};
            existing.simoderHeightShift = { baseHeight: baseHeight, delta: deltaH };
            existing.simoderGroupKey = group.key;
            parent.userData = existing;
            record.background = { instanceId: (0, scrui_tree_flow_1.numeric)(parent.instanceID), baseHeight: baseHeight, delta: deltaH };
            var parentKids = Array.isArray(parent.children) ? parent.children : [];
            for (var k = 0; k < parentKids.length; k += 1) {
                var bg = parentKids[k];
                if (bg && bg.type === "cWindow" && (0, scrui_tree_flow_1.nodeTop)(bg) < 150 && (0, scrui_tree_flow_1.numeric)(bg.height) !== null && Number(bg.height) > 40) {
                    bg.height = Math.round((Number(bg.height) + deltaH) * 10) / 10;
                }
            }
        }
        return record;
    }
    // --- Generic / ESC panel: insert after the anchor and reflow the surrounding controls. ---
    var anchorIndex = parent.children.indexOf(group.anchor);
    if (anchorIndex === -1) {
        return null;
    }
    var boxes = [];
    for (var i = 0; i < parent.children.length; i += 1) {
        var node = parent.children[i];
        if ((0, scrui_tree_flow_1.isVisibleTreeNode)(node)) {
            boxes.push({ top: (0, scrui_tree_flow_1.nodeTop)(node), height: (0, scrui_tree_flow_1.nodeHeight)(node) });
        }
    }
    var rowGap = (0, scrui_target_1.detectRowGap)(boxes, rowGapFallback);
    record.rowGap = rowGap;
    var downstream = [];
    for (var i = 0; i < parent.children.length; i += 1) {
        var node = parent.children[i];
        if (node !== group.anchor && (0, scrui_tree_flow_1.isVisibleTreeNode)(node) && (0, scrui_tree_flow_1.nodeTop)(node) > anchorTop + 1) {
            downstream.push(node);
        }
    }
    var cursorTop = anchorTop + anchorHeight + rowGap;
    var cumulativeShift = 0;
    var removed = false;
    var modified = false;
    var replaced = false;
    for (var p = 0; p < ordered.length; p += 1) {
        var patch = ordered[p];
        var node = patch.node || {};
        record.patchIds.push(patch.patchId);
        if (patch.op === "modify_props") {
            modified = true;
            if (typeof node.visible === "boolean") {
                group.anchor.visibility = node.visible;
            }
            if (typeof node.disabled === "boolean") {
                group.anchor.enabled = !node.disabled;
            }
            if (typeof node.width === "number" && node.width > 0) {
                group.anchor.width = node.width;
            }
            if (typeof node.height === "number" && node.height > 0) {
                group.anchor.height = node.height;
            }
            if (typeof node.label === "string" || typeof node.text === "string") {
                var text = String(typeof node.label === "string" ? node.label : node.text);
                var children = Array.isArray(group.anchor.children) ? group.anchor.children : [];
                for (var c = 0; c < children.length; c += 1) {
                    if (children[c] && children[c].type === "cText") {
                        delete children[c].localeString;
                        children[c].text = text;
                        break;
                    }
                }
            }
            continue;
        }
        if (patch.op === "remove") {
            var index = parent.children.indexOf(group.anchor);
            if (index !== -1) {
                parent.children.splice(index, 1);
                removed = true;
                cumulativeShift -= anchorHeight + rowGap;
            }
            break;
        }
        if (patch.op === "replace") {
            var def_1 = buildDefinition(host, tree, patch, group.anchor, group.alias, anchorWidth, anchorHeight, group.key);
            if (!def_1) {
                continue;
            }
            def_1.left = anchorLeft;
            def_1.top = anchorTop;
            parent.children[anchorIndex] = def_1;
            group.anchor = def_1;
            replaced = true;
            cumulativeShift += (0, scrui_tree_flow_1.nodeHeight)(def_1) - anchorHeight;
            continue;
        }
        if (!(0, scrui_target_1.isInsertOp)(patch.op)) {
            continue;
        }
        var def = buildDefinition(host, tree, patch, group.anchor, group.alias, anchorWidth, anchorHeight, group.key);
        if (!def) {
            continue;
        }
        var width = (0, scrui_tree_flow_1.numeric)(def.width) !== null ? Number(def.width) : anchorWidth;
        var height = (0, scrui_tree_flow_1.numeric)(def.height) !== null ? Number(def.height) : anchorHeight;
        def.left = anchorLeft;
        def.top = Math.round(cursorTop * 10) / 10;
        def.width = width;
        def.height = height;
        parent.children.splice(anchorIndex + 1 + record.inserted.length, 0, def);
        record.inserted.push({ instanceId: Number(def.instanceID), patchId: patch.patchId, top: Number(def.top), width: width, height: height });
        cursorTop += height + rowGap;
        cumulativeShift += height + rowGap;
    }
    if (!removed && !modified && !replaced && record.inserted.length === 0 && cumulativeShift === 0) {
        return null;
    }
    if (cumulativeShift !== 0) {
        for (var i = 0; i < downstream.length; i += 1) {
            var sibling = downstream[i];
            var baseTop = (0, scrui_tree_flow_1.nodeTop)(sibling);
            sibling.top = Math.round((baseTop + cumulativeShift) * 10) / 10;
            (0, scrui_tree_flow_1.recordNodeShift)(sibling, baseTop, cumulativeShift, group.key);
            record.shifted.push({ instanceId: Number(sibling.instanceID), baseTop: baseTop, delta: cumulativeShift });
        }
        var fill = (0, scrui_tree_flow_1.findFillPanelAncestor)(tree, parent);
        if (fill && (0, scrui_tree_flow_1.numeric)(fill.height) !== null && cumulativeShift > 0) {
            var baseHeight = Number(fill.height);
            var panelShift = (0, scrui_tree_flow_1.shiftPanelLower)(tree, fill, parent, cumulativeShift, record, group.key);
            var effective = Math.max(cumulativeShift, panelShift);
            fill.height = Math.round((baseHeight + effective) * 10) / 10;
            var existing = fill.userData && typeof fill.userData === "object" ? fill.userData : {};
            existing.simoderHeightShift = { baseHeight: baseHeight, delta: effective };
            existing.simoderGroupKey = group.key;
            fill.userData = existing;
            record.background = { instanceId: (0, scrui_tree_flow_1.numeric)(fill.instanceID), baseHeight: baseHeight, delta: effective };
        }
        else if (group.alias && group.alias.containerControlId && (0, scrui_tree_flow_1.numeric)(parent.height) !== null && cumulativeShift > 0) {
            var baseHeight = Number(parent.height);
            parent.height = Math.round((baseHeight + cumulativeShift) * 10) / 10;
            var existing = parent.userData && typeof parent.userData === "object" ? parent.userData : {};
            existing.simoderHeightShift = { baseHeight: baseHeight, delta: cumulativeShift };
            existing.simoderGroupKey = group.key;
            parent.userData = existing;
            record.background = { instanceId: (0, scrui_tree_flow_1.numeric)(parent.instanceID), baseHeight: baseHeight, delta: cumulativeShift };
        }
    }
    return record;
}
/** @summary Transform one cloned raw layout tree so matching patches are instantiated natively. */
function applyPatchesToLayoutTree(host, tree, layoutPath, patches) {
    var result = { groups: [], signature: signatureOf(patches) };
    if (!tree || typeof tree !== "object" || patches.length === 0) {
        return result;
    }
    var collected = collectGroups(tree, layoutPath, patches);
    for (var g = 0; g < collected.length; g += 1) {
        var record = applyGroup(host, tree, collected[g]);
        if (record) {
            result.groups.push(record);
        }
    }
    var topShifts = [];
    var heightShifts = [];
    for (var g = 0; g < result.groups.length; g += 1) {
        var group = result.groups[g];
        for (var s = 0; s < group.shifted.length; s += 1) {
            var entry = group.shifted[s];
            var found = false;
            for (var t = 0; t < topShifts.length; t += 1) {
                if (topShifts[t].instanceId === entry.instanceId) {
                    topShifts[t].delta += entry.delta;
                    found = true;
                    break;
                }
            }
            if (!found) {
                topShifts.push({ instanceId: entry.instanceId, delta: entry.delta });
            }
        }
        if (group.background && group.background.instanceId !== null) {
            heightShifts.push({ instanceId: group.background.instanceId, delta: group.background.delta });
        }
    }
    (0, scrui_tree_flow_1.patchEmbeddedKeyframes)(tree, topShifts, heightShifts);
    return result;
}
  },
  "./reconciler/scrui-tree": function(exports, module, require) {
"use strict";
/**
 * Native SimCity collapsible folder headers (`0x99664CD5#240602255` `FE_Accordion_*` + `icn_arrow_expand.png`)
 * and selectable tree/drawer items (`0x21B0EFBC#246360711` `Tab_Btm_*_Rounded`)
 * instantiated via `window.scrui.cControlBase.Deserialize`.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderTreeFolderNode = renderTreeFolderNode;
exports.renderTreeItemNode = renderTreeItemNode;
var cva_1 = require("../utils/cva");
var scrui_layout_1 = require("./scrui-layout");
/** Render a collapsible folder row + nested child container for `NavigationDrawer` and trees. */
function renderTreeFolderNode(host, doc, patchId, node, renderChild, pushEvent) {
    var expanded = node.checked !== false;
    var depth = typeof node.min === "number" && node.min > 0 ? node.min : 0;
    var indentPx = Math.min(depth * 10, 70);
    var sourceRef = String(node.source || "0x99664CD5#240602255");
    var wrap = doc.createElement("div");
    wrap.className = (0, cva_1.cx)("simoder-tree-folder", node.className);
    if (wrap.style) {
        wrap.style.marginLeft = indentPx + "px";
    }
    var rowWrap = doc.createElement("div");
    rowWrap.className = "simoder-tree-folder-header";
    if (rowWrap.style) {
        rowWrap.style.position = "relative";
        rowWrap.style.height = "26px";
        rowWrap.style.marginBottom = "3px";
    }
    var headerBtn = (0, scrui_layout_1.renderGameLayoutNode)(host, doc, patchId, {
        value: sourceRef,
        tone: "native",
        nativeTreeFolder: true,
        selected: false,
        id: node.id,
        label: node.label || node.text || "",
        badge: node.badge,
        height: 26,
        action: node.action || "tree_toggle",
    }, pushEvent);
    rowWrap.appendChild(headerBtn);
    wrap.appendChild(rowWrap);
    if (expanded && Array.isArray(node.children) && node.children.length > 0) {
        var kidsWrap = doc.createElement("div");
        kidsWrap.className = "simoder-tree-children";
        for (var i = 0; i < node.children.length; i += 1) {
            kidsWrap.appendChild(renderChild(node.children[i]));
        }
        wrap.appendChild(kidsWrap);
    }
    return wrap;
}
/** Render a selectable `0x21B0EFBC#246360711` leaf/component row with optional subpage toggle. */
function renderTreeItemNode(host, doc, patchId, node, renderChild, pushEvent) {
    var active = node.checked === true;
    var depth = typeof node.min === "number" && node.min > 0 ? node.min : 0;
    var indentPx = Math.min(depth * 10, 80);
    var hasSubItems = Array.isArray(node.children) && node.children.length > 0;
    var subExpanded = node.minimizable !== false;
    var sourceRef = String(node.source || "0x21B0EFBC#246360711");
    var wrap = doc.createElement("div");
    wrap.className = (0, cva_1.cx)("simoder-tree-item-wrap", active ? "simoder-tree-item-active" : undefined, node.className);
    if (wrap.style) {
        wrap.style.marginLeft = indentPx + "px";
        wrap.style.marginBottom = "2px";
    }
    var row = doc.createElement("div");
    row.className = "simoder-tree-item-row";
    if (row.style) {
        row.style.position = "relative";
        row.style.height = "26px";
    }
    var itemBtn = (0, scrui_layout_1.renderGameLayoutNode)(host, doc, patchId, {
        value: sourceRef,
        tone: "native",
        nativeTreeItem: true,
        hasExpander: hasSubItems,
        selected: active,
        disabled: node.disabled === true,
        id: node.id,
        label: node.label || node.text || "",
        badge: node.badge,
        tooltip: node.tooltip || node.label,
        height: 26,
        action: node.action || "nav_select",
    }, pushEvent);
    row.appendChild(itemBtn);
    wrap.appendChild(row);
    if (hasSubItems && node.placeholder !== node.action) {
        // @summary Mount the game's accordion control for a separate examples action.
        wrap.appendChild((0, scrui_layout_1.renderGameLayoutNode)(host, doc, patchId, {
            value: "0x99664CD5#240602255",
            tone: "native",
            nativeTreeFolder: true,
            id: node.id,
            label: subExpanded ? "Collapse examples" : "Expand examples",
            tooltip: subExpanded ? "Collapse examples" : "Expand examples",
            action: node.placeholder || "tree_toggle_sub",
        }, function (eventHost, eventPatch, action, id) {
            pushEvent(eventHost, eventPatch, action, id, String(!subExpanded));
        }));
    }
    if (hasSubItems && subExpanded) {
        var kidsWrap = doc.createElement("div");
        kidsWrap.className = "simoder-tree-sub-children";
        for (var i = 0; i < node.children.length; i += 1) {
            kidsWrap.appendChild(renderChild(node.children[i]));
        }
        wrap.appendChild(kidsWrap);
    }
    return wrap;
}
  },
  "./reconciler/split-stage": function(exports, module, require) {
"use strict";
/**
 * EAWebKit-2011-safe `SplitView` (NavigationDrawer + Workspace) and `PreviewStage`
 * backed by SimCity `Panel_Background_AllRounded` and `Panel_Recessed_Background` surfaces.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.preserveSplitDrawerScroll = preserveSplitDrawerScroll;
exports.renderSplitViewNode = renderSplitViewNode;
exports.renderPreviewStageNode = renderPreviewStageNode;
/**
 * @summary Capture named SplitView drawer, content, and TreeTable scroll offsets before reconciliation.
 * @returns A function that restores the offsets on the newly mounted containers.
 */
function preserveSplitDrawerScroll(doc) {
    var selectors = [
        { attr: "data-simoder-split-drawer", sel: "[data-simoder-split-drawer]" },
        { attr: "data-simoder-split-content", sel: "[data-simoder-split-content]" },
        { attr: "data-simoder-treetable-body", sel: "[data-simoder-treetable-body]" },
    ];
    var saved = [];
    for (var s = 0; s < selectors.length; s += 1) {
        var entry = selectors[s];
        var offsets = Object.create(null);
        var nodes = doc.querySelectorAll(entry.sel);
        for (var i = 0; i < nodes.length; i += 1) {
            var el = nodes[i];
            var key = el.getAttribute(entry.attr);
            if (!key)
                continue;
            offsets[key] = el.clientHeight > 0 ? el.scrollTop : (el.hiddenScrollTop || 0);
        }
        saved.push({ attr: entry.attr, sel: entry.sel, offsets: offsets });
    }
    return function () {
        for (var s = 0; s < saved.length; s += 1) {
            var entry = saved[s];
            var mounted = doc.querySelectorAll(entry.sel);
            for (var i = 0; i < mounted.length; i += 1) {
                var el = mounted[i];
                var key = el.getAttribute(entry.attr);
                if (!key || entry.offsets[key] === undefined)
                    continue;
                el.hiddenScrollTop = entry.offsets[key];
                if (el.clientHeight > 0)
                    el.scrollTop = entry.offsets[key];
            }
        }
    };
}
/** @summary Render a SplitView with sharp Launcher surfaces and a drawer identified by its patch and node IDs. */
function renderSplitViewNode(doc, node, patchId, renderChild) {
    var collapsed = node && node.checked === true;
    var drawerW = typeof (node === null || node === void 0 ? void 0 : node.width) === "number" && node.width > 140 ? node.width : 280;
    var root = doc.createElement("div");
    root.className = "simoder-split-view Panel_Background_AllSharp simoder-sharp-surface" + (collapsed ? " simoder-split-collapsed" : "");
    if (root.style) {
        root.style.width = "100%";
        root.style.height = "100%";
    }
    var drawerWrap = doc.createElement("div");
    drawerWrap.className = "simoder-split-drawer-wrap Panel_Recessed_Background simoder-sharp-surface";
    if (node && node.id) {
        drawerWrap.setAttribute("data-simoder-split-drawer", JSON.stringify([patchId, node.id]));
    }
    if (drawerWrap.style) {
        drawerWrap.style.width = drawerW + "px";
        drawerWrap.style.display = collapsed ? "none" : "block";
    }
    var contentWrap = doc.createElement("div");
    contentWrap.className = "simoder-split-content-wrap Panel_Background_AllSharp simoder-sharp-surface";
    if (node && node.id) {
        contentWrap.setAttribute("data-simoder-split-content", JSON.stringify([patchId, node.id]));
    }
    if (contentWrap.style) {
        contentWrap.style.left = (collapsed ? 0 : drawerW) + "px";
    }
    var children = (node && node.children) || [];
    if (children[0]) {
        drawerWrap.appendChild(renderChild(children[0]));
    }
    if (children[1]) {
        contentWrap.appendChild(renderChild(children[1]));
    }
    for (var i = 2; i < children.length; i += 1) {
        contentWrap.appendChild(renderChild(children[i]));
    }
    root.appendChild(drawerWrap);
    root.appendChild(contentWrap);
    return root;
}
function renderPreviewStageNode(doc, node, renderChild) {
    var tone = node && typeof node.tone === "string" ? node.tone : "light";
    var stageCls = tone === "dark"
        ? "simoder-preview-stage Panel_Recessed_Background simoder-preview-stage-dark"
        : (tone === "contrast" || tone === "grid"
            ? "simoder-preview-stage Panel_Recessed_Background simoder-preview-stage-contrast"
            : "simoder-preview-stage BuildingRollover_Background_White");
    var hostEl = doc.createElement("div");
    hostEl.className = stageCls;
    var children = (node && node.children) || [];
    var inner = doc.createElement("div");
    inner.className = "simoder-stage-canvas";
    if (inner.style) {
        inner.style.position = "relative";
        inner.style.fontFamily = "EAAGSimCityStdBk, Arial, Helvetica, sans-serif";
    }
    for (var i = 0; i < children.length; i += 1) {
        inner.appendChild(renderChild(children[i]));
    }
    hostEl.appendChild(inner);
    return hostEl;
}
  },
  "./reconciler/tabs": function(exports, module, require) {
"use strict";
/**
 * Native SimCity `Tabs` renderer (`PaletteTab` `0xBA64B338#204051110` + `PaletteTabStrip`
 * `0xE99FFF56#5` and `HorizontalTab` `0x14AB4FC4#242222015`) backed strictly by `.layout` / `window.scrui`.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderNativeTabsNode = renderNativeTabsNode;
var scrui_layout_1 = require("./scrui-layout");
function findInstance(tree, id) {
    if (!tree || typeof tree !== "object") {
        return null;
    }
    if (String(tree.instanceID) === id) {
        return tree;
    }
    var nested = tree.children || [];
    for (var i = 0; i < nested.length; i += 1) {
        var found = findInstance(nested[i], id);
        if (found) {
            return found;
        }
    }
    return null;
}
function renderNativeTabsNode(host, doc, patchId, node, renderChild, pushEvent) {
    var el = doc.createElement("div");
    el.className = "simoder-tabs";
    var tabBar = doc.createElement("div");
    tabBar.className = "simoder-tab-bar";
    tabBar.setAttribute("role", "tablist");
    var tabItems = tabBar;
    var tabBody = doc.createElement("div");
    tabBody.className = "simoder-tab-body";
    var children = (node && node.children) || [];
    var tabs = [];
    var background = null;
    for (var i = 0; i < children.length; i += 1) {
        if (children[i] && children[i].kind === "game_layout" && children[i].id === "__simoder_tab_background") {
            background = children[i];
        }
        else {
            tabs.push(children[i]);
        }
    }
    var tabSource = (node && node.source) || "0xBA64B338#204051110";
    if (background && host && host.gameLayouts && host.gameLayouts[background.value]) {
        var original = findInstance(host.gameLayouts[background.value], String(background.label));
        if (original) {
            var decor = (0, scrui_layout_1.renderGameLayoutNode)(host, doc, patchId, { value: background.value, tone: "native", nativeDecor: true, __nativeRawTree: original }, pushEvent);
            tabBar.style.position = "relative";
            decor.style.position = "absolute";
            decor.style.left = "0";
            decor.style.top = "0";
            decor.style.height = "100%";
            decor.style.pointerEvents = "none";
            decor.style.overflow = "hidden";
            decor.style.borderRadius = "14px";
            decor.style.webkitBorderRadius = "14px";
            decor.style.opacity = "0.35";
            var backgroundControl = decor.__nativeControl;
            if (backgroundControl) {
                backgroundControl.__simoderFillHeight = true;
                backgroundControl.mRootElement.style.webkitBorderRadius = "14px";
                backgroundControl.mRootElement.style.overflow = "hidden";
            }
            tabBar.appendChild(decor);
            tabBar.style.padding = "3px 0";
            tabItems = doc.createElement("div");
            tabItems.style.position = "relative";
            tabItems.style.margin = "0 6px";
            tabBar.appendChild(tabItems);
        }
    }
    var activeId = (node && node.value) || (tabs[0] && tabs[0].id) || "";
    var activeTab = tabs[0] || null;
    for (var i = 0; i < tabs.length; i += 1) {
        if (tabs[i] && tabs[i].id === activeId) {
            activeTab = tabs[i];
        }
    }
    for (var i = 0; i < tabs.length; i += 1) {
        var tn = tabs[i];
        if (!tn) {
            continue;
        }
        var isActive = tn === activeTab;
        var nativeTab = (0, scrui_layout_1.renderGameLayoutNode)(host, doc, patchId, {
            value: tabSource,
            tone: "native",
            nativeTab: true,
            height: 28,
            tabCount: tabs.length,
            selected: isActive,
            id: tn.id,
            label: tn.label || tn.id || ("Tab " + (i + 1)),
            badge: tn.badge,
            action: (node && node.action) || tn.action || "switch_tab",
        }, function (eventHost, eventPatch, eventAction, targetId) {
            pushEvent(eventHost, eventPatch, eventAction, targetId, targetId);
        });
        tabItems.appendChild(nativeTab);
    }
    el.appendChild(tabBar);
    if (activeTab && activeTab.children) {
        for (var i = 0; i < activeTab.children.length; i += 1) {
            tabBody.appendChild(renderChild(activeTab.children[i]));
        }
    }
    el.appendChild(tabBody);
    return el;
}
  },
  "./reconciler/widgets": function(exports, module, require) {
"use strict";
/**
 * Declarative widget DOM renderer for `Simoder-Base` (strict ES5 compatible, no raw HTML,
 * zero custom imitations — every control delegates to genuine SimCity `.layout` / `scrui`).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderDeclarativeNode = renderDeclarativeNode;
var scrui_adapter_1 = require("../scrui-adapter");
var drawable_1 = require("./drawable");
var scrui_forms_1 = require("./scrui-forms");
var scrui_layout_1 = require("./scrui-layout");
var scrui_tree_1 = require("./scrui-tree");
var split_stage_1 = require("./split-stage");
var tabs_1 = require("./tabs");
var index_1 = require("../custom/index");
var DEFAULT_STANDARD_BUTTON = "0x17A4BA99#241725112";
var DEFAULT_CONFIRM_BUTTON = "0x0BDF6A39#250014816";
var DEFAULT_DANGER_BUTTON = "0x0BDF6A39#250014817";
var DEFAULT_TEXT_INPUT = "0x3C432A3C#226152775";
function appendSafeClassName(el, rawClassName) {
    if (!el || typeof rawClassName !== "string" || !rawClassName) {
        return;
    }
    var safe = rawClassName.replace(/[^A-Za-z0-9 _-]/g, "").slice(0, 256).replace(/^\s+|\s+$/g, "");
    if (safe) {
        el.className = (el.className ? el.className + " " : "") + safe;
    }
}
function toCssProperty(prop) {
    return String(prop || "").replace(/([A-Z])/g, function (_m, ch) {
        return "-" + ch.toLowerCase();
    });
}
function applySafeStyle(el, rawStyle) {
    if (!el || !el.style || !rawStyle || typeof rawStyle !== "object") {
        return;
    }
    var keys = Object.keys(rawStyle);
    for (var i = 0; i < keys.length && i < 32; i += 1) {
        var key = keys[i];
        if (!/^[A-Za-z][A-Za-z0-9-]{0,63}$/.test(key)) {
            continue;
        }
        var val = rawStyle[key];
        if (val === undefined || val === null) {
            continue;
        }
        var str = typeof val === "number" ? String(val) + "px" : String(val);
        if (!str || str.length > 128 || /[;{}<>]/.test(str) || /url\(|expression\(|javascript:|@import/i.test(str)) {
            continue;
        }
        var cssProp = toCssProperty(key);
        if (typeof el.style.setProperty === "function") {
            el.style.setProperty(cssProp, str, "");
        }
        else {
            el.style[key] = str;
        }
    }
}
function isIconButtonNode(kind, node) {
    if (kind === "icon_button") {
        return true;
    }
    if (kind !== "button" || !node) {
        return false;
    }
    if (node.tone === "icon" || node.tone === "icon-inline" || node.tone === "minimize" || node.tone === "minimize-inline") {
        return true;
    }
    if (node.icon && !node.label) {
        return true;
    }
    return false;
}
function resolveButtonSource(node) {
    if (node && typeof node.source === "string" && node.source.length > 0) {
        return node.source;
    }
    if (node && typeof node.value === "string" && node.value.length > 0) {
        return node.value;
    }
    var tone = node && typeof node.tone === "string" ? node.tone : "";
    if (tone === "danger") {
        return DEFAULT_DANGER_BUTTON;
    }
    if (tone === "primary" || tone === "confirm") {
        return DEFAULT_CONFIRM_BUTTON;
    }
    return DEFAULT_STANDARD_BUTTON;
}
/** @summary Render a node with the event writer captured by its owning patch. */
function renderDeclarativeNode(host, doc, patchId, node, pushEvent) {
    var kind = (node && node.kind) || "panel";
    var el;
    var childHost = null;
    var footerHost = null;
    var skipDefaultChildren = false;
    var customMatch = (0, index_1.renderCustomWidgetNode)(host, doc, patchId, node, function (childNode) {
        return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
    }, pushEvent);
    if (customMatch) {
        el = customMatch.el;
        skipDefaultChildren = customMatch.skipDefaultChildren;
    }
    else if (kind === "panel" && node && node.tone === "tree_folder") {
        skipDefaultChildren = true;
        el = (0, scrui_tree_1.renderTreeFolderNode)(host, doc, patchId, node, function (childNode) {
            return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
        }, pushEvent);
    }
    else if (kind === "panel" && node && node.tone === "tree_item") {
        skipDefaultChildren = true;
        el = (0, scrui_tree_1.renderTreeItemNode)(host, doc, patchId, node, function (childNode) {
            return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
        }, pushEvent);
    }
    else if (isIconButtonNode(kind, node)) {
        var tone = String(node.tone || "");
        var inferredVariant = node.variant ||
            (tone.indexOf("minimize") === 0 || node.icon === "minimize"
                ? "minimize"
                : tone.indexOf("close") === 0 || node.icon === "close"
                    ? "close"
                    : "custom");
        var inferredPlacement = node.placement ||
            (tone === "icon" || tone === "minimize" || tone === "close" ? "top-right" : undefined);
        if (inferredVariant === "custom") {
            el = (0, index_1.renderCustomRoundButtonNode)(host, doc, patchId, node, function (childNode) {
                return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
            }, pushEvent);
        }
        else {
            el = (0, scrui_adapter_1.createNativeIconButton)(host, doc, {
                variant: inferredVariant,
                icon: node.icon || null,
                shape: node.shape,
                size: node.size,
                placement: inferredPlacement,
                disabled: node.disabled === true,
                tooltip: node.tooltip || null,
                className: node.className || null,
                onActivate: function () {
                    pushEvent(host, patchId, node.action || "click", node.id || "icon_btn", null);
                },
            });
        }
    }
    else if (kind === "button" && (node.tone === "close" || node.tone === "close-inline")) {
        el = (0, scrui_adapter_1.createNativeCloseButton)(host, doc, {
            inline: node.tone === "close-inline",
            disabled: node.disabled === true,
            tooltip: node.tooltip || null,
            className: node.className || null,
            onActivate: function () {
                pushEvent(host, patchId, node.action || "close", node.id || "close_btn", null);
            },
        });
    }
    else if (kind === "button" || kind === "toolbar_button") {
        skipDefaultChildren = true;
        el = (0, scrui_layout_1.renderGameLayoutNode)(host, doc, patchId, {
            value: resolveButtonSource(node),
            tone: "native",
            id: node.id,
            label: node.label,
            badge: node.badge,
            action: node.action || "click",
            tooltip: node.tooltip,
            disabled: node.disabled === true,
            width: node.width,
            height: node.height,
            anchor: node.anchor,
            copyText: node.text,
            className: node.className,
            style: node.style,
            children: node.children,
            __nativeRenderChild: function (childNode) {
                return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
            },
        }, pushEvent);
    }
    else if (kind === "toggle" || kind === "checkbox") {
        el = (0, scrui_forms_1.renderNativeCheckboxNode)(host, doc, patchId, node, pushEvent);
    }
    else if (kind === "select") {
        el = (0, scrui_forms_1.renderNativeDropdownNode)(host, doc, patchId, node, pushEvent);
    }
    else if (kind === "slider") {
        el = (0, scrui_forms_1.renderNativeSliderNode)(host, doc, patchId, node, pushEvent);
    }
    else if (kind === "progress") {
        el = (0, scrui_forms_1.renderNativeProgressNode)(host, doc, node);
    }
    else if (kind === "input") {
        el = doc.createElement("div");
        el.className = "simoder-field";
        if (node.label) {
            var lbl = doc.createElement("div");
            lbl.className = "simoder-field-label achievementModuleTitle";
            lbl.textContent = node.label;
            el.appendChild(lbl);
        }
        var inputSource = node.source || DEFAULT_TEXT_INPUT;
        var nativeInput = (0, scrui_layout_1.renderGameLayoutNode)(host, doc, patchId, {
            value: inputSource,
            tone: "native",
            nativeInput: true,
            disabled: node.disabled,
            id: node.id,
            width: node.width,
            height: node.height,
        }, pushEvent);
        var nativeControl = nativeInput && nativeInput.__nativeControl;
        var inp_1 = (nativeControl && nativeControl.mTextElement) || null;
        if (inp_1) {
            if (typeof nativeControl.SetMaxLength === "function") {
                nativeControl.SetMaxLength(1024);
            }
            inp_1.disabled = node.disabled === true;
            inp_1.value = node.value || "";
            if (node.placeholder) {
                inp_1.placeholder = node.placeholder;
            }
            var inputTimer_1 = null;
            inp_1.oninput = function () {
                if (typeof setTimeout !== "function") {
                    return;
                }
                if (inputTimer_1 && typeof clearTimeout === "function") {
                    clearTimeout(inputTimer_1);
                }
                inputTimer_1 = setTimeout(function () {
                    pushEvent(host, patchId, node.action || "change", node.id, inp_1.value);
                }, 120);
            };
            var nativeChange_1 = inp_1.onchange;
            inp_1.onchange = function (event) {
                if (nativeChange_1) {
                    nativeChange_1.call(inp_1, event);
                }
                if (inputTimer_1 && typeof clearTimeout === "function") {
                    clearTimeout(inputTimer_1);
                    inputTimer_1 = null;
                }
                pushEvent(host, patchId, node.action || "change", node.id, inp_1.value);
            };
        }
        el.appendChild(nativeInput);
    }
    else if (kind === "split_view") {
        skipDefaultChildren = true;
        el = (0, split_stage_1.renderSplitViewNode)(doc, node, patchId, function (childNode) {
            return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
        });
    }
    else if (kind === "preview_stage") {
        skipDefaultChildren = true;
        el = (0, split_stage_1.renderPreviewStageNode)(doc, node, function (childNode) {
            return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
        });
    }
    else if (kind === "game_layout") {
        skipDefaultChildren = true;
        el = (0, scrui_layout_1.renderGameLayoutNode)(host, doc, patchId, {
            value: node.value,
            tone: node.tone,
            id: node.id,
            label: node.label,
            badge: node.badge,
            action: node.action,
            tooltip: node.tooltip,
            disabled: node.disabled === true,
            width: node.width,
            height: node.height,
            anchor: node.anchor,
            copyText: node.text,
            className: node.className,
            style: node.style,
            children: node.children,
            __nativeRenderChild: function (childNode) {
                return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
            },
        }, pushEvent);
    }
    else if (kind === "notification_indicator") {
        if (node.source) {
            el = (0, scrui_layout_1.renderGameLayoutNode)(host, doc, patchId, {
                value: node.source,
                tone: "native",
                nativeDecor: true,
                id: node.id,
                label: node.label || node.text || node.badge,
                width: node.width,
                height: node.height,
            }, pushEvent);
        }
        else {
            el = (0, index_1.renderCustomNotificationIndicatorNode)(doc, node);
        }
    }
    else if (kind === "tabs") {
        skipDefaultChildren = true;
        el = (0, tabs_1.renderNativeTabsNode)(host, doc, patchId, node, function (childNode) {
            return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
        }, pushEvent);
    }
    else if (kind === "keybind") {
        skipDefaultChildren = true;
        el = (0, index_1.renderCustomKeybindNode)(host, doc, patchId, node, function (childNode) {
            return renderDeclarativeNode(host, doc, patchId, childNode, pushEvent);
        }, pushEvent);
    }
    else if (kind === "divider") {
        el = doc.createElement("div");
        el.className = "simoder-divider HUD_Palette_Divider";
    }
    else if (kind === "badge") {
        el = doc.createElement("span");
        el.className = "simoder-badge" + (node.tone === "primary" ? " simoder-badge-ok" : (node.tone === "muted" ? " simoder-badge-muted" : ""));
        el.textContent = node.label || node.text || "";
    }
    else if (kind === "text") {
        var isSelectable = node.selectable === true || node.tone === "code";
        el = doc.createElement("div");
        el.className = (node.tone === "muted" ? "simoder-text-muted Body_10_LT_Vmid_Grey"
            : node.tone === "title" ? "simoder-text-title achievementModuleTitle"
                : node.tone === "danger" ? "simoder-text simoder-text-danger"
                    : node.tone === "code" ? "simoder-text simoder-text-code Panel_Recessed_Background"
                        : "simoder-text textPalettePanelinfoTextDark") + (isSelectable ? " simoder-text-selectable" : "");
        el.textContent = node.text || node.label || "";
    }
    else if (kind === "modal" || kind === "window") {
        el = doc.createElement("div");
        var isWindow = kind === "window";
        el.className = (isWindow ? "simoder-window" : "simoder-modal") + " Panel_Background_AllRounded";
        if (!isWindow && el.style) {
            var vw = window.innerWidth || (doc.documentElement && doc.documentElement.clientWidth) || 1280;
            var vh = window.innerHeight || (doc.documentElement && doc.documentElement.clientHeight) || 720;
            if (vw > 0) {
                var modalW = Math.min(620, Math.max(300, vw - 48));
                el.style.width = modalW + "px";
                el.style.left = Math.round((vw - modalW) / 2) + "px";
                el.style.marginLeft = "0";
            }
            if (vh > 0) {
                var modalH = Math.min(520, Math.max(320, vh - 52));
                el.style.height = modalH + "px";
                el.style.top = Math.round((vh - modalH) / 2) + "px";
                el.style.bottom = "auto";
            }
        }
        var hdrBar = doc.createElement("div");
        hdrBar.className = (isWindow ? "simoder-window-header" : "simoder-modal-header") + " Panel_Header";
        var showClose = isWindow ? (node.closable !== false && !!node.action) : !!node.action;
        if (showClose) {
            var closeEl = (0, scrui_adapter_1.createNativeCloseButton)(host, doc, {
                inline: false,
                disabled: false,
                tooltip: node.tooltip || null,
                onActivate: function () {
                    pushEvent(host, patchId, node.action, "modal_header_close", null);
                },
            });
            if (closeEl.setAttribute) {
                closeEl.setAttribute("data-simoder-target", "modal_header_close");
            }
            hdrBar.appendChild(closeEl);
        }
        var titleSpan = doc.createElement("span");
        var isTitleSelectable = node.selectable === true;
        titleSpan.className = "simoder-modal-title textRegionHeader" + (isTitleSelectable ? " simoder-modal-title-selectable" : "");
        titleSpan.textContent = node.label || "";
        hdrBar.appendChild(titleSpan);
        el.appendChild(hdrBar);
        childHost = doc.createElement("div");
        childHost.className = (isWindow ? "simoder-window-body" : "simoder-modal-body") + " Panel_Background";
        el.appendChild(childHost);
        if (node.minimizable === true) {
            var targetBody_1 = childHost;
            var minEl = (0, scrui_adapter_1.createNativeIconButton)(host, doc, {
                variant: "minimize",
                placement: "top-right",
                className: "simoder-minimize-btn",
                tooltip: "Minimize",
                onActivate: function () {
                    if (targetBody_1 && targetBody_1.style) {
                        var isHidden = targetBody_1.style.display === "none";
                        targetBody_1.style.display = isHidden ? "block" : "none";
                    }
                    pushEvent(host, patchId, "window_minimize", node.id || "window", null);
                },
            });
            hdrBar.appendChild(minEl);
        }
        if (isWindow && el.style) {
            var curX_1 = typeof node.defaultX === "number" ? node.defaultX : 120;
            var curY_1 = typeof node.defaultY === "number" ? node.defaultY : 90;
            el.style.left = curX_1 + "px";
            el.style.top = curY_1 + "px";
            if (typeof node.width === "number" && node.width > 120) {
                el.style.width = node.width + "px";
            }
            if (typeof node.height === "number" && node.height > 80 && childHost.style) {
                childHost.style.maxHeight = Math.max(60, node.height - 40) + "px";
            }
            hdrBar.onmousedown = function (e) {
                var tgt = e ? (e.target || e.srcElement) : null;
                if (tgt && tgt.className && String(tgt.className).indexOf("simoder-close-btn") !== -1) {
                    return;
                }
                if (e && e.preventDefault) {
                    e.preventDefault();
                }
                var startX = e ? e.clientX : 0;
                var startY = e ? e.clientY : 0;
                var origX = curX_1;
                var origY = curY_1;
                var onMove = function (me) {
                    curX_1 = Math.max(0, origX + ((me ? me.clientX : 0) - startX));
                    curY_1 = Math.max(0, origY + ((me ? me.clientY : 0) - startY));
                    el.style.left = curX_1 + "px";
                    el.style.top = curY_1 + "px";
                };
                var onUp = function () {
                    doc.removeEventListener("mousemove", onMove, true);
                    doc.removeEventListener("mouseup", onUp, true);
                };
                doc.addEventListener("mousemove", onMove, true);
                doc.addEventListener("mouseup", onUp, true);
            };
        }
        var mKids = node.children || [];
        var hasFooter = false;
        for (var i = 0; i < mKids.length; i += 1) {
            if (mKids[i] && mKids[i].kind === "row" && mKids[i].tone === "footer") {
                hasFooter = true;
                break;
            }
        }
        if (hasFooter) {
            footerHost = doc.createElement("div");
            footerHost.className = "simoder-modal-footer Panel_Footer";
            el.appendChild(footerHost);
        }
        else if (!isWindow) {
            childHost.className += " simoder-modal-body-nofooter";
        }
    }
    else if (kind === "hud_dock") {
        el = doc.createElement("div");
        el.className = "simoder-hud-dock Palette_tab";
    }
    else if (kind === "icon") {
        var iconSpan = doc.createElement("span");
        iconSpan.className = "simoder-icon";
        if (node.icon && String(node.icon).indexOf("javascript:") === -1) {
            var icImg = doc.createElement("img");
            icImg.src = String(node.icon);
            var iw = typeof node.width === "number" && node.width > 0 ? node.width : 20;
            var ih = typeof node.height === "number" && node.height > 0 ? node.height : 20;
            icImg.style.width = iw + "px";
            icImg.style.height = ih + "px";
            icImg.style.verticalAlign = "middle";
            iconSpan.appendChild(icImg);
        }
        if (node.tooltip && iconSpan.setAttribute) {
            iconSpan.setAttribute("title", String(node.tooltip));
        }
        el = iconSpan;
    }
    else if (kind === "row") {
        el = doc.createElement("div");
        if (node.tone === "window-controls") {
            el.className = "simoder-window-controls";
        }
        else if (node.tone === "pagination-dots") {
            el.className = "simoder-pagination-dots";
            var dOpts = node.options || [];
            var activeDotVal = node.value !== undefined && node.value !== null ? String(node.value) : "0";
            var _loop_1 = function (di) {
                var dVal = String(dOpts[di].value !== undefined ? dOpts[di].value : di);
                var dLbl = String(dOpts[di].label || ("Slide " + (di + 1)));
                var dBtn = doc.createElement("button");
                dBtn.type = "button";
                dBtn.className = "simoder-dot-btn" + (dVal === activeDotVal ? " simoder-dot-btn-active" : "");
                dBtn.setAttribute("aria-label", dLbl);
                dBtn.setAttribute("title", dLbl);
                (function (capturedVal) {
                    dBtn.onclick = function () {
                        pushEvent(host, patchId, node.action || "select_slide", node.id || "pagination", capturedVal);
                    };
                })(dVal);
                el.appendChild(dBtn);
            };
            for (var di = 0; di < dOpts.length; di += 1) {
                _loop_1(di);
            }
        }
        else {
            el.className = "simoder-row";
        }
    }
    else {
        el = doc.createElement("div");
        if (node.tone === "scroll") {
            el.className = "simoder-panel-scroll Panel_Recessed_Background";
        }
        else {
            el.className = "simoder-panel"
                + (node.tone === "danger" ? " simoder-panel-danger Rollover_Recessed" : " BuildingRollover_Background_White");
        }
        if (node.drawable && node.drawable.states && node.drawable.states.length > 0) {
            (0, drawable_1.attachGameDrawable)(doc, el, {
                kind: node.drawable.kind,
                states: node.drawable.states,
                borderWidth: node.drawable.borderWidth,
                host: host,
            });
        }
        if (node.action && (node.tone === "closable" || node.closable === true)) {
            el.className += " simoder-has-close-btn";
            var panelClose = (0, scrui_adapter_1.createNativeCloseButton)(host, doc, {
                inline: false,
                disabled: false,
                tooltip: node.tooltip || null,
                onActivate: function () {
                    pushEvent(host, patchId, node.action, node.id || "panel_close", null);
                },
            });
            el.appendChild(panelClose);
        }
        if (node.label) {
            var pTitle = doc.createElement("div");
            pTitle.className = "simoder-text-title achievementModuleTitle" + (node.selectable === true ? " simoder-text-selectable" : "");
            pTitle.textContent = node.label;
            el.appendChild(pTitle);
        }
        if (node.text) {
            var pBody = doc.createElement("div");
            pBody.className = "simoder-text textPalettePanelinfoTextDark" + (node.selectable === true ? " simoder-text-selectable" : "");
            pBody.textContent = node.text;
            el.appendChild(pBody);
        }
    }
    if (node && node.id && el.setAttribute) {
        el.setAttribute("data-simoder-target", String(node.id));
    }
    if (node && node.className) {
        appendSafeClassName(el, node.className);
    }
    if (node && node.visible === false && el.style) {
        el.style.display = "none";
    }
    if (node && node.style) {
        applySafeStyle(el, node.style);
    }
    el.__simoderStyleOverrides = (node && node.style && typeof node.style === "object") ? node.style : null;
    el.__simoderExplicitWidth = (node && typeof node.width === "number" && node.width > 0) ? node.width : null;
    el.__simoderExplicitHeight = (node && typeof node.height === "number" && node.height > 0) ? node.height : null;
    var kids = (!skipDefaultChildren && node && node.children) || [];
    for (var i = 0; i < kids.length; i += 1) {
        var kNode = kids[i];
        if ((kind === "modal" || kind === "window") && kNode && kNode.kind === "row" && kNode.tone === "footer" && footerHost) {
            footerHost.appendChild(renderDeclarativeNode(host, doc, patchId, kNode, pushEvent));
        }
        else {
            (childHost || el).appendChild(renderDeclarativeNode(host, doc, patchId, kNode, pushEvent));
        }
    }
    return el;
}
  },
  "./scrui-adapter": function(exports, module, require) {
"use strict";
/**
 * Clean-room runtime adapter for SimCity's `scrui` UI manager.
 * Extracts audio IDs, button styles, and control templates dynamically from
 * live `EAWebKit` / `gUIManager` memory without storing game assets, styles, or code in source.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.createNativeCloseButton = exports.createNativeIconButton = exports.attachNativeButtonBehavior = exports.iconButtonVariants = exports.ICON_REGISTRY = void 0;
exports.getUiManager = getUiManager;
exports.forEachControl = forEachControl;
exports.extractNativeAudioIds = extractNativeAudioIds;
exports.playSoundById = playSoundById;
exports.playNativeSound = playNativeSound;
exports.installCameraInputGuard = installCameraInputGuard;
exports.attachModalSentinel = attachModalSentinel;
function validSoundId(raw) {
    if (typeof raw === "number" && raw !== 0 && !isNaN(raw)) {
        return raw;
    }
    if (typeof raw === "string" && raw.length > 0 && raw !== "0") {
        return raw;
    }
    return null;
}
function nonEmptyString(raw) {
    if (typeof raw === "string" && raw.length > 0) {
        return raw;
    }
    return null;
}
function getUiManager() {
    var w = window;
    return w.gUIManager || (w.scrui && w.scrui.gUIManager) || null;
}
/**
 * Walk live `scrui` controls in memory (including hidden dialog/window controls)
 * bounded to prevent unbounded traversal on cyclic mocks.
 */
function forEachControl(mgr, visitor) {
    if (!mgr) {
        return;
    }
    var queue = [];
    var rootWin = typeof mgr.GetRootWindow === "function" ? mgr.GetRootWindow() : (mgr.mRootWindow || mgr.mRootControl || null);
    if (rootWin) {
        queue.push(rootWin);
    }
    if (Array.isArray(mgr.mRootWindows)) {
        for (var i = 0; i < mgr.mRootWindows.length; i += 1) {
            if (mgr.mRootWindows[i]) {
                queue.push(mgr.mRootWindows[i]);
            }
        }
    }
    var visited = 0;
    while (queue.length > 0 && visited < 768) {
        var cur = queue.shift();
        if (!cur || typeof cur !== "object") {
            continue;
        }
        visited += 1;
        if (visitor(cur) === true) {
            return;
        }
        var children = cur.mChildren;
        if (Array.isArray(children)) {
            for (var k = 0; k < children.length; k += 1) {
                if (children[k]) {
                    queue.push(children[k]);
                }
            }
        }
    }
}
function extractNativeAudioIds(host) {
    if (host.nativeAudioIds && host.nativeAudioIds.hover && host.nativeAudioIds.down) {
        return host.nativeAudioIds;
    }
    var ids = {
        hover: (host.nativeAudioIds && host.nativeAudioIds.hover) || null,
        down: (host.nativeAudioIds && host.nativeAudioIds.down) || null,
    };
    var mgr = getUiManager();
    if (mgr && typeof mgr.FindControlByID === "function") {
        var probe = mgr.FindControlByID(212665064) || mgr.FindControlByID(237051648);
        if (probe) {
            ids.hover = ids.hover || validSoundId(probe.mAudioMouseOnID);
            ids.down = ids.down || validSoundId(probe.mAudioMouseDownID);
        }
    }
    if ((!ids.hover || !ids.down) && mgr) {
        forEachControl(mgr, function (ctrl) {
            var onId = validSoundId(ctrl.mAudioMouseOnID);
            var downId = validSoundId(ctrl.mAudioMouseDownID);
            if (onId && !ids.hover) {
                ids.hover = onId;
            }
            if (downId && !ids.down) {
                ids.down = downId;
            }
            return !!(ids.hover && ids.down);
        });
    }
    if (!ids.hover || !ids.down) {
        var doc = window.document;
        var scrui = window.scrui;
        if (doc && doc.querySelectorAll) {
            var btns = doc.querySelectorAll(".cButton");
            for (var i = 0; i < btns.length; i += 1) {
                var el = btns[i];
                var ctrl = el.mControl || (scrui && typeof scrui.GetControlFromElement === "function" ? scrui.GetControlFromElement(el) : null);
                if (ctrl) {
                    var onId = validSoundId(ctrl.mAudioMouseOnID);
                    var downId = validSoundId(ctrl.mAudioMouseDownID);
                    if (onId && !ids.hover) {
                        ids.hover = onId;
                    }
                    if (downId && !ids.down) {
                        ids.down = downId;
                    }
                    if (ids.hover && ids.down) {
                        break;
                    }
                }
            }
        }
    }
    if (ids.hover || ids.down) {
        host.nativeAudioIds = ids;
    }
    return ids;
}
function fnv1Lower(raw) {
    var str = String(raw || "").toLowerCase();
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i += 1) {
        h = (((h * 0x01000193) >>> 0) ^ str.charCodeAt(i)) >>> 0;
    }
    return h >>> 0;
}
function playSoundById(soundId) {
    if (!soundId) {
        return false;
    }
    var scrui = window.scrui;
    if (!scrui || typeof scrui.Play2DSound !== "function") {
        return false;
    }
    try {
        var resolved = soundId;
        if (typeof soundId === "string") {
            resolved = typeof scrui.IDFromName === "function" ? scrui.IDFromName(soundId) : fnv1Lower(soundId);
        }
        if (!resolved || resolved === 0) {
            return false;
        }
        scrui.Play2DSound(resolved);
        return true;
    }
    catch (_e) {
        return false;
    }
}
function playNativeSound(host, kind) {
    var ids = extractNativeAudioIds(host);
    var soundId = kind === "down" ? ids.down : ids.hover;
    playSoundById(soundId);
}
function installCameraInputGuard() {
    var scrui = window.scrui;
    if (!scrui || !scrui.cUIManager || !scrui.cUIManager.prototype) {
        return;
    }
    var proto = scrui.cUIManager.prototype;
    if (proto.__simoderCameraGuardInstalled) {
        return;
    }
    proto.__simoderCameraGuardInstalled = true;
    var isSimoderBlockingVisible = function () {
        var doc = window.document;
        if (!doc || !doc.querySelectorAll) {
            return false;
        }
        var modals = doc.querySelectorAll(".simoder-modal-slot");
        for (var i = 0; i < modals.length; i += 1) {
            var el = modals[i];
            if (el && el.style && el.style.display !== "none") {
                return true;
            }
        }
        return false;
    };
    var origIsMouseInUI = proto.IsMouseInUI;
    if (typeof origIsMouseInUI === "function") {
        proto.IsMouseInUI = function () {
            if (isSimoderBlockingVisible()) {
                return true;
            }
            return origIsMouseInUI.apply(this, arguments);
        };
    }
    var origIsPointInUI = proto.IsPointInUI;
    if (typeof origIsPointInUI === "function") {
        proto.IsPointInUI = function (x, y) {
            if (isSimoderBlockingVisible()) {
                return true;
            }
            var doc = window.document;
            if (doc && typeof doc.elementFromPoint === "function") {
                var hit = doc.elementFromPoint(x, y);
                var cur = hit;
                while (cur && cur.getAttribute) {
                    var cls = cur.className || "";
                    if (cls.indexOf("simoder-window") !== -1 || cls.indexOf("simoder-hud-dock") !== -1) {
                        return true;
                    }
                    cur = cur.parentNode;
                }
            }
            return origIsPointInUI.apply(this, arguments);
        };
    }
}
function attachModalSentinel(container) {
    var mgr = getUiManager();
    container.mControl = {
        __simoderModalSentinel: true,
        mSelectable: true,
        mPrivate_IsDestroyed: false,
        ConvertAbsoluteToLocalSpace: function (x, y) {
            return [x, y];
        },
        Private_OnMouseDown: function () {
            if (mgr) {
                mgr.mAllowDefaultMouseBehavior = true;
            }
        },
        Private_OnMouseUp: function () {
            if (mgr) {
                mgr.mAllowDefaultMouseBehavior = true;
            }
        },
        Private_OnMouseMove: function () {
            if (mgr) {
                mgr.mAllowDefaultMouseBehavior = true;
            }
        },
        Private_OnGainFocus: function () { },
        Private_OnLoseFocus: function () { },
    };
}
var icon_button_1 = require("./reconciler/icon-button");
Object.defineProperty(exports, "ICON_REGISTRY", { enumerable: true, get: function () { return icon_button_1.ICON_REGISTRY; } });
Object.defineProperty(exports, "iconButtonVariants", { enumerable: true, get: function () { return icon_button_1.iconButtonVariants; } });
Object.defineProperty(exports, "attachNativeButtonBehavior", { enumerable: true, get: function () { return icon_button_1.attachNativeButtonBehavior; } });
Object.defineProperty(exports, "createNativeIconButton", { enumerable: true, get: function () { return icon_button_1.createNativeIconButton; } });
Object.defineProperty(exports, "createNativeCloseButton", { enumerable: true, get: function () { return icon_button_1.createNativeCloseButton; } });
  },
  "./scrui-utils": function(exports, module, require) {
"use strict";
/**
 * Shared `scrui` control-tree predicates and reversible geometry helpers used by the
 * universal patch framework and by phase/launcher anchors.
 *
 * All helpers tolerate partial game objects (missing methods/fields) because they are used
 * against both the live `scrui` runtime and node-based test doubles.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.getScrui = getScrui;
exports.isSimoderNode = isSimoderNode;
exports.isCtrlVisible = isCtrlVisible;
exports.containsCtrl = containsCtrl;
exports.isSimoderCtrl = isSimoderCtrl;
exports.getCtrlStyleNames = getCtrlStyleNames;
exports.isHeaderCtrl = isHeaderCtrl;
exports.findChildById = findChildById;
exports.trackAdjusted = trackAdjusted;
exports.setCtrlTop = setCtrlTop;
exports.setCtrlHeight = setCtrlHeight;
exports.readTrackedBaseTop = readTrackedBaseTop;
exports.readTrackedBaseHeight = readTrackedBaseHeight;
exports.applyShiftedTop = applyShiftedTop;
exports.applyShiftedHeight = applyShiftedHeight;
/** @summary Return the live `window.scrui` runtime or `null` when unavailable. */
function getScrui() {
    return typeof window !== "undefined" ? window.scrui : null;
}
/** @summary Report whether a DOM node belongs to a Simoder-managed slot or patch. */
function isSimoderNode(el) {
    var cur = el;
    while (cur && cur.getAttribute) {
        if (cur.getAttribute("data-simoder-slot") ||
            cur.getAttribute("data-simoder-patch") ||
            (cur.id && cur.id.indexOf("simoder-") === 0)) {
            return true;
        }
        cur = cur.parentNode;
    }
    return false;
}
/** @summary Report whether a control and all of its ancestors are visible. */
function isCtrlVisible(ctrl) {
    if (!ctrl) {
        return false;
    }
    if (typeof ctrl.GetAbsoluteVisibility === "function") {
        return !!ctrl.GetAbsoluteVisibility();
    }
    return ctrl.mIsVisible !== false;
}
/** @summary Report whether `root` is `target` or contains it in the control tree. */
function containsCtrl(root, target) {
    if (!root || !target) {
        return false;
    }
    if (typeof root.ContainsControl === "function") {
        return !!root.ContainsControl(target);
    }
    var cur = target;
    while (cur) {
        if (cur === root) {
            return true;
        }
        cur = cur.mParentControl;
    }
    return false;
}
/** @summary Report whether a control was created by the Simoder patch framework. */
function isSimoderCtrl(ctrl) {
    var el = ctrl && ctrl.mRootElement;
    return !!(el && typeof el.getAttribute === "function" && (el.getAttribute("data-simoder-patch") || (ctrl.mUserData && ctrl.mUserData.simoderPatchId)));
}
/** @summary Join the game style names of a control for class-style matching. */
function getCtrlStyleNames(ctrl) {
    if (!ctrl) {
        return "";
    }
    if (Array.isArray(ctrl.mStyleList)) {
        return ctrl.mStyleList.join(" ");
    }
    return String(ctrl.mStyleName || "");
}
/** @summary Report whether a control uses the native header background style. */
function isHeaderCtrl(ctrl) {
    return getCtrlStyleNames(ctrl).indexOf("FE_Header_BG") !== -1;
}
/** @summary Depth-first search for a control by its native control ID. */
function findChildById(root, id) {
    if (!root) {
        return null;
    }
    if (Number(root.mControlID) === id || Number(root.mID) === id) {
        return root;
    }
    var children = Array.isArray(root.mChildren) ? root.mChildren : [];
    for (var i = 0; i < children.length; i += 1) {
        var found = findChildById(children[i], id);
        if (found) {
            return found;
        }
    }
    return null;
}
function getAdjustedList(host) {
    var target = host || (typeof window !== "undefined" ? window.__simoderUiHost : null);
    if (target) {
        if (!Array.isArray(target.__simoderContainerAdjusted)) {
            target.__simoderContainerAdjusted = [];
        }
        return target.__simoderContainerAdjusted;
    }
    return [];
}
/** @summary Track a control whose geometry was shifted so it can be restored later. */
function trackAdjusted(host, ctrl) {
    if (!ctrl) {
        return;
    }
    var list = getAdjustedList(host);
    if (list.indexOf(ctrl) !== -1) {
        return;
    }
    list.push(ctrl);
}
/** @summary Move a control to a top offset while preserving its other geometry. */
function setCtrlTop(ctrl, targetTop) {
    if (!ctrl) {
        return;
    }
    var curTop = Number(ctrl.mTop || 0);
    if (Math.abs(curTop - targetTop) <= 0.5) {
        return;
    }
    if (typeof ctrl.SetPosition === "function") {
        ctrl.SetPosition(ctrl.mLeft, targetTop, ctrl.mWidth, ctrl.mHeight);
    }
    else if (typeof ctrl.SetTop === "function") {
        ctrl.SetTop(targetTop);
    }
}
/** @summary Resize a control height when the runtime supports it. */
function setCtrlHeight(ctrl, targetHeight) {
    if (!ctrl || typeof ctrl.SetHeight !== "function" || typeof ctrl.mHeight !== "number") {
        return;
    }
    if (Math.abs(ctrl.mHeight - targetHeight) <= 0.5) {
        return;
    }
    ctrl.SetHeight(targetHeight);
}
/** @summary Read the un-shifted top of a control, honouring a rest value from animations. */
function readTrackedBaseTop(ctrl, authoritativeTop) {
    if (authoritativeTop !== null && authoritativeTop !== undefined && isFinite(authoritativeTop)) {
        if (ctrl) {
            delete ctrl.__simoderOrigTop;
        }
        return authoritativeTop;
    }
    var cur = Number(ctrl.mTop || 0);
    if (typeof ctrl.__simoderAppliedTopShift === "number" && typeof ctrl.__simoderLastSetTop === "number") {
        if (Math.abs(cur - ctrl.__simoderLastSetTop) <= 1) {
            return cur - ctrl.__simoderAppliedTopShift;
        }
        return cur;
    }
    if (typeof ctrl.__simoderOrigTop === "number") {
        var legacyBase = ctrl.__simoderOrigTop;
        delete ctrl.__simoderOrigTop;
        return legacyBase;
    }
    return cur;
}
/** @summary Read the un-shifted height of a control, honouring a rest value from animations. */
function readTrackedBaseHeight(ctrl, authoritativeHeight) {
    if (authoritativeHeight !== null && authoritativeHeight !== undefined && isFinite(authoritativeHeight)) {
        if (ctrl) {
            delete ctrl.__simoderOrigHeight;
        }
        return authoritativeHeight;
    }
    var cur = Number(ctrl.mHeight || 0);
    if (typeof ctrl.__simoderAppliedHeightShift === "number" && typeof ctrl.__simoderLastSetHeight === "number") {
        if (Math.abs(cur - ctrl.__simoderLastSetHeight) <= 1) {
            return cur - ctrl.__simoderAppliedHeightShift;
        }
        return cur;
    }
    if (typeof ctrl.__simoderOrigHeight === "number") {
        var legacyBase = ctrl.__simoderOrigHeight;
        delete ctrl.__simoderOrigHeight;
        return legacyBase;
    }
    return cur;
}
/** @summary Apply and remember a reversible top shift to one control. */
function applyShiftedTop(host, ctrl, baseTop, shiftDelta) {
    var targetTop = Math.round((baseTop + shiftDelta) * 10) / 10;
    setCtrlTop(ctrl, targetTop);
    ctrl.__simoderBaseTop = baseTop;
    ctrl.__simoderAppliedTopShift = shiftDelta;
    ctrl.__simoderLastSetTop = Number(ctrl.mTop !== undefined ? ctrl.mTop : targetTop);
    trackAdjusted(host, ctrl);
}
/** @summary Apply and remember a reversible height change to one control. */
function applyShiftedHeight(host, ctrl, baseHeight, heightDelta) {
    var targetHeight = Math.round(baseHeight + heightDelta);
    setCtrlHeight(ctrl, targetHeight);
    ctrl.__simoderBaseHeight = baseHeight;
    ctrl.__simoderAppliedHeightShift = heightDelta;
    ctrl.__simoderLastSetHeight = Number(ctrl.mHeight !== undefined ? ctrl.mHeight : targetHeight);
    trackAdjusted(host, ctrl);
}
  },
  "./ui-actions": function(exports, module, require) {
"use strict";
/**
 * Mod-requested UI actions from the host sync packet.
 *
 * Host carries only an owner-bound, generic map `uiActions: { [actionId]: true }`; the semantics
 * of each action id are owned here (Base UI). The closed id set currently contains
 * `"intro.skip"`. Unknown ids are ignored. The legacy `skipIntro` boolean is accepted as an
 * alias for `"intro.skip"` during the transition.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.UI_ACTION_INTRO_SKIP = void 0;
exports.requestsIntroSkip = requestsIntroSkip;
exports.applyUiActions = applyUiActions;
/** Generic mod-requested UI action id that skips the startup intro movie. */
exports.UI_ACTION_INTRO_SKIP = "intro.skip";
/** Whether the packet requests skipping the startup intro movie. */
function requestsIntroSkip(packet) {
    if (!packet || typeof packet !== "object") {
        return false;
    }
    var actions = packet.uiActions && typeof packet.uiActions === "object" ? packet.uiActions : null;
    if (actions && actions[exports.UI_ACTION_INTRO_SKIP] === true) {
        return true;
    }
    return packet.skipIntro === true;
}
/**
 * Apply the requested intro-skip behavior in the game page. Returns `true` when the request was
 * present and the game globals were reachable; all game behavior stays in this Base module.
 */
function applyUiActions(host, packet) {
    if (!requestsIntroSkip(packet)) {
        return false;
    }
    var w = window;
    var sim = w.simcity || null;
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
        var curtainProto = sim.cCurtainUIHandler.prototype;
        curtainProto.Show = function () {
            if (sim.cLauncher3D) {
                sim.cLauncher3D.mSkipIntroMovie = true;
            }
            if (sim.gSessionManager && typeof sim.gSessionManager.SetSkipMovie === "function") {
                sim.gSessionManager.SetSkipMovie(true);
            }
            if (typeof this.OnIntroMovieStop === "function") {
                this.OnIntroMovieStop();
            }
        };
        curtainProto.PlayIntroMovie = function () {
            this.mMoviePlaying = false;
            if (typeof this.DestroyListeners === "function") {
                this.DestroyListeners();
            }
            if (typeof this.OnIntroMovieStop === "function") {
                this.OnIntroMovieStop();
            }
        };
    }
    if (sim.gCurtainUIHandler && sim.gCurtainUIHandler.mMoviePlaying && typeof sim.gCurtainUIHandler.StopIntroMovie === "function") {
        sim.gCurtainUIHandler.StopIntroMovie();
    }
    return true;
}
  },
  "./utils/cva": function(exports, module, require) {
"use strict";
/**
 * Lightweight, zero-dependency, ES5-compatible `cx`, `cva`, and `animationVariants`
 * utilities for declarative class composition in `Simoder-Base`.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.animationVariants = void 0;
exports.cx = cx;
exports.cva = cva;
function appendClass(out, value) {
    if (!value) {
        return;
    }
    if (typeof value === "string" || typeof value === "number") {
        var s = String(value).replace(/^\s+|\s+$/g, "");
        if (s) {
            out.push(s);
        }
        return;
    }
    if (Object.prototype.toString.call(value) === "[object Array]") {
        var arr = value;
        for (var i = 0; i < arr.length; i += 1) {
            appendClass(out, arr[i]);
        }
        return;
    }
    if (typeof value === "object") {
        var obj = value;
        for (var key in obj) {
            if (Object.prototype.hasOwnProperty.call(obj, key) && obj[key]) {
                out.push(key);
            }
        }
    }
}
/**
 * Join class names conditionally (ES5-compatible `clsx` equivalent).
 */
function cx() {
    var _inputs = [];
    for (var _i = 0; _i < arguments.length; _i++) {
        _inputs[_i] = arguments[_i];
    }
    var out = [];
    for (var i = 0; i < arguments.length; i += 1) {
        appendClass(out, arguments[i]);
    }
    return out.join(" ");
}
/**
 * Create a variant-driven class builder (ES5-compatible `cva` equivalent).
 */
function cva(base, config) {
    var variants = (config && config.variants) || {};
    var defaults = (config && config.defaultVariants) || {};
    return function (props) {
        var classes = [base];
        var p = props || {};
        for (var key in variants) {
            if (!Object.prototype.hasOwnProperty.call(variants, key)) {
                continue;
            }
            var variantMap = variants[key];
            var selected = p[key] !== undefined && p[key] !== null
                ? p[key]
                : defaults[key];
            if (selected !== undefined && selected !== null && Object.prototype.hasOwnProperty.call(variantMap, String(selected))) {
                classes.push(variantMap[String(selected)]);
            }
        }
        if (p.className) {
            classes.push(p.className);
        }
        return cx.apply(null, classes);
    };
}
exports.animationVariants = cva("", {
    variants: {
        animate: {
            none: "",
            fade: "simoder-anim-fade",
            "slide-up": "simoder-anim-slide-up",
            "slide-down": "simoder-anim-slide-down",
            scale: "simoder-anim-scale",
        },
    },
    defaultVariants: { animate: "none" },
});
  },
  "./utils/slider-drag": function(exports, module, require) {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.attachLiveSliderBehavior = attachLiveSliderBehavior;
var scrui_adapter_1 = require("../scrui-adapter");
/**
 * Attach throttled live-emit pointer dragging and keyboard stepping to a native or custom slider.
 * Rebinds `syncVisual` across mid-drag DOM reconciliations so holding LPM updates both visuals and Luau state live.
 */
function attachLiveSliderBehavior(cfg) {
    var dragKey = String(cfg.patchId) + "::" + String(cfg.sliderId || "slider");
    var currentVal = cfg.initialValue;
    if (cfg.host && cfg.host.activeSliderDrag && cfg.host.activeSliderDrag.key === dragKey) {
        currentVal = cfg.host.activeSliderDrag.value;
        cfg.host.activeSliderDrag.syncVisual = cfg.syncVisual;
    }
    cfg.syncVisual(currentVal);
    if (cfg.disabled) {
        return;
    }
    var snapValue = function (raw) {
        var clamped = Math.max(cfg.min, Math.min(cfg.max, raw));
        var steps = Math.round((clamped - cfg.min) / cfg.step);
        return Math.max(cfg.min, Math.min(cfg.max, Number((cfg.min + steps * cfg.step).toFixed(4))));
    };
    cfg.interactiveEl.onmousedown = function (e) {
        if (e && typeof e.button === "number" && e.button !== 0) {
            return;
        }
        if (e && e.preventDefault) {
            e.preventDefault();
        }
        var startRect = cfg.getTrackRect();
        var boxLeft = startRect.left;
        var boxW = startRect.width > 0 ? startRect.width : cfg.fallbackTrackWidth;
        var rawKnobW = cfg.getKnobWidth();
        var effKnobW = rawKnobW > 4 ? rawKnobW : cfg.fallbackKnobWidth;
        var valueFromClientX = function (clientX) {
            var rel = (clientX - boxLeft - effKnobW / 2) / Math.max(1, boxW - effKnobW);
            return cfg.min + Math.max(0, Math.min(1, rel)) * (cfg.max - cfg.min);
        };
        var dragState = {
            key: dragKey,
            value: currentVal,
            syncVisual: cfg.syncVisual,
        };
        if (cfg.host) {
            cfg.host.activeSliderDrag = dragState;
        }
        var lastEmittedVal = currentVal;
        var lastEmitMs = 0;
        var trailingTimer = null;
        var emitNow = function (val) {
            if (trailingTimer && typeof clearTimeout === "function") {
                clearTimeout(trailingTimer);
                trailingTimer = null;
            }
            if (val === lastEmittedVal) {
                return;
            }
            lastEmittedVal = val;
            lastEmitMs = Date.now();
            cfg.pushEvent(cfg.host, cfg.patchId, cfg.action, cfg.sliderId, String(val));
        };
        var updateFromPointer = function (clientX, immediate) {
            var snapped = snapValue(valueFromClientX(clientX));
            currentVal = snapped;
            dragState.value = snapped;
            dragState.syncVisual(snapped);
            if (snapped === lastEmittedVal) {
                return;
            }
            var elapsed = Date.now() - lastEmitMs;
            if (immediate || elapsed >= 24 || typeof setTimeout !== "function") {
                emitNow(snapped);
            }
            else if (!trailingTimer) {
                trailingTimer = setTimeout(function () {
                    trailingTimer = null;
                    emitNow(dragState.value);
                }, Math.max(8, 24 - elapsed));
            }
        };
        (0, scrui_adapter_1.playSoundById)("play_clickd");
        updateFromPointer(e ? e.clientX : 0, true);
        if (!cfg.doc.addEventListener) {
            return;
        }
        var onMove = function (me) {
            updateFromPointer(me ? me.clientX : 0, false);
        };
        var onUp = function (ue) {
            cfg.doc.removeEventListener("mousemove", onMove, true);
            cfg.doc.removeEventListener("mouseup", onUp, true);
            if (trailingTimer && typeof clearTimeout === "function") {
                clearTimeout(trailingTimer);
                trailingTimer = null;
            }
            var finalVal = snapValue(valueFromClientX(ue ? ue.clientX : 0));
            currentVal = finalVal;
            dragState.value = finalVal;
            dragState.syncVisual(finalVal);
            if (cfg.host && cfg.host.activeSliderDrag === dragState) {
                cfg.host.activeSliderDrag = null;
            }
            (0, scrui_adapter_1.playSoundById)("play_clickc");
            emitNow(finalVal);
        };
        cfg.doc.addEventListener("mousemove", onMove, true);
        cfg.doc.addEventListener("mouseup", onUp, true);
    };
    cfg.interactiveEl.onkeydown = function (e) {
        var code = e ? (e.keyCode || e.which) : 0;
        var next = null;
        if (code === 37 || code === 40) {
            next = snapValue(currentVal - cfg.step);
        }
        else if (code === 39 || code === 38) {
            next = snapValue(currentVal + cfg.step);
        }
        else if (code === 36) {
            next = cfg.min;
        }
        else if (code === 35) {
            next = cfg.max;
        }
        if (next === null) {
            return;
        }
        if (e && e.preventDefault) {
            e.preventDefault();
        }
        (0, scrui_adapter_1.playSoundById)("play_clickc");
        currentVal = next;
        cfg.syncVisual(next);
        cfg.pushEvent(cfg.host, cfg.patchId, cfg.action, cfg.sliderId, String(next));
    };
}
  },
  "./styles.css": function(exports, module) { module.exports = { __esModule: true, default: "/* Clean-room Simoder layout & slot geometry primitives (visuals come exclusively from SimCity CSS & scrui) */ [data-simoder-slot],[data-simoder-slot] *,[data-simoder-slot] *:focus,[data-simoder-slot] *:active,.simoder-modal-slot,.simoder-modal-slot *,.simoder-modal-slot *:focus,.simoder-modal-slot *:active,.simoder-region-tile-btn,.simoder-region-tile-btn:focus,.simoder-region-tile-btn:active,.simoder-close-btn,.simoder-close-btn:focus,.simoder-icon-btn,.simoder-icon-btn:focus{outline:none !important;outline-width:0 !important;-webkit-tap-highlight-color:rgba(0,0,0,0);} .simoder-slot-launcher{position:fixed;left:305px;bottom:8px;z-index:10;font-family:EAAGSimCityStdBk,Arial,Helvetica,sans-serif;} .simoder-slot-launcher>*{pointer-events:auto;display:inline-block;margin:0 4px;} .simoder-slot-hub{position:fixed;left:44px;bottom:84px;z-index:99980;font-family:EAAGSimCityStdBk,Arial,Helvetica,sans-serif;display:none;} .simoder-slot-region{position:fixed;z-index:99982;font-family:EAAGSimCityStdBk,Arial,Helvetica,sans-serif;display:none;} .simoder-region-tile-btn{position:absolute;right:6px;bottom:6px;z-index:25;padding:3px 9px;font-family:EAAGSimCityStdBk,Arial,Helvetica,sans-serif;font-size:11px;font-weight:bold;text-transform:uppercase;letter-spacing:0.3px;border:1px solid #95a0ac;cursor:inherit;outline:none;} .simoder-slot-ingame{position:fixed;z-index:99980;font-family:EAAGSimCityStdBk,Arial,Helvetica,sans-serif;display:none;} .simoder-slot-hud-top{position:fixed;top:10px;left:50%;margin-left:-240px;width:480px;z-index:15000;pointer-events:none;text-align:center;} .simoder-slot-hud-top>*{pointer-events:auto;display:inline-block;margin:0 4px;} .simoder-slot-hud-dock{position:fixed;left:16px;top:120px;z-index:15000;pointer-events:auto;} .simoder-slot-hud-windows{position:fixed;left:0;top:0;width:0;height:0;z-index:18000;pointer-events:none;} .simoder-modal-slot{position:fixed;top:0;left:0;right:0;bottom:0;z-index:99990;background:rgba(18,22,26,0.68);font-family:EAAGSimCityStdBk,Arial,Helvetica,sans-serif;overflow:hidden;} .simoder-modal{position:fixed;top:28px;left:50%;width:620px;margin-left:-310px;overflow:hidden;box-sizing:border-box;font-family:EAAGSimCityStdBk,Arial,Helvetica,sans-serif;} .simoder-window{position:fixed;min-width:260px;min-height:140px;overflow:hidden;box-sizing:border-box;font-family:EAAGSimCityStdBk,Arial,Helvetica,sans-serif;pointer-events:auto;} .simoder-window-header{position:relative;height:32px;line-height:32px;padding:0 58px 0 12px;cursor:default;-webkit-user-select:none;user-select:none;} .simoder-window-body{padding:10px 12px;overflow-y:auto;box-sizing:border-box;} .simoder-modal-header{position:relative;height:40px;line-height:40px;padding:0 44px;box-sizing:border-box;} .simoder-modal-title{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;-webkit-user-select:none;user-select:none;cursor:default;} .simoder-modal-title-selectable{-webkit-user-select:text;user-select:text;cursor:text;} .simoder-close-btn,.simoder-icon-btn{position:absolute;top:8px;right:8px;left:auto;bottom:auto;width:22px;height:22px;margin:0;padding:0;display:block;z-index:10;cursor:inherit;pointer-events:auto;outline:none;-webkit-user-select:none;box-sizing:border-box;} .simoder-modal-header>.simoder-close-btn{top:9px;right:10px;} .simoder-modal-header>.simoder-minimize-btn{top:9px;right:36px;} .simoder-window-header>.simoder-close-btn{top:5px;right:6px;} .simoder-window-header>.simoder-minimize-btn{top:5px;right:32px;} .simoder-close-btn-inline{position:relative;top:auto;right:auto;display:inline-block;vertical-align:middle;} .simoder-close-btn-disabled{opacity:0.6;} .simoder-icon-btn-round{-webkit-border-radius:9999px;border-radius:9999px;} .simoder-icon-btn-square{-webkit-border-radius:4px;border-radius:4px;} .simoder-icon-btn-sm{width:18px;height:18px;line-height:16px;font-size:12px;} .simoder-icon-btn-md{width:22px;height:22px;line-height:20px;font-size:15px;} .simoder-icon-btn-lg{width:28px;height:28px;line-height:26px;font-size:18px;} .simoder-icon-btn-img{display:block;width:100%;height:100%;pointer-events:none;} .simoder-window-controls{position:absolute;top:5px;right:6px;display:inline-block;vertical-align:middle;white-space:nowrap;} .simoder-window-controls>.simoder-icon-btn{position:relative;top:auto;right:auto;display:inline-block;vertical-align:middle;margin-left:4px;} .simoder-window-controls-inline{position:relative;top:auto;right:auto;} .simoder-has-close-btn{position:relative;padding-right:34px;} .simoder-close-btn-glyph,.simoder-icon-btn-glyph{display:block;line-height:inherit;text-align:center;pointer-events:none;} .simoder-modal-body{position:absolute;top:40px;left:0;right:0;bottom:46px;padding:10px 14px;overflow-y:auto;box-sizing:border-box;} .simoder-modal-body-nofooter{bottom:0;} .simoder-modal-footer{position:absolute;left:0;right:0;bottom:0;height:46px;padding:9px 14px;text-align:right;box-sizing:border-box;} .simoder-modal-footer .simoder-row{margin:0;} .simoder-modal-footer .simoder-row>*{margin-right:0;margin-left:8px;} .simoder-panel{position:static;padding:8px 10px;margin:6px 0;-webkit-user-select:none;user-select:none;cursor:default;} .simoder-panel-scroll{max-height:260px;overflow-y:auto;padding:6px;margin:6px 0 0 0;box-sizing:border-box;-webkit-user-select:none;user-select:none;cursor:default;} .simoder-panel-scroll>.simoder-panel:first-child{margin-top:0;} .simoder-panel-scroll>.simoder-panel:last-child{margin-bottom:0;} .simoder-panel-danger{border-left:4px solid #c93d32;-webkit-user-select:none;user-select:none;cursor:default;} .simoder-row{margin:5px 0;} .simoder-row>*{display:inline-block;vertical-align:middle;margin-right:8px;} .simoder-row>.simoder-close-btn{display:block;margin-right:0;} .simoder-row>.simoder-close-btn-inline{display:inline-block;margin-right:6px;} .simoder-badge{position:relative;z-index:2;background:#d94235;color:#ffffff;-webkit-border-radius:9px;border-radius:9px;padding:1px 6px;margin-left:6px;font-size:10px;font-weight:bold;vertical-align:middle;-webkit-user-select:none;user-select:none;cursor:default;} .simoder-notification-indicator{position:absolute;top:-4px;right:-4px;min-width:8px;height:8px;padding:0 3px;line-height:8px;margin-left:0;pointer-events:none;} .simoder-badge-ok{background:#2d9620;} .simoder-badge-muted{background:#667788;} .simoder-text{margin-bottom:4px;text-align:left;-webkit-user-select:none;user-select:none;cursor:default;} .simoder-text-muted{margin-bottom:4px;word-break:break-word;text-align:left;-webkit-user-select:none;user-select:none;cursor:default;} .simoder-text-title{margin-bottom:4px;text-align:left;-webkit-user-select:none;user-select:none;cursor:default;} .simoder-text-danger{color:#b91c1c;font-weight:bold;-webkit-user-select:none;user-select:none;cursor:default;} .simoder-text-code{font-family:\"Lucida Typewriter Std\",Consolas,monospace;font-size:12px;line-height:17px;white-space:pre-wrap;word-break:break-word;padding:8px 10px;-webkit-user-select:text;user-select:text;cursor:text;} .simoder-text-selectable{-webkit-user-select:text;user-select:text;cursor:text;} .simoder-divider{width:100%;height:2px;margin:6px 0;} .simoder-field{margin:6px 0;} .simoder-field-label{margin-bottom:3px;text-align:left;} .simoder-native-input{width:100%;height:100%;margin:0;padding:0 8px;border:0;outline:none;box-sizing:border-box;-webkit-user-select:text !important;user-select:text !important;pointer-events:auto !important;} .simoder-tab-bar{margin-bottom:8px;} .simoder-mods-tabs .simoder-tab-bar{padding:3px 0;} .simoder-pagination-dots{text-align:center;margin:6px 0;} .simoder-dot-btn{display:inline-block;width:10px;height:10px;padding:0;margin:0 4px;border:1px solid #8a96a3;-webkit-border-radius:9999px;border-radius:9999px;background:#d0d7de;cursor:inherit;outline:none;} .simoder-dot-btn-active{width:12px;height:12px;background:#20a4ea;border-color:#0d80c4;} .simoder-hud-dock{padding:6px;} .simoder-app-window-slot{position:relative;width:100%;height:100%;font-family:EAAGSimCityStdBk,Arial,Helvetica,sans-serif;overflow:hidden;box-sizing:border-box;border:1px solid #5a6672;-webkit-box-shadow:inset 0 0 0 1px rgba(255,255,255,0.65);box-shadow:inset 0 0 0 1px rgba(255,255,255,0.65);-webkit-border-radius:0;border-radius:0;background:#eaeef2;} .simoder-sharp-surface,.simoder-sharp-header{-webkit-border-radius:0 !important;border-radius:0 !important;} .simoder-launcher-shell{position:relative;width:100%;height:100%;overflow:hidden;box-sizing:border-box;-webkit-border-radius:0;border-radius:0;} .simoder-launcher-shell-body{position:absolute;top:34px;left:0;right:0;bottom:0;overflow:hidden;box-sizing:border-box;} .simoder-custom-appbar{position:relative;width:100%;z-index:20;box-sizing:border-box;border-bottom:1px solid #9aa6b2;-webkit-user-select:none;user-select:none;} .simoder-custom-appbar-top{position:relative;height:33px;line-height:33px;padding:0 150px 0 12px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;cursor:default;} .simoder-custom-appbar-title{display:inline-block;vertical-align:middle;font-weight:bold;} .simoder-custom-appbar-toolbar{padding:6px 10px;border-top:1px solid rgba(140,153,166,0.45);background:rgba(240,244,247,0.85);} .simoder-custom-appbar-toolbar .simoder-row{margin:0;} .simoder-window-controls-tray{position:absolute;top:0;right:0;z-index:25;} .simoder-custom-btn,.simoder-custom-round-btn{-webkit-user-select:none;user-select:none;} .simoder-custom-btn-disabled,.simoder-custom-round-btn.simoder-close-btn-disabled{opacity:0.65;} .simoder-custom-combobox-sep-dark{background:rgba(128,128,128,0.45);} .simoder-custom-combobox-sep-light{background:rgba(255,255,255,0.75);} .simoder-combobox-portal{border:1px solid #5a6672;-webkit-box-shadow:0 4px 12px rgba(0,0,0,0.35);box-shadow:0 4px 12px rgba(0,0,0,0.35);background:#f2f5f8;} .simoder-combobox-option{padding:5px 10px;font-family:EAAGSimCityStdBk,Arial,Helvetica,sans-serif;font-size:12px;color:#265e94;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-bottom:1px solid rgba(160,172,184,0.28);} .simoder-combobox-option-active{background:#dce9f5;color:#143e66;} .simoder-combobox-option-selected{font-weight:bold;background:#1ebcff;color:#ffffff;} .simoder-custom-slider-track{border:1px solid rgba(90,102,114,0.65);background:#bfc8d2;} .simoder-custom-slider-fill{background:#1ebcff;} .simoder-custom-progress-track{border:1px solid rgba(90,102,114,0.55);} .simoder-treetable{position:relative;width:100%;box-sizing:border-box;border:1px solid #8c99a6;background:#eef2f5;-webkit-border-radius:0;border-radius:0;outline:none;} .simoder-treetable-body{overflow-y:auto;overflow-x:hidden;max-height:360px;} .simoder-treetable-grid{width:100%;table-layout:fixed;border-collapse:collapse;border-spacing:0;} .simoder-treetable-thead th{position:sticky;top:0;z-index:3;background:#e3e8ee;border-bottom:1px solid #8c99a6;} .simoder-treetable-th{padding:5px 8px;font-size:11px;font-weight:bold;text-align:left;color:#265e94;border-right:1px solid rgba(140,153,166,0.45);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;box-sizing:border-box;} .simoder-treetable-th:last-child{border-right:none;} .simoder-treetable-row{cursor:pointer;background:#f7f9fb;} .simoder-treetable-row:hover{background:#e4eff8;} .simoder-treetable-row-active{background:#1ebcff !important;color:#ffffff !important;} .simoder-treetable-row-active .simoder-treetable-label,.simoder-treetable-row-active .simoder-treetable-cell-text{color:#ffffff !important;} .simoder-treetable-row-disabled{opacity:0.55;cursor:default;} .simoder-treetable-cell{padding:4px 8px;font-size:12px;color:#2d4862;border-right:1px solid rgba(140,153,166,0.42);border-bottom:1px solid rgba(140,153,166,0.35);vertical-align:middle;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;box-sizing:border-box;} .simoder-treetable-cell:last-child{border-right:none;} .simoder-treetable-tree-line{position:relative;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;box-sizing:border-box;} .simoder-treetable-expander{display:inline-block;width:16px;height:16px;line-height:16px;text-align:center;vertical-align:middle;margin-right:3px;cursor:pointer;} .simoder-treetable-expander-empty{cursor:default;} .simoder-treetable-label,.simoder-treetable-cell-text{vertical-align:middle;} .simoder-treetable-badge{position:absolute;right:2px;top:50%;margin-top:-8px;margin-left:0;} .simoder-checkbox-row{position:relative;width:100%;max-width:100%;min-height:28px;padding:4px 34px 4px 0;box-sizing:border-box;border-bottom:1px solid rgba(140,153,166,0.35);} .simoder-checkbox-label{display:inline-block;max-width:100%;line-height:20px;vertical-align:middle;word-wrap:break-word;} .simoder-accordion{width:100%;box-sizing:border-box;border:1px solid #8c99a6;background:#f4f6f8;} .simoder-accordion-item{border-bottom:1px solid rgba(140,153,166,0.45);} .simoder-accordion-item:last-child{border-bottom:none;} .simoder-accordion-header{position:relative;height:26px;line-height:26px;padding:0 28px 0 10px;cursor:pointer;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;-webkit-user-select:none;user-select:none;box-sizing:border-box;} .simoder-accordion-header-disabled{opacity:0.55;cursor:default;} .simoder-accordion-title{vertical-align:middle;} .simoder-accordion-body{padding:8px 10px;border-top:1px solid rgba(140,153,166,0.35);box-sizing:border-box;} .simoder-split-view{position:relative;width:100%;height:100%;min-height:420px;box-sizing:border-box;overflow:hidden;} .simoder-split-drawer-wrap{position:absolute;top:0;left:0;bottom:0;width:304px;overflow:hidden;padding:8px;box-sizing:border-box;border-right:1px solid #9aa6b2;-webkit-border-radius:0;border-radius:0;} .simoder-split-content-wrap{position:absolute;top:0;right:0;bottom:0;left:304px;overflow-y:auto;overflow-x:hidden;padding:10px 14px;box-sizing:border-box;-webkit-border-radius:0;border-radius:0;} .simoder-nav-drawer{position:relative;height:100%;padding:6px;margin:0;box-sizing:border-box;} .simoder-nav-drawer>.simoder-field{margin:0;width:100%;box-sizing:border-box;} .simoder-nav-drawer>.simoder-treetable{position:absolute;top:44px;left:6px;right:6px;bottom:6px;width:auto;margin-top:0;} .simoder-nav-drawer .simoder-treetable-body{position:absolute;top:0;left:0;right:0;bottom:0;max-height:none;} .simoder-split-content{padding:6px;margin:0;box-sizing:border-box;max-width:100%;} .simoder-tree-folder{margin:2px 0;} .simoder-tree-children,.simoder-tree-sub-children{margin-top:1px;} .simoder-preview-stage{position:relative;padding:18px;margin:8px 0;min-height:130px;max-width:100%;overflow-x:auto;box-sizing:border-box;} .simoder-btn>.simoder-custom-notification,.simoder-custom-btn>.simoder-custom-notification,.simoder-custom-tab>.simoder-custom-notification{position:absolute !important;top:-5px;right:-5px;z-index:4;pointer-events:none;} .simoder-custom-tabs-bar{margin-bottom:8px;} .simoder-preview-stage-dark{background:#182028;color:#e8eef4;} .simoder-preview-stage-contrast{background:#cfd8e3;color:#1f2b37;} .simoder-game-layout{position:relative;overflow:hidden;box-sizing:border-box;margin:4px 0;} .simoder-scrui-el{position:absolute;box-sizing:border-box;} .simoder-scrui-text{position:relative;width:100%;height:100%;overflow:hidden;} .pinTopLeft,.pinTop,.pinTopRight,.pinRight,.pinBottomRight,.pinBottom,.pinBottomLeft,.pinLeft,.pinCenter{position:absolute;pointer-events:none;} @-webkit-keyframes simoderFadeIn{from{opacity:0;}to{opacity:1;}} @-webkit-keyframes simoderSlideUp{from{opacity:0;-webkit-transform:translateY(8px);}to{opacity:1;-webkit-transform:translateY(0);}} @-webkit-keyframes simoderSlideDown{from{opacity:0;-webkit-transform:translateY(-8px);}to{opacity:1;-webkit-transform:translateY(0);}} @-webkit-keyframes simoderScaleIn{from{opacity:0;-webkit-transform:scale(0.94);}to{opacity:1;-webkit-transform:scale(1);}} .simoder-anim-fade{-webkit-animation:simoderFadeIn 180ms ease-out;} .simoder-anim-slide-up{-webkit-animation:simoderSlideUp 220ms ease-out;} .simoder-anim-slide-down{-webkit-animation:simoderSlideDown 220ms ease-out;} .simoder-anim-scale{-webkit-animation:simoderScaleIn 180ms ease-out;} .block{display:block;}.inline-block{display:inline-block;}.hidden{display:none;} .text-left{text-align:left;}.text-center{text-align:center;}.text-right{text-align:right;} .font-bold{font-weight:bold;}.font-normal{font-weight:normal;}.uppercase{text-transform:uppercase;} .text-xs{font-size:11px;}.text-sm{font-size:12px;}.text-base{font-size:14px;} .truncate{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;} .w-full{width:100%;box-sizing:border-box;}.w-half{width:50%;box-sizing:border-box;} .rounded-none{-webkit-border-radius:0;border-radius:0;}.rounded-sm{-webkit-border-radius:2px;border-radius:2px;}.rounded-md{-webkit-border-radius:4px;border-radius:4px;}.rounded-full{-webkit-border-radius:999px;border-radius:999px;} .opacity-50{opacity:0.5;}.opacity-75{opacity:0.75;}.opacity-100{opacity:1;} .p-0{padding:0;}.p-1{padding:4px;}.p-2{padding:8px;}.p-3{padding:12px;}.p-4{padding:16px;} .px-0{padding-left:0;padding-right:0;}.px-1{padding-left:4px;padding-right:4px;}.px-2{padding-left:8px;padding-right:8px;}.px-3{padding-left:12px;padding-right:12px;}.px-4{padding-left:16px;padding-right:16px;} .py-0{padding-top:0;padding-bottom:0;}.py-1{padding-top:4px;padding-bottom:4px;}.py-2{padding-top:8px;padding-bottom:8px;}.py-3{padding-top:12px;padding-bottom:12px;}.py-4{padding-top:16px;padding-bottom:16px;} .m-0{margin:0;}.m-1{margin:4px;}.m-2{margin:8px;}.m-3{margin:12px;}.m-4{margin:16px;} .mt-0{margin-top:0;}.mt-1{margin-top:4px;}.mt-2{margin-top:8px;}.mt-3{margin-top:12px;}.mt-4{margin-top:16px;} .mb-0{margin-bottom:0;}.mb-1{margin-bottom:4px;}.mb-2{margin-bottom:8px;}.mb-3{margin-bottom:12px;}.mb-4{margin-bottom:16px;} .ml-0{margin-left:0;}.ml-1{margin-left:4px;}.ml-2{margin-left:8px;}.ml-3{margin-left:12px;}.ml-4{margin-left:16px;} .mr-0{margin-right:0;}.mr-1{margin-right:4px;}.mr-2{margin-right:8px;}.mr-3{margin-right:12px;}.mr-4{margin-right:16px;} .gap-1>*{margin-right:4px;}.gap-2>*{margin-right:8px;}.gap-3>*{margin-right:12px;}.gap-4>*{margin-right:16px;} .simoder-slot-loading{position:fixed;left:50%;bottom:30px;-webkit-transform:translateX(-50%);transform:translateX(-50%);z-index:99985;font-family:EAAGSimCityStdBk,Arial,Helvetica,sans-serif;pointer-events:none;text-align:center;min-width:260px;} .simoder-slot-loading[data-simoder-city-loading]{bottom:auto;-webkit-transform:translate(-50%,-50%);transform:translate(-50%,-50%);box-sizing:border-box;padding:8px 12px 5px;background:rgba(16,28,34,.88);border-radius:4px;} .simoder-slot-loading .simoder-native-control *{pointer-events:none!important;} .simoder-loading-status-text{font-size:13px;color:#e8eef4;text-shadow:0 1px 2px rgba(0,0,0,0.8);margin-bottom:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;} .simoder-loading-status-percent{font-size:12px;color:#bfe0ff;margin-top:5px;font-weight:bold;} .simoder-progress-indeterminate{-webkit-animation:simoderLoadingPulse 1.1s ease-in-out infinite alternate;} @-webkit-keyframes simoderLoadingPulse{from{opacity:0.55;}to{opacity:1;}}" }; }
  };
  var __cache = {};
  function __normalize(baseId, request) {
    if (request.indexOf(".") !== 0) return request;
    var baseParts = baseId.split("/").slice(0, -1);
    var reqParts = request.split("/");
    for (var i = 0; i < reqParts.length; i += 1) {
      var part = reqParts[i];
      if (!part || part === ".") continue;
      if (part === "..") baseParts.pop();
      else baseParts.push(part);
    }
    return "./" + baseParts.slice(1).join("/");
  }
  function __require(fromId, request) {
    var id = __normalize(fromId, request).replace(/\.(ts|tsx|js)$/, "");
    if (__cache[id]) return __cache[id].exports;
    var factory = __modules[id];
    if (!factory) throw new Error("Cannot find bundled module: " + id);
    var mod = { exports: {} };
    __cache[id] = mod;
    factory(mod.exports, mod, function(req) { return __require(id, req); });
    return mod.exports;
  }
  var __entry = __require("./__root__", "./index");
  return __entry.default(packetText);
})
