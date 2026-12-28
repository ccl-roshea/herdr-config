// npm run window: the form checklist's window (docs/release/checklist.md). Started only by a person, never by
// npm test, scripts/check.mjs or the release script. It first builds the mods from this checkout's sources (in
// process, build.mjs's buildMods), so the window never shows a stale dist/. It opens the smoke test's isolated Herdr visibly on the
// operator's own Wayland desktop: a scratch Herdr home with the built mods and layout `tree`, its own core (the
// core-id gate holds before any mutating call), the CAO machine with labelled stand-in terminals, and the fake
// cao-server with the fixtures, which refuses some names on purpose. Herdr gets only the operator's compositor
// socket, as an absolute WAYLAND_DISPLAY; HOME, XDG_RUNTIME_DIR and HERDR_APP_HOME stay scratch, and there is no
// DISPLAY. It runs herdr-app and hc only. When the window closes, or on Ctrl-C, SIGTERM or SIGHUP, it stops what it
// started by pid, stops the scratch cores, and says whether the operator's core and Herdr home are unchanged; a
// further signal during that cleanup is ignored, so it cannot cut the cleanup short.
// U10 (Q141 B): the run carries createdRoot: true (its own root), so the scratch hc sessions stop also before the gate;
// runWindow keeps mutateRefusal as its one call gate. (Q140 A): uidOf and isDir reach the pid check beside envOf.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BUILD_MODS, buildMods } from "./build.mjs";
import { REFUSED_NAMES, loadFixtures, startFakeCao } from "./smoke/fake-cao.mjs";
import { prepareHome, setupCao } from "./smoke/home.mjs";
import { isoEnv, makeRoot, mutateRefusal, newRun, passCoreGate, writeRunJson } from "./smoke/iso.mjs";
import { operatorChanges, readOperatorState } from "./smoke/operator.mjs";
import { teardown, waitFor } from "./smoke/run.mjs";

export const WINDOW_PROGRAMS = ["herdr-app", "hc"];
export const CHECKLIST = "docs/release/checklist.md";
const WINDOW_MS = 30_000;
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"];

// stopped resolves with the first SIGINT, SIGTERM or SIGHUP. The handlers stay until release(), so a second signal
// while the cleanup runs is ignored rather than ending node (its default) with the scratch Herdr still running.
export function stopOnSignals(proc = process, log = console.log) {
  let first = null;
  let resolveStop;
  const stopped = new Promise((resolve) => (resolveStop = resolve));
  const onSignal = (sig) => {
    if (first === null) {
      first = sig;
      log(`npm run window: ${sig}: cleaning up`);
      resolveStop(sig);
    } else if (first !== "ignoring") {
      first = "ignoring";
      log(`npm run window: ${sig} ignored until the cleanup ends`);
    }
  };
  const handlers = SIGNALS.map((sig) => [sig, () => onSignal(sig)]);
  for (const [sig, h] of handlers) proc.on(sig, h);
  return { stopped, release: () => handlers.forEach(([sig, h]) => proc.off(sig, h)) };
}

// The operator's compositor socket as an absolute path: $XDG_RUNTIME_DIR/$WAYLAND_DISPLAY of the starting shell
// (or WAYLAND_DISPLAY itself when absolute). Refused unless it exists and is a socket.
export function operatorSocket(env = process.env, stat = fs.statSync) {
  const name = env.WAYLAND_DISPLAY;
  if (!name) throw new Error("no WAYLAND_DISPLAY: start npm run window from a terminal in your Wayland desktop");
  if (!path.isAbsolute(name) && !env.XDG_RUNTIME_DIR)
    throw new Error(`WAYLAND_DISPLAY ${name} is relative and there is no XDG_RUNTIME_DIR`);
  const socket = path.isAbsolute(name) ? name : path.join(env.XDG_RUNTIME_DIR, name);
  let s;
  try {
    s = stat(socket);
  } catch (e) {
    throw new Error(`the compositor socket ${socket} does not exist (${e.code ?? e.message})`, { cause: e });
  }
  if (!s.isSocket()) throw new Error(`${socket} is not a socket`);
  return socket;
}

// The smoke test's scratch env (built from nothing, inside the short root) plus the operator's socket only.
export function windowEnv(root, display) {
  if (typeof display !== "string" || !path.isAbsolute(display))
    throw new Error(`windowEnv: WAYLAND_DISPLAY ${display} is not an absolute path`);
  return { ...isoEnv(root), WAYLAND_DISPLAY: display };
}

// The window's one spawner, as runIso is the smoke test's: herdr-app and hc only, the gate before any mutating
// call, bg children detached with their pids kept for teardown.
export function runWindow(run, cmd, args, { bg = false, timeout = 30_000, logFile, session, impl = { spawn, spawnSync } } = {}) {
  if (!WINDOW_PROGRAMS.includes(cmd)) throw new Error(`runWindow: ${cmd} is not a window program`);
  if (session !== undefined && !/^[a-z][a-z0-9-]{0,15}$/.test(session))
    throw new Error(`runWindow: bad hc session name ${JSON.stringify(session)}`);
  const refusal = mutateRefusal(run, cmd, args, session);
  if (refusal) throw new Error(`runWindow: refused ${cmd} ${args.join(" ")}: ${refusal}`);
  const env = { ...windowEnv(run.root, run.display), ...(session ? { HC_SESSION: session } : {}) };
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

export const introLines = (run) => [
  "npm run window: an isolated Herdr on your desktop for the form checklist. Use only this window, never your own Herdr.",
  `  its own Herdr home and core in ${run.root}; a fake CAO server on 127.0.0.1:${run.port} with the test fixtures`,
  `  names the fake refuses: New CAO session: ${REFUSED_NAMES.session.join(", ")}; schedule: ${REFUSED_NAMES.schedule}; workflow: ${REFUSED_NAMES.workflow}`,
  `  checklist: ${CHECKLIST}`,
  "  close the window or press Ctrl-C to stop",
];

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// options.stopped: a promise that resolves on SIGINT or SIGTERM. Every outside call is a dependency for the tests.
export async function windowRun(options = {}) {
  const deps = {
    socket: () => operatorSocket(),
    build: () => buildMods(REPO),
    runFn: runWindow,
    readState: readOperatorState,
    startFake: startFakeCao,
    makeRootFn: makeRoot,
    prepare: prepareHome,
    fixtures: loadFixtures(),
    log: console.log,
    sleep: pause,
    kill: process.kill,
    stopped: new Promise(() => {}),
    ...options,
  };
  const display = deps.socket();
  try {
    deps.build();
  } catch (e) {
    throw new Error(`the build failed: ${e.message}`, { cause: e });
  }
  deps.log(`npm run window: built ${BUILD_MODS.join(", ")} into dist/mods/ from this checkout's sources`);
  const before = deps.readState();
  // Q141 B: this run made the root, so its teardown may stop the scratch hc sessions before the default gate
  const run = { ...newRun(deps.makeRootFn()), operator: before, display, createdRoot: true };
  writeRunJson(run);
  const live = { fake: null, pointer: null };
  const { envOf, cmdlineOf, uidOf, isDir } = deps;
  const cleanup = teardown(run, live, { runIsoFn: deps.runFn, kill: deps.kill, envOf, cmdlineOf, uidOf, isDir });
  const problems = [];
  try {
    live.fake = await deps.startFake(deps.fixtures);
    run.port = live.fake.port;
    deps.prepare(run.root, run.port);
    const app = deps.runFn(run, "herdr-app", [], { bg: true, logFile: path.join(run.root, "app.log") });
    const exited = new Promise((resolve) => app.once("exit", resolve));
    if (!(await waitFor(() => deps.runFn(run, "herdr-app", ["status"]).status === 0, WINDOW_MS, deps.sleep)))
      throw new Error(`herdr-app did not answer status within ${WINDOW_MS / 1000} s (log: ${path.join(run.root, "app.log")})`);
    passCoreGate(run, { runIsoFn: deps.runFn });
    setupCao(run, deps.fixtures.sessions, { runIsoFn: deps.runFn });
    for (const line of introLines(run)) deps.log(line);
    await Promise.race([exited, deps.stopped]);
  } catch (e) {
    problems.push(e.message);
  } finally {
    await cleanup();
    const changes = operatorChanges(before, deps.readState());
    if (changes.length) problems.push(`the operator's state changed:\n${changes.join("\n")}`);
  }
  if (problems.length === 0) deps.log("npm run window: stopped; your core and Herdr home are unchanged");
  return { ok: problems.length === 0, problems, root: run.root };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const signals = stopOnSignals();
  try {
    const r = await windowRun({ stopped: signals.stopped });
    for (const p of r.problems) console.log(`npm run window: FAIL ${p}`);
    process.exitCode = r.ok ? 0 : 1;
  } catch (e) {
    console.error(`npm run window: refused: ${e.message}`);
    process.exitCode = 1;
  } finally {
    signals.release();
  }
}
