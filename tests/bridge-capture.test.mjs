/** @summary Verify generated bridge wrappers preserve behavior and retain bounded, sanitized observations. */
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const bundle = fs.readFileSync(new URL("../ui/applicator.js", import.meta.url), "utf8");
const previous = function (query) { return query === "periodTimes/0" ? '{"json":0.5}' : '{"json":42}'; };
previous.__simoderWrapped = true;
const win = {
    console: { log() { return "logged"; } },
    Client: {
        RequestGameData: previous,
        PostGameCommand: function (arg) { if (arg === "fail") throw new Error("native error"); return this === win.Client ? 7 : -1; },
        SendGameAction: function () { return 11; },
    },
    scrui: { cUIManager: { ReceiveGameEventFromClient: function (id) { return id; } } },
};
const load = vm.runInNewContext(bundle.replace(
    'var __entry = __require("./__root__", "./index");\n  return __entry.default(packetText);',
    'return __require("./__root__", packetText);',
), { window: win });
const { installTelemetryHooks } = load("./bridge-telemetry");
const host = { consoleLogs: [] };
installTelemetryHooks(host);
installTelemetryHooks(host);
assert.equal(host.bridgeCapture.hooks.query, true);
assert.equal(host.bridgeCapture.hooks.command, true);
assert.equal(win.Client.RequestGameData("GetRegionDetails/private-region-name"), '{"json":42}');
assert.equal(win.Client.RequestGameData("periodTimes/0"), '{"json":0.5}');
assert.equal(host.bridgeCapture.clock.gameClockSeconds, 43200);
assert.equal(win.Client.PostGameCommand("selectTool/secret"), 7);
assert.throws(() => win.Client.PostGameCommand("fail"), /native error/);
assert.equal(host.bridgeCapture.records.filter((entry) => entry.channel === "command")[0].returned, true);
assert.equal(host.bridgeCapture.records.filter((entry) => entry.channel === "command")[1].returned, false);
assert.equal(win.scrui.cUIManager.ReceiveGameEventFromClient(182429322), 182429322);
assert.equal(win.console.log("secret console payload"), "logged");
assert.equal(host.bridgeCapture.counts.console.observed, 1);
assert.equal(host.bridgeCapture.counts.region.observed, 1);
assert.equal(host.bridgeCapture.counts.regionResult.observed, 1);
assert.equal(host.bridgeCapture.counts.command.observed, 2);
assert.equal(host.bridgeCapture.counts.event.observed, 1);
assert.equal(JSON.stringify(host.bridgeCapture).includes("private-region-name"), false);
assert.equal(JSON.stringify(host.bridgeCapture).includes("secret"), false);
win.Client.RequestGameData("PrivatePlayerName");
assert.equal(JSON.stringify(host.bridgeCapture).includes("PrivatePlayerName"), false);
for (let index = 0; index < 600; index += 1) win.Client.RequestGameData("OtherQuery");
assert.equal(host.bridgeCapture.records.length, 512);
assert.ok(host.bridgeCapture.counts.query.dropped > 0);
assert.equal(host.bridgeCapture.counts.query.observed, 601);
for (let index = 0; index < 1200; index += 1) win.scrui.cUIManager.ReceiveGameEventFromClient(182429322);
assert.equal(host.bridgeCapture.records.length, 512);
assert.equal(host.bridgeCapture.counts.command.retained, 2);
assert.ok(host.bridgeCapture.counts.event.dropped > 0);
assert.equal(host.bridgeCapture.records.filter((entry) => entry.channel === "command").length, 2);
assert.equal(Object.values(host.bridgeCapture.counts).reduce((sum, count) => sum + count.retained, 0), 512);
const nextHost = { consoleLogs: [] };
installTelemetryHooks(nextHost);
win.console.log("another secret");
assert.equal(nextHost.bridgeCapture.counts.console.observed, 1);
assert.equal(host.bridgeCapture.counts.console.observed, 1);
win.Client.RequestGameData("RegionID/secret");
assert.equal(nextHost.bridgeCapture.counts.region.observed, 1);
assert.equal(host.bridgeCapture.counts.region.observed, 1);
assert.equal(JSON.stringify(nextHost.bridgeCapture).includes("secret"), false);
nextHost.simoderProbing = true;
win.Client.RequestGameData("RegionID/secret");
assert.equal(nextHost.bridgeCapture.counts.region.observed, 1);
delete win.Client;
installTelemetryHooks(nextHost);
assert.equal(nextHost.bridgeCapture.hooks.query, false);
console.log("bridge-capture: passed");
