// lib/tree.js (contract CT2): Herdr's agents() and terminals() to agent entries, entries to the Agents section's lines,
// a line's name and mark, what a click on a line runs, and the git lookup and its cache (U2). Plain arrays shaped like
// Herdr 0.1.21's records and a stubbed exec; no Herdr, no git.
// Never starts Herdr or git, or reads the operator's home.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildTree,
  clickAction,
  dueLookups,
  lineName,
  lookupRepo,
  lookupStep,
  markOf,
  pendingCount,
  repoKey,
  repoLabels,
  toAgentEntries,
} from "../../lib/tree.js";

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

test("buildTree: one agent line per entry, in input order, with its name, mark and target; order lists the addresses", () => {
  const agents = toAgentEntries(
    [agent("t6", { status: "blocked", tab_name: "fix login" }), agent("t7", { space_name: "notes" })],
    [terminal("t6"), terminal("t7")],
  );
  assert.deepEqual(buildTree({ agents }), {
    lines: [
      { key: "agent:t6", kind: "agent", parts: ["fix login"], depth: 0, mark: "bang", target: { address: "t6", hasPane: true } },
      { key: "agent:t7", kind: "agent", parts: ["notes"], depth: 0, mark: "ring", target: { address: "t7", hasPane: true } },
    ],
    order: ["t6", "t7"],
  });
});

test("buildTree: 200 agents give 200 lines; bad input is an error outcome, not a throw", () => {
  const list = Array.from({ length: 200 }, (_, i) => agent(`t${i}`));
  const { lines, order } = buildTree({
    agents: toAgentEntries(
      list,
      list.map((a) => terminal(a.address)),
    ),
  });
  assert.equal(lines.length, 200);
  assert.equal(order.length, 200);
  assert.equal(lines[199].target.address, "t199");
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

test("dueLookups: new local keys once each, and facts or failed older than 15 s; fresh, pending, remote and folderless skipped", () => {
  const entries = [
    local("t1", "/w/new"),
    local("t2", "/w/new"),
    local("t3", "/w/fresh"),
    local("t4", "/w/stale"),
    local("t5", "/w/failed"),
    local("t6", "/w/pending"),
    local("t7", null),
    local("m2/t1", "/w/remote", { machine: "m2" }),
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
const heading = (key, label, depth) => ({ key, kind: "heading", parts: [label], depth, mark: "none", target: null });
const shape = (lines) => lines.map((l) => [l.kind, l.depth, l.parts.join(" "), l.kind === "agent" ? l.target.address : l.key]);

test("buildTree: agents in a repository's main checkout and a linked worktree: one repository heading, two worktree headings", () => {
  const agents = [local("t1", "/w/r", { tabName: "main-agent" }), local("t2", "/w/r-feat", { tabName: "feat-agent" })];
  const repos = new Map([
    ["|/w/r", facts("/w/r/.git", "/w/r", "main")],
    ["|/w/r-feat", facts("/w/r/.git", "/w/r-feat", null, "a1b2c3d")],
  ]);
  const { lines, order } = buildTree({ agents, repos });
  assert.deepEqual(lines.slice(0, 2), [heading("repo:/w/r/.git", "r", 0), heading("wt:/w/r", "main", 1)]);
  assert.deepEqual(shape(lines), [
    ["heading", 0, "r", "repo:/w/r/.git"],
    ["heading", 1, "main", "wt:/w/r"],
    ["agent", 2, "main-agent", "t1"],
    ["heading", 1, "a1b2c3d", "wt:/w/r-feat"],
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

test("buildTree: pending, failed, folderless and remote agents stay plain depth-0 lines after the headings; order follows lines", () => {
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
    ["agent", 0, "p", "t1"],
    ["agent", 0, "remote", "m2/t1"],
    ["agent", 0, "f", "t3"],
    ["agent", 0, "nofolder", "t4"],
  ]);
  assert.deepEqual(order, ["t2", "t1", "m2/t1", "t3", "t4"]);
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
      ["agent", "t1"],
      ["agent", "t2"],
    ],
  );
  assert.equal(lookupStep(cache, { type: "expire", now: 21_000 }).get("|/w/hang").state, "failed");
});

test("buildTree: repos absent or not a Map groups nothing (U1 input still works)", () => {
  const agents = [local("t1", "/w/r")];
  assert.deepEqual(shape(buildTree({ agents }).lines), [["agent", 0, "", "t1"]]);
  assert.deepEqual(shape(buildTree({ agents, repos: {} }).lines), [["agent", 0, "", "t1"]]);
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
  assert.deepEqual(buildTree({ agents: [] }), { lines: [EMPTY], order: [] });
  assert.deepEqual(buildTree({ agents: toAgentEntries([], []), repos: new Map() }), { lines: [EMPTY], order: [] });
});

test("buildTree: agents that are not a list are still the error outcome, not the No agents line", () => {
  for (const input of [{}, { agents: null }, { agents: "t1" }, null]) assert.equal(buildTree(input).kind, "error");
});

test("buildTree: one agent after an empty frame gives its agent line and no empty line", () => {
  assert.deepEqual(buildTree({ agents: [] }).lines, [EMPTY]);
  const { lines, order } = buildTree({ agents: [local("t1", "/w/r", { tabName: "one" })] });
  assert.deepEqual(shape(lines), [["agent", 0, "one", "t1"]]);
  assert.deepEqual(order, ["t1"]);
});

test("buildTree: all-pending or all-remote agents are plain lines, never No agents", () => {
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
      lines.map((l) => l.target?.address),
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

test("never dropped: a git lookup that exits non-zero leaves the agent a plain line, once", async () => {
  const agents = [local("t1", "/w/notgit"), local("t2", "/w/notgit")];
  const cache = await lookedUp(gitStub({}).exec, agents);
  assert.equal(cache.get("|/w/notgit").state, "failed");
  const { lines } = buildTree({ agents, repos: cache });
  assert.deepEqual(shape(lines), [
    ["agent", 0, "", "t1"],
    ["agent", 0, "", "t2"],
  ]);
  eachOnce(lines, agents);
});

test("never dropped: a safe.directory refusal leaves the agent a plain line, once", async () => {
  const refused = { code: 128, stdout: "", stderr: "fatal: detected dubious ownership in repository at '/w/theirs'" };
  const { exec } = gitStub({ [JSON.stringify(TOP)]: refused });
  const agents = [local("t1", "/w/theirs")];
  const cache = await lookedUp(exec, agents);
  assert.equal(cache.get("|/w/theirs").state, "failed");
  const { lines } = buildTree({ agents, repos: cache });
  assert.deepEqual(shape(lines), [["agent", 0, "", "t1"]]);
});

test("never dropped: an exec that throws leaves the agent a plain line, once", async () => {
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
    ["agent", 0, "failed", "t2"],
    ["agent", 0, "pending", "t4"],
  ]);
  eachOnce(lines, agents);
  assert.deepEqual(order, ["t1", "t3", "t2", "t4"]);
});

test("clickAction: the No agents line runs nothing (error outcome)", () => {
  const [line] = buildTree({ agents: [] }).lines;
  assert.equal(clickAction(line).kind, "error");
  assert.equal(clickAction(line).command, undefined);
});
