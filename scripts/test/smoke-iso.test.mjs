import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isoEnv, makeRoot, newRun, runIso, socketPath } from "../smoke/iso.mjs";

// Scratch roots for the tests, each a real short /tmp/hs-test-* root (isoEnv refuses any other), removed after.
const made = [];
const scratch = () => (made.push(makeRoot("/tmp/hs-test-")), made.at(-1));
after(() => made.forEach((r) => fs.rmSync(r, { recursive: true, force: true })));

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

test("isoEnv holds only scratch paths, PATH and DISPLAY, and none of the operator's variables", () => {
  const env = isoEnv("/tmp/hs-abc", ":99");
  assert.deepEqual(Object.keys(env).sort(), [
    "DISPLAY",
    "HERDR_APP_HOME",
    "HOME",
    "PATH",
    "XDG_CACHE_HOME",
    "XDG_CONFIG_HOME",
    "XDG_DATA_HOME",
    "XDG_RUNTIME_DIR",
    "XDG_STATE_HOME",
  ]);
  assert.equal(env.PATH, `/usr/bin:/bin:${path.dirname(process.execPath)}`);
  assert.equal(env.DISPLAY, ":99");
  assert.equal(env.HERDR_APP_HOME, "/tmp/hs-abc/app");
  assert.equal(env.XDG_RUNTIME_DIR, "/tmp/hs-abc/run");
  for (const [k, v] of Object.entries(env)) if (!["PATH", "DISPLAY"].includes(k)) assert.ok(v.startsWith("/tmp/hs-abc/"), `${k}=${v}`);
  for (const v of Object.values(env)) {
    assert.ok(!v.includes(os.homedir()), v);
    if (process.env.XDG_RUNTIME_DIR) assert.ok(!v.includes(process.env.XDG_RUNTIME_DIR), v);
  }
  for (const k of Object.keys(env)) assert.doesNotMatch(k, /^(WAYLAND_DISPLAY|HC_|DBUS_)/);
});

test("isoEnv refuses a root that is not a short /tmp/hs- path", () => {
  assert.throws(() => isoEnv(os.homedir(), ":99"), /scratch root/);
  assert.throws(() => isoEnv(`/tmp/hs-${"x".repeat(40)}`, ":99"), /scratch root/);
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
  const run = newRun(root, ":99");
  const impl = fakeImpl();
  const r = runIso(run, "herdr-app", ["status"], { impl });
  assert.deepEqual(r, { status: 0, stdout: "out", stderr: "", error: undefined });
  assert.deepEqual(impl.calls[0].opts.env, isoEnv(root, ":99"));
  assert.equal(impl.calls[0].opts.cwd, root);
});

test("runIso with a session reaches that scratch hc session (HC_SESSION) and nothing else changes", () => {
  const root = scratch();
  const run = { ...newRun(root, ":99"), gatePassed: true };
  const impl = fakeImpl();
  runIso(run, "hc", ["server", "stop"], { impl, session: "cao" });
  assert.deepEqual(impl.calls[0].opts.env, { ...isoEnv(root, ":99"), HC_SESSION: "cao" });
  for (const bad of ["", "../x", "a b", "CAO"])
    assert.throws(() => runIso(run, "hc", ["server", "status"], { impl, session: bad }), /session/, bad);
  assert.equal(impl.calls.length, 1);
});

test("runIso refuses programs other than herdr-app, hc and Xvfb", () => {
  const run = newRun(scratch(), ":99");
  const impl = fakeImpl();
  for (const cmd of ["sh", "kill", "curl", "/usr/bin/hc"])
    assert.throws(() => runIso(run, cmd, [], { impl }), /not a smoke-test program/, cmd);
  assert.equal(impl.calls.length, 0);
});

test("a background start records its pid in the run and in run.json", () => {
  const root = scratch();
  const run = newRun(root, ":99");
  const impl = fakeImpl();
  runIso(run, "Xvfb", [":99"], { bg: true, impl });
  assert.deepEqual(run.pids, [4242]);
  const saved = JSON.parse(fs.readFileSync(path.join(root, "run.json"), "utf8"));
  assert.deepEqual(saved.pids, [4242]);
  assert.equal(saved.runner, process.pid);
  assert.equal(impl.calls[0].opts.detached, true);
  assert.deepEqual(impl.calls[0].opts.env, isoEnv(root, ":99"));
});
