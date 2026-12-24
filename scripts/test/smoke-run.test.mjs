// The runner (W2.1) with every outside call stubbed: runIso, the operator reads, the fake server, the cases, the
// pointer helper. sway is played by a stub that makes its two sockets in the run's runtime dir.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeRoot, newRun } from "../smoke/iso.mjs";
import { findSockets, restartWindow, smokeRun, stopProcesses } from "../smoke/run.mjs";

const made = [];
after(() => made.forEach((r) => fs.rmSync(r, { recursive: true, force: true })));
const makeRootFn = () => (made.push(makeRoot("/tmp/hs-test-run-")), made.at(-1));
const outDir = fs.mkdtempSync("/tmp/hs-test-out-");
made.push(outDir);

const OPERATOR = { pid: 1, coreId: "c-op", home: { top: ["shared.json"], mods: [], layouts: [] } };

// A scratch Herdr played by stubs. swayUp: sway makes its sockets. appUp: herdr-app status answers.
function world({ swayUp = true, appUp = true, scratchId = "c-scratch", states = [] } = {}) {
  const calls = [];
  const kills = [];
  const lines = [];
  const pointer = { closed: false, close: () => (pointer.closed = true) };
  let nextPid = 500;
  const fake = { port: 41000, closed: false };
  fake.close = async () => (fake.closed = true);
  let reads = 0;
  const runIsoFn = (run, cmd, args, opts = {}) => {
    calls.push({ cmd, args, bg: !!opts.bg, gate: run.gatePassed, session: opts.session, wayland: run.wayland, created: run.createdRoot });
    if (opts.bg) {
      const pid = nextPid++;
      run.pids.push(pid);
      if (cmd === "sway") {
        fs.writeFileSync(path.join(run.root, "sway.log"), "sway: started\n");
        if (swayUp) for (const s of ["wayland-1", `sway-ipc.1000.${pid}.sock`]) fs.writeFileSync(path.join(run.root, "run", s), "");
      }
      if (cmd === "herdr-app") fs.writeFileSync(path.join(run.root, "app.log"), "app: no surface\n");
      return { pid };
    }
    if (cmd === "herdr-app" && args[0] === "status") return appUp ? { status: 0, stdout: "{}" } : { status: 1, stdout: "", stderr: "down" };
    if (cmd === "hc" && args[1] === "status") return { status: 0, stdout: JSON.stringify({ pid: 9, core: { id: scratchId } }) };
    return { status: 0, stdout: "" };
  };
  const deps = {
    runIsoFn,
    readState: () => states[reads++] ?? OPERATOR,
    startFake: async () => fake,
    reap: () => [],
    makeRootFn,
    // every stub pid ran in the newest scratch root (the pid check reads /proc/<pid>/environ in a real run)
    envOf: () => ({ XDG_RUNTIME_DIR: path.join(made.at(-1), "run") }),
    outDir,
    log: (l) => lines.push(l),
    sleep: async () => {},
    kill: (pid, sig) => kills.push([pid, sig]),
    helperReady: () => {},
    startPointerFn: (run) => (calls.push({ cmd: "vpointer", args: [], bg: true, gate: run.gatePassed }), run.pids.push(nextPid++), pointer),
    runCasesFn: async (run, ctx) => (calls.push({ cmd: "cases", ctx }), [{ id: "C1", status: "ok", problems: [], notes: [] }]),
  };
  return { deps, calls, kills, lines, fake, pointer };
}

const order = (calls) => calls.map((c) => `${c.cmd} ${c.args?.[0] ?? ""} ${c.args?.[1] ?? ""}`.trim());

test("findSockets finds the compositor socket and sway's IPC socket among the runtime dir's names", () => {
  assert.deepEqual(findSockets("/tmp/hs-x/run", ["wayland-1.lock", "wayland-1", "sway-ipc.1000.42.sock", "hc"]), {
    wayland: "/tmp/hs-x/run/wayland-1",
    swaysock: "/tmp/hs-x/run/sway-ipc.1000.42.sock",
  });
  assert.equal(findSockets("/tmp/hs-x/run", ["wayland-1"]), null);
  assert.equal(findSockets("/tmp/hs-x/run", ["sway-ipc.1000.42.sock"]), null);
  assert.equal(findSockets("/tmp/hs-x/run", []), null);
});

const inRoot = (root) => ({ envOf: () => ({ XDG_RUNTIME_DIR: `${root}/run` }), cmdlineOf: () => null });

test("stopProcesses ends only the run's own pids, by pid, newest first, and forgets them", () => {
  const run = { root: "/tmp/hs-x", pids: [10, 11, 12] };
  const kills = [];
  stopProcesses(run, (pid, sig) => kills.push([pid, sig]), inRoot("/tmp/hs-x"));
  assert.deepEqual(kills, [
    [12, "SIGTERM"],
    [11, "SIGTERM"],
    [10, "SIGTERM"],
  ]);
  assert.deepEqual(run.pids, []);
  stopProcesses(
    { root: "/tmp/hs-x", pids: [13] },
    () => {
      throw Object.assign(new Error("gone"), { code: "ESRCH" });
    },
    inRoot("/tmp/hs-x"),
  );
});

// Supervisor rule (Q139 A): a saved pid is signalled only when its own env (or, for sway, its command line) shows it
// ran in this run's root; a reused pid, another root's process or an unreadable one is never signalled.
test("stopProcesses never signals a pid that does not belong to the run's root", () => {
  const run = { root: "/tmp/hs-x", pids: [10, 11, 12, 13] };
  const kills = [];
  const envOf = (pid) => ({ 10: { XDG_RUNTIME_DIR: "/tmp/hs-x/run" }, 11: { XDG_RUNTIME_DIR: "/run/user/1000" }, 12: null })[pid] ?? null;
  const cmdlineOf = (pid) =>
    pid === 13 ? ["sway", "-c", "/tmp/hs-x/sway.conf"] : pid === 12 ? ["sway", "-c", "/tmp/hs-y/sway.conf"] : null;
  // Q140 A: this user's pids, and /tmp/hs-x stands in for an existing root
  const uidOf = () => process.getuid();
  const isDir = (p) => p === "/tmp/hs-x";
  stopProcesses(run, (pid, sig) => kills.push([pid, sig]), { envOf, cmdlineOf, uidOf, isDir });
  assert.deepEqual(kills, [
    [13, "SIGTERM"],
    [10, "SIGTERM"],
  ]);
  assert.deepEqual(run.pids, []);
  const bad = { root: "/home/x", pids: [10] };
  stopProcesses(bad, (pid, sig) => kills.push([pid, sig]), inRoot("/home/x"));
  assert.equal(kills.length, 2, "a root outside /tmp/hs- owns nothing");
});

test("a good run: headless sway from a run-written config, the app on its socket, the gate, the CAO machine, the pointer, the cases, then all stopped", async () => {
  const w = world();
  let conf;
  const runIsoFn = w.deps.runIsoFn;
  w.deps.runIsoFn = (run, cmd, args, opts) => {
    if (cmd === "sway") conf = fs.readFileSync(args[1], "utf8");
    return runIsoFn(run, cmd, args, opts);
  };
  const r = await smokeRun(w.deps);
  assert.deepEqual(r.problems, []);
  assert.equal(r.ok, true);
  const o = order(w.calls);
  assert.equal(o[0], `sway -c ${r.root}/sway.conf`);
  assert.match(conf, /^xwayland disable$/m);
  assert.match(conf, /^output HEADLESS-1 resolution 1600x1000$/m);
  assert.equal(o[1], "herdr-app");
  assert.equal(w.calls[1].wayland, `${r.root}/run/wayland-1`, "the app starts on the run's own socket");
  assert.ok(o.indexOf("hc server status") < o.indexOf("hc machine add"));
  assert.ok(o.indexOf("hc machine add") < o.indexOf("vpointer"));
  assert.equal(w.calls.find((c) => c.cmd === "vpointer").gate, true);
  const cases = w.calls.find((c) => c.cmd === "cases").ctx;
  assert.equal(cases.pointer, w.pointer);
  assert.equal(cases.profile, "developer");
  assert.deepEqual(cases.names, ["cao-alpha", "cao-beta"]);
  // every scratch core stops: the CAO machine's `cao` session, U10's `m2` session, then the window's default one
  assert.deepEqual(
    w.calls.filter((c) => c.cmd === "hc" && c.args[1] === "stop").map((c) => c.session),
    ["cao", "m2", undefined],
  );
  for (const c of w.calls.filter((c) => c.cmd === "hc" && c.args[1] !== "status")) assert.equal(c.gate, true, c.args.join(" "));
  // the pointer's stdin is closed, then vpointer, the app and sway end by pid, newest first
  assert.equal(w.pointer.closed, true);
  assert.deepEqual(w.kills, [
    [502, "SIGTERM"],
    [501, "SIGTERM"],
    [500, "SIGTERM"],
  ]);
  assert.equal(w.fake.closed, true);
  assert.equal(fs.existsSync(r.root), false);
  assert.ok(w.lines.some((l) => l.startsWith(`smoke test: screenshots in ${outDir}`)));
});

test("sway that makes no socket fails the run with its log tail; no app starts and nothing falls back", async () => {
  const w = world({ swayUp: false });
  const r = await smokeRun(w.deps);
  assert.equal(r.ok, false);
  assert.match(r.problems.join("\n"), /sway did not start headless.*\nsway: started/);
  assert.deepEqual(
    w.calls.filter((c) => c.bg).map((c) => c.cmd),
    ["sway"],
  );
  assert.deepEqual(w.kills, [[500, "SIGTERM"]]);
});

test("Herdr that does not come up on headless sway fails the run with the app log tail, after one start only", async () => {
  const w = world({ appUp: false });
  const r = await smokeRun(w.deps);
  assert.equal(r.ok, false);
  assert.match(r.problems.join("\n"), /herdr-app did not answer status within 30 s on headless sway\napp: no surface/);
  assert.equal(w.calls.filter((c) => c.cmd === "herdr-app" && c.bg).length, 1);
  assert.ok(!w.calls.some((c) => c.cmd === "vpointer" || c.cmd === "cases"));
  // a failure before the gate still proves the scratch core in teardown and stops every scratch core
  const last = w.calls.slice(-4).map((c) => `${c.args.join(" ")}${c.session ? ` @${c.session}` : ""}`);
  assert.deepEqual(last, ["server status --json", "server stop @cao", "server stop @m2", "server stop"]);
});

test("U10: a dead default core in teardown still stops the cao and m2 sessions, and not the default core", async () => {
  const w = world({ appUp: false });
  const runIsoFn = w.deps.runIsoFn;
  w.deps.runIsoFn = (run, cmd, args, opts) =>
    cmd === "hc" && args[1] === "status" ? { status: 1, stdout: "", stderr: "no core" } : runIsoFn(run, cmd, args, opts);
  await smokeRun(w.deps);
  const stops = w.calls.filter((c) => c.cmd === "hc" && c.args[1] === "stop").map((c) => [c.session, c.gate]);
  assert.deepEqual(stops, [
    ["cao", false],
    ["m2", false],
  ]);
});

// U10 (Q141 B): the run smokeRun builds from makeRootFn() is marked createdRoot: true, the only thing that lets an hc session
// stop run before the default gate (stopScratchSession checks mutateRefusal before it calls the spawner).
test("Q141 B: smokeRun's run carries createdRoot: true on every call; teardown before the gate stops cao and m2", async () => {
  const w = world({ appUp: false });
  await smokeRun(w.deps);
  assert.ok(w.calls.length > 0);
  for (const c of w.calls) assert.equal(c.created, true, `${c.cmd} ${c.args?.join(" ")}`);
  assert.deepEqual(
    w.calls.filter((c) => c.cmd === "hc" && c.args[1] === "stop").map((c) => [c.session, c.gate]),
    [
      ["cao", true],
      ["m2", true],
      [undefined, true],
    ],
  );
  const dead = world({ appUp: false });
  const runIsoFn = dead.deps.runIsoFn;
  dead.deps.runIsoFn = (run, cmd, args, opts) => {
    if (cmd === "hc" && args[1] === "status") return { status: 1, stdout: "", stderr: "no core" };
    // a run without createdRoot would be refused before this spawner is called
    if (cmd === "hc" && args[1] === "stop") assert.equal(run.createdRoot, true);
    return runIsoFn(run, cmd, args, opts);
  };
  await smokeRun(dead.deps);
  assert.deepEqual(
    dead.calls.filter((c) => c.cmd === "hc" && c.args[1] === "stop").map((c) => c.session),
    ["cao", "m2"],
  );
});

test("Q140 A: teardown forwards uidOf and isDir to the pid check: a sway pid of another user is not signalled", async () => {
  const w = world();
  w.deps.envOf = () => null;
  w.deps.cmdlineOf = () => ["sway", "-c", path.join(made.at(-1), "sway.conf")];
  w.deps.uidOf = () => process.getuid() + 1;
  w.deps.isDir = () => true;
  await smokeRun(w.deps);
  assert.deepEqual(w.kills, []);
  const ok = world();
  ok.deps.envOf = () => null;
  ok.deps.cmdlineOf = () => ["sway", "-c", path.join(made.at(-1), "sway.conf")];
  ok.deps.uidOf = () => process.getuid();
  ok.deps.isDir = () => true;
  await smokeRun(ok.deps);
  assert.equal(ok.kills.length, 3);
});

test("a change to the operator's state by the end fails a run whose cases passed, listing the change", async () => {
  const w = world({ states: [OPERATOR, { ...OPERATOR, home: { ...OPERATOR.home, mods: ["stray"] } }] });
  const r = await smokeRun(w.deps);
  assert.equal(r.ok, false);
  assert.match(r.problems.join("\n"), /operator's state changed.*\n.*mods\/: added stray/);
});

test("failing cases are the run's problems, with their notes kept in the results", async () => {
  const w = world();
  w.deps.runCasesFn = async () => [{ id: "C6", status: "fail", problems: ["Esc closed the edited form"], notes: ["C6: x"] }];
  const r = await smokeRun(w.deps);
  assert.equal(r.ok, false);
  assert.deepEqual(r.problems, ["C6: Esc closed the edited form"]);
  assert.deepEqual(r.results[0].notes, ["C6: x"]);
});

test("a scratch core with the operator's id stops the run before any mutating call or pointer, and nothing stops a core", async () => {
  const w = world({ scratchId: "c-op" });
  const r = await smokeRun(w.deps);
  assert.equal(r.ok, false);
  assert.match(r.problems.join("\n"), /same core/);
  assert.deepEqual(
    w.calls.filter((c) => c.cmd === "hc" && c.args[1] !== "status"),
    [],
  );
  assert.ok(!w.calls.some((c) => c.cmd === "vpointer" || c.cmd === "cases"));
  assert.equal(fs.existsSync(r.root), false);
});

test("a failed operator read or a helper that is not built refuses the run before any scratch root or process exists", async () => {
  const w = world();
  w.deps.readState = () => {
    throw new Error("operator core: hc could not run");
  };
  await assert.rejects(smokeRun(w.deps), /hc could not run/);
  const v = world();
  let rooted = false;
  v.deps.makeRootFn = () => ((rooted = true), makeRootFn());
  v.deps.helperReady = () => {
    throw new Error("vpointer: build/vpointer/vpointer is missing");
  };
  await assert.rejects(smokeRun(v.deps), /vpointer is missing/);
  assert.equal(w.calls.length + v.calls.length, 0);
  assert.equal(rooted, false);
});

test("the cleanup given to the signal handler stops everything once, however often it is called", async () => {
  const w = world();
  let cleanup;
  w.deps.onSignal = (fn) => (cleanup = fn);
  const r = await smokeRun(w.deps);
  const stops = () => w.calls.filter((c) => c.args?.[1] === "stop").length;
  assert.equal(stops(), 3); // the cao and m2 cores and the window core
  await cleanup();
  assert.equal(stops(), 3);
  assert.equal(fs.existsSync(r.root), false);
});

// T13 (#47 R-02): a run with sway (500), the app (501) and the pointer helper (502); the app's next start gets 600.
// statusUp: how many herdr-app status reads fail before one answers; alive(pid) as the test says.
function restartRig({ statusFails = 0 } = {}) {
  const run = { ...newRun(makeRootFn()), pids: [500, 501, 502], appPid: 501 };
  const calls = [];
  const kills = [];
  let reads = 0;
  const runIsoFn = (r, cmd, args, opts = {}) => {
    calls.push(`${cmd}${args.length ? ` ${args.join(" ")}` : ""}${opts.bg ? " &" : ""}`);
    if (opts.bg) {
      r.pids.push(600);
      return { pid: 600 };
    }
    return cmd === "herdr-app" && args[0] === "status" && reads++ < statusFails ? { status: 1, stdout: "" } : { status: 0, stdout: "{}" };
  };
  const deps = {
    runIsoFn,
    sleep: async () => {},
    kill: (pid, sig) => kills.push([pid, sig]),
    envOf: () => ({ XDG_RUNTIME_DIR: path.join(run.root, "run") }),
  };
  return { run, calls, kills, deps };
}

test("restartWindow ends only the run's own app pid, waits until it is gone, and starts the app again until status answers", async () => {
  const g = restartRig({ statusFails: 2 });
  const asked = [];
  let gone = false;
  await restartWindow(g.run, {
    ...g.deps,
    kill: (pid, sig) => (g.kills.push([pid, sig]), (gone = true)),
    alive: (pid) => (asked.push(pid), !gone),
  });
  assert.deepEqual(g.kills, [[501, "SIGTERM"]]);
  assert.ok(asked.length > 0 && asked.every((p) => p === 501));
  assert.deepEqual(g.calls, ["herdr-app &", "herdr-app status", "herdr-app status", "herdr-app status"]);
  assert.deepEqual(g.run.pids, [500, 502, 600]);
  assert.equal(g.run.appPid, 600);
  // run.json drops the ended pid before the new start (the real runIso writes it again with 600)
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(g.run.root, "run.json"), "utf8")).pids, [500, 502]);
});

test("restartWindow refuses an app pid that is not the run's own: nothing is signalled or started", async () => {
  const g = restartRig();
  g.deps.envOf = () => ({ XDG_RUNTIME_DIR: "/run/user/1000" });
  await assert.rejects(restartWindow(g.run, { ...g.deps, alive: () => true }), /refused.*501.*not this run's/);
  assert.deepEqual(g.kills, []);
  assert.deepEqual(g.calls, []);
  assert.deepEqual(g.run.pids, [500, 501, 502]);
  const none = restartRig();
  none.run.appPid = null;
  await assert.rejects(restartWindow(none.run, { ...none.deps, alive: () => true }), /refused/);
  assert.deepEqual(none.kills, []);
});

test("restartWindow throws when the app pid does not end within 30 s; no second app starts", async () => {
  const g = restartRig();
  await assert.rejects(restartWindow(g.run, { ...g.deps, alive: () => true }), /herdr-app pid 501 did not end within 30 s/);
  assert.deepEqual(g.kills, [[501, "SIGTERM"]]);
  assert.deepEqual(g.calls, []);
});

test("smokeRun hands the cases a restartWindow for its own app pid; teardown then ends the new app", async () => {
  const w = world();
  w.deps.alive = () => false;
  w.deps.runCasesFn = async (run, ctx) => {
    await ctx.restartWindow();
    return [{ id: "T13", status: "ok", problems: [], notes: [] }];
  };
  const r = await smokeRun(w.deps);
  assert.deepEqual(r.problems, []);
  assert.equal(w.calls.filter((c) => c.cmd === "herdr-app" && c.bg).length, 2);
  // the app (501) ended by the restart; then the new app (503), the pointer helper (502) and sway (500)
  assert.deepEqual(w.kills, [
    [501, "SIGTERM"],
    [503, "SIGTERM"],
    [502, "SIGTERM"],
    [500, "SIGTERM"],
  ]);
});

test("smokeRun passes the fixture flows' count to the cases", async () => {
  const w = world();
  await smokeRun(w.deps);
  assert.equal(w.calls.find((c) => c.cmd === "cases").ctx.flows, 1);
});
