// SPDX-License-Identifier: GPL-3.0-or-later
// Host test for scripts/probe.js: node probe/player/tests/test_probe.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../scripts/probe.js", import.meta.url), "utf8");
assert.equal(Buffer.byteLength(source), source.length, "probe.js must be pure ASCII");
const GETTERS = ["GetCurrentServiceType", "GetCurrentPlayInfo"];
const OTHERS = ["PlayMediaUri", "PlayerCommand", "SetVolume"];
const MESSAGES = ["RegisterNotify", "UnregisterNotify", "SendMessageSync", "SendMessageAsync"];

// Any function that is not a getter fails the test when called.
async function run({ type = () => 3, info = () => ({}), rounds = 12, modules = true } = {}) {
  const lines = [], calls = [], timers = new Map();
  let id = 0, clock = 0;
  const forbidden = (n) => () => { calls.push(n); throw new Error("called " + n); };
  const media = { PlayerCommands: { pauseCommand: "pause" } };
  for (const n of OTHERS) media[n] = forbidden(n);
  media.GetCurrentServiceType = (...a) => { calls.push("GetCurrentServiceType"); assert.equal(a.length, 0); return type(); };
  media.GetCurrentPlayInfo = (a) => { calls.push("GetCurrentPlayInfo"); return info(a); };
  const custom = Object.fromEntries(MESSAGES.map((n) => [n, forbidden(n)]));
  const g = {
    console: { log: (l) => lines.push(l) },
    setTimeout: (f, ms) => (timers.set(++id, { f, at: clock + ms }), id),
    clearTimeout: (n) => timers.delete(n),
    base_dll: { c: { 1: { exports: {} }, 2: modules ? { exports: { NativeModules: { VshNMMediaModule: media, VshNMCustomMusicModule: custom } } } : {} } },
  };
  const context = vm.createContext(g);
  vm.runInContext(source, context);
  vm.runInContext(source, context); // a second evaluation does nothing
  for (let i = 0; i < rounds; i++) {
    await new Promise((r) => setImmediate(r));
    const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
    if (!next) break;
    timers.delete(next[0]);
    clock = next[1].at;
    next[1].f();
  }
  await new Promise((r) => setImmediate(r));
  for (const l of lines) assert.ok(l.startsWith("[amps5] ") && Buffer.byteLength(l) < 512 && /^[\x20-\x7e]*$/.test(l), l);
  assert.deepEqual(calls.filter((c) => !GETTERS.includes(c)), [], "only getters are called");
  return { lines, calls, pending: timers.size, text: lines.join("\n") };
}

// Normal: active first, asks for the service the console named, logs a change once and samples.
{
  let position = 0;
  const r = await run({ info: (a) => { assert.equal(JSON.stringify(a), '{"serviceType":3}'); return { result: 0, srcId: 7, title: "Caf\u00e9", position: ++position }; } });
  assert.equal(r.lines[0], "[amps5] probe active");
  assert.equal(r.lines.filter((l) => l.includes("probe active")).length, 1);
  assert.equal(r.lines.filter((l) => l.includes("info changed")).length, 1);
  assert.ok(r.text.includes("Caf\\\\u00e9") || r.text.includes("Caf\\u00e9"));
  assert.ok(r.text.includes('"position":6') && r.text.includes("SendMessageSync:function"));
}
// Nothing plays: the info getter is not called with a guess.
for (const none of [0, -1, null, undefined, { result: 0, serviceType: 0 }]) {
  const r = await run({ type: () => none });
  assert.ok(!r.calls.includes("GetCurrentPlayInfo"));
}
// Secrets never reach the log, by name, by shape, in addresses or inside JSON text.
{
  const long = "eyJhbGciOiJFUzI1NiJ9.eyJpc3MiOiJBQkMifQ.c2lnbmF0dXJlc2lnbmF0dXJl";
  const r = await run({ info: () => ({ userName: "SECRET1", accessToken: "SECRET2", other: long, art: "https://a.example/i.jpg?sig=SECRET3",
    extra: JSON.stringify({ deep: { onlineId: "SECRET4" } }), bad: '{"token":"SECRET5"', list: [{ cookie: "SECRET6" }], title: "Song" }) });
  assert.ok(!/SECRET\d|eyJ/.test(r.text), r.text);
  assert.ok(r.text.includes("Song") && r.text.includes("https://a.example/i.jpg?..."));
}
// A long answer is split, not cut.
{
  const r = await run({ info: () => Object.fromEntries(Array.from({ length: 40 }, (_, i) => ["field" + i, "value " + i])), rounds: 2 });
  assert.ok(r.lines.map((l) => l.replace(/^\[amps5\] \+?/, "")).join("").includes('"field39":"value 39"'));
}
// Refusals are logged once and it goes on; a getter that hangs ends it.
{
  const r = await run({ type: () => Promise.reject(new Error("no")) });
  assert.equal(r.lines.filter((l) => l.includes("error: no")).length, 1);
  assert.ok(r.calls.length > 3);
  const h = await run({ type: () => new Promise(() => {}) });
  assert.equal(h.calls.length, 1);
  assert.equal(h.pending, 0);
  assert.ok(h.text.includes("end: a getter hangs"));
}
// It ends by itself, and without the module it says so.
{
  const r = await run({ rounds: 2000 });
  assert.equal(r.pending, 0);
  assert.ok(r.text.includes("end: time is up"));
  assert.ok((await run({ modules: false })).text.includes("end: no VshNMMediaModule"));
}
console.log("probe.js: all checks passed");
