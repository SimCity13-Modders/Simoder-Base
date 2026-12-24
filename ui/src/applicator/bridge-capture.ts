/** Bounded, privacy-preserving observations from the EAWebKit JavaScript bridge. */

import { ensureUiLimits } from "./limits";

const CHANNELS = ["command", "query", "clock", "clockResult", "other", "console", "result", "event", "mutation", "mutationResult", "template", "templateResult", "region", "regionResult"];
const KNOWN_OPERATIONS = ["periodTimes", "gamespeed", "RegionTemplates", "GetRegionDetails", "LatestBox", "activeBoxId", "ActiveCityUID", "RegionID", "SaveLocalGame", "SaveRegionAs", "UpdateBoxName", "UpdateRegionName", "CreateRegion", "CreateBox", "ClaimBox", "selectTool", "deselecttool", "RoadDrawType", "camera"];

/** Initialize one capture for the lifetime of the current UI host. */
export function bridgeCapture(host: any): any {
    if (!host.bridgeCapture || host.bridgeCapture.version !== 1) {
        const counts: any = {};
        for (let i = 0; i < CHANNELS.length; i += 1) {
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
function record(host: any, channel: string, operation: string, sequence: number, returned: boolean | null): any {
    const capture = bridgeCapture(host);
    const stats = capture.counts[channel];
    if (!stats) { return null; }
    stats.observed += 1;
    const maxRecords = ensureUiLimits(host).events.bridgeRecords;
    if (capture.records.length >= maxRecords) {
        // Evict from the largest channel to preserve less frequent observations.
        let largestChannel = "";
        let largestCount = 0;
        for (let i = 0; i < CHANNELS.length; i += 1) {
            const count = capture.counts[CHANNELS[i]].retained;
            if (count > largestCount) { largestCount = count; largestChannel = CHANNELS[i]; }
        }
        let oldest = 0;
        while (oldest < capture.records.length && capture.records[oldest].channel !== largestChannel) { oldest += 1; }
        const removed = capture.records.splice(oldest < capture.records.length ? oldest : 0, 1)[0];
        if (removed && capture.counts[removed.channel]) {
            capture.counts[removed.channel].retained -= 1;
            capture.counts[removed.channel].dropped += 1;
        }
    }
    const entry = { sequence: sequence, channel: channel, operation: operation, observedAt: Date.now(), returned: returned };
    capture.records.push(entry);
    stats.retained += 1;
    return entry;
}

/** Classify a query using the shared channel names of the native observer. */
function queryChannel(head: string): string {
    if (head === "periodTimes" || head === "gamespeed") { return "clock"; }
    if (head === "RegionTemplates") { return "template"; }
    if (head === "GetRegionDetails" || head === "LatestBox" || head === "activeBoxId" || head === "ActiveCityUID" || head === "RegionID") { return "region"; }
    if (head === "SaveLocalGame" || head === "SaveRegionAs" || head === "UpdateBoxName" || head === "UpdateRegionName" || head === "CreateRegion" || head === "CreateBox" || head === "ClaimBox") { return "mutation"; }
    return "query";
}

/** Retain only a bounded operation name, never query parameters. */
function operationHead(raw: any): string {
    if (typeof raw !== "string") { return "<unknown>"; }
    const head = raw.split("/")[0];
    return KNOWN_OPERATIONS.indexOf(head) >= 0 ? head : "<redacted>";
}

/** Record a synchronous bridge invocation and return its correlation token. */
export function beginBridgeCall(host: any, method: string, argument: any): any {
    const capture = bridgeCapture(host);
    const head = operationHead(argument);
    const channel = method === "RequestGameData" ? queryChannel(head) : method === "PostGameCommand" ? "command" : "other";
    const sequence = capture.nextSequence++;
    const entry = record(host, channel, head, sequence, null);
    if (method === "RequestGameData") { capture.pendingQueries += 1; }
    return { channel: channel, operation: head, sequence: sequence, query: argument, entry: entry };
}

/** Record a completed query and update the optional clock from numeric observations. */
export function endBridgeCall(host: any, token: any, returned: boolean, value: any): void {
    const channel = token.channel;
    if (channel !== "command" && channel !== "other") {
        const resultChannel = channel === "query" ? "result" : channel + "Result";
        record(host, resultChannel, token.operation, token.sequence, returned);
        const capture = bridgeCapture(host);
        capture.pendingQueries = Math.max(0, capture.pendingQueries - 1);
    } else if (token.entry) {
        token.entry.returned = returned;
    }
    if (!returned || channel !== "clock") { return; }
    try {
        let decoded = typeof value === "string" ? JSON.parse(value) : value;
        if (Object.prototype.toString.call(decoded) === "[object Array]" && decoded.length === 1) { decoded = decoded[0]; }
        if (decoded && typeof decoded === "object" && decoded.json !== undefined) { decoded = decoded.json; }
        const clock = bridgeCapture(host).clock;
        if (token.query === "periodTimes/0" && typeof decoded === "number" && isFinite(decoded) && decoded >= 0 && decoded <= 1) {
            clock.previousClockSeconds = clock.gameClockSeconds;
            clock.previousClockObservedAt = clock.clockObservedAt;
            clock.gameClockSeconds = (decoded % 1) * 86400;
            clock.clockObservedAt = Date.now();
        } else if (token.query === "gamespeed" && typeof decoded === "number") {
            if (decoded === 182362487) { clock.paused = true; }
            else if (decoded === 182362527 || decoded === 182362531 || decoded === 182362534) { clock.paused = false; }
            else { clock.paused = null; }
            clock.speedObservedAt = Date.now();
        }
    } catch (_e) { /* Invalid clock data is an unknown observation. */ }
}

/** Record a reverse UI event without retaining its payload. */
export function recordBridgeEvent(host: any, eventId: any): void {
    const capture = bridgeCapture(host);
    const operation = typeof eventId === "number" && isFinite(eventId) ? String(eventId) : "<unknown>";
    record(host, "event", operation, capture.nextSequence++, null);
}

/** Record a console occurrence without retaining potentially sensitive text. */
export function recordBridgeConsole(host: any): void {
    const capture = bridgeCapture(host);
    record(host, "console", "console", capture.nextSequence++, null);
}
