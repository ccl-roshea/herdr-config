// The smoke test's isolation (BR1.2, BR1.6): one environment builder and one spawner. Every herdr-app, hc and
// Xvfb call goes through runIso, which always uses isoEnv: an env built from nothing, all inside a short
// scratch root, so no call can reach the operator's window, core or Herdr home.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const PROGRAMS = ["herdr-app", "hc", "Xvfb"];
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

export function isoEnv(root, display) {
  if (!SHORT_ROOT.test(root) || root.length >= 40) throw new Error(`isoEnv: ${root} is not a short scratch root under /tmp/hs-`);
  const home = path.join(root, "home");
  return {
    PATH: ["/usr/bin", "/bin", path.dirname(process.execPath)].join(":"),
    HOME: home,
    XDG_RUNTIME_DIR: path.join(root, "run"),
    XDG_CONFIG_HOME: path.join(home, ".config"),
    XDG_STATE_HOME: path.join(home, ".local", "state"),
    XDG_DATA_HOME: path.join(home, ".local", "share"),
    XDG_CACHE_HOME: path.join(home, ".cache"),
    HERDR_APP_HOME: path.join(root, "app"),
    DISPLAY: display,
  };
}

// runner: this process, kept so a later run can tell a killed run (every pid dead) from a live one.
export const newRun = (root, display) => ({ root, display, runner: process.pid, pids: [], port: null, gatePassed: false, operator: null });

export function writeRunJson(run) {
  const { runner, pids, display, port } = run;
  fs.writeFileSync(path.join(run.root, "run.json"), JSON.stringify({ runner, pids, display, port }, null, 2));
}

// A call that changes a core or a window. Reads (hc server status, herdr-app status or shot) and the app's own
// start are not; every other hc call is.
const isMutating = (cmd, args) =>
  (cmd === "hc" && !(args[0] === "server" && args[1] === "status")) || (cmd === "herdr-app" && args[0] === "do");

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
  if (coreId === run.operator.coreId)
    throw new Error(`core gate: the scratch env reached the same core as the operator (${coreId}); stopping`);
  run.gatePassed = true;
  run.scratchCoreId = coreId;
  return coreId;
}

// The one spawner. bg: start and return the child (its pid is kept for teardown); otherwise wait for it.
// session: another hc session inside the same scratch runtime dir (the CAO machine's `cao`), picked by HC_SESSION.
export function runIso(run, cmd, args, { bg = false, timeout = 30_000, logFile, session, impl = { spawn, spawnSync } } = {}) {
  if (!PROGRAMS.includes(cmd)) throw new Error(`runIso: ${cmd} is not a smoke-test program`);
  if (session !== undefined && !/^[a-z][a-z0-9-]{0,15}$/.test(session))
    throw new Error(`runIso: bad hc session name ${JSON.stringify(session)}`);
  if (isMutating(cmd, args) && !run.gatePassed)
    throw new Error(`runIso: refused ${cmd} ${args.join(" ")}: the scratch core id is not yet proven different from the operator's`);
  const env = { ...isoEnv(run.root, run.display), ...(session ? { HC_SESSION: session } : {}) };
  if (!bg) {
    const r = impl.spawnSync(cmd, args, { env, cwd: run.root, encoding: "utf8", timeout });
    return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "", error: r.error };
  }
  const out = logFile ? fs.openSync(logFile, "a") : "ignore";
  try {
    const child = impl.spawn(cmd, args, { env, cwd: run.root, stdio: ["ignore", out, out], detached: true });
    child.unref();
    run.pids.push(child.pid);
    writeRunJson(run);
    return child;
  } finally {
    if (logFile) fs.closeSync(out);
  }
}
