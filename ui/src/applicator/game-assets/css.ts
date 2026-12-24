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

import { CssToken, rawOf, tokenizeCss } from "./tokenizer";

/** At-rules accepted in game stylesheets; all others are dropped with lenient recovery. */
const ALLOWED_AT_RULES: { [name: string]: boolean } = {
    "media": true, "keyframes": true, "-webkit-keyframes": true, "-moz-keyframes": true,
    "font-face": true, "page": true, "supports": true, "charset": true
};

const SAFE_DATA_IMAGE = /^data:image\/(?:png|jpeg|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
const SAFE_SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;
const DEGREE = /^-?(?:\d+(?:\.\d*)?|\.\d+)deg$/i;

/** Result of URL transformation: composed CSS plus asset paths an inline resolver could not supply. */
export interface CssTransformResult {
    css: string;
    missing: string[];
}

function hasNewline(raw: string): boolean {
    return raw.indexOf("\n") !== -1 || raw.indexOf("\r") !== -1 || raw.indexOf("\f") !== -1;
}

/** Remove CSS comments, malformed `\border` authoring lines and non-allowlisted at-rules. */
export function sanitizeStylesheetText(rawCss: string): string {
    const tokens = tokenizeCss(rawCss);
    const filtered: CssToken[] = [];
    let atLineStart = true;
    let skippingLine = false;
    for (let i = 0; i < tokens.length; i += 1) {
        const token = tokens[i];
        if (token.type === "comment") { continue; }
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
                if (hasNewline(token.raw)) { atLineStart = true; }
                continue;
            }
            if (token.type === "ident" && token.raw.charAt(0) === "\\") {
                const name = token.value.replace(/^\\+/, "").toLowerCase();
                if (name === "border") { skippingLine = true; continue; }
            }
            atLineStart = false;
        }
        if (token.type === "bad-string") { continue; }
        filtered.push(token);
    }
    const allowed: CssToken[] = [];
    for (let i = 0; i < filtered.length; i += 1) {
        const token = filtered[i];
        if (token.type === "at-keyword" && !ALLOWED_AT_RULES[token.value]) {
            // Lenient recovery: skip the whole statement or balanced block.
            let depth = 0;
            let j = i + 1;
            for (; j < filtered.length; j += 1) {
                const t = filtered[j];
                if (t.type === "lbrace") { depth += 1; }
                else if (t.type === "rbrace") { depth -= 1; if (depth <= 0) { j += 1; break; } }
                else if (t.type === "semicolon" && depth === 0) { j += 1; break; }
            }
            i = j - 1;
            continue;
        }
        allowed.push(token);
    }
    return rawOf(allowed);
}

/** Detect a display filename for an installed CSS resource from its header comment or `.autogen*` class. */
export function detectStylesheetName(instance: number, rawCss: string): string {
    const header = rawCss.slice(0, 512);
    const tokens = tokenizeCss(header);
    const words: string[] = [];
    for (let i = 0; i < tokens.length; i += 1) {
        const t = tokens[i];
        if (t.type === "comment") {
            const parts = t.value.split(/[\s*{}/,]+/);
            for (let j = 0; j < parts.length; j += 1) { if (parts[j]) { words.push(parts[j]); } }
        }
    }
    for (let i = 0; i < words.length; i += 1) {
        const word = words[i];
        const lower = word.toLowerCase();
        if (lower.length > 4 && lower.slice(-4) === ".css") { return word.replace(/,+$/, ""); }
        if (word.charAt(0) === "." && word.length > 8 && word.slice(1, 8).toLowerCase() === "autogen" && /^[A-Za-z0-9._-]+$/.test(word.slice(1))) {
            return word.slice(1) + ".css";
        }
    }
    for (let i = 0; i < tokens.length; i += 1) {
        const t = tokens[i];
        if ((t.type === "ident" || t.type === "hash") && t.value.toLowerCase().indexOf("autogen") === 0 && /^[A-Za-z0-9._-]+$/.test(t.value)) {
            return t.value + ".css";
        }
    }
    let hex = instance.toString(16).toUpperCase();
    while (hex.length < 8) { hex = "0" + hex; }
    return hex + ".css";
}

/** Convert legacy `-moz-linear-gradient(...)` functions to standard `linear-gradient(...)`. */
export function compatibilityHudGradients(css: string): string {
    const tokens = tokenizeCss(css);
    let out = "";
    let i = 0;
    while (i < tokens.length) {
        const token = tokens[i];
        if (token.type !== "function" || token.value !== "-moz-linear-gradient") { out += token.raw; i += 1; continue; }
        let depth = 1;
        let j = i + 1;
        let comma = -1;
        while (j < tokens.length && depth > 0) {
            const t = tokens[j];
            if (t.type === "function" || t.type === "lparen") { depth += 1; }
            else if (t.type === "rparen") { depth -= 1; }
            else if (t.type === "comma" && depth === 1 && comma === -1) { comma = j; }
            if (depth > 0) { j += 1; }
        }
        if (depth !== 0 || comma === -1) { out += token.raw; i += 1; continue; }
        const dirTokens = tokens.slice(i + 1, comma);
        let dir = "180deg";
        for (let k = dirTokens.length - 1; k >= 0; k -= 1) {
            if (dirTokens[k].type === "whitespace") { continue; }
            if (DEGREE.test(dirTokens[k].raw)) { dir = dirTokens[k].raw; }
            break;
        }
        let stops = "";
        for (let k = comma + 1; k < j; k += 1) {
            const t = tokens[k];
            if (t.type === "whitespace") { if (stops.length > 0 && stops.charAt(stops.length - 1) !== " ") { stops += " "; } }
            else { stops += t.raw; }
        }
        stops = stops.replace(/^\s+|\s+$/g, "");
        if (!stops) { out += token.raw; i += 1; continue; }
        out += "linear-gradient(" + dir + ", " + stops + ")";
        i = j + 1;
    }
    return out;
}

/** Retain flat `autogen*` CSS rules whose selector references an active class. */
export function activeAutogenStyles(css: string, activeClasses: { [name: string]: boolean }): string {
    const tokens = tokenizeCss(sanitizeStylesheetText(css));
    let out = "";
    let i = 0;
    while (i < tokens.length) {
        const token = tokens[i];
        if (token.type === "whitespace") { i += 1; continue; }
        if (token.type === "at-keyword") {
            let depth = 0;
            let j = i + 1;
            for (; j < tokens.length; j += 1) {
                const t = tokens[j];
                if (t.type === "lbrace") { depth += 1; }
                else if (t.type === "rbrace") { depth -= 1; if (depth <= 0) { j += 1; break; } }
                else if (t.type === "semicolon" && depth === 0) { j += 1; break; }
            }
            i = j;
            continue;
        }
        const selectorStart = i;
        let open = -1;
        let paren = 0;
        for (let j = i; j < tokens.length; j += 1) {
            const t = tokens[j];
            if (t.type === "lparen" || t.type === "function") { paren += 1; }
            else if (t.type === "rparen") { paren -= 1; }
            else if (t.type === "lbrace" && paren <= 0) { open = j; break; }
            else if (t.type === "semicolon" && paren <= 0) { break; }
        }
        if (open === -1) { break; }
        let depth = 1;
        let close = -1;
        let nested = false;
        for (let j = open + 1; j < tokens.length; j += 1) {
            const t = tokens[j];
            if (t.type === "lbrace") { depth += 1; nested = true; }
            else if (t.type === "rbrace") { depth -= 1; if (depth === 0) { close = j; break; } }
        }
        if (close === -1) { break; }
        const selectorTokens = tokens.slice(selectorStart, open);
        const bodyTokens = tokens.slice(open + 1, close);
        i = close + 1;
        if (nested || selectorTokens.length === 0) { continue; }
        let matches = false;
        for (let k = 0; k < selectorTokens.length - 1; k += 1) {
            if (selectorTokens[k].type === "delim" && selectorTokens[k].value === "." && selectorTokens[k + 1].type === "ident") {
                if (activeClasses[selectorTokens[k + 1].value]) { matches = true; break; }
            }
        }
        if (!matches) { continue; }
        out += rawOf(selectorTokens).replace(/^\s+|\s+$/g, "") + "{" + rawOf(bodyTokens).replace(/^\s+|\s+$/g, "") + "}\n";
    }
    return out;
}

/** Allowlist a virtual game UI asset path, rejecting traversal, URLs, schemes and non-allowlisted characters. */
export function sanitizeVirtualAssetPath(reference: string): string | null {
    if (typeof reference !== "string") { return null; }
    const trimmed = reference.replace(/^\s+|\s+$/g, "");
    if (!trimmed || trimmed.length > 512) { return null; }
    let stripped = trimmed;
    if (stripped.indexOf("/game/asset/") === 0) { stripped = stripped.slice("/game/asset/".length); }
    else if (stripped.indexOf("/game-ui/") === 0) { stripped = stripped.slice("/game-ui/".length); }
    else if (stripped.charAt(0) === "/") { stripped = stripped.replace(/^\/+/, ""); }
    const parts = stripped.split("/");
    const clean: string[] = [];
    for (let i = 0; i < parts.length; i += 1) {
        const seg = parts[i];
        if (!seg) { continue; }
        if (seg === "." || seg === ".." || seg.charAt(0) === ".") { return null; }
        if (!SAFE_SEGMENT.test(seg)) { return null; }
        clean.push(seg);
    }
    if (clean.length === 0) { return null; }
    return clean.join("/");
}

/** Resolve one CSS URL value into an allowlisted replacement, or `about:blank` + optional missing asset. */
function resolveUrl(rawArg: string, mode: "rewrite" | "inline", resolve?: (path: string) => string | null): { replacement: string; missing: string | null } {
    let arg = rawArg.replace(/^\s+|\s+$/g, "");
    if (SAFE_DATA_IMAGE.test(arg)) { return { replacement: arg, missing: null }; }
    if (arg.indexOf("/game/asset/") === 0) {
        const safe = sanitizeVirtualAssetPath(arg);
        return safe ? { replacement: "/game/asset/" + safe, missing: null } : { replacement: "about:blank", missing: null };
    }
    let relative = arg;
    if (relative.indexOf("../") === 0) { relative = relative.slice(3); }
    const clean = sanitizeVirtualAssetPath(relative);
    if (!clean) { return { replacement: "about:blank", missing: null }; }
    if (mode === "rewrite") { return { replacement: "/game/asset/" + clean, missing: null }; }
    const resolved = resolve ? resolve(clean) : null;
    if (resolved) { return { replacement: resolved, missing: null }; }
    return { replacement: "about:blank", missing: clean };
}

function transformCssUrls(css: string, mode: "rewrite" | "inline", resolve?: (path: string) => string | null): CssTransformResult {
    const tokens = tokenizeCss(css);
    let out = "";
    const missing: string[] = [];
    let i = 0;
    while (i < tokens.length) {
        const token = tokens[i];
        let rawArg: string | null = null;
        let consumed = 1;
        let isUrl = false;
        if (token.type === "url") {
            rawArg = token.value;
            isUrl = true;
        } else if (token.type === "function" && token.value === "url") {
            isUrl = true;
            let j = i + 1;
            while (j < tokens.length && tokens[j].type === "whitespace") { j += 1; }
            if (j < tokens.length && tokens[j].type === "string") {
                rawArg = tokens[j].value;
                j += 1;
                while (j < tokens.length && tokens[j].type === "whitespace") { j += 1; }
                if (j < tokens.length && tokens[j].type === "rparen") { consumed = j - i + 1; }
            }
        }
        if (token.type === "bad-url") {
            out += "url(\"about:blank\")";
            i += 1;
            continue;
        }
        if (!isUrl || rawArg === null) { out += token.raw; i += 1; continue; }
        const resolved = resolveUrl(rawArg, mode, resolve);
        if (resolved.missing !== null && missing.indexOf(resolved.missing) === -1) { missing.push(resolved.missing); }
        out += "url(\"" + resolved.replacement + "\")";
        i += consumed;
    }
    return { css: out, missing: missing };
}

/** Rewrite relative `url(...)` references to `/game/asset/<path>` for AppWindow/WebView2 stages. */
export function rewriteCssAssetUrls(css: string): CssTransformResult {
    return transformCssUrls(css, "rewrite");
}

/** Inline relative `url(...)` references as `data:` URIs; reports paths the resolver could not supply. */
export function inlineCssAssetDataUrls(css: string, resolve: (path: string) => string | null): CssTransformResult {
    return transformCssUrls(css, "inline", resolve);
}

