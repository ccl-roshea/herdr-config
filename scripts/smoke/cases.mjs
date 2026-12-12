// The four smoke cases (BR4.1): each sends one command, asserts on `herdr-app status` and the scratch shared.json,
// and saves a screenshot through runIso. No pixel comparison. A case's asserts return problems (empty = ok).
import fs from "node:fs";
import path from "node:path";
import { runIso } from "./iso.mjs";

const POLL_MS = 15_000;
const STEP_MS = 500;

export function statusProblems(status, layout) {
  const out = status?.layout === layout ? [] : [`layout is ${status?.layout}, wanted ${layout}`];
  const errors = status?.errors ?? [];
  if (errors.length) out.push(`errors: ${errors.map((e) => (typeof e === "string" ? e : JSON.stringify(e))).join("; ")}`);
  return out;
}

export function sessionsProblems(shared, names) {
  const colors = shared["caowin.colors"] ?? {};
  const out = names.filter((n) => !(n in colors)).map((n) => `caowin.colors has no ${n}`);
  if (shared["caowin.cao"]?.unreachable === true) out.push("caowin.cao.unreachable is true");
  return out;
}

export const downProblems = (shared) => (shared["caowin.cao"]?.unreachable === true ? [] : ["caowin.cao.unreachable is not true"]);

// Herdr saves shared state in the background: a missing or half-written file reads as empty and is polled again.
export function readShared(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, "app", "shared.json"), "utf8"));
  } catch {
    return {};
  }
}

function readStatus(run, runIsoFn) {
  const r = runIsoFn(run, "herdr-app", ["status"]);
  if (r.error || r.status !== 0) return { problem: `herdr-app status failed: ${(r.stderr || r.stdout || r.error?.message || "").trim()}` };
  try {
    return { status: JSON.parse(r.stdout) };
  } catch {
    return { problem: `herdr-app status is not JSON: ${r.stdout.slice(0, 200)}` };
  }
}

const statusCheck = (layout) => (ctx) => {
  const s = readStatus(ctx.run, ctx.runIsoFn);
  return s.problem ? [s.problem] : statusProblems(s.status, layout);
};
const noErrors = (ctx) => {
  const s = readStatus(ctx.run, ctx.runIsoFn);
  return s.problem ? [s.problem] : statusProblems(s.status, s.status.layout);
};

export const CASES = [
  { id: "C1", title: "layout cao loads", command: ["do", "layout.switch", "--name", "cao"], check: statusCheck("cao") },
  { id: "C2", title: "CAO sessions appear", poll: true, check: (ctx) => sessionsProblems(readShared(ctx.run.root), ctx.names) },
  {
    id: "C3",
    title: "server down shown",
    down: true,
    poll: true,
    check: (ctx) => [...downProblems(readShared(ctx.run.root)), ...noErrors(ctx)],
  },
  { id: "C4", title: "swap back to main", command: ["do", "layout.switch", "--name", "main"], check: statusCheck("main") },
];

// Checks until no problem is left or POLL_MS of sleeps have passed; returns the last problems.
async function poll(check, sleep) {
  let problems = await check();
  for (let waited = 0; problems.length && waited < POLL_MS; waited += STEP_MS) {
    await sleep(STEP_MS);
    problems = await check();
  }
  return problems;
}

const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function runCase(c, ctx) {
  if (c.command) {
    const r = ctx.runIsoFn(ctx.run, "herdr-app", c.command);
    if (r.error || r.status !== 0) return [`herdr-app ${c.command.join(" ")} failed: ${(r.stderr || r.stdout || "").trim()}`];
  }
  if (c.down) await ctx.fake.down();
  return c.poll ? poll(() => c.check(ctx), ctx.sleep) : c.check(ctx);
}

export async function runCases(run, { runIsoFn = runIso, fake, names, shotDir, log = console.log, sleep = realSleep }) {
  fs.mkdirSync(shotDir, { recursive: true });
  const ctx = { run, runIsoFn, fake, names, sleep };
  const results = [];
  for (const c of CASES) {
    const problems = await runCase(c, ctx);
    const screenshot = path.join(shotDir, `${c.id}.png`);
    const shot = runIsoFn(run, "herdr-app", ["shot", screenshot]);
    if (shot.status !== 0) problems.push(`screenshot failed: ${(shot.stderr || shot.stdout || "").trim()}`);
    const status = problems.length ? "fail" : "ok";
    log(`${status === "ok" ? "ok" : "FAIL"} ${c.id} ${c.title}`);
    for (const p of problems) log(`  ${p}`);
    results.push({ id: c.id, command: c.command?.join(" ") ?? null, status, problems, screenshot });
  }
  return results;
}
