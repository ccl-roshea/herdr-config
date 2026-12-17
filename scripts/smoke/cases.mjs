// The smoke cases (BR2.4): each acts through Herdr commands, clicks (the pointer helper) and keys (wtype), asserts
// on `herdr-app status`, the scratch shared.json or the fake server's request log, and saves a screenshot through
// runIso. No pixel comparison. A case returns its problems (empty = ok) and may add notes, printed as `note ...`.
import fs from "node:fs";
import path from "node:path";
import { runIso } from "./iso.mjs";
import { makeScratchFolders, makeScratchRepo, standInArgs, startNormalAgents } from "./home.mjs";

const POLL_MS = 15_000;
const DOWN_POLL_MS = 75_000; // the side mod probes /health once a minute (mods/cao-window-side HEALTH_MS = 60 s), plus a margin
const STEP_MS = 500;
const SETTLE_MS = 1_000;
const PANEL = "cao-window-panel";
const WELCOME = "frame-welcome";
const C7_NAME = "c7-smoke";

// Where to click, in window coordinates, on the 1600x1000 headless output (spike 2026-12-12 and its screenshots of
// the New session form). Close and Discard share the bottom-right button place; Keep editing sits where Launch is.
// shortcut: fixed coordinates from one layout and zoom 1; re-measure from a screenshot if the form or bar moves.
export const AT = {
  welcomeClose: [1104, 227],
  plus: [244, 63],
  profile: [800, 190],
  name: [800, 275],
  workdir: [800, 445],
  autoApprove: [141, 763],
  launch: [1369, 898],
  close: [1437, 897],
  discard: [1432, 897],
  keep: [1344, 897],
};
// The status bar's "?" ends the bar at the window's bottom-right corner.
const barHelp = (rect) => [rect.width - 19, rect.height - 14];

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

// T1: tree-side lists one agent line per started agent, and no "No agents" line while one exists (U11); errorText is
// layouts/tree.error's text, or null.
export function treeProblems(shared, addresses, errorText) {
  if (errorText !== null) return [`layouts/tree.error: ${errorText}`];
  const lines = Array.isArray(shared["tree-side.lines"]) ? shared["tree-side.lines"] : [];
  const shown = new Set(lines.filter((l) => l?.kind === "agent").map((l) => l.target?.address));
  const out = addresses.filter((a) => !shown.has(a)).map((a) => `tree-side.lines has no agent line for ${a}`);
  const n = addresses.length;
  if (n > 0 && lines.some((l) => l?.kind === "empty"))
    out.push(`tree-side.lines shows No agents while ${n} agent${n === 1 ? "" : "s"} exist${n === 1 ? "s" : ""}`);
  return out;
}

// T2: in tree-side's lines, a depth-0 heading `repo` whose block holds a depth-1 heading per worktree, each with
// exactly one depth-2 agent line under it.
export function repoProblems(lines, { repo, worktrees }) {
  const list = Array.isArray(lines) ? lines : [];
  const at = list.findIndex((l) => l?.kind === "heading" && l.depth === 0 && l.parts?.[0] === repo);
  if (at === -1) return [`tree-side.lines has no repository heading ${repo}`];
  const until = (from, rows, depth) => {
    const i = rows.findIndex((l, k) => k > from && l?.depth <= depth);
    return i === -1 ? rows.length : i;
  };
  const block = list.slice(at, until(at, list, 0));
  return worktrees.flatMap((wt) => {
    const i = block.findIndex((l) => l?.kind === "heading" && l.depth === 1 && l.parts?.[0] === wt);
    if (i === -1) return [`repository ${repo} has no worktree heading ${wt}`];
    const n = block.slice(i + 1, until(i, block, 1)).filter((l) => l?.kind === "agent" && l.depth === 2).length;
    return n === 1 ? [] : [`worktree ${wt} has ${n} agent lines, wanted 1`];
  });
}

// T3: in tree-side's lines, a heading `parent` at any depth d whose block (the lines after it deeper than d) holds at
// depth d+1 exactly a heading per child, each with exactly one agent line at d+2 under it.
export function folderProblems(lines, { parent, children }) {
  const list = Array.isArray(lines) ? lines : [];
  const at = list.findIndex((l) => l?.kind === "heading" && l.parts?.[0] === parent);
  if (at === -1) return [`tree-side.lines has no folder heading ${parent}`];
  const d = list[at].depth;
  const blockOf = (rows, from, depth) => {
    const i = rows.findIndex((l, k) => k > from && !(l?.depth > depth));
    return rows.slice(from + 1, i === -1 ? rows.length : i);
  };
  const block = blockOf(list, at, d);
  const out = children.flatMap((name) => {
    const i = block.findIndex((l) => l?.kind === "heading" && l.depth === d + 1 && l.parts?.[0] === name);
    if (i === -1) return [`folder ${parent} has no heading ${name}`];
    const n = blockOf(block, i, d + 1).filter((l) => l?.kind === "agent" && l.depth === d + 2).length;
    return n === 1 ? [] : [`folder ${name} has ${n} agent lines, wanted 1`];
  });
  for (const l of block.filter((x) => x?.depth === d + 1 && !(x.kind === "heading" && children.includes(x.parts?.[0]))))
    out.push(`folder ${parent} has an extra line ${l.kind === "agent" ? l.target?.address : l.parts?.[0]} at depth ${d + 1}`);
  return out;
}

// Herdr writes why a layout file was refused to <name>.error beside it.
function readTreeError(root) {
  try {
    return fs.readFileSync(path.join(root, "app", "layouts", "tree.error"), "utf8").trim();
  } catch {
    return null;
  }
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

// The app's window in `swaymsg -t get_tree`: the first drawn client node (spike: Herdr is the only client).
export function findWindow(node) {
  if (["con", "floating_con"].includes(node?.type) && node.pid && node.rect?.width > 0) return node;
  for (const child of [...(node?.nodes ?? []), ...(node?.floating_nodes ?? [])]) {
    const found = findWindow(child);
    if (found) return found;
  }
  return null;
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

// The overlays shown (ids or records; matched by id text), or throws when status cannot be read.
function overlays(ctx) {
  const s = readStatus(ctx.run, ctx.runIsoFn);
  if (s.problem) throw new Error(s.problem);
  return JSON.stringify(s.status.overlays ?? []);
}
const isOpen = (ctx) => overlays(ctx).includes(PANEL);
const leaseLive = (ctx) => (readShared(ctx.run.root)["caowin.dialog"]?.until ?? 0) > ctx.now();

// Checks until no problem is left or POLL_MS of sleeps have passed; returns the last problems.
async function poll(check, sleep, ms = POLL_MS) {
  let problems = await check();
  for (let waited = 0; problems.length && waited < ms; waited += STEP_MS) {
    await sleep(STEP_MS);
    problems = await check();
  }
  return problems;
}

const must = (r, what) => {
  if (r.error || r.status !== 0) throw new Error(`${what} failed: ${(r.stderr || r.stdout || r.error?.message || "").trim()}`);
};

async function click(ctx, [x, y]) {
  if (!ctx.rect) throw new Error(ctx.rectProblem);
  await ctx.pointer.move(ctx.rect.x + x, ctx.rect.y + y);
  await ctx.pointer.click();
  await ctx.sleep(SETTLE_MS);
}

// One wtype call per action, with a 400 ms warm-up before the first key (spike: earlier keys were lost).
async function keys(ctx, ...args) {
  must(ctx.runIsoFn(ctx.run, "wtype", ["-s", "400", ...args]), `wtype ${args.join(" ")}`);
  await ctx.sleep(SETTLE_MS);
}

const layoutSwitch = (ctx, name) =>
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "layout.switch", "--name", name]), `layout.switch ${name}`);

function shot(ctx, name) {
  const file = path.join(ctx.shotDir, `${name}.png`);
  const r = ctx.runIsoFn(ctx.run, "herdr-app", ["shot", file]);
  return { file, problem: r.status === 0 ? null : `screenshot failed: ${(r.stderr || r.stdout || "").trim()}` };
}

// An opener does nothing while a closed dialog's lease is live (lib/shell.js): a swap closes the overlay without
// the mod's own close, so the lease runs out by itself.
const waitNoLease = (ctx) => poll(() => (leaseLive(ctx) ? ["lease"] : []), ctx.sleep);

async function openForm(ctx) {
  if (!ctx.rect) throw new Error(ctx.rectProblem);
  if (isOpen(ctx)) return;
  await waitNoLease(ctx);
  await click(ctx, AT.plus);
  const problems = await poll(() => (isOpen(ctx) ? [] : ["no"]), ctx.sleep);
  if (problems.length) throw new Error(`New session did not open: no ${PANEL} overlay after +`);
}

// Herdr's first-run welcome (BR2.3): one click on its x, then one Esc if it is still listed; C5 reports what stays.
async function dismissWelcome(ctx) {
  try {
    if (!ctx.rect || !overlays(ctx).includes(WELCOME)) return;
    await click(ctx, AT.welcomeClose);
    if (overlays(ctx).includes(WELCOME)) await keys(ctx, "-k", "Escape");
  } catch (e) {
    ctx.log(`smoke test: welcome not dismissed: ${e.message}`);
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

async function c5(ctx) {
  if (!ctx.rect) return [ctx.rectProblem];
  if (overlays(ctx).includes(WELCOME)) return [`${WELCOME} is still listed: Herdr's welcome overlay was not dismissed`];
  await openForm(ctx);
  return poll(() => (leaseLive(ctx) ? [] : ["no live caowin.dialog lease"]), ctx.sleep);
}

// Discard of the question and Close of the form share one place: a click there after Esc closes the form only when
// Esc showed the "Discard this form?" question (the form's Close would ask and stay open).
async function escShowedQuestion(ctx) {
  await click(ctx, AT.discard);
  const asked = !isOpen(ctx);
  if (!asked) {
    await click(ctx, AT.discard); // that was the form's Close, which asks: discard now
  }
  return asked;
}

async function c6(ctx, notes) {
  // (a) caret in Session name: Esc asks; Keep editing keeps the form
  await openForm(ctx);
  // a pointer edit first, so the form is edited even if a wtype key is lost (seen once on a real run)
  await click(ctx, AT.autoApprove);
  await click(ctx, AT.name);
  await keys(ctx, "c6-draft");
  shot(ctx, "C6-typed");
  await keys(ctx, "-k", "Escape");
  const mid = shot(ctx, "C6-esc");
  if (!isOpen(ctx)) return ["Esc closed the edited form without asking (BR1.2: stop and report)"];
  await click(ctx, AT.keep);
  if (!isOpen(ctx)) return ["Keep editing closed the form"];
  shot(ctx, "C6-keep");
  await click(ctx, AT.close);
  if (!isOpen(ctx)) return ["Close closed the edited form without asking"];
  await click(ctx, AT.discard);
  if (isOpen(ctx)) return ["Discard did not close the form"];
  // (b) the same again, asserting the question by its Discard
  await openForm(ctx);
  await click(ctx, AT.autoApprove);
  await click(ctx, AT.name);
  await keys(ctx, "c6-again");
  await keys(ctx, "-k", "Escape");
  if (!isOpen(ctx)) return ["Esc closed the edited form without asking (BR1.2: stop and report)"];
  const askedInName = await escShowedQuestion(ctx);
  notes.push(`C6: Esc with the caret in Session name ${askedInName ? 'asked "Discard this form?"' : "did not ask (form stayed open)"}`);
  // (c) caret in Working directory (after Tab): recorded
  await openForm(ctx);
  await click(ctx, AT.autoApprove);
  await click(ctx, AT.name);
  await keys(ctx, "c6-tab", "-k", "Tab", "-s", "300", "wd");
  shot(ctx, "C6-workdir-typed");
  await keys(ctx, "-k", "Escape");
  shot(ctx, "C6-workdir-esc");
  if (!isOpen(ctx)) {
    notes.push("C6: Esc with the caret in Working directory closed the edited form");
    return ["Esc closed the edited form without asking (BR1.2: stop and report)"];
  }
  const askedInDir = await escShowedQuestion(ctx);
  notes.push(
    `C6: Esc with the caret in Working directory ${askedInDir ? 'asked "Discard this form?"' : "did nothing (form and text kept)"}`,
  );
  if (isOpen(ctx)) return ["the form did not close after Close and Discard"];
  return [
    ...(askedInName ? [] : ["Esc with the caret in Session name did not ask"]),
    ...(askedInDir ? [] : ["Esc with the caret in Working directory did not ask"]),
    ...(mid.problem ? [mid.problem] : []),
  ];
}

async function c7(ctx, notes) {
  await openForm(ctx);
  await click(ctx, AT.profile);
  await keys(ctx, ctx.profile, "-k", "Return"); // the one match is highlighted; Enter chooses it (comboStep)
  await click(ctx, AT.name);
  await keys(ctx, C7_NAME);
  await click(ctx, AT.workdir);
  await keys(ctx, "/tmp"); // the form needs a directory on the CAO machine before Launch
  await click(ctx, AT.autoApprove); // sends at once, no confirmation
  await click(ctx, AT.launch);
  const posted = () =>
    ctx.fake.requests.some((r) => r.method === "POST" && r.path === "/sessions" && r.query.session_name === C7_NAME)
      ? []
      : [`the fake server got no POST /sessions with session_name ${C7_NAME}`];
  let problems = await poll(posted, ctx.sleep);
  if (problems.length) return problems;
  // CAO starts the new CAO session's terminal in the core; the fake plays CAO, so the run starts a labelled stand-in
  // shortcut: a stand-in, not CAO's own terminal; C7 proves the POST and that a labelled terminal shows its CAO session
  for (const l of ctx.fake.launched ?? [])
    must(ctx.runIsoFn(ctx.run, "hc", standInArgs(l.session, l.terminal)), `stand-in terminal for ${l.session}`);
  if ((ctx.fake.launched ?? []).length)
    notes.push("C7: the launched CAO session's terminal is a labelled stand-in started by the run (the fake plays CAO)");
  problems = await poll(() => sessionsProblems(readShared(ctx.run.root), [`cao-${C7_NAME}`]), ctx.sleep);
  if (isOpen(ctx)) {
    notes.push("C7: after Launch the dialog stayed open on its result; closed with Close");
    await click(ctx, AT.close);
    if (isOpen(ctx)) await click(ctx, AT.discard);
  }
  return [...problems, ...(isOpen(ctx) ? ["the form did not close after Launch and Close"] : [])];
}

async function c8(ctx, notes) {
  await openForm(ctx);
  await click(ctx, AT.name);
  await keys(ctx, "c8-swap");
  layoutSwitch(ctx, "main");
  await ctx.sleep(SETTLE_MS);
  const open = isOpen(ctx);
  notes.push(`C8: a swap to main with an edited form open ${open ? "kept the form open" : "closed the form (its typed text is lost)"}`);
  const problems = [...statusCheck("main")(ctx), ...(open ? ["the form is still open after the swap to main"] : [])];
  layoutSwitch(ctx, "cao");
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...statusCheck("cao")(ctx)];
}

async function c9(ctx, notes) {
  if (!ctx.rect) return [ctx.rectProblem];
  await waitNoLease(ctx);
  await click(ctx, barHelp(ctx.rect));
  if ((await poll(() => (isOpen(ctx) ? [] : ["no"]), ctx.sleep)).length) return [`the bar help did not open: no ${PANEL} overlay after ?`];
  await keys(ctx, "-k", "Escape");
  notes.push(`C9: Esc ${isOpen(ctx) ? "left the bar help open" : "closed the bar help"}`);
  return [];
}

// T1: two normal stand-in agents in scratch spaces, layout tree shown, then back to cao so C3 starts where it did.
async function t1(ctx) {
  const agents = startNormalAgents(ctx.run, { runIsoFn: ctx.runIsoFn });
  layoutSwitch(ctx, "tree");
  const problems = await poll(
    () => [...statusCheck("tree")(ctx), ...treeProblems(readShared(ctx.run.root), agents, readTreeError(ctx.run.root))],
    ctx.sleep,
  );
  const tree = shot(ctx, "T1-tree");
  layoutSwitch(ctx, "cao");
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...(tree.problem ? [tree.problem] : []), ...statusCheck("cao")(ctx)];
}

// T2: a scratch repository with one linked worktree, one stand-in in each, tree shown until tree-side groups them under
// r > main and r > feat-x (the git lookups are async), then back to cao.
async function t2(ctx) {
  const { main, worktree } = makeScratchRepo(ctx.run.root, { runGit: ctx.runGit });
  const list = [
    ["r-main", "idle", main],
    ["r-feat", "working", worktree],
  ];
  startNormalAgents(ctx.run, { runIsoFn: ctx.runIsoFn, list });
  layoutSwitch(ctx, "tree");
  const want = { repo: "r", worktrees: ["main", "feat-x"] };
  const problems = await poll(
    () => [...statusCheck("tree")(ctx), ...repoProblems(readShared(ctx.run.root)["tree-side.lines"], want)],
    ctx.sleep,
  );
  const tree = shot(ctx, "T2-tree");
  layoutSwitch(ctx, "cao");
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...(tree.problem ? [tree.problem] : []), ...statusCheck("cao")(ctx)];
}

// T3: scratch folders notes/a and notes/b under the run's root (not in git), one stand-in in each, tree shown until
// tree-side nests them notes > a, b at whatever depth the other agents' folders put notes, then back to cao.
const T3_FOLDERS = { parent: "notes", children: ["a", "b"] };
async function t3(ctx) {
  const made = makeScratchFolders(ctx.run.root, ["notes/a", "notes/b"]);
  if (made.kind !== "folders") return [made.reason];
  const [a, b] = made.paths;
  const list = [
    ["f-a", "idle", a],
    ["f-b", "working", b],
  ];
  startNormalAgents(ctx.run, { runIsoFn: ctx.runIsoFn, list });
  layoutSwitch(ctx, "tree");
  const problems = await poll(
    () => [...statusCheck("tree")(ctx), ...folderProblems(readShared(ctx.run.root)["tree-side.lines"], T3_FOLDERS)],
    ctx.sleep,
  );
  const tree = shot(ctx, "T3-tree");
  layoutSwitch(ctx, "cao");
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...(tree.problem ? [tree.problem] : []), ...statusCheck("cao")(ctx)];
}

const poller = (check) => (ctx) => poll(() => check(ctx), ctx.sleep);

export const CASES = [
  {
    id: "C1",
    title: "layout cao loads",
    run: (ctx) => (layoutSwitch(ctx, "cao"), statusCheck("cao")(ctx)),
  },
  { id: "C2", title: "CAO sessions appear", run: poller((ctx) => sessionsProblems(readShared(ctx.run.root), ctx.names)) },
  { id: "C5", title: "+ opens New session", run: c5 },
  { id: "C6", title: "Esc on an edited form asks; Close asks", run: c6 },
  { id: "C7", title: "Launch reaches the server and the list", run: c7 },
  { id: "C8", title: "a swap with a form open", run: c8 },
  { id: "C9", title: "the bar help opens", run: c9 },
  { id: "T1", title: "tree shows every agent", run: t1 },
  { id: "T2", title: "tree groups by repository and worktree", run: t2 },
  { id: "T3", title: "tree groups folders not in git", run: t3 },
  {
    id: "C3",
    title: "server down shown",
    run: async (ctx, notes) => {
      await ctx.fake.down();
      const sent = ctx.fake.requests.length;
      const problems = await poll(() => [...downProblems(readShared(ctx.run.root)), ...noErrors(ctx)], ctx.sleep, DOWN_POLL_MS);
      if (problems.length)
        notes.push(
          `C3: caowin.cao is ${JSON.stringify(readShared(ctx.run.root)["caowin.cao"] ?? null)}; requests after down: ${ctx.fake.requests.length - sent}`,
        );
      return problems;
    },
  },
  { id: "C4", title: "swap back to main", run: (ctx) => (layoutSwitch(ctx, "main"), statusCheck("main")(ctx)) },
];

const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The window's rect, or the reason the clicking cases cannot run.
function windowRect(ctx) {
  try {
    const r = ctx.runIsoFn(ctx.run, "swaymsg", ["-t", "get_tree", "-r"]);
    must(r, "swaymsg -t get_tree");
    const node = findWindow(JSON.parse(r.stdout));
    if (node) return { rect: node.rect };
    return { rectProblem: "Herdr node not found in swaymsg -t get_tree" };
  } catch (e) {
    return { rectProblem: `Herdr node not found in swaymsg -t get_tree: ${e.message}` };
  }
}

export async function runCases(
  run,
  { runIsoFn = runIso, runGit, fake, names, profile, pointer, shotDir, log = console.log, sleep = realSleep, now = Date.now },
) {
  fs.mkdirSync(shotDir, { recursive: true });
  const ctx = { run, runIsoFn, runGit, fake, names, profile, pointer, shotDir, log, sleep, now };
  Object.assign(ctx, windowRect(ctx));
  await dismissWelcome(ctx);
  const results = [];
  for (const c of CASES) {
    const notes = [];
    let problems;
    try {
      problems = await c.run(ctx, notes);
    } catch (e) {
      problems = [e.message];
    }
    const { file: screenshot, problem } = shot(ctx, c.id);
    if (problem) problems.push(problem);
    const status = problems.length ? "fail" : "ok";
    log(`${status === "ok" ? "ok" : "FAIL"} ${c.id} ${c.title}`);
    for (const p of problems) log(`  ${p}`);
    for (const n of notes) log(`note ${n}`);
    results.push({ id: c.id, status, problems, notes, screenshot });
  }
  return results;
}
