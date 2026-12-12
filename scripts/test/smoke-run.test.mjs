// The runner (W1) with every outside call stubbed: runIso, the operator reads, the fake server, Xvfb's socket.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeRoot } from "../smoke/iso.mjs";
import { freeDisplay, smokeRun, stopProcesses, xvfbArgs } from "../smoke/run.mjs";

const made = [];
after(() => made.forEach((r) => fs.rmSync(r, { recursive: true, force: true })));
const makeRootFn = () => (made.push(makeRoot("/tmp/hs-test-run-")), made.at(-1));
const outDir = fs.mkdtempSync("/tmp/hs-test-out-");
made.push(outDir);

const OPERATOR = { pid: 1, coreId: "c-op", home: { top: ["shared.json"], mods: [], layouts: [] } };
const NAMES = ["cao-alpha", "cao-beta"];

// A scratch Herdr played by stubs. upOn: the displays a window comes up on. scratchId: the id the scratch core reports.
function world({ upOn = [":99"], scratchId = "c-scratch", states = [], x11Display = ":1" } = {}) {
  const calls = [];
  const kills = [];
  const lines = [];
  let nextPid = 500;
  let layout = "main";
  const fake = { port: 41000, downed: false, closed: false };
  fake.down = async () => (fake.downed = true);
  fake.close = async () => (fake.closed = true);
  let reads = 0;
  const runIsoFn = (run, cmd, args, opts = {}) => {
    calls.push({ cmd, args, display: run.display, bg: !!opts.bg, gate: run.gatePassed, session: opts.session });
    if (opts.bg) {
      run.pids.push(nextPid++);
      return { pid: run.pids.at(-1) };
    }
    if (cmd === "herdr-app" && args[0] === "status") {
      if (!upOn.includes(run.display)) return { status: 1, stdout: "", stderr: "no window" };
      return { status: 0, stdout: JSON.stringify({ layout, overlays: [], errors: [] }) };
    }
    if (cmd === "herdr-app" && args[0] === "do") layout = args.at(-1);
    if (cmd === "herdr-app" && args[0] === "shot") fs.writeFileSync(args[1], "png");
    if (cmd === "hc" && args[1] === "status") return { status: 0, stdout: JSON.stringify({ pid: 9, core: { id: scratchId } }) };
    return { status: 0, stdout: "" };
  };
  const shared = (root) => {
    const s = { "caowin.colors": { "cao-alpha": "a", "cao-beta": "b" }, "caowin.cao": { auth: false, unreachable: fake.downed } };
    fs.writeFileSync(path.join(root, "app/shared.json"), JSON.stringify(s));
  };
  const deps = {
    runIsoFn: (run, ...a) => (fs.existsSync(path.join(run.root, "app")) && shared(run.root), runIsoFn(run, ...a)),
    readState: () => states[reads++] ?? OPERATOR,
    startFake: async () => fake,
    reap: () => [],
    makeRootFn,
    outDir,
    log: (l) => lines.push(l),
    sleep: async () => {},
    kill: (pid, sig) => kills.push([pid, sig]),
    exists: (p) => p.startsWith("/tmp/.X11-unix/"),
    x11Display,
    names: NAMES,
  };
  return { deps, calls, kills, lines, fake };
}

test("freeDisplay picks the first display from :99 with no lock file", () => {
  assert.equal(
    freeDisplay(99, () => false),
    99,
  );
  assert.throws(() => freeDisplay(99, () => true), /no free display/);
  const taken = new Set(["/tmp/.X99-lock", "/tmp/.X100-lock"]);
  assert.equal(
    freeDisplay(99, (p) => taken.has(p)),
    101,
  );
  assert.deepEqual(xvfbArgs(101), [":101", "-screen", "0", "1600x1000x24", "-nolisten", "tcp"]);
});

test("stopProcesses ends only the run's own pids, by pid, newest first, and forgets them", () => {
  const run = { pids: [10, 11, 12] };
  const kills = [];
  stopProcesses(run, (pid, sig) => kills.push([pid, sig]));
  assert.deepEqual(kills, [
    [12, "SIGTERM"],
    [11, "SIGTERM"],
    [10, "SIGTERM"],
  ]);
  assert.deepEqual(run.pids, []);
  stopProcesses({ pids: [13] }, () => {
    throw Object.assign(new Error("gone"), { code: "ESRCH" });
  });
});

test("a good run: Xvfb, the app, the gate, the CAO machine, four ok cases, then everything stopped and the root removed", async () => {
  const w = world();
  const r = await smokeRun(w.deps);
  assert.deepEqual(r.problems, []);
  assert.equal(r.ok, true);
  assert.equal(r.fellBack, false);
  assert.deepEqual(
    r.results.map((x) => x.status),
    ["ok", "ok", "ok", "ok"],
  );
  const order = w.calls.map((c) => `${c.cmd} ${c.args[0] ?? ""} ${c.args[1] ?? ""}`.trim());
  assert.equal(order[0], "Xvfb :99 -screen");
  assert.equal(order[1], "herdr-app");
  assert.ok(order.indexOf("hc server status") < order.indexOf("hc machine add"));
  // both scratch cores stop: the CAO machine's `cao` session first, then the window's default one
  const stops = w.calls.filter((c) => c.cmd === "hc" && c.args[1] === "stop");
  assert.deepEqual(
    stops.map((c) => c.session),
    ["cao", undefined],
  );
  assert.equal(order.at(-1), "hc server stop");
  for (const c of w.calls.filter((c) => c.cmd === "hc" && c.args[1] !== "status")) assert.equal(c.gate, true, c.args.join(" "));
  assert.deepEqual(w.kills, [
    [501, "SIGTERM"],
    [500, "SIGTERM"],
  ]);
  assert.equal(w.fake.closed, true);
  assert.equal(fs.existsSync(r.root), false);
  assert.ok(w.lines.some((l) => l.startsWith(`smoke test: screenshots in ${outDir}`)));
  assert.ok(fs.readdirSync(outDir).length >= 1);
});

test("when Xvfb cannot host Herdr, the first app is stopped, then one visible retry on the X11 display, said", async () => {
  const w = world({ upOn: [":1"] });
  const r = await smokeRun(w.deps);
  assert.equal(r.ok, true, r.problems.join("\n"));
  assert.equal(r.fellBack, true);
  assert.ok(w.lines.includes("smoke test: fell back to a visible window on DISPLAY=:1"));
  const starts = w.calls.filter((c) => c.cmd === "herdr-app" && c.bg);
  assert.deepEqual(
    starts.map((c) => c.display),
    [":99", ":1"],
  );
  assert.ok(
    w.kills.some(([pid]) => pid === 501),
    "the first app was stopped by its pid",
  );
  assert.ok(w.kills.findIndex(([pid]) => pid === 501) < w.kills.length - 2, "before the retry's teardown");
});

test("a failure before the gate passed still proves the scratch core in teardown and stops both scratch cores", async () => {
  const w = world({ upOn: [] }); // no window on Xvfb, none on the fallback either
  const r = await smokeRun(w.deps);
  assert.equal(r.ok, false);
  const last = w.calls.slice(-3).map((c) => `${c.args.join(" ")}${c.session ? ` @${c.session}` : ""}`);
  assert.deepEqual(last, ["server status --json", "server stop @cao", "server stop"]);
});

test("an operator change seen after the first attempt stops the run, lists it, and starts no second app", async () => {
  const changed = { ...OPERATOR, coreId: "c-other" };
  const w = world({ upOn: [], states: [OPERATOR, changed, changed] });
  const r = await smokeRun(w.deps);
  assert.equal(r.ok, false);
  assert.match(r.problems.join("\n"), /core id changed: c-op to c-other/);
  assert.equal(w.calls.filter((c) => c.cmd === "herdr-app" && c.bg).length, 1);
  assert.ok(!w.lines.some((l) => /fell back/.test(l)));
});

test("a change to the operator's state by the end fails a run whose cases passed, listing the change", async () => {
  const w = world({ states: [OPERATOR, { ...OPERATOR, home: { ...OPERATOR.home, mods: ["stray"] } }] });
  const r = await smokeRun(w.deps);
  assert.equal(r.ok, false);
  assert.match(r.problems.join("\n"), /operator's state changed.*\n.*mods\/: added stray/);
});

test("a scratch core with the operator's id stops the run before any mutating call, and nothing stops a core", async () => {
  const w = world({ scratchId: "c-op" });
  const r = await smokeRun(w.deps);
  assert.equal(r.ok, false);
  assert.match(r.problems.join("\n"), /same core/);
  assert.deepEqual(
    w.calls.filter((c) => c.cmd === "hc" && c.args[1] !== "status"),
    [],
  );
  assert.equal(w.calls.filter((c) => c.cmd === "herdr-app" && c.args[0] === "do").length, 0);
  assert.equal(fs.existsSync(r.root), false);
});

test("no window on Xvfb and no X11 display: the run fails with that reason and never touches Wayland", async () => {
  const w = world({ upOn: [], x11Display: null });
  const r = await smokeRun(w.deps);
  assert.equal(r.ok, false);
  assert.match(r.problems.join("\n"), /no X11 display/);
  assert.equal(w.calls.filter((c) => c.cmd === "herdr-app" && c.bg).length, 1);
});

test("a failed operator read refuses the run before any scratch root or process exists", async () => {
  const w = world();
  w.deps.readState = () => {
    throw new Error("operator core: hc could not run");
  };
  await assert.rejects(smokeRun(w.deps), /hc could not run/);
  assert.equal(w.calls.length, 0);
});

test("the cleanup given to the signal handler stops everything once, however often it is called", async () => {
  const w = world();
  let cleanup;
  w.deps.onSignal = (fn) => (cleanup = fn);
  const r = await smokeRun(w.deps);
  const stops = () => w.calls.filter((c) => c.args[1] === "stop").length;
  assert.equal(stops(), 2); // the cao core and the window core
  await cleanup();
  assert.equal(stops(), 2); // the cao core and the window core
  assert.equal(fs.existsSync(r.root), false);
});
