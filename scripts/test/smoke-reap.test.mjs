import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeRoot, runIso } from "../smoke/iso.mjs";
import { cmdlineOf, envOf, isAlive, ownedByRoot, reapStale, staleRoots } from "../smoke/reap.mjs";

// Real short roots (isoEnv needs /tmp/hs-*) with a prefix no other test file uses: test files run in parallel.
const PREFIX = "hs-test-reap-";
const made = [];
const root = (saved) => {
  const r = makeRoot(`/tmp/${PREFIX}`);
  made.push(r);
  if (saved) fs.writeFileSync(path.join(r, "run.json"), JSON.stringify(saved));
  return r;
};
after(() => made.forEach((r) => fs.rmSync(r, { recursive: true, force: true })));

const DEAD = new Set([111, 222, 333]);
const alive = (pid) => !DEAD.has(pid);
const status = (id) => ({ status: 0, stdout: JSON.stringify({ pid: 5, core: { id } }) });

test("isAlive is true for this process and false for a pid that cannot exist", () => {
  assert.equal(isAlive(process.pid), true);
  assert.equal(isAlive(2 ** 22 + 1), false);
});

test("a root is stale once its runner is dead, even when a detached child outlives it; no run.json or a live runner is left alone", () => {
  const dead = root({ runner: 111, pids: [222, 333] });
  const orphan = root({ runner: 111, pids: [222, process.pid] });
  const liveRunner = root({ runner: process.pid, pids: [] });
  const noJson = root(null);
  const broken = root(null);
  fs.writeFileSync(path.join(broken, "run.json"), "{");
  const found = staleRoots({ prefix: PREFIX, alive });
  assert.deepEqual(found.map((s) => s.root).sort(), [dead, orphan].sort());
  assert.deepEqual(found.find((s) => s.root === orphan).pids, [222, process.pid]);
  for (const r of [liveRunner, noJson, broken]) assert.ok(fs.existsSync(r), r);
  for (const r of [dead, orphan]) fs.rmSync(r, { recursive: true });
});

test("a stale root's surviving sway and app are ended by pid only when that pid's own env proves it ran in that root", () => {
  const r = root({ runner: 111, pids: [222, 700, 702, 701] });
  const kills = [];
  // 700: a stale sway (its env is sway's: the root's runtime dir and the headless switches); 702: its app;
  // 701: a reused pid, now the operator's own sway
  const envOf = (pid) =>
    ({
      700: { XDG_RUNTIME_DIR: path.join(r, "run"), WLR_BACKENDS: "headless" },
      702: { XDG_RUNTIME_DIR: path.join(r, "run"), WAYLAND_DISPLAY: path.join(r, "run", "wayland-1") },
      701: { XDG_RUNTIME_DIR: "/run/user/1000" },
    })[pid] ?? null;
  const runIsoFn = (run, cmd, args) => (args[1] === "status" ? status("c-stale") : { status: 0, stdout: "" });
  reapStale({
    prefix: PREFIX,
    alive: (pid) => [700, 701, 702].includes(pid),
    operator: { pid: 1, coreId: "c-op" },
    runIsoFn,
    kill: (pid, sig) => kills.push([pid, sig]),
    envOf,
    log: () => {},
  });
  assert.deepEqual(kills, [
    [700, "SIGTERM"],
    [702, "SIGTERM"],
  ]);
  assert.equal(fs.existsSync(r), false);
});

test("a stale root's core is stopped through runIso in that root's env, after the gate, then the root is removed", () => {
  const dead = root({ runner: 111, pids: [222] });
  const calls = [];
  // the stale compositor's sockets are not adopted: the reaping hc calls carry no WAYLAND_DISPLAY or SWAYSOCK
  const runIsoFn = (run, cmd, args, opts) => {
    calls.push({ root: run.root, display: run.wayland ?? run.swaysock ?? null, cmd, args, gate: run.gatePassed, session: opts?.session });
    return args[1] === "status" ? status("c-stale") : { status: 0, stdout: "" };
  };
  const reaped = reapStale({ prefix: PREFIX, alive, operator: { pid: 1, coreId: "c-op" }, runIsoFn, log: () => {} });
  assert.deepEqual(reaped, [dead]);
  assert.deepEqual(
    calls.filter((c) => c.args[1] === "stop").map((c) => c.session),
    ["cao", "m2", undefined],
  );
  assert.equal(fs.existsSync(dead), false);
  assert.deepEqual(
    calls.map((c) => [c.root, c.display, c.cmd, ...c.args, c.gate]),
    [
      [dead, null, "hc", "server", "status", "--json", false],
      [dead, null, "hc", "server", "stop", true],
      [dead, null, "hc", "server", "stop", true],
      [dead, null, "hc", "server", "stop", true],
    ],
  );
});

// U10 (Q139 A): each scratch session (SCRATCH_SESSIONS) is stopped on its own by `hc server stop` in that session, so a
// stale root whose default core is dead still loses its cao and m2 cores.
test("a stale root with a dead default core still has its cao and m2 cores stopped; the default core is logged as not stopped", () => {
  const dead = root({ runner: 111, pids: [] });
  const calls = [];
  const lines = [];
  const runIsoFn = (run, cmd, args, opts) => {
    calls.push(`${args.join(" ")}${opts?.session ? ` @${opts.session}` : ""}`);
    if (args[1] === "status") return { status: 1, stdout: "", stderr: "no core" };
    return { status: 0, stdout: JSON.stringify({ stopped: opts?.session === "m2" }) };
  };
  reapStale({ prefix: PREFIX, alive, operator: { pid: 1, coreId: "c-op" }, runIsoFn, log: (l) => lines.push(l) });
  assert.deepEqual(calls, ["server status --json", "server stop @cao", "server stop @m2"]);
  assert.match(lines.join("\n"), /core not stopped: core gate: .*no core/);
  assert.equal(fs.existsSync(dead), false);
});

test("a session stop that fails or is refused is logged with the root and its session; the reap goes on", () => {
  const dead = root({ runner: 111, pids: [] });
  const lines = [];
  const runIsoFn = (run, cmd, args, opts) => {
    if (args[1] === "status") return status("c-stale");
    if (opts?.session === "cao") throw new Error("runIso: refused");
    return opts?.session === "m2" ? { status: 2, stdout: "", stderr: "stuck" } : { status: 0, stdout: "" };
  };
  reapStale({ prefix: PREFIX, alive, operator: { pid: 1, coreId: "c-op" }, runIsoFn, log: (l) => lines.push(l) });
  assert.match(lines.join("\n"), new RegExp(`reaping ${dead}: session cao core: refused: runIso: refused`));
  assert.match(lines.join("\n"), new RegExp(`reaping ${dead}: session m2 core: stop-failed: hc server stop exited 2: stuck`));
  assert.equal(fs.existsSync(dead), false);
});

test("a stale root outside /tmp/hs- (real runIso over a recording spawner): no spawn at all, no kill, logged", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "u10-reap-"));
  made.push(dir);
  const odd = path.join(dir, `${PREFIX}x`);
  fs.mkdirSync(odd);
  fs.writeFileSync(path.join(odd, "run.json"), JSON.stringify({ runner: 111, pids: [700] }));
  const spawned = [];
  const impl = { spawnSync: (...a) => (spawned.push(a), { status: 0, stdout: "" }), spawn: (...a) => spawned.push(a) };
  const kills = [];
  const lines = [];
  reapStale({
    dir,
    prefix: PREFIX,
    alive: (pid) => pid === 700,
    operator: { pid: 1, coreId: "c-op" },
    runIsoFn: (run, cmd, args, opts) => runIso(run, cmd, args, { ...opts, impl }),
    kill: (pid, sig) => kills.push([pid, sig]),
    envOf: () => ({ XDG_RUNTIME_DIR: path.join(odd, "run") }),
    log: (l) => lines.push(l),
  });
  assert.deepEqual(spawned, []);
  assert.deepEqual(kills, [], "a root outside /tmp/hs- owns no pid");
  assert.match(lines.join("\n"), /not a short scratch root/);
});

// Supervisor rule (Q139 A): a pid is signalled only when it is shown to belong to the scratch root: its environment's
// XDG_RUNTIME_DIR is <root>/run (/proc/<pid>/environ); sway (cap_sys_nice, so its environ is unreadable) only by its
// exact command line `sway -c <root>/sway.conf`.
test("ownedByRoot: the root's runtime dir in the pid's env; sway by its exact command line; anything else, or another root, is not", () => {
  const r = "/tmp/hs-abc";
  const own = (env, cmd, at = r) => ownedByRoot(1, at, { envOf: () => env, cmdlineOf: () => cmd });
  assert.equal(own({ XDG_RUNTIME_DIR: `${r}/run`, HC_SESSION: "m2" }, null), true);
  assert.equal(own({ XDG_RUNTIME_DIR: "/run/user/1000" }, ["sway", "-c", `${r}/sway.conf`]), false, "a readable env decides");
  assert.equal(own({ XDG_RUNTIME_DIR: `${r}/run/x` }, null), false);
  assert.equal(own(null, ["sway", "-c", `${r}/sway.conf`]), true);
  for (const cmd of [
    ["sway", "-c", "/tmp/hs-other/sway.conf"],
    ["sway"],
    ["sh", "-c", `${r}/sway.conf`],
    null,
    ["sway", "-c", `${r}/sway.conf`, "x"],
  ])
    assert.equal(own(null, cmd), false, JSON.stringify(cmd));
  for (const at of ["/home/x/hs-a", "/tmp/hs-a/b", "/tmp/x", undefined])
    assert.equal(own({ XDG_RUNTIME_DIR: `${at}/run` }, ["sway", "-c", `${at}/sway.conf`], at), false, String(at));
  assert.ok(
    cmdlineOf(process.pid).some((a) => a.endsWith("smoke-reap.test.mjs")),
    "this process's own command line",
  );
  assert.equal(cmdlineOf(2 ** 22 + 1), null);
  assert.equal(envOf(2 ** 22 + 1), null);
});

test("a stale sway whose env cannot be read is ended by its command line; another root's sway is not", () => {
  const r = root({ runner: 111, pids: [703, 704] });
  const kills = [];
  reapStale({
    prefix: PREFIX,
    alive: (pid) => [703, 704].includes(pid),
    operator: { pid: 1, coreId: "c-op" },
    runIsoFn: (run, cmd, args) => (args[1] === "status" ? status("c-stale") : { status: 0, stdout: "" }),
    kill: (pid, sig) => kills.push([pid, sig]),
    envOf: () => null,
    cmdlineOf: (pid) => (pid === 703 ? ["sway", "-c", path.join(r, "sway.conf")] : ["sway", "-c", "/tmp/hs-else/sway.conf"]),
    log: () => {},
  });
  assert.deepEqual(kills, [[703, "SIGTERM"]]);
});

test("when the stale root's env answers with the operator's core, nothing is stopped, it says so, and the root still goes", () => {
  const dead = root({ runner: 111, pids: [] });
  const lines = [];
  const calls = [];
  const runIsoFn = (run, cmd, args) => (calls.push(args.join(" ")), status("c-op"));
  reapStale({ prefix: PREFIX, alive, operator: { pid: 1, coreId: "c-op" }, runIsoFn, log: (l) => lines.push(l) });
  assert.deepEqual(calls, ["server status --json"]);
  assert.match(lines.join("\n"), /core not stopped: .*same core/);
  assert.equal(fs.existsSync(dead), false);
});
