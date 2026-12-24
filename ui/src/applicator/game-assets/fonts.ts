/**
 * @summary OpenType/TrueType metadata reader and `@font-face` generator owned by Simoder-Base UI.
 *
 * Simoder only delivers raw font bytes; family/weight/italic extraction and CSS rule generation
 * are UI abstraction semantics.
 */

/** Parsed OpenType/TrueType font face descriptor extracted from raw `0x276CA4B9` bytes. */
export interface GameFontDescriptor {
    instance: number;
    family: string;
    postscriptName: string | null;
    weight: number;
    italic: boolean;
    mime: string;
    ext: string;
}

const SAFE_FONT_NAME = /^[A-Za-z0-9 _.()\-]+$/;

function readU16Be(bytes: Uint8Array, offset: number): number | null {
    if (offset < 0 || offset + 2 > bytes.length) { return null; }
    return (bytes[offset] << 8) | bytes[offset + 1];
}

function readU32Be(bytes: Uint8Array, offset: number): number | null {
    if (offset < 0 || offset + 4 > bytes.length) { return null; }
    return ((bytes[offset] * 0x1000000) + (bytes[offset + 1] << 16) + (bytes[offset + 2] << 8) + bytes[offset + 3]);
}

function bytesEqual(bytes: Uint8Array, offset: number, expected: number[]): boolean {
    if (offset < 0 || offset + expected.length > bytes.length) { return false; }
    for (let i = 0; i < expected.length; i += 1) { if (bytes[offset + i] !== expected[i]) { return false; } }
    return true;
}

function decodeNameString(platformId: number, raw: Uint8Array): string | null {
    let decoded = "";
    if (platformId === 0 || platformId === 3) {
        if (raw.length % 2 !== 0) { return null; }
        for (let i = 0; i < raw.length; i += 2) {
            const code = (raw[i] << 8) | raw[i + 1];
            if (code === 0) { continue; }
            decoded += String.fromCharCode(code);
        }
    } else if (platformId === 1) {
        for (let i = 0; i < raw.length; i += 1) { decoded += String.fromCharCode(raw[i]); }
    } else {
        return null;
    }
    const trimmed = decoded.replace(/^[\u0000\s]+|[\u0000\s]+$/g, "");
    if (!trimmed || trimmed.length > 128 || !SAFE_FONT_NAME.test(trimmed)) { return null; }
    return trimmed;
}

/** Inspect raw OpenType/TrueType bytes and extract CSS family, weight, style and container format. */
export function parseOpenTypeDescriptor(instance: number, bytes: Uint8Array): GameFontDescriptor | null {
    if (!bytes || bytes.length < 12) { return null; }
    let mime = "";
    let ext = "";
    if (bytesEqual(bytes, 0, [0x00, 0x01, 0x00, 0x00]) || bytesEqual(bytes, 0, [0x74, 0x72, 0x75, 0x65])) { mime = "font/ttf"; ext = "ttf"; }
    else if (bytesEqual(bytes, 0, [0x4f, 0x54, 0x54, 0x4f])) { mime = "font/otf"; ext = "otf"; }
    else { return null; }

    const numTables = readU16Be(bytes, 4);
    if (numTables === null) { return null; }
    let nameTable: number[] | null = null;
    let os2Table: number[] | null = null;
    const records = Math.min(numTables, 64);
    for (let idx = 0; idx < records; idx += 1) {
        const rec = 12 + idx * 16;
        if (rec + 16 > bytes.length) { break; }
        const offset = readU32Be(bytes, rec + 8);
        const length = readU32Be(bytes, rec + 12);
        if (offset === null || length === null || offset + length > bytes.length) { continue; }
        if (bytesEqual(bytes, rec, [0x6e, 0x61, 0x6d, 0x65])) { nameTable = [offset, length]; }
        else if (bytesEqual(bytes, rec, [0x4f, 0x53, 0x2f, 0x32])) { os2Table = [offset, length]; }
    }
    if (!nameTable) { return null; }
    const nameBuf = bytes.subarray(nameTable[0], nameTable[0] + nameTable[1]);
    const count = readU16Be(nameBuf, 2);
    const strStorage = readU16Be(nameBuf, 4);
    if (count === null || strStorage === null) { return null; }
    let family1: string | null = null;
    let subfamily2: string | null = null;
    let postscript6: string | null = null;
    let typographic16: string | null = null;
    let typographicSub17: string | null = null;
    const recCount = Math.min(count, 256);
    for (let idx = 0; idx < recCount; idx += 1) {
        const rec = 6 + idx * 12;
        const platformId = readU16Be(nameBuf, rec);
        if (platformId === null) { break; }
        const languageId = readU16Be(nameBuf, rec + 4) || 0;
        const nameId = readU16Be(nameBuf, rec + 6);
        const length = readU16Be(nameBuf, rec + 8);
        const strOff = readU16Be(nameBuf, rec + 10);
        if (nameId === null || length === null || strOff === null) { continue; }
        const start = strStorage + strOff;
        const end = start + length;
        if (start < 0 || end > nameBuf.length) { continue; }
        const text = decodeNameString(platformId, nameBuf.subarray(start, end));
        if (!text) { continue; }
        const prefer = platformId === 3 && (languageId === 0x0409 || languageId === 0);
        const assign = function (current: string | null): string { return current === null || prefer ? text : current; };
        if (nameId === 1) { family1 = assign(family1); }
        else if (nameId === 2) { subfamily2 = assign(subfamily2); }
        else if (nameId === 6) { postscript6 = assign(postscript6); }
        else if (nameId === 16) { typographic16 = assign(typographic16); }
        else if (nameId === 17) { typographicSub17 = assign(typographicSub17); }
    }
    const family = typographic16 || family1;
    if (!family) { return null; }
    const subLower = (typographicSub17 || subfamily2 || "").toLowerCase();
    let weight = 400;
    if (subLower.indexOf("bold") !== -1 || subLower.indexOf("black") !== -1 || subLower.indexOf("heavy") !== -1) { weight = 700; }
    else if (subLower.indexOf("medium") !== -1 || subLower.indexOf("semibold") !== -1 || subLower.indexOf("demi") !== -1) { weight = 600; }
    else if (subLower.indexOf("light") !== -1 || subLower.indexOf("thin") !== -1) { weight = 300; }
    if (os2Table && os2Table[1] >= 6) {
        const rawWeight = readU16Be(bytes, os2Table[0] + 4);
        if (rawWeight !== null && rawWeight >= 100 && rawWeight <= 900) {
            if (!(weight === 700 && rawWeight === 400)) { weight = rawWeight; }
        }
    }
    const italic = subLower.indexOf("italic") !== -1 || subLower.indexOf("oblique") !== -1;
    const postscriptName = postscript6 && postscript6.toLowerCase() !== family.toLowerCase() ? postscript6 : null;
    return { instance: instance, family: family, postscriptName: postscriptName, weight: weight, italic: italic, mime: mime, ext: ext };
}

/** Format `@font-face` CSS rules for a discovered descriptor. */
export function formatFontFaceCss(desc: GameFontDescriptor): string {
    const style = desc.italic ? "italic" : "normal";
    const fmt = desc.ext === "otf" ? "opentype" : "truetype";
    let hex = desc.instance.toString(16).toUpperCase();
    while (hex.length < 8) { hex = "0" + hex; }
    const url = "/game/font/" + hex + "." + desc.ext;
    let out = "@font-face { font-family: \"" + desc.family + "\"; src: url(\"" + url + "\") format(\"" + fmt + "\"); font-weight: " + desc.weight + "; font-style: " + style + "; }";
    if (desc.postscriptName) {
        out += "\n@font-face { font-family: \"" + desc.postscriptName + "\"; src: url(\"" + url + "\") format(\"" + fmt + "\"); font-weight: " + desc.weight + "; font-style: " + style + "; }";
    }
    return out;
}

