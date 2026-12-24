/** @summary Verify host-configurable UI budgets and observable drop/truncation telemetry in the applicator bundle. */
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const bundle = fs.readFileSync(new URL("../ui/applicator.js", import.meta.url), "utf8");
const load = vm.runInNewContext(bundle.replace(
    'var __entry = __require("./__root__", "./index");\n  return __entry.default(packetText);',
    'return __require("./__root__", packetText);',
), { window: {} });
const {
    applyUiLimits, resolveUiLimits, uiLimitsTelemetry,
} = load("./limits");
const { eventsForGeneration } = load("./patch-events");
const { pushConsoleLog } = load("./bridge-telemetry");
const { beginBridgeCall, bridgeCapture } = load("./bridge-capture");

test("defaults and host-provided UI limits are validated and clamped", () => {
    const emptyConfig = { invalid: 0, clamped: 0, unknown: 0, diagnostics: [] };
    const defaults = resolveUiLimits(null, emptyConfig);
    assert.deepEqual(JSON.parse(JSON.stringify(defaults.events)), { queue: 64, consoleLogEntries: 64, consoleMessageLength: 512, bridgeRecords: 512 });
    assert.deepEqual(emptyConfig, { invalid: 0, clamped: 0, unknown: 0, diagnostics: [] });

    const config = { invalid: 0, clamped: 0, unknown: 0, diagnostics: [] };
    const resolved = resolveUiLimits({
        events: { queue: 2, consoleLogEntries: 100000, consoleMessageLength: "bad", bridgeRecords: 32, bogus: 1 },
        extra: {},
    }, config);
    assert.equal(resolved.events.queue, 2);
    assert.equal(resolved.events.consoleLogEntries, 4096, "out-of-range value clamps to its ceiling");
    assert.equal(resolved.events.consoleMessageLength, 512, "invalid value falls back to the default");
    assert.equal(resolved.events.bridgeRecords, 32);
    assert.equal(config.clamped, 1);
    assert.equal(config.invalid, 1);
    assert.equal(config.unknown, 2);
    assert.ok(config.diagnostics.some((line) => line.indexOf("consoleLogEntries") !== -1 && line.indexOf("4096") !== -1));
});

test("event queue respects configured budget and counts dropped events", () => {
    const host = { events: [] };
    const emit = eventsForGeneration(1);
    for (let i = 0; i < 70; i += 1) { emit(host, "p", "action_" + i); }
    assert.equal(host.events.length, 64);
    assert.equal(uiLimitsTelemetry(host).eventQueueDropped, 6);

    const configuredHost = { events: [] };
    applyUiLimits(configuredHost, { limits: { events: { queue: 2 } } });
    const emitConfigured = eventsForGeneration(2);
    for (let i = 0; i < 5; i += 1) { emitConfigured(configuredHost, "p", "action_" + i); }
    assert.equal(configuredHost.events.length, 2);
    const telemetry = uiLimitsTelemetry(configuredHost);
    assert.equal(telemetry.limits.queue, 2);
    assert.equal(telemetry.eventQueueDropped, 3);

    const invalidHost = { events: [] };
    applyUiLimits(invalidHost, { limits: { events: { queue: 999999, bogus: true } } });
    const invalidTelemetry = uiLimitsTelemetry(invalidHost);
    assert.equal(invalidTelemetry.limits.queue, 4096);
    assert.equal(invalidTelemetry.config.clamped, 1);
    assert.equal(invalidTelemetry.config.unknown, 1);
    assert.ok(invalidTelemetry.config.diagnostics.length >= 2);
});

test("console log buffer and message length respect configured budgets and report drops/truncations", () => {
    const host = { consoleLogs: [] };
    pushConsoleLog(host, "info", "test", "x".repeat(600));
    assert.equal(host.consoleLogs.length, 1);
    assert.equal(host.consoleLogs[0].message.length, 515, "512 characters plus ellipsis");
    let telemetry = uiLimitsTelemetry(host);
    assert.equal(telemetry.consoleLogsTruncated, 1);
    assert.equal(telemetry.consoleLogsDropped, 0);

    const configuredHost = { consoleLogs: [] };
    applyUiLimits(configuredHost, { limits: { events: { consoleLogEntries: 2, consoleMessageLength: 16 } } });
    pushConsoleLog(configuredHost, "info", "test", "12345678901234567890");
    pushConsoleLog(configuredHost, "info", "test", "ok");
    pushConsoleLog(configuredHost, "info", "test", "dropped");
    assert.equal(configuredHost.consoleLogs.length, 2);
    assert.equal(configuredHost.consoleLogs[0].message, "1234567890123456...");
    telemetry = uiLimitsTelemetry(configuredHost);
    assert.equal(telemetry.limits.consoleLogEntries, 2);
    assert.equal(telemetry.limits.consoleMessageLength, 16);
    assert.equal(telemetry.consoleLogsTruncated, 1);
    assert.equal(telemetry.consoleLogsDropped, 1);
});

test("bridge capture respects configured record budget and keeps dropped counts observable", () => {
    const host = { consoleLogs: [] };
    applyUiLimits(host, { limits: { events: { bridgeRecords: 16 } } });
    for (let i = 0; i < 17; i += 1) {
        beginBridgeCall(host, "PostGameCommand", "selectTool/" + i);
    }
    const capture = bridgeCapture(host);
    assert.equal(capture.records.length, 16);
    assert.equal(capture.counts.command.dropped, 1);
});

console.log("base-limits: passed");
