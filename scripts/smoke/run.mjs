// The window smoke test's runner (W2.1): node scripts/smoke/run.mjs. A second Herdr, fully isolated, on a hidden
// headless sway against the fake cao-server; the cases click through the pointer helper and type with wtype, with
// screenshots in test-output/smoke/<timestamp>/. The operator's core and Herdr home are read before and after, and
// any change fails the run. There is no visible fallback: no window on headless sway fails the run. Every outside
// call is a dependency, so the unit tests run this whole flow with stubs.
// U10 (Q141 B): the run it builds from makeRootFn() carries createdRoot: true, so teardown stops the scratch hc sessions
// also before the default gate. (Q140 A): teardown forwards uidOf and isDir to the pid check.
// T13 (#47 R-02): the cases get restartWindow, which restarts the scratch app by its own pid (never by name).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCases } from "./cases.mjs";
import { loadFixtures, startFakeCao } from "./fake-cao.mjs";
import { SCRATCH_SESSIONS, prepareHome, setupCao, writeSwayConfig } from "./home.mjs";
import { makeRoot, newRun, passCoreGate, runIso, stopScratchSession, writeRunJson } from "./iso.mjs";
import { operatorChanges, readOperatorState } from "./operator.mjs";
import { isAlive, ownedByRoot, reapStale } from "./reap.mjs";
import { helperReady, startPointer } from "./vpointer.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WINDOW_MS = 30_000;
const SWAY_MS = 10_000;
const STEP_MS = 500;

// The compositor socket and sway's IPC socket among the names in the runtime dir, or null until both exist.
export function findSockets(dir, names) {
  const wayland = names.find((n) => /^wayland-\d+$/.test(n));
  const swaysock = names.find((n) => /^sway-ipc\.\d+\.\d+\.sock$/.test(n));
  return wayland && swaysock ? { wayland: path.join(dir, wayland), swaysock: path.join(dir, swaysock) } : null;
}

// Ends the run's own processes by their pids (never by name), newest first; an already gone one is fine. U10
// (supervisor rule): only a pid ownedByRoot shows ran in this run's root is signalled; any other is only forgotten.
// owners: {envOf, cmdlineOf, uidOf, isDir} for the tests (Q140 A: uidOf and isDir).
export function stopProcesses(run, kill = process.kill, owners = {}) {
  for (const pid of run.pids.splice(0).reverse()) {
    if (!ownedByRoot(pid, run.root, owners)) continue;
    try {
      kill(pid, "SIGTERM");
    } catch {
      // already gone
    }
  }
}

export async function waitFor(ready, ms, sleep) {
  for (let waited = 0; waited < ms; waited += STEP_MS) {
    if (ready()) return true;
    await sleep(STEP_MS);
  }
  return ready();
}

const tail = (file) => {
  try {
    return fs.readFileSync(file, "utf8").trim().split("\n").slice(-20).join("\n");
  } catch {
    return `(no ${path.basename(file)})`;
  }
};

// Starts headless sway from the run's own config and waits for its two sockets in the run's runtime dir.
async function startSway(run, { runIsoFn, sleep }) {
  const log = path.join(run.root, "sway.log");
  runIsoFn(run, "sway", ["-c", writeSwayConfig(run.root)], { bg: true, logFile: log });
  run.swayPid = run.pids.at(-1);
  const dir = path.join(run.root, "run");
  const found = () => {
    const sockets = findSockets(dir, fs.readdirSync(dir));
    if (sockets) Object.assign(run, sockets);
    return Boolean(sockets);
  };
  if (!(await waitFor(found, SWAY_MS, sleep))) throw new Error(`sway did not start headless within ${SWAY_MS / 1000} s\n${tail(log)}`);
}

// Starts the scratch app on the run's compositor and waits for `herdr-app status` to answer.
async function startWindow(run, { runIsoFn, sleep }) {
  const log = path.join(run.root, "app.log");
  runIsoFn(run, "herdr-app", [], { bg: true, logFile: log });
  run.appPid = run.pids.at(-1);
  if (!(await waitFor(() => runIsoFn(run, "herdr-app", ["status"]).status === 0, WINDOW_MS, sleep)))
    throw new Error(`herdr-app did not answer status within ${WINDOW_MS / 1000} s on headless sway\n${tail(log)}`);
}

// T13 (#47 R-02): restarts the scratch app with its last state left on disk. Signals run.appPid only, and only when
// ownedByRoot shows it ran in this run's root (never by name, never another pid); waits for it to end, forgets it, and
// starts the app again (startWindow waits for `herdr-app status`). The scratch core keeps running. Throws on a refusal
// or a pid that does not end.
export async function restartWindow(run, { runIsoFn, sleep, kill = process.kill, alive = isAlive, envOf, cmdlineOf, uidOf, isDir }) {
  const pid = run.appPid;
  if (!Number.isInteger(pid) || !ownedByRoot(pid, run.root, { envOf, cmdlineOf, uidOf, isDir }))
    throw new Error(`restartWindow refused: herdr-app pid ${pid} is not this run's own`);
  kill(pid, "SIGTERM");
  if (!(await waitFor(() => !alive(pid), WINDOW_MS, sleep)))
    throw new Error(`herdr-app pid ${pid} did not end within ${WINDOW_MS / 1000} s`);
  run.pids = run.pids.filter((p) => p !== pid);
  writeRunJson(run);
  await startWindow(run, { runIsoFn, sleep });
}

// Also the checklist window's teardown (scripts/window.mjs), with its own spawner as runIsoFn.
export function teardown(run, live, { runIsoFn, kill, envOf, cmdlineOf, uidOf, isDir }) {
  let done = false;
  return async () => {
    if (done) return;
    done = true;
    live.pointer?.close();
    stopProcesses(run, kill, { envOf, cmdlineOf, uidOf, isDir });
    if (!run.gatePassed) {
      // a failure before the gate (e.g. no window) may still leave a scratch core: prove it, then stop it
      try {
        passCoreGate(run, { runIsoFn });
      } catch {
        // no scratch core answered, or it was the operator's (run.sameCore: no session stop either)
      }
    }
    // the scratch machines (`sh -c`: cao, U10's m2) each run a scratch core in their own hc session in the same runtime
    // dir; each is stopped on its own, also when the default gate did not pass (Q139 A; Q141 B: this run made the root,
    // run.createdRoot); the outcome is not needed here
    for (const session of SCRATCH_SESSIONS) stopScratchSession(run, session, { runIsoFn });
    if (run.gatePassed) runIsoFn(run, "hc", ["server", "stop"]);
    await live.fake?.close();
    fs.rmSync(run.root, { recursive: true, force: true });
  };
}

export async function smokeRun(options = {}) {
  const deps = {
    runIsoFn: runIso,
    readState: readOperatorState,
    startFake: startFakeCao,
    reap: reapStale,
    makeRootFn: makeRoot,
    helperReady,
    startPointerFn: startPointer,
    runCasesFn: runCases,
    outDir: path.join(REPO, "test-output", "smoke"),
    log: console.log,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    kill: process.kill,
    fixtures: loadFixtures(),
    onSignal: () => {},
    ...options,
  };
  deps.helperReady();
  const before = deps.readState();
  deps.reap({ operator: before, runIsoFn: deps.runIsoFn, log: deps.log });
  // Q141 B: this run made the root, so its teardown may stop the scratch hc sessions before the default gate
  const run = { ...newRun(deps.makeRootFn()), operator: before, createdRoot: true };
  writeRunJson(run);
  const live = { fake: null, pointer: null };
  const cleanup = teardown(run, live, deps);
  deps.onSignal(cleanup);
  const problems = [];
  let results = [];
  try {
    live.fake = await deps.startFake(deps.fixtures);
    run.port = live.fake.port;
    prepareHome(run.root, run.port, { repo: REPO });
    await startSway(run, deps);
    await startWindow(run, deps);
    passCoreGate(run, { runIsoFn: deps.runIsoFn });
    setupCao(run, deps.fixtures.sessions, { runIsoFn: deps.runIsoFn });
    live.pointer = deps.startPointerFn(run, { runIsoFn: deps.runIsoFn });
    const shotDir = path.join(deps.outDir, new Date().toISOString().replace(/[:.]/g, "-"));
    results = await deps.runCasesFn(run, {
      runIsoFn: deps.runIsoFn,
      fake: live.fake,
      names: deps.fixtures.sessions.map((s) => s.name),
      flows: deps.fixtures.flows.length,
      profile: deps.fixtures.profiles[0].name,
      restartWindow: () => restartWindow(run, deps),
      pointer: live.pointer,
      shotDir,
      log: deps.log,
      sleep: deps.sleep,
    });
    deps.log(`smoke test: screenshots in ${shotDir}`);
    for (const r of results.filter((x) => x.status === "fail")) problems.push(`${r.id}: ${r.problems.join("; ")}`);
  } catch (e) {
    problems.push(e.message);
  } finally {
    await cleanup();
    const changes = operatorChanges(before, deps.readState());
    if (changes.length) problems.push(`the operator's state changed:\n${changes.join("\n")}`);
  }
  return { ok: problems.length === 0, problems, results, root: run.root };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const onSignal = (cleanup) => {
    for (const sig of ["SIGINT", "SIGTERM"])
      process.once(sig, async () => {
        await cleanup();
        process.exit(130);
      });
  };
  const r = await smokeRun({ onSignal });
  for (const p of r.problems) console.log(`smoke test: FAIL ${p}`);
  process.exitCode = r.ok ? 0 : 1;
}
