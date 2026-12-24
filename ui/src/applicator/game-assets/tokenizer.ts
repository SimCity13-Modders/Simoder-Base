/**
 * @summary CSS Syntax Level 3 compatible tokenizer with lenient recovery for retail SimCity stylesheets.
 *
 * The tokenizer recognizes comments, quoted strings with escapes, unquoted `url(...)` tokens,
 * functions, identifiers, at-keywords, hashes, numbers and punctuation. It never scans raw text for
 * literal substrings: `url(`, `}` or `/*` inside a string or comment stay part of that token.
 */

/** One CSS token with its decoded value and original source spelling. */
export interface CssToken {
    type: string;
    value: string;
    raw: string;
}

function isWhitespace(c: string): boolean {
    return c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f";
}

function isNewline(c: string): boolean {
    return c === "\n" || c === "\r" || c === "\f";
}

function isHex(c: string): boolean {
    return (c >= "0" && c <= "9") || (c >= "a" && c <= "f") || (c >= "A" && c <= "F");
}

function isDigit(c: string): boolean {
    return c >= "0" && c <= "9";
}

function isIdentStart(c: string): boolean {
    const code = c.charCodeAt(0);
    return (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_" || code >= 0x80;
}

function isIdentChar(c: string): boolean {
    return isIdentStart(c) || isDigit(c) || c === "-";
}

function isNameChar(c: string): boolean {
    return isIdentChar(c) || isHex(c);
}

function fromCodePoint(code: number): string {
    if (code <= 0 || code > 0x10ffff) { return "\ufffd"; }
    if (code < 0x10000) { return String.fromCharCode(code); }
    const offset = code - 0x10000;
    return String.fromCharCode(0xd800 + (offset >> 10), 0xdc00 + (offset & 0x3ff));
}

/** Decode one CSS escape beginning at the backslash index, returning the value and next index. */
function consumeEscape(src: string, index: number): { value: string; next: number } {
    let i = index + 1;
    if (i >= src.length) { return { value: "\ufffd", next: i }; }
    if (isHex(src.charAt(i))) {
        let hex = "";
        while (i < src.length && hex.length < 6 && isHex(src.charAt(i))) {
            hex += src.charAt(i);
            i += 1;
        }
        if (i < src.length && isWhitespace(src.charAt(i))) {
            if (src.charAt(i) === "\r" && src.charAt(i + 1) === "\n") { i += 2; } else { i += 1; }
        }
        return { value: fromCodePoint(parseInt(hex, 16)), next: i };
    }
    if (isNewline(src.charAt(i))) { return { value: "", next: i + 1 }; }
    return { value: src.charAt(i), next: i + 1 };
}

function startsIdent(src: string, index: number): boolean {
    const c = src.charAt(index);
    if (c === "-") {
        const n = src.charAt(index + 1);
        return isIdentStart(n) || n === "-" || n === "\\";
    }
    if (c === "\\") {
        return index + 1 < src.length && !isNewline(src.charAt(index + 1));
    }
    return isIdentStart(c);
}

/** Consume an identifier (with escapes); returns the decoded value and next index. */
function consumeIdent(src: string, index: number): { value: string; next: number } {
    let i = index;
    let value = "";
    while (i < src.length) {
        const c = src.charAt(i);
        if (isIdentChar(c)) {
            value += c;
            i += 1;
        } else if (c === "\\" && i + 1 < src.length && !isNewline(src.charAt(i + 1))) {
            const esc = consumeEscape(src, i);
            value += esc.value;
            i = esc.next;
        } else {
            break;
        }
    }
    return { value: value, next: i };
}

/** Consume a quoted string; a newline without escape yields a bad-string token. */
function consumeString(src: string, index: number, quote: string): { value: string; raw: string; next: number; bad: boolean } {
    let i = index + 1;
    let value = "";
    let bad = false;
    while (i < src.length) {
        const c = src.charAt(i);
        if (c === quote) { i += 1; return { value: value, raw: src.slice(index, i), next: i, bad: false }; }
        if (isNewline(c)) { bad = true; return { value: value, raw: src.slice(index, i), next: i, bad: true }; }
        if (c === "\\") {
            if (i + 1 >= src.length) { i += 1; break; }
            const next = src.charAt(i + 1);
            if (isNewline(next)) {
                i += (next === "\r" && src.charAt(i + 2) === "\n") ? 3 : 2;
                continue;
            }
            const esc = consumeEscape(src, i);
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
function consumeUrl(src: string, index: number): { value: string; raw: string; next: number; bad: boolean } {
    let i = index;
    while (i < src.length && isWhitespace(src.charAt(i))) { i += 1; }
    let value = "";
    while (i < src.length) {
        const c = src.charAt(i);
        if (c === ")") { i += 1; return { value: value, raw: src.slice(index, i), next: i, bad: false }; }
        if (isWhitespace(c)) {
            let j = i;
            while (j < src.length && isWhitespace(src.charAt(j))) { j += 1; }
            if (j >= src.length) { return { value: value, raw: src.slice(index, j), next: j, bad: false }; }
            if (src.charAt(j) === ")") { i = j + 1; return { value: value, raw: src.slice(index, i), next: i, bad: false }; }
            while (j < src.length && src.charAt(j) !== ")") { j += 1; }
            if (j < src.length) { j += 1; }
            return { value: value, raw: src.slice(index, j), next: j, bad: true };
        }
        if (c === "\"" || c === "\x27" || c === "(" || c.charCodeAt(0) <= 0x1f && !isWhitespace(c)) {
            let j = i;
            while (j < src.length && src.charAt(j) !== ")") { j += 1; }
            if (j < src.length) { j += 1; }
            return { value: value, raw: src.slice(index, j), next: j, bad: true };
        }
        if (c === "\\") {
            if (i + 1 >= src.length || isNewline(src.charAt(i + 1))) {
                let j = i;
                while (j < src.length && src.charAt(j) !== ")") { j += 1; }
                if (j < src.length) { j += 1; }
                return { value: value, raw: src.slice(index, j), next: j, bad: true };
            }
            const esc = consumeEscape(src, i);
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
export function tokenizeCss(src: string): CssToken[] {
    const tokens: CssToken[] = [];
    let i = 0;
    while (i < src.length) {
        const start = i;
        const c = src.charAt(i);
        if (c === "/" && src.charAt(i + 1) === "*") {
            const end = src.indexOf("*/", i + 2);
            i = end === -1 ? src.length : end + 2;
            tokens.push({ type: "comment", value: src.slice(start + 2, end === -1 ? src.length : end), raw: src.slice(start, i) });
            continue;
        }
        if (isWhitespace(c)) {
            while (i < src.length && isWhitespace(src.charAt(i))) { i += 1; }
            tokens.push({ type: "whitespace", value: " ", raw: src.slice(start, i) });
            continue;
        }
        if (c === "\"" || c === "\x27") {
            const s = consumeString(src, i, c);
            tokens.push({ type: s.bad ? "bad-string" : "string", value: s.value, raw: s.raw });
            i = s.next;
            continue;
        }
        if (c === "@" && startsIdent(src, i + 1)) {
            const id = consumeIdent(src, i + 1);
            i = id.next;
            tokens.push({ type: "at-keyword", value: id.value.toLowerCase(), raw: src.slice(start, i) });
            continue;
        }
        if (c === "#" && (isNameChar(src.charAt(i + 1)) || src.charAt(i + 1) === "\\")) {
            const id = consumeIdent(src, i + 1);
            i = id.next;
            tokens.push({ type: "hash", value: id.value, raw: src.slice(start, i) });
            continue;
        }
        if (isDigit(c) || (c === "." && isDigit(src.charAt(i + 1))) || ((c === "+" || c === "-") && (isDigit(src.charAt(i + 1)) || (src.charAt(i + 1) === "." && isDigit(src.charAt(i + 2)))))) {
            i += 1;
            while (i < src.length && (isDigit(src.charAt(i)) || (src.charAt(i) === "." && isDigit(src.charAt(i + 1))))) { i += 1; }
            if (startsIdent(src, i)) {
                const id = consumeIdent(src, i);
                i = id.next;
                tokens.push({ type: "dimension", value: src.slice(start, i), raw: src.slice(start, i) });
                continue;
            }
            if (src.charAt(i) === "%") { i += 1; tokens.push({ type: "percentage", value: src.slice(start, i), raw: src.slice(start, i) }); continue; }
            tokens.push({ type: "number", value: src.slice(start, i), raw: src.slice(start, i) });
            continue;
        }
        if (startsIdent(src, i)) {
            const id = consumeIdent(src, i);
            const value = id.value;
            i = id.next;
            const lower = value.toLowerCase();
            if (lower === "url" && src.charAt(i) === "(") {
                let j = i + 1;
                while (j < src.length && isWhitespace(src.charAt(j))) { j += 1; }
                const q = src.charAt(j);
                if (q === "\"" || q === "\x27") {
                    tokens.push({ type: "function", value: "url", raw: src.slice(start, i + 1) });
                    i += 1;
                    continue;
                }
                const u = consumeUrl(src, i + 1);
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
        const singles: { [key: string]: string } = {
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
export function rawOf(tokens: CssToken[]): string {
    let out = "";
    for (let i = 0; i < tokens.length; i += 1) { out += tokens[i].raw; }
    return out;
}

