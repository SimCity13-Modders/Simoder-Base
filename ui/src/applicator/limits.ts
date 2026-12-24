/**
 * Host-provided Base UI budgets and observable drop/truncation telemetry.
 *
 * The host may supply `packet.limits.events` in a UI sync packet; values are validated, clamped
 * to the documented safe ranges, and invalid/unknown fields are reported. Without host-supplied
 * limits the documented defaults below apply. Event-queue drops and console-log drops/truncations
 * are counted so they are observable in `limitsTelemetry` instead of silently disappearing.
 */

/** Resolved UI event/console budgets. */
export type UiLimits = {
    events: {
        queue: number;
        consoleLogEntries: number;
        consoleMessageLength: number;
        bridgeRecords: number;
    };
};

/** Bounded configuration diagnostics for one resolved limits packet. */
export type UiLimitsConfig = {
    invalid: number;
    clamped: number;
    unknown: number;
    diagnostics: string[];
};

type LimitSpec = { key: string; fallback: number; min: number; max: number };

const EVENT_SPECS: LimitSpec[] = [
    { key: "queue", fallback: 64, min: 1, max: 4096 },
    { key: "consoleLogEntries", fallback: 64, min: 1, max: 4096 },
    { key: "consoleMessageLength", fallback: 512, min: 16, max: 16384 },
    { key: "bridgeRecords", fallback: 512, min: 16, max: 16384 },
];
const MAX_DIAGNOSTICS = 8;

/** Test whether a value is a finite integer. */
function isInteger(value: any): boolean {
    return typeof value === "number" && isFinite(value) && Math.floor(value) === value;
}

/** Build one fresh default event-budget table. */
function defaultEvents(): UiLimits["events"] {
    return { queue: 64, consoleLogEntries: 64, consoleMessageLength: 512, bridgeRecords: 512 };
}

/** Append one bounded configuration diagnostic. */
function diagnose(config: UiLimitsConfig, kind: "invalid" | "clamped" | "unknown", message: string): void {
    config[kind] += 1;
    if (config.diagnostics.length < MAX_DIAGNOSTICS) { config.diagnostics.push(message); }
}

/** Validate and resolve host-provided UI limits against documented defaults and safe ranges. */
export function resolveUiLimits(raw: any, config: UiLimitsConfig): UiLimits {
    const resolved: UiLimits = { events: defaultEvents() };
    if (raw === undefined || raw === null) { return resolved; }
    if (typeof raw !== "object" || Object.prototype.toString.call(raw) === "[object Array]") {
        diagnose(config, "invalid", "limits: expected object");
        return resolved;
    }
    for (const area in raw) {
        if (!Object.prototype.hasOwnProperty.call(raw, area)) { continue; }
        if (area !== "events") { diagnose(config, "unknown", "limits." + area + ": unknown area"); }
    }
    const events = raw.events;
    if (events === undefined || events === null) { return resolved; }
    if (typeof events !== "object" || Object.prototype.toString.call(events) === "[object Array]") {
        diagnose(config, "invalid", "limits.events: expected object");
        return resolved;
    }
    for (let i = 0; i < EVENT_SPECS.length; i += 1) {
        const spec = EVENT_SPECS[i];
        const value = events[spec.key];
        if (value === undefined || value === null) { continue; }
        const label = "limits.events." + spec.key;
        if (!isInteger(value)) {
            diagnose(config, "invalid", label + ": expected integer");
        } else if (value < spec.min || value > spec.max) {
            const clamped = Math.max(spec.min, Math.min(spec.max, value));
            (resolved.events as any)[spec.key] = clamped;
            diagnose(config, "clamped", label + ": " + String(value) + " -> " + String(clamped));
        } else {
            (resolved.events as any)[spec.key] = value;
        }
    }
    for (const key in events) {
        if (!Object.prototype.hasOwnProperty.call(events, key)) { continue; }
        let known = false;
        for (let i = 0; i < EVENT_SPECS.length; i += 1) { if (EVENT_SPECS[i].key === key) { known = true; } }
        if (!known) { diagnose(config, "unknown", "limits.events." + key + ": unknown limit"); }
    }
    return resolved;
}

/** Ensure the drop/truncation counters exist on one UI host. */
function ensureTelemetry(host: any): any {
    if (!host.limitsTelemetry) {
        host.limitsTelemetry = { eventQueueDropped: 0, consoleLogsDropped: 0, consoleLogsTruncated: 0 };
    }
    return host.limitsTelemetry;
}

/** Resolve or reuse the host budgets without requiring a new packet. */
export function ensureUiLimits(host: any): UiLimits {
    ensureTelemetry(host);
    if (!host.limits) {
        host.limitsConfig = { invalid: 0, clamped: 0, unknown: 0, diagnostics: [] };
        host.limits = resolveUiLimits(null, host.limitsConfig);
    }
    return host.limits;
}

/** Apply host-provided `packet.limits` (if present) before hooks or patches run. */
export function applyUiLimits(host: any, packet: any): UiLimits {
    ensureTelemetry(host);
    const source = packet && typeof packet === "object" ? packet.limits : null;
    if (source !== undefined && source !== null) {
        const config: UiLimitsConfig = { invalid: 0, clamped: 0, unknown: 0, diagnostics: [] };
        host.limitsConfig = config;
        host.limits = resolveUiLimits(source, config);
    }
    return ensureUiLimits(host);
}

/** Count one bounded event/log drop for observable telemetry. */
export function recordLimitDrop(host: any, key: "eventQueueDropped" | "consoleLogsDropped", count: number = 1): void {
    const telemetry = ensureTelemetry(host);
    telemetry[key] += count;
}

/** Count one bounded console-message truncation for observable telemetry. */
export function recordLimitTruncation(host: any, key: "consoleLogsTruncated", count: number = 1): void {
    const telemetry = ensureTelemetry(host);
    telemetry[key] += count;
}

/** Build a detached telemetry snapshot for the UI sync reply. */
export function uiLimitsTelemetry(host: any): any {
    const limits = ensureUiLimits(host);
    const telemetry = ensureTelemetry(host);
    const config = host.limitsConfig || { invalid: 0, clamped: 0, unknown: 0, diagnostics: [] };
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
