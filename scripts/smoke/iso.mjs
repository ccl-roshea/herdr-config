// The smoke test's isolation (BR1.2, BR1.6, BR2.1): one environment builder and one spawner. Every herdr-app, hc,
// sway, swaymsg, wtype and vpointer call goes through runIso, which always uses isoEnv: an env built from nothing,
// all inside a short scratch root, so no call can reach the operator's window, compositor, core or Herdr home.
// U10 (Q139 A): stopScratchSession stops one scratch hc session's core (cao, m2) by `hc server stop` in that session,
// the one mutating call allowed before the core gate passed, and never once the gate found the operator's core.
// U10 (Q141 B): that stop is allowed only for a session in SCRATCH_SESSIONS, and before the gate only in a root this run
// made (run.createdRoot); the rule sits in mutateRefusal, the one call gate of runIso and window.mjs's runWindow.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The built pointer helper (scripts/smoke/vpointer.mjs builds it from tools/vpointer/).
export const VPOINTER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../build/vpointer/vpointer");
const PROGRAMS = ["herdr-app", "hc", "sway", "swaymsg", "wtype", "vpointer"];
// The programs that talk to the compositor: they run only against this run's own sway.
const WAYLAND_CLIENTS = ["swaymsg", "wtype", "vpointer"];
const NOT_FOR_SWAY = ["WAYLAND_DISPLAY", "DISPLAY", "SWAYSOCK", "HYPRLAND_INSTANCE_SIGNATURE"];
// Unix socket paths must stay under 107 bytes, so the root is a short mkdtemp under /tmp.
const SHORT_ROOT = /^\/tmp\/hs-[^/]+$/;

export function makeRoot(prefix = "/tmp/hs-") {
  const root = fs.mkdtempSync(prefix);
  fs.mkdirSync(path.join(root, "home"));
  fs.mkdirSync(path.join(root, "app"));
  fs.mkdirSync(path.join(root, "run"), { mode: 0o700 });
  return root;
}

export const socketPath = (root) => path.join(root, "app", "herdr-app.sock");

// An absolute path directly inside <root>/run/ (no "..", no subfolder).
const inRunDir = (root, p) =>
  typeof p === "string" && path.isAbsolute(p) && path.normalize(p) === p && path.dirname(p) === path.join(root, "run");

// sockets: {wayland, swaysock}, the run's own compositor sockets once sway made them.
export function isoEnv(root, { wayland, swaysock } = {}) {
  if (!SHORT_ROOT.test(root) || root.length >= 40) throw new Error(`isoEnv: ${root} is not a short scratch root under /tmp/hs-`);
  const home = path.join(root, "home");
  const env = {
    PATH: ["/usr/bin", "/bin", path.dirname(process.execPath)].join(":"),
    HOME: home,
    XDG_RUNTIME_DIR: path.join(root, "run"),
    XDG_CONFIG_HOME: path.join(home, ".config"),
    XDG_STATE_HOME: path.join(home, ".local", "state"),
    XDG_DATA_HOME: path.join(home, ".local", "share"),
    XDG_CACHE_HOME: path.join(home, ".cache"),
    HERDR_APP_HOME: path.join(root, "app"),
  };
  for (const [key, value] of [
    ["WAYLAND_DISPLAY", wayland],
    ["SWAYSOCK", swaysock],
  ]) {
    if (value == null) continue;
    if (!inRunDir(root, value)) throw new Error(`isoEnv: ${key}=${value} is not an absolute path in ${root}/run/`);
    env[key] = value;
  }
  return env;
}

// sway's own env: the base scratch env and the headless switches; checked before every start.
export function swayEnv(root) {
  const env = { ...isoEnv(root), WLR_BACKENDS: "headless", WLR_LIBINPUT_NO_DEVICES: "1" };
  const leaked = NOT_FOR_SWAY.filter((k) => k in env);
  if (leaked.length) throw new Error(`swayEnv: sway's env holds ${leaked.join(", ")}`);
  return env;
}

// Why the run's sockets may not be used, or null. sway names its IPC socket sway-ipc.<uid>.<pid>.sock, so the pid
// in the name must be the sway this run started.
export function waylandProblem(run) {
  if (!inRunDir(run.root, run.wayland)) return `WAYLAND_DISPLAY ${run.wayland} is not a socket in ${run.root}/run/`;
  if (!inRunDir(run.root, run.swaysock)) return `SWAYSOCK ${run.swaysock} is not a socket in ${run.root}/run/`;
  const owner = Number(path.basename(run.swaysock).match(/^sway-ipc\.\d+\.(\d+)\.sock$/)?.[1]);
  if (!Number.isInteger(run.swayPid) || owner !== run.swayPid || !run.pids.includes(owner))
    return `SWAYSOCK ${run.swaysock} was not made by the sway this run started (pid ${run.swayPid})`;
  return null;
}

// runner: this process, kept so a later run can tell a killed run (every pid dead) from a live one.
export const newRun = (root) => ({
  root,
  runner: process.pid,
  pids: [],
  port: null,
  gatePassed: false,
  operator: null,
  wayland: null,
  swaysock: null,
  swayPid: null,
});

export function writeRunJson(run) {
  const { runner, pids, port } = run;
  fs.writeFileSync(path.join(run.root, "run.json"), JSON.stringify({ runner, pids, port }, null, 2));
}

// A call that changes a core or a window. Reads (hc server status, herdr-app status or shot) and the app's own
// start are not; every other hc call is.
export const isMutating = (cmd, args) =>
  (cmd === "hc" && !(args[0] === "server" && args[1] === "status")) || (cmd === "herdr-app" && args[0] === "do");

// The hc session of every scratch machine core the smoke starts (home.mjs machineAddArgs, secondMachineArgs): the one
// list teardown and reap stop, and the only hc sessions an hc session stop may name (Q141 B). home.mjs re-exports it.
export const SCRATCH_SESSIONS = Object.freeze(["cao", "m2"]);

// U10 (Q139 A): a bare `hc server stop` in an hc session. In a scratch session (cao, m2) it may run before the default
// gate passed, so a dead default core never leaves an hc session core running: the env (isoEnv: HC_SESSION and
// XDG_RUNTIME_DIR under the /tmp/hs- root) keeps it off the operator's core, and the run compares the operator's core
// before and after. It never runs once the gate found the operator's core in the scratch env (run.sameCore).
const isSessionStop = (cmd, args, session) =>
  cmd === "hc" && session !== undefined && args.length === 2 && args[0] === "server" && args[1] === "stop";

// Why a session stop may not run now, or null (Q141 B): only a session in SCRATCH_SESSIONS; never after the gate found
// the operator's core; before the gate passed only in a root this run made (createdRoot, set by smokeRun and windowRun),
// so a stale root's hc sessions (reapStale) are stopped only after that root's own gate passed.
function sessionStopRefusal(run, session) {
  if (!SCRATCH_SESSIONS.includes(session)) return `${session} is not a scratch hc session (${SCRATCH_SESSIONS.join(", ")})`;
  if (run.sameCore) return "the scratch env reached the operator's core";
  if (!run.gatePassed && run.createdRoot !== true) return "the root was not created by this run and its core gate has not passed";
  return null;
}

// Why a call may not run now, or null: a mutating call waits for the core gate, except a session stop (above).
export function mutateRefusal(run, cmd, args, session) {
  if (!isMutating(cmd, args)) return null;
  if (isSessionStop(cmd, args, session)) return sessionStopRefusal(run, session);
  return run.gatePassed ? null : "the scratch core id is not yet proven different from the operator's";
}
export const mayMutate = (run, cmd, args, session) => mutateRefusal(run, cmd, args, session) === null;

// hc server status --json -> {pid, coreId}.
// hc 0.1.22 prints {"core":{"id":...,"name":...},"pid":...,...} (recorded on this machine).
export function parseCoreStatus(stdout) {
  let j;
  try {
    j = JSON.parse(stdout);
  } catch {
    throw new Error(`core status: not JSON: ${String(stdout).slice(0, 200)}`);
  }
  const coreId = j?.core?.id;
  if (!Number.isInteger(j?.pid) || typeof coreId !== "string" || !coreId)
    throw new Error(`core status: no pid or core id in ${stdout.slice(0, 200)}`);
  return { pid: j.pid, coreId };
}

// The core identity gate: the scratch core must answer with an id other than the operator's before any
// mutating call runs.
export function passCoreGate(run, { runIsoFn = runIso } = {}) {
  if (!run.operator?.coreId) throw new Error("core gate: the operator's core id was not read first");
  const r = runIsoFn(run, "hc", ["server", "status", "--json"]);
  if (r.status !== 0) throw new Error(`core gate: scratch hc server status exited ${r.status}: ${(r.stderr || r.stdout || "").trim()}`);
  const { coreId } = parseCoreStatus(r.stdout);
  if (coreId === run.operator.coreId) {
    run.sameCore = true; // U10: no session stop runs in this env either
    throw new Error(`core gate: the scratch env reached the same core as the operator (${coreId}); stopping`);
  }
  run.gatePassed = true;
  run.scratchCoreId = coreId;
  return coreId;
}

// U10 (Q139 A): stops one scratch hc session's core (cao, m2) with `hc server stop` in that session, through runIsoFn,
// with no status read first (probe 2026-12-22: with no core it exits 0, prints {"stopped":false} and starts nothing).
// Outcomes, never throws: stopped, no-core, stop-failed (non-zero exit or spawn error), refused (runIso refused it: a bad
// session name, a root outside /tmp/hs-, or the operator's core found in this env). Q141 B: mutateRefusal is asked first,
// so a stub runIsoFn (the tests, window.mjs's runWindow) gets no call that runIso would refuse.
export function stopScratchSession(run, session, { runIsoFn = runIso } = {}) {
  const refusal = mutateRefusal(run, "hc", ["server", "stop"], session);
  if (refusal) return { kind: "refused", reason: refusal };
  let r;
  try {
    r = runIsoFn(run, "hc", ["server", "stop"], { session });
  } catch (e) {
    return { kind: "refused", reason: e.message };
  }
  if (r?.error) return { kind: "stop-failed", reason: `hc server stop failed: ${r.error.message}` };
  if (r?.status !== 0)
    return { kind: "stop-failed", reason: `hc server stop exited ${r?.status}: ${(r?.stderr || r?.stdout || "").trim()}` };
  let said = null;
  try {
    said = JSON.parse(r.stdout);
  } catch {
    // exit 0 with no JSON: stopped as far as hc says
  }
  return said?.stopped === false ? { kind: "no-core" } : { kind: "stopped" };
}

function envFor(run, cmd, session) {
  if (cmd === "sway") return swayEnv(run.root);
  if (WAYLAND_CLIENTS.includes(cmd)) {
    const problem = waylandProblem(run);
    if (problem) throw new Error(`runIso: refused ${cmd}: ${problem}`);
  }
  return { ...isoEnv(run.root, run), ...(session ? { HC_SESSION: session } : {}) };
}

// The one spawner. bg: start and return the child (its pid is kept for teardown); otherwise wait for it.
// pipe: a bg child whose stdin and stdout are pipes (the pointer helper). session: another hc session inside the
// same scratch runtime dir (the CAO machine's `cao`), picked by HC_SESSION.
export function runIso(run, cmd, args, { bg = false, pipe = false, timeout = 30_000, logFile, session, impl = { spawn, spawnSync } } = {}) {
  if (!PROGRAMS.includes(cmd)) throw new Error(`runIso: ${cmd} is not a smoke-test program`);
  if (session !== undefined && !/^[a-z][a-z0-9-]{0,15}$/.test(session))
    throw new Error(`runIso: bad hc session name ${JSON.stringify(session)}`);
  const refusal = mutateRefusal(run, cmd, args, session);
  if (refusal) throw new Error(`runIso: refused ${cmd} ${args.join(" ")}: ${refusal}`);
  const env = envFor(run, cmd, session);
  const file = cmd === "vpointer" ? VPOINTER : cmd;
  if (!bg) {
    const r = impl.spawnSync(file, args, { env, cwd: run.root, encoding: "utf8", timeout });
    return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "", error: r.error };
  }
  const out = logFile ? fs.openSync(logFile, "a") : "ignore";
  try {
    const stdio = pipe ? ["pipe", "pipe", out] : ["ignore", out, out];
    const child = impl.spawn(file, args, { env, cwd: run.root, stdio, detached: true });
    child.unref();
    run.pids.push(child.pid);
    writeRunJson(run);
    return child;
  } finally {
    if (logFile) fs.closeSync(out);
  }
}
