// Reaping stale runs (BR1.4): a run killed with SIGKILL leaves its /tmp/hs-* root and scratch core. The next run
// stops that root's scratch cores through runIso in the root's own env (after the core gate), ends any surviving
// detached child (sway, the app, the pointer helper) by pid only when its own env proves it ran in that root, and
// removes the root. A root is
// stale when the runner its run.json names is dead; anything else is left alone.
// U10 (Q139 A): every scratch hc session (SCRATCH_SESSIONS: cao, m2) is stopped on its own with `hc server stop` in that
// session (stopScratchSession), once that root's gate passed (Q141 B, below); never once the gate found the operator's
// core.
// A pid is signalled only when ownedByRoot shows it ran in that root (supervisor rule): its env's XDG_RUNTIME_DIR, or
// for sway, whose env cannot be read (cap_sys_nice), its exact command line `sway -c <root>/sway.conf`.
// U10 (Q141 B): the stale run is built with newRun(root) only (no createdRoot), so its hc session stops run only after that
// root's default gate passed; a refused one is logged with the root, and the root is still removed.
// U10 (Q140 A, tightened): the sway fallback also needs the pid to be this user's (/proc/<pid> owner uid) and the root
// to be an existing directory; a read that fails counts as not owned.
import fs from "node:fs";
import path from "node:path";
import { SCRATCH_SESSIONS, newRun, passCoreGate, runIso, stopScratchSession } from "./iso.mjs";

const SHORT_ROOT = /^\/tmp\/hs-[^/]+$/;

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

// A process's command line as its words, or null when it cannot be read (gone).
export function cmdlineOf(pid) {
  try {
    const text = fs.readFileSync(`/proc/${pid}/cmdline`, "utf8");
    return text === "" ? [] : text.replace(/\0$/, "").split("\0");
  } catch {
    return null;
  }
}

// The owner uid of a process (/proc/<pid>), or null when it cannot be read (gone).
export function uidOf(pid) {
  try {
    return fs.statSync(`/proc/${pid}`).uid;
  } catch {
    return null;
  }
}

// Whether path is an existing directory; false on any error.
export function isDir(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

// Whether pid ran in the scratch root (a /tmp/hs-* path): a readable env decides by XDG_RUNTIME_DIR = <root>/run; an
// unreadable one (sway) only when the pid is this user's, the root is an existing directory, and the command line is
// exactly the one the run starts sway with (Q140 A). Anything else is not the root's.
export function ownedByRoot(pid, root, { envOf: env = envOf, cmdlineOf: cmd = cmdlineOf, uidOf: uid = uidOf, isDir: dir = isDir } = {}) {
  if (typeof root !== "string" || !SHORT_ROOT.test(root)) return false;
  const e = env(pid);
  if (e) return e.XDG_RUNTIME_DIR === path.join(root, "run");
  if (uid(pid) !== process.getuid() || !dir(root)) return false;
  const words = cmd(pid);
  return (
    Array.isArray(words) && words.length === 3 && words[0] === "sway" && words[1] === "-c" && words[2] === path.join(root, "sway.conf")
  );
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
  cmdlineOf: cmd = cmdlineOf,
  uidOf: uidFn = uidOf,
  isDir: isDirFn = isDir,
  log = console.log,
} = {}) {
  const reaped = [];
  // the stale compositor's sockets are never adopted: the run here has none, so no Wayland client can run on it
  for (const { root, pids } of staleRoots({ dir, prefix, alive })) {
    const run = { ...newRun(root), operator };
    // the gate first, so a scratch env that reaches the operator's core (run.sameCore) stops no session either
    let gate = null;
    try {
      passCoreGate(run, { runIsoFn });
    } catch (e) {
      gate = e;
    }
    for (const session of SCRATCH_SESSIONS) {
      const o = stopScratchSession(run, session, { runIsoFn });
      if (o.kind === "refused" || o.kind === "stop-failed")
        log(`smoke test: reaping ${root}: session ${session} core: ${o.kind}: ${o.reason}`);
    }
    try {
      if (gate) throw gate;
      runIsoFn(run, "hc", ["server", "stop"]);
    } catch (e) {
      log(`smoke test: reaping ${root}: core not stopped: ${e.message}`);
    }
    // a saved pid may have been reused: end it only when it is shown to belong to this root
    for (const pid of pids.filter((p) => alive(p) && ownedByRoot(p, root, { envOf: env, cmdlineOf: cmd, uidOf: uidFn, isDir: isDirFn }))) {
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
