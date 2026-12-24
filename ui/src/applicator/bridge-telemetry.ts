/**
 * Captures EAWebKit console logs, window errors, and late-bound `window.Client`,
 * `window.scrui`, and `window.simcity` telemetry/bridge calls.
 */

import { beginBridgeCall, bridgeCapture, endBridgeCall, recordBridgeConsole, recordBridgeEvent } from "./bridge-capture";
import { recordEngineObservation } from "./engine-observations";
import { ensureUiLimits, recordLimitDrop, recordLimitTruncation } from "./limits";

function formatArgs(args: IArguments): string {
    const out: string[] = [];
    for (let i = 0; i < args.length; i += 1) {
        const v = args[i];
        if (typeof v === "string") {
            out.push(v);
        } else {
            try {
                out.push(JSON.stringify(v));
            } catch (_e) {
                out.push(String(v));
            }
        }
    }
    return out.join(" ");
}

function tryWrap(obj: any, name: string, makeFn: (orig: any) => any, captureHost?: any, revision: number = 1): boolean {
    if (!obj || typeof obj[name] !== "function") {
        return false;
    }
    const matches = (fn: any): boolean => !!fn && fn.__simoderWrapped === true
        && (!captureHost || (fn.__simoderCaptureHost === captureHost
            && (fn.__simoderCaptureRevision || 1) === revision));
    if (matches(obj[name])) {
        return true;
    }
    const orig = captureHost && obj[name].__simoderCaptureV1 === true
        ? obj[name].__simoderCaptureOriginal : obj[name];
    const wrapped = makeFn(orig);
    wrapped.__simoderWrapped = true;
    if (captureHost) {
        wrapped.__simoderCaptureV1 = true;
        wrapped.__simoderCaptureRevision = revision;
        wrapped.__simoderCaptureHost = captureHost;
        wrapped.__simoderCaptureOriginal = orig;
    }
    try {
        obj[name] = wrapped;
    } catch (_e) {}
    return matches(obj[name]);
}

/** Observe the shared dispatch point for queued and direct native game events. */
export function installEngineObservationHook(host: any, manager: any): boolean {
    return tryWrap(manager, "ReceiveGameEvent", (orig) => function (this: any) {
        const result = orig.apply(this, arguments);
        try { recordEngineObservation(host, arguments[0]); } catch (_e) {}
        return result;
    }, host);
}

/** Observe a synchronous call while preserving its original return value and exception. */
function observedCall(host: any, method: string, orig: any, receiver: any, args: IArguments): any {
    let token: any = null;
    if (!host.simoderProbing && !host.bridgeCaptureDepth) {
        try { token = beginBridgeCall(host, method, args[0]); } catch (_e) {}
    }
    host.bridgeCaptureDepth = (host.bridgeCaptureDepth || 0) + 1;
    try {
        const result = orig.apply(receiver, args);
        if (token) { try { endBridgeCall(host, token, true, result); } catch (_e) {} }
        return result;
    } catch (error) {
        if (token) { try { endBridgeCall(host, token, false, null); } catch (_e) {} }
        throw error;
    } finally {
        host.bridgeCaptureDepth -= 1;
    }
}

export function pushConsoleLog(host: any, level: string, source: string, message: string): void {
    if (source === "EAWebKit::Console") { try { recordBridgeConsole(host); } catch (_e) {} }
    const limits = ensureUiLimits(host).events;
    host.consoleLogs = host.consoleLogs || [];
    if (host.consoleLogs.length >= limits.consoleLogEntries) {
        recordLimitDrop(host, "consoleLogsDropped");
        return;
    }
    let text = String(message === undefined || message === null ? "" : message);
    if (text.length > limits.consoleMessageLength) {
        text = text.substring(0, limits.consoleMessageLength) + "...";
        recordLimitTruncation(host, "consoleLogsTruncated");
    }
    host.consoleLogs.push({ level: String(level || "info"), source: String(source), message: text });
}

export function installTelemetryHooks(host: any): void {
    const w = window as any;
    const capture = bridgeCapture(host);
    capture.hooks.command = false;
    capture.hooks.scruiCommand = false;
    capture.hooks.query = false;
    capture.hooks.event = false;
    capture.hooks.other = false;
    capture.hooks.console = false;

    if (w.console) {
        const levels = ["log", "info", "warn", "error", "debug"];
        for (let i = 0; i < levels.length; i += 1) {
            const method = levels[i];
            const mapped = method === "log" ? "info" : method;
            const installed = tryWrap(w.console, method, (orig) => function (this: any) {
                try { pushConsoleLog(host, mapped, "EAWebKit::Console", formatArgs(arguments)); } catch (_e) {}
                return orig.apply(this, arguments);
            }, host);
            capture.hooks.console = capture.hooks.console || installed;
        }
    }

    if (!host.errorLogHooked) {
        host.errorLogHooked = true;
        const prev = w.onerror;
        w.onerror = function (msg: any, url?: string, line?: number) {
            try {
                pushConsoleLog(host, "error", "EAWebKit::Console", String(msg || "Script error") + (url ? " (" + url + ":" + (line || 0) + ")" : ""));
            } catch (_e) {}
            if (typeof prev === "function") {
                return prev.apply(this, arguments);
            }
            return false;
        };
    }

    if (w.Client) {
        capture.hooks.command = tryWrap(w.Client, "PostGameCommand", (orig) => function (this: any) {
            if (!host.simoderProbing && !orig.__simoderWrapped) {
                try { pushConsoleLog(host, "debug", "EAWebKit::ClientBridge", "PostGameCommand(" + formatArgs(arguments) + ")"); } catch (_e) {}
            }
            return observedCall(host, "PostGameCommand", orig, this, arguments);
        }, host);
        capture.hooks.other = tryWrap(w.Client, "SendGameAction", (orig) => function (this: any) {
            if (!orig.__simoderWrapped) { try { pushConsoleLog(host, "debug", "EAWebKit::ClientBridge", "SendGameAction(" + formatArgs(arguments) + ")"); } catch (_e) {} }
            return observedCall(host, "SendGameAction", orig, this, arguments);
        }, host);
        capture.hooks.query = tryWrap(w.Client, "RequestGameData", (orig) => function (this: any, q: any) {
            if (!orig.__simoderWrapped && !host.simoderProbing && typeof q === "string" && q !== "periodTimes/0" && q !== "gamespeed") {
                try { pushConsoleLog(host, "trace", "EAWebKit::ClientBridge", "RequestGameData(" + formatArgs(arguments) + ")"); } catch (_e) {}
            }
            return observedCall(host, "RequestGameData", orig, this, arguments);
        }, host);
    }

    if (w.scrui) {
        capture.hooks.scruiCommand = tryWrap(w.scrui, "gClient_PostGameCommand", (orig) => function (this: any) {
            if (!host.simoderProbing && !orig.__simoderWrapped) {
                try { pushConsoleLog(host, "debug", "EAWebKit::ClientBridge", "PostGameCommand(" + formatArgs(arguments) + ")"); } catch (_e) {}
            }
            return observedCall(host, "PostGameCommand", orig, this, arguments);
        }, host);
        if (w.scrui.cUIManager) {
            capture.hooks.event = tryWrap(w.scrui.cUIManager, "ReceiveGameEventFromClient", (orig) => function (this: any) {
                if (!orig.__simoderWrapped) { try { pushConsoleLog(host, "debug", "EAWebKit::GameEvent", "ReceiveGameEventFromClient(" + formatArgs(arguments) + ")"); } catch (_e) {} }
                try { recordBridgeEvent(host, arguments[0]); } catch (_e) {}
                return orig.apply(this, arguments);
            }, host, 3);
        }
    }

    if (w.simcity) {
        tryWrap(w.simcity, "AddTelemetry", (orig) => function (this: any) {
            try { pushConsoleLog(host, "debug", "EAWebKit::Telemetry", "AddTelemetry(" + formatArgs(arguments) + ")"); } catch (_e) {}
            return orig.apply(this, arguments);
        });
    }
}
