// npm run window (plan Step 8b) through its pure pieces and with every outside call stubbed. No test here starts
// herdr-app or hc, and none runs scripts/window.mjs.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { makeRoot } from "../smoke/iso.mjs";
import { WINDOW_PROGRAMS, introLines, operatorSocket, runWindow, stopOnSignals, windowEnv, windowRun } from "../window.mjs";

const made = [];
after(() => made.forEach((r) => fs.rmSync(r, { recursive: true, force: true })));
const makeRootFn = () => (made.push(makeRoot("/tmp/hs-test-win-")), made.at(-1));

const socketStat = { isSocket: () => true };
const fileStat = { isSocket: () => false };
const OPERATOR = { pid: 1, coreId: "c-op", home: { top: ["shared.json"], mods: [], layouts: [] } };
const FIXTURES = {
  sessions: [{ name: "cao-alpha", terminals: [{ id: "t1", session_name: "cao-alpha" }] }],
  profiles: [{ name: "developer" }],
};

test("the window runs herdr-app and hc only", () => {
  assert.deepEqual(WINDOW_PROGRAMS, ["herdr-app", "hc"]);
  const run = { root: makeRootFn(), pids: [], gatePassed: true, display: "/run/user/1000/wayland-1" };
  for (const cmd of ["sway", "swaymsg", "wtype", "vpointer", "sh"])
    assert.throws(() => runWindow(run, cmd, [], { impl: {} }), new RegExp(`runWindow: ${cmd} is not a window program`));
});

test("the operator's socket: XDG_RUNTIME_DIR joined with a relative WAYLAND_DISPLAY, an absolute one kept, refused unless a socket", () => {
  const seen = [];
  const stat = (p) => (seen.push(p), socketStat);
  assert.equal(operatorSocket({ WAYLAND_DISPLAY: "wayland-1", XDG_RUNTIME_DIR: "/run/user/1000" }, stat), "/run/user/1000/wayland-1");
  assert.equal(operatorSocket({ WAYLAND_DISPLAY: "/run/user/1000/wayland-0", XDG_RUNTIME_DIR: "/x" }, stat), "/run/user/1000/wayland-0");
  assert.deepEqual(seen, ["/run/user/1000/wayland-1", "/run/user/1000/wayland-0"]);
  const missing = () => {
    throw Object.assign(new Error("ENOENT: no such file"), { code: "ENOENT" });
  };
  const rows = [
    [{}, stat, /no WAYLAND_DISPLAY/],
    [{ WAYLAND_DISPLAY: "" }, stat, /no WAYLAND_DISPLAY/],
    [{ WAYLAND_DISPLAY: "wayland-1" }, stat, /no XDG_RUNTIME_DIR/],
    [{ WAYLAND_DISPLAY: "wayland-1", XDG_RUNTIME_DIR: "/run/user/1000" }, missing, /\/run\/user\/1000\/wayland-1 does not exist/],
    [{ WAYLAND_DISPLAY: "/tmp/plain" }, () => fileStat, /\/tmp\/plain is not a socket/],
  ];
  for (const [env, s, want] of rows) assert.throws(() => operatorSocket(env, s), want, JSON.stringify(env));
});

test("the window's env: the operator's socket as an absolute WAYLAND_DISPLAY, no DISPLAY, everything else scratch", () => {
  const root = makeRootFn();
  const saved = process.env.DISPLAY;
  process.env.DISPLAY = ":0";
  try {
    const env = windowEnv(root, "/run/user/1000/wayland-1");
    assert.equal(env.WAYLAND_DISPLAY, "/run/user/1000/wayland-1");
    for (const k of ["DISPLAY", "SWAYSOCK", "HYPRLAND_INSTANCE_SIGNATURE", "DBUS_SESSION_BUS_ADDRESS"]) assert.ok(!(k in env), k);
    for (const k of ["HOME", "XDG_RUNTIME_DIR", "XDG_CONFIG_HOME", "XDG_STATE_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "HERDR_APP_HOME"])
      assert.ok(env[k].startsWith(`${root}/`), `${k}=${env[k]}`);
  } finally {
    if (saved === undefined) delete process.env.DISPLAY;
    else process.env.DISPLAY = saved;
  }
  assert.throws(() => windowEnv(root, "wayland-1"), /not an absolute path/);
  assert.throws(() => windowEnv("/home/ro", "/run/user/1000/wayland-1"), /not a short scratch root/);
});

test("runWindow: no mutating call before the core gate; then the scratch env, with HC_SESSION for another session", () => {
  const root = makeRootFn();
  const run = { root, pids: [], gatePassed: false, createdRoot: true, display: "/run/user/1000/wayland-1", runner: 1, port: 1 };
  const got = [];
  const impl = {
    spawnSync: (file, args, opts) => (got.push({ file, args, env: opts.env }), { status: 0, stdout: "out" }),
    spawn: (file, args, opts) => (got.push({ file, args, env: opts.env, detached: opts.detached }), { pid: 4242, unref: () => {} }),
  };
  assert.throws(() => runWindow(run, "hc", ["machine", "add"], { impl }), /core id is not yet proven/);
  assert.throws(() => runWindow(run, "herdr-app", ["do", "layout.switch"], { impl }), /core id is not yet proven/);
  assert.equal(runWindow(run, "hc", ["server", "status", "--json"], { impl }).stdout, "out");
  // U10 (Q139 A): a bare `hc server stop` in a scratch session may run before the gate (a dead default core); the
  // default core's stop may not, nor a session stop once the gate found the operator's core
  runWindow(run, "hc", ["server", "stop"], { session: "m2", impl });
  assert.equal(got.at(-1).env.HC_SESSION, "m2");
  assert.throws(() => runWindow(run, "hc", ["server", "stop"], { impl }), /core id is not yet proven/);
  assert.throws(() => runWindow({ ...run, sameCore: true }, "hc", ["server", "stop"], { session: "m2", impl }), /operator's core/);
  // Q141 B: before the gate, not in a root this run did not create; never a session outside SCRATCH_SESSIONS
  const calls = got.length;
  assert.throws(
    () => runWindow({ ...run, createdRoot: false }, "hc", ["server", "stop"], { session: "m2", impl }),
    /not created by this run/,
  );
  assert.throws(() => runWindow(run, "hc", ["server", "stop"], { session: "m3", impl }), /not a scratch hc session/);
  assert.equal(got.length, calls);
  run.gatePassed = true;
  runWindow(run, "hc", ["server", "stop"], { session: "cao", impl });
  assert.equal(got.at(-1).env.HC_SESSION, "cao");
  assert.equal(got.at(-1).env.WAYLAND_DISPLAY, "/run/user/1000/wayland-1");
  assert.throws(() => runWindow(run, "hc", ["x"], { session: "Bad name", impl }), /bad hc session name/);
  const child = runWindow(run, "herdr-app", [], { bg: true, impl });
  assert.equal(child.pid, 4242);
  assert.deepEqual(run.pids, [4242]);
  assert.equal(got.at(-1).detached, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, "run.json"), "utf8")).pids, [4242]);
});

test("the intro names the purpose, the refused names, the checklist and how to stop", () => {
  const text = introLines({ root: "/tmp/hs-x", port: 41000 }).join("\n");
  assert.match(text, /form checklist/);
  assert.match(text, /alpha, beta/);
  assert.match(text, /schedule: taken/);
  assert.match(text, /workflow: taken/);
  assert.match(text, /docs\/release\/checklist\.md/);
  assert.match(text, /close the window or press Ctrl-C to stop/);
});

// A scratch Herdr played by stubs; the app's child is an EventEmitter the test ends.
function world({ appUp = true, scratchId = "c-scratch", states = [], socket = () => "/run/user/1000/wayland-1" } = {}) {
  const calls = [];
  const kills = [];
  const lines = [];
  const app = new EventEmitter();
  const fake = { port: 41000, closed: false };
  fake.close = async () => (fake.closed = true);
  let reads = 0;
  let nextPid = 700;
  const runFn = (run, cmd, args, opts = {}) => {
    calls.push({ cmd, args, gate: run.gatePassed, session: opts.session, bg: !!opts.bg, created: run.createdRoot });
    if (opts.bg) {
      run.pids.push(nextPid++);
      return app;
    }
    if (cmd === "herdr-app" && args[0] === "status") return appUp ? { status: 0, stdout: "{}" } : { status: 1, stdout: "", stderr: "down" };
    if (cmd === "hc" && args[1] === "status") return { status: 0, stdout: JSON.stringify({ pid: 9, core: { id: scratchId } }) };
    return { status: 0, stdout: "" };
  };
  const deps = {
    socket,
    build: () => calls.push({ cmd: "build", args: [] }),
    runFn,
    readState: () => (reads++, states[reads - 1] ?? OPERATOR),
    startFake: async () => fake,
    makeRootFn,
    prepare: () => {},
    fixtures: FIXTURES,
    log: (l) => lines.push(l),
    sleep: async () => {},
    kill: (pid, sig) => kills.push([pid, sig]),
    // the app ran in the window's scratch root (a real run reads /proc/<pid>/environ before it signals)
    envOf: () => ({ XDG_RUNTIME_DIR: path.join(made.at(-1), "run") }),
    stopped: new Promise(() => {}),
  };
  return { deps, calls, kills, lines, app, fake, reads: () => reads };
}

test("a full window run: app, gate, CAO machine, intro; it waits for the app to exit, then cleans up and compares", async () => {
  const w = world();
  const done = windowRun(w.deps);
  await new Promise((r) => setImmediate(r));
  assert.ok(
    w.lines.some((l) => /close the window or press Ctrl-C to stop/.test(l)),
    w.lines.join("\n"),
  );
  const firstMutating = w.calls.findIndex((c) => c.cmd === "hc" && c.args[0] === "machine");
  assert.ok(firstMutating > 0 && w.calls[firstMutating].gate, "the CAO machine is added after the gate");
  assert.ok(w.calls.findIndex((c) => c.args[1] === "status") < firstMutating);
  assert.equal(w.fake.closed, false, "still waiting");
  w.app.emit("exit", 0);
  const r = await done;
  assert.deepEqual(r.problems, []);
  assert.equal(r.ok, true);
  assert.deepEqual(w.kills, [[700, "SIGTERM"]]);
  const stops = w.calls.filter((c) => c.cmd === "hc" && c.args.join(" ") === "server stop");
  assert.deepEqual(
    stops.map((c) => c.session),
    ["cao", "m2", undefined],
  );
  assert.equal(w.fake.closed, true);
  assert.equal(fs.existsSync(r.root), false);
  assert.equal(w.reads(), 2);
  assert.match(w.lines.at(-1), /your core and Herdr home are unchanged/);
  assert.equal(w.calls[0].cmd, "build", "the mods are built before anything else runs");
  assert.match(w.lines[0], /built cao-window-side, .* into dist\/mods\/ from this checkout's sources/);
  for (const c of w.calls.slice(1)) assert.ok(WINDOW_PROGRAMS.includes(c.cmd), c.cmd);
});

// U10 (Q141 B, Q140 A): windowRun's run is marked createdRoot: true, so its teardown stops cao and m2 also before the
// default gate; uidOf and isDir reach the pid check beside envOf and cmdlineOf.
test("Q141 B: windowRun's run carries createdRoot: true; teardown before the gate stops cao and m2, not the default core", async () => {
  const w = world({ appUp: false });
  const runFn = w.deps.runFn;
  w.deps.runFn = (run, cmd, args, opts) =>
    cmd === "hc" && args[1] === "status" ? { status: 1, stdout: "", stderr: "no core" } : runFn(run, cmd, args, opts);
  const r = await windowRun(w.deps);
  assert.equal(r.ok, false);
  for (const c of w.calls.filter((c) => c.cmd !== "build")) assert.equal(c.created, true, `${c.cmd} ${c.args.join(" ")}`);
  assert.deepEqual(
    w.calls.filter((c) => c.cmd === "hc" && c.args[1] === "stop").map((c) => [c.session, c.gate]),
    [
      ["cao", false],
      ["m2", false],
    ],
  );
});

test("Q140 A: windowRun forwards uidOf and isDir: the app's pid of another user is not signalled", async () => {
  for (const [uid, want] of [
    [process.getuid() + 1, []],
    [process.getuid(), [[700, "SIGTERM"]]],
  ]) {
    const w = world();
    w.deps.envOf = () => null;
    w.deps.cmdlineOf = () => ["sway", "-c", path.join(made.at(-1), "sway.conf")];
    w.deps.uidOf = () => uid;
    w.deps.isDir = () => true;
    const done = windowRun(w.deps);
    await new Promise((r) => setImmediate(r));
    w.app.emit("exit", 0);
    await done;
    assert.deepEqual(w.kills, want, String(uid));
  }
});

test("a build that fails is refused before the operator is read or a root is made", async () => {
  const w = world();
  w.deps.build = () => {
    throw new Error("cao-window-tabs: the bundler exited 1: boom");
  };
  await assert.rejects(windowRun(w.deps), /the build failed: cao-window-tabs: the bundler exited 1: boom/);
  assert.equal(w.reads(), 0);
  assert.equal(w.calls.length, 0);
});

test("the build runs in-process: window.mjs imports buildMods from build.mjs and spawns no build", () => {
  const src = fs.readFileSync(new URL("../window.mjs", import.meta.url), "utf8");
  assert.match(src, /import \{[^}]*\bbuildMods\b[^}]*\} from "\.\/build\.mjs"/);
  assert.doesNotMatch(src, /["'](npm|sh)["']|scripts\/build\.mjs|bundle\.sh/);
});

test("signals: the first SIGINT, SIGTERM or SIGHUP stops the wait; later ones are ignored until release()", async () => {
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    const proc = new EventEmitter();
    const lines = [];
    const s = stopOnSignals(proc, (l) => lines.push(l));
    proc.emit(sig);
    assert.equal(await s.stopped, sig);
    // a second signal while cleaning: still handled here, so node's default (exit, no cleanup) never runs
    for (const again of ["SIGINT", "SIGTERM", "SIGHUP"]) {
      assert.equal(proc.listenerCount(again), 1, again);
      proc.emit(again);
    }
    assert.equal(lines.length, 2, lines.join("\n"));
    assert.match(lines[0], new RegExp(`${sig}: cleaning up`));
    assert.match(lines[1], /ignored until the cleanup ends/);
    s.release();
    for (const again of ["SIGINT", "SIGTERM", "SIGHUP"]) assert.equal(proc.listenerCount(again), 0, again);
  }
});

test("Ctrl-C or SIGTERM ends the wait the same way", async () => {
  const w = world();
  let stop;
  w.deps.stopped = new Promise((resolve) => (stop = resolve));
  const done = windowRun(w.deps);
  await new Promise((r) => setImmediate(r));
  stop("SIGINT");
  const r = await done;
  assert.equal(r.ok, true);
  assert.equal(w.fake.closed, true);
});

test("no operator socket: refused before the operator is read or a root is made", async () => {
  const w = world({
    socket: () => {
      throw new Error("no WAYLAND_DISPLAY");
    },
  });
  await assert.rejects(windowRun(w.deps), /no WAYLAND_DISPLAY/);
  assert.equal(w.reads(), 0);
  assert.ok(!w.calls.some((c) => c.cmd === "build"), "no build without a socket");
  assert.equal(w.calls.length, 0);
});

test("an app that never answers, a scratch core that is the operator's, or a changed operator: a problem, and still cleaned up", async () => {
  const rows = [
    [{ appUp: false }, /herdr-app did not answer status/],
    [{ scratchId: "c-op" }, /core gate: the scratch env reached the same core/],
    [{ states: [OPERATOR, { ...OPERATOR, coreId: "c-new" }] }, /the operator's state changed:\ncore id changed/],
  ];
  for (const [opts, want] of rows) {
    const w = world(opts);
    const done = windowRun(w.deps);
    await new Promise((r) => setImmediate(r));
    w.app.emit("exit", 0);
    const r = await done;
    assert.equal(r.ok, false);
    assert.match(r.problems.join("\n"), want);
    assert.equal(w.fake.closed, true);
    assert.equal(fs.existsSync(r.root), false);
    if (opts.scratchId) assert.ok(!w.calls.some((c) => c.args[0] === "machine"), "nothing mutating after a failed gate");
  }
});
