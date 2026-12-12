// The window smoke test's runner (W1): node scripts/smoke/run.mjs. A second Herdr, fully isolated, on Xvfb
// against the fake cao-server; four cases with screenshots in test-output/smoke/<timestamp>/. The operator's core
// and Herdr home are read before and after, and any change fails the run. Every outside call is a dependency, so
// the unit tests run this whole flow with stubs.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCases } from "./cases.mjs";
import { loadFixtures, startFakeCao } from "./fake-cao.mjs";
import { prepareHome, setupCao } from "./home.mjs";
import { makeRoot, newRun, passCoreGate, runIso, writeRunJson } from "./iso.mjs";
import { operatorChanges, readOperatorState } from "./operator.mjs";
import { reapStale } from "./reap.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WINDOW_MS = 30_000;
const XVFB_MS = 5_000;
const STEP_MS = 500;

export function freeDisplay(from = 99, exists = fs.existsSync) {
  for (let n = from; n < from + 100; n++) if (!exists(`/tmp/.X${n}-lock`)) return n;
  throw new Error(`no free display from :${from}`);
}

export const xvfbArgs = (n) => [`:${n}`, "-screen", "0", "1600x1000x24", "-nolisten", "tcp"];

// Ends the run's own processes by their pids (never by name), newest first; an already gone one is fine.
export function stopProcesses(run, kill = process.kill) {
  for (const pid of run.pids.splice(0).reverse()) {
    try {
      kill(pid, "SIGTERM");
    } catch {
      // already gone
    }
  }
}

async function waitFor(ready, ms, sleep) {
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
    return "(no app log)";
  }
};

// Starts the scratch app on run.display and waits for `herdr-app status` to answer.
async function startWindow(run, { runIsoFn, sleep }) {
  runIsoFn(run, "herdr-app", [], { bg: true, logFile: path.join(run.root, "app.log") });
  run.appPid = run.pids.at(-1);
  return waitFor(() => runIsoFn(run, "herdr-app", ["status"]).status === 0, WINDOW_MS, sleep);
}

// Stops the first attempt's app (by pid) and its scratch core (through runIso, after the gate).
function stopFirstApp(run, { runIsoFn, kill }) {
  stopProcesses({ pids: run.pids.filter((p) => p === run.appPid) }, kill);
  run.pids = run.pids.filter((p) => p !== run.appPid);
  writeRunJson(run);
  try {
    passCoreGate(run, { runIsoFn });
    runIsoFn(run, "hc", ["server", "stop"]);
  } catch (e) {
    if (/same core/.test(e.message)) throw e;
  }
  run.gatePassed = false;
}

async function bringUpWindow(run, before, deps) {
  if (await startWindow(run, deps)) return;
  stopFirstApp(run, deps);
  const changes = operatorChanges(before, deps.readState());
  if (changes.length) throw new Error(`the operator's state changed during the Xvfb attempt; no second attempt:\n${changes.join("\n")}`);
  if (!/^:\d+(\.\d+)?$/.test(deps.x11Display ?? ""))
    throw new Error("Herdr did not open a window on Xvfb, and there is no X11 display to fall back to");
  run.display = deps.x11Display;
  run.fellBack = true;
  deps.log(`smoke test: fell back to a visible window on DISPLAY=${run.display}`);
  if (!(await startWindow(run, deps)))
    throw new Error(
      `herdr-app did not answer status within ${WINDOW_MS / 1000} s on ${run.display}\n${tail(path.join(run.root, "app.log"))}`,
    );
}

function teardown(run, fake, { runIsoFn, kill }) {
  let done = false;
  return async () => {
    if (done) return;
    done = true;
    stopProcesses(run, kill);
    if (!run.gatePassed) {
      // a failure before the gate (e.g. no window anywhere) may still leave a scratch core: prove it, then stop it
      try {
        passCoreGate(run, { runIsoFn });
      } catch {
        // no scratch core answered, or it was the operator's: stop nothing
      }
    }
    if (run.gatePassed) {
      // the CAO machine (`sh -c`, session cao) starts a second scratch core in the same runtime dir; stop it too
      runIsoFn(run, "hc", ["server", "stop"], { session: "cao" });
      runIsoFn(run, "hc", ["server", "stop"]);
    }
    await fake.current?.close();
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
    outDir: path.join(REPO, "test-output", "smoke"),
    log: console.log,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    kill: process.kill,
    exists: fs.existsSync,
    x11Display: process.env.DISPLAY,
    fixtures: loadFixtures(),
    onSignal: () => {},
    ...options,
  };
  const before = deps.readState();
  deps.reap({ operator: before, runIsoFn: deps.runIsoFn, log: deps.log });
  const run = { ...newRun(deps.makeRootFn(), null), operator: before, fellBack: false };
  writeRunJson(run);
  const fake = { current: null };
  const cleanup = teardown(run, fake, deps);
  deps.onSignal(cleanup);
  const problems = [];
  let results = [];
  try {
    fake.current = await deps.startFake(deps.fixtures);
    run.port = fake.current.port;
    const n = freeDisplay(99, deps.exists);
    run.display = `:${n}`;
    deps.runIsoFn(run, "Xvfb", xvfbArgs(n), { bg: true, logFile: path.join(run.root, "xvfb.log") });
    if (!(await waitFor(() => deps.exists(`/tmp/.X11-unix/X${n}`), XVFB_MS, deps.sleep))) throw new Error(`Xvfb did not start on :${n}`);
    prepareHome(run.root, run.port, { repo: REPO });
    await bringUpWindow(run, before, deps);
    passCoreGate(run, { runIsoFn: deps.runIsoFn });
    setupCao(run, deps.fixtures.sessions, { runIsoFn: deps.runIsoFn });
    const shotDir = path.join(deps.outDir, new Date().toISOString().replace(/[:.]/g, "-"));
    const names = deps.names ?? deps.fixtures.sessions.map((s) => s.name);
    results = await runCases(run, { runIsoFn: deps.runIsoFn, fake: fake.current, names, shotDir, log: deps.log, sleep: deps.sleep });
    deps.log(`smoke test: screenshots in ${shotDir}`);
    for (const r of results.filter((x) => x.status === "fail")) problems.push(`${r.id}: ${r.problems.join("; ")}`);
  } catch (e) {
    problems.push(e.message);
  } finally {
    await cleanup();
    const changes = operatorChanges(before, deps.readState());
    if (changes.length) problems.push(`the operator's state changed:\n${changes.join("\n")}`);
  }
  return { ok: problems.length === 0, problems, results, fellBack: run.fellBack, root: run.root };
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
