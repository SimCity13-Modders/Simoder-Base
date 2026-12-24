/**
 * @summary Base-owned raw game asset composition entry points.
 *
 * Host contract: raw CSS text per stylesheet instance, raw font bytes, raw image bytes keyed by
 * virtual asset path, and raw `.layout` resources. Base owns every transformation and policy.
 */

import { COMPATIBILITY_HUD_STYLE_IDS, LAUNCHER_ACTIVE_AUTOGEN_CLASSES } from "./config";
import { activeAutogenStyles, compatibilityHudGradients, detectStylesheetName, inlineCssAssetDataUrls, rewriteCssAssetUrls, sanitizeStylesheetText } from "./css";
import { formatFontFaceCss, parseOpenTypeDescriptor } from "./fonts";
import { composeGameLayouts, RawGameLayouts } from "./layouts";

export { composeGameLayouts } from "./layouts";
export { GameFontDescriptor, formatFontFaceCss, parseOpenTypeDescriptor } from "./fonts";
export { activeAutogenStyles, compatibilityHudGradients, detectStylesheetName, inlineCssAssetDataUrls, rewriteCssAssetUrls, sanitizeStylesheetText, sanitizeVirtualAssetPath } from "./css";
export { COMPATIBILITY_BASE_STYLE_IDS, COMPATIBILITY_HUD_STYLE_IDS, LAUNCHER_ACTIVE_AUTOGEN_CLASSES } from "./config";

/** Raw stylesheet text delivered by the host for one instance. */
export interface RawStylesheet { instance: string; text: string; }

/** Raw font bytes delivered by the host for one OpenType/TrueType face. */
export interface RawFont { instance: string; bytesBase64: string; }

/** Raw image bytes delivered by the host for one virtual asset path. */
export interface RawAsset { mime: string; bytesBase64: string; }

/** Raw game CSS inputs delivered by the host; `mode` selects rewrite vs inline URL handling. */
export interface RawGameCssBundle {
    mode: "rewrite" | "inline";
    stylesheets: RawStylesheet[];
    fonts?: RawFont[];
    assets?: { [path: string]: RawAsset };
}

/** Host request for raw assets; the Base renderer decides which assets it needs. */
export interface GameAssetsRequest {
    stylesheets: number[];
    fonts: boolean;
    assets: string[];
    mode: "rewrite" | "inline";
}

/** Composed CSS plus asset paths the inline resolver still needs from the host. */
export interface ComposedGameCss {
    css: string;
    missingAssets: string[];
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Decode base64 into bytes without relying on host/browser base64 globals. */
export function decodeBase64(input: string): Uint8Array {
    const clean = (input || "").replace(/[^A-Za-z0-9+/=]/g, "");
    const out: number[] = [];
    let buffer = 0;
    let bits = 0;
    for (let i = 0; i < clean.length; i += 1) {
        const ch = clean.charAt(i);
        if (ch === "=") { break; }
        const value = B64.indexOf(ch);
        if (value === -1) { continue; }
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
function parseInstance(value: string): number {
    const parsed = parseInt(String(value || "").replace(/^0x/i, ""), 16);
    return isFinite(parsed) ? parsed : 0;
}

/** Minimal request for the HUD/Launcher CSS fallback cascade. */
export function defaultLauncherAssetsRequest(): GameAssetsRequest {
    return { stylesheets: COMPATIBILITY_HUD_STYLE_IDS.slice(), fonts: true, assets: [], mode: "inline" };
}

/** Minimal request for AppWindow stylesheets (URLs are rewritten, not inlined). */
export function defaultAppWindowAssetsRequest(): GameAssetsRequest {
    return { stylesheets: COMPATIBILITY_HUD_STYLE_IDS.slice(), fonts: true, assets: [], mode: "rewrite" };
}

/** Compose game stylesheets and font faces from raw host inputs. */
export function composeGameCss(raw: RawGameCssBundle): ComposedGameCss {
    const parts: string[] = [];
    const missing: string[] = [];
    const inlineMode = raw.mode === "inline";
    const fonts = raw.fonts || [];
    for (let i = 0; i < fonts.length; i += 1) {
        const font = fonts[i];
        try {
            const desc = parseOpenTypeDescriptor(parseInstance(font.instance), decodeBase64(font.bytesBase64));
            if (desc) { parts.push(formatFontFaceCss(desc)); }
        } catch (_e) { /* malformed font bytes are skipped */ }
    }
    const active: { [name: string]: boolean } = {};
    for (let i = 0; i < LAUNCHER_ACTIVE_AUTOGEN_CLASSES.length; i += 1) { active[LAUNCHER_ACTIVE_AUTOGEN_CLASSES[i]] = true; }
    const sheets = raw.stylesheets || [];
    const assets = raw.assets || {};
    for (let i = 0; i < sheets.length; i += 1) {
        const sheet = sheets[i];
        const instance = parseInstance(sheet.instance);
        const text = String(sheet.text || "");
        const display = detectStylesheetName(instance, text);
        const filtered = display.toLowerCase().indexOf("autogen") === 0 ? activeAutogenStyles(text, active) : sanitizeStylesheetText(text);
        if (!filtered.replace(/^\s+|\s+$/g, "")) { continue; }
        const grads = compatibilityHudGradients(filtered);
        if (inlineMode) {
            const result = inlineCssAssetDataUrls(grads, function (path: string): string | null {
                const asset = assets[path];
                if (!asset || !asset.bytesBase64) { return null; }
                return "data:" + asset.mime + ";base64," + asset.bytesBase64;
            });
            for (let m = 0; m < result.missing.length; m += 1) {
                if (missing.indexOf(result.missing[m]) === -1) { missing.push(result.missing[m]); }
            }
            parts.push(result.css);
        } else {
            parts.push(rewriteCssAssetUrls(grads).css);
        }
    }
    return { css: parts.join("\n"), missingAssets: missing };
}

/** Compose raw game layouts into the `host.gameLayouts` map consumed by native layout renderers. */
export function composeRawGameLayouts(raw: RawGameLayouts): { [key: string]: any } {
    return composeGameLayouts(raw);
}

