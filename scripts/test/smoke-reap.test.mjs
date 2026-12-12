import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeRoot } from "../smoke/iso.mjs";
import { isAlive, reapStale, staleRoots } from "../smoke/reap.mjs";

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
    ["cao", undefined],
  );
  assert.equal(fs.existsSync(dead), false);
  assert.deepEqual(
    calls.map((c) => [c.root, c.display, c.cmd, ...c.args, c.gate]),
    [
      [dead, null, "hc", "server", "status", "--json", false],
      [dead, null, "hc", "server", "stop", true],
      [dead, null, "hc", "server", "stop", true],
    ],
  );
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
