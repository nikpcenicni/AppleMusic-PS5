// SPDX-License-Identifier: GPL-3.0-or-later
// Phase 0, test 0.5: what does the console say about the music that plays? Read only.
// Runs once in the Control Center (NPXS40003). It calls exactly two functions of Sony's media
// module, both getters: GetCurrentServiceType and GetCurrentPlayInfo. It never sends the player a
// message or a command: SendMessageSync can block the menus for good (docs/PLAN.md, section 4).
// Everything goes to the log through console.log. Pure ASCII: EvalScript counts UTF-16.
(function (g) {
  if (g.__amps5Probe) return;
  g.__amps5Probe = true;

  var EVERY = 5000, LAST = 360, ANSWER = 10000; // 30 minutes; a call that takes 10 s ends the probe
  var LINE = 380; // the worker reads at most 511 bytes of a line
  var SECRET = /token|auth|credential|secret|cookie|passw|e-?mail|user|account|online.?id|session/i;
  var MOVES = /position|progress|elapsed|current.?time|time.?stamp/i;

  function log(text) {
    // Song titles can be in any script; the log is ASCII.
    text = String(text).replace(/[^\x20-\x7e]/g, function (c) { return "\\u" + ("000" + c.charCodeAt(0).toString(16)).slice(-4); });
    for (var i = 0, n = 0; i === 0 || i < text.length; i += LINE, n++)
      try { g.console.log("[amps5] " + (n ? "+" : "") + text.substr(i, LINE)); } catch (e) {}
  }

  // A copy that is safe to log: no logins, no address parameters, nothing that looks like a key.
  function clean(value, name, depth) {
    if (name && SECRET.test(name)) return value == null || value === "" ? value : "<hidden>";
    if (typeof value === "string") {
      if (/^\s*[{\[]/.test(value)) try { return clean(JSON.parse(value), "", depth); } catch (e) { return "<hidden: unreadable JSON>"; }
      return value.replace(/[?#].*$/, "?...").replace(/[A-Za-z0-9_\-+=.]{40,}/g, "<hidden>").slice(0, 300);
    }
    if (value === null || typeof value !== "object") return typeof value === "function" ? "<function>" : value;
    if (depth > 5) return "<deep>";
    if (Array.isArray(value)) return value.slice(0, 20).map(function (v) { return clean(v, name, depth + 1); });
    var out = {};
    Object.keys(value).forEach(function (k) { out[k] = clean(value[k], k, depth + 1); });
    return out;
  }
  function show(value) { return JSON.stringify(clean(value, "", 0)); }

  // The same without what changes every second, to log only real changes.
  function still(value) {
    return JSON.stringify(clean(value, "", 0), function (k, v) { return typeof v === "number" && MOVES.test(k) ? 0 : v; });
  }

  function modules() {
    var c = g.base_dll && g.base_dll.c;
    if (c) for (var k in c) try {
      var x = c[k] && c[k].exports;
      if (x && x.NativeModules && x.NativeModules.VshNMMediaModule) return x.NativeModules;
    } catch (e) {}
    return null;
  }

  log("probe active");
  var nm = modules(), media = nm && nm.VshNMMediaModule;
  if (!media) return log("end: no VshNMMediaModule (base_dll " + (g.base_dll ? "there" : "missing") + ")");

  // Names only: what later tests could use. Nothing here is called.
  ["VshNMMediaModule", "VshNMCustomMusicModule"].forEach(function (name) {
    var m = null;
    try { m = nm[name]; } catch (e) {}
    log("module " + name + ": " + (m ? Object.keys(m).map(function (k) { return k + ":" + typeof m[k]; }).join(" ") : "missing"));
  });
  log("player commands: " + show(media.PlayerCommands));
  if (typeof media.GetCurrentServiceType !== "function" || typeof media.GetCurrentPlayInfo !== "function")
    return log("end: a getter is missing");

  function ask(what, call) {
    return new Promise(function (ok, bad) {
      var timer = setTimeout(function () { var e = new Error(what + " did not answer"); e.fatal = true; bad(e); }, ANSWER);
      Promise.resolve().then(call).then(function (v) { clearTimeout(timer); ok(v); }, function (e) { clearTimeout(timer); bad(e); });
    });
  }

  var round = 0, lastType = null, lastInfo = null, lastError = null;
  function look() {
    round++;
    ask("GetCurrentServiceType", function () { return media.GetCurrentServiceType(); }).then(function (r) {
      var type = r && typeof r === "object" ? r.serviceType : r;
      if (show(r) !== lastType) log("service: " + (lastType = show(r)));
      if (!(type > 0)) { lastInfo = null; return; }
      // Only the service the console itself has just named; no guessing.
      return ask("GetCurrentPlayInfo", function () { return media.GetCurrentPlayInfo({ serviceType: type }); }).then(function (info) {
        var now = still(info);
        if (now !== lastInfo) log("info changed: " + show(info));
        else if (round % 6 === 0) log("info: " + show(info)); // does the position move?
        lastInfo = now;
      });
    }).then(function () { lastError = null; }, function (e) {
      var text = String(e && e.message || e);
      if (text !== lastError) log("error: " + clean(text, "", 0));
      lastError = text;
      return !!(e && e.fatal);
    }).then(function (stop) {
      if (stop === true || round >= LAST) return log("end: " + (stop === true ? "a getter hangs" : "time is up"));
      if (round % 60 === 0) log("still looking, round " + round);
      setTimeout(look, EVERY);
    });
  }
  look();
})(typeof globalThis !== "undefined" ? globalThis : this);
