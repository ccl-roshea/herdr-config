// lib/tree.js (contract CT2): Herdr's agents() and terminals() to agent entries, entries to the Agents section's lines,
// a line's name and mark, what a click on a line runs, the git lookup and its cache (U2), and the folder tree for agents
// with no repository facts (U3). Plain arrays shaped like Herdr 0.1.21's records and a stubbed exec; no Herdr, no git.
// Never starts Herdr or git, or reads the operator's home.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  MAX_READS,
  PART_SEP,
  READ_TTL_MS,
  REFRESH_MS,
  STALE_MS,
  TREE_TICK_MS,
  FRESH_MS,
  TREE_HEALTH_MS,
  caoFreshness,
  healthStamp,
  treeSessionsHead,
  treeSessionsNote,
  barButtons,
  barLayoutState,
  barPress,
  barSyncsLayout,
  buildTree,
  dueHomes,
  homeStep,
  readHome,
  toMachineList,
  formatAge,
  hasSeconds,
  seenStep,
  tickPeriod,
  compressLines,
  lineHas,
  caoInput,
  capFolds,
  capHelpers,
  clickAction,
  contextLeft,
  dueLookups,
  dueReads,
  normalEntries,
  readStep,
  lineName,
  lookupRepo,
  lookupStep,
  markOf,
  orderChanged,
  pendingCount,
  placeSubAgents,
  publishOrder,
  readFolds,
  readHelperFolds,
  repoKey,
  repoLabels,
  revealKeys,
  revealScrollStep,
  revealStep,
  revealTick,
  sessionClickAction,
  sessionsButtons,
  teamRange,
  TOPS_KEY,
  topStep,
  toAgentEntries,
  toSubAgentEntries,
  toggleFold,
  toggleHelpers,
  unfoldKeys,
} from "../../lib/tree.js";
import { termOf } from "../../lib/logic.js";
import { sessionSelection } from "../../lib/agents.js";
import { initialLayoutState, rsideLayoutStep } from "../../lib/shell.js";
import { flowsPollDue } from "../../lib/flows.js";
import * as treeLib from "../../lib/tree.js";

const agent = (address, over = {}) => ({
  address,
  status: "idle",
  since: 1797428301739,
  tab_name: "1",
  space_name: "herdr-config",
  program: { name: "Claude Code" },
  ...over,
});
const terminal = (address, over = {}) => ({ address, cwd: `/home/x/${address}`, parent: null, labels: {}, ...over });

test("toAgentEntries: one entry per agents() record, in its order, with facts from the matching terminals() record", () => {
  const entries = toAgentEntries(
    [agent("t6", { status: "working", tab_name: "fix login" }), agent("m2/t1", { space_name: "app" })],
    [terminal("m2/t1", { cwd: "/srv/app" }), terminal("t6", { parent: null }), terminal("t9", { parent: "t6" })],
  );
  assert.deepEqual(entries, [
    {
      address: "t6",
      machine: null,
      terminalId: "t6",
      folder: "/home/x/t6",
      tabName: "fix login",
      spaceName: "herdr-config",
      programName: "Claude Code",
      state: "working",
      since: 1797428301739,
      parent: null,
      hasPane: true,
    },
    {
      address: "m2/t1",
      machine: "m2",
      terminalId: "t1",
      folder: "/srv/app",
      tabName: "1",
      spaceName: "app",
      programName: "Claude Code",
      state: "idle",
      since: 1797428301739,
      parent: null,
      hasPane: true,
    },
  ]);
});

test("toAgentEntries: an agent with no terminals() record keeps null facts; lists that are not lists give no entries", () => {
  const [e] = toAgentEntries([agent("t7", { program: null, since: null })], []);
  assert.equal(e.folder, null);
  assert.equal(e.parent, null);
  assert.equal(e.programName, null);
  assert.equal(e.since, null);
  assert.equal(e.hasPane, true);
  assert.deepEqual(toAgentEntries(null, undefined), []);
  assert.deepEqual(toAgentEntries([null, { status: "idle" }], []), [], "records without an address are dropped");
});

test("lineName: a named tab, else the space name (Herdr numbers unnamed tabs), else the terminal id", () => {
  assert.equal(lineName({ tabName: "fix login", spaceName: "herdr-config", terminalId: "t6" }), "fix login");
  assert.equal(lineName({ tabName: "2", spaceName: "herdr-config", terminalId: "t6" }), "herdr-config");
  assert.equal(lineName({ tabName: null, spaceName: "", terminalId: "t6" }), "t6");
  assert.equal(lineName({}), "");
});

test("markOf: Herdr's four states give its four shapes (lib/logic.js); an unknown state gives none", () => {
  assert.deepEqual(["working", "idle", "done", "blocked"].map(markOf), ["spinner", "ring", "dot", "bang"]);
  assert.equal(markOf("later-state"), "none");
  assert.equal(markOf(undefined), "none");
});

test("buildTree: one agent line per entry, most urgent first, with its name, mark and target; order lists the addresses", () => {
  const agents = toAgentEntries(
    [agent("t6", { status: "blocked", tab_name: "fix login" }), agent("t7", { space_name: "notes" })],
    [terminal("t6"), terminal("t7")],
  );
  const { lines, order } = buildTree({ agents });
  // U3: no lookup yet, so each sits under its folder heading (/home/x > t6, t7)
  assert.deepEqual(
    lines.filter((l) => l.kind === "agent"),
    [
      { key: "agent:t6", kind: "agent", parts: ["fix login"], depth: 2, mark: "bang", target: { address: "t6", hasPane: true } },
      { key: "agent:t7", kind: "agent", parts: ["notes"], depth: 2, mark: "ring", target: { address: "t7", hasPane: true } },
    ],
  );
  assert.deepEqual(order, ["t6", "t7"]);
});

test("buildTree: 200 agents give 200 agent lines; bad input is an error outcome, not a throw", () => {
  const list = Array.from({ length: 200 }, (_, i) => agent(`t${i}`));
  const { lines, order } = buildTree({
    agents: toAgentEntries(
      list,
      list.map((a) => terminal(a.address)),
    ),
  });
  assert.equal(lines.filter((l) => l.kind === "agent").length, 200);
  assert.equal(order.length, 200);
  assert.equal(lines.at(-1).target.address, "t99", "same state and name: by address, code point order");
  assert.equal(buildTree({}).kind, "error");
  assert.equal(buildTree(undefined).kind, "error");
});

test("clickAction: agent.focus for an agent with a pane, terminal.peek without one, an error outcome without a target", () => {
  const [line] = buildTree({ agents: toAgentEntries([agent("cao-local/t2")], []) }).lines;
  assert.deepEqual(clickAction(line), { command: "agent.focus", args: { terminal: "cao-local/t2" } });
  assert.deepEqual(clickAction({ ...line, target: { address: "t17", hasPane: false } }), {
    command: "terminal.peek",
    args: { terminal: "t17" },
  });
  assert.equal(clickAction({ kind: "heading" }).kind, "error");
  assert.equal(clickAction(null).kind, "error");
});

// U2: the git lookup. An exec stub answers per argument array and records every call.
const TOP = ["rev-parse", "--path-format=absolute", "--git-common-dir", "--show-toplevel"];
const BRANCH = ["symbolic-ref", "-q", "--short", "HEAD"];
const SHORT = ["rev-parse", "--short", "HEAD"];
function gitStub(answers) {
  const calls = [];
  const exec = async (cmd, args, opts) => {
    calls.push([cmd, args, opts]);
    const a = answers[JSON.stringify(args)];
    if (a instanceof Error) throw a;
    return a ?? { code: 128, stdout: "" };
  };
  return { exec, calls };
}
const ans = (args, code, stdout = "") => [JSON.stringify(args), { code, stdout }];
const REPO_TOP = ans(TOP, 0, "/w/r/.git\n/w/r\n");

test("lookupRepo: a branch checkout gives its common dir, top level and branch, from two fixed git commands in the folder", async () => {
  const { exec, calls } = gitStub(Object.fromEntries([REPO_TOP, ans(BRANCH, 0, "main\n")]));
  assert.deepEqual(await lookupRepo(exec, "/w/r/src", { timeout: 5000 }), {
    kind: "facts",
    commonDir: "/w/r/.git",
    topLevel: "/w/r",
    branch: "main",
    shortCommit: null,
  });
  assert.deepEqual(calls, [
    ["git", TOP, { cwd: "/w/r/src", timeout: 5000 }],
    ["git", BRANCH, { cwd: "/w/r/src", timeout: 5000 }],
  ]);
});

test("lookupRepo: a detached HEAD gives the short commit from the third command, and no branch", async () => {
  const { exec, calls } = gitStub(Object.fromEntries([REPO_TOP, ans(BRANCH, 1), ans(SHORT, 0, "a1b2c3d\n")]));
  assert.deepEqual(await lookupRepo(exec, "/w/r", { timeout: 5000 }), {
    kind: "facts",
    commonDir: "/w/r/.git",
    topLevel: "/w/r",
    branch: null,
    shortCommit: "a1b2c3d",
  });
  assert.deepEqual(
    calls.map((c) => c[2]),
    [1, 2, 3].map(() => ({ cwd: "/w/r", timeout: 5000 })),
  );
  assert.deepEqual(calls[2], ["git", SHORT, { cwd: "/w/r", timeout: 5000 }]);
});

test("lookupRepo: a repository with no commit yet has its branch from symbolic-ref and no short commit", async () => {
  // git rev-parse --short HEAD fails before the first commit; symbolic-ref still names the unborn branch
  const { exec, calls } = gitStub(Object.fromEntries([REPO_TOP, ans(BRANCH, 0, "main\n"), ans(SHORT, 128)]));
  const out = await lookupRepo(exec, "/w/r", { timeout: 5000 });
  assert.equal(out.kind, "facts");
  assert.equal(out.branch, "main");
  assert.equal(out.shortCommit, null);
  assert.equal(calls.length, 2);
});

test("lookupRepo: a non-zero code, too few lines, or a failing third command is failed, with the reason", async () => {
  const notGit = gitStub({});
  const r1 = await lookupRepo(notGit.exec, "/tmp", { timeout: 5000 });
  assert.equal(r1.kind, "failed");
  assert.match(r1.reason, /rev-parse.*128/);
  assert.equal(notGit.calls.length, 1, "no further command after the first fails");
  const short = gitStub(Object.fromEntries([ans(TOP, 0, "/w/r/.git\n")]));
  assert.equal((await lookupRepo(short.exec, "/w/r", { timeout: 5000 })).kind, "failed");
  const badHead = gitStub(Object.fromEntries([REPO_TOP, ans(BRANCH, 128)]));
  assert.equal((await lookupRepo(badHead.exec, "/w/r", { timeout: 5000 })).kind, "failed");
  const noShort = gitStub(Object.fromEntries([REPO_TOP, ans(BRANCH, 1), ans(SHORT, 128)]));
  assert.equal((await lookupRepo(noShort.exec, "/w/r", { timeout: 5000 })).kind, "failed");
});

test("lookupRepo: an exec that throws or rejects is failed, never a throw; a missing folder or exec runs nothing", async () => {
  const thrown = await lookupRepo(
    () => {
      throw new Error("no git");
    },
    "/w/r",
    { timeout: 5000 },
  );
  assert.deepEqual(thrown, { kind: "failed", reason: "git rev-parse: no git" });
  const rejected = await lookupRepo(async () => Promise.reject(new Error("timed out")), "/w/r", { timeout: 5000 });
  assert.deepEqual(rejected, { kind: "failed", reason: "git rev-parse: timed out" });
  const { exec, calls } = gitStub({});
  assert.equal((await lookupRepo(exec, null, { timeout: 5000 })).kind, "failed");
  assert.equal((await lookupRepo(exec, "", { timeout: 5000 })).kind, "failed");
  assert.equal((await lookupRepo(null, "/w/r", { timeout: 5000 })).kind, "failed");
  assert.equal(calls.length, 0);
});

test("lookupRepo: only the three fixed read-only git commands are ever run, whatever git answers", async () => {
  const seen = new Set();
  for (const answers of [
    Object.fromEntries([REPO_TOP, ans(BRANCH, 0, "main\n")]),
    Object.fromEntries([REPO_TOP, ans(BRANCH, 1), ans(SHORT, 0, "a1b2c3d\n")]),
    Object.fromEntries([REPO_TOP, ans(BRANCH, 1), ans(SHORT, 128)]),
    {},
  ]) {
    const { exec, calls } = gitStub(answers);
    await lookupRepo(exec, "/w/r", { timeout: 5000 });
    for (const [cmd, args] of calls) seen.add(`${cmd} ${args.join(" ")}`);
  }
  assert.deepEqual([...seen].sort(), [TOP, BRANCH, SHORT].map((a) => `git ${a.join(" ")}`).sort());
});

// U2: the lookup cache. Keys machine|folder (machine empty for this computer); time is passed in.
const FACTS = { kind: "facts", commonDir: "/w/r/.git", topLevel: "/w/r", branch: "main", shortCommit: null };
const local = (address, folder, over = {}) => ({ address, machine: null, folder, state: "idle", hasPane: true, ...over });
const steps = (cache, ...events) => events.reduce(lookupStep, cache);

test("repoKey: machine|folder, the machine empty for this computer", () => {
  assert.equal(repoKey(local("t1", "/w/r")), "|/w/r");
  assert.equal(repoKey({ machine: "m2", folder: "/srv" }), "m2|/srv");
});

test("lookupStep start: the key goes pending with the next token, keeping its last facts; the cache given is left alone", () => {
  const empty = new Map();
  const one = lookupStep(empty, { type: "start", key: "|/w/r", now: 1000 });
  assert.equal(empty.size, 0);
  assert.deepEqual(one.get("|/w/r"), { state: "pending", token: 1, at: 1000 });
  const done = lookupStep(one, { type: "done", key: "|/w/r", token: 1, outcome: FACTS, now: 1200 });
  assert.deepEqual(lookupStep(done, { type: "start", key: "|/w/r", now: 40_000 }).get("|/w/r"), {
    state: "pending",
    token: 2,
    at: 40_000,
    facts: FACTS,
  });
  assert.equal(lookupStep(undefined, { type: "start", key: "|/x", now: 1 }).get("|/x").state, "pending", "no cache is an empty one");
  assert.equal(lookupStep(one, { type: "later" }), one, "an event it does not know leaves the cache as it is");
});

test("lookupStep done: the matching token stores facts or failed with the time; the outcome's facts are kept", () => {
  const started = steps(new Map(), { type: "start", key: "|/w/r", now: 1000 });
  assert.deepEqual(lookupStep(started, { type: "done", key: "|/w/r", token: 1, outcome: FACTS, now: 1500 }).get("|/w/r"), {
    state: "facts",
    token: 1,
    at: 1500,
    facts: FACTS,
  });
  const failed = lookupStep(started, { type: "done", key: "|/w/r", token: 1, outcome: { kind: "failed", reason: "x" }, now: 1500 });
  assert.deepEqual(failed.get("|/w/r"), { state: "failed", token: 1, at: 1500, reason: "x" });
});

test("lookupStep done: a late answer (old token, expired, or unknown key) is dropped", () => {
  const expired = steps(new Map(), { type: "start", key: "|/w/r", now: 0 }, { type: "expire", now: 21_000 });
  const late = { type: "done", key: "|/w/r", token: 1, outcome: FACTS, now: 25_000 };
  assert.equal(lookupStep(expired, late), expired, "after expiry");
  const restarted = steps(expired, { type: "start", key: "|/w/r", now: 52_000 });
  assert.equal(lookupStep(restarted, late), restarted, "a newer start");
  assert.equal(lookupStep(new Map(), late).size, 0, "a key not in the cache");
});

test("lookupStep expire: a key pending more than 20 s is failed now; a younger one stays pending", () => {
  const cache = steps(new Map(), { type: "start", key: "|/old", now: 0 }, { type: "start", key: "|/new", now: 5000 });
  const out = lookupStep(cache, { type: "expire", now: 21_000 });
  assert.deepEqual(out.get("|/old"), { state: "failed", token: 1, at: 21_000, reason: "no answer within 20 s" });
  assert.equal(out.get("|/new").state, "pending");
  assert.equal(cache.get("|/old").state, "pending", "the cache given is left alone");
});

test("lookupStep prune: keys no current entry uses and unused for 5 min are dropped; the rest stay", () => {
  const cache = steps(
    new Map(),
    { type: "start", key: "|/gone", now: 0 },
    { type: "done", key: "|/gone", token: 1, outcome: FACTS, now: 0 },
    { type: "start", key: "|/kept", now: 0 },
    { type: "done", key: "|/kept", token: 1, outcome: FACTS, now: 0 },
    { type: "start", key: "|/young", now: 200_000 },
  );
  const out = lookupStep(cache, { type: "prune", keys: ["|/kept"], now: 301_000 });
  assert.deepEqual([...out.keys()], ["|/kept", "|/young"]);
});

test("dueLookups: new local keys once each, and facts or failed older than 15 s; fresh, pending and folderless skipped", () => {
  const entries = [
    local("t1", "/w/new"),
    local("t2", "/w/new"),
    local("t3", "/w/fresh"),
    local("t4", "/w/stale"),
    local("t5", "/w/failed"),
    local("t6", "/w/pending"),
    local("t7", null),
  ];
  const cache = new Map([
    ["|/w/fresh", { state: "facts", token: 1, at: 90_000, facts: FACTS }],
    ["|/w/stale", { state: "facts", token: 1, at: 60_000, facts: FACTS }],
    ["|/w/failed", { state: "failed", token: 1, at: 50_000 }],
  ]);
  assert.deepEqual(dueLookups(entries, cache, 100_000), ["|/w/new", "|/w/stale", "|/w/failed", "|/w/pending"]);
  cache.set("|/w/pending", { state: "pending", token: 1, at: 99_000 });
  assert.deepEqual(dueLookups(entries, cache, 100_000), ["|/w/new", "|/w/stale", "|/w/failed"]);
  assert.deepEqual(dueLookups(null, cache, 100_000), []);
});

test("dueLookups: at most 4 lookups in flight: 4 minus the pending ones; pendingCount counts them", () => {
  const entries = Array.from({ length: 6 }, (_, i) => local(`t${i}`, `/w/${i}`));
  assert.deepEqual(dueLookups(entries, new Map(), 0), ["|/w/0", "|/w/1", "|/w/2", "|/w/3"]);
  const cache = steps(
    new Map(),
    { type: "start", key: "|/w/0", now: 0 },
    { type: "start", key: "|/w/1", now: 0 },
    { type: "start", key: "|/w/2", now: 0 },
  );
  assert.equal(pendingCount(cache), 3);
  assert.deepEqual(dueLookups(entries, cache, 0), ["|/w/3"]);
  const full = steps(cache, { type: "start", key: "|/w/3", now: 0 });
  assert.deepEqual(dueLookups(entries, full, 0), []);
  assert.equal(pendingCount(undefined), 0);
});

// U2: repository labels and grouping.
test("repoLabels: the repository's folder name (the parent of a /.git common dir, else its own name)", () => {
  assert.deepEqual(
    repoLabels(["/w/herdr-config/.git", "/srv/mirror.git"]),
    new Map([
      ["/w/herdr-config/.git", "herdr-config"],
      ["/srv/mirror.git", "mirror.git"],
    ]),
  );
  assert.equal(repoLabels("nope").kind, "error");
});

test("repoLabels: same-name repositories: the first by full path keeps the name, each later one shows its parent", () => {
  const two = repoLabels(["/home/x/rs/herdr-config/.git", "/home/x/portfolios/herdr-config/.git"]);
  assert.equal(two.get("/home/x/portfolios/herdr-config/.git"), "herdr-config");
  assert.equal(two.get("/home/x/rs/herdr-config/.git"), "rs/herdr-config");
  const three = repoLabels(["/c/app/.git", "/a/app/.git", "/b/app/.git", "/a/app/.git"]);
  assert.deepEqual([...three.entries()].sort(), [
    ["/a/app/.git", "app"],
    ["/b/app/.git", "b/app"],
    ["/c/app/.git", "c/app"],
  ]);
});

test("repoLabels: a parent/name label still colliding grows by one more parent, up to the full path", () => {
  const out = repoLabels(["/a/x/r/.git", "/b/x/r/.git", "/c/x/r/.git", "/x/r/.git"]);
  assert.equal(out.get("/a/x/r/.git"), "r");
  assert.equal(out.get("/b/x/r/.git"), "x/r");
  assert.equal(out.get("/c/x/r/.git"), "c/x/r");
  assert.equal(out.get("/x/r/.git"), "/x/r", "nothing shorter is free: the full path");
});

const facts = (commonDir, topLevel, branch, shortCommit = null) => ({
  state: "facts",
  token: 1,
  at: 0,
  facts: { kind: "facts", commonDir, topLevel, branch, shortCommit },
});
const heading = (key, label, depth) => ({ key, kind: "heading", parts: [label], depth, mark: "none", target: null, folded: false });
const shape = (lines) => lines.map((l) => [l.kind, l.depth, l.parts.join(" "), l.kind === "agent" ? l.target.address : l.key]);

test("buildTree: agents in a repository's main checkout and a linked worktree: one repository heading, two worktree headings", () => {
  const agents = [local("t1", "/w/r", { tabName: "main-agent" }), local("t2", "/w/r-feat", { tabName: "feat-agent" })];
  const repos = new Map([
    ["|/w/r", facts("/w/r/.git", "/w/r", "main")],
    ["|/w/r-feat", facts("/w/r/.git", "/w/r-feat", null, "a1b2c3d")],
  ]);
  const { lines, order } = buildTree({ agents, repos });
  // #56: the detached worktree is headed by its folder name (was its short commit)
  assert.deepEqual(lines.slice(0, 2), [heading("repo:/w/r/.git", "r", 0), heading("wt:/w/r", "main", 1)]);
  assert.deepEqual(shape(lines), [
    ["heading", 0, "r", "repo:/w/r/.git"],
    ["heading", 1, "main", "wt:/w/r"],
    ["agent", 2, "main-agent", "t1"],
    ["heading", 1, "r-feat", "wt:/w/r-feat"],
    ["agent", 2, "feat-agent", "t2"],
  ]);
  assert.deepEqual(order, ["t1", "t2"]);
});

test("buildTree: an agent in a sub-folder joins its worktree; same-name repositories get their labels", () => {
  const agents = [local("t1", "/a/app"), local("t2", "/a/app/src/lib"), local("t3", "/b/app")];
  const repos = new Map([
    ["|/a/app", facts("/a/app/.git", "/a/app", "main")],
    ["|/a/app/src/lib", facts("/a/app/.git", "/a/app", "main")],
    ["|/b/app", facts("/b/app/.git", "/b/app", "dev")],
  ]);
  assert.deepEqual(shape(buildTree({ agents, repos }).lines), [
    ["heading", 0, "app", "repo:/a/app/.git"],
    ["heading", 1, "main", "wt:/a/app"],
    ["agent", 2, "", "t1"],
    ["agent", 2, "", "t2"],
    ["heading", 0, "b/app", "repo:/b/app/.git"],
    ["heading", 1, "dev", "wt:/b/app"],
    ["agent", 2, "", "t3"],
  ]);
});

test("buildTree: pending and failed agents go under their folders, folderless and remote ones stay plain lines; order follows lines", () => {
  const agents = [
    local("t1", "/w/pending", { tabName: "p" }),
    local("m2/t1", "/w/r", { machine: "m2", tabName: "remote" }),
    local("t2", "/w/r", { tabName: "in-git" }),
    local("t3", "/w/failed", { tabName: "f" }),
    local("t4", null, { tabName: "nofolder" }),
  ];
  const repos = new Map([
    ["|/w/pending", { state: "pending", token: 1, at: 0 }],
    ["|/w/failed", { state: "failed", token: 1, at: 0, reason: "x" }],
    ["|/w/r", facts("/w/r/.git", "/w/r", "main")],
  ]);
  const { lines, order } = buildTree({ agents, repos });
  assert.deepEqual(shape(lines), [
    ["heading", 0, "r", "repo:/w/r/.git"],
    ["heading", 1, "main", "wt:/w/r"],
    ["agent", 2, "in-git", "t2"],
    ["heading", 0, "w", "dir:|/w"],
    ["heading", 1, "failed", "dir:|/w/failed"],
    ["agent", 2, "f", "t3"],
    ["heading", 1, "pending", "dir:|/w/pending"],
    ["agent", 2, "p", "t1"],
    ["agent", 0, "nofolder", "t4"],
    ["agent", 0, "remote", "m2/t1"],
  ]);
  assert.deepEqual(order, ["t2", "t3", "t1", "t4", "m2/t1"]);
});

test("buildTree: a state change changes only the mark with the same cache; a lookup that never answers still lists every agent", async () => {
  const repos = new Map([["|/w/r", facts("/w/r/.git", "/w/r", "main")]]);
  const before = buildTree({ agents: [local("t1", "/w/r", { state: "idle" })], repos }).lines;
  const after = buildTree({ agents: [local("t1", "/w/r", { state: "blocked" })], repos }).lines;
  assert.deepEqual(
    before.map((l) => l.mark),
    ["none", "none", "ring"],
  );
  assert.deepEqual(
    after.map((l) => l.mark),
    ["none", "none", "bang"],
  );
  // NFR7.1: exec never resolves, so no done event comes: the key stays pending and buildTree draws without it
  const agents = [local("t1", "/w/hang"), local("t2", "/w/hang")];
  const never = () => new Promise(() => {});
  let cache = new Map();
  for (const key of dueLookups(agents, cache, 0)) {
    cache = lookupStep(cache, { type: "start", key, now: 0 });
    lookupRepo(never, "/w/hang", { timeout: 5000 }); // never awaited, as in tree-side
  }
  assert.equal(cache.get("|/w/hang").state, "pending");
  assert.deepEqual(dueLookups(agents, cache, 10_000), [], "no second lookup while pending");
  assert.deepEqual(
    buildTree({ agents, repos: cache }).lines.map((l) => [l.kind, l.target?.address]),
    [
      ["heading", undefined],
      ["agent", "t1"],
      ["agent", "t2"],
    ],
  );
  assert.equal(lookupStep(cache, { type: "expire", now: 21_000 }).get("|/w/hang").state, "failed");
});

test("buildTree: repos absent or not a Map groups by repository nothing, only by folder (U1 input still works)", () => {
  const agents = [local("t1", "/w/r")];
  const byFolder = [
    ["heading", 0, "r", "dir:|/w/r"],
    ["agent", 1, "", "t1"],
  ];
  assert.deepEqual(shape(buildTree({ agents }).lines), byFolder);
  assert.deepEqual(shape(buildTree({ agents, repos: {} }).lines), byFolder);
});

// The refresh timer's seam (supervisor review of U2): the 30 s re-lookup must run even when no agent pushes.
test("REFRESH_MS: a 15 s redraw and a 15 s stale age show a branch switch within 30 s plus lookup time", async () => {
  const { REFRESH_MS, STALE_MS } = await import("../../lib/tree.js");
  assert.equal(REFRESH_MS, 15000);
  assert.equal(STALE_MS, 15000);
  assert.ok(REFRESH_MS + STALE_MS <= 30000);
});

test("lookupStep: a refreshing or failed folder keeps its last facts", async () => {
  const { lookupStep } = await import("../../lib/tree.js");
  const facts = { kind: "facts", commonDir: "/r/.git", topLevel: "/r", branch: "main", shortCommit: "a1b2c3d" };
  let c = lookupStep(new Map(), { type: "start", key: "|/r", now: 0 });
  c = lookupStep(c, { type: "done", key: "|/r", token: 1, outcome: facts, now: 1 });
  c = lookupStep(c, { type: "start", key: "|/r", now: 20000 });
  assert.equal(c.get("|/r").state, "pending");
  assert.deepEqual(c.get("|/r").facts, facts);
  const failed = lookupStep(c, { type: "done", key: "|/r", token: 2, outcome: { kind: "failed", reason: "timeout" }, now: 20001 });
  assert.equal(failed.get("|/r").state, "failed");
  assert.deepEqual(failed.get("|/r").facts, facts);
  const expired = lookupStep(c, { type: "expire", now: 41000 });
  assert.equal(expired.get("|/r").state, "failed");
  assert.deepEqual(expired.get("|/r").facts, facts);
});

test("buildTree: an agent whose folder is refreshing stays under its headings", async () => {
  const { buildTree } = await import("../../lib/tree.js");
  const facts = { kind: "facts", commonDir: "/r/.git", topLevel: "/r", branch: "main", shortCommit: "a1b2c3d" };
  const agent = { address: "t1", machine: null, terminalId: "t1", folder: "/r", spaceName: "r", state: "idle", hasPane: true };
  for (const state of ["pending", "failed"]) {
    const out = buildTree({ agents: [agent], repos: new Map([["|/r", { state, facts, at: 0 }]]) });
    assert.deepEqual(
      out.lines.map((l) => [l.kind, l.depth]),
      [
        ["heading", 0],
        ["heading", 1],
        ["agent", 2],
      ],
    );
  }
});

test("refreshTick: redraw unless the window is known to be hidden", async () => {
  const { refreshTick } = await import("../../lib/tree.js");
  assert.equal(refreshTick({ visible: true }), true);
  assert.equal(refreshTick({ visible: undefined }), true);
  assert.equal(refreshTick({}), true);
  assert.equal(refreshTick(undefined), true);
  assert.equal(refreshTick({ visible: false }), false);
});

// U11 (AC12.1.1): no agent gives one dim "No agents" line, shaped as a heading line.
const EMPTY = { key: "empty:agents", kind: "empty", parts: ["No agents"], depth: 0, mark: "none", target: null };

test("buildTree: no agents gives exactly the No agents line and an empty order", () => {
  assert.deepEqual(buildTree({ agents: [] }), { lines: [EMPTY], order: [], tops: [] });
  assert.deepEqual(buildTree({ agents: toAgentEntries([], []), repos: new Map() }), { lines: [EMPTY], order: [], tops: [] });
});

test("buildTree: agents that are not a list are still the error outcome, not the No agents line", () => {
  for (const input of [{}, { agents: null }, { agents: "t1" }, null]) assert.equal(buildTree(input).kind, "error");
});

test("buildTree: one agent after an empty frame gives its agent line and no empty line", () => {
  assert.deepEqual(buildTree({ agents: [] }).lines, [EMPTY]);
  const { lines, order } = buildTree({ agents: [local("t1", "/w/r", { tabName: "one" })] });
  assert.deepEqual(shape(lines), [
    ["heading", 0, "r", "dir:|/w/r"],
    ["agent", 1, "one", "t1"],
  ]);
  assert.deepEqual(order, ["t1"]);
});

test("buildTree: all-pending or all-remote agents are listed, never No agents", () => {
  const pending = [local("t1", "/w/a"), local("t2", "/w/b")];
  const repos = new Map([
    ["|/w/a", { state: "pending", token: 1, at: 0 }],
    ["|/w/b", { state: "pending", token: 1, at: 0 }],
  ]);
  const remote = [local("m2/t1", "/w/a", { machine: "m2" }), local("m3/t1", null, { machine: "m3" })];
  for (const [agents, cache] of [
    [pending, repos],
    [remote, new Map()],
  ]) {
    const { lines } = buildTree({ agents, repos: cache });
    assert.equal(lines.filter((l) => l.kind === "empty").length, 0);
    assert.deepEqual(
      lines.filter((l) => l.kind === "agent").map((l) => l.target.address),
      agents.map((a) => a.address),
    );
  }
});

// U11 (AC12.1.3 part, NFR7.1): a lookup that fails, is refused or never answers never drops its agent. Each failure
// runs through lookupRepo -> lookupStep done -> buildTree, as tree-side does.
async function lookedUp(exec, agents, cache = new Map()) {
  let c = cache;
  for (const key of dueLookups(agents, c, 0)) {
    c = lookupStep(c, { type: "start", key, now: 0 });
    const outcome = await lookupRepo(exec, key.slice(key.indexOf("|") + 1), { timeout: 5000 });
    c = lookupStep(c, { type: "done", key, token: c.get(key).token, outcome, now: 1 });
  }
  return c;
}
const eachOnce = (lines, agents) =>
  assert.deepEqual(
    lines
      .filter((l) => l.kind === "agent")
      .map((l) => l.target.address)
      .sort(),
    agents.map((a) => a.address).sort(),
  );

test("never dropped: a git lookup that exits non-zero leaves the agent under its folder, once", async () => {
  const agents = [local("t1", "/w/notgit"), local("t2", "/w/notgit")];
  const cache = await lookedUp(gitStub({}).exec, agents);
  assert.equal(cache.get("|/w/notgit").state, "failed");
  const { lines } = buildTree({ agents, repos: cache });
  assert.deepEqual(shape(lines), [
    ["heading", 0, "notgit", "dir:|/w/notgit"],
    ["agent", 1, "", "t1"],
    ["agent", 1, "", "t2"],
  ]);
  eachOnce(lines, agents);
});

test("never dropped: a safe.directory refusal leaves the agent under its folder, once", async () => {
  const refused = { code: 128, stdout: "", stderr: "fatal: detected dubious ownership in repository at '/w/theirs'" };
  const { exec } = gitStub({ [JSON.stringify(TOP)]: refused });
  const agents = [local("t1", "/w/theirs")];
  const cache = await lookedUp(exec, agents);
  assert.equal(cache.get("|/w/theirs").state, "failed");
  const { lines } = buildTree({ agents, repos: cache });
  assert.deepEqual(shape(lines), [
    ["heading", 0, "theirs", "dir:|/w/theirs"],
    ["agent", 1, "", "t1"],
  ]);
});

test("never dropped: an exec that throws leaves the agent listed, once", async () => {
  const { exec } = gitStub({ [JSON.stringify(TOP)]: new Error("spawn git ENOENT") });
  const agents = [local("t1", "/w/r")];
  const cache = await lookedUp(exec, agents);
  assert.match(cache.get("|/w/r").reason, /ENOENT/);
  eachOnce(buildTree({ agents, repos: cache }).lines, agents);
});

test("never dropped: a lookup pending forever, and after it expires, still lists the agent once", () => {
  const agents = [local("t1", "/w/hang")];
  let cache = lookupStep(new Map(), { type: "start", key: "|/w/hang", now: 0 });
  eachOnce(buildTree({ agents, repos: cache }).lines, agents);
  cache = lookupStep(cache, { type: "expire", now: 60_000 });
  assert.equal(cache.get("|/w/hang").state, "failed");
  eachOnce(buildTree({ agents, repos: cache }).lines, agents);
});

test("never dropped: a frame with grouped, failed and pending agents lists every agent exactly once", async () => {
  const repo = gitStub(Object.fromEntries([REPO_TOP, ans(BRANCH, 0, "main\n")])).exec;
  const exec = (cmd, args, opts) => (opts.cwd === "/w/r" ? repo(cmd, args, opts) : gitStub({}).exec(cmd, args, opts));
  const agents = [
    local("t1", "/w/r", { tabName: "grouped" }),
    local("t2", "/w/notgit", { tabName: "failed" }),
    local("t3", "/w/r", { tabName: "grouped2" }),
    local("t4", "/w/hang", { tabName: "pending" }),
  ];
  const cache = lookupStep(await lookedUp(exec, agents.slice(0, 3)), { type: "start", key: "|/w/hang", now: 0 });
  const { lines, order } = buildTree({ agents, repos: cache });
  assert.deepEqual(shape(lines), [
    ["heading", 0, "r", "repo:/w/r/.git"],
    ["heading", 1, "main", "wt:/w/r"],
    ["agent", 2, "grouped", "t1"],
    ["agent", 2, "grouped2", "t3"],
    ["heading", 0, "w", "dir:|/w"],
    ["heading", 1, "hang", "dir:|/w/hang"],
    ["agent", 2, "pending", "t4"],
    ["heading", 1, "notgit", "dir:|/w/notgit"],
    ["agent", 2, "failed", "t2"],
  ]);
  eachOnce(lines, agents);
  assert.deepEqual(order, ["t1", "t3", "t4", "t2"]);
});

test("clickAction: the No agents line runs nothing (error outcome)", () => {
  const [line] = buildTree({ agents: [] }).lines;
  assert.equal(clickAction(line).kind, "error");
  assert.equal(clickAction(line).command, undefined);
});

// U3 (FR3.4, FR3.5): local agents with no repository facts go under folder headings, nested from the deepest folder
// they share; `~` names the home folder, `/` the file system root. Keys dir:<machine>|<path>, machine empty here.
const HOME = "/home/x";
const tree = (agents, over = {}) => shape(buildTree({ agents, home: HOME, ...over }).lines);

test("folders: ~/notes/a and ~/notes/b give notes > a, b with one agent each; ~ is not shown when no agent is there", () => {
  assert.deepEqual(tree([local("t1", "/home/x/notes/a", { tabName: "fa" }), local("t2", "/home/x/notes/b", { tabName: "fb" })]), [
    ["heading", 0, "notes", "dir:|/home/x/notes"],
    ["heading", 1, "a", "dir:|/home/x/notes/a"],
    ["agent", 2, "fa", "t1"],
    ["heading", 1, "b", "dir:|/home/x/notes/b"],
    ["agent", 2, "fb", "t2"],
  ]);
});

test("folders: an agent at ~ and one in ~/notes/a: ~ with its own agent first, then notes > a", () => {
  assert.deepEqual(tree([local("t1", "/home/x/notes/a", { tabName: "deep" }), local("t2", "/home/x", { tabName: "home" })]), [
    ["heading", 0, "~", "dir:|/home/x"],
    ["agent", 1, "home", "t2"],
    ["heading", 1, "notes", "dir:|/home/x/notes"],
    ["heading", 2, "a", "dir:|/home/x/notes/a"],
    ["agent", 3, "deep", "t1"],
  ]);
});

test("folders: one folder only is the root heading, its agents under it in input order", () => {
  assert.deepEqual(tree([local("t1", "/srv/app"), local("t2", "/srv/app")]), [
    ["heading", 0, "app", "dir:|/srv/app"],
    ["agent", 1, "", "t1"],
    ["agent", 1, "", "t2"],
  ]);
});

test("folders: folders sharing only / give the root /, then each path depth-first, sub-folders by name", () => {
  assert.deepEqual(tree([local("t1", "/srv/c"), local("t2", "/home/x/b"), local("t3", "/srv/a")]), [
    ["heading", 0, "/", "dir:|/"],
    ["heading", 1, "home", "dir:|/home"],
    ["heading", 2, "~", "dir:|/home/x"],
    ["heading", 3, "b", "dir:|/home/x/b"],
    ["agent", 4, "", "t2"],
    ["heading", 1, "srv", "dir:|/srv"],
    ["heading", 2, "a", "dir:|/srv/a"],
    ["agent", 3, "", "t3"],
    ["heading", 2, "c", "dir:|/srv/c"],
    ["agent", 3, "", "t1"],
  ]);
});

test("folders: home null, absent, empty or not a string names no folder ~", () => {
  const agents = [local("t1", "/home/x")];
  for (const home of [null, undefined, "", 42])
    assert.deepEqual(tree(agents, { home }), [
      ["heading", 0, "x", "dir:|/home/x"],
      ["agent", 1, "", "t1"],
    ]);
});

test("folders: folders and home are normalised: trailing /, repeated / and . segments; .. is left as given", () => {
  const agents = [local("t1", "/home/x//notes/./a/"), local("t2", "/home/x/notes/b/."), local("t3", "/home/x/")];
  assert.deepEqual(tree(agents, { home: "/home//x/" }), [
    ["heading", 0, "~", "dir:|/home/x"],
    ["agent", 1, "", "t3"],
    ["heading", 1, "notes", "dir:|/home/x/notes"],
    ["heading", 2, "a", "dir:|/home/x/notes/a"],
    ["agent", 3, "", "t1"],
    ["heading", 2, "b", "dir:|/home/x/notes/b"],
    ["agent", 3, "", "t2"],
  ]);
  assert.deepEqual(tree([local("t1", "/w/../r")]), [
    ["heading", 0, "r", "dir:|/w/../r"],
    ["agent", 1, "", "t1"],
  ]);
});

test("folders: every folder heading is a heading line with no mark or target, keyed dir:|<path>, each folder once", () => {
  const { lines } = buildTree({ agents: [local("t1", "/w/a"), local("t2", "/w/a"), local("t3", "/w/b")], home: HOME });
  const headings = lines.filter((l) => l.kind === "heading");
  assert.deepEqual(headings, [
    { key: "dir:|/w", kind: "heading", parts: ["w"], depth: 0, mark: "none", target: null, folded: false },
    { key: "dir:|/w/a", kind: "heading", parts: ["a"], depth: 1, mark: "none", target: null, folded: false },
    { key: "dir:|/w/b", kind: "heading", parts: ["b"], depth: 1, mark: "none", target: null, folded: false },
  ]);
});

test("folders: sections in order repositories, folders, plain lines; remote and folderless agents stay plain", () => {
  const agents = [
    local("m2/t1", "/home/x/notes", { machine: "m2", tabName: "remote" }),
    local("t2", "/home/x/notes", { tabName: "notes" }),
    local("t3", null, { tabName: "nofolder" }),
    local("t4", "/w/r", { tabName: "git" }),
  ];
  const repos = new Map([["|/w/r", facts("/w/r/.git", "/w/r", "main")]]);
  assert.deepEqual(tree(agents, { repos }), [
    ["heading", 0, "r", "repo:/w/r/.git"],
    ["heading", 1, "main", "wt:/w/r"],
    ["agent", 2, "git", "t4"],
    ["heading", 0, "notes", "dir:|/home/x/notes"],
    ["agent", 1, "notes", "t2"],
    ["agent", 0, "nofolder", "t3"],
    ["agent", 0, "remote", "m2/t1"],
  ]);
});

test("folders: order lists the selectable agents in line order, folder agents depth-first", () => {
  const agents = [local("t1", "/w/b"), local("t2", null), local("t3", "/w/a/deep"), local("t4", "/w/b"), local("t5", "/w")];
  const { lines, order } = buildTree({ agents, home: HOME });
  assert.deepEqual(
    order,
    lines.filter((l) => l.kind === "agent").map((l) => l.target.address),
  );
  assert.deepEqual(order, ["t5", "t3", "t1", "t4", "t2"]);
});

// U3 (FR3.9, FR12.3, NFR7): these fall out of U2's lookup and the folder rule above; no rule of their own.
test("submodule: an agent whose common dir is /r/.git/modules/lib groups under its own repository lib", () => {
  const repos = new Map([
    ["|/r", facts("/r/.git", "/r", "main")],
    ["|/r/lib", facts("/r/.git/modules/lib", "/r/lib", null, "a1b2c3d")],
  ]);
  assert.deepEqual(tree([local("t1", "/r"), local("t2", "/r/lib")], { repos }), [
    ["heading", 0, "lib", "repo:/r/.git/modules/lib"],
    ["heading", 1, "lib", "wt:/r/lib"],
    ["agent", 2, "", "t2"],
    ["heading", 0, "r", "repo:/r/.git"],
    ["heading", 1, "main", "wt:/r"],
    ["agent", 2, "", "t1"],
  ]);
});

test("bare repository: rev-parse --show-toplevel fails there, so its agent goes under its folder r.git", async () => {
  const bare = { code: 128, stdout: "", stderr: "fatal: this operation must be run in a work tree" };
  const { exec } = gitStub({ [JSON.stringify(TOP)]: bare });
  const agents = [local("t1", "/srv/r.git")];
  const cache = await lookedUp(exec, agents);
  assert.equal(cache.get("|/srv/r.git").state, "failed");
  assert.deepEqual(tree(agents, { repos: cache }), [
    ["heading", 0, "r.git", "dir:|/srv/r.git"],
    ["agent", 1, "", "t1"],
  ]);
});

test("failed and pending lookups with no earlier facts go under their folders, beside a folder never looked up", () => {
  const agents = [local("t1", "/w/failed"), local("t2", "/w/pending"), local("t3", "/w/new")];
  const repos = new Map([
    ["|/w/failed", { state: "failed", token: 1, at: 0, reason: "git rev-parse exited 128" }],
    ["|/w/pending", { state: "pending", token: 1, at: 0 }],
  ]);
  assert.deepEqual(tree(agents, { repos }), [
    ["heading", 0, "w", "dir:|/w"],
    ["heading", 1, "failed", "dir:|/w/failed"],
    ["agent", 2, "", "t1"],
    ["heading", 1, "new", "dir:|/w/new"],
    ["agent", 2, "", "t3"],
    ["heading", 1, "pending", "dir:|/w/pending"],
    ["agent", 2, "", "t2"],
  ]);
});

test("startup: with every lookup pending each local agent sits under its own folder's heading", () => {
  const agents = [local("t1", "/home/x/a"), local("t2", "/home/x"), local("t3", "/srv/b"), local("t4", null)];
  let cache = new Map();
  for (const key of dueLookups(agents, cache, 0)) cache = lookupStep(cache, { type: "start", key, now: 0 });
  assert.equal(pendingCount(cache), 3);
  const { lines } = buildTree({ agents, repos: cache, home: HOME });
  for (const a of agents.filter((x) => x.folder !== null)) {
    const i = lines.findIndex((l) => l.target?.address === a.address);
    const above = lines.slice(0, i).findLast((l) => l.depth === lines[i].depth - 1);
    assert.equal(above.key, `dir:|${a.folder}`, a.address);
  }
  assert.deepEqual([lines.at(-1).depth, lines.at(-1).target.address], [0, "t4"], "the folderless agent stays a plain line");
});

test("startup: the same agent moves from its folder (empty cache) to its repository (facts), nothing else changes", () => {
  const agents = [local("t1", "/w/r", { tabName: "one" })];
  const before = buildTree({ agents, repos: new Map(), home: HOME });
  const after = buildTree({ agents, repos: new Map([["|/w/r", facts("/w/r/.git", "/w/r", "main")]]), home: HOME });
  assert.deepEqual(shape(before.lines), [
    ["heading", 0, "r", "dir:|/w/r"],
    ["agent", 1, "one", "t1"],
  ]);
  assert.deepEqual(shape(after.lines), [
    ["heading", 0, "r", "repo:/w/r/.git"],
    ["heading", 1, "main", "wt:/w/r"],
    ["agent", 2, "one", "t1"],
  ]);
  const agentLine = (lines) => lines.find((l) => l.kind === "agent");
  assert.deepEqual({ ...agentLine(before.lines), depth: 2 }, agentLine(after.lines));
  assert.deepEqual(before.order, after.order);
});

// U4 (FR7.1): headings alphabetical at each level (case-insensitive, then code point, then key); agents most urgent
// first (blocked, done, working, idle, any other state), then by name, then by address. Sections stay as U3 set them.
test("sort: repositories by label, case-insensitive, whatever order their agents came in", () => {
  const agents = [local("t1", "/w/zed"), local("t2", "/w/Beta"), local("t3", "/w/alpha")];
  const repos = new Map(agents.map((a) => [`|${a.folder}`, facts(`${a.folder}/.git`, a.folder, "main")]));
  assert.deepEqual(
    tree(agents, { repos }).filter((l) => l[1] === 0),
    [
      ["heading", 0, "alpha", "repo:/w/alpha/.git"],
      ["heading", 0, "Beta", "repo:/w/Beta/.git"],
      ["heading", 0, "zed", "repo:/w/zed/.git"],
    ],
  );
});

// #56: a detached worktree is labelled by its folder name, so equal labels are two detached folders of one name.
test("sort: worktrees by label; equal labels (two detached in folders of one name) by their key", () => {
  const agents = [local("t1", "/w/r-z"), local("t2", "/w/r"), local("t3", "/w/b/wt"), local("t4", "/w/a/wt")];
  const repos = new Map([
    ["|/w/r-z", facts("/w/r/.git", "/w/r-z", "zz")],
    ["|/w/r", facts("/w/r/.git", "/w/r", "main")],
    ["|/w/b/wt", facts("/w/r/.git", "/w/b/wt", null, "a1b2c3d")],
    ["|/w/a/wt", facts("/w/r/.git", "/w/a/wt", null, "a1b2c3d")],
  ]);
  assert.deepEqual(
    tree(agents, { repos }).filter((l) => l[1] === 1),
    [
      ["heading", 1, "main", "wt:/w/r"],
      ["heading", 1, "wt", "wt:/w/a/wt"],
      ["heading", 1, "wt", "wt:/w/b/wt"],
      ["heading", 1, "zz", "wt:/w/r-z"],
    ],
  );
});

test("sort: folder sub-folders by name, case-insensitive then code point; a folder's own agents stay before them", () => {
  const agents = [local("t1", "/w/b"), local("t2", "/w/B"), local("t3", "/w/a"), local("t4", "/w")];
  assert.deepEqual(tree(agents), [
    ["heading", 0, "w", "dir:|/w"],
    ["agent", 1, "", "t4"],
    ["heading", 1, "a", "dir:|/w/a"],
    ["agent", 2, "", "t3"],
    ["heading", 1, "B", "dir:|/w/B"],
    ["agent", 2, "", "t2"],
    ["heading", 1, "b", "dir:|/w/b"],
    ["agent", 2, "", "t1"],
  ]);
});

const URGENCY = [
  local("t1", "/w", { state: "idle", tabName: "a" }),
  local("t2", "/w", { state: "later-state", tabName: "a" }),
  local("t3", "/w", { state: "working", tabName: "a" }),
  local("t4", "/w", { state: "done", tabName: "a" }),
  local("t5", "/w", { state: "blocked", tabName: "a" }),
];

test("sort: agents blocked, done, working, idle, then any other state, under a folder heading", () => {
  assert.deepEqual(buildTree({ agents: URGENCY }).order, ["t5", "t4", "t3", "t1", "t2"]);
});

test("sort: same state by name (case-insensitive, then code point), then by address; under a worktree and as plain lines", () => {
  const same = [
    local("t9", "/w/r", { tabName: "b" }),
    local("t2", "/w/r", { tabName: "B" }),
    local("t8", "/w/r", { tabName: "a" }),
    local("t1", "/w/r", { tabName: "b" }),
  ];
  const repos = new Map([["|/w/r", facts("/w/r/.git", "/w/r", "main")]]);
  assert.deepEqual(buildTree({ agents: same, repos }).order, ["t8", "t2", "t1", "t9"]);
  const plain = same.map((a) => ({ ...a, folder: null }));
  assert.deepEqual(buildTree({ agents: plain }).order, ["t8", "t2", "t1", "t9"]);
  assert.deepEqual(buildTree({ agents: URGENCY.map((a) => ({ ...a, folder: null })) }).order, ["t5", "t4", "t3", "t1", "t2"]);
});

test("sort: all lookups pending still lists every agent once, sorted, and order follows the sorted lines", () => {
  const agents = [
    local("t1", "/w/b", { state: "idle" }),
    local("t2", "/w/a", { state: "idle" }),
    local("t3", "/w/b", { state: "blocked" }),
    local("t4", null, { state: "idle" }),
  ];
  const repos = new Map(["|/w/a", "|/w/b"].map((k) => [k, { state: "pending", token: 1, at: 0 }]));
  const { lines, order } = buildTree({ agents, repos });
  assert.deepEqual(shape(lines), [
    ["heading", 0, "w", "dir:|/w"],
    ["heading", 1, "a", "dir:|/w/a"],
    ["agent", 2, "", "t2"],
    ["heading", 1, "b", "dir:|/w/b"],
    ["agent", 2, "", "t3"],
    ["agent", 2, "", "t1"],
    ["agent", 0, "", "t4"],
  ]);
  assert.deepEqual(order, ["t2", "t3", "t1", "t4"]);
  eachOnce(lines, agents);
});

// U4 (FR7.2, FR7.3, CT6): folds stored as {<headingKey>: true}, the order sent to Herdr, a heading click.
test("readFolds: a stored JSON object keeps its folded keys; bad JSON, a non-object or nothing is no folds", () => {
  assert.deepEqual(readFolds('{"dir:|/w":true,"repo:/r/.git":true}'), { "dir:|/w": true, "repo:/r/.git": true });
  assert.deepEqual(readFolds('{"dir:|/w":true,"x":false,"y":"yes"}'), { "dir:|/w": true }, "only true values are folds");
  for (const text of ["{", "[1,2]", '"text"', "null", "42", null, undefined, ""]) assert.deepEqual(readFolds(text), {}, String(text));
});

test("toggleFold: adds a key not folded, removes a folded one, and never changes the object given", () => {
  const none = {};
  const one = toggleFold(none, "dir:|/w");
  assert.deepEqual(one, { "dir:|/w": true });
  assert.deepEqual(none, {});
  const two = toggleFold(one, "wt:/r");
  assert.deepEqual(Object.keys(two), ["dir:|/w", "wt:/r"]);
  assert.deepEqual(toggleFold(two, "dir:|/w"), { "wt:/r": true });
  assert.deepEqual(two, { "dir:|/w": true, "wt:/r": true });
  assert.deepEqual(toggleFold(null, "k"), { k: true }, "no folds is an empty object");
});

test("capFolds: keeps the last 500 keys in insertion order (500 by default); fewer are kept as they are", () => {
  const many = Object.fromEntries(Array.from({ length: 503 }, (_, i) => [`k${i}`, true]));
  const capped = capFolds(many);
  assert.equal(Object.keys(capped).length, 500);
  assert.equal(Object.keys(capped)[0], "k3");
  assert.equal(Object.keys(capped).at(-1), "k502");
  assert.equal(Object.keys(many).length, 503, "the object given is left alone");
  assert.deepEqual(capFolds({ a: true, b: true, c: true }, 2), { b: true, c: true });
  assert.deepEqual(capFolds({ a: true }, 2), { a: true });
  assert.deepEqual(capFolds(undefined), {});
});

test("orderChanged: true for a first order, a different length or a different address at any place", () => {
  assert.equal(orderChanged(null, []), true);
  assert.equal(orderChanged(["t1", "t2"], ["t1", "t2"]), false);
  assert.equal(orderChanged(["t1", "t2"], ["t2", "t1"]), true);
  assert.equal(orderChanged(["t1"], ["t1", "t2"]), true);
  assert.equal(orderChanged([], []), false);
});

test("publishOrder: Herdr's setAgentOrder first, then the tree-side.order probe, then tree-side.tops (r2 U2, D8)", () => {
  const calls = [];
  const tops = [{ address: "t2", top: "t2" }];
  const out = publishOrder(
    ["t2", "t1"],
    {
      setAgentOrder: (o) => calls.push(["setAgentOrder", o]),
      setShared: (k, v) => calls.push(["setShared", k, v]),
    },
    tops,
  );
  assert.deepEqual(calls, [
    ["setAgentOrder", ["t2", "t1"]],
    ["setShared", "tree-side.order", ["t2", "t1"]],
    ["setShared", "tree-side.tops", tops],
  ]);
  assert.deepEqual(out, { kind: "published", order: ["t2", "t1"], tops });
});

test("publishOrder: without setAgentOrder nothing is written (the probe never goes alone); a bad order or tops is an error", () => {
  const calls = [];
  const setShared = (k, v) => calls.push([k, v]);
  const setAgentOrder = () => calls.push("x");
  assert.equal(publishOrder(["t1"], { setShared }, []).kind, "error");
  assert.equal(publishOrder(["t1"], {}, []).kind, "error");
  assert.equal(publishOrder("t1", { setAgentOrder, setShared }, []).kind, "error");
  assert.equal(publishOrder(["t1"], { setAgentOrder, setShared }).kind, "error", "D8: order and tops both, or neither");
  assert.equal(publishOrder(["t1"], { setAgentOrder, setShared }, "t1").kind, "error");
  assert.deepEqual(calls, []);
});

test("clickAction: a heading line folds or unfolds its key; an agent line still runs its command", () => {
  const { lines } = buildTree({ agents: [local("t1", "/w/r")] });
  assert.deepEqual(clickAction(lines[0]), { command: null, fold: "dir:|/w/r" });
  assert.deepEqual(clickAction(lines[1]), { command: "agent.focus", args: { terminal: "t1" } });
  assert.equal(clickAction({ kind: "heading", key: "" }).kind, "error", "a heading with no key");
});

// U4 (FR7.2): a folded heading hides every line below it until the next line at its depth or less.
const FOLD_AGENTS = [
  local("t1", "/w/r", { tabName: "in-git" }),
  local("t2", "/w/a", { tabName: "a1" }),
  local("t3", "/w/a/deep", { tabName: "a2" }),
  local("t4", "/w/b", { tabName: "b1" }),
  local("t5", null, { tabName: "plain" }),
];
const FOLD_REPOS = new Map([["|/w/r", facts("/w/r/.git", "/w/r", "main")]]);
const folded = (folds) => buildTree({ agents: FOLD_AGENTS, repos: FOLD_REPOS, folds });

test("folds: a folded heading is marked folded and hides the lines under it; the next line at its depth stays", () => {
  const { lines } = folded({ "dir:|/w/a": true });
  assert.deepEqual(
    lines.map((l) => [l.kind, l.depth, l.parts[0], l.folded]),
    [
      ["heading", 0, "r", false],
      ["heading", 1, "main", false],
      ["agent", 2, "in-git", undefined],
      ["heading", 0, "w", false],
      ["heading", 1, "a", true],
      ["heading", 1, "b", false],
      ["agent", 2, "b1", undefined],
      ["agent", 0, "plain", undefined],
    ],
  );
});

test("folds: a folded top heading hides its whole block, nested folds included; unfolded siblings keep their children", () => {
  const { lines } = folded({ "dir:|/w": true, "dir:|/w/a": true, "repo:/w/r/.git": true });
  assert.deepEqual(shape(lines), [
    ["heading", 0, "r", "repo:/w/r/.git"],
    ["heading", 0, "w", "dir:|/w"],
    ["agent", 0, "plain", "t5"],
  ]);
  assert.deepEqual(shape(folded({ "wt:/w/r": true }).lines).slice(0, 3), [
    ["heading", 0, "r", "repo:/w/r/.git"],
    ["heading", 1, "main", "wt:/w/r"],
    ["heading", 0, "w", "dir:|/w"],
  ]);
});

test("folds: nothing stored, not an object, or keys no heading has: every heading unfolded, every line shown", () => {
  const all = shape(folded(undefined).lines);
  assert.equal(all.length, 11);
  for (const f of [{}, null, "x", ["dir:|/w"], { "dir:|/gone": true }, { "dir:|/w": false }]) {
    const { lines } = folded(f);
    assert.deepEqual(shape(lines), all, JSON.stringify(f));
    assert.ok(lines.filter((l) => l.kind === "heading").every((l) => l.folded === false));
  }
});

// Q88 = A (operator): a fold only hides lines; agent keys still reach every agent.
test("folds (Q88 A): agents under a folded heading stay in order, in the sorted line order", () => {
  const open = folded({});
  const shut = folded({ "dir:|/w": true, "repo:/w/r/.git": true });
  assert.deepEqual(open.order, ["t1", "t2", "t3", "t4", "t5"]);
  assert.deepEqual(shut.order, open.order);
  assert.ok(!shut.lines.some((l) => l.target?.address === "t2"), "the line is hidden");
});

test("folds: the No agents line has no fold; the input folds object is left alone", () => {
  const f = { "dir:|/w": true };
  assert.deepEqual(buildTree({ agents: [], folds: f }), { lines: [EMPTY], order: [], tops: [] });
  folded(f);
  assert.deepEqual(f, { "dir:|/w": true });
});

test("clickAction: the No agents line is still an error outcome, never a fold", () => {
  const [line] = buildTree({ agents: [] }).lines;
  assert.equal(clickAction(line).kind, "error");
  assert.equal(clickAction(line).fold, undefined);
});

// ---------- U5: CAO teams, one row per agent, context left ----------
// CAO terminals as terminals() gives them: labels decide (cao.session, cao.terminal_id), on cao-local by default. The
// CAO terminal id is T<id> unless given (a cao.window equal to it would not be a name), the address cao-local/<id>.
const caoRaw = (id, over = {}) => {
  const {
    session = "cao-A",
    profile,
    caller,
    window,
    state = "idle",
    turn = 0,
    created = 0,
    address = `cao-local/${id}`,
    tid = `T${id}`,
  } = over;
  const labels = { "cao.session": session, "cao.terminal_id": tid };
  if (profile !== undefined) labels["cao.profile"] = profile;
  if (caller !== undefined) labels["cao.caller"] = caller;
  if (window !== undefined) labels["cao.window"] = window;
  return { address, status: state, turn, created_ms: created, labels, parent: null };
};
const team = (...raws) => caoInput(raws, {});
const sup = (id = "s", over = {}) => caoRaw(id, { profile: "supervisor", window: id, ...over });
const wrk = (id, caller, over = {}) => caoRaw(id, { profile: "developer", window: id, caller: `T${caller}`, ...over });
const caoTree = (caoTerms, more = {}) => buildTree({ agents: [], caoTerms, ...more });

test("caoInput: a terminals() record with cao.session and cao.terminal_id is a CAO term, with a pane or without; others are not", () => {
  const terms = caoInput(
    [
      caoRaw("s"),
      { address: "t9", labels: { "cao.session": "cao-A" } },
      { address: "t8", labels: { "cao.session": "", "cao.terminal_id": "x" } },
      { address: "t7", labels: {} },
    ],
    undefined,
  );
  assert.deepEqual(
    terms.map((t) => [t.address, t.session, t.id]),
    [["cao-local/s", "cao-A", "Ts"]],
  );
});

test("caoInput (Q93 A): caowin.cache fills a term's profile and caller when it has no cao.profile label", () => {
  const raw = [sup(), caoRaw("w1"), caoRaw("w2", { profile: "reviewer", caller: "Ts" })];
  const cache = {
    Tw1: { state: "ok", agent_profile: "developer", caller_id: "Ts" },
    Tw2: { state: "ok", agent_profile: "x", caller_id: "Tw1" },
  };
  const terms = caoInput(raw, cache);
  assert.deepEqual(
    terms.map((t) => [t.id, t.profile, t.caller]),
    [
      ["Ts", "supervisor", undefined],
      ["Tw1", "developer", "Ts"],
      ["Tw2", "reviewer", "Ts"],
    ],
  );
  const { lines } = caoTree(terms);
  assert.deepEqual(shape(lines).slice(1), [
    ["agent", 1, "s", "cao-local/s"],
    ["agent", 2, "developer", "cao-local/w1"],
    ["agent", 2, "reviewer", "cao-local/w2"],
  ]);
  assert.equal(raw[1].labels["cao.profile"], undefined, "the records given are left alone");
});

test("normalEntries (TC5.17): entries at a CAO term's address are dropped, so tree-side looks up git only for normal agents", () => {
  const terms = team(caoRaw("t2", { address: "cao-local/t2" }), caoRaw("t2b", { address: "t2" }));
  const entries = [local("cao-local/t2", "/r-feat", { machine: "cao-local" }), local("t2", "/r-feat"), local("t7", "/r")];
  const normal = normalEntries(entries, terms);
  assert.deepEqual(
    normal.map((e) => e.address),
    ["t7"],
  );
  assert.deepEqual(dueLookups(normal, new Map(), 0), ["|/r"]);
  assert.deepEqual(normalEntries(entries, undefined), entries);
  assert.deepEqual(normalEntries(undefined, terms), []);
});

test("buildTree (TC5.1, TC5.2, TC5.4): one heading per CAO session, the supervisor at d1, its workers at d2, a worker's worker at d3", () => {
  const { lines, order } = caoTree(team(sup(), wrk("w1", "s"), wrk("w2", "s"), wrk("w3", "w1")));
  assert.deepEqual(shape(lines), [
    ["heading", 0, "cao-A", "cao:cao-A"],
    ["agent", 1, "s", "cao-local/s"],
    ["agent", 2, "w1", "cao-local/w1"],
    ["agent", 3, "w3", "cao-local/w3"],
    ["agent", 2, "w2", "cao-local/w2"],
  ]);
  assert.deepEqual(order, [], "no CAO agent has a pane here");
  assert.equal(lines[1].isCao, true);
  assert.equal(lines[1].mark, markOf("idle"));
  assert.deepEqual(lines[1].target, { address: "cao-local/s", hasPane: false });
});

test("buildTree (TC5.3): workers most urgent first under the supervisor", () => {
  const terms = team(
    sup(),
    wrk("a", "s", { state: "idle" }),
    wrk("z", "s", { state: "blocked" }),
    wrk("m", "s", { state: "working" }),
    wrk("b", "s", { state: "done" }),
  );
  assert.deepEqual(
    caoTree(terms).lines.map((l) => l.parts[0]),
    ["cao-A", "s", "z", "b", "m", "a"],
  );
});

test("buildTree (TC5.5, TC5.6, TC5.8, FR5.3): a CAO worker with a pane is one line in its CAO session, never under a repository", () => {
  const repos = new Map([
    ["cao-local|/r-feat", facts("/r/.git", "/r-feat", "feat-x")],
    ["|/r-feat", facts("/r/.git", "/r-feat", "feat-x")],
    ["|/r", facts("/r/.git", "/r", "main")],
  ]);
  for (const address of ["cao-local/t2", "t2"]) {
    const terms = team(sup(), wrk("t2", "s", { address }));
    const agents = [
      local(address, "/r-feat", { machine: address.includes("/") ? "cao-local" : null }),
      local("t7", "/r", { tabName: "n" }),
    ];
    const { lines, order } = buildTree({ agents, caoTerms: terms, repos });
    assert.deepEqual(shape(lines), [
      ["heading", 0, "r", "repo:/r/.git"],
      ["heading", 1, "main", "wt:/r"],
      ["agent", 2, "n", "t7"],
      ["heading", 0, "cao-A", "cao:cao-A"],
      ["agent", 1, "s", "cao-local/s"],
      ["agent", 2, "t2", address],
    ]);
    assert.deepEqual(order, ["t7", address], "the CAO agent with a pane once; the supervisor with no pane not");
  }
});

test("buildTree (TC5.9, TC5.10, TC5.25): CAO names by agentName; name order, digits kept", () => {
  const terms = caoInput(
    [
      caoRaw("s", { profile: "supervisor", window: "conductor-1" }),
      caoRaw("a1", { caller: "Ts", profile: "zz", window: "a1b2c3d4e5", tid: "a1b2c3d4e5" }),
      caoRaw("f0", { caller: "Ts", tid: "f0f0f0f0f0" }),
      caoRaw("r1", { caller: "Ts", profile: "reviewer2" }),
      caoRaw("x1", { caller: "Ts", profile: "p", window: "zed" }),
      caoRaw("x2", { caller: "Ts", profile: "p", window: "amy" }),
      caoRaw("c3", { caller: "Ts", profile: "p", window: "42" }),
    ],
    { Tr1: { state: "ok", agent_profile: "nope", caller_id: "Ts" }, f0f0f0f0f0: { state: "failed", at: 0 } },
  );
  assert.deepEqual(
    caoTree(terms).lines.map((l) => l.parts[0]),
    ["cao-A", "conductor-1", "42", "amy", "f0f0f0f0", "reviewer2", "zed", "zz"],
  );
  const cached = caoInput([sup(), caoRaw("w9")], { Tw9: { state: "ok", agent_profile: "reviewer", caller_id: null } });
  assert.deepEqual(
    caoTree(cached).lines.map((l) => l.parts[0]),
    ["cao-A", "s", "reviewer"],
  );
});

test("buildTree (TC5.11): CAO lines carry contextPercent from context, null when unknown; normal lines have no such field", () => {
  const context = new Map([
    ["cao-local/s", 42],
    ["cao-local/w2", 0],
  ]);
  const { lines } = buildTree({ agents: [local("t7", null)], caoTerms: team(sup(), wrk("w1", "s"), wrk("w2", "s")), context });
  const pct = Object.fromEntries(lines.filter((l) => l.kind === "agent").map((l) => [l.target.address, l.contextPercent]));
  assert.deepEqual(pct, { "cao-local/s": 42, "cao-local/w1": null, "cao-local/w2": 0, t7: undefined });
  assert.ok(!("contextPercent" in lines.find((l) => l.target?.address === "t7")));
  assert.equal(caoTree(team(sup()), { context: "bad" }).lines[1].contextPercent, null);
});

test("buildTree (TC5.14, TC5.15): CAO terms alone give no No agents line; CAO sessions after repositories and folders, before plain lines", () => {
  assert.equal(caoTree(team(sup())).lines.filter((l) => l.kind === "empty").length, 0);
  const repos = new Map([["|/w/r", facts("/w/r/.git", "/w/r", "main")]]);
  const agents = [
    local("t1", "/w/r", { tabName: "a" }),
    local("t2", "/x/f", { tabName: "b" }),
    local("m2/t3", null, { machine: "m2", tabName: "c" }),
  ];
  const caoTerms = team(sup("s1", { session: "cao-b" }), sup("s2", { session: "cao-a" }));
  assert.deepEqual(
    buildTree({ agents, caoTerms, repos })
      .lines.filter((l) => l.depth === 0)
      .map((l) => l.key),
    ["repo:/w/r/.git", "dir:|/x/f", "cao:cao-a", "cao:cao-b", "agent:m2/t3"],
  );
});

test("buildTree (TC5.16): a folded CAO session heading hides its team; its agents with a pane stay in order", () => {
  const terms = team(sup(), wrk("w1", "s"));
  const { lines, order } = buildTree({
    agents: [local("cao-local/w1", null, { machine: "cao-local" })],
    caoTerms: terms,
    folds: { "cao:cao-A": true },
  });
  assert.deepEqual(shape(lines), [["heading", 0, "cao-A", "cao:cao-A"]]);
  assert.equal(lines[0].folded, true);
  assert.deepEqual(order, ["cao-local/w1"]);
});

test("buildTree (TC5.18, Q92 A): the supervisor first, then every other top-level agent by urgency, memory_manager and orphans shown", () => {
  const terms = team(
    sup("s", { state: "idle" }),
    caoRaw("t", { profile: "developer", window: "t", state: "blocked" }),
    caoRaw("mm", { profile: "memory_manager", window: "mm", state: "working" }),
    wrk("o", "gone", { state: "done" }),
    wrk("w1", "s"),
    wrk("w2", "t"),
  );
  assert.deepEqual(
    shape(caoTree(terms).lines).map(([, d, n]) => `${d}${n}`),
    ["0cao-A", "1s", "2w1", "1t", "2w2", "1o", "1mm"],
  );
});

test("buildTree (TC5.19): no talkable agent: classify's best guess (the oldest) is the supervisor", () => {
  const terms = team(caoRaw("mm", { profile: "memory_manager", window: "mm", created: 1 }), wrk("w", "mm", { created: 2 }));
  assert.deepEqual(
    shape(caoTree(terms).lines).map(([, d, n]) => `${d}${n}`),
    ["0cao-A", "1mm", "2w"],
  );
});

test("buildTree (Q94 A): a best guess with a listed caller stays under it; the top of its team goes first", () => {
  const terms = team(
    caoRaw("mm", { profile: "memory_manager", window: "mm", created: 2 }),
    wrk("w", "mm", { created: 1 }),
    caoRaw("r", { profile: "memory_manager", window: "r", created: 3, state: "blocked" }),
  );
  assert.deepEqual(
    shape(caoTree(terms).lines).map(([, d, n]) => `${d}${n}`),
    ["0cao-A", "1mm", "2w", "1r"],
  );
});

test("buildTree (TC5.22, N-S1): two talkable agents: the first line is classify's pick for that input order, as in cao", () => {
  const s = sup("s");
  const t = sup("t");
  assert.equal(caoTree(team(s, t)).lines[1].parts[0], "s");
  assert.equal(caoTree(team(t, s)).lines[1].parts[0], "t");
});

test("buildTree (TC5.23): a caller cycle is cut at its oldest member; each agent drawn once", () => {
  const terms = team(sup("s"), wrk("a", "b", { created: 1 }), wrk("b", "a", { created: 2 }));
  const { lines } = caoTree(terms);
  assert.deepEqual(
    shape(lines).map(([, d, n]) => `${d}${n}`),
    ["0cao-A", "1s", "1a", "2b"],
  );
});

test("buildTree (TC5.24): two CAO sessions with one name are one heading and one team", () => {
  const terms = team(sup("s1"), sup("s2"), wrk("w", "s2"));
  assert.deepEqual(
    shape(caoTree(terms).lines).map(([, d, n]) => `${d}${n}`),
    ["0cao-A", "1s1", "1s2", "2w"],
  );
});

// W3: one hc read per finished turn (probe P1: Herdr's turn goes up by 1 when a stand-in leaves working).
const rec = (state, key, over = {}) => ({ state, key, token: 1, at: 0, percent: null, ...over });

test("dueReads (TC5.12): finished agents whose turn has no read yet; pending reads count against the cap of 4", () => {
  const terms = team(
    wrk("s", "x", { state: "done", turn: 3 }),
    wrk("w1", "x", { state: "working", turn: 4 }),
    wrk("w2", "x", { state: "idle", turn: 0 }),
    wrk("w3", "x", { state: "done", turn: 2 }),
    wrk("w4", "x", { state: "idle", turn: 1 }),
    wrk("w5", "x", { state: "done", turn: 2 }),
  );
  const reads = new Map([
    ["cao-local/s", rec("done", 2)],
    ["cao-local/w3", rec("pending", 2)],
    ["cao-local/w5", rec("done", 2, { percent: 9 })],
  ]);
  assert.deepEqual(dueReads(terms, reads), [
    { address: "cao-local/s", key: 3 },
    { address: "cao-local/w4", key: 1 },
  ]);
  const many = team(...["a", "b", "c", "d", "e"].map((id) => wrk(id, "x", { state: "done", turn: 1 })));
  assert.equal(MAX_READS, 4);
  assert.equal(dueReads(many, new Map()).length, 4);
  assert.equal(dueReads(many, new Map([["z", rec("pending", 1)]])).length, 3);
  assert.deepEqual(dueReads(undefined, undefined), []);
});

test("readStep (TC5.13): start keeps the last percent; failure and expiry keep it; a matchless read clears it; late answers dropped", () => {
  const a = "cao-local/w1";
  const step = (reads, ...events) => events.reduce(readStep, reads);
  const empty = new Map();
  let r = step(empty, { type: "start", address: a, key: 1, now: 0 });
  assert.equal(empty.size, 0, "the map given is left alone");
  assert.deepEqual(r.get(a), { state: "pending", key: 1, token: 1, at: 0, percent: null });
  r = step(r, { type: "done", address: a, token: 1, ok: true, percent: 37 });
  assert.deepEqual(r.get(a), { state: "done", key: 1, token: 1, at: 0, percent: 37 });
  r = step(r, { type: "start", address: a, key: 2, now: 10 });
  assert.equal(r.get(a).percent, 37);
  r = step(r, { type: "done", address: a, token: 2, ok: false });
  assert.deepEqual([r.get(a).state, r.get(a).percent], ["done", 37]);
  r = step(r, { type: "start", address: a, key: 3, now: 100 }, { type: "expire", now: 100 + READ_TTL_MS - 1 });
  assert.equal(r.get(a).state, "pending");
  r = step(r, { type: "expire", now: 100 + READ_TTL_MS });
  assert.deepEqual([r.get(a).state, r.get(a).percent], ["done", 37]);
  r = step(r, { type: "start", address: a, key: 4, now: 200 }, { type: "done", address: a, token: 4, ok: true, percent: null });
  assert.equal(r.get(a).percent, null);
  const before = r;
  assert.equal(step(r, { type: "done", address: a, token: 2, ok: true, percent: 5 }), before, "a late answer changes nothing");
  assert.equal(step(r, { type: "done", address: "nobody", token: 1, ok: true, percent: 5 }), before);
  r = step(r, { type: "prune", addresses: ["other"] });
  assert.equal(r.has(a), false);
  assert.equal(step(r, { type: "what" }), r);
  assert.equal(readStep(undefined, { type: "start", address: a, key: 1, now: 0 }).get(a).state, "pending");
});

test("contextLeft (Q95): the context left from Claude Code's three texts", () => {
  assert.equal(contextLeft("x\n37% until auto-compact\n"), 37);
  assert.equal(contextLeft("  70% context used "), 30);
  assert.equal(contextLeft("auto-compact next"), 0);
  assert.equal(contextLeft("0% until auto-compact"), 0);
  assert.equal(contextLeft("100% context used"), 0);
});

test("contextLeft: the last text on the screen wins; none, not text, or out of range gives null (FR6.4)", () => {
  assert.equal(contextLeft("80% until auto-compact\n...\n37% until auto-compact"), 37);
  assert.equal(contextLeft("auto-compact next\n12% until auto-compact"), 12);
  assert.equal(contextLeft("40% until auto-compact\n90% context used"), 10);
  assert.equal(contextLeft("12% until auto-compact\nauto-compact next"), 0);
  assert.equal(contextLeft("nothing here"), null);
  assert.equal(contextLeft(""), null);
  assert.equal(contextLeft(undefined), null);
  assert.equal(contextLeft("137% until auto-compact"), null);
  assert.equal(contextLeft("101% context used"), null);
  assert.equal(contextLeft("50% until auto-compact\n137% until auto-compact"), null, "the last one counts, even out of range");
});

// ---------- U9: sub-agents under their starter, the helpers line ----------
// A terminals() record a starter made with `hc run --parent` (probe P1): named or not; a state in status (word) and
// report ({app, state}) when it reports one (probe P2), null for both when it does not.
const subRec = (address, parent, over = {}) => ({
  address,
  parent,
  cwd: "/f",
  name: address,
  status: "idle",
  report: null,
  program: { name: "stand-in" },
  labels: {},
  ...over,
});
const named = (address, space = address, over = {}) => agent(address, { space_name: space, ...over });
// What tree-side does each render (W1, NFR7.4): sub entries, the shown addresses, one placement, then buildTree.
function subWorld({ agents = [], raw = [], ...more }) {
  const entries = toAgentEntries(agents, raw);
  const terms = caoInput(raw, {});
  const subs = toSubAgentEntries(raw, agents);
  const subAddrs = new Set(subs.map((s) => s.address));
  const normal = normalEntries(
    entries.filter((e) => !subAddrs.has(e.address)),
    terms,
  );
  const shown = new Set([...normal, ...terms].map((e) => e.address));
  const placement = placeSubAgents(normalEntries(subs, terms), shown);
  return { ...buildTree({ agents: entries, caoTerms: terms, subAgents: placement, ...more }), placement, normal };
}
const helpersOf = (lines, starter) => lines.find((l) => l.key === `helpers:${starter}`);
const noHidden = (lines) =>
  assert.ok(
    lines.every((l) => !("hidden" in l)),
    "the internal hidden flag never leaves buildTree",
  );
// TC9.1: t6 in /f with sub-agents h1 (idle) and h2 (blocked)
const W1 = () => ({
  agents: [named("t6")],
  raw: [terminal("t6", { cwd: "/f" }), subRec("h1", "t6"), subRec("h2", "t6", { status: "blocked" })],
});

test("toSubAgentEntries (TC9.19): records with a parent only; a kept one (in agents()) has a pane, state and since from agents()", () => {
  const raw = [
    terminal("t1"),
    terminal("t2", { parent: "" }),
    null,
    subRec("t3", "t1", { cwd: "/w", name: "h3", status: "working", program: { name: "Claude Code" } }),
    subRec("m2/t4", "m2/t1", { cwd: "/srv", status: "idle" }),
  ];
  const entries = toSubAgentEntries(raw, [named("m2/t4", "x", { status: "working", since: 5 })]);
  assert.deepEqual(entries, [
    {
      address: "t3",
      machine: null,
      terminalId: "t3",
      folder: "/w",
      termName: "h3",
      programName: "Claude Code",
      state: "working",
      since: null,
      parent: "t1",
      hasPane: false,
      isSub: true,
    },
    {
      address: "m2/t4",
      machine: "m2",
      terminalId: "t4",
      folder: "/srv",
      termName: "m2/t4",
      programName: "stand-in",
      state: "working",
      since: 5,
      parent: "m2/t1",
      hasPane: true,
      isSub: true,
    },
  ]);
  assert.deepEqual(toSubAgentEntries(undefined, undefined), []);
  assert.deepEqual(raw[3].status, "working", "the records given are left alone");
});

test("toSubAgentEntries (TC9.19b): the state without a pane is termOf's: word, object, report, none = unknown", () => {
  const raw = [
    subRec("s1", "t6", { status: "blocked" }),
    subRec("s2", "t6", { status: { state: "blocked" } }),
    subRec("s3", "t6", { status: undefined, report: { state: "done" } }),
    subRec("s4", "t6", { status: undefined, report: undefined }),
  ];
  const states = toSubAgentEntries(raw, []).map((e) => e.state);
  assert.deepEqual(states, ["blocked", "blocked", "done", "unknown"]);
  assert.deepEqual(
    states,
    raw.map((r) => termOf(r).state),
  );
  const { lines } = subWorld({ agents: [named("t6")], raw: [terminal("t6", { cwd: "/f" }), ...raw], options: { helpers: "folded" } });
  assert.deepEqual(shape(lines).slice(1), [
    ["agent", 1, "t6", "t6"],
    ["helpers", 2, "2 helpers", "helpers:t6"],
    ["agent", 2, "s1", "s1"],
    ["agent", 2, "s2", "s2"],
  ]);
  const shown = subWorld({ agents: [named("t6")], raw: [terminal("t6", { cwd: "/f" }), ...raw] }).lines;
  assert.equal(shown.at(-1).target.address, "s4", "unknown sorts after idle and done");
  assert.equal(shown.at(-1).mark, "none");
});

test("lineName (TC9.8): a sub-agent is its terminal name, else its program name, else its id; never a tab or space name", () => {
  const sub = (over) => ({ isSub: true, terminalId: "t12", tabName: "fix", spaceName: "herdr-config", ...over });
  assert.equal(lineName(sub({ termName: "h6a", programName: "Claude Code" })), "h6a");
  assert.equal(lineName(sub({ termName: null, programName: "Claude Code" })), "Claude Code");
  assert.equal(lineName(sub({ termName: null, programName: null })), "t12");
  assert.equal(lineName({ isSub: true }), "");
  const [entry] = toSubAgentEntries([subRec("t12", "t6", { name: null, program: { name: "sleep" } })], []);
  assert.equal(lineName(entry), "sleep", "probe P5: an unnamed sh child is its program name");
});

test("placeSubAgents (TC9.18): a parent cycle is cut at its lowest member only; each address placed once", () => {
  const e = (address, parent) => ({ address, parent, isSub: true });
  const two = placeSubAgents([e("a", "b"), e("b", "a")], new Set());
  assert.deepEqual(
    two.orphans.map((o) => o.address),
    ["a"],
  );
  assert.deepEqual(
    two.nested.get("a").map((o) => o.address),
    ["b"],
  );
  // x -> y -> x with a child a of x: the cut is min(x, y); a (lower than both, not on the cycle) stays under x
  const three = placeSubAgents([e("a", "x"), e("x", "y"), e("y", "x")], []);
  assert.deepEqual(
    three.orphans.map((o) => o.address),
    ["x"],
  );
  assert.deepEqual(
    three.nested
      .get("x")
      .map((o) => o.address)
      .sort(),
    ["a", "y"],
  );
  const self = placeSubAgents([e("s", "s")], []);
  assert.deepEqual(
    self.orphans.map((o) => o.address),
    ["s"],
  );
  assert.equal(self.nested.size, 0);
  const { lines } = subWorld({ raw: [subRec("a", "b", { cwd: "/g" }), subRec("b", "a", { cwd: "/g" })] });
  for (const a of ["a", "b"]) assert.equal(lines.filter((l) => l.target?.address === a).length, 1, `${a} drawn once`);
  assert.deepEqual(placeSubAgents(undefined, undefined), { nested: new Map(), orphans: [] });
});

test("placeSubAgents: nested under a shown starter or another sub-agent; no shown starter: an orphan (TC9.4, TC9.5)", () => {
  const e = (address, parent) => ({ address, parent, isSub: true });
  const p = placeSubAgents([e("h1", "t6"), e("h3", "h1"), e("o", "t99"), e("q", "o")], new Set(["t6"]));
  assert.deepEqual(
    p.nested.get("t6").map((o) => o.address),
    ["h1"],
  );
  assert.deepEqual(
    p.nested.get("h1").map((o) => o.address),
    ["h3"],
  );
  assert.deepEqual(
    p.nested.get("o").map((o) => o.address),
    ["q"],
  );
  assert.deepEqual(
    p.orphans.map((o) => o.address),
    ["o"],
  );
});

test("buildTree (TC9.1, TC9.9): the helpers line first under the agent, then its sub-agents by urgency; no pane, no order", () => {
  const { lines, order } = subWorld(W1());
  assert.deepEqual(shape(lines), [
    ["heading", 0, "f", "dir:|/f"],
    ["agent", 1, "t6", "t6"],
    ["helpers", 2, "2 helpers", "helpers:t6"],
    ["agent", 2, "h2", "h2"],
    ["agent", 2, "h1", "h1"],
  ]);
  assert.deepEqual(helpersOf(lines, "t6"), {
    key: "helpers:t6",
    kind: "helpers",
    parts: ["2 helpers"],
    count: 2,
    depth: 2,
    mark: "none",
    folded: false,
    starter: "t6",
    target: null,
  });
  assert.deepEqual(lines[3], {
    key: "agent:h2",
    kind: "agent",
    parts: ["h2"],
    depth: 2,
    mark: markOf("blocked"),
    isSub: true,
    target: { address: "h2", hasPane: false },
  });
  assert.deepEqual(order, ["t6"]);
  const w = W1();
  const both = subWorld({ ...w, raw: [...w.raw, subRec("o", "t99", { cwd: "/g" })] });
  assert.deepEqual(both.order, ["t6"], "TC9.9: no h1, h2 or orphan o");
  noHidden(both.lines);
});

test("buildTree (TC9.2): a sub-agent's own sub-agents nest again, one level deeper, with their own helpers line", () => {
  const w = W1();
  const { lines } = subWorld({ ...w, raw: [...w.raw, subRec("h3", "h1")] });
  assert.deepEqual(shape(lines).slice(2), [
    ["helpers", 2, "2 helpers", "helpers:t6"],
    ["agent", 2, "h2", "h2"],
    ["agent", 2, "h1", "h1"],
    ["helpers", 3, "1 helper", "helpers:h1"],
    ["agent", 3, "h3", "h3"],
  ]);
});

test("buildTree (TC9.3, TC9.17): a CAO agent's sub-agent nests in its CAO block; a CAO term with a parent is only CAO", () => {
  const { lines } = subWorld({ raw: [sup("w1"), subRec("cao-local/t9", "cao-local/w1", { name: "t9" })] });
  assert.deepEqual(shape(lines), [
    ["heading", 0, "cao-A", "cao:cao-A"],
    ["agent", 1, "w1", "cao-local/w1"],
    ["helpers", 2, "1 helper", "helpers:cao-local/w1"],
    ["agent", 2, "t9", "cao-local/t9"],
  ]);
  const cao = subWorld({ agents: [named("t6")], raw: [terminal("t6", { cwd: "/f" }), { ...sup("x"), parent: "t6" }] });
  assert.equal(helpersOf(cao.lines, "t6"), undefined);
  assert.deepEqual(shape(cao.lines), [
    ["heading", 0, "f", "dir:|/f"],
    ["agent", 1, "t6", "t6"],
    ["heading", 0, "cao-A", "cao:cao-A"],
    ["agent", 1, "x", "cao-local/x"],
  ]);
});

test("buildTree (TC9.30, Q101 A): under a CAO agent with workers, the helpers line and sub-agents come first, then the workers", () => {
  const raw = [sup("s1"), wrk("w2", "s1"), subRec("cao-local/t9", "cao-local/s1", { name: "t9" })];
  assert.deepEqual(shape(subWorld({ raw }).lines), [
    ["heading", 0, "cao-A", "cao:cao-A"],
    ["agent", 1, "s1", "cao-local/s1"],
    ["helpers", 2, "1 helper", "helpers:cao-local/s1"],
    ["agent", 2, "t9", "cao-local/t9"],
    ["agent", 2, "w2", "cao-local/w2"],
  ]);
});

test("buildTree (TC9.4, TC9.5, TC9.7): an orphan is an agent of its own folder, its sub-agents under it; no No agents line", () => {
  const four = subWorld({ raw: [subRec("o", "t99", { cwd: "/g" })] });
  assert.deepEqual(shape(four.lines), [
    ["heading", 0, "g", "dir:|/g"],
    ["agent", 1, "o", "o"],
  ]);
  const five = subWorld({ raw: [terminal("t5", { cwd: "/x", status: null }), subRec("o", "t5", { cwd: "/g" })] });
  assert.deepEqual(shape(five.lines), shape(four.lines), "a starter with no status is not shown");
  const seven = subWorld({ raw: [subRec("o", "t99", { cwd: "/g" }), subRec("p", "o")] });
  assert.deepEqual(shape(seven.lines), [
    ["heading", 0, "g", "dir:|/g"],
    ["agent", 1, "o", "o"],
    ["helpers", 2, "1 helper", "helpers:o"],
    ["agent", 2, "p", "p"],
  ]);
});

test("buildTree (TC9.6): an orphan in a checkout goes under its repository and worktree; only orphans get a lookup", () => {
  const raw = [subRec("o", "t99", { cwd: "/r-feat" }), terminal("t6", { cwd: "/w" }), subRec("n", "t6", { cwd: "/n" })];
  const repos = new Map([["|/r-feat", facts("/r/.git", "/r-feat", "feat-x")]]);
  const { lines, placement, normal } = subWorld({ agents: [named("t6")], raw, repos });
  assert.deepEqual(shape(lines).slice(0, 3), [
    ["heading", 0, "r", "repo:/r/.git"],
    ["heading", 1, "feat-x", "wt:/r-feat"],
    ["agent", 2, "o", "o"],
  ]);
  assert.deepEqual(dueLookups(placement.orphans, new Map(), 0), ["|/r-feat"]);
  assert.deepEqual(dueLookups([...normal, ...placement.orphans], new Map(), 0), ["|/w", "|/r-feat"], "nested n's /n: none");
});

test("buildTree (TC9.20, TC9.21, TC9.32): same state and name by address; a remote orphan is plain; a remote starter nests", () => {
  const twenty = subWorld({
    agents: [named("t6")],
    raw: [terminal("t6", { cwd: "/f" }), subRec("t3", "t6", { name: "h" }), subRec("t20", "t6", { name: "h" })],
  });
  assert.deepEqual(
    twenty.lines.filter((l) => l.isSub).map((l) => l.target.address),
    ["t20", "t3"],
  );
  assert.deepEqual(shape(subWorld({ raw: [subRec("m2/t4", "m2/t1", { cwd: "/srv" })] }).lines), [["agent", 0, "m2/t4", "m2/t4"]]);
  const remote = subWorld({ agents: [named("m2/t4", "app")], raw: [terminal("m2/t4"), subRec("m2/t8", "m2/t4", { name: "t8" })] });
  assert.deepEqual(shape(remote.lines), [
    ["agent", 0, "app", "m2/t4"],
    ["helpers", 1, "1 helper", "helpers:m2/t4"],
    ["agent", 1, "t8", "m2/t8"],
  ]);
});

test("clickAction (TC9.10, TC9.15, TC9.22): a sub-agent with no pane peeks; the helpers line toggles in both states", () => {
  const { lines } = subWorld(W1());
  assert.deepEqual(clickAction(lines.find((l) => l.target?.address === "h1")), { command: "terminal.peek", args: { terminal: "h1" } });
  assert.deepEqual(clickAction(helpersOf(lines, "t6")), { command: null, helpers: "t6", folded: true });
  const folded = subWorld({ ...W1(), options: { helpers: "folded" } }).lines;
  assert.deepEqual(clickAction(helpersOf(folded, "t6")), { command: null, helpers: "t6", folded: false });
  assert.equal(clickAction({ kind: "helpers", starter: "", target: null }).kind, "error");
});

test("buildTree (TC9.11, TC9.13, TC9.14): folded shows the helpers line, then only blocked sub-agents; N counts the hidden", () => {
  const w = W1();
  const eleven = subWorld({ ...w, raw: [...w.raw, subRec("h3", "t6", { status: "working" })], options: { helpers: "folded" } });
  assert.deepEqual(shape(eleven.lines).slice(1), [
    ["agent", 1, "t6", "t6"],
    ["helpers", 2, "2 helpers", "helpers:t6"],
    ["agent", 2, "h2", "h2"],
  ]);
  assert.equal(helpersOf(eleven.lines, "t6").count, 2);
  assert.equal(helpersOf(eleven.lines, "t6").folded, true);
  noHidden(eleven.lines);
  const one = subWorld({ agents: [named("t6")], raw: [terminal("t6", { cwd: "/f" }), subRec("h1", "t6")], options: { helpers: "folded" } });
  assert.deepEqual(helpersOf(one.lines, "t6").parts, ["1 helper"]);
  const blocked = subWorld({
    agents: [named("t6")],
    raw: [terminal("t6", { cwd: "/f" }), subRec("h1", "t6", { status: "blocked" }), subRec("h2", "t6", { status: "blocked" })],
    options: { helpers: "folded" },
  });
  assert.deepEqual(shape(blocked.lines).slice(2), [
    ["helpers", 2, "0 helpers", "helpers:t6"],
    ["agent", 2, "h1", "h1"],
    ["agent", 2, "h2", "h2"],
  ]);
  assert.equal(helpersOf(blocked.lines, "t6").folded, true);
});

test("buildTree (TC9.12): the own fold wins over the option; an unknown option or none is show", () => {
  const foldedOf = (more) => helpersOf(subWorld({ ...W1(), ...more }).lines, "t6").folded;
  assert.equal(foldedOf({ options: { helpers: "show" }, helperFolds: { t6: true } }), true);
  assert.equal(foldedOf({ options: { helpers: "folded" }, helperFolds: { t6: false } }), false);
  assert.equal(foldedOf({ options: { helpers: "zzz" } }), false);
  assert.equal(foldedOf({}), false);
  assert.equal(foldedOf({ options: { helpers: "folded" }, helperFolds: { t6: "yes" } }), true, "a non-boolean own fold is none");
});

test("buildTree: a starter address like __proto__ or constructor never reads a prototype value", () => {
  const world = (a, helperFolds) => ({
    agents: [named(a, "s")],
    raw: [terminal(a, { cwd: "/f" }), subRec("h1", a)],
    helperFolds,
  });
  assert.equal(helpersOf(subWorld(world("constructor", {})).lines, "constructor").folded, false);
  assert.equal(helpersOf(subWorld(world("__proto__", readHelperFolds('{"__proto__": true}'))).lines, "__proto__").folded, true);
  assert.equal(helpersOf(subWorld(world("toString", undefined)).lines, "toString").folded, false);
});

test("readHelperFolds, toggleHelpers, capHelpers (TC9.15): own boolean values only; a toggle moves the key last; 500 kept", () => {
  assert.deepEqual(readHelperFolds("x"), {});
  assert.deepEqual(readHelperFolds("[]"), {});
  assert.deepEqual(readHelperFolds("null"), {});
  assert.deepEqual(readHelperFolds(null), {});
  assert.deepEqual(readHelperFolds('{"a":true,"b":1,"c":false}'), { a: true, c: false });
  const proto = readHelperFolds('{"__proto__":true}');
  assert.equal(Object.hasOwn(proto, "__proto__"), true);
  assert.equal(Object.getPrototypeOf(proto), Object.prototype, "never the prototype");
  const before = { t6: true, t7: true };
  assert.deepEqual(toggleHelpers({}, "t6", false), { t6: false });
  assert.deepEqual(Object.keys(toggleHelpers(before, "t6", false)), ["t7", "t6"]);
  assert.deepEqual(before, { t6: true, t7: true }, "the object given is left alone");
  assert.deepEqual(toggleHelpers("bad", "t1", true), { t1: true });
  const many = Object.fromEntries(Array.from({ length: 501 }, (_, i) => [`t${i}`, i % 2 === 0]));
  const capped = capHelpers(many);
  assert.equal(Object.keys(capped).length, 500);
  assert.equal(Object.keys(capped)[0], "t1");
  assert.deepEqual(capHelpers({ a: true }, 5), { a: true });
  assert.deepEqual(capHelpers(null), {});
});

test("buildTree (TC9.16): a folded heading hides the starter, its helpers line and its sub-agents, blocked ones too", () => {
  const { lines, order } = subWorld({ ...W1(), folds: { "dir:|/f": true } });
  assert.deepEqual(shape(lines), [["heading", 0, "f", "dir:|/f"]]);
  assert.deepEqual(order, ["t6"]);
});

test("buildTree (TC9.22, TC9.23): the helpers line stays first under the agent shown and folded", () => {
  for (const helperFolds of [undefined, { t6: true }]) {
    const { lines } = subWorld({ ...W1(), helperFolds });
    const at = lines.findIndex((l) => l.target?.address === "t6");
    assert.equal(lines[at + 1].key, "helpers:t6");
    assert.equal(lines[at + 1].folded, helperFolds !== undefined);
    assert.equal(lines[at + 2].target.address, "h2");
  }
});

// TC9.24: t6 and t7 in /f; kept k (pane, parent t6, idle); h1 (parent t6, blocked)
const W24 = (over = {}) => ({
  agents: [named("t6"), named("t7"), named("k", "k", { status: over.k ?? "idle" })],
  raw: [
    terminal("t6", { cwd: "/f" }),
    terminal("t7", { cwd: "/f" }),
    subRec("k", "t6", { status: over.k ?? "idle" }),
    subRec("h1", "t6", over.h1),
  ],
});

test("buildTree (TC9.24, TC9.25, Q99 A): a kept sub-agent is nested once, focuses, and keeps its tree place in order, folded too", () => {
  const shown = subWorld({ ...W24({ h1: { status: "blocked" } }) });
  assert.deepEqual(shape(shown.lines), [
    ["heading", 0, "f", "dir:|/f"],
    ["agent", 1, "t6", "t6"],
    ["helpers", 2, "2 helpers", "helpers:t6"],
    ["agent", 2, "h1", "h1"],
    ["agent", 2, "k", "k"],
    ["agent", 1, "t7", "t7"],
  ]);
  assert.deepEqual(clickAction(shown.lines.find((l) => l.target?.address === "k")), { command: "agent.focus", args: { terminal: "k" } });
  assert.deepEqual(shown.order, ["t6", "k", "t7"]);
  const folded = subWorld({ ...W24({ h1: { status: "blocked" } }), options: { helpers: "folded" } });
  assert.equal(
    folded.lines.some((l) => l.target?.address === "k"),
    false,
  );
  assert.equal(helpersOf(folded.lines, "t6").count, 1);
  assert.deepEqual(folded.order, ["t6", "k", "t7"]);
  noHidden(folded.lines);
});

test("buildTree (TC9.26, TC9.31): a kept orphan sits under its folder and focuses; a kept blocked sub-agent shows while folded", () => {
  const orphan = subWorld({ agents: [named("k")], raw: [subRec("k", "t99", { cwd: "/g" })] });
  assert.deepEqual(shape(orphan.lines), [
    ["heading", 0, "g", "dir:|/g"],
    ["agent", 1, "k", "k"],
  ]);
  assert.equal(clickAction(orphan.lines[1]).command, "agent.focus");
  assert.deepEqual(orphan.order, ["k"]);
  const w = W24({ k: "blocked" });
  const kept = subWorld({ agents: w.agents.filter((a) => a.address !== "t7"), raw: w.raw, options: { helpers: "folded" } });
  assert.deepEqual(shape(kept.lines).slice(1, 4), [
    ["agent", 1, "t6", "t6"],
    ["helpers", 2, "1 helper", "helpers:t6"],
    ["agent", 2, "k", "k"],
  ]);
  assert.deepEqual(kept.order, ["t6", "k"]);
});

// TC9.27: a started b (idle) and e (idle); b started c (blocked) and d (idle)
const W27 = (more = {}) => ({
  agents: [named("a")],
  raw: [terminal("a", { cwd: "/f" }), subRec("b", "a"), subRec("c", "b", { status: "blocked" }), subRec("d", "b"), subRec("e", "a")],
  options: { helpers: "folded" },
  ...more,
});

test("buildTree (TC9.27, TC9.28, TC9.29, Q100 A): a deeper blocked one shows with those between, not counted; own folds per starter", () => {
  const { lines } = subWorld(W27());
  assert.deepEqual(shape(lines).slice(1), [
    ["agent", 1, "a", "a"],
    ["helpers", 2, "1 helper", "helpers:a"],
    ["agent", 2, "b", "b"],
    ["helpers", 3, "1 helper", "helpers:b"],
    ["agent", 3, "c", "c"],
  ]);
  assert.equal(helpersOf(lines, "b").folded, true);
  const own = subWorld(W27({ helperFolds: { a: true, b: false } })).lines;
  assert.deepEqual(shape(own).slice(1), [
    ["agent", 1, "a", "a"],
    ["helpers", 2, "1 helper", "helpers:a"],
    ["agent", 2, "b", "b"],
    ["helpers", 3, "2 helpers", "helpers:b"],
    ["agent", 3, "c", "c"],
    ["agent", 3, "d", "d"],
  ]);
  const quiet = subWorld({
    agents: [named("a")],
    raw: [terminal("a", { cwd: "/f" }), subRec("b", "a"), subRec("c", "b")],
    options: { helpers: "folded" },
  });
  assert.deepEqual(shape(quiet.lines).slice(1), [
    ["agent", 1, "a", "a"],
    ["helpers", 2, "1 helper", "helpers:a"],
  ]);
});

test("buildTree: the placement given is used as is; an address listed twice is drawn once (R9.9)", () => {
  const h = {
    address: "h1",
    machine: null,
    terminalId: "h1",
    folder: "/g",
    termName: "h1",
    state: "idle",
    parent: "t6",
    hasPane: false,
    isSub: true,
  };
  const entries = toAgentEntries([named("t6")], [terminal("t6", { cwd: "/f" })]);
  const asOrphan = buildTree({ agents: entries, subAgents: { nested: new Map(), orphans: [h] } });
  assert.deepEqual(shape(asOrphan.lines), [
    ["heading", 0, "/", "dir:|/"],
    ["heading", 1, "f", "dir:|/f"],
    ["agent", 2, "t6", "t6"],
    ["heading", 1, "g", "dir:|/g"],
    ["agent", 2, "h1", "h1"],
  ]);
  const twice = buildTree({ agents: entries, subAgents: { nested: new Map([["t6", [h, h]]]), orphans: [] } });
  assert.equal(twice.lines.filter((l) => l.target?.address === "h1").length, 1);
  assert.deepEqual(buildTree({ agents: entries, subAgents: "bad" }).lines.length, 2, "a bad placement is no sub-agents");
});

// ---------- U6: reveal on a Sessions click, the mark, the Sessions buttons ----------
// Two CAO sessions, cao-A (supervisor and two workers) and cao-B (one supervisor), after a folder with two agents.
const u6Terms = () => team(sup("sa"), wrk("wa1", "sa"), wrk("wa2", "sa"), sup("sb", { session: "cao-B" }));
const u6Agents = () => [local("t1", "/f"), local("t2", "/f")];
const u6Lines = (more = {}) => buildTree({ agents: u6Agents(), caoTerms: u6Terms(), ...more }).lines;
const marked = (lines) => lines.filter((l) => Object.hasOwn(l, "marked")).map((l) => [l.key, l.marked]);
const sel = (name, at) => ({ kind: "session", name, ...(at === undefined ? {} : { at }) });

test("buildTree (TC6.1, TC6.2, #46): options.focus marks only the focused line; selection, an unknown address, null or no options none", () => {
  assert.deepEqual(marked(u6Lines({ options: { focus: "cao-local/sb" } })), [["agent:cao-local/sb", true]]);
  assert.deepEqual(marked(u6Lines({ options: { selection: "cao-B" } })), [], "#46 (FR2.4): the selection no longer marks");
  assert.deepEqual(marked(u6Lines({ options: { focus: "cao-local/sz" } })), []);
  assert.deepEqual(marked(u6Lines({ options: { focus: null } })), []);
  assert.deepEqual(marked(u6Lines()), []);
});

test("buildTree (TC6.3, #46): a folded heading over the focused agent shows folded and marked, its team hidden", () => {
  const lines = u6Lines({ options: { focus: "cao-local/sa" }, folds: { "cao:cao-A": true } });
  const i = lines.findIndex((l) => l.key === "cao:cao-A");
  assert.equal(lines[i].folded, true);
  assert.equal(lines[i].marked, true);
  assert.equal(lines[i + 1].key, "cao:cao-B");
});

test("revealStep (TC6.4, TC6.18): the first value is only recorded, good, absent or malformed; the next good one is an event", () => {
  const first = revealStep({}, { type: "selection", raw: sel("cao-A") }).state;
  assert.deepEqual(first, { seen: true, name: "cao-A", at: null, pending: null });
  for (const raw of [undefined, null, "x"]) {
    const s = revealStep({}, { type: "selection", raw }).state;
    assert.deepEqual(s, { seen: true, name: null, at: null, pending: null }, String(raw));
    assert.equal(revealStep(s, { type: "selection", raw: sel("cao-A") }).state.pending, "cao-A");
  }
  assert.deepEqual(revealStep("bad", { type: "selection", raw: sel("cao-A", 3) }).state, {
    seen: true,
    name: "cao-A",
    at: 3,
    pending: null,
  });
});

test("revealStep (TC6.5): a new name or a new numeric at is an event; the same name and at, or at gone, is none", () => {
  const steps = [
    [sel("cao-B"), "cao-B", null],
    ["done", null, null],
    [sel("cao-B"), null, null],
    [sel("cao-B", 5), "cao-B", 5],
    ["done", null, 5],
    [sel("cao-B", 5), null, 5],
    [sel("cao-B", 6), "cao-B", 6],
    ["done", null, 6],
    [sel("cao-B"), null, null],
    [sel("cao-B", 7), "cao-B", 7],
  ];
  let s = revealStep({}, { type: "selection", raw: sel("cao-A") }).state;
  steps.forEach(([raw, pending, at], i) => {
    s = revealStep(s, raw === "done" ? { type: "done" } : { type: "selection", raw }).state;
    assert.equal(s.pending, pending, `step ${i}`);
    assert.equal(s.at, at, `step ${i} at`);
  });
});

test("revealStep (TC6.6): a malformed value after a good one is no event and keeps the name", () => {
  const s = revealStep({}, { type: "selection", raw: sel("cao-A") }).state;
  for (const raw of [null, "x", { kind: "flow", name: "a" }, sel("cao-A", "7")]) {
    const next = revealStep(s, { type: "selection", raw }).state;
    assert.equal(next.pending, null, JSON.stringify(raw));
    assert.equal(next.name, "cao-A");
  }
  assert.deepEqual(revealStep(s, { type: "other" }).state, s, "an unknown event changes nothing");
});

test("revealStep (TC6.7): done clears pending; another name replaces it", () => {
  let s = revealStep({}, { type: "selection", raw: sel("cao-X") }).state;
  s = revealStep(s, { type: "selection", raw: sel("cao-A") }).state;
  assert.equal(revealStep(s, { type: "done" }).state.pending, null);
  assert.equal(revealStep(s, { type: "selection", raw: sel("cao-B") }).state.pending, "cao-B");
});

test("revealKeys (TC6.8, TC6.11): the key, then the nearest heading above it at each smaller depth; [] when absent", () => {
  const h = (key, depth, kind = "heading") => ({ key, kind, depth });
  const lines = [h("h0", 0), h("h1", 1), h("a", 2, "agent"), h("cao:x", 1), h("w", 2, "agent")];
  assert.deepEqual(revealKeys(lines, "cao:x"), ["cao:x", "h0"]);
  assert.deepEqual(revealKeys(lines, "cao:y"), []);
  assert.deepEqual(revealKeys("bad", "cao:x"), []);
  assert.deepEqual(revealKeys(u6Lines({ folds: {} }), "cao:cao-A"), ["cao:cao-A"]);
});

test("unfoldKeys (TC6.9): a new object without the keys, the input unchanged", () => {
  const folds = { "cao:x": true, "dir:|/a": true };
  assert.deepEqual(unfoldKeys(folds, ["cao:x", "h0"]), { "dir:|/a": true });
  assert.deepEqual(folds, { "cao:x": true, "dir:|/a": true });
  assert.deepEqual(unfoldKeys("bad", ["x"]), {});
  assert.deepEqual(unfoldKeys(folds, "bad"), folds);
});

test("teamRange (TC6.10): the heading to its last deeper line; a heading with nothing under it; absent is null", () => {
  const lines = u6Lines();
  const a = lines.findIndex((l) => l.key === "cao:cao-A");
  const b = lines.findIndex((l) => l.key === "cao:cao-B");
  assert.deepEqual(teamRange(lines, "cao:cao-A"), { first: a, last: b - 1 });
  assert.equal(lines[b - 1].target.address, "cao-local/wa2");
  const folded = u6Lines({ folds: { "cao:cao-A": true } });
  const fa = folded.findIndex((l) => l.key === "cao:cao-A");
  assert.deepEqual(teamRange(folded, "cao:cao-A"), { first: fa, last: fa });
  assert.equal(teamRange(lines, "cao:cao-Z"), null);
  assert.equal(teamRange(undefined, "cao:cao-A"), null);
});

test("clickAction (TC6.12): a marked heading folds as an unmarked one", () => {
  // #46: marked as the folded heading over the focused supervisor
  const line = u6Lines({ options: { focus: "cao-local/sa" }, folds: { "cao:cao-A": true } }).find((l) => l.key === "cao:cao-A");
  assert.equal(line.marked, true);
  assert.deepEqual(clickAction(line), { command: null, fold: "cao:cao-A" });
});

test("the mark (TC6.13, #46, FR2.4, FR2.8) no longer follows sessionSelection of the stored value; the focus wins", () => {
  const markOfRaw = (raw, focus, terms = u6Terms()) =>
    marked(buildTree({ agents: u6Agents(), caoTerms: terms, options: { selection: sessionSelection(raw)?.name ?? null, focus } }).lines);
  for (const raw of [sel("cao-B"), sel("cao-B", 7), sel("cao-A"), null]) {
    assert.deepEqual(markOfRaw(raw, "t1"), [["agent:t1", true]], JSON.stringify(raw));
    assert.deepEqual(markOfRaw(raw, null), [], JSON.stringify(raw));
  }
  assert.deepEqual(markOfRaw(sel("cao-B"), "cao-local/sb", team(sup("sa"))), [], "the focused CAO agent gone: no mark");
});

// linesOf stub: counts its calls.
const linesStub = (lines) => {
  const f = () => {
    f.calls++;
    return lines;
  };
  f.calls = 0;
  return f;
};
const caoLine = (name, depth = 0) => ({ key: `cao:${name}`, kind: "heading", depth });

test("revealTick (TC6.14): not on start: the first value gives no keys and never builds the lines", () => {
  const linesOf = linesStub([caoLine("cao-A")]);
  const r = revealTick({}, sel("cao-A"), linesOf);
  assert.deepEqual(r.keys, []);
  assert.equal(r.state.seen, true);
  assert.equal(linesOf.calls, 0);
});

test("revealTick (TC6.15, Q105 A): no team line waits; the line appears: keys once; then nothing", () => {
  const seen = revealTick({}, sel("cao-A"), linesStub([])).state;
  const r1 = revealTick(seen, sel("cao-N"), linesStub([caoLine("cao-A")]));
  assert.deepEqual([r1.keys, r1.state.pending], [[], "cao-N"]);
  const r2 = revealTick(r1.state, sel("cao-N"), linesStub([caoLine("cao-A"), caoLine("cao-N")]));
  assert.deepEqual([r2.keys, r2.state.pending], [["cao:cao-N", "team:cao-N"], null]); // r2 U4 (D8): the supervisor's fold too
  const linesOf = linesStub([caoLine("cao-N")]);
  const r3 = revealTick(r2.state, sel("cao-N"), linesOf);
  assert.deepEqual([r3.keys, linesOf.calls], [[], 0]);
});

test("revealTick (TC6.16, Q105 A): another selection cancels the wait", () => {
  const seen = revealTick({}, sel("cao-A"), linesStub([])).state;
  const r1 = revealTick(seen, sel("cao-N"), linesStub([]));
  const r2 = revealTick(r1.state, sel("cao-M"), linesStub([]));
  assert.equal(r2.state.pending, "cao-M");
  const r3 = revealTick(r2.state, sel("cao-M"), linesStub([caoLine("cao-N")]));
  assert.deepEqual([r3.keys, r3.state.pending], [[], "cao-M"]);
});

test("revealTick (TC6.19): an absent first value, then a good one reveals", () => {
  const linesOf = linesStub([caoLine("cao-A")]);
  const r1 = revealTick({}, undefined, linesOf);
  assert.deepEqual([r1.keys, linesOf.calls], [[], 0]);
  const r2 = revealTick(r1.state, sel("cao-A"), linesOf);
  assert.deepEqual([r2.keys, r2.state.pending], [["cao:cao-A", "team:cao-A"], null]);
});

test("revealScrollStep (TC6.20): last team line, then the heading, then the probe, then done", () => {
  const lines = u6Lines();
  const { first, last } = teamRange(lines, "cao:cao-A");
  const s1 = revealScrollStep({ key: "cao:cao-A", step: "last" }, lines);
  assert.deepEqual(s1, { action: { scrollTo: last }, next: { key: "cao:cao-A", step: "first" } });
  const s2 = revealScrollStep(s1.next, lines);
  assert.deepEqual(s2, { action: { scrollTo: first }, next: { key: "cao:cao-A", step: "probe" } });
  assert.deepEqual(revealScrollStep(s2.next, lines), { action: { probe: "cao:cao-A" }, next: null });
});

test("revealScrollStep (TC6.21): a gone line or a bad reveal ends it", () => {
  const lines = u6Lines();
  for (const step of ["last", "first", "probe"])
    assert.deepEqual(revealScrollStep({ key: "cao:cao-Z", step }, lines), { action: null, next: null }, step);
  for (const bad of [null, {}, { key: "cao:cao-A", step: "x" }, { key: 3, step: "last" }])
    assert.deepEqual(revealScrollStep(bad, lines), { action: null, next: null }, JSON.stringify(bad));
});

test("revealScrollStep (TC6.22): a heading with nothing under it scrolls to itself twice", () => {
  const lines = [...u6Lines(), caoLine("cao-Q")];
  const i = lines.length - 1;
  const s1 = revealScrollStep({ key: "cao:cao-Q", step: "last" }, lines);
  assert.deepEqual(s1.action, { scrollTo: i });
  assert.deepEqual(revealScrollStep(s1.next, lines).action, { scrollTo: i });
});

test("sessionsButtons (TC6.17, Q106 A): Schedules then Workflows, icons, selected while its list is open", () => {
  const closed = sessionsButtons({ open: false, list: "flows" });
  assert.deepEqual(
    closed.map((b) => [b.id, b.list, b.tooltip, b.selected]),
    [
      ["cao-tree-flows", "flows", "Schedules", false],
      ["cao-tree-workflows", "workflows", "Workflows", false],
    ],
  );
  for (const b of closed) assert.match(b.icon, /\.svg$/);
  assert.deepEqual(
    sessionsButtons({ open: true, list: "flows" }).map((b) => b.selected),
    [true, false],
  );
  assert.deepEqual(
    sessionsButtons({ open: true, list: "workflows" }).map((b) => b.selected),
    [false, true],
  );
  for (const bad of [null, "x"])
    assert.deepEqual(
      sessionsButtons(bad).map((b) => b.selected),
      [false, false],
    );
});

test("barSyncsLayout (#47, FR3.7, R-07): the bar syncs the panel only while the layout is known and the Sessions block is not shown", () => {
  const tree = (sessionsHidden, sidebarHidden = false) => ({
    id: "root",
    children: [
      { id: "sidebar", hidden: sidebarHidden, children: [{ id: "cao-sessions", hidden: sessionsHidden }] },
      { id: "cao-tree-bar" },
    ],
  });
  assert.equal(barSyncsLayout(tree(false)), false, "the Sessions block runs syncLayout");
  assert.equal(barSyncsLayout(tree(false, true)), true, "the left sidebar hidden");
  assert.equal(barSyncsLayout(tree(true)), true, "the Sessions block itself hidden");
  assert.equal(barSyncsLayout({ id: "root", children: [{ id: "cao-tree-bar" }] }), true, "no Sessions block");
  assert.equal(barSyncsLayout(null), false, "layout not known: nothing sent");
  assert.equal(barSyncsLayout(undefined), false);
  assert.equal(barSyncsLayout("tree"), false);
});

// #47 review R-01 and R-07: a bar press while the Sessions block is not shown sends the panel command and fetches the
// list it opens, once; while the Sessions block is shown, it does neither (its tick does both).
const barTree = (sidebarHidden) => ({
  id: "root",
  children: [{ id: "sidebar", hidden: sidebarHidden, children: [{ id: "cao-sessions" }] }, { id: "cao-tree-bar" }],
});

test("barPress (#47, R-01, R-07): the Sessions block hidden, a press opening a list sends show and fetches that list once", () => {
  assert.deepEqual(barPress({ open: false, list: "flows" }, "flows", barTree(true)), {
    rside: { open: true, list: "flows", item: null, form: null },
    send: "show",
    fetch: "flows",
  });
  assert.deepEqual(barPress({ open: true, list: "flows" }, "workflows", barTree(true)), {
    rside: { open: true, list: "workflows", item: null, form: null },
    send: "show",
    fetch: "workflows",
  });
});

test("barPress (#47, R-01): the Sessions block hidden, a press closing the open list sends hide and fetches nothing", () => {
  assert.deepEqual(barPress({ open: true, list: "workflows" }, "workflows", barTree(true)), {
    rside: { open: false, list: "workflows", item: null, form: null },
    send: "hide",
    fetch: null,
  });
});

test("barPress (#47, R-01): the Sessions block shown, or the layout not known, a press only writes the record", () => {
  for (const tree of [barTree(false), null, undefined]) {
    const p = barPress(undefined, "flows", tree);
    assert.deepEqual(p.rside, { open: true, list: "flows", item: null, form: null });
    assert.equal(p.send, null);
    assert.equal(p.fetch, null);
  }
  const bad = barPress({ open: true, list: "flows" }, "nope", barTree(true));
  assert.deepEqual(bad.rside, { open: true, list: "flows", item: null, form: null }, "no such list: the record as it was");
  assert.equal(bad.fetch, "flows", "the list still open is the one fetched");
});

// #47 review R-02: caowin.rside is kept in shared.json across a Herdr restart, so the first panel sync of a run keeps
// the panel only when the last bar press carries this run's mark.
test("barLayoutState (#47, R-02): a panel opened by a bar press in this run is kept by the Sessions block's first sync", () => {
  const rside = { open: true, list: "flows" };
  const st = barLayoutState(initialLayoutState(), rside, "run-2", "run-2");
  const shown = rsideLayoutStep(rside, true, st);
  assert.equal(shown.send, null);
  assert.equal(shown.rside.open, true);
  const lost = rsideLayoutStep(rside, false, barLayoutState(initialLayoutState(), rside, "run-2", "run-2"));
  assert.equal(lost.send, "show", "the press's show not seen yet: sent again");
  assert.equal(lost.rside.open, true);
});

test("barLayoutState (#47, R-02): a panel left open from the last run is hidden by the first sync, as in layout cao", () => {
  const rside = { open: true, list: "workflows" };
  for (const mark of ["run-1", undefined, null, ""]) {
    const step = rsideLayoutStep(rside, true, barLayoutState(initialLayoutState(), rside, mark, "run-2"));
    assert.equal(step.send, "hide", `mark ${String(mark)}`);
    assert.equal(step.rside.open, false);
  }
  const closed = barLayoutState(initialLayoutState(), { open: false, list: "flows" }, "run-2", "run-2");
  assert.deepEqual(closed, initialLayoutState(), "a closed record: the first sync as before");
  const later = { started: true, wanted: false, sends: 1, waited: 2 };
  assert.equal(barLayoutState(later, rside, "run-2", "run-2"), later, "after the first sync: unchanged");
  assert.deepEqual(barLayoutState(initialLayoutState(), rside, "", ""), initialLayoutState(), "no run mark: never kept");
});

test("barButtons (#47, FR3.2, FR3.3): Schedules then Workflows, icon and word, the bar's ids, selected only for the open list", () => {
  const closed = barButtons({ open: false, list: "flows" });
  assert.deepEqual(
    closed.map((b) => [b.id, b.list, b.label, b.selected]),
    [
      ["cao-tree-bar-flows", "flows", "Schedules", false],
      ["cao-tree-bar-workflows", "workflows", "Workflows", false],
    ],
  );
  assert.deepEqual(
    closed.map((b) => b.icon),
    sessionsButtons(null).map((b) => b.icon),
    "the Sessions header's icons",
  );
  assert.deepEqual(
    barButtons({ open: true, list: "flows" }).map((b) => b.selected),
    [true, false],
  );
  assert.deepEqual(
    barButtons({ open: true, list: "workflows" }).map((b) => b.selected),
    [false, true],
  );
  for (const bad of [null, undefined, "x", [], { open: "yes", list: "flows" }])
    assert.deepEqual(
      barButtons(bad).map((b) => b.selected),
      [false, false],
      JSON.stringify(bad),
    );
});

// Q113 X (R6.12): a Sessions click in tree peeks a terminal with no pane; one in agents() or panes() is focused as
// upstream. Shapes from probe P8: panes()[i].terminal and agents()[i].address are both "cao-local/tN".
const PEEK_T = (terminal) => ({ kind: "peek", command: "terminal.peek", args: { terminal } });

test("sessionClickAction (TC6.23, Q113 X): no pane, peek", () => {
  const agentList = [{ address: "cao-local/x" }];
  const paneList = [
    { pane: "p1", terminal: "cao-local/y" },
    { pane: "p2", terminal: null },
  ];
  assert.deepEqual(sessionClickAction("cao-local/s7", agentList, paneList), PEEK_T("cao-local/s7"));
});

test("sessionClickAction (TC6.24, Q113 X): in agents() or only in panes(), focus", () => {
  const paneList = [{ pane: "p1", terminal: "cao-local/t3" }];
  assert.deepEqual(sessionClickAction("cao-local/t3", [{ address: "cao-local/t3" }], []), { kind: "focus" });
  assert.deepEqual(sessionClickAction("cao-local/t3", [], paneList), { kind: "focus" });
});

test("sessionClickAction (TC6.25, Q113 X): a bad address focuses (upstream path); a bad list counts as empty; inputs unchanged", () => {
  for (const bad of [null, "", 5]) assert.deepEqual(sessionClickAction(bad, [], []), { kind: "focus" });
  for (const list of [null, "x", [null, {}]]) {
    assert.deepEqual(sessionClickAction("cao-local/s7", list, []), PEEK_T("cao-local/s7"));
    assert.deepEqual(sessionClickAction("cao-local/s7", [], list), PEEK_T("cao-local/s7"));
  }
  const agentList = [{ address: "cao-local/x" }];
  const paneList = [{ pane: "p1", terminal: "cao-local/y" }];
  const before = JSON.stringify([agentList, paneList]);
  sessionClickAction("cao-local/x", agentList, paneList);
  sessionClickAction("cao-local/z", agentList, paneList);
  assert.equal(JSON.stringify([agentList, paneList]), before);
});

// ---------- U7: path compression (one-child chains on one line) ----------
// Repository herdr-config (/w/herdr-config/.git) with worktrees main (/w/herdr-config) and feat-x.
const HC_DIR = "/w/herdr-config/.git";
const REPO_KEY = `repo:${HC_DIR}`;
const MAIN_KEY = "wt:/w/herdr-config";
const FEAT = "/w/herdr-config-feat-x";
const hcRepos = () =>
  new Map([
    ["|/w/herdr-config", facts(HC_DIR, "/w/herdr-config", "main")],
    [`|${FEAT}`, facts(HC_DIR, FEAT, "feat-x")],
  ]);
const inMain = (address, over = {}) => local(address, "/w/herdr-config", { spaceName: address, ...over });
const squeezed = (agents, more = {}) =>
  buildTree({ agents, repos: hcRepos(), home: HOME, ...more, options: { compress: true, ...more.options } });
const cut = (lines) => lines.map((l) => [l.kind, l.depth, l.parts.join(PART_SEP), l.target?.address ?? l.key]);
// TC7.4: CAO session cao-A, supervisor s (no pane) with workers w1 (idle) and w2 (blocked).
const t74Terms = (sOver = {}) => team(sup("s", sOver), wrk("w1", "s"), wrk("w2", "s", { state: "blocked" }));
const t74 = (more = {}) =>
  caoTree(t74Terms(), { context: new Map([["cao-local/s", 42]]), ...more, options: { compress: true, ...more.options } });

test("PART_SEP (TC7.18): space, middle dot, space", () => {
  assert.equal(PART_SEP, " \u00b7 ");
});

test("buildTree compress (TC7.1): one worktree, one agent: one merged-agent line, keys top first, no name in parts", () => {
  const { lines } = squeezed([inMain("t1")]);
  assert.deepEqual(lines, [
    {
      key: REPO_KEY,
      keys: [REPO_KEY, MAIN_KEY],
      kind: "merged-agent",
      parts: ["herdr-config", "main"],
      agentName: "t1",
      depth: 0,
      mark: "ring",
      target: { address: "t1", hasPane: true },
    },
  ]);
});

test("buildTree compress (TC7.2): a repository with two worktrees keeps its line; each worktree is a merged-agent at depth 1", () => {
  const repos = new Map([...hcRepos(), ["|/a/herdr-config", facts("/a/herdr-config/.git", "/a/herdr-config", "main")]]);
  const agents = [inMain("t1"), local("t2", FEAT, { spaceName: "t2" }), local("t3", "/a/herdr-config", { spaceName: "t3" })];
  assert.deepEqual(cut(squeezed(agents, { repos }).lines), [
    ["merged-agent", 0, "herdr-config \u00b7 main", "t3"],
    ["heading", 0, "w/herdr-config", REPO_KEY],
    ["merged-agent", 1, "feat-x", "t2"],
    ["merged-agent", 1, "main", "t1"],
  ]);
});

test("buildTree compress (TC7.3): notes with a and b: notes keeps its line; a and b are merged-agent lines at depth 1", () => {
  const agents = [local("t1", "/home/x/notes/a", { spaceName: "t1" }), local("t2", "/home/x/notes/b", { spaceName: "t2" })];
  assert.deepEqual(cut(squeezed(agents).lines), [
    ["heading", 0, "notes", "dir:|/home/x/notes"],
    ["merged-agent", 1, "a", "t1"],
    ["merged-agent", 1, "b", "t2"],
  ]);
});

test("buildTree compress (TC7.4): cao-A with only its supervisor on top is `cao-A \u00b7 supervisor`; workers right under it", () => {
  const { lines } = t74();
  assert.deepEqual(cut(lines), [
    ["merged-agent", 0, "cao-A \u00b7 supervisor", "cao-local/s"],
    ["agent", 1, "w2", "cao-local/w2"],
    ["agent", 1, "w1", "cao-local/w1"],
  ]);
  assert.equal(lines[0].key, "cao:cao-A");
  assert.deepEqual(lines[0].keys, ["cao:cao-A"]);
  assert.equal(lines[0].isCao, true);
  assert.equal(lines[0].contextPercent, 42);
});

test("buildTree compress (TC7.5): the CAO line says supervisor whatever the tab; agentName keeps the dropped name", () => {
  const cao = caoTree(team(sup("s", { window: "conductor-774e" })), { options: { compress: true } }).lines[0];
  assert.deepEqual([cao.parts, cao.agentName], [["cao-A", "supervisor"], "conductor-774e"]);
  const tabbed = squeezed([inMain("t1", { tabName: "fixer" })]).lines[0];
  assert.deepEqual([tabbed.parts, tabbed.agentName], [["herdr-config", "main"], "fixer"]);
});

test("buildTree compress (TC7.6): an agent never merges with its helpers line or sub-agents; with a sibling it stays an agent", () => {
  const raw = [terminal("t6", { cwd: "/w/herdr-config" }), subRec("h1", "t6", { cwd: "/w/herdr-config" })];
  const more = { repos: hcRepos(), options: { compress: true } };
  assert.deepEqual(cut(subWorld({ agents: [named("t6")], raw, ...more }).lines), [
    ["merged-agent", 0, "herdr-config \u00b7 main", "t6"],
    ["helpers", 1, "1 helper", "helpers:t6"],
    ["agent", 1, "h1", "h1"],
  ]);
  const two = subWorld({ agents: [named("t6"), named("t7")], raw: [...raw, terminal("t7", { cwd: "/w/herdr-config" })], ...more });
  assert.deepEqual(cut(two.lines), [
    ["merged-heading", 0, "herdr-config \u00b7 main", REPO_KEY],
    ["agent", 1, "t6", "t6"],
    ["helpers", 2, "1 helper", "helpers:t6"],
    ["agent", 2, "h1", "h1"],
    ["agent", 1, "t7", "t7"],
  ]);
});

// TC7.7: one mixed input: two repositories (one split), folders with a sub-agent and an orphan, a CAO team, a remote agent.
function mixed(compress) {
  const repos = new Map([
    ["|/w/r1", facts("/w/r1/.git", "/w/r1", "main")],
    ["|/w/r1-feat", facts("/w/r1/.git", "/w/r1-feat", "feat")],
    ["|/w/r2", facts("/w/r2/.git", "/w/r2", "main")],
  ]);
  const cwd = { t1: "/w/r1", t2: "/w/r1-feat", t3: "/w/r2", t4: "/f/a", t5: "/f/b", t6: "/f/b", "m2/t9": "/x" };
  const raw = [
    ...Object.entries(cwd).map(([a, c]) => terminal(a, { cwd: c })),
    subRec("h1", "t4", { cwd: "/f/a" }),
    subRec("o1", "t99", { cwd: "/g" }),
    caoRaw("s", { profile: "supervisor", window: "s" }),
    caoRaw("w1", { profile: "developer", window: "w1", caller: "Ts" }),
  ];
  const agents = Object.keys(cwd).map((a) => named(a));
  return subWorld({ agents, raw, repos, ...(compress ? { options: { compress: true } } : {}) });
}
const agentRows = (lines) => lines.filter((l) => l.kind === "agent" || l.kind === "merged-agent").map((l) => l.target.address);

test("buildTree compress (TC7.7): same order, same agents in the same relative order, every heading key on exactly one line", () => {
  const plain = mixed(false);
  const packed = mixed(true);
  assert.deepEqual(packed.order, plain.order);
  assert.deepEqual(agentRows(packed.lines), agentRows(plain.lines));
  const headingKeys = plain.lines.filter((l) => l.kind === "heading").map((l) => l.key);
  for (const k of headingKeys) assert.equal(packed.lines.filter((l) => lineHas(l, k)).length, 1, k);
  const mergedAway = (l) => (l.kind === "merged-heading" ? l.keys.length - 1 : l.kind === "merged-agent" ? l.keys.length : 0);
  const away = packed.lines.reduce((n, l) => n + mergedAway(l), 0);
  assert.ok(away > 0);
  assert.equal(packed.lines.length, plain.lines.length - away);
});

test("buildTree compress (TC7.8): one worktree, two agents: a merged-heading, open, both agents at depth 1", () => {
  const { lines } = squeezed([inMain("t1"), inMain("t2")]);
  assert.deepEqual(cut(lines), [
    ["merged-heading", 0, "herdr-config \u00b7 main", REPO_KEY],
    ["agent", 1, "t1", "t1"],
    ["agent", 1, "t2", "t2"],
  ]);
  assert.deepEqual([lines[0].keys, lines[0].folded, lines[0].mark, lines[0].target], [[REPO_KEY, MAIN_KEY], false, "none", null]);
});

test("clickAction (TC7.9, Q116 A): an open merged-heading folds its deepest key; folded it hides its agents, order keeps them", () => {
  const two = [inMain("t1"), inMain("t2")];
  const action = clickAction(squeezed(two).lines[0]);
  assert.deepEqual(action, { command: null, fold: MAIN_KEY });
  const shut = squeezed(two, { folds: { [action.fold]: true } });
  assert.deepEqual(cut(shut.lines), [["merged-heading", 0, "herdr-config \u00b7 main", REPO_KEY]]);
  assert.equal(shut.lines[0].folded, true);
  assert.deepEqual(shut.order, ["t1", "t2"]);
});

test("clickAction (TC7.10): folded by any of its keys; the click unfolds every key of the line; inputs unchanged", () => {
  const folds = { [REPO_KEY]: true };
  const before = JSON.stringify(folds);
  const line = squeezed([inMain("t1"), inMain("t2")], { folds }).lines[0];
  assert.equal(line.folded, true);
  const action = clickAction(line);
  assert.deepEqual(action, { command: null, unfold: [REPO_KEY, MAIN_KEY] });
  assert.deepEqual(unfoldKeys(folds, action.unfold), {});
  assert.equal(JSON.stringify(folds), before);
  assert.deepEqual(line.keys, [REPO_KEY, MAIN_KEY]);
});

test("clickAction (TC7.11): a merged-agent line runs its agent's command: focus with a pane, peek without", () => {
  assert.deepEqual(clickAction(squeezed([inMain("t1")]).lines[0]), { command: "agent.focus", args: { terminal: "t1" } });
  assert.deepEqual(clickAction(t74().lines[0]), { command: "terminal.peek", args: { terminal: "cao-local/s" } });
});

test("buildTree compress (TC7.12): the merged-agent line keeps the agent's mark; context only on a CAO line, null when unknown", () => {
  const cao = t74({ context: new Map() }).lines[0];
  assert.equal(cao.contextPercent, null);
  assert.equal(cao.mark, "ring");
  const plain = squeezed([inMain("t1", { state: "blocked" })]).lines[0];
  assert.equal("contextPercent" in plain, false);
  assert.equal(plain.mark, "bang");
});

test("buildTree compress (TC7.13, Q116 A): a fold on the deepest key survives a split and shows again after the merge", () => {
  const F = { [MAIN_KEY]: true };
  const before = JSON.stringify(F);
  const merged = [inMain("t1"), inMain("t2")];
  const shut = squeezed(merged, { folds: F }).lines;
  assert.deepEqual(cut(shut), [["merged-heading", 0, "herdr-config \u00b7 main", REPO_KEY]]);
  assert.equal(shut[0].folded, true);
  const split = squeezed([...merged, local("t3", FEAT, { spaceName: "t3" })], { folds: F }).lines;
  assert.deepEqual(cut(split), [
    ["heading", 0, "herdr-config", REPO_KEY],
    ["merged-agent", 1, "feat-x", "t3"],
    ["heading", 1, "main", MAIN_KEY],
  ]);
  assert.deepEqual([split[0].folded, split[2].folded], [false, true]);
  assert.equal(squeezed(merged, { folds: F }).lines[0].folded, true);
  assert.equal(JSON.stringify(F), before);
});

const agentAt = (address) => ({ key: `agent:${address}`, kind: "agent", mark: "ring", target: { address, hasPane: true } });

test("compressLines (TC7.14): a depth-3 chain to an agent is one line; its children move up; a gap in depth never merges", () => {
  const h = (key, depth) => ({ ...heading(key, key, depth) });
  const a = (address, depth) => ({ ...agentAt(address), parts: [address], depth });
  const helpers = { key: "helpers:a", kind: "helpers", parts: ["1 helper"], depth: 4, mark: "none", folded: false, starter: "a" };
  const chain = [h("h0", 0), h("h1", 1), h("h2", 2), a("a", 3), { ...helpers, target: null }, a("s", 4)];
  const input = [...chain, h("h3", 0), a("b", 1), a("c", 1), h("h4", 0), a("e", 2)];
  const out = compressLines(input);
  assert.deepEqual(cut(out), [
    ["merged-agent", 0, "h0 \u00b7 h1 \u00b7 h2", "a"],
    ["helpers", 1, "1 helper", "helpers:a"],
    ["agent", 1, "s", "s"],
    ["heading", 0, "h3", "h3"],
    ["agent", 1, "b", "b"],
    ["agent", 1, "c", "c"],
    ["heading", 0, "h4", "h4"],
    ["agent", 2, "e", "e"],
  ]);
  assert.deepEqual(out[0].keys, ["h0", "h1", "h2"]);
});

test("compressLines (TC7.15): empty, No agents, an empty heading, plain lines unchanged; not a list is an error; input untouched", () => {
  assert.deepEqual(compressLines([]), []);
  assert.deepEqual(compressLines([EMPTY]), [EMPTY]);
  const lone = heading("cao:cao-local", "cao-local", 0);
  const remote = { key: "agent:m2/t1", kind: "agent", parts: ["x"], depth: 0, mark: "ring", target: { address: "m2/t1", hasPane: true } };
  const plain = [lone, remote];
  const before = JSON.stringify(plain);
  const out = compressLines(plain);
  assert.deepEqual(out, plain);
  assert.notEqual(out[0], plain[0], "new line objects");
  assert.equal(JSON.stringify(plain), before);
  for (const bad of [null, "x"]) assert.equal(compressLines(bad).kind, "error");
});

test("lineHas (TC7.16) and U6 on merged lines: the mark (#46: the focused supervisor's merged line), revealKeys, teamRange", () => {
  const lines = t74({ options: { focus: "cao-local/s" } }).lines;
  assert.deepEqual(marked(lines), [["cao:cao-A", true]]);
  assert.deepEqual(revealKeys(lines, "cao:cao-A"), ["cao:cao-A"]);
  assert.deepEqual(teamRange(lines, "cao:cao-A"), { first: 0, last: 2 });
  const tgt = { address: "cao-local/s", hasPane: false };
  const chain = [
    { key: "m:a", keys: ["m:a", "m:b"], kind: "merged-heading", parts: ["a", "b"], depth: 0, mark: "none", target: null, folded: false },
    { key: "x:1", keys: ["x:1", "cao:cao-A"], kind: "merged-agent", parts: ["x", "cao-A"], depth: 1, mark: "ring", target: tgt },
    { key: "agent:w", kind: "agent", parts: ["w"], depth: 2, mark: "ring", target: { address: "w", hasPane: false } },
    heading("h:z", "z", 0),
  ];
  assert.deepEqual(revealKeys(chain, "cao:cao-A"), ["cao:cao-A", "x:1", "m:a", "m:b"]);
  assert.deepEqual(teamRange(chain, "cao:cao-A"), { first: 1, last: 2 });
  assert.equal(lineHas(chain[1], "x:1"), true);
  assert.equal(lineHas(chain[1], "cao:cao-A"), true);
  assert.equal(lineHas(chain[2], "cao:cao-A"), false);
  assert.equal(lineHas(chain[3], "h:z"), true);
  for (const bad of [null, "x", undefined]) assert.equal(lineHas(bad, "h:z"), false);
});

test("buildTree compress (TC7.17, Q117 A): a stored fold on a merged-agent's heading waits; it folds the heading after a split", () => {
  const folds = { "cao:cao-A": true };
  const before = JSON.stringify(folds);
  const merged = t74({ folds }).lines;
  assert.equal(merged[0].kind, "merged-agent");
  assert.ok(!merged[0].folded);
  assert.equal(merged.length, 3, "workers shown");
  assert.deepEqual(clickAction(merged[0]), { command: "terminal.peek", args: { terminal: "cao-local/s" } });
  const other = caoRaw("o", { profile: "developer", window: "o" });
  const splitTerms = team(sup("s"), wrk("w1", "s"), wrk("w2", "s", { state: "blocked" }), other);
  const split = caoTree(splitTerms, { folds, options: { compress: true } }).lines;
  assert.deepEqual(cut(split), [["heading", 0, "cao-A", "cao:cao-A"]]);
  assert.equal(split[0].folded, true);
  assert.ok(!t74({ folds }).lines[0].folded);
  assert.equal(t74({ folds }).lines.length, 3);
  assert.equal(JSON.stringify(folds), before);
});

test("buildTree compress (TC7.19): an orphan sub-agent alone in its folder is a merged-agent named by the folder only", () => {
  const { lines } = subWorld({ agents: [], raw: [subRec("o", "t99", { cwd: "/g", name: "helper-o" })], options: { compress: true } });
  assert.deepEqual(cut(lines), [["merged-agent", 0, "g", "o"]]);
  assert.equal(lines[0].agentName, "helper-o");
  assert.equal(lines[0].isSub, true);
});

// ---------- U8: time in state ----------
const NOW = 1797500000000;
const lineOf = (lines, address) => lines.find((l) => (l.kind === "agent" || l.kind === "merged-agent") && l.target?.address === address);
// "shows X at t": the line's timeAt drawn at t, as tree-side draws it
const shows = (line, t) => formatAge(t - line.timeAt);
const W = "cao-local/w";
const workerTerms = (state) => team(sup("s"), wrk("w", "s", { state }));

test("formatAge (TC8.1, AC6.2.1): 12 s, 5 min, 2 h, 3 d", () => {
  assert.deepEqual([12_000, 300_000, 7_200_000, 259_200_000].map(formatAge), ["12s", "5m", "2h", "3d"]);
});

test("formatAge (TC8.2): the largest whole unit, rounded down, at each edge", () => {
  assert.deepEqual([59_999, 60_000, 119_999, 0, 3_599_999, 3_600_000, 86_399_999, 86_400_000, 120 * 86_400_000].map(formatAge), [
    "59s",
    "1m",
    "1m",
    "0s",
    "59m",
    "1h",
    "23h",
    "1d",
    "120d",
  ]);
});

test("formatAge (TC8.3): not a finite number is null; a negative time is 0s", () => {
  for (const bad of [null, undefined, NaN, Infinity, "5"]) assert.equal(formatAge(bad), null, String(bad));
  assert.equal(formatAge(-5_000), "0s");
});

test("buildTree (TC8.4, AC6.2.2): an agent with since counts from since", () => {
  const since = NOW - 300_000;
  const { lines } = buildTree({ agents: [local("t1", "/f", { since })], home: HOME, seen: new Map() });
  assert.equal(lineOf(lines, "t1").timeAt, since);
  assert.equal(shows(lineOf(lines, "t1"), NOW), "5m");
});

test("seenStep and buildTree (TC8.5, AC6.2.2): a no-pane CAO worker at load has no time", () => {
  const seen = seenStep(new Map(), [{ address: W, state: "working" }], NOW);
  assert.deepEqual(seen.get(W), { state: "working", at: null });
  const { lines } = caoTree(workerTerms("working"), { seen });
  assert.equal(lineOf(lines, W).timeAt, null);
});

test("seenStep and buildTree (TC8.6, AC6.2.2): the worker's next status starts its time at 0s, counting up", () => {
  const t1 = NOW + 7_000;
  const seen = seenStep(seenStep(new Map(), [{ address: W, state: "working" }], NOW), [{ address: W, state: "idle" }], t1);
  assert.deepEqual(seen.get(W), { state: "idle", at: t1 });
  const line = lineOf(caoTree(workerTerms("idle"), { seen }).lines, W);
  assert.equal(line.timeAt, t1);
  assert.equal(shows(line, t1), "0s");
  assert.equal(shows(line, t1 + 42_000), "42s");
});

test("seenStep and buildTree (TC8.7, AC6.2.3): after a restart the worker has no time; an agent with since keeps its time", () => {
  const since = NOW - 90_000;
  const records = [
    { address: W, state: "idle" },
    { address: "t1", state: "idle" },
  ];
  const seen = seenStep(new Map(), records, NOW);
  const { lines } = caoTree(workerTerms("idle"), { agents: [local("t1", "/f", { since })], seen });
  assert.equal(lineOf(lines, W).timeAt, null);
  assert.equal(lineOf(lines, "t1").timeAt, since);
});

test("seenStep (TC8.8): same state keeps the entry; unknown is no status; a gone address drops; the first record wins; no mutation", () => {
  const a = seenStep(new Map(), [{ address: "x", state: "idle" }], 1);
  const b = seenStep(a, [{ address: "x", state: "idle" }], 2);
  assert.equal(b.get("x"), a.get("x"), "the same entry object");
  assert.notEqual(b, a, "a new Map");
  const u = seenStep(seenStep(new Map(), [{ address: "x", state: "unknown" }], 1), [{ address: "x", state: "working" }], 2);
  assert.deepEqual(u.get("x"), { state: "working", at: null }, "unknown then working: first sight");
  assert.equal(seenStep(new Map(), [{ address: "x", state: "unknown" }], 1).has("x"), false);
  const w1 = seenStep(new Map(), [{ address: "x", state: "working" }], 1);
  const w2 = seenStep(w1, [{ address: "x", state: "unknown" }], 2);
  const w3 = seenStep(w2, [{ address: "x", state: "working" }], 3);
  assert.equal(w2.get("x"), w1.get("x"));
  assert.equal(w3.get("x"), w1.get("x"), "working, unknown, working: unchanged");
  const gone = seenStep(a, [{ address: "y", state: "idle" }], 3);
  assert.equal(gone.has("x"), false);
  const two = seenStep(
    new Map(),
    [
      { address: "x", state: "idle" },
      { address: "x", state: "working" },
    ],
    1,
  );
  assert.deepEqual(two.get("x"), { state: "idle", at: null });
  const before = [...a.entries()].map(([k, v]) => [k, { ...v }]);
  const recs = [{ address: "x", state: "done" }];
  const recsText = JSON.stringify(recs);
  const changed = seenStep(a, recs, 9);
  assert.deepEqual(changed.get("x"), { state: "done", at: 9 });
  assert.deepEqual([...a.entries()], before, "seen untouched");
  assert.equal(JSON.stringify(recs), recsText, "records untouched");
});

test("seenStep (#53, FR1.3): a render and a tick that see the same change keep one stamp", () => {
  const start = seenStep(new Map(), [{ address: "x", state: "idle" }], 1);
  const changed = [{ address: "x", state: "working" }];
  // Render stamps at T=10, tick sees the same state at 25; then the other way round: whichever is first sets T.
  const renderFirst = seenStep(seenStep(start, changed, 10), changed, 25);
  const tickFirst = seenStep(seenStep(start, changed, 10), changed, 11);
  assert.deepEqual(renderFirst.get("x"), { state: "working", at: 10 });
  assert.deepEqual(tickFirst.get("x"), { state: "working", at: 10 });
  const later = seenStep(renderFirst, [{ address: "x", state: "done" }], 40);
  assert.deepEqual(later.get("x"), { state: "done", at: 40 }, "a later change gets the later time");
});

test("seenStep (TC8.9): bad input: seen not a Map is empty; records not a list is an empty Map; now not a number stamps nothing", () => {
  assert.deepEqual(seenStep(null, [{ address: "x", state: "idle" }], 1).get("x"), { state: "idle", at: null });
  assert.equal(seenStep(new Map([["x", { state: "idle", at: null }]]), "x", 1).size, 0);
  const old = new Map([["x", { state: "idle", at: null }]]);
  assert.equal(seenStep(old, [{ address: "x", state: "working" }], NaN).get("x"), old.get("x"));
  assert.equal(seenStep(old, [null, { state: "idle" }], 1).size, 0);
});

test("buildTree compress (TC8.10, FR13.10): a merged agent line has its agent's time; heading and helpers lines have none", () => {
  const since = NOW - 20_000;
  const sub = { address: "t9", parent: "t1", machine: null, terminalId: "t9", folder: "/f", state: "idle", hasPane: false, isSub: true };
  const subAgents = { nested: new Map([["t1", [sub]]]), orphans: [] };
  const { lines } = squeezed([inMain("t1", { since })], { caoTerms: workerTerms("idle"), seen: new Map(), subAgents });
  const repo = lines.find((l) => lineHas(l, REPO_KEY));
  assert.equal(repo.kind, "merged-agent");
  assert.equal(repo.timeAt, since);
  const supLine = lines.find((l) => lineHas(l, "cao:cao-A"));
  assert.equal(supLine.kind, "merged-agent");
  assert.equal(supLine.timeAt, null);
  assert.ok(lines.some((l) => l.kind === "helpers"));
  for (const l of lines.filter((x) => x.kind !== "agent" && x.kind !== "merged-agent")) assert.ok(!Object.hasOwn(l, "timeAt"), l.key);
});

test("buildTree (TC8.11): a future since draws 0s; since null takes a seen change", () => {
  const t1 = NOW - 4_000;
  const seen = new Map([["t2", { state: "idle", at: t1 }]]);
  const agents = [local("t1", "/f", { since: NOW + 10_000 }), local("t2", "/f", { since: null })];
  const { lines } = buildTree({ agents, home: HOME, seen });
  assert.equal(shows(lineOf(lines, "t1"), NOW), "0s");
  assert.equal(lineOf(lines, "t2").timeAt, t1);
});

test("buildTree (TC8.12): a CAO agent with a pane takes its since from agents()", () => {
  const since = NOW - 3_600_000;
  const { lines } = caoTree(workerTerms("idle"), { agents: [local(W, "/f", { machine: "cao-local", since })], seen: new Map() });
  assert.equal(lineOf(lines, W).timeAt, since);
  assert.equal(shows(lineOf(lines, W), NOW), "1h");
});

test("buildTree (TC8.13): without a seen Map no line has timeAt; with one, only timeAt is added", () => {
  const strip = (lines) => lines.map((l) => Object.fromEntries(Object.entries(l).filter(([k]) => k !== "timeAt")));
  const builds = [
    (more) => squeezed([inMain("t1"), inMain("t2")], more),
    (more) => t74(more),
    (more) => subWorld({ agents: [named("t1")], raw: [terminal("t1"), subRec("t9", "t1")], ...more }),
    (more) => buildTree({ agents: [local("t1", "/f"), { ...local("m2/t3", null), machine: "m2" }], home: HOME, ...more }),
  ];
  for (const build of builds) {
    const plain = build({}).lines;
    for (const l of plain) assert.ok(!Object.hasOwn(l, "timeAt"), l.key);
    assert.deepEqual(strip(build({ seen: new Map() }).lines), plain);
  }
});

test("buildTree (TC8.14, Q127 A): a no-pane sub-agent counts from first seen; status_ms is not read", () => {
  const raw = (status) => [terminal("t1"), subRec("t9", "t1", { status, status_ms: NOW - 50_000 })];
  const seen0 = seenStep(new Map(), [{ address: "t9", state: "working" }], NOW);
  const at0 = lineOf(subWorld({ agents: [named("t1")], raw: raw("working"), seen: seen0 }).lines, "t9");
  assert.equal(at0.timeAt, null);
  const t1 = NOW + 9_000;
  const seen1 = seenStep(seen0, [{ address: "t9", state: "idle" }], t1);
  const at1 = lineOf(subWorld({ agents: [named("t1")], raw: raw("idle"), seen: seen1 }).lines, "t9");
  assert.equal(at1.timeAt, t1);
  assert.equal(shows(at1, t1 + 3_000), "3s");
});

test("tickPeriod (TC8.15, Q126 B): 1 s while a seconds time shows on a window not known hidden, else 15 s", () => {
  assert.equal(TREE_TICK_MS, 1_000);
  assert.equal(REFRESH_MS, 15_000);
  assert.equal(tickPeriod({ visible: true, seconds: true }), 1_000);
  assert.equal(tickPeriod({ visible: true, seconds: false }), 15_000);
  assert.equal(tickPeriod({ visible: false, seconds: true }), 15_000);
  assert.equal(tickPeriod({ visible: undefined, seconds: true }), 1_000);
  assert.equal(tickPeriod({}), 15_000);
  assert.equal(tickPeriod(undefined), 15_000);
});

test("hasSeconds (TC8.16): an agent or merged agent line drawing a seconds time; a future timeAt does not count", () => {
  const ln = (kind, timeAt) => ({ key: `k${timeAt}`, kind, depth: 0, mark: "dot", target: { address: "a", hasPane: true }, timeAt });
  assert.equal(hasSeconds([ln("agent", NOW - 12_000)], NOW), true);
  assert.equal(hasSeconds([ln("merged-agent", NOW - 30_000)], NOW), true);
  assert.equal(hasSeconds([ln("agent", null), ln("agent", NOW - 60_000), heading("h:x", "x", 0)], NOW), false);
  assert.equal(hasSeconds([ln("agent", NOW + 5_000)], NOW), false, "a future timeAt draws 0s but is no seconds time");
  assert.equal(hasSeconds(null, NOW), false);
  assert.equal(hasSeconds([ln("agent", NOW - 12_000)], NaN), false);
});

test("buildTree (TC8.17, R8.12): the published lines stay the same text across ticks; a new state changes them", () => {
  const t1 = NOW + 1_000;
  let seen = seenStep(seenStep(new Map(), [{ address: W, state: "working" }], NOW), [{ address: W, state: "idle" }], t1);
  const text = (s, state = "idle") => JSON.stringify(caoTree(workerTerms(state), { seen: s, options: { compress: true } }).lines);
  const first = text(seen);
  for (const t of [t1 + 1_000, t1 + 5_000]) {
    seen = seenStep(seen, [{ address: W, state: "idle" }], t);
    assert.equal(text(seen), first);
  }
  const t2 = t1 + 9_000;
  seen = seenStep(seen, [{ address: W, state: "working" }], t2);
  assert.notEqual(text(seen, "working"), first);
  assert.equal(lineOf(JSON.parse(text(seen, "working")), W).timeAt, t2);
});

// ---------- U10: machines ----------
// input.machines as toMachineList gives it ({name, local, home}); null is this computer. A remote entry carries its
// machine and its cache key is <machine>|<folder>. Lines are checked by shape (kind, depth, text, address or key).
const M = (...list) => list.map((m) => (m !== null && typeof m === "object" ? m : { name: m, local: m === null, home: null }));
const here = (id, folder, over = {}) => local(id, folder, { spaceName: id, ...over });
const onM = (machine, id, folder, over = {}) => local(`${machine}/${id}`, folder, { machine, spaceName: id, ...over });
const APP = "/x/app";
const appFacts = () => facts(`${APP}/.git`, APP, "main");
const R_REPOS = () => new Map([["|/w/r", facts("/w/r/.git", "/w/r", "main")]]);
const depth0 = (lines) => lines.filter((l) => l.depth === 0).map((l) => l.key);

test("buildTree (TC10.1, R10.1): without machines the lines are as before U10; a remote agent stays a plain depth-0 line", () => {
  const input = { agents: [here("t1", "/w/r"), onM("m2", "t2", "/srv")], repos: R_REPOS() };
  assert.deepEqual(shape(buildTree(input).lines), [
    ["heading", 0, "r", "repo:/w/r/.git"],
    ["heading", 1, "main", "wt:/w/r"],
    ["agent", 2, "t1", "t1"],
    ["agent", 0, "t2", "m2/t2"],
  ]);
});

test("buildTree (TC10.2, AC11.1.2): only this computer's agents and cao-local not configured: no machine line, the same build", () => {
  const input = { agents: [here("t1", "/w/r"), here("t2", "/x/f")], repos: R_REPOS(), home: HOME };
  assert.deepEqual(buildTree({ ...input, machines: M(null) }), buildTree(input));
  assert.deepEqual(buildTree({ ...input, machines: M(null, "m2") }), buildTree(input), "m2 listed with no agents");
});

test("buildTree (TC10.3, AC11.1.2, AC11.1.5): cao-local configured: its empty heading, then This computer, its lines one deeper", () => {
  const input = { agents: [here("t1", "/w/r"), here("t2", "/x/f")], repos: R_REPOS(), home: HOME };
  const base = buildTree(input).lines;
  assert.deepEqual(buildTree({ ...input, machines: M(null, "cao-local") }).lines, [
    heading("machine:cao-local", "cao-local", 0),
    heading("machine:", "This computer", 0),
    ...base.map((l) => ({ ...l, depth: l.depth + 1 })),
  ]);
});

test("buildTree (TC10.4, AC11.1.1): agents on m2 and on this computer: headings m2, This computer, each machine's lines under it", () => {
  assert.deepEqual(shape(buildTree({ agents: [here("t1", null), onM("m2", "t2", null)], machines: M(null, "m2") }).lines), [
    ["heading", 0, "m2", "machine:m2"],
    ["agent", 1, "t2", "m2/t2"],
    ["heading", 0, "This computer", "machine:"],
    ["agent", 1, "t1", "t1"],
  ]);
});

test("buildTree (TC10.5, AC11.1.2): only m2's agents, with facts: no machine heading; its repository keyed repo:m2|<dir> at depth 0", () => {
  const repos = new Map([[`m2|${APP}`, appFacts()]]);
  assert.deepEqual(shape(buildTree({ agents: [onM("m2", "t2", APP)], repos, machines: M(null, "m2") }).lines), [
    ["heading", 0, "app", `repo:m2|${APP}/.git`],
    ["heading", 1, "main", `wt:m2|${APP}`],
    ["agent", 2, "t2", "m2/t2"],
  ]);
});

test("buildTree (TC10.6, AC7.1.1, AC11.1.5): machine headings by label, ignoring case; this computer reads This computer", () => {
  const agents = [...["zeta", "Alpha", "cao-local", "m2"].map((m) => onM(m, "t1", null)), here("t9", null)];
  const { lines } = buildTree({ agents, machines: M("zeta", "Alpha", "cao-local", "m2", null) });
  assert.deepEqual(depth0(lines), ["machine:Alpha", "machine:cao-local", "machine:m2", "machine:", "machine:zeta"]);
  assert.deepEqual(
    lines.filter((l) => l.depth === 0).map((l) => l.parts[0]),
    ["Alpha", "cao-local", "m2", "This computer", "zeta"],
  );
});

test("buildTree (TC10.7, AC7.1.2, AC11.1.3, Q132 A): under cao-local its repositories, then folders, then CAO sessions by name", () => {
  const base = {
    repos: new Map([["cao-local|/w/r", facts("/w/r/.git", "/w/r", "main")]]),
    caoTerms: team(sup("s1", { session: "cao-b" }), sup("s2", { session: "cao-a" })),
    machines: M(null, "cao-local"),
  };
  const under = (agents) =>
    buildTree({ ...base, agents })
      .lines.filter((l) => l.depth === 1)
      .map((l) => l.key);
  const r = onM("cao-local", "t1", "/w/r");
  assert.deepEqual(under([r]), ["repo:cao-local|/w/r/.git", "cao:cao-a", "cao:cao-b"]);
  assert.deepEqual(under([r, onM("cao-local", "t2", "/n/notes")]), [
    "repo:cao-local|/w/r/.git",
    "dir:cao-local|/n/notes",
    "cao:cao-a",
    "cao:cao-b",
  ]);
  assert.deepEqual(depth0(buildTree({ ...base, agents: [r] }).lines), ["machine:cao-local"]);
});

test("buildTree (TC10.8, AC11.1.2, Q44 B): cao-local unavailable with no CAO terms: its heading stays, empty", () => {
  const machines = M(null, { name: "cao-local", local: false, home: null, layout: "unavailable" });
  assert.deepEqual(shape(buildTree({ agents: [here("t1", null)], machines }).lines), [
    ["heading", 0, "cao-local", "machine:cao-local"],
    ["heading", 0, "This computer", "machine:"],
    ["agent", 1, "t1", "t1"],
  ]);
});

test("buildTree compress (TC10.9, FR13.1, #45): m2 keeps its line, its one chain one merged agent line below; cao-local and This computer too", () => {
  const repos = new Map([
    [`m2|${APP}`, appFacts()],
    ["|/w/a", facts("/w/a/.git", "/w/a", "main")],
    ["|/w/b", facts("/w/b/.git", "/w/b", "main")],
  ]);
  const agents = [onM("m2", "t2", APP), here("t1", "/w/a"), here("t3", "/w/b")];
  const { lines } = buildTree({ agents, repos, machines: M(null, "cao-local", "m2"), options: { compress: true } });
  assert.deepEqual(cut(lines), [
    ["heading", 0, "cao-local", "machine:cao-local"],
    ["heading", 0, "m2", "machine:m2"],
    ["merged-agent", 1, ["app", "main"].join(PART_SEP), "m2/t2"],
    ["heading", 0, "This computer", "machine:"],
    ["merged-agent", 1, ["a", "main"].join(PART_SEP), "t1"],
    ["merged-agent", 1, ["b", "main"].join(PART_SEP), "t3"],
  ]);
  assert.deepEqual(lines[1], heading("machine:m2", "m2", 0));
  assert.deepEqual(lines[2].keys, [`repo:m2|${APP}/.git`, `wt:m2|${APP}`]);
});

test("buildTree compress (TC10.10, AC11.1.5, #45): This computer keeps its line; one repository, worktree and agent merge below it", () => {
  const { lines } = buildTree({
    agents: [here("t1", "/w/r")],
    repos: R_REPOS(),
    machines: M(null, "cao-local"),
    options: { compress: true },
  });
  assert.deepEqual(cut(lines), [
    ["heading", 0, "cao-local", "machine:cao-local"],
    ["heading", 0, "This computer", "machine:"],
    ["merged-agent", 1, ["r", "main"].join(PART_SEP), "t1"],
  ]);
});

test("buildTree (TC10.11, R10.9): the same folder on two machines: one repository under each, keyed apart", () => {
  const repos = new Map([
    [`|${APP}`, appFacts()],
    [`m2|${APP}`, appFacts()],
  ]);
  assert.deepEqual(shape(buildTree({ agents: [here("t1", APP), onM("m2", "t2", APP)], repos, machines: M(null, "m2") }).lines), [
    ["heading", 0, "m2", "machine:m2"],
    ["heading", 1, "app", `repo:m2|${APP}/.git`],
    ["heading", 2, "main", `wt:m2|${APP}`],
    ["agent", 3, "t2", "m2/t2"],
    ["heading", 0, "This computer", "machine:"],
    ["heading", 1, "app", `repo:${APP}/.git`],
    ["heading", 2, "main", `wt:${APP}`],
    ["agent", 3, "t1", "t1"],
  ]);
});

test("buildTree (TC10.12, R10.10): m2's agents with no facts under m2's folders, ~ at m2's home; an unknown home names no ~", () => {
  const agents = [onM("m2", "t1", "/h/a"), onM("m2", "t2", "/h/n/b")];
  assert.deepEqual(shape(buildTree({ agents, machines: M(null, { name: "m2", local: false, home: "/h" }) }).lines), [
    ["heading", 0, "~", "dir:m2|/h"],
    ["heading", 1, "a", "dir:m2|/h/a"],
    ["agent", 2, "t1", "m2/t1"],
    ["heading", 1, "n", "dir:m2|/h/n"],
    ["heading", 2, "b", "dir:m2|/h/n/b"],
    ["agent", 3, "t2", "m2/t2"],
  ]);
  assert.equal(buildTree({ agents, machines: M(null, "m2"), home: "/h" }).lines[0].parts[0], "h", "this computer's home is not m2's");
});

test("buildTree (TC10.13, FR7.2): a fold holds with machine headings hidden or shown; machine:m2 folds m2; order keeps its agents", () => {
  const agents = [here("t1", "/w/r")];
  for (const machines of [M(null), M(null, "cao-local")]) {
    const lines = buildTree({ agents, repos: R_REPOS(), machines, folds: { "repo:/w/r/.git": true } }).lines;
    assert.equal(lines.find((l) => l.key === "repo:/w/r/.git").folded, true);
    assert.ok(!lines.some((l) => l.kind === "agent"));
  }
  const both = [...agents, onM("m2", "t2", null)];
  const folded = buildTree({ agents: both, repos: R_REPOS(), machines: M(null, "m2"), folds: { "machine:m2": true } });
  assert.equal(folded.lines.find((l) => l.key === "machine:m2").folded, true);
  assert.ok(!folded.lines.some((l) => l.target?.address === "m2/t2"));
  assert.deepEqual(folded.order, ["m2/t2", "t1"]);
  const hidden = buildTree({ agents, repos: R_REPOS(), machines: M(null, "m2"), folds: { "machine:m2": true } }).lines;
  assert.deepEqual(hidden, buildTree({ agents, repos: R_REPOS() }).lines);
});

test("revealKeys (TC10.14, AC11.1.3): a CAO session under cao-local reveals machine:cao-local too", () => {
  const { lines } = buildTree({ agents: [here("t1", null)], caoTerms: team(sup("sa")), machines: M(null, "cao-local") });
  assert.deepEqual(revealKeys(lines, "cao:cao-A"), ["cao:cao-A", "machine:cao-local"]);
});

test("buildTree (TC10.15, AC7.1.1): order follows the machines", () => {
  const agents = [here("t1", null), onM("cao-local", "t2", null), onM("m2", "t3", null)];
  assert.deepEqual(buildTree({ agents, machines: M(null, "cao-local", "m2") }).order, ["cao-local/t2", "m2/t3", "t1"]);
});

test("dueLookups and lookupRepo (TC10.16, FR3.8): a remote key is due; on goes to exec only for a remote lookup", async () => {
  assert.deepEqual(dueLookups([onM("m2", "t1", "/w/remote")], new Map(), 0), ["m2|/w/remote"]);
  const { exec, calls } = gitStub(Object.fromEntries([REPO_TOP, ans(BRANCH, 0, "main\n")]));
  assert.equal((await lookupRepo(exec, "/w/r", { timeout: 5000, on: null })).kind, "facts");
  assert.equal((await lookupRepo(exec, "/w/r", { timeout: 5000, on: "m2" })).kind, "facts");
  assert.deepEqual(
    calls.map((c) => c[2]),
    [
      { cwd: "/w/r", timeout: 5000 },
      { cwd: "/w/r", timeout: 5000 },
      { cwd: "/w/r", timeout: 5000, on: "m2" },
      { cwd: "/w/r", timeout: 5000, on: "m2" },
    ],
  );
});

test("dueLookups (TC10.17, Q135 C): a remote key with facts is not looked up again; a failed one is after 15 s; local as U2", () => {
  const at = 1000;
  const cache = new Map([
    ["m2|/a", { state: "facts", token: 1, at, facts: FACTS }],
    ["m2|/b", { state: "failed", token: 1, at }],
    ["|/c", { state: "facts", token: 1, at, facts: FACTS }],
  ]);
  const entries = [onM("m2", "t1", "/a"), onM("m2", "t2", "/b"), here("t3", "/c")];
  assert.deepEqual(dueLookups(entries, cache, at + STALE_MS + 1), ["|/c", "m2|/b"]);
  assert.deepEqual(dueLookups(entries, cache, at + STALE_MS - 1), []);
});

test("buildTree (TC10.18): bad machines: not a list is the pre-U10 build; a bad name is skipped; an unlisted machine is headed", () => {
  const input = { agents: [here("t1", null), onM("m3", "t2", null)] };
  assert.deepEqual(buildTree({ ...input, machines: "x" }), buildTree(input));
  assert.deepEqual(depth0(buildTree({ ...input, machines: [{ name: 5 }, ...M(null, "m2")] }).lines), ["machine:m3", "machine:"]);
  assert.deepEqual(
    buildTree({ agents: [here("t1", null)], machines: [{ name: 5 }, ...M(null)] }),
    buildTree({ agents: [here("t1", null)] }),
  );
  const caoX = buildTree({ agents: [here("t1", null)], machines: M(null, "cao-x", "cao-local"), props: { machine: "cao-x" } }).lines;
  assert.deepEqual(depth0(caoX), ["machine:cao-x", "machine:"]);
});

test("buildTree (TC10.19, R10.13): a remote sub-agent of a local starter stays under it and heads no machine", () => {
  const w = subWorld({
    agents: [named("t6")],
    raw: [terminal("t6", { cwd: "/f" }), subRec("m2/t8", "t6", { name: "h" })],
    machines: M(null, "m2"),
  });
  assert.deepEqual(shape(w.lines), [
    ["heading", 0, "f", "dir:|/f"],
    ["agent", 1, "t6", "t6"],
    ["helpers", 2, "1 helper", "helpers:t6"],
    ["agent", 2, "h", "m2/t8"],
  ]);
});

test("buildTree (TC10.20, Q134 C): no agents and cao-local configured: its empty heading, then No agents; not configured: No agents", () => {
  assert.deepEqual(buildTree({ agents: [], machines: M(null, "cao-local") }), {
    lines: [heading("machine:cao-local", "cao-local", 0), EMPTY],
    order: [],
    tops: [],
  });
  assert.deepEqual(buildTree({ agents: [], machines: M(null) }), { lines: [EMPTY], order: [], tops: [] });
});

test("readHome, homeStep (TC10.21, R10.11): an absolute first line only; pending with a token; late answers dropped; expiry; prune", () => {
  assert.equal(readHome({ code: 0, stdout: "/h\n" }), "/h");
  for (const bad of [{ code: 1, stdout: "/h\n" }, { failed: "x" }, { code: 0, stdout: "rel\n" }, { code: 0 }, null])
    assert.equal(readHome(bad), null, JSON.stringify(bad));
  const started = homeStep(new Map(), { type: "start", name: "m2", now: 0 });
  assert.deepEqual(started.get("m2"), { state: "pending", token: 1, at: 0, fails: 0, home: null });
  const read = homeStep(started, { type: "done", name: "m2", token: 1, home: "/h", now: 1000 });
  assert.deepEqual(read.get("m2"), { state: "home", home: "/h", token: 1, at: 1000, fails: 0 });
  assert.equal(started.get("m2").state, "pending", "the map given is left alone");
  assert.equal(homeStep(started, { type: "done", name: "m2", token: 0, home: "/x", now: 1000 }), started, "late");
  assert.deepEqual(homeStep(started, { type: "done", name: "m2", token: 1, home: null, now: 500 }).get("m2"), {
    state: "failed",
    home: null,
    token: 1,
    at: 500,
    fails: 1,
  });
  assert.equal(homeStep(started, { type: "expire", now: 20_000 }).get("m2").state, "pending");
  const expired = homeStep(started, { type: "expire", now: 20_001 });
  assert.deepEqual(expired.get("m2"), { state: "failed", home: null, token: 1, at: 20_001, fails: 1 });
  assert.equal(homeStep(expired, { type: "done", name: "m2", token: 1, home: "/h", now: 21_000 }), expired, "late after expiry");
  assert.deepEqual(homeStep(expired, { type: "start", name: "m2", now: 40_000 }).get("m2"), {
    state: "pending",
    token: 2,
    at: 40_000,
    fails: 1,
    home: null,
  });
  const two = homeStep(read, { type: "start", name: "m9", now: 0 });
  assert.deepEqual([...homeStep(two, { type: "prune", names: [null, "m2"] }).keys()], ["m2"]);
  assert.equal(homeStep(two, { type: "prune", names: "x" }), two);
  assert.equal(homeStep(two, { type: "other" }), two);
  assert.equal(homeStep("bad", { type: "start", name: "m2", now: 0 }).get("m2").token, 1);
});

test("dueHomes (TC10.21, Q137 A): ready remote machines with no entry or a failure past its wait (15 s doubling to 240 s), at most 2", () => {
  const now = 1_000_000;
  const ready = (name, layout = "ready") => ({ name, layout });
  const failed = (at, fails) => ({ state: "failed", home: null, token: 1, at, fails });
  const homes = new Map([
    ["m2", { state: "home", home: "/h", token: 1, at: 0, fails: 0 }],
    ["m5", failed(now - 15_001, 1)],
    ["m6", failed(now - 1_000, 1)],
  ]);
  const list = [ready(null), ready("m2"), ready("m3"), ready("m4", "loading"), ready("m5"), ready("m6")];
  assert.deepEqual(dueHomes(list, homes, now), ["m3", "m5"]);
  const pending = { state: "pending", home: null, token: 1, at: now - 30_000, fails: 0 };
  assert.deepEqual(dueHomes([ready("m7")], new Map([["m7", pending]]), now), [], "pending is never due");
  for (const [fails, wait] of [
    [3, 60_000],
    [5, 240_000],
    [9, 240_000],
  ]) {
    assert.deepEqual(dueHomes([ready("m8")], new Map([["m8", failed(now - wait + 1, fails)]]), now), [], `${fails}`);
    assert.deepEqual(dueHomes([ready("m8")], new Map([["m8", failed(now - wait, fails)]]), now), ["m8"], `${fails}`);
  }
  const onePending = new Map([...homes, ["mp", { ...pending, at: now }]]);
  assert.deepEqual(dueHomes([ready("m3"), ready("m5"), ready("m9")], onePending, now), ["m3"]);
  assert.deepEqual(dueHomes("bad", homes, now), []);
  assert.deepEqual(dueHomes(list, "bad", now), []);
});

test("buildTree (TC10.22, Q136 A): same-name repositories on two machines both keep the name; on one machine the later shows its parent", () => {
  const rf = (dir) => facts(`${dir}/.git`, dir, "main");
  const repos = new Map([
    ["m2|/a/herdr-config", rf("/a/herdr-config")],
    ["|/b/herdr-config", rf("/b/herdr-config")],
    ["|/c/rs/herdr-config", rf("/c/rs/herdr-config")],
  ]);
  const labels = (agents) =>
    buildTree({ agents, repos, machines: M(null, "m2") })
      .lines.filter((l) => l.key.startsWith("repo:"))
      .map((l) => l.parts[0]);
  const two = [onM("m2", "t1", "/a/herdr-config"), here("t2", "/b/herdr-config")];
  assert.deepEqual(labels(two), ["herdr-config", "herdr-config"]);
  assert.deepEqual(labels([...two, here("t3", "/c/rs/herdr-config")]), ["herdr-config", "herdr-config", "rs/herdr-config"]);
});

test("toMachineList (TC10.23): machines() with homes: this computer's home(), a remote home once read, else null", () => {
  const homes = new Map([
    ["m2", { state: "home", home: "/h", token: 1, at: 0, fails: 0 }],
    ["m3", { state: "pending", home: null, token: 1, at: 0, fails: 0 }],
  ]);
  const list = [{ name: null }, { name: "m2", layout: "ready" }, { name: "m3", layout: "ready" }, { name: 5 }, null];
  assert.deepEqual(toMachineList(list, homes, "/home/o"), [
    { name: null, local: true, home: "/home/o" },
    { name: "m2", local: false, home: "/h" },
    { name: "m3", local: false, home: null },
  ]);
  assert.deepEqual(toMachineList([{ name: "m2" }], "bad", ""), [{ name: "m2", local: false, home: null }]);
  assert.deepEqual(toMachineList([{ name: null }], new Map(), ""), [{ name: null, local: true, home: null }]);
  assert.deepEqual(toMachineList("bad", homes, "/home/o"), []);
});

test("buildTree (TC10.24, Q133 A): only cao-local's CAO sessions: only its heading; an agent on m2 adds m2, no This computer", () => {
  const caoTerms = team(sup("s1"));
  const machines = M(null, "cao-local", "m2");
  assert.deepEqual(depth0(buildTree({ agents: [], caoTerms, machines }).lines), ["machine:cao-local"]);
  assert.deepEqual(depth0(buildTree({ agents: [onM("m2", "t1", null)], caoTerms, machines }).lines), ["machine:cao-local", "machine:m2"]);
});

test("dueLookups (TC10.25, R10.18): local keys first; at most 4 in flight, at most 2 of them remote", () => {
  const entries = [
    onM("m2", "t1", "/a"),
    onM("m2", "t2", "/b"),
    onM("m2", "t3", "/c"),
    here("t4", "/x"),
    here("t5", "/y"),
    here("t6", "/z"),
  ];
  assert.deepEqual(dueLookups(entries, new Map(), 0), ["|/x", "|/y", "|/z", "m2|/a"]);
  const remote = steps(new Map(), { type: "start", key: "m2|/a", now: 0 }, { type: "start", key: "m2|/b", now: 0 });
  assert.deepEqual(dueLookups(entries, remote, 0), ["|/x", "|/y"]);
  const full = steps(new Map(), ...["/p", "/q", "/r", "/s"].map((f) => ({ type: "start", key: `|${f}`, now: 0 })));
  assert.deepEqual(dueLookups(entries, full, 0), []);
  const oneRemote = steps(new Map(), { type: "start", key: "m2|/a", now: 0 });
  assert.deepEqual(dueLookups(entries.slice(0, 3), oneRemote, 0), ["m2|/b"]);
});

// ---------- U12: CAO failure states (functional-spec.md, Test cases 1-13, 11a) ----------

const T0 = 1797500000000;
const fresh = (cao, now = T0, sawCheck = false) => caoFreshness({ cao, now, sawCheck });

test("caoFreshness (U12 test 1): unreachable wins over a fresh checkedAt", () => {
  assert.deepEqual(fresh({ auth: false, unreachable: true, checkedAt: T0 }), { state: "unreachable", sawCheck: true });
  assert.deepEqual(fresh({ unreachable: true }, T0, false), { state: "unreachable", sawCheck: false });
  assert.deepEqual(fresh({ unreachable: true }, T0, true), { state: "unreachable", sawCheck: true });
});

test("caoFreshness (U12 test 2, FR12.5): checkedAt 30 000 ms old is ok, 30 001 ms old is stale; sawCheck becomes true", () => {
  assert.equal(FRESH_MS, 30_000);
  assert.deepEqual(fresh({ unreachable: false, checkedAt: T0 - FRESH_MS }), { state: "ok", sawCheck: true });
  assert.deepEqual(fresh({ unreachable: false, checkedAt: T0 - FRESH_MS - 1 }), { state: "stale", sawCheck: true });
  assert.deepEqual(fresh({ unreachable: false, checkedAt: T0 }), { state: "ok", sawCheck: true });
});

test("caoFreshness (U12 test 3, CT3): a missing checkedAt is ok before one is seen, stale after", () => {
  assert.deepEqual(fresh({ auth: false, unreachable: false }, T0, false), { state: "ok", sawCheck: false });
  assert.deepEqual(fresh({ auth: false, unreachable: false }, T0, true), { state: "stale", sawCheck: true });
});

test("caoFreshness (U12 test 4, R12.7): a non-number checkedAt, a null or bad caowin.cao, a future checkedAt; never throws", () => {
  assert.deepEqual(fresh({ unreachable: false, checkedAt: String(T0) }, T0, false), { state: "ok", sawCheck: false });
  assert.deepEqual(fresh({ unreachable: false, checkedAt: NaN }, T0, true), { state: "stale", sawCheck: true });
  for (const bad of [null, undefined, "x", 5, []]) {
    assert.deepEqual(fresh(bad, T0, false), { state: "ok", sawCheck: false }, JSON.stringify(bad));
    assert.deepEqual(fresh(bad, T0, true), { state: "stale", sawCheck: true }, JSON.stringify(bad));
  }
  assert.deepEqual(fresh({ unreachable: "yes", checkedAt: T0 }), { state: "ok", sawCheck: true }, "only true is unreachable");
  assert.deepEqual(fresh({ unreachable: false, checkedAt: T0 + 60_000 }), { state: "ok", sawCheck: true }, "a future time is ok");
  assert.deepEqual(caoFreshness(), { state: "ok", sawCheck: false });
  assert.deepEqual(caoFreshness({ cao: { checkedAt: T0 }, now: "bad" }), { state: "ok", sawCheck: true }, "no clock: not stale");
});

// U12 (FR12.2, FR12.5, Q143 A): cao-local with a normal agent n in repository /r and CAO session cao-A (supervisor s,
// workers w1 and w2), uncompressed, so no line merges.
const U12_MACHINES = () => M(null, "cao-local");
const u12Repos = () => new Map([["cao-local|/r", facts("/r/.git", "/r", "main")]]);
const u12Terms = () => team(sup("s"), wrk("w1", "s"), wrk("w2", "s"));
const u12Build = (options = {}, more = {}) =>
  buildTree({ agents: [onM("cao-local", "n", "/r")], caoTerms: u12Terms(), repos: u12Repos(), machines: U12_MACHINES(), options, ...more });
const dimKeys = (lines) => lines.filter((l) => Object.hasOwn(l, "dim")).map((l) => [l.key, l.dim]);
const U12_CAO_KEYS = ["cao:cao-A", "agent:cao-local/s", "agent:cao-local/w1", "agent:cao-local/w2"];

test("buildTree (U12 test 5, Q143 A): unreachable dims the CAO session heading, supervisor and workers; not cao-local, n, its repository", () => {
  const { lines } = u12Build({ cao: "unreachable" });
  assert.deepEqual(
    shape(lines),
    [
      ["heading", 0, "cao-local", "machine:cao-local"],
      ["heading", 1, "r", "repo:cao-local|/r/.git"],
      ["heading", 2, "main", "wt:cao-local|/r"],
      ["agent", 3, "n", "cao-local/n"],
      ["heading", 1, "cao-A", "cao:cao-A"],
      ["agent", 2, "s", "cao-local/s"],
      ["agent", 3, "w1", "cao-local/w1"],
      ["agent", 3, "w2", "cao-local/w2"],
    ],
    "no line merges",
  );
  assert.deepEqual(
    dimKeys(lines),
    U12_CAO_KEYS.map((k) => [k, true]),
  );
});

test("buildTree (U12 test 6, FR12.5): stale dims the same lines as unreachable", () => {
  assert.deepEqual(dimKeys(u12Build({ cao: "stale" }).lines), dimKeys(u12Build({ cao: "unreachable" }).lines));
});

test("buildTree (U12 test 7, NFR3.2): ok, none, absent or an unknown cao gives no dim and the same lines", () => {
  const plain = u12Build();
  for (const cao of ["ok", "none", undefined, "down", 5]) assert.deepEqual(u12Build({ cao }), plain, String(cao));
  assert.deepEqual(dimKeys(plain.lines), []);
});

test("buildTree (U12 test 8, #45): compressed, cao-s1 <dot> supervisor is dimmed; the machine line and a merged normal line are not", () => {
  const caoTerms = team(sup("s1", { session: "cao-s1" }));
  const { lines } = buildTree({
    agents: [here("t1", "/f")],
    caoTerms,
    machines: U12_MACHINES(),
    options: { compress: true, cao: "unreachable" },
  });
  const caoLine = lines.find((l) => lineHas(l, "cao:cao-s1"));
  assert.equal(caoLine.kind, "merged-agent");
  assert.deepEqual(caoLine.parts, ["cao-s1", "supervisor"]);
  assert.equal(caoLine.depth, 1);
  assert.equal(caoLine.dim, true);
  const machine = lines.find((l) => l.key === "machine:cao-local");
  assert.equal(machine.kind, "heading");
  assert.equal(Object.hasOwn(machine, "dim"), false);
  const plain = lines.find((l) => lineHas(l, "dir:|/f"));
  assert.equal(plain.kind, "merged-agent");
  assert.equal(Object.hasOwn(plain, "dim"), false);
  // #45: the CAO machine with only cao-s2's two-agent team no longer merges into one heading: the machine line is
  // not a CAO line, so not dimmed; the CAO session heading and its two agents are
  const two = buildTree({
    agents: [],
    caoTerms: team(sup("s2", { session: "cao-s2" }), sup("s3", { session: "cao-s2" })),
    machines: U12_MACHINES(),
    options: { compress: true, cao: "stale" },
  }).lines;
  assert.deepEqual(
    two.map((l) => [l.kind, l.key, l.dim]),
    [
      ["heading", "machine:cao-local", undefined],
      ["heading", "cao:cao-s2", true],
      ["agent", "agent:cao-local/s2", true],
      ["agent", "agent:cao-local/s3", true],
    ],
  );
});

test("buildTree (U12 test 9, Q143 A): a sub-agent under a CAO worker, and its helpers line, are not dimmed", () => {
  const terms = u12Terms();
  const subs = toSubAgentEntries([subRec("t9", "cao-local/w1")], []);
  const placement = placeSubAgents(
    subs,
    terms.map((t) => t.address),
  );
  const { lines } = u12Build({ cao: "unreachable" }, { subAgents: placement });
  assert.ok(lines.some((l) => l.key === "helpers:cao-local/w1" && !Object.hasOwn(l, "dim")));
  assert.ok(lines.some((l) => l.key === "agent:t9" && l.isSub === true && !Object.hasOwn(l, "dim")));
  assert.deepEqual(
    dimKeys(lines),
    U12_CAO_KEYS.map((k) => [k, true]),
  );
});

test("buildTree (U12 test 10): a folded CAO session heading is dimmed; order and the mark do not change with cao", () => {
  const more = { folds: { "cao:cao-A": true } };
  const opts = { focus: "cao-local/w1" }; // #46: the focused worker under the folded heading marks the heading
  const plain = u12Build(opts, more);
  const stale = u12Build({ ...opts, cao: "stale" }, more);
  assert.deepEqual(stale.order, plain.order);
  assert.deepEqual(dimKeys(stale.lines), [["cao:cao-A", true]], "the hidden lines stay hidden");
  const heading = stale.lines.find((l) => l.key === "cao:cao-A");
  assert.equal(heading.folded, true);
  assert.equal(heading.marked, true);
  assert.deepEqual(
    stale.lines.map((l) => Object.fromEntries(Object.entries(l).filter(([k]) => k !== "dim"))),
    plain.lines,
  );
});

test("treeSessionsHead (U12 test 11, Q144 A): unreachable titles Sessions (unreachable), tip unchanged; reachable gives the input", () => {
  const tip = "Sessions 1 of 3 \u00b7 filter: replied";
  assert.deepEqual(treeSessionsHead({ title: "Sessions 1 of 3", tip, unreachable: true }), { title: "Sessions (unreachable)", tip });
  assert.deepEqual(treeSessionsHead({ title: "Sessions", tip: "Sessions", unreachable: true }), {
    title: "Sessions (unreachable)",
    tip: "Sessions",
  });
  assert.deepEqual(treeSessionsHead({ title: "Sessions 1 of 3", tip, unreachable: false }), { title: "Sessions 1 of 3", tip });
  assert.deepEqual(treeSessionsHead({ title: "Sessions", tip: "Sessions" }), { title: "Sessions", tip: "Sessions" });
});

test("healthStamp (U12 test 11a, W1 step 4): now for a call that reached the server; null for anything else", () => {
  assert.equal(TREE_HEALTH_MS, 10_000);
  const reached = [
    { kind: "ok", status: 200, body: "{}", json: {} },
    { kind: "unreachable", stderr: "" },
    { kind: "auth", status: 401, message: "m" },
    { kind: "approval_required", status: 409, planId: null, message: "" },
    { kind: "error", status: 500, detail: "x" },
  ];
  for (const o of reached) assert.equal(healthStamp(o, T0), T0, o.kind);
  const not = [
    { kind: "error", status: 0, detail: "unsafe terminal id" },
    { kind: "error", detail: "no status" },
    { kind: "error", status: "500" },
    { kind: "refused", reason: "bad request path" },
    { kind: "later" },
    null,
    undefined,
    "ok",
  ];
  for (const o of not) assert.equal(healthStamp(o, T0), null, JSON.stringify(o));
  assert.equal(healthStamp({ kind: "ok" }, "bad"), null, "no clock: no stamp");
});

test("treeSessionsNote (U12 test 12, Q144 A): drops CAO unreachable, retrying; keeps CAO machine not connected and null", () => {
  assert.equal(treeSessionsNote({ note: "CAO unreachable, retrying", connected: true, unreachable: true }), null);
  assert.equal(treeSessionsNote({ note: "CAO machine not connected", connected: false, unreachable: true }), "CAO machine not connected");
  assert.equal(treeSessionsNote({ note: null, connected: true, unreachable: false }), null);
  assert.equal(treeSessionsNote({ note: "other", connected: true, unreachable: false }), "other");
  assert.equal(treeSessionsNote({}), null);
});

test("buildTree (U12 test 13, FR12.4): no agents, cao-local configured: the empty cao-local heading, then No agents, undimmed", () => {
  for (const cao of [undefined, "unreachable", "stale"])
    assert.deepEqual(buildTree({ agents: [], machines: M(null, "cao-local"), options: { cao } }), {
      lines: [heading("machine:cao-local", "cao-local", 0), EMPTY],
      order: [],
      tops: [],
    });
});

// ---------- #45: a machine heading keeps its own line (FR1.1-FR1.5) ----------
const SOC = "/w/soc2-w3";
const socRepos = () => new Map([[`|${SOC}`, facts(`${SOC}/.git`, SOC, "target-legal")]]);

test("buildTree compress (#45, FR1.1, FR1.2): a machine heading with one child chain keeps its own line; the chain merges one deeper", () => {
  const two = buildTree({
    agents: [here("t1", SOC), here("t2", SOC)],
    repos: socRepos(),
    machines: M(null, "cao-local"),
    options: { compress: true },
  }).lines;
  assert.deepEqual(cut(two), [
    ["heading", 0, "cao-local", "machine:cao-local"],
    ["heading", 0, "This computer", "machine:"],
    ["merged-heading", 1, ["soc2-w3", "target-legal"].join(PART_SEP), `repo:${SOC}/.git`],
    ["agent", 2, "t1", "t1"],
    ["agent", 2, "t2", "t2"],
  ]);
  assert.deepEqual(two[1], heading("machine:", "This computer", 0));
  const one = buildTree({
    agents: [here("t1", SOC)],
    repos: socRepos(),
    machines: M(null, "cao-local"),
    options: { compress: true },
  }).lines;
  assert.deepEqual(cut(one).slice(1), [
    ["heading", 0, "This computer", "machine:"],
    ["merged-agent", 1, ["soc2-w3", "target-legal"].join(PART_SEP), "t1"],
  ]);
  assert.deepEqual(one[2].keys, [`repo:${SOC}/.git`, `wt:${SOC}`]);
});

test("compressLines (#45, FR1.1, FR1.2): a machine: heading with one heading child does not join; a plain heading still joins", () => {
  const agentAt = (depth) => ({ key: "agent:a", kind: "agent", parts: ["a"], depth, mark: "dot", target: { address: "a", hasPane: true } });
  const out = compressLines([heading("machine:m2", "m2", 0), heading("repo:x", "x", 1), agentAt(2)]);
  assert.deepEqual(cut(out), [
    ["heading", 0, "m2", "machine:m2"],
    ["merged-agent", 1, "x", "a"],
  ]);
  assert.deepEqual(out[1].keys, ["repo:x"]);
  const plain = compressLines([heading("repo:y", "y", 0), heading("wt:y", "main", 1), agentAt(2)]);
  assert.deepEqual(cut(plain), [["merged-agent", 0, ["y", "main"].join(PART_SEP), "a"]]);
});

test("buildTree compress (#45, FR1.3): one machine only, no headings: the tree is as it was", () => {
  const input = { agents: [here("t1", SOC)], repos: socRepos(), options: { compress: true } };
  const { lines } = buildTree({ ...input, machines: M(null) });
  assert.deepEqual(cut(lines), [["merged-agent", 0, ["soc2-w3", "target-legal"].join(PART_SEP), "t1"]]);
  assert.deepEqual(lines, buildTree(input).lines);
});

test("buildTree compress (#45, FR1.4): a folded machine heading hides everything below it", () => {
  const { lines, order } = buildTree({
    agents: [here("t1", SOC)],
    repos: socRepos(),
    machines: M(null, "cao-local"),
    folds: { "machine:": true },
    options: { compress: true },
  });
  assert.deepEqual(cut(lines), [
    ["heading", 0, "cao-local", "machine:cao-local"],
    ["heading", 0, "This computer", "machine:"],
  ]);
  assert.equal(lines[1].folded, true);
  assert.deepEqual(order, ["t1"]);
});

// ---------- #46: the focused agent's line is marked (FR2.1-FR2.10) ----------
// options.focus: the focused address (focused().shown, else focused().terminal), matched to target.address exactly.
const focusMarks = (more, focus) => marked(u6Lines({ ...more, options: { ...more?.options, focus } }));

test("buildTree (#46, FR2.1, FR2.3): the line whose target.address is the focus is marked, whatever its kind; no other line", () => {
  assert.deepEqual(focusMarks({}, "t1"), [["agent:t1", true]], "a normal agent");
  assert.deepEqual(focusMarks({}, "cao-local/sa"), [["agent:cao-local/sa", true]], "a CAO supervisor");
  assert.deepEqual(focusMarks({}, "cao-local/wa1"), [["agent:cao-local/wa1", true]], "a CAO worker");
  const sub = subWorld({ ...W1(), options: { focus: "h1" } }).lines;
  assert.deepEqual(marked(sub), [["agent:h1", true]], "a sub-agent");
  const one = buildTree({ agents: [here("t1", "/w/r")], repos: R_REPOS(), options: { compress: true, focus: "t1" } }).lines;
  assert.deepEqual(
    one.filter((l) => l.marked === true).map((l) => [l.kind, l.target.address]),
    [["merged-agent", "t1"]],
    "a merged agent line",
  );
  assert.equal(one.filter((l) => Object.hasOwn(l, "marked")).length, 1);
});

test("buildTree (#46, FR2.3): exact equality only: t3 and cao-local/t3 are two terminals", () => {
  assert.deepEqual(focusMarks({}, "sa"), [], "a bare id does not mark cao-local/sa");
  assert.deepEqual(focusMarks({}, "cao-local/t1"), [], "a full id does not mark t1");
});

test("buildTree (#46, FR2.4, FR2.8): options.selection marks nothing any more", () => {
  assert.deepEqual(marked(u6Lines({ options: { selection: "cao-B" } })), []);
  assert.deepEqual(marked(u6Lines({ options: { selection: "cao-A", focus: "t2" } })), [["agent:t2", true]]);
});

test("buildTree (#46, FR2.5, FR2.10): focus null, empty, not a string or naming no line: no mark", () => {
  for (const focus of [null, undefined, "", 7, "nobody"]) assert.deepEqual(focusMarks({}, focus), [], String(focus));
});

test("buildTree (#46, FR2.6): under a folded heading the heading is marked; under a folded merged heading that line", () => {
  assert.deepEqual(focusMarks({ folds: { "cao:cao-A": true } }, "cao-local/wa1"), [["cao:cao-A", true]]);
  const agents = [here("t1", "/w/r"), here("t2", "/w/r")];
  const lines = buildTree({ agents, repos: R_REPOS(), folds: { "wt:/w/r": true }, options: { compress: true, focus: "t2" } }).lines;
  assert.deepEqual(
    lines.map((l) => [l.kind, l.key, l.folded, l.marked]),
    [["merged-heading", "repo:/w/r/.git", true, true]],
  );
});

test("buildTree (#46, FR2.6, R-08): a sub-agent hidden by a helpers fold marks its helpers line, never the blocked sibling shown above it", () => {
  const { lines } = subWorld({ ...W1(), options: { helpers: "folded", focus: "h1" } });
  assert.deepEqual(
    lines.map((l) => l.target?.address ?? l.key),
    ["dir:|/f", "t6", "helpers:t6", "h2"],
    "h2 (blocked) stays shown above the hidden h1",
  );
  assert.deepEqual(marked(lines), [["helpers:t6", true]]);
  const compressed = subWorld({ ...W1(), options: { helpers: "folded", focus: "h1", compress: true } }).lines;
  assert.deepEqual(marked(compressed), [["helpers:t6", true]], "compressed too");
});

test("buildTree (#46, FR2.6): a helper's own sub-agent hidden by its fold marks that helper's helpers line, its starter merged", () => {
  const raw = [terminal("t6", { cwd: "/f" }), subRec("h1", "t6"), subRec("h9", "h1")];
  const { lines } = subWorld({
    agents: [named("t6")],
    raw,
    folds: {},
    helperFolds: { h1: true },
    options: { compress: true, focus: "h9" },
  });
  assert.deepEqual(marked(lines), [["helpers:h1", true]]);
});

test("revealStep and revealTick (#46, FR2.9): a focus change is no reveal event and gives no keys", () => {
  const s = revealStep(undefined, { type: "selection", raw: sel("cao-A") }).state;
  assert.deepEqual(revealStep(s, { type: "focus", address: "t1" }).state, s);
  const linesOf = linesStub(u6Lines({ options: { focus: "t1" } }));
  const tick = revealTick(s, sel("cao-A"), linesOf);
  assert.deepEqual(tick, { state: s, keys: [] });
  assert.equal(linesOf.calls, 0);
});

// ---------- release 1: #51 (Sessions follows focus), #48 (the bar polls the open list) ----------
// Through the module namespace: a name the module lacks is undefined here, so only these cases fail before the fix.

// #51 (FR1.1, FR1.3, FR1.4): the CAO session of the focused agent, read as tree-side does (shown, else terminal) and
// matched exactly to a terminal's address; null when the focused pane is no CAO terminal or the input is bad.
test("focusedSessionName (#51, FR1.1, FR1.3, FR1.4): shown beats terminal; exact match only; no CAO terminal or bad input: null", () => {
  const terms = [
    { address: "cao-local/t3", session: "cao-a" },
    { address: "cao-local/t7", session: "cao-b" },
  ];
  assert.equal(treeLib.focusedSessionName(terms, { terminal: "cao-local/t3" }), "cao-a");
  assert.equal(treeLib.focusedSessionName(terms, { shown: "cao-local/t7", terminal: "cao-local/t3" }), "cao-b", "shown beats terminal");
  assert.equal(treeLib.focusedSessionName(terms, { terminal: "t3" }), null, "t3 and cao-local/t3 are two terminals");
  assert.equal(treeLib.focusedSessionName(terms, { terminal: "w1" }), null, "a plain pane: no session");
  assert.equal(treeLib.focusedSessionName([{ address: "cao-local/t9" }], { terminal: "cao-local/t9" }), null, "no session label");
  assert.equal(treeLib.focusedSessionName("nope", { terminal: "cao-local/t3" }), null);
  assert.equal(treeLib.focusedSessionName(terms, undefined), null);
  assert.equal(treeLib.focusedSessionName(terms, null), null);
  assert.equal(treeLib.focusedSessionName(terms, {}), null);
});

// #48 (FR2.3, FR2.4): the list the bar block polls: the open one, only while the Sessions block is not shown.
test("barPollList (#48, FR2.3, FR2.4): the open list while Sessions is hidden; null with Sessions shown, layout unknown, record closed", () => {
  assert.equal(treeLib.barPollList({ open: true, list: "flows" }, barTree(true)), "flows");
  assert.equal(treeLib.barPollList({ open: true, list: "workflows" }, barTree(true)), "workflows");
  assert.equal(treeLib.barPollList({ open: true, list: "flows" }, barTree(false)), null, "Sessions shown: it polls");
  assert.equal(treeLib.barPollList({ open: true, list: "flows" }, null), null, "layout not known");
  assert.equal(treeLib.barPollList({ open: false, list: "flows" }, barTree(true)), null, "no list open: no poll (FR2.4)");
  assert.equal(treeLib.barPollList({ open: true, list: "nope" }, barTree(true)), null, "no such list");
  assert.equal(treeLib.barPollList(undefined, barTree(true)), null);
});

// #48 (FR2.1, FR2.2): a failed load stamps lastAt like any fetch; the bar still names the list, and the next tick 30 s
// later is due again, with no press.
test("barPollList and flowsPollDue (#48 retry, FR2.1, FR2.2): after a failed load the bar's list is due again at +30 s", () => {
  const rside = { open: true, list: "flows" };
  const failedAt = 1_000_000;
  const due = (now) => flowsPollDue({ shown: true, inFlight: false, lastAt: failedAt, stamp: 1, seenStamp: 1 }, now);
  assert.equal(treeLib.barPollList(rside, barTree(true)), "flows");
  assert.equal(due(failedAt + 29_999), false);
  assert.equal(treeLib.barPollList(rside, barTree(true)), "flows", "still the bar's list after the failure");
  assert.equal(due(failedAt + 30_000), true, "due again with no press");
});

// ---------- #56: place each agent by its pane's live folder; a detached worktree by its folder name ----------
// panes() records as the test-window probe saw them: terminal is the full address (remote prefix `cao-local/`), cwd
// follows a `cd`, terminals().cwd stays where the terminal started (FR4.2).
const pane = (terminal, cwd) => ({ pane: `p-${terminal}`, terminal, tab: "tb1", cwd, branch: null });

test("toAgentEntries (#56, FR4.2, AC5.1.3): a pane at the agent's address gives the folder: the pane's cwd, not terminals().cwd", () => {
  const [e] = toAgentEntries([agent("t1")], [terminal("t1", { cwd: "/w/a" })], [pane("t1", "/w/b")]);
  assert.equal(e.folder, "/w/b");
  assert.equal(e.address, "t1");
});

test("toAgentEntries (#56, FR4.2, AC5.1.4): the join is on the whole address, so cao-local/t3 and t3 never match", () => {
  const entries = toAgentEntries(
    [agent("t3"), agent("cao-local/t3")],
    [terminal("t3", { cwd: "/w/local" }), terminal("cao-local/t3", { cwd: "/w/remote" })],
    [pane("cao-local/t3", "/w/remote-live"), pane("t3", "/w/local-live")],
  );
  assert.deepEqual(
    entries.map((e) => [e.address, e.folder]),
    [
      ["t3", "/w/local-live"],
      ["cao-local/t3", "/w/remote-live"],
    ],
  );
  const [only] = toAgentEntries([agent("t3")], [terminal("t3", { cwd: "/w/local" })], [pane("cao-local/t3", "/w/x")]);
  assert.equal(only.folder, "/w/local", "a remote pane with the same terminal id is not this agent's pane");
});

test("toAgentEntries (#56, FR4.2): no pane, a pane with cwd null or panes not a list: terminals().cwd, as before", () => {
  const terms = [terminal("t1", { cwd: "/w/a" })];
  assert.equal(toAgentEntries([agent("t1")], terms, [])[0].folder, "/w/a", "no pane");
  assert.equal(toAgentEntries([agent("t1")], terms, [pane("t1", null)])[0].folder, "/w/a", "cwd null");
  assert.equal(toAgentEntries([agent("t1")], terms, [pane("t1", "")])[0].folder, "/w/a", "cwd empty");
  assert.equal(toAgentEntries([agent("t1")], terms, null)[0].folder, "/w/a", "panes not a list");
  assert.equal(toAgentEntries([agent("t1")], terms)[0].folder, "/w/a", "no panes given");
  assert.equal(toAgentEntries([agent("t1")], terms, [null, { cwd: "/w/z" }])[0].folder, "/w/a", "bad pane records");
});

test("toSubAgentEntries (#56, FR4.2): a sub-agent with a pane takes the pane's cwd; without one, terminals().cwd", () => {
  const raw = [terminal("t9", { parent: "t1", cwd: "/w/a" }), terminal("cao-local/t9", { parent: "t1", cwd: "/w/r" })];
  const subs = toSubAgentEntries(raw, [agent("t9")], [pane("t9", "/w/b")]);
  assert.deepEqual(
    subs.map((s) => [s.address, s.folder]),
    [
      ["t9", "/w/b"],
      ["cao-local/t9", "/w/r"],
    ],
  );
  assert.equal(toSubAgentEntries(raw, [], undefined)[0].folder, "/w/a", "no panes: as before");
});

test("buildTree (#56, FR4.1, AC5.1.1, AC5.1.2): a detached worktree is headed by its folder name; a branch stays the heading", () => {
  const detached = { state: "facts", token: 1, at: 0 };
  detached.facts = {
    kind: "facts",
    commonDir: "/w/r/.git",
    topLevel: "/w/r/.worktrees/target-legal",
    branch: null,
    shortCommit: "30075f4",
  };
  const agents = [local("t1", "/w/r/.worktrees/target-legal"), local("t2", "/w/r")];
  const repos = new Map([
    ["|/w/r/.worktrees/target-legal", detached],
    ["|/w/r", facts("/w/r/.git", "/w/r", "main")],
  ]);
  assert.deepEqual(tree(agents, { repos }), [
    ["heading", 0, "r", "repo:/w/r/.git"],
    ["heading", 1, "main", "wt:/w/r"],
    ["agent", 2, "", "t2"],
    ["heading", 1, "target-legal", "wt:/w/r/.worktrees/target-legal"],
    ["agent", 2, "", "t1"],
  ]);
});

test("buildTree (#56, FR4.3, AC5.1.5): a live folder whose git lookup failed goes under its folder line", () => {
  const live = "/x/rs-deprecated/it/.worktrees/cellis";
  const entries = toAgentEntries([agent("t1")], [terminal("t1", { cwd: "/x/elsewhere" })], [pane("t1", live)]);
  const repos = new Map([[`|${live}`, { state: "failed", token: 1, at: 0 }]]);
  assert.deepEqual(tree(entries, { repos }), [
    ["heading", 0, "cellis", `dir:|${live}`],
    ["agent", 1, "herdr-config", "t1"],
  ]);
});

test("buildTree (#56, FR4.4, AC5.1.6): panes in other folders leave the CAO lines as they were", () => {
  const raw = [sup("s"), wrk("w1", "s")];
  const terms = team(...raw);
  const agentList = [agent("cao-local/s"), agent("cao-local/w1"), agent("t1")];
  const terminalList = [...raw, terminal("t1", { cwd: "/w/a" })];
  const panes = [pane("cao-local/s", "/w/far"), pane("cao-local/w1", "/w/other"), pane("t1", "/w/a")];
  const linesOf = (entries) => buildTree({ agents: normalEntries(entries, terms), caoTerms: terms, home: HOME }).lines;
  const withPanes = linesOf(toAgentEntries(agentList, terminalList, panes));
  const without = linesOf(toAgentEntries(agentList, terminalList));
  const cao = (lines) => lines.filter((l) => l.key?.startsWith("cao") || l.target?.address?.startsWith("cao-local/"));
  assert.ok(cao(without).length >= 3, "a CAO session heading and two CAO lines");
  assert.deepEqual(cao(withPanes), cao(without));
});

// ---------- r2 U2: alt-n / alt-p over top-level agents (D7, D8, FR2.6) ----------
// Three heads a, b, c in line order; a1 a worker of a, b1 and b2 under b (a worker and a sub-agent count alike).
const TOPS = [
  { address: "a", top: "a" },
  { address: "a1", top: "a" },
  { address: "b", top: "b" },
  { address: "b1", top: "b" },
  { address: "b2", top: "b" },
  { address: "c", top: "c" },
];
const ALL = TOPS.map((t) => t.address);
const go = (terminal) => ({ kind: "focus", terminal });
const NONE = { kind: "none" };

test("topStep (AC2.4.1): steps head to head and wraps both ways", () => {
  assert.equal(TOPS_KEY, "tree-side.tops");
  assert.deepEqual(topStep(TOPS, "a", 1, ALL), go("b"));
  assert.deepEqual(topStep(TOPS, "b", 1, ALL), go("c"));
  assert.deepEqual(topStep(TOPS, "c", 1, ALL), go("a"), "wraps forward");
  assert.deepEqual(topStep(TOPS, "a", -1, ALL), go("c"), "wraps back");
  assert.deepEqual(topStep(TOPS, "c", -1, ALL), go("b"));
});

test("topStep (AC2.4.2): from a worker or a sub-agent it counts from its top", () => {
  assert.deepEqual(topStep(TOPS, "a1", 1, ALL), go("b"));
  assert.deepEqual(topStep(TOPS, "a1", -1, ALL), go("c"));
  assert.deepEqual(topStep(TOPS, "b2", 1, ALL), go("c"));
  assert.deepEqual(topStep(TOPS, "b2", -1, ALL), go("a"));
});

test("topStep: focus not in the list (a plain pane, nothing, an exited agent) goes to the first or last head", () => {
  for (const focus of ["zz", null, undefined]) {
    assert.deepEqual(topStep(TOPS, focus, 1, ALL), go("a"));
    assert.deepEqual(topStep(TOPS, focus, -1, ALL), go("c"));
  }
});

test("topStep: one head is itself both ways; no head is none", () => {
  const one = [{ address: "x", top: "x" }];
  assert.deepEqual(topStep(one, "x", 1, ["x"]), go("x"));
  assert.deepEqual(topStep(one, "x", -1, ["x"]), go("x"));
  assert.deepEqual(topStep([], "x", 1, ["x"]), NONE);
  assert.deepEqual(topStep([{ address: "w", top: "x" }], "w", 1, ["w", "x"]), NONE, "a worker with its head missing is no head");
});

test("topStep: bad input is none, never a throw; bad entries are skipped", () => {
  assert.deepEqual(topStep(undefined, "a", 1, ALL), NONE, "tops never published");
  assert.deepEqual(topStep("a", "a", 1, ALL), NONE);
  for (const dir of [0, 2, "1", null]) assert.deepEqual(topStep(TOPS, "a", dir, ALL), NONE);
  assert.deepEqual(topStep(TOPS, "a", 1, "a"), NONE);
  assert.deepEqual(topStep(TOPS, "a", 1, undefined), NONE);
  const junk = [null, 7, { address: 1, top: 1 }, { address: "a" }, ...TOPS];
  assert.deepEqual(topStep(junk, "a", 1, ALL), go("b"));
});

test("topStep (AC2.4.5): a head not live is skipped; all dead is none", () => {
  const noB = ALL.filter((a) => a !== "b");
  assert.deepEqual(topStep(TOPS, "a", 1, noB), go("c"));
  assert.deepEqual(topStep(TOPS, "c", -1, noB), go("a"));
  assert.deepEqual(topStep(TOPS, "a", 1, ["a1", "b1"]), NONE, "workers alive, every head gone");
  assert.deepEqual(topStep(TOPS, "a", 1, []), NONE);
});

test("topStep: a dead focus not in the list has no anchor; a dead current head still steps by its position", () => {
  const noB = ALL.filter((a) => a !== "b");
  assert.deepEqual(topStep(TOPS, "gone", 1, noB), go("a"));
  assert.deepEqual(topStep(TOPS, "b", 1, noB), go("c"), "dead head b, still in the list");
  assert.deepEqual(topStep(TOPS, "b", -1, noB), go("a"));
  assert.deepEqual(topStep(TOPS, "b1", 1, noB), go("c"), "a worker of a dead head anchors at that head");
  assert.deepEqual(
    topStep(
      TOPS,
      "a1",
      1,
      ALL.filter((a) => a !== "a1"),
    ),
    go("b"),
    "a dead worker anchors at its live head",
  );
});

test("topStep (supervisor Q1): focus on a no-pane head in the middle (the peeked address) steps on to the next", () => {
  // During a peek focused().shown is the peeked no-pane head (probe P-b); its entry is an ordinary head here.
  assert.deepEqual(topStep(TOPS, "b", 1, ALL), go("c"));
  assert.deepEqual(topStep(TOPS, "b", -1, ALL), go("a"));
});

test("buildTree tops (D8, AC2.4.2): a CAO session counts from its supervisor: workers and callerless others too, panes or not", () => {
  const other = caoRaw("o", { profile: "developer", window: "o" });
  const { lines, tops } = caoTree(team(sup("s"), wrk("w1", "s"), wrk("w2", "w1"), other));
  assert.deepEqual(
    lines.map((l) => l.target?.address ?? l.key),
    ["cao:cao-A", "cao-local/s", "cao-local/w1", "cao-local/w2", "cao-local/o"],
  );
  assert.deepEqual(tops, [
    { address: "cao-local/s", top: "cao-local/s" },
    { address: "cao-local/w1", top: "cao-local/s" },
    { address: "cao-local/w2", top: "cao-local/s" },
    { address: "cao-local/o", top: "cao-local/s" },
  ]);
  const two = caoTree(team(sup("s"), sup("x", { session: "cao-B" }))).tops;
  assert.deepEqual(
    two.map((t) => t.top),
    ["cao-local/s", "cao-local/x"],
    "each CAO session has its own head",
  );
});

test("buildTree tops (D8): a sub-agent block counts from its starter, hidden by a helpers fold or not; a CAO sub-agent from the supervisor", () => {
  const t6 = [
    { address: "t6", top: "t6" },
    { address: "h2", top: "t6" },
    { address: "h1", top: "t6" },
  ];
  assert.deepEqual(subWorld(W1()).tops, t6);
  assert.deepEqual(subWorld({ ...W1(), helperFolds: { t6: true } }).tops, t6, "hidden helpers still in");
  const raw = [sup("s1"), wrk("w2", "s1"), subRec("cao-local/t9", "cao-local/w2", { name: "t9" })];
  assert.deepEqual(
    subWorld({ raw }).tops.map((t) => t.top),
    ["cao-local/s1", "cao-local/s1", "cao-local/s1"],
  );
});

test("buildTree tops (D8, AC2.4.3): taken before folding, so a folded heading's agents stay in", () => {
  const open = subWorld(W1());
  const shut = subWorld({ ...W1(), folds: { "dir:|/f": true } });
  assert.ok(!shut.lines.some((l) => l.kind === "agent"));
  assert.deepEqual(shut.tops, open.tops);
});

test("buildTree tops (D8, AC2.4.4): machines in line order, each top-level agent its own head", () => {
  const agents = [here("t1", null), onM("cao-local", "t2", null), onM("m2", "t3", null)];
  assert.deepEqual(buildTree({ agents, machines: M(null, "cao-local", "m2") }).tops, [
    { address: "cao-local/t2", top: "cao-local/t2" },
    { address: "m2/t3", top: "m2/t3" },
    { address: "t1", top: "t1" },
  ]);
});

test("buildTree tops (D8): a heading ends the agents above it; a nested folder's agent is its own head", () => {
  const { lines, tops } = buildTree({ agents: [local("p", "/w/a"), local("q", "/w/a/b")] });
  assert.deepEqual(
    lines.map((l) => [l.depth, l.target?.address ?? l.key]),
    [
      [0, "dir:|/w/a"],
      [1, "p"],
      [1, "dir:|/w/a/b"],
      [2, "q"],
    ],
  );
  assert.deepEqual(tops, [
    { address: "p", top: "p" },
    { address: "q", top: "q" },
  ]);
});

// ---------- r2 U3: the highlighted Sessions row comes into view (D7; FR3.2) ----------

const NAMES = ["cao-a", "cao-b", "cao-c"];

test("sessionsScroll (AC3.2.3): the first show scrolls to the highlighted row", () => {
  assert.equal(treeLib.SESSIONS_SCROLL_KEY, "caowin.sessionsScroll");
  assert.deepEqual(treeLib.sessionsScroll(undefined, "cao-c", NAMES), { last: "cao-c", scrollTo: 2 });
});

test("sessionsScroll (AC3.2.1, AC3.2.2): a new highlight scrolls once; the same one again does not", () => {
  assert.deepEqual(treeLib.sessionsScroll("cao-c", "cao-a", NAMES), { last: "cao-a", scrollTo: 0 });
  assert.deepEqual(treeLib.sessionsScroll("cao-a", "cao-a", NAMES), { last: "cao-a", scrollTo: null });
});

test("sessionsScroll (AC3.2.4): A, then a plain pane (null), then A again: no scroll and nothing forgotten", () => {
  const off = treeLib.sessionsScroll("cao-a", null, NAMES);
  assert.deepEqual(off, { last: "cao-a", scrollTo: null });
  assert.deepEqual(treeLib.sessionsScroll(off.last, "cao-a", NAMES), { last: "cao-a", scrollTo: null });
  for (const bad of [undefined, "", 7, {}])
    assert.deepEqual(treeLib.sessionsScroll("cao-a", bad, NAMES), { last: "cao-a", scrollTo: null });
});

test("sessionsSettle (r2 U5): the place is written when it changes, settled when a later frame shows it again", () => {
  const probe = { name: "cao-a", index: 31, n: 2 };
  const first = treeLib.sessionsSettle(probe, { x: 0, y: 700 }, { width: 200, height: 300 }, { width: 200, height: 1100 });
  assert.deepEqual(first, { write: { ...probe, y: 700, view: 300, content: 1100 }, settled: false });
  assert.deepEqual(treeLib.sessionsSettle(first.write, { y: 700 }, { height: 300 }, { height: 1100 }), { write: null, settled: true });
  assert.deepEqual(treeLib.sessionsSettle(first.write, { y: 0 }, { height: 300 }, { height: 1100 }).write.y, 0);
});

test("sessionsSettle (r2 U5): before the first frame (zero view) or with no numbers, nothing is written", () => {
  assert.deepEqual(treeLib.sessionsSettle(null, { y: 0 }, { height: 0 }, { height: 0 }), { write: null, settled: false });
  assert.deepEqual(treeLib.sessionsSettle(null, undefined, undefined, undefined), { write: null, settled: false });
  assert.deepEqual(treeLib.sessionsSettle(null, { y: 0 }, { height: 50 }, { height: 50 }).write, { y: 0, view: 50, content: 50 });
});

test("sessionsScroll: a row not listed yet is not scrolled to and last is kept; once listed it is", () => {
  const before = treeLib.sessionsScroll("cao-a", "cao-d", NAMES);
  assert.deepEqual(before, { last: "cao-a", scrollTo: null });
  assert.deepEqual(treeLib.sessionsScroll(before.last, "cao-d", [...NAMES, "cao-d"]), { last: "cao-d", scrollTo: 3 });
});

test("sessionsScroll: a row filtered out is not scrolled to; when the filter clears it is, unless it was last", () => {
  assert.deepEqual(treeLib.sessionsScroll("cao-a", "cao-b", ["cao-a"]), { last: "cao-a", scrollTo: null });
  assert.deepEqual(treeLib.sessionsScroll("cao-a", "cao-b", NAMES), { last: "cao-b", scrollTo: 1 });
  assert.deepEqual(treeLib.sessionsScroll("cao-b", "cao-b", NAMES), { last: "cao-b", scrollTo: null });
});

test("sessionsScroll: names that are not a list read as none; never throws", () => {
  for (const bad of [undefined, null, "cao-a", { 0: "cao-a" }])
    assert.deepEqual(treeLib.sessionsScroll(undefined, "cao-a", bad), { last: undefined, scrollTo: null });
});

// ---------- r2 U3: marks-first tree rows (D8; FR3.1) ----------

test("rowSlots (AC3.1.1): a CAO row and a plain row carry the same slots, so marks and times share one x", () => {
  const cao = { kind: "agent", mark: "spinner", depth: 2, isCao: true, contextPercent: 37, timeAt: NOW - 12_000 };
  const plain = { kind: "agent", mark: "ring", depth: 1, timeAt: NOW - 5 * 60_000 };
  assert.deepEqual(treeLib.rowSlots(cao, NOW), { mark: "spinner", depth: 2, indent: 2, fold: null, context: "37%", time: "12s" });
  assert.deepEqual(treeLib.rowSlots(plain, NOW), { mark: "ring", depth: 1, indent: 1, fold: null, context: "", time: "5m" });
  assert.deepEqual(Object.keys(treeLib.rowSlots(cao, NOW)), Object.keys(treeLib.rowSlots(plain, NOW)));
});

test("rowSlots: a CAO row without a number has an empty context; a merged agent line too", () => {
  assert.equal(treeLib.rowSlots({ kind: "agent", mark: "dot", isCao: true, contextPercent: null, timeAt: NOW }, NOW).context, "");
  assert.equal(treeLib.rowSlots({ kind: "agent", mark: "dot", isCao: true }, NOW).context, "");
  assert.deepEqual(
    treeLib.rowSlots({ kind: "merged-agent", mark: "bang", depth: 0, isCao: true, contextPercent: 100, timeAt: NOW - 3_600_000 }, NOW),
    {
      mark: "bang",
      depth: 0,
      indent: 0,
      fold: null,
      context: "100%",
      time: "1h",
    },
  );
});

test("rowSlots (AC3.1.1): no time yet keeps an empty time slot", () => {
  for (const timeAt of [undefined, null, NaN, "12"])
    assert.equal(treeLib.rowSlots({ kind: "agent", mark: "ring", timeAt }, NOW).time, "", String(timeAt));
  assert.equal(treeLib.rowSlots({ kind: "agent", mark: "ring", timeAt: NOW }, undefined).time, "", "no clock, no time");
});

test("rowSlots: every non-agent kind has an empty mark slot and no context or time slot", () => {
  for (const kind of ["heading", "merged-heading", "helpers", "empty"]) {
    assert.deepEqual(
      treeLib.rowSlots({ kind, mark: "none", depth: 3, timeAt: NOW }, NOW),
      { mark: null, depth: 3, indent: 3, fold: null, context: null, time: null },
      kind,
    );
  }
});

test("rowSlots: a bad line or depth", () => {
  for (const bad of [undefined, null, "agent", 5])
    assert.deepEqual(treeLib.rowSlots(bad, NOW), { mark: null, depth: 0, indent: 0, fold: null, context: null, time: null });
  for (const depth of [-1, 1.5, "2", undefined]) assert.equal(treeLib.rowSlots({ kind: "heading", depth }, NOW).depth, 0, String(depth));
});

// ---------- r2 U4: fold a supervisor's workers (#58; D1-D9) ----------

// cao-A: supervisor s, workers w1 (idle unless given) and w2 (blocked); more terms after them.
const u4Terms = (w1 = {}, ...more) => team(sup("s"), wrk("w1", "s", w1), wrk("w2", "s", { state: "blocked" }), ...more);
const U4_FOLDED = treeLib.readFolds(JSON.stringify({ "team:cao-A": true }));
const u4Line = (lines, id) => lines.find((l) => l.target?.address === `cao-local/${id}` || l.target?.address === id);
const u4Has = (lines, id) => u4Line(lines, id) !== undefined;
const u4Marked = (lines) => lines.filter((l) => l.marked === true).map((l) => l.key);
const u4Sub = (address, state = "idle") => ({ address, machine: null, state, isSub: true, termName: address, hasPane: true });
const u4Subs = (entries) => ({ nested: new Map(entries), orphans: [] });

test("U4 F1 (AC6.1.1): a supervisor with workers carries an open fold keyed by its CAO session; its workers show", () => {
  const { lines } = caoTree(u4Terms());
  assert.deepEqual(u4Line(lines, "s").fold, { key: "team:cao-A", folded: false });
  assert.ok(u4Has(lines, "w1") && u4Has(lines, "w2"));
});

test("U4 F2 (AC6.1.3, AC6.1.4): folded from the stored text: the idle worker goes, the blocked one stays; tops keep both", () => {
  const { lines, tops } = caoTree(u4Terms(), { folds: U4_FOLDED });
  assert.deepEqual(u4Line(lines, "s").fold, { key: "team:cao-A", folded: true });
  assert.equal(u4Has(lines, "w1"), false);
  assert.ok(u4Has(lines, "w2"));
  assert.ok(
    tops.some((t) => t.address === "cao-local/w1"),
    "alt-n / alt-p see the hidden worker (D4)",
  );
  assert.equal(
    lines.some((l) => l.hidden !== undefined),
    false,
    "the hidden flag never leaves buildTree",
  );
});

test("U4 F3, F9 (AC6.1.1): no fold without workers, on a worker with workers, on another top-level CAO agent, on a plain agent", () => {
  assert.equal("fold" in u4Line(caoTree(team(sup("s"))).lines, "s"), false);
  const nested = caoTree(team(sup("s"), wrk("w1", "s"), wrk("w3", "w1"))).lines;
  assert.ok(u4Line(nested, "s").fold);
  assert.equal("fold" in u4Line(nested, "w1"), false);
  const other = caoTree(team(sup("s"), caoRaw("o", { profile: "developer", window: "o" }), wrk("w4", "o"))).lines;
  assert.equal("fold" in u4Line(other, "o"), false);
  const plain = buildTree({ agents: [local("t1", null)], caoTerms: u4Terms() }).lines;
  assert.equal("fold" in u4Line(plain, "t1"), false);
});

test("U4 F4 (AC6.1.5): focus on a hidden worker marks the supervisor's line; compressed, the merged line, which keeps the fold", () => {
  const focus = "cao-local/w1";
  const { lines } = caoTree(u4Terms(), { folds: U4_FOLDED, options: { focus } });
  assert.deepEqual(u4Marked(lines), ["agent:cao-local/s"]);
  const merged = caoTree(u4Terms(), { folds: U4_FOLDED, options: { focus, compress: true } }).lines;
  const head = merged.find((l) => l.kind === "merged-agent");
  assert.deepEqual(head.fold, { key: "team:cao-A", folded: true });
  assert.equal(head.marked, true);
  assert.deepEqual(u4Marked(merged), [head.key]);
});

test("U4 F5, F10 (D7): with the supervisor's helpers shown, a hidden worker or its sub-agent marks the supervisor, never a helpers line", () => {
  const subAgents = u4Subs([
    ["cao-local/s", [u4Sub("h1")]],
    ["cao-local/w1", [u4Sub("h2")]],
  ]);
  for (const focus of ["cao-local/w1", "h2"]) {
    const { lines } = caoTree(u4Terms(), { folds: U4_FOLDED, subAgents, options: { focus } });
    assert.ok(u4Has(lines, "h1"), "the supervisor's own helpers stay (D5)");
    assert.equal(u4Has(lines, "h2"), false);
    assert.deepEqual(u4Marked(lines), ["agent:cao-local/s"], focus);
  }
});

test("U4 F6, F11 (D3): a folded worker stays with its lines when something under it is blocked", () => {
  const sub = caoTree(u4Terms(), { folds: U4_FOLDED, subAgents: u4Subs([["cao-local/w1", [u4Sub("h3", "blocked")]]]) }).lines;
  assert.ok(u4Has(sub, "w1") && u4Has(sub, "h3"));
  const deep = caoTree(u4Terms({}, wrk("w3", "w1", { state: "blocked" })), { folds: U4_FOLDED }).lines;
  assert.ok(u4Has(deep, "w1") && u4Has(deep, "w3"));
});

test("U4 F13 (D3, review-01): an errored sub-agent hidden by a helpers fold keeps no folded worker visible", () => {
  const subAgents = u4Subs([["cao-local/w1", [u4Sub("h4", "error")]]]);
  const { lines } = caoTree(u4Terms(), { folds: U4_FOLDED, subAgents, options: { helpers: "folded" } });
  assert.equal(u4Has(lines, "h4"), false, "the helpers fold hides the errored sub-agent");
  assert.equal(u4Has(lines, "w1"), false, "so its worker goes with the team");
});

test("U4 F7 (AC6.1.6): a Sessions click unfolds the supervisor too: team:<name> last, the scroll target first", () => {
  const linesOf = linesStub([{ key: "machine:cao-local", kind: "heading", depth: 0 }, caoLine("cao-A", 1)]);
  const seen = revealTick({}, sel("cao-B"), linesOf).state;
  assert.deepEqual(revealTick(seen, sel("cao-A"), linesOf).keys, ["cao:cao-A", "machine:cao-local", "team:cao-A"]);
  assert.deepEqual(revealTick(seen, sel("cao-Z"), linesOf).keys, [], "no team line yet: the reveal waits");
});

test("U4 F8, F12 (D9, D10): the fold mark takes one indent step, so the name keeps its x; other lines indent by depth", () => {
  const row = (over) => treeLib.rowSlots({ kind: "agent", mark: "ring", depth: 2, ...over }, NOW);
  assert.deepEqual(
    [row({ fold: { key: "team:x", folded: false } }).fold, row({ fold: { key: "team:x", folded: false } }).indent],
    ["v", 1],
  );
  assert.equal(row({ fold: { key: "team:x", folded: true } }).fold, ">");
  assert.deepEqual([row({}).fold, row({}).indent], [null, 2]);
  assert.equal(row({ depth: 0, fold: { key: "team:x", folded: true } }).indent, 0);
  assert.equal(treeLib.rowSlots({ kind: "merged-agent", mark: "ring", depth: 1, fold: { key: "team:x", folded: false } }, NOW).indent, 0);
  for (const kind of ["heading", "helpers", "empty"]) {
    const s = treeLib.rowSlots({ kind, depth: 3, fold: { key: "team:x", folded: false } }, NOW);
    assert.deepEqual([s.indent, s.fold], [3, null], kind);
  }
});

// ---------- r2 U5 part 2 (#62): the last pane on Alt + backtick ----------

test("lastPaneRecord (FR3.4): a new pane goes first, the one it came from next; the list keeps 5", () => {
  assert.equal(treeLib.LASTPANE_KEY, "lastpane.list");
  assert.deepEqual(treeLib.lastPaneRecord(undefined, "t1"), ["t1"]);
  assert.deepEqual(treeLib.lastPaneRecord(["t1"], "t2"), ["t2", "t1"]);
  assert.deepEqual(treeLib.lastPaneRecord(["t2", "t1", "t3"], "t3"), ["t3", "t2", "t1"], "moved to the front, not twice");
  assert.deepEqual(treeLib.lastPaneRecord(["t5", "t4", "t3", "t2", "t1"], "t6"), ["t6", "t5", "t4", "t3", "t2"]);
});

test("lastPaneRecord: the pane already first writes nothing (null), so a render after the write ends there", () => {
  assert.equal(treeLib.lastPaneRecord(["t2", "t1"], "t2"), null);
});

test("lastPaneRecord: no focused terminal (a dialog, no pane) writes nothing", () => {
  for (const current of [null, undefined, "", 7]) assert.equal(treeLib.lastPaneRecord(["t2", "t1"], current), null, String(current));
});

test("lastPaneRecord: a gone pane stays in the list (it never reads terminals(), which can be empty for a moment)", () => {
  assert.deepEqual(treeLib.lastPaneRecord(["t2", "gone", "t1"], "t3"), ["t3", "t2", "gone", "t1"]);
  assert.deepEqual(treeLib.lastPaneRecord("bad", "t1"), ["t1"], "a stored value that is not a list reads as none");
});

test("lastPaneTarget (FR3.3, FR3.4): the first live pane that is not the current one; a gone one is skipped", () => {
  assert.equal(treeLib.lastPaneTarget(["t2", "t1"], ["t1", "t2"], "t2"), "t1", "current = index 0 gives index 1");
  assert.equal(treeLib.lastPaneTarget(["t3", "t2", "t1"], ["t1", "t3"], "t3"), "t1", "t2 gone");
});

test("lastPaneTarget (Revision 1): no current pane (a peek, nothing recorded) gives index 0, the pane you were in", () => {
  assert.equal(treeLib.lastPaneTarget(["t2", "t1"], ["t1", "t2"], null), "t2");
  assert.equal(treeLib.lastPaneTarget(["t2", "t1"], ["t1"], null), "t1", "index 0 gone: the next live one");
  assert.equal(treeLib.lastPaneTarget(["t2", "t1"], ["t1", "t2"], "t9"), "t2", "a current pane not in the list: index 0");
});

test("lastPaneTarget: none left (or nothing stored) gives null, never an error", () => {
  assert.equal(treeLib.lastPaneTarget(["t3", "t2"], ["t3"], "t3"), null);
  assert.equal(treeLib.lastPaneTarget(["t3"], ["t3"], "t3"), null);
  assert.equal(treeLib.lastPaneTarget(undefined, undefined, null), null);
  assert.equal(treeLib.lastPaneTarget(["t3", "t2"], [], null), null, "an empty terminals() reaches nothing");
});

test("lastPane (FR3.3): after a skip and the record of the target, the key goes back to where you were", () => {
  let list = ["t3", "t2", "t1"]; // t3 focused, came from t2 (now gone), before that t1
  const alive = ["t1", "t3"];
  const target = treeLib.lastPaneTarget(list, alive, "t3");
  assert.equal(target, "t1");
  list = treeLib.lastPaneRecord(list, target);
  assert.deepEqual(list, ["t1", "t3", "t2"]);
  assert.equal(treeLib.lastPaneTarget(list, alive, "t1"), "t3");
});

test("lastPaneStep (Revision 1): a pane in focus: pane.focus on the pane before it, no peek to close", () => {
  const f = { pane: "p1", terminal: "t2" };
  assert.deepEqual(treeLib.lastPaneStep(f, ["t2", "t1"], ["t1", "t2"], false), { kind: "focus", terminal: "t1", closePeek: false });
});

test("lastPaneStep (Revision 1): a peek (a terminal, no pane): close the peek, then the pane it was opened from", () => {
  const f = { pane: null, shown: null, terminal: "cao-local/t3" };
  assert.deepEqual(treeLib.lastPaneStep(f, ["t2", "t1"], ["t1", "t2", "cao-local/t3"], false), {
    kind: "focus",
    terminal: "t2",
    closePeek: true,
  });
  assert.deepEqual(treeLib.lastPaneStep(f, ["t2", "t1"], ["cao-local/t3"], false), { kind: "none" }, "no live target: the peek stays");
});

test("lastPaneStep (Revision 1): the New session dialog open (focused() still shows the pane under it): nothing", () => {
  const f = { pane: "p1", terminal: "t2" };
  assert.deepEqual(treeLib.lastPaneStep(f, ["t2", "t1"], ["t1", "t2"], true), { kind: "none" });
  assert.deepEqual(treeLib.lastPaneStep(null, ["t2", "t1"], ["t1", "t2"], false), { kind: "focus", terminal: "t2", closePeek: false });
  assert.deepEqual(treeLib.lastPaneStep(undefined, undefined, undefined, false), { kind: "none" });
});

// mods/focus-status ships from source (no lib/ there), so it holds a copy of the two functions: their text, from
// `function <name>(` to the first line that is `}`, an `export ` before it left out, must be the same in both files.
// The copy is named fs<Name> (lib/names.test.mjs scans every mod folder for a lib/ name), so its name is put back first,
// and so are the copied names it calls (Revision 1: lastPaneStep calls lastPaneTarget).
const LASTPANE_COPIED = ["lastPaneRecord", "lastPaneTarget", "lastPaneStep"];
const copyName = (name) => `fs${name[0].toUpperCase()}${name.slice(1)}`;
function functionText(source, name) {
  const lines = source.split("\n");
  const start = lines.findIndex((l) => l.replace(/^export /, "").startsWith(`function ${name}(`));
  if (start === -1) return null;
  const end = lines.findIndex((l, i) => i > start && l === "}");
  if (end === -1) return null;
  const text = lines.slice(start, end + 1).join("\n");
  return text.startsWith("export ") ? text.slice(7) : text;
}
const copyProblems = (libSource, copySource) =>
  LASTPANE_COPIED.flatMap((name) => {
    const want = functionText(libSource, name);
    if (want === null) return [`lib/tree.js has no function ${name}`];
    const copy = LASTPANE_COPIED.reduce((t, n) => t?.replaceAll(`${copyName(n)}(`, `${n}(`), functionText(copySource, copyName(name)));
    return copy === want ? [] : [`mods/focus-status/main.js: ${copyName(name)} differs from lib/tree.js ${name}`];
  });

test("focus-status's copy of lastPaneRecord, lastPaneTarget and lastPaneStep is the same text as lib/tree.js's", () => {
  const lib = fs.readFileSync(new URL("../../lib/tree.js", import.meta.url), "utf8");
  const copy = fs.readFileSync(new URL("../../mods/focus-status/main.js", import.meta.url), "utf8");
  assert.deepEqual(copyProblems(lib, copy), []);
});

test("the copy check fails on a changed copy, a missing one, and a missing original", () => {
  const lib =
    "export function lastPaneRecord(list) {\n  return 1;\n}\nexport function lastPaneTarget(list) {\n  return 2;\n}\n" +
    "export function lastPaneStep(list) {\n  return lastPaneTarget(list);\n}\n";
  const same = lib.replaceAll("export ", "").replaceAll("function last", "function fsLast").replace("return last", "return fsLast");
  assert.deepEqual(copyProblems(lib, same), []);
  assert.deepEqual(copyProblems(lib, same.replace("return 2", "return 3")), [
    "mods/focus-status/main.js: fsLastPaneTarget differs from lib/tree.js lastPaneTarget",
  ]);
  assert.deepEqual(copyProblems(lib, same.replace("function fsLastPaneRecord", "function other")), [
    "mods/focus-status/main.js: fsLastPaneRecord differs from lib/tree.js lastPaneRecord",
  ]);
  assert.deepEqual(copyProblems(lib, same.replace("return fsLastPaneTarget", "return lastPaneRecord")), [
    "mods/focus-status/main.js: fsLastPaneStep differs from lib/tree.js lastPaneStep",
  ]);
  assert.deepEqual(copyProblems(lib, lib), [
    "mods/focus-status/main.js: fsLastPaneRecord differs from lib/tree.js lastPaneRecord",
    "mods/focus-status/main.js: fsLastPaneTarget differs from lib/tree.js lastPaneTarget",
    "mods/focus-status/main.js: fsLastPaneStep differs from lib/tree.js lastPaneStep",
  ]);
  assert.deepEqual(copyProblems("", same), [
    "lib/tree.js has no function lastPaneRecord",
    "lib/tree.js has no function lastPaneTarget",
    "lib/tree.js has no function lastPaneStep",
  ]);
});
