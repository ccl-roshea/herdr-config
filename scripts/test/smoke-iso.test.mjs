import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  VPOINTER,
  isoEnv,
  makeRoot,
  SCRATCH_SESSIONS,
  mayMutate,
  mutateRefusal,
  newRun,
  passCoreGate,
  runIso,
  socketPath,
  stopScratchSession,
  swayEnv,
} from "../smoke/iso.mjs";

// Scratch roots for the tests, each a real short /tmp/hs-test-* root (isoEnv refuses any other), removed after.
const made = [];
const scratch = () => (made.push(makeRoot("/tmp/hs-test-")), made.at(-1));
after(() => made.forEach((r) => fs.rmSync(r, { recursive: true, force: true })));

const BASE_KEYS = [
  "HERDR_APP_HOME",
  "HOME",
  "PATH",
  "XDG_CACHE_HOME",
  "XDG_CONFIG_HOME",
  "XDG_DATA_HOME",
  "XDG_RUNTIME_DIR",
  "XDG_STATE_HOME",
];
const NEVER = /^(DISPLAY|HYPRLAND_INSTANCE_SIGNATURE|HC_|DBUS_)/;

// A run whose sway (pid 777, started by this run) made both sockets in its own runtime dir.
const swayRun = (root) => ({
  ...newRun(root),
  pids: [777],
  swayPid: 777,
  wayland: path.join(root, "run", "wayland-1"),
  swaysock: path.join(root, "run", "sway-ipc.1000.777.sock"),
});

test("makeRoot makes a short root under /tmp with home/, app/ and run/ (mode 700)", () => {
  const root = scratch();
  assert.ok(root.length < 40, root);
  for (const d of ["home", "app", "run"]) assert.ok(fs.statSync(path.join(root, d)).isDirectory(), d);
  assert.equal(fs.statSync(path.join(root, "run")).mode & 0o777, 0o700);
  const real = makeRoot();
  try {
    assert.match(real, /^\/tmp\/hs-/);
    assert.ok(Buffer.byteLength(socketPath(real)) < 107, socketPath(real));
    assert.equal(socketPath(real), `${real}/app/herdr-app.sock`);
  } finally {
    fs.rmSync(real, { recursive: true, force: true });
  }
});

test("isoEnv before sway holds only scratch paths and PATH: no WAYLAND_DISPLAY, SWAYSOCK, DISPLAY or operator variable", () => {
  const env = isoEnv("/tmp/hs-abc");
  assert.deepEqual(Object.keys(env).sort(), BASE_KEYS);
  assert.equal(env.PATH, `/usr/bin:/bin:${path.dirname(process.execPath)}`);
  assert.equal(env.HERDR_APP_HOME, "/tmp/hs-abc/app");
  assert.equal(env.XDG_RUNTIME_DIR, "/tmp/hs-abc/run");
  for (const [k, v] of Object.entries(env)) if (k !== "PATH") assert.ok(v.startsWith("/tmp/hs-abc/"), `${k}=${v}`);
  for (const v of Object.values(env)) {
    assert.ok(!v.includes(os.homedir()), v);
    if (process.env.XDG_RUNTIME_DIR) assert.ok(!v.includes(process.env.XDG_RUNTIME_DIR), v);
  }
});

test("isoEnv once sway is up adds WAYLAND_DISPLAY and SWAYSOCK as absolute paths in <root>/run/, and nothing else", () => {
  const env = isoEnv("/tmp/hs-abc", { wayland: "/tmp/hs-abc/run/wayland-1", swaysock: "/tmp/hs-abc/run/sway-ipc.1000.9.sock" });
  assert.deepEqual(Object.keys(env).sort(), [...BASE_KEYS, "SWAYSOCK", "WAYLAND_DISPLAY"].sort());
  assert.equal(env.WAYLAND_DISPLAY, "/tmp/hs-abc/run/wayland-1");
  assert.equal(env.SWAYSOCK, "/tmp/hs-abc/run/sway-ipc.1000.9.sock");
  for (const k of Object.keys(env)) assert.doesNotMatch(k, NEVER);
});

test("isoEnv refuses a socket that is relative, outside the root's run/, or escapes it", () => {
  for (const wayland of ["wayland-1", "/run/user/1000/wayland-1", "/tmp/hs-abc/run/../wayland-1", "/tmp/hs-abc/run/x/wayland-1"])
    assert.throws(() => isoEnv("/tmp/hs-abc", { wayland }), /WAYLAND_DISPLAY/, wayland);
  assert.throws(() => isoEnv("/tmp/hs-abc", { swaysock: "/tmp/sway-ipc.1000.1.sock" }), /SWAYSOCK/);
});

test("isoEnv refuses a root that is not a short /tmp/hs- path", () => {
  assert.throws(() => isoEnv(os.homedir()), /scratch root/);
  assert.throws(() => isoEnv(`/tmp/hs-${"x".repeat(40)}`), /scratch root/);
});

test("sway's own env is the base scratch env plus the headless switches, with no display or socket variable", () => {
  const env = swayEnv("/tmp/hs-abc");
  assert.deepEqual(env, { ...isoEnv("/tmp/hs-abc"), WLR_BACKENDS: "headless", WLR_LIBINPUT_NO_DEVICES: "1" });
  for (const k of ["WAYLAND_DISPLAY", "DISPLAY", "SWAYSOCK", "HYPRLAND_INSTANCE_SIGNATURE"]) assert.ok(!(k in env), k);
});

// A recording stand-in for child_process: no real program starts.
const fakeImpl = () => {
  const calls = [];
  return {
    calls,
    spawnSync: (cmd, args, opts) => (calls.push({ cmd, args, opts }), { status: 0, stdout: "out", stderr: "" }),
    spawn: (cmd, args, opts) => (calls.push({ cmd, args, opts, bg: true }), { pid: 4242, unref() {} }),
  };
};

test("runIso always passes the isolated env, built from the run, never the caller's", () => {
  const root = scratch();
  const run = swayRun(root);
  const impl = fakeImpl();
  const r = runIso(run, "herdr-app", ["status"], { impl });
  assert.deepEqual(r, { status: 0, stdout: "out", stderr: "", error: undefined });
  assert.deepEqual(impl.calls[0].opts.env, isoEnv(root, run));
  assert.equal(impl.calls[0].opts.env.WAYLAND_DISPLAY, `${root}/run/wayland-1`);
  assert.equal(impl.calls[0].opts.cwd, root);
});

test("runIso starts sway with sway's own env, never one carrying a socket", () => {
  const root = scratch();
  const impl = fakeImpl();
  runIso(newRun(root), "sway", ["-c", `${root}/sway.conf`], { bg: true, impl });
  assert.deepEqual(impl.calls[0].opts.env, swayEnv(root));
  assert.deepEqual(impl.calls[0].args, ["-c", `${root}/sway.conf`]);
});

test("runIso with a session reaches that scratch hc session (HC_SESSION) and nothing else changes", () => {
  const root = scratch();
  const run = { ...newRun(root), gatePassed: true };
  const impl = fakeImpl();
  runIso(run, "hc", ["server", "stop"], { impl, session: "cao" });
  assert.deepEqual(impl.calls[0].opts.env, { ...isoEnv(root), HC_SESSION: "cao" });
  for (const bad of ["", "../x", "a b", "CAO"])
    assert.throws(() => runIso(run, "hc", ["server", "status"], { impl, session: bad }), /session/, bad);
  assert.equal(impl.calls.length, 1);
});

test("runIso refuses programs other than herdr-app, hc, sway, swaymsg, wtype and vpointer", () => {
  const run = swayRun(scratch());
  const impl = fakeImpl();
  for (const cmd of ["sh", "kill", "curl", "/usr/bin/hc", "Xvfb", "xdotool", "ydotool", "dotool", "wlrctl", "Hyprland", "cc"])
    assert.throws(() => runIso(run, cmd, [], { impl }), /not a smoke-test program/, cmd);
  assert.equal(impl.calls.length, 0);
});

test("swaymsg, wtype and vpointer run with this run's sockets; vpointer is the built helper, given its runtime dir", () => {
  const root = scratch();
  const run = swayRun(root);
  const impl = fakeImpl();
  runIso(run, "swaymsg", ["-t", "get_tree", "-r"], { impl });
  runIso(run, "wtype", ["-s", "400", "x"], { impl });
  runIso(run, "vpointer", [`${root}/run`], { bg: true, pipe: true, impl });
  assert.deepEqual(
    impl.calls.map((c) => c.cmd),
    ["swaymsg", "wtype", VPOINTER],
  );
  assert.match(VPOINTER, /\/build\/vpointer\/vpointer$/);
  for (const c of impl.calls) assert.equal(c.opts.env.SWAYSOCK, `${root}/run/sway-ipc.1000.777.sock`);
  assert.deepEqual(impl.calls[2].opts.stdio.slice(0, 2), ["pipe", "pipe"]);
  assert.deepEqual(run.pids, [777, 4242]);
});

test("swaymsg, wtype and vpointer are refused unless both sockets are this run's and its own sway made them", () => {
  const root = scratch();
  const impl = fakeImpl();
  const bad = [
    ["no sockets yet", newRun(root)],
    ["relative WAYLAND_DISPLAY", { ...swayRun(root), wayland: "wayland-1" }],
    ["WAYLAND_DISPLAY elsewhere", { ...swayRun(root), wayland: "/run/user/1000/wayland-1" }],
    ["SWAYSOCK elsewhere", { ...swayRun(root), swaysock: "/run/user/1000/sway-ipc.1000.777.sock" }],
    ["SWAYSOCK of another sway", { ...swayRun(root), swaysock: `${root}/run/sway-ipc.1000.778.sock` }],
    ["sway not started by this run", { ...swayRun(root), pids: [] }],
    ["no sway pid", { ...swayRun(root), swayPid: null }],
  ];
  for (const [why, run] of bad)
    for (const cmd of ["swaymsg", "wtype", "vpointer"]) assert.throws(() => runIso(run, cmd, [], { impl }), /refused/, `${cmd}: ${why}`);
  assert.equal(impl.calls.length, 0);
});

test("a background start records its pid in the run and in run.json", () => {
  const root = scratch();
  const run = newRun(root);
  const impl = fakeImpl();
  runIso(run, "sway", ["-c", "x"], { bg: true, impl });
  assert.deepEqual(run.pids, [4242]);
  const saved = JSON.parse(fs.readFileSync(path.join(root, "run.json"), "utf8"));
  assert.deepEqual(saved, { runner: process.pid, pids: [4242], port: null });
  assert.equal(impl.calls[0].opts.detached, true);
  assert.deepEqual(impl.calls[0].opts.stdio, ["ignore", "ignore", "ignore"]);
});

// U10 (Q139 A): a scratch hc session's core (cao, m2) stops by `hc server stop` in that session only, through runIso,
// with no status read first: probe 2026-12-22, `hc server stop` with no core exits 0, prints {"stopped":false} and starts
// nothing. It may run before the default gate passes (a dead default core), never once the gate found the operator's.
const answering = (r) => {
  const calls = [];
  return { calls, spawnSync: (cmd, args, opts) => (calls.push({ cmd, args, opts }), r), spawn: () => assert.fail("no bg start") };
};
const stopIn = (run, r, session = "m2") => {
  const impl = answering(r);
  const outcome = stopScratchSession(run, session, { runIsoFn: (rr, cmd, args, opts) => runIso(rr, cmd, args, { ...opts, impl }) });
  return { outcome, calls: impl.calls };
};

test("stopScratchSession: hc server stop in that session, in the scratch env, also before the default gate; stopped or no-core", () => {
  const root = scratch();
  const run = { ...newRun(root), createdRoot: true };
  const stopped = stopIn(run, { status: 0, stdout: '{"stopped":true}\n', stderr: "" });
  assert.deepEqual(stopped.outcome, { kind: "stopped" });
  assert.deepEqual(
    stopped.calls.map((c) => [c.cmd, ...c.args]),
    [["hc", "server", "stop"]],
  );
  assert.deepEqual(stopped.calls[0].opts.env, { ...isoEnv(root), HC_SESSION: "m2" });
  assert.deepEqual(stopIn(run, { status: 0, stdout: '{"stopped":false}\n', stderr: "" }).outcome, { kind: "no-core" });
  assert.deepEqual(stopIn(run, { status: 0, stdout: "", stderr: "" }, "cao").outcome, { kind: "stopped" });
  assert.equal(run.gatePassed, false, "the default gate is left alone");
});

test("stopScratchSession: a non-zero exit or a spawn error is stop-failed; a bad session, a root outside /tmp/hs- or the operator's core is refused", () => {
  const run = { ...newRun(scratch()), createdRoot: true };
  const failed = stopIn(run, { status: 1, stdout: "", stderr: "boom" });
  assert.deepEqual(failed.outcome, { kind: "stop-failed", reason: "hc server stop exited 1: boom" });
  assert.equal(
    stopIn(run, { status: null, stdout: "", stderr: "", error: new Error("spawnSync hc ETIMEDOUT") }).outcome.kind,
    "stop-failed",
  );
  for (const [r, why] of [
    [run, "bad session"],
    [{ ...newRun(os.homedir()), createdRoot: true }, "not a short scratch root"],
    [{ ...run, sameCore: true }, "operator's core"],
  ]) {
    const { outcome, calls } = stopIn(r, { status: 0, stdout: "" }, why === "bad session" ? "Bad name" : "m2");
    assert.equal(outcome.kind, "refused", why);
    assert.equal(calls.length, 0, why);
  }
  assert.match(stopIn({ ...run, sameCore: true }, { status: 0 }).outcome.reason, /operator's core/);
});

test("runIso (Q139 A): only a bare `hc server stop` in a session runs before the default gate; other calls still wait for it", () => {
  const run = { ...newRun(scratch()), createdRoot: true };
  const impl = fakeImpl();
  runIso(run, "hc", ["server", "stop"], { session: "m2", impl });
  for (const [args, session] of [
    [["server", "stop"], undefined],
    [["machine", "add"], "m2"],
    [["server", "stop", "--json"], "m2"],
    [["machine", "rm", "m2"], "cao"],
  ])
    assert.throws(() => runIso(run, "hc", args, { session, impl }), /not yet proven/, `${args.join(" ")} @${session}`);
  assert.throws(() => runIso({ ...run, sameCore: true }, "hc", ["server", "stop"], { session: "m2", impl }), /operator's core/);
  assert.equal(impl.calls.length, 1);
  assert.equal(mayMutate(run, "hc", ["server", "stop"], "cao"), true);
  assert.equal(mayMutate({ ...run, gatePassed: true }, "hc", ["machine", "add"], undefined), true);
});

test("passCoreGate: a scratch env that reaches the operator's core marks the run sameCore, so no session stop runs", () => {
  const run = { ...newRun(scratch()), operator: { pid: 1, coreId: "c-op" } };
  const answer = (id) => () => ({ status: 0, stdout: JSON.stringify({ pid: 2, core: { id } }) });
  assert.throws(() => passCoreGate(run, { runIsoFn: () => ({ status: 1, stdout: "", stderr: "down" }) }), /down/);
  assert.equal(run.sameCore, undefined, "a dead core is not the operator's");
  assert.throws(() => passCoreGate(run, { runIsoFn: answer("c-op") }), /same core/);
  assert.equal(run.sameCore, true);
  assert.equal(stopScratchSession(run, "m2", { runIsoFn: () => assert.fail("no call") }).kind, "refused");
});

// U10 (Q141 B): the hc session stop rule sits in mutateRefusal (runIso's and runWindow's one gate). An hc session not in
// SCRATCH_SESSIONS is never stopped; before the default gate passed, only in a root this run made (createdRoot).
test("SCRATCH_SESSIONS lives in iso.mjs: cao then m2, frozen", () => {
  assert.deepEqual(SCRATCH_SESSIONS, ["cao", "m2"]);
  assert.ok(Object.isFrozen(SCRATCH_SESSIONS));
});

test("mutateRefusal (Q141 B): a session stop outside SCRATCH_SESSIONS (m3) is refused with no spawn, before and after the gate", () => {
  const root = scratch();
  for (const run of [
    { ...newRun(root), createdRoot: true },
    { ...newRun(root), createdRoot: true, gatePassed: true },
  ]) {
    assert.match(mutateRefusal(run, "hc", ["server", "stop"], "m3"), /m3 is not a scratch hc session/);
    const { outcome, calls } = stopIn(run, { status: 0, stdout: '{"stopped":true}' }, "m3");
    assert.equal(outcome.kind, "refused");
    assert.match(outcome.reason, /m3/);
    assert.equal(calls.length, 0);
    const impl = fakeImpl();
    assert.throws(() => runIso(run, "hc", ["server", "stop"], { session: "m3", impl }), /not a scratch hc session/);
    assert.equal(impl.calls.length, 0);
  }
});

test("mutateRefusal (Q141 B): before the gate an hc session stop runs only with createdRoot: true; after the gate it runs without", () => {
  const root = scratch();
  const created = { ...newRun(root), createdRoot: true };
  assert.equal(mutateRefusal(created, "hc", ["server", "stop"], "cao"), null);
  assert.deepEqual(stopIn(created, { status: 0, stdout: '{"stopped":true}' }).outcome, { kind: "stopped" });
  for (const createdRoot of [undefined, false, "yes"]) {
    const stale = { ...newRun(root), createdRoot };
    assert.match(mutateRefusal(stale, "hc", ["server", "stop"], "m2"), /not created by this run/, String(createdRoot));
    const { outcome, calls } = stopIn(stale, { status: 0, stdout: '{"stopped":true}' });
    assert.equal(outcome.kind, "refused", String(createdRoot));
    assert.equal(calls.length, 0, String(createdRoot));
  }
  const passed = { ...newRun(root), gatePassed: true };
  assert.equal(mutateRefusal(passed, "hc", ["server", "stop"], "m2"), null);
  const { outcome, calls } = stopIn(passed, { status: 0, stdout: '{"stopped":true}' });
  assert.deepEqual(outcome, { kind: "stopped" });
  assert.equal(calls.length, 1);
  assert.match(mutateRefusal({ ...passed, createdRoot: true, sameCore: true }, "hc", ["server", "stop"], "cao"), /operator's core/);
});
