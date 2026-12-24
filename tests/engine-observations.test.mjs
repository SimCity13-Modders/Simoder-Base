/** @summary Verify typed engine signals through the generated EAWebKit event wrapper. */
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const host = { consoleLogs: [] };
const receiver = {};
const original = function (id, payload) {
    assert.equal(this, receiver);
    if (payload === "reject") throw new Error("original");
    return id;
};
receiver.ReceiveGameEvent = original;
const direct = { ReceiveGameEventFromClient(id, payload) {
    return receiver.ReceiveGameEvent(id, payload);
} };
const old = () => { throw new Error("old static wrapper"); };
old.__simoderWrapped = old.__simoderCaptureV1 = true;
old.__simoderCaptureRevision = 2;
old.__simoderCaptureHost = host;
old.__simoderCaptureOriginal = direct.ReceiveGameEventFromClient;
direct.ReceiveGameEventFromClient = old;

const bundle = fs.readFileSync(new URL("../ui/applicator.js", import.meta.url), "utf8");
const load = vm.runInNewContext(bundle.replace(
    'var __entry = __require("./__root__", "./index");\n  return __entry.default(packetText);',
    'return __require("./__root__", packetText);',
), { window: { scrui: { cUIManager: direct, gUIManager: receiver } } });
const { installTelemetryHooks, installEngineObservationHook } = load("./bridge-telemetry");
const { drainEngineObservations } = load("./engine-observations");
installTelemetryHooks(host);
assert.equal(installEngineObservationHook(host, receiver), true);
assert.equal(installEngineObservationHook(host, receiver), true);
assert.equal(direct.ReceiveGameEventFromClient(7, { name: "private" }), 7);
assert.throws(() => direct.ReceiveGameEventFromClient(247678832, "reject"), /original/);
direct.ReceiveGameEventFromClient(237557144, null);
receiver.ReceiveGameEvent(237557144, { name: "private" });
receiver.ReceiveGameEvent(247678832, null);
receiver.ReceiveGameEvent(237568396, { name: "private" });
receiver.ReceiveGameEvent(237557144, null);
assert.deepEqual(JSON.parse(JSON.stringify(drainEngineObservations(host))), [
    { event: "simulation-beats", count: 2 },
    { event: "game-loaded" },
    { event: "region-updated" },
    { event: "simulation-beats", count: 1 },
]);
assert.equal(drainEngineObservations(host).length, 0);
