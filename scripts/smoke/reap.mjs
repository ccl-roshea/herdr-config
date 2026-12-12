// Reaping stale runs (BR1.4): a run killed with SIGKILL leaves its /tmp/hs-* root and scratch core. The next run
// stops that root's scratch cores through runIso in the root's own env (after the core gate), ends any surviving
// detached child (sway, the app, the pointer helper) by pid only when its own env proves it ran in that root, and
// removes the root. A root is
// stale when the runner its run.json names is dead; anything else is left alone.
import fs from "node:fs";
import path from "node:path";
import { newRun, passCoreGate, runIso } from "./iso.mjs";

export function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}

// A process's environment, or null when it cannot be read (gone, or another user's).
export function envOf(pid) {
  try {
    return Object.fromEntries(
      fs
        .readFileSync(`/proc/${pid}/environ`, "utf8")
        .split("\0")
        .filter(Boolean)
        .map((kv) => [kv.slice(0, kv.indexOf("=")), kv.slice(kv.indexOf("=") + 1)]),
    );
  } catch {
    return null;
  }
}

export function staleRoots({ dir = "/tmp", prefix = "hs-", alive = isAlive } = {}) {
  const out = [];
  for (const name of fs.readdirSync(dir).filter((n) => n.startsWith(prefix))) {
    const root = path.join(dir, name);
    let saved;
    try {
      saved = JSON.parse(fs.readFileSync(path.join(root, "run.json"), "utf8"));
    } catch {
      continue; // no run.json yet, or half written: a run still starting
    }
    if (Number.isInteger(saved.runner) && !alive(saved.runner)) out.push({ root, pids: (saved.pids ?? []).filter(Number.isInteger) });
  }
  return out;
}

export function reapStale({
  dir,
  prefix,
  alive = isAlive,
  operator,
  runIsoFn = runIso,
  kill = process.kill,
  envOf: env = envOf,
  log = console.log,
} = {}) {
  const reaped = [];
  // the stale compositor's sockets are never adopted: the run here has none, so no Wayland client can run on it
  for (const { root, pids } of staleRoots({ dir, prefix, alive })) {
    const run = { ...newRun(root), operator };
    try {
      passCoreGate(run, { runIsoFn });
      runIsoFn(run, "hc", ["server", "stop"], { session: "cao" });
      runIsoFn(run, "hc", ["server", "stop"]);
    } catch (e) {
      log(`smoke test: reaping ${root}: core not stopped: ${e.message}`);
    }
    // a saved pid may have been reused: end it only when its own env names this root's runtime dir
    for (const pid of pids.filter((p) => alive(p) && env(p)?.XDG_RUNTIME_DIR === path.join(root, "run"))) {
      try {
        kill(pid, "SIGTERM");
      } catch {
        // already gone
      }
    }
    fs.rmSync(root, { recursive: true, force: true });
    reaped.push(root);
  }
  return reaped;
}
