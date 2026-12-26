import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  AT,
  CASES,
  barProblems,
  focusProblems,
  machineLineProblems,
  caoDimProblems,
  caoTeamProblems,
  downProblems,
  freshDownProblems,
  noDimProblems,
  T11,
  T11_POLL_MS,
  T12,
  findWindow,
  focusOf,
  folderProblems,
  foldProblems,
  lineHas,
  machineBase,
  machineProblems,
  underMachineProblems,
  mergedProblems,
  orderProblems,
  agentsPx,
  panelProblems,
  panelShown,
  PEEK_SETTLE_MS,
  peekSettle,
  readShared,
  repoProblems,
  revealProblems,
  runCases,
  selectionProblems,
  sessionRowPoint,
  sessionsProblems,
  statusProblems,
  subAgentProblems,
  T8,
  T9,
  teamHeight,
  tickProblems,
  timeProblems,
  toastProblems,
  treeProblems,
  treeRowPoint,
  underProblems,
  foldedKeys,
  handoverProblems,
  refreshProblems,
  sessionsMarkProblems,
  T13_FLOW,
  T13_WORKFLOW,
  wfDownProblems,
  wfRetryProblems,
  T14,
  T15,
  T16,
  T17,
  supervisorFoldProblems,
  t17Ids,
  sessionsScrollProblems,
  sessionsInViewProblems,
  chordArgs,
  dialogCount,
  headsOf,
  nextHead,
  topsProblems,
  T19,
  LAST_PANE,
  lastPaneProblems,
} from "../smoke/cases.mjs";
import { normalStandInArgs, quietArgs, secondMachineArgs, secondMachineRemoveArgs, standInArgs, subAgentArgs } from "../smoke/home.mjs";
import { makeRoot, newRun } from "../smoke/iso.mjs";
import {
  buildTree,
  caoFreshness,
  caoInput,
  clickAction,
  contextLeft,
  focusedSessionName,
  formatAge,
  hasSeconds,
  lastPaneRecord,
  lastPaneStep,
  lastPaneTarget,
  normalEntries,
  placeSubAgents,
  revealKeys,
  seenStep,
  sessionsScroll,
  teamRange,
  tickPeriod,
  toAgentEntries,
  toSubAgentEntries,
  toggleFold,
  toggleHelpers,
  topStep,
  unfoldKeys,
} from "../../lib/tree.js";

const made = [];
const scratch = () => (made.push(makeRoot("/tmp/hs-test-")), made.at(-1));
after(() => made.forEach((r) => fs.rmSync(r, { recursive: true, force: true })));

// Recorded shapes: herdr-app status (the welcome overlay is in overlays, not errors) and scratch shared.json keys.
const STATUS = (layout, errors = []) => ({ layout, focus: null, overlays: ["frame-welcome"], zoom: false, errors });
const NAMES = ["cao-alpha", "cao-beta"];

test("C1 and C4: the shown layout and no errors; the welcome overlay is ignored", () => {
  assert.deepEqual(statusProblems(STATUS("cao"), "cao"), []);
  assert.match(statusProblems(STATUS("main"), "cao").join(), /layout is main/);
  assert.match(statusProblems(STATUS("cao", ["layout.error: bad"]), "cao").join(), /layout\.error/);
  assert.match(statusProblems({}, "cao").join(), /layout is undefined/);
});

test("C2: caowin.colors names every fixture CAO session and caowin.cao.unreachable is not true", () => {
  const ok = { "caowin.colors": { "cao-alpha": "ansi6", "cao-beta": "ansi3" }, "caowin.cao": { auth: false, unreachable: false } };
  assert.deepEqual(sessionsProblems(ok, NAMES), []);
  assert.match(sessionsProblems({ ...ok, "caowin.colors": { "cao-alpha": "ansi6" } }, NAMES).join(), /cao-beta/);
  assert.match(sessionsProblems({ ...ok, "caowin.cao": { unreachable: true } }, NAMES).join(), /unreachable/);
  assert.match(sessionsProblems({}, NAMES).join(), /cao-alpha/);
});

test("C3: caowin.cao.unreachable is true", () => {
  assert.deepEqual(downProblems({ "caowin.cao": { auth: false, unreachable: true } }), []);
  assert.match(downProblems({ "caowin.cao": { unreachable: false } }).join(), /unreachable/);
  assert.match(downProblems({}).join(), /unreachable/);
});

test("readShared reads the scratch shared.json and tolerates a missing or half-written file", () => {
  const root = scratch();
  assert.deepEqual(readShared(root), {});
  fs.writeFileSync(path.join(root, "app/shared.json"), "{");
  assert.deepEqual(readShared(root), {});
  fs.writeFileSync(path.join(root, "app/shared.json"), JSON.stringify({ layout: "cao" }));
  assert.deepEqual(readShared(root), { layout: "cao" });
});

const IDS = [
  "C1",
  "C2",
  "C5",
  "C6",
  "C7",
  "C8",
  "C9",
  "T1",
  "T2",
  "T3",
  "T4",
  "T5",
  "T6",
  "T7",
  "T8",
  "T9",
  "T10",
  "C10",
  "T13",
  "C3",
  "T11",
  "T12",
  "T14",
  "T15",
  "T16",
  "T17",
  "T18",
  "T19",
  "T20",
  "C4",
];
test("the cases run C1, C2, C5 to C9 on cao with the server up, T1 to T10 (tree, server up), C10 (cao), T13 (tree, server up), C3 (down), T11, T12, T14 and T15 (tree, down; Q146 B), T16 (keys, server up again), T17 and T18 (tree, down), T19 and T20 (keys), C4", () => {
  assert.deepEqual(
    CASES.map((c) => c.id),
    IDS,
  );
});

// ---------- U7: merged lines (compression) ----------
// A merged agent line: the headings' keys and labels, the agent's target and mark, its row name kept as agentName.
const mag = (parts, depth, address, keys, more = {}) => ({
  ...ag(address, depth),
  key: keys[0],
  keys,
  kind: "merged-agent",
  parts,
  agentName: "x",
  ...more,
});
const mhd = (parts, depth, keys, folded = false) => ({
  key: keys[0],
  keys,
  kind: "merged-heading",
  parts,
  depth,
  mark: "none",
  target: null,
  folded,
});

// ---------- U8 (T9): time in state ----------
const T9_NOW = 2_000_000;
const timed = (address, timeAt, more = {}) => ({ ...ag(address, 1), timeAt, ...more });
const T9_LINES = () => [
  mag(["a9f"], 0, "t30", ["dir:|/x/folders/a9f"], { timeAt: T9_NOW - 40_000 }),
  mag(["cao-t9", "supervisor"], 0, "cao-local/s8", ["cao:cao-t9"], { timeAt: null }),
  timed("cao-local/s9", T9_NOW - 3_000),
];

test("timeProblems: the line holding the key (or the target address) has no time, or a time not before minAt, not in the future, at most maxS", () => {
  assert.deepEqual(timeProblems(T9_LINES(), "cao:cao-t9", "none", T9_NOW), []);
  assert.deepEqual(timeProblems(T9_LINES(), "dir:|/x/folders/a9f", { maxS: 40 }, T9_NOW), []);
  assert.deepEqual(timeProblems(T9_LINES(), "cao-local/s9", { minAt: T9_NOW - 4_000, maxS: 20 }, T9_NOW), []);
  assert.deepEqual(timeProblems([timed("x", T9_NOW + 900)], "x", { maxS: 0 }, T9_NOW), [], "under 1 s ahead is the clock's jitter");
});

test("timeProblems: no line, a time when none is wanted, no time, too early, in the future, too old: each named", () => {
  assert.deepEqual(timeProblems(T9_LINES(), "cao:cao-x", "none", T9_NOW), ["tree-side.lines has no line cao:cao-x"]);
  assert.deepEqual(timeProblems(T9_LINES(), "cao-local/s9", "none", T9_NOW), [`cao-local/s9 has timeAt ${T9_NOW - 3_000}, wanted none`]);
  assert.deepEqual(timeProblems([ag("x", 0)], "x", "none", T9_NOW), ["x has timeAt undefined, wanted none"]);
  assert.deepEqual(timeProblems(T9_LINES(), "cao:cao-t9", { maxS: 20 }, T9_NOW), ["cao:cao-t9 has no time (timeAt null)"]);
  assert.deepEqual(timeProblems(T9_LINES(), "cao-local/s9", { minAt: T9_NOW - 1_000, maxS: 20 }, T9_NOW), [
    `cao-local/s9 timeAt ${T9_NOW - 3_000} is before ${T9_NOW - 1_000}`,
  ]);
  assert.deepEqual(timeProblems([timed("x", T9_NOW + 1_001)], "x", { maxS: 20 }, T9_NOW), [
    `x timeAt ${T9_NOW + 1_001} is more than 1 s after now ${T9_NOW}`,
  ]);
  assert.deepEqual(timeProblems(T9_LINES(), "dir:|/x/folders/a9f", { maxS: 39 }, T9_NOW), [
    "dir:|/x/folders/a9f shows 40s, wanted at most 39s",
  ]);
  assert.deepEqual(timeProblems(null, "x", "none", T9_NOW), ["tree-side.lines has no line x"]);
});

test("tickProblems: shared tree-side.tick is the period wanted; another, or none, is named", () => {
  assert.deepEqual(tickProblems({ "tree-side.tick": 1000 }, 1000), []);
  assert.deepEqual(tickProblems({ "tree-side.tick": 15000 }, 1000), ["tree-side.tick is 15000, wanted 1000"]);
  assert.deepEqual(tickProblems({}, 1000), ["tree-side.tick is null, wanted 1000"]);
});

test("lineHas: a line holds a key as its key or in its keys; anything else holds none", () => {
  assert.equal(lineHas(mag(["r", "main"], 0, "t1", ["repo:r", "wt:m"]), "wt:m"), true);
  assert.equal(lineHas(mag(["r", "main"], 0, "t1", ["repo:r", "wt:m"]), "repo:r"), true);
  assert.equal(lineHas(hd("r", 0), "h:r"), true);
  assert.equal(lineHas(hd("r", 0), "wt:m"), false);
  assert.equal(lineHas(null, "h:r"), false);
  assert.equal(lineHas({ key: "a", keys: "a b" }, "b"), false);
});

const T8_LINES = () => [
  mag([T8.repo, "main"], 0, "t21", ["repo:/x/a8/.git", "wt:/x/a8"]),
  { ...hd("r", 0), key: "repo:r" },
  mag(["a8f"], 1, "t22", ["dir:|/x/a8f"]),
  { key: "helpers:t22", kind: "helpers", parts: ["1 helper"], depth: 2, mark: "none", folded: false, starter: "t22", target: null },
  { ...ag("t54", 2), isSub: true, target: { address: "t54", hasPane: false } },
  mag(["cao-t8", "supervisor"], 0, "cao-local/s6", ["cao:cao-t8"], { isCao: true, contextPercent: null }),
  ag("cao-local/s7", 1),
  ag("t10", 0),
];

test("mergedProblems: a line holding the key, of that kind, with those parts, keys, address and depth", () => {
  const lines = T8_LINES();
  const want = { key: "wt:/x/a8", kind: "merged-agent", parts: [T8.repo, "main"], address: "t21", depth: 0 };
  assert.deepEqual(mergedProblems(lines, want), []);
  assert.deepEqual(mergedProblems(lines, { ...want, keys: ["repo:/x/a8/.git", "wt:/x/a8"] }), []);
  assert.deepEqual(
    mergedProblems([mhd(["r", "main"], 0, ["repo:r", "wt:m"])], { key: "wt:m", kind: "merged-heading", parts: ["r", "main"] }),
    [],
  );
});

test("mergedProblems: no line, another kind, other parts, keys, address or depth, each named", () => {
  const lines = T8_LINES();
  const want = { key: "wt:/x/a8", kind: "merged-agent", parts: [T8.repo, "main"], address: "t21", depth: 0 };
  assert.deepEqual(mergedProblems(lines, { ...want, key: "wt:/y" }), ["tree-side.lines has no line wt:/y"]);
  assert.deepEqual(mergedProblems(undefined, want), ["tree-side.lines has no line wt:/x/a8"]);
  assert.deepEqual(mergedProblems(lines, { ...want, kind: "merged-heading" }), ["line wt:/x/a8 is a merged-agent, wanted merged-heading"]);
  assert.deepEqual(mergedProblems(lines, { ...want, parts: ["a8", "main"] }), [
    `line wt:/x/a8 reads ${JSON.stringify([T8.repo, "main"])}, wanted ["a8","main"]`,
  ]);
  assert.deepEqual(mergedProblems(lines, { ...want, keys: ["wt:/x/a8"] }), [
    'line wt:/x/a8 holds keys ["repo:/x/a8/.git","wt:/x/a8"], wanted ["wt:/x/a8"]',
  ]);
  assert.deepEqual(mergedProblems(lines, { ...want, address: "t9" }), ["line wt:/x/a8 holds t21, wanted t9"]);
  assert.deepEqual(mergedProblems(lines, { ...want, depth: 1 }), ["line wt:/x/a8 is at depth 0, wanted 1"]);
});

test("underProblems: exactly the wanted lines one level under the line holding the key, by address or key, in order", () => {
  const lines = T8_LINES();
  assert.deepEqual(underProblems(lines, "dir:|/x/a8f", ["helpers:t22", "t54"]), []);
  assert.deepEqual(underProblems(lines, "cao:cao-t8", ["cao-local/s7"]), []);
  assert.deepEqual(underProblems(lines, "wt:/x/a8", []), []);
});

test("underProblems: a missing line, a wrong order, a missing or extra line under it, each named", () => {
  const lines = T8_LINES();
  assert.deepEqual(underProblems(lines, "nope", ["t1"]), ["tree-side.lines has no line nope"]);
  assert.deepEqual(underProblems(null, "nope", []), ["tree-side.lines has no line nope"]);
  assert.deepEqual(underProblems(lines, "dir:|/x/a8f", ["t54", "helpers:t22"]), [
    'under dir:|/x/a8f: ["helpers:t22","t54"], wanted ["t54","helpers:t22"]',
  ]);
  assert.deepEqual(underProblems(lines, "cao:cao-t8", []), ['under cao:cao-t8: ["cao-local/s7"], wanted []']);
  assert.deepEqual(underProblems(lines, "repo:r", ["t9"]), ['under repo:r: ["t22"], wanted ["t9"]']);
  assert.deepEqual(underProblems(lines, "agent:t10", ["t9"]), ['under agent:t10: [], wanted ["t9"]']);
});

test("teamHeight: the rows from the line holding the key to its last deeper line, by the fixed heights; null when absent", () => {
  const team = [{ ...hd("cao-t7", 0), key: "cao:cao-t7" }, ag("s", 1), ag("w", 2), ag("o", 1), ag("t1", 0)];
  assert.equal(teamHeight(team, "cao:cao-t7"), 22 + 3 * 26);
  assert.equal(teamHeight(T8_LINES(), "cao:cao-t8"), 26 + 26);
  assert.equal(teamHeight(T8_LINES(), "nope"), null);
  assert.equal(teamHeight(undefined, "cao:cao-t8"), null);
});

// U9 (T6): s6 (t40) in folder a6 with sub-agents h6b (t41, blocked) and h6a (t42, idle); orphan o6 (t44) under a6.
const T6_WANT = { starter: "t40", blocked: "t41", idle: "t42", orphan: "t44", dir: "/x/folders/a6" };
const sub = (name, depth, address) => ({ ...ag(address, depth), parts: [name], isSub: true, target: { address, hasPane: false } });
const helpersRow = (text, folded) => ({
  key: "helpers:t40",
  kind: "helpers",
  parts: [text],
  depth: 4,
  mark: "none",
  folded,
  starter: "t40",
  target: null,
});
const t6Lines = (folded = false) => [
  { ...hd("a6", 2), key: "dir:|/x/folders/a6" },
  { ...ag("t40", 3), parts: ["s6"] },
  helpersRow(folded ? "1 helper" : "2 helpers", folded),
  sub("h6b", 4, "t41"),
  ...(folded ? [] : [sub("h6a", 4, "t42")]),
  sub("o6", 3, "t44"),
  { ...hd("keys", 2), key: "dir:|/x/folders/keys" },
];

test("T6's check: helpers line right under s6, then h6b and h6a (shown) or h6b only (folded); o6 under a6; order", () => {
  assert.deepEqual(subAgentProblems(t6Lines(), ["t40"], { ...T6_WANT, folded: false }), []);
  assert.deepEqual(subAgentProblems(t6Lines(true), ["t40"], { ...T6_WANT, folded: true }), []);
});

test("T6's check: each wrong tree fails, naming what is wrong", () => {
  const set = (lines, i, over) => lines.map((l, k) => (k === i ? { ...l, ...over } : l));
  const shown = { ...T6_WANT, folded: false };
  const cases = [
    [t6Lines().slice(2), ["t40"], shown, /no agent line for s6 \(t40\)/],
    [set(t6Lines(), 2, { key: "helpers:t9" }), ["t40"], shown, /right under s6 is not helpers:t40 at depth 4/],
    [set(t6Lines(), 2, { parts: ["1 helper"] }), ["t40"], shown, /reads 1 helper, wanted 2 helpers/],
    [set(t6Lines(), 2, { folded: true }), ["t40"], shown, /helpers:t40 is folded, wanted shown/],
    [set(t6Lines(true), 2, { folded: false }), ["t40"], { ...shown, folded: true }, /is shown, wanted folded/],
    [set(t6Lines(), 3, { parts: ["Claude Code"] }), ["t40"], shown, /h6b \(t41\) is not line 2 under s6/],
    [set(t6Lines(), 4, { depth: 5 }), ["t40"], shown, /h6a \(t42\) is not line 3 under s6 at depth 4/],
    [[...t6Lines(true), sub("h6a", 0, "t42")], ["t40"], { ...shown, folded: true }, /h6a still shows while folded/],
    [t6Lines().filter((l) => l.target?.address !== "t44"), ["t40"], shown, /no line for o6 \(t44\)/],
    [set(t6Lines(), 5, { depth: 4 }), ["t40"], shown, /o6 is not under dir:\|\/x\/folders\/a6/],
    [set(t6Lines(), 5, { parts: ["t44"] }), ["t40"], shown, /o6 \(t44\) reads t44/],
    [t6Lines(), [], shown, /tree-side.order has no s6/],
    [t6Lines(), ["t40", "t42"], shown, /tree-side.order has h6a, which has no pane/],
    [t6Lines(), "x", shown, /tree-side.order is not a list/],
    [null, ["t40"], shown, /no agent line for s6/],
  ];
  for (const [lines, order, want, re] of cases) assert.match(subAgentProblems(lines, order, want).join("; "), re);
});

test("T6's check (U7): s6 as a merged agent line, a6 found by lineHas on a merged heading", () => {
  const merged = [mhd(["folders", "a6"], 2, ["dir:|/x/folders", "dir:|/x/folders/a6"]), ...t6Lines().slice(1, 6)];
  assert.deepEqual(subAgentProblems(merged, ["t40"], { ...T6_WANT, folded: false }), []);
  const starter = [
    mag(["a6"], 2, "t40", ["dir:|/x/folders/a6"]),
    ...t6Lines()
      .slice(2, 5)
      .map((l) => ({ ...l, depth: 3 })),
  ];
  assert.match(subAgentProblems(starter, ["t40"], { ...T6_WANT, folded: false }).join("; "), /no line for o6/, "found s6, then no o6");
});

// U4 (NFR4.2): where a tree row is, from the fixed row heights (heading 22, agent 26) and the list's padding 6.
const GEO = { top: 450, x: 60, maxY: 960 };

test("treeRowPoint: top + 6 + the heights of the lines above + half the row's own height, at x", () => {
  const lines = [{ ...hd("r", 0), key: "repo:r" }, ag("t1", 1), { ...hd("keys", 0), key: "dir:|/k" }, ag("t2", 1)];
  assert.deepEqual(treeRowPoint(lines, "repo:r", GEO), { kind: "point", point: [60, 450 + 6 + 11] });
  assert.deepEqual(treeRowPoint(lines, "dir:|/k", GEO), { kind: "point", point: [60, 450 + 6 + 22 + 26 + 11] });
  assert.deepEqual(treeRowPoint(lines, "agent:t2", GEO), { kind: "point", point: [60, 450 + 6 + 22 + 26 + 22 + 13] });
});

test("treeRowPoint: a key not in the lines, or a row below the list's visible bottom, is an error outcome naming it", () => {
  const lines = Array.from({ length: 40 }, (_, i) => ({ ...hd(`h${i}`, 0), key: `k${i}` }));
  assert.equal(treeRowPoint(lines, "k39", GEO).kind, "error");
  assert.match(treeRowPoint(lines, "k39", GEO).reason, /k39.*below 960/);
  assert.match(treeRowPoint(lines, "nope", GEO).reason, /no line nope/);
  assert.equal(treeRowPoint(undefined, "k1", GEO).kind, "error");
});

test("treeRowPoint (U7): a merged agent line is 26 high and found by any of its keys", () => {
  const lines = [mag(["r", "main"], 0, "t1", ["repo:r", "wt:m"]), mhd(["n", "x"], 0, ["dir:|/n", "dir:|/n/x"]), ag("t2", 1)];
  assert.deepEqual(treeRowPoint(lines, "wt:m", GEO), { kind: "point", point: [60, 450 + 6 + 13] });
  assert.deepEqual(treeRowPoint(lines, "dir:|/n/x", GEO), { kind: "point", point: [60, 450 + 6 + 26 + 11] });
  assert.deepEqual(treeRowPoint(lines, "agent:t2", GEO), { kind: "point", point: [60, 450 + 6 + 26 + 22 + 13] });
});

// ---------- U6 (T7, C10): reveal, Sessions rows, the selection, the panel ----------
const t7Lines = (marked = true, folded = false) => [
  { ...hd("r", 0), key: "repo:r" },
  ag("t1", 1),
  { ...hd("cao-t7", 0), key: "cao:cao-t7", folded, ...(marked ? { marked: true } : {}) },
  ...(folded ? [] : [ag("cao-local/s3", 1), ag("cao-local/s4", 2)]),
];
// cao:cao-t7's top in the scroll area's content: the 6 px padding, then r (22) and t1 (26)
const T7_TOP = 6 + 22 + 26;

// Q123 C: the whole team (the heading and every line deeper than it) must be in the view: 22 + 26 + 26
const T7_TEAM = 22 + 26 + 26;
test("revealProblems: the open heading and its whole team inside the view tree-side.scroll reports; the 6 px padding counts", () => {
  assert.deepEqual(revealProblems(t7Lines(), { key: "cao:cao-t7", y: T7_TOP, height: T7_TEAM }, "cao:cao-t7"), []);
  assert.deepEqual(revealProblems(t7Lines(), { key: "cao:cao-t7", y: 0, height: 200 }, "cao:cao-t7"), []);
  assert.match(revealProblems(t7Lines(), { key: "cao:cao-t7", y: T7_TOP - 6, height: T7_TEAM }, "cao:cao-t7").join(), /outside the view/);
  assert.match(revealProblems(t7Lines(), { key: "cao:cao-t7", y: T7_TOP + 6, height: T7_TEAM }, "cao:cao-t7").join(), /outside the view/);
  assert.match(revealProblems(t7Lines(), { key: "cao:cao-t7", y: T7_TOP + 30, height: 89 }, "cao:cao-t7").join(), /outside the view/);
  assert.deepEqual(revealProblems(t7Lines(), { key: "cao:cao-t7", y: T7_TOP, height: T7_TEAM - 1 }, "cao:cao-t7"), [
    `cao:cao-t7 and its team at ${T7_TOP}-${T7_TOP + T7_TEAM} is outside the view ${T7_TOP}-${T7_TOP + T7_TEAM - 1}`,
  ]);
});

test("revealProblems (U7): a merged CAO line found by lineHas; its worker one level under it counts in the team", () => {
  const lines = T8_LINES();
  const top = 6 + 26 + 22 + 26 + 22 + 26;
  assert.deepEqual(
    revealProblems(
      lines.map((l) => (lineHas(l, "cao:cao-t8") ? { ...l, marked: true } : l)),
      { key: "cao:cao-t8", y: top, height: 52 },
      "cao:cao-t8",
    ),
    [],
  );
  assert.deepEqual(revealProblems(lines, { key: "cao:cao-t8", y: top, height: 52 }, "cao:cao-t8"), [], "#46: marked or not, the same");
  assert.deepEqual(revealProblems(lines, { key: "cao:cao-t8", y: top + 1, height: 52 }, "cao:cao-t8").length, 1, "out of view still fails");
});

test("revealProblems (#46): no line, folded, a scroll for another key or none, each named; the mark is not checked", () => {
  const view = { key: "cao:cao-t7", y: 0, height: 200 };
  assert.deepEqual(revealProblems(t7Lines(), view, "cao:x"), ["tree-side.lines has no line cao:x"]);
  assert.deepEqual(revealProblems(t7Lines(false), view, "cao:cao-t7"), [], "#46 (FR2.4): an unmarked revealed heading passes");
  assert.deepEqual(revealProblems(t7Lines(true, true), view, "cao:cao-t7"), ["cao:cao-t7 is folded"]);
  assert.deepEqual(revealProblems(t7Lines(), { ...view, key: "cao:y" }, "cao:cao-t7"), [
    "tree-side.scroll is for cao:y, wanted cao:cao-t7",
  ]);
  assert.deepEqual(revealProblems(t7Lines(), undefined, "cao:cao-t7"), ["tree-side.scroll is for undefined, wanted cao:cao-t7"]);
  assert.deepEqual(revealProblems(t7Lines(), { key: "cao:cao-t7", y: "0", height: 9 }, "cao:cao-t7"), [
    "tree-side.scroll has no numeric y and height",
  ]);
});

test("treeRowPoint with scrollY: the row moves up by the scroll; a row scrolled above the list is an error", () => {
  const geo = { top: 879, x: 60, maxY: 967 };
  assert.deepEqual(treeRowPoint(t7Lines(), "cao:cao-t7", { ...geo, scrollY: T7_TOP }), { kind: "point", point: [60, 879 + 11] });
  assert.match(treeRowPoint(t7Lines(), "repo:r", { ...geo, scrollY: T7_TOP }).reason, /repo:r.*above 879/);
});

const ORDER5 = ["cao-alpha", "cao-beta", "cao-c7-smoke", "cao-t5", "cao-t7"];
test("sessionRowPoint: a Sessions row by its name's place; an absent name or a row below maxY is an error", () => {
  const geo = { top: 502, pitch: 33, x: 100, maxY: 846 };
  assert.deepEqual(sessionRowPoint(ORDER5, "cao-alpha", geo), { kind: "point", point: [100, 502] });
  assert.deepEqual(sessionRowPoint(ORDER5, "cao-t7", geo), { kind: "point", point: [100, 634] });
  assert.match(sessionRowPoint(ORDER5, "cao-x", geo).reason, /no row cao-x/);
  assert.match(sessionRowPoint(ORDER5, "cao-t7", { ...geo, maxY: 600 }).reason, /cao-t7 at y 634 is below 600/);
  assert.equal(sessionRowPoint(undefined, "cao-t7", geo).kind, "error");
});

test("selectionProblems: {kind, name} only passes; an at stamp or a wrong name fails", () => {
  assert.deepEqual(selectionProblems({ "caowin.selection": { kind: "session", name: "cao-alpha" } }, "cao-alpha"), []);
  assert.deepEqual(selectionProblems({ "caowin.selection": { kind: "session", name: "cao-alpha", at: 5 } }, "cao-alpha"), [
    "caowin.selection has at besides kind and name (a click stamp in cao)",
  ]);
  assert.match(selectionProblems({ "caowin.selection": { kind: "session", name: "cao-beta" } }, "cao-alpha").join(), /wanted cao-alpha/);
  assert.match(selectionProblems({}, "cao-alpha").join(), /is null, wanted cao-alpha/);
});

// Q113 X, probe P7: a toast shows in herdr-app status as an overlay "toast" (no text; one per toast); errors stays [].
test("toastProblems: a toast overlay beyond T7's start baseline is a problem; one already there at the start is not", () => {
  assert.deepEqual(toastProblems(["layout"], []), []);
  assert.deepEqual(toastProblems(["toast"], []), ['1 new toast shown (overlays ["toast"])']);
  assert.deepEqual(toastProblems(["toast", { id: "toast" }], ["frame-welcome"]), [
    '2 new toasts shown (overlays ["toast",{"id":"toast"}])',
  ]);
  assert.deepEqual(toastProblems(["toast"], ["toast"]), [], "a toast from before T7");
  assert.deepEqual(toastProblems(["toast", "toast"], ["toast"]), ['1 new toast shown (overlays ["toast","toast"])']);
  assert.deepEqual(toastProblems(null, undefined), []);
  assert.deepEqual(toastProblems(["toast"], "x"), ['1 new toast shown (overlays ["toast"])'], "a bad baseline counts as none");
});

// Q114 B: after overlay.close the next click waits until two status polls in a row show no peek and the focus fields
// (space, tab, focused_pane, agent) back to what they were before the peek; a bounded wait fails with its own message.
test("peekSettle: settled only after two consecutive polls with no peek and the focus back; else wait, then timeout", () => {
  const before = focusOf({ space: null, tab: null, focused_pane: null, agent: null, overlays: ["frame-welcome"] });
  assert.deepEqual(before, { space: null, tab: null, focused_pane: null, agent: null });
  assert.deepEqual(focusOf(undefined), before, "a missing field reads as null");
  const calm = { overlays: ["frame-welcome"], ...before };
  const peek = { ...calm, overlays: ["frame-welcome", "layout"] };
  const away = { ...calm, focused_pane: "p1" };
  assert.deepEqual(peekSettle([calm], before, 0), { kind: "wait" }, "one calm poll is not enough");
  assert.deepEqual(peekSettle([peek, calm, calm], before, 500), { kind: "settled" });
  assert.deepEqual(peekSettle([calm, peek, calm], before, 500), { kind: "wait" }, "not consecutive");
  assert.deepEqual(peekSettle([calm, away], before, 250), { kind: "wait" }, "focus not back");
  assert.deepEqual(peekSettle([calm, null], before, 250), { kind: "wait" }, "a failed status read is not calm");
  assert.deepEqual(peekSettle([away, away], { ...before, focused_pane: "p1" }, 250), { kind: "settled" }, "focus as before");
  assert.deepEqual(peekSettle([calm, calm], before, 99_999), { kind: "settled" }, "settled wins over the time");
  const late = peekSettle([peek, away], before, PEEK_SETTLE_MS);
  assert.equal(late.kind, "timeout");
  assert.equal(
    late.reason,
    `peek did not settle after overlay.close (${PEEK_SETTLE_MS} ms): overlays ["frame-welcome"], focus ` +
      '{"space":null,"tab":null,"focused_pane":"p1","agent":null}, wanted {"space":null,"tab":null,"focused_pane":null,"agent":null}',
  );
  assert.equal(peekSettle([peek], before, PEEK_SETTLE_MS - 1).kind, "wait", "inside the bound");
  assert.match(peekSettle([null], before, PEEK_SETTLE_MS).reason, /overlays null, focus/);
});

test("panelProblems and panelShown: the record open on its list with a read view; the block's saved state", () => {
  const view = { at: 5, rows: [] };
  const open = (list) => ({ "caowin.rside": { open: true, list }, "caowin.flowsView": view, "caowin.workflowsView": { at: null } });
  assert.deepEqual(panelProblems(open("flows"), { open: true, list: "flows" }), []);
  assert.deepEqual(panelProblems(open("flows"), { open: true, list: "workflows" }), [
    "caowin.rside shows flows, wanted workflows",
    "caowin.workflowsView.at is not a number",
  ]);
  assert.deepEqual(panelProblems(open("flows"), { open: false }), ["caowin.rside is open, wanted closed"]);
  assert.deepEqual(panelProblems({}, { open: true, list: "flows" }), ["caowin.rside is closed, wanted open"]);
  assert.deepEqual(panelProblems({}, { open: false }), []);
  const root = scratch();
  assert.equal(panelShown(root), false, "no state file");
  fs.mkdirSync(path.join(root, "app/layouts/.state"), { recursive: true });
  const save = (nodes) => fs.writeFileSync(path.join(root, "app/layouts/.state/tree.json"), JSON.stringify({ nodes }));
  save({ "cao-window-panel": { hidden: false } });
  assert.equal(panelShown(root), true);
  save({});
  assert.equal(panelShown(root), false);
  save({ agents: { size: { px: 120 } } });
  assert.equal(agentsPx(root), 120);
  fs.writeFileSync(path.join(root, "app/layouts/.state/tree.json"), "{half");
  assert.equal(panelShown(root), false, "half written");
  assert.equal(agentsPx(root), undefined);
});

// T4: k-blocked (t17) above k-idle (t16) in the lines and in the order sent to Herdr.
const keysLines = () => [{ ...hd("keys", 1), key: "dir:|/r/keys" }, ag("t17", 2), ag("t16", 2)];
const ORDER = { first: "t17", second: "t16" };

test("T4's order check: first above second in tree-side.lines and in tree-side.order", () => {
  const KEYS = keysLines();
  assert.deepEqual(orderProblems(KEYS, ["t9", "t17", "t16"], ORDER), []);
});

test("T4's order check: wrong order, a missing line, or a missing or bad tree-side.order fails, naming it", () => {
  const KEYS = keysLines();
  assert.deepEqual(orderProblems([KEYS[0], KEYS[2], KEYS[1]], ["t16", "t17"], ORDER), [
    "tree-side.lines has t17 after t16",
    "tree-side.order has t17 after t16",
  ]);
  assert.deepEqual(orderProblems([KEYS[0], KEYS[1]], ["t17"], ORDER), [
    "tree-side.lines has no agent line for t16",
    "tree-side.order has no t16",
  ]);
  assert.deepEqual(orderProblems(undefined, undefined, ORDER), [
    "tree-side.lines has no agent line for t17",
    "tree-side.lines has no agent line for t16",
    "tree-side.order is not a list",
  ]);
});

test("T4's fold check: the heading folded with nothing under it, or open with its lines under it", () => {
  const KEYS = keysLines();
  const shut = [{ ...KEYS[0], folded: true }, hd("notes", 1)];
  const open = [{ ...KEYS[0], folded: false }, ...KEYS.slice(1)];
  assert.deepEqual(foldProblems(shut, "dir:|/r/keys", true), []);
  assert.deepEqual(foldProblems(open, "dir:|/r/keys", false), []);
  assert.deepEqual(foldProblems(open, "dir:|/r/keys", true), ["heading dir:|/r/keys is open, wanted folded"]);
  assert.deepEqual(foldProblems(shut, "dir:|/r/keys", false), ["heading dir:|/r/keys is folded, wanted open"]);
  assert.deepEqual(foldProblems([{ ...KEYS[0], folded: true }, ag("t17", 2)], "dir:|/r/keys", true), [
    "folded heading dir:|/r/keys still shows t17",
  ]);
  assert.deepEqual(foldProblems([{ ...KEYS[0], folded: false }], "dir:|/r/keys", false), [
    "open heading dir:|/r/keys shows nothing under it",
  ]);
  assert.deepEqual(foldProblems(undefined, "dir:|/r/keys", true), ["tree-side.lines has no heading dir:|/r/keys"]);
});

test("T4's fold check (U7): a merged heading found by any of its keys; a merged agent line is never a fold target", () => {
  const shut = [mhd(["r", "main"], 0, ["repo:r", "wt:m"], true), hd("x", 0)];
  const open = [mhd(["r", "main"], 0, ["repo:r", "wt:m"]), ag("t1", 1), ag("t2", 1)];
  assert.deepEqual(foldProblems(shut, "repo:r", true), []);
  assert.deepEqual(foldProblems(shut, "wt:m", true), []);
  assert.deepEqual(foldProblems(open, "wt:m", false), []);
  assert.deepEqual(foldProblems(open, "repo:r", true), ["heading repo:r is open, wanted folded"]);
  assert.deepEqual(foldProblems([mag(["r", "main"], 0, "t1", ["repo:r", "wt:m"])], "wt:m", false), ["tree-side.lines has no heading wt:m"]);
});

test("T1 and T4's checks (U7): merged agent lines count as agent lines", () => {
  const lines = [mag(["r", "main"], 0, "t17", ["repo:r", "wt:m"]), mag(["k"], 0, "t16", ["dir:|/k"])];
  assert.deepEqual(orderProblems(lines, ["t17", "t16"], ORDER), []);
  assert.deepEqual(treeProblems({ "tree-side.lines": lines }, ["t16", "t17"], null), []);
});

// T3's lines (U7): notes at any depth (a heading, or the last part of a merged heading), with exactly the merged agent
// lines a and b one level down, each the expected agent.
const FOLDERS = {
  parent: "notes",
  children: [
    ["a", "t30"],
    ["b", "t31"],
  ],
};
const notesAt = (d) => [hd("notes", d), mag(["a"], d + 1, "t30", ["dir:|/n/a"]), mag(["b"], d + 1, "t31", ["dir:|/n/b"])];

test("T3's check: notes at any depth, or merged into its parent, holding exactly a and b as merged agent lines", () => {
  assert.deepEqual(folderProblems(notesAt(0), FOLDERS), []);
  assert.deepEqual(folderProblems([hd("hs-x", 0), ag("t1", 1), hd("folders", 1), ...notesAt(2), ag("t9", 0)], FOLDERS), []);
  assert.deepEqual(folderProblems([...GROUPED, ...notesAt(0)], FOLDERS), []);
  assert.deepEqual(folderProblems([mhd(["folders", "notes"], 1, ["dir:|/f", "dir:|/f/n"]), ...notesAt(1).slice(1)], FOLDERS), []);
});

test("T3's check: a missing notes or child, an extra line under notes, a child not merged or holding another agent, each named", () => {
  assert.deepEqual(folderProblems([ag("t30", 0), ag("t31", 0)], FOLDERS), ["tree-side.lines has no folder heading notes"]);
  assert.deepEqual(folderProblems(undefined, FOLDERS), ["tree-side.lines has no folder heading notes"]);
  assert.deepEqual(folderProblems([hd("notes", 0), hd("a", 1), ag("t30", 2), ag("t31", 2)], FOLDERS), [
    "folder a is a heading line, wanted a merged agent line",
    "folder notes has no line b",
  ]);
  assert.deepEqual(folderProblems([...notesAt(0), hd("c", 1), ag("t32", 2)], FOLDERS), ["folder notes has an extra line c at depth 1"]);
  assert.deepEqual(folderProblems([...notesAt(0), ag("t32", 1)], FOLDERS), ["folder notes has an extra line t32 at depth 1"]);
  assert.deepEqual(folderProblems([hd("notes", 0), mag(["a"], 1, "t39", ["dir:|/n/a"]), notesAt(0)[2]], FOLDERS), [
    "folder a holds t39, wanted t30",
  ]);
  // b outside notes's block (shallower) is misplaced: notes has no b
  assert.deepEqual(folderProblems([hd("notes", 1), mag(["a"], 2, "t30", ["dir:|/n/a"]), mag(["b"], 1, "t31", ["dir:|/n/b"])], FOLDERS), [
    "folder notes has no line b",
  ]);
});

// T2's lines as tree-side draws them: repository r, worktrees main and feat-x, one agent under each.
const hd = (label, depth) => ({ key: `h:${label}`, kind: "heading", parts: [label], depth, mark: "none", target: null });
const ag = (address, depth) => ({ ...agentLineAt(address), depth });
const agentLineAt = (address) => ({
  key: `agent:${address}`,
  kind: "agent",
  parts: ["x"],
  depth: 0,
  mark: "ring",
  target: { address, hasPane: true },
});
// U7: a worktree with one agent is that agent's merged line, one level under the repository heading.
const GROUPED = [hd("r", 0), mag(["feat-x"], 1, "t21", ["wt:/r-feat-x"]), mag(["main"], 1, "t20", ["wt:/r"]), ag("t10", 0)];
const WANT = {
  repo: "r",
  worktrees: [
    ["main", "t20"],
    ["feat-x", "t21"],
  ],
};

test("T2's check: one heading r at depth 0 with main and feat-x as merged agent lines at depth 1, each the expected agent", () => {
  assert.deepEqual(repoProblems(GROUPED, WANT), []);
  assert.deepEqual(repoProblems([ag("t20", 0), ag("t21", 0)], WANT), ["tree-side.lines has no repository heading r"]);
  assert.deepEqual(repoProblems(undefined, WANT), ["tree-side.lines has no repository heading r"]);
  assert.deepEqual(repoProblems([hd("r", 0), hd("main", 1), ag("t20", 2), ag("t21", 2)], WANT), [
    "worktree main is a heading line, wanted a merged agent line",
    "repository r has no worktree line feat-x",
  ]);
  assert.deepEqual(
    repoProblems([hd("r", 0), GROUPED[1], mag(["main"], 1, "t29", ["wt:/r"]), hd("other", 0), mag(["x"], 1, "t20", ["wt:/o"])], WANT),
    ["worktree main holds t29, wanted t20"],
  );
});

const agentLine = (address) => ({
  key: `agent:${address}`,
  kind: "agent",
  parts: ["x"],
  depth: 0,
  mark: "ring",
  target: { address, hasPane: true },
});

test("T1's check: one tree-side agent line per started agent, and no tree.error", () => {
  const shared = { "tree-side.lines": [agentLine("t3"), agentLine("t4")] };
  assert.deepEqual(treeProblems(shared, ["t3", "t4"], null), []);
  assert.deepEqual(treeProblems({ "tree-side.lines": [agentLine("t3")] }, ["t3", "t4"], null), [
    "tree-side.lines has no agent line for t4",
  ]);
  assert.deepEqual(treeProblems({}, ["t3"], null), ["tree-side.lines has no agent line for t3"]);
  assert.deepEqual(treeProblems(shared, ["t3", "t4"], "bad block"), ["layouts/tree.error: bad block"]);
  assert.deepEqual(treeProblems({ "tree-side.lines": [{ ...agentLine("t3"), kind: "heading" }] }, ["t3"], null), [
    "tree-side.lines has no agent line for t3",
  ]);
});

// U11 (NFR4.2): "No agents" while agents exist is a failure; with no agent it is the expected line.
const emptyLine = { key: "empty:agents", kind: "empty", parts: ["No agents"], depth: 0, mark: "none", target: null };

test("T1's check: a No agents line while agents were started fails, naming the line", () => {
  assert.deepEqual(treeProblems({ "tree-side.lines": [emptyLine, agentLine("t3")] }, ["t3"], null), [
    "tree-side.lines shows No agents while 1 agent exists",
  ]);
  assert.deepEqual(treeProblems({ "tree-side.lines": [emptyLine] }, ["t3", "t4"], null), [
    "tree-side.lines has no agent line for t3",
    "tree-side.lines has no agent line for t4",
    "tree-side.lines shows No agents while 2 agents exist",
  ]);
});

test("T1's check: a No agents line with no agent started is no problem", () => {
  assert.deepEqual(treeProblems({ "tree-side.lines": [emptyLine] }, [], null), []);
});

const tree = (app) => ({
  type: "root",
  rect: { x: 0, y: 0, width: 1600, height: 1000 },
  nodes: [{ type: "output", name: "HEADLESS-1", nodes: [{ type: "workspace", nodes: app ? [app] : [], floating_nodes: [] }] }],
});
const APP = { type: "con", pid: 4321, app_id: "herdr-app", name: "Herdr", rect: { x: 0, y: 0, width: 1600, height: 1000 } };

// U5 (T5): the CAO team in tree-side's lines. Names are the CAO names T5 gives its stand-ins.
const cao = (name, depth, address, contextPercent = null) => ({ ...ag(address, depth), parts: [name], isCao: true, contextPercent });
// U7: the supervisor alone at the top of its team merges with the CAO session's line (`cao-t5 <dot> supervisor`), its
// workers one level under it; r5 with one worktree and one agent is `r5 <dot> main`; cao-alpha's row name is agentName.
// In the patterns below `.` stands for the middle dot (ASCII source).
const caoSup = (session, address, agentName) =>
  mag([session, "supervisor"], 0, address, [`cao:${session}`], {
    isCao: true,
    contextPercent: null,
    agentName,
    target: { address, hasPane: false },
  });
const T5_ADDR = { s5: "cao-local/t3", w5: "cao-local/t9", n5: "t20" };
const t5Lines = () => [
  mag(["r5", "main"], 0, "t20", ["repo:/x/r5/.git", "wt:/x/r5"]),
  caoSup("cao-alpha", "cao-local/t1", "developer"),
  caoSup("cao-t5", "cao-local/t3", "sup-t5"),
  cao("w6-t5", 1, "cao-local/t4", 37),
  cao("w5-t5", 1, "cao-local/t9"),
];
const t5Order = ["t20", "cao-local/t9"];

test("T5's check: cao-t5 <dot> supervisor (s5) at d0, w6 (done, 37%) above w5 (working) at d1; w5 and n5 once; order; cao-alpha's cached name", () => {
  assert.deepEqual(caoTeamProblems(t5Lines(), t5Order, T5_ADDR), []);
});

test("T5's check: each wrong tree fails, naming what is wrong", () => {
  const without = (i) => t5Lines().filter((_, k) => k !== i);
  const swap = (lines, i, j) => (([lines[i], lines[j]] = [lines[j], lines[i]]), lines);
  const set = (i, over) => t5Lines().map((l, k) => (k === i ? { ...l, ...over } : l));
  const cases = [
    [without(2), t5Order, /no line cao:cao-t5/],
    [set(2, { kind: "merged-heading" }), t5Order, /cao:cao-t5 is a merged-heading cao-t5 . supervisor at depth 0, wanted/],
    [set(2, { parts: ["cao-t5", "sup-t5"] }), t5Order, /cao:cao-t5 is a merged-agent cao-t5 . sup-t5 at depth 0/],
    [set(2, { depth: 1 }), t5Order, /at depth 1, wanted cao-t5 . supervisor, a merged agent line at depth 0/],
    [
      set(2, { target: { address: "cao-local/t8", hasPane: false } }),
      t5Order,
      /cao-t5 . supervisor holds cao-local\/t8, wanted sup-t5 \(cao-local\/t3\)/,
    ],
    [swap(t5Lines(), 3, 4), t5Order, /w6-t5 is not above w5-t5/],
    [without(3), t5Order, /no w6-t5 at depth 1/],
    [set(3, { depth: 2 }), t5Order, /no w6-t5 at depth 1/],
    [[...t5Lines(), ag("cao-local/t9", 0)], t5Order, /2 lines for w5-t5/],
    [set(4, { target: { address: "cao-local/t8", hasPane: true } }), t5Order, /w5-t5 is not at cao-local\/t9/],
    [without(0), t5Order, /0 lines for n5/],
    [set(0, { parts: ["r5", "feat-x"] }), t5Order, /n5 is not r5 . main/],
    [t5Lines(), ["t20"], /tree-side.order has w5-t5 0 times/],
    [t5Lines(), [...t5Order, "cao-local/t3"], /tree-side.order has sup-t5/],
    [t5Lines(), "x", /tree-side.order is not a list/],
    [set(1, { agentName: "a1b2c3d4" }), t5Order, /cao-alpha shows no developer/],
    [set(1, { kind: "merged-heading" }), t5Order, /cao-alpha shows no developer/],
    [set(3, { contextPercent: null }), t5Order, /w6-t5 shows null, wanted 37/],
    [set(4, { contextPercent: 0 }), t5Order, /w5-t5 shows 0, wanted null/],
    [set(2, { contextPercent: 5 }), t5Order, /sup-t5 shows 5, wanted null/],
    [null, t5Order, /no line cao:cao-t5/],
  ];
  for (const [lines, order, want] of cases) assert.match(caoTeamProblems(lines, order, T5_ADDR).join("; "), want);
});

// ---------- U10: machines ----------
// A machine heading (`This computer` keyed `machine:`), as tree-side draws it at depth 0.
const mh = (label, key) => ({ key, kind: "heading", parts: [label], depth: 0, mark: "none", target: null, folded: false });
const NO_MACHINE = (key) => ({ kind: "missing", reason: `tree-side.lines has no machine heading ${key}` });

test("machineBase (#45): one deeper than the plain machine heading; a line holding the key that is no heading, or none, is a named problem", () => {
  const lines = [mh("cao-local", "machine:cao-local"), hd("cao-alpha", 1), mh("This computer", "machine:"), hd("r", 1)];
  assert.deepEqual(machineBase(lines, "machine:"), { kind: "depth", depth: 1 });
  assert.deepEqual(machineBase(lines, "machine:cao-local"), { kind: "depth", depth: 1 });
  const merged = [mag(["This computer", "r", "main"], 0, "t1", ["machine:", "repo:/r/.git", "wt:/r"])];
  assert.deepEqual(machineBase(merged, "machine:"), NO_MACHINE("machine:"), "a merged machine line is no machine heading");
  assert.deepEqual(machineBase([hd("r", 0)], "machine:"), { kind: "missing", reason: "tree-side.lines has no machine heading machine:" });
  assert.equal(machineBase(undefined, "machine:").kind, "missing");
});

test("T2's and T5's checks (U10): relative to their machine heading's depth", () => {
  const under = (lines) => lines.map((l) => ({ ...l, depth: l.depth + 1 }));
  assert.deepEqual(repoProblems([mh("This computer", "machine:"), ...under(GROUPED)], { ...WANT, depth: 1 }), []);
  assert.deepEqual(repoProblems(under(GROUPED), WANT), ["tree-side.lines has no repository heading r"]);
  assert.deepEqual(caoTeamProblems([mh("cao-local", "machine:cao-local"), ...under(t5Lines())], t5Order, { ...T5_ADDR, depth: 1 }), []);
  assert.match(caoTeamProblems(under(t5Lines()), t5Order, T5_ADDR).join("; "), /a merged agent line at depth 0/);
});

// T10: depth-0 lines cao-local, m2 (#45: its own line, its one chain merged below), This computer; cao-local's
// repository and CAO session.
const T10_ROOT = "/tmp/hs-x";
const t10Lines = () => [
  mh("cao-local", "machine:cao-local"),
  { ...hd("r10c", 1), key: `repo:cao-local|${T10_ROOT}/repos/r10c/.git` },
  mag(["cao-t10", "supervisor"], 1, "cao-local/s9", ["cao:cao-t10"]),
  mh("m2", "machine:m2"),
  mag(["r10", "main"], 1, "m2/t30", [`repo:m2|${T10_ROOT}/repos/r10/.git`, `wt:m2|${T10_ROOT}/repos/r10`]),
  mh("This computer", "machine:"),
  mag(["r10", "main"], 1, "t31", [`repo:${T10_ROOT}/repos/r10/.git`, `wt:${T10_ROOT}/repos/r10`]),
];

test("machineProblems: the depth-0 lines' first parts in order, plain or merged", () => {
  assert.deepEqual(machineProblems(t10Lines(), ["cao-local", "m2", "This computer"]), []);
  assert.deepEqual(machineProblems(t10Lines(), ["cao-local", "This computer"]), [
    `machine lines ${JSON.stringify(["cao-local", "m2", "This computer"])}, wanted ${JSON.stringify(["cao-local", "This computer"])}`,
  ]);
  assert.match(machineProblems(t10Lines().slice(3), ["cao-local", "m2", "This computer"]).join(), /machine lines \["m2","This computer"\]/);
  assert.match(machineProblems("bad", ["m2"]).join(), /machine lines \[\]/);
});

test("underMachineProblems: the machine line's block holds the key (as key or in keys); a missing machine or key is named", () => {
  assert.deepEqual(underMachineProblems(t10Lines(), "machine:cao-local", "cao:cao-t10"), []);
  assert.deepEqual(underMachineProblems(t10Lines(), "machine:m2", `wt:m2|${T10_ROOT}/repos/r10`), [], "its block counts");
  assert.deepEqual(underMachineProblems(t10Lines(), "machine:", `repo:${T10_ROOT}/repos/r10/.git`), []);
  assert.deepEqual(underMachineProblems(t10Lines(), "machine:", "cao:cao-t10"), ["machine: holds no line cao:cao-t10"]);
  assert.deepEqual(underMachineProblems(t10Lines().slice(1), "machine:cao-local", "cao:cao-t10"), [
    "tree-side.lines has no machine line machine:cao-local",
  ]);
  assert.deepEqual(underMachineProblems(null, "machine:", "x"), ["tree-side.lines has no machine line machine:"]);
});

// ---------- T12 (#45, #46, #47): the pure checks ----------
test("machineLineProblems (#45, FR1.1): the machine heading alone on its line, its one child chain one level under it", () => {
  const ok = [
    mh("cao-local", "machine:cao-local"),
    hd("x", 1),
    mh("m2", "machine:m2"),
    mag(["r12", "main"], 1, "m2/t30", ["repo:m2|r12", "wt:m2|r12"]),
    mh("This computer", "machine:"),
  ];
  assert.deepEqual(machineLineProblems(ok, "machine:m2"), []);
  const merged = [mag(["m2", "r12", "main"], 0, "m2/t30", ["machine:m2", "repo:m2|r12", "wt:m2|r12"])];
  assert.deepEqual(machineLineProblems(merged, "machine:m2"), [
    "machine:m2 is a merged-agent line, wanted a heading alone on its line",
    "machine:m2 has 0 lines one level under it, wanted its one child chain",
  ]);
  assert.deepEqual(machineLineProblems([mh("m2", "machine:m2"), ag("a", 1), ag("b", 1)], "machine:m2"), [
    "machine:m2 has 2 lines one level under it, wanted its one child chain",
  ]);
  assert.deepEqual(machineLineProblems(null, "machine:m2"), ["tree-side.lines has no line machine:m2"]);
});

test("focusProblems (#46, FR2.1, FR2.3): exactly one marked line, and it is that address's line", () => {
  const lines = [mh("m2", "machine:m2"), { ...ag("m2/t30", 1), marked: true }, ag("cao-local/t31", 1)];
  assert.deepEqual(focusProblems(lines, "m2/t30"), []);
  assert.deepEqual(focusProblems(lines, "cao-local/t31"), ["the marked line is m2/t30, wanted cao-local/t31"]);
  assert.deepEqual(focusProblems([ag("a", 0)], "a"), ["0 lines marked, wanted 1 (a)"]);
  assert.deepEqual(
    focusProblems(
      [
        { ...ag("a", 0), marked: true },
        { ...hd("h", 0), marked: true },
      ],
      "a",
    ),
    ["2 lines marked, wanted 1 (a)"],
  );
  assert.deepEqual(focusProblems([{ ...hd("h", 0), marked: true }], "a"), ["the marked line is h:h, wanted a"]);
  assert.deepEqual(focusProblems(undefined, "a"), ["0 lines marked, wanted 1 (a)"]);
});

test("barProblems (#47, FR3.3): the bar button selected is the open list's (caowin.rside, which the bar draws from), or none", () => {
  assert.deepEqual(barProblems({ open: true, list: "flows" }, "flows"), []);
  assert.deepEqual(barProblems({ open: false, list: "workflows" }, null), []);
  assert.deepEqual(barProblems(null, null), []);
  assert.deepEqual(barProblems({ open: true, list: "flows" }, "workflows"), ["the selected bar button is flows, wanted workflows"]);
  assert.deepEqual(barProblems({ open: false, list: "flows" }, "flows"), ["the selected bar button is none, wanted flows"]);
  assert.deepEqual(barProblems({ open: true, list: "workflows" }, null), ["the selected bar button is workflows, wanted none"]);
});

test("findWindow takes the app's node from swaymsg -t get_tree, and null when there is none", () => {
  assert.deepEqual(findWindow(tree(APP)), APP);
  assert.equal(findWindow(tree(null)), null);
  assert.equal(findWindow(tree({ ...APP, rect: { x: 0, y: 0, width: 0, height: 0 } })), null);
  const floating = { ...APP, type: "floating_con" };
  const t = tree(null);
  t.nodes[0].nodes[0].floating_nodes.push(floating);
  assert.deepEqual(findWindow(t), floating);
});

// A scratch Herdr played by a model of what the spike saw on headless sway, kind `window`: clicks land by position,
// wtype types into the focused field, Tab moves Session name to Working directory, Esc on an edited form asks
// (real runs 2026-12-12, caret in either field), Close asks, a swap closes the form, the
// dialog lease outlives a swap. Options turn single behaviours the other way. The clock moves only by sleep.
// r2 U2 (T16): this repository's key bindings, which the world routes a wtype chord through as Herdr does.
const KEYS_JSON = JSON.parse(fs.readFileSync(new URL("../../config/keys.json", import.meta.url), "utf8"));

function world(opts = {}) {
  const root = scratch();
  const run = { ...newRun(root), gatePassed: true };
  const calls = [];
  const moves = [];
  let clock = 1_000_000;
  const ui = {
    layout: "main",
    welcome: !opts.noWelcome,
    form: null,
    help: false,
    until: 0,
    focus: null,
    colors: { "cao-alpha": "a", "cao-beta": "b" },
    // U7: tree-side.folds and tree-side.helpers as tree-side keeps them (changed by clickAction on a clicked line)
    folds: {},
    helperFolds: {},
    // U6 (T7, C10): caowin.selection, caowin.rside, tree-side.scroll, the agents block's px size (null: weight 3)
    selection: null,
    rside: null,
    scroll: null,
    agentsPx: null,
    // U7 (T8, P6): the agent status reports after an agent.focus click
    focusAgent: null,
    // Q113 X (probe P7): toasts shown, {from, until} on the clock; a toast lasts TOAST_MS
    toasts: [],
    // Q114 B: when overlay.close last closed a peek (opts.peekLingers: a click within 250 ms of it is absorbed, as
    // run 2 saw); opts.focusAway: from a close in T7 (agents resized) on, status reports focused_pane "p9" (never back)
    closedAt: -Infinity,
    paneAway: false,
    // U8 (T9): tree-side's first-seen memory, empty again each time tree is shown (Herdr starts its mods fresh)
    seen: new Map(),
    // U10 (T10): the second scratch machine m2, added and removed by hc machine (cao-local is always configured)
    m2: false,
    // U12 (T10, T11): caowin.cao as cao-window-side writes it, and tree-side's sawCheck (fresh each time tree is shown)
    cao: { auth: false, unreachable: false },
    sawCheck: false,
    // #33: the welcome stays listed until this clock after the input that closed it (opts.welcomeCloseDelay)
    welcomeUntil: 0,
    // T13: caowin.flowsView as the side mod publishes it (a bar press with the sidebar hidden reads it again)
    flowsView: { rows: [], at: 1 },
    // #48 (T13): the fake server's flow names (fetchFn POST / DELETE change them) and when the shown list last fetched
    flowNames: ["daily"],
    flowsAt: -Infinity,
    // #48 revision 1 (T13): caowin.workflowsView as the bar copy publishes it, the fake server's workflow names
    // (fetchFn POST / DELETE change them) and when the bar last tried to load the list (a failed load counts)
    workflowsView: { rows: [], at: 1 },
    workflowNames: [],
    workflowsAt: -Infinity,
    // #51 (T14): caowin.sessionsMark as the Sessions copy writes it in tree (kept as last written elsewhere)
    sessionsMark: null,
    // r2 U3 (T17): caowin.sessionsScroll as the Sessions copy writes it in tree, and its memory of the name last
    // scrolled to (fresh each time tree is shown)
    sessionsScroll: null,
    scrolledTo: undefined,
    // r2 U5 (T19): the terminal pane.focus (or the last-pane key) focused, and shared lastpane.list as the recorders
    // write it (opts.localList: one list per layout, as a record kept in each mod); (T20) shared focus.from and
    // focus-status's memory of it, taken when focus opens
    focusTerm: null,
    lastPane: undefined,
    lastPaneBy: {},
    focusFrom: null,
    fsFrom: null,
  };
  // #33: swaymsg and status reads so far (opts.windowLate, swaymsgFails, welcomeStatusFails), and the clock at each
  // close input on the welcome (a click on its x or an Esc; opts.welcomeIgnores: the first n do nothing)
  let swayReads = 0;
  let statusReads = 0;
  let afterInputReads = 0;
  const closeInputs = [];
  const closeWelcome = () => {
    closeInputs.push(clock);
    if (closeInputs.length > (opts.welcomeIgnores ?? 0))
      Object.assign(ui, { welcome: false, welcomeUntil: clock + (opts.welcomeCloseDelay ?? 0) });
  };
  // U10: the hc calls made in a session (hc server stop @cao / @m2), as "<args> @<session>"
  const sessionCalls = [];
  const TOAST_MS = 8_000;
  const toast = (delay = 0) => ui.toasts.push({ from: clock + delay, until: clock + delay + TOAST_MS });
  // #48 revision 1: up() brings the server back after down()
  const fake = {
    downed: false,
    url: "http://fake.invalid",
    requests: [],
    launched: [],
    down: async () => (fake.downed = true),
    up: async () => (fake.downed = false),
  };
  // #48 (T13): one GET /flows of the shown list, published with the fake server's flows at this clock
  const fetchFlows = () => {
    fake.requests.push({ method: "GET", path: "/flows", query: {}, body: null });
    ui.flowsView = { rows: ui.flowNames.map((name) => ({ name })), at: clock };
    ui.flowsAt = clock;
  };
  // #48 (FR2.1): with the left sidebar hidden and Schedules open in tree, the bar's tick fetches every 30 s (the server
  // up; opts.noBarPoll: never, as before #48; opts.noBarFetch: a bar that fetches nothing at all)
  const barPoll = () => {
    const open = ui.rside?.open === true && ui.rside.list === "flows";
    const off = opts.noBarPoll || opts.noBarFetch;
    if (ui.layout === "tree" && ui.sidebarHidden && open && !fake.downed && !off && clock - ui.flowsAt >= 30_000) fetchFlows();
    // revision 1 (FR2.1, FR2.2): with Workflows open, every 60 s from the last try, failed or not (opts.noBarRetry: a bar
    // that never tries again after a failed load)
    const wfOpen = ui.rside?.open === true && ui.rside.list === "workflows";
    const stuck = opts.noBarRetry && ui.workflowsView.unreachable === true;
    if (ui.layout === "tree" && ui.sidebarHidden && wfOpen && !off && !stuck && clock - ui.workflowsAt >= 60_000) fetchWorkflows();
  };
  // revision 1: one try at GET /workflows and its runs: the server down, the view says unreachable and keeps its rows
  // (applyOutcome); up, both requests and the fake server's workflows, at this clock
  const fetchWorkflows = () => {
    ui.workflowsAt = clock;
    if (fake.downed) return void (ui.workflowsView = { ...ui.workflowsView, unreachable: true });
    fake.requests.push({ method: "GET", path: "/workflows", query: {}, body: null });
    fake.requests.push({ method: "GET", path: "/workflows/runs", query: {}, body: null });
    ui.workflowsView = { rows: ui.workflowNames.map((name) => ({ name })), at: clock, unreachable: false };
  };
  // U7 (NFR Design review): tree-side.lines and tree-side.order come from the real buildTree(..., {compress: true}) on
  // the agents() and terminals() this scratch core would list, as tree-side's render builds them.
  // The stand-ins space.new started ({address, name, folder, state, machine, killed}); agents() lists them (opts.treeDrops:
  // all but the last). One in a folder of a scratch repository has its git facts (opts.noRepo: none, so a folder).
  const started = [];
  const gitCalls = [];
  // U5 (T5): CAO stand-ins hc run started ({address, labels, state, text, killed}) and the cao.* labels hc label gave a pane.
  const caoRun = [];
  const labelled = {};
  // U9 (T6): terminals hc run started with no labels ({address, parent, name, state, cwd, killed}): sub-agents of s6,
  // the quiet starter in a6 and its orphan o6; U7 (T8): h8 under s8.
  const hcRun = [];
  const settingsHelpers = () => {
    try {
      return JSON.parse(fs.readFileSync(path.join(root, "app", "settings.json"), "utf8")).layouts.tree.helpers;
    } catch {
      return undefined;
    }
  };
  const live = (list) => list.filter((t) => !t.killed);
  const KEYS_KEY = () => `dir:|${path.join(run.root, "folders", "keys")}`;
  // Herdr's agents(): every space.new stand-in (a pane). terminals(): those, the CAO stand-ins (with cao-alpha's fixture
  // terminal once T5 has started, as before U7) and the hc run terminals. opts.noFolders: T3's stand-ins have no cwd.
  // U8: since is when space.new started it (P1: Herdr's since, epoch ms)
  const herdrAgents = () =>
    live(opts.treeDrops ? started.slice(0, -1) : started)
      .filter((a) => a.state !== null)
      .map((a) => ({
        address: a.address,
        status: a.state,
        space_name: a.name,
        since: a.since,
      }));
  // U8 (T9, until): a CAO stand-in reports from until its flag file exists (opts.flagIgnored: never), then to
  const caoState = (t) => (t.until ? (fs.existsSync(t.until) && !opts.flagIgnored ? t.to : t.state) : t.state);
  const herdrTerminals = () => [
    ...live(started).map((a) => ({
      address: a.address,
      cwd: opts.noFolders && a.folder?.includes("/folders/notes/") ? null : (a.folder ?? null),
      status: a.state,
      ...(labelled[a.address] ? { labels: labelled[a.address] } : {}),
    })),
    ...(caoRun.some((t) => t.labels["cao.session"] === "cao-t5")
      ? [{ address: "cao-local/a1", labels: { "cao.session": "cao-alpha", "cao.terminal_id": "a1" } }]
      : []),
    ...live(caoRun).map((t) => ({ address: t.address, labels: t.labels, ...(caoState(t) ? { status: caoState(t) } : {}) })),
    ...live(hcRun).map((t) => ({ address: t.address, cwd: t.cwd, parent: t.parent, name: t.name, status: t.state })),
  ];
  // the git facts tree-side's lookup would find: <root>/repos/<repo> is main, <root>/repos/<repo>-feat-x is feat-x. U10:
  // keyed <machine>|<folder>, a remote agent's looked up on its machine (opts.noRemote: a remote lookup never answers,
  // the negative control's skip)
  const repos = () =>
    new Map(
      (opts.noRepo ? [] : live(started).filter((a) => a.folder?.includes("/repos/") && !(opts.noRemote && a.machine))).map((a) => {
        // #56 (T15): <root>/repos/target-legal is r15's detached worktree (no branch, a short commit)
        const detached = path.basename(a.folder) === T15.detach;
        const name = detached ? T15.repo : path.basename(a.folder).replace(/-feat-x$/, "");
        const branch = detached ? null : a.folder.endsWith("-feat-x") ? "feat-x" : "main";
        const facts = {
          kind: "facts",
          commonDir: path.join(run.root, "repos", name, ".git"),
          topLevel: a.folder,
          branch,
          shortCommit: detached ? "30075f4" : null,
        };
        return [`${a.machine ?? ""}|${a.folder}`, { state: "facts", facts }];
      }),
    );
  // opts.unsorted: T4's two stand-ins as started (k-idle first), in the lines and the order
  const unsort = (tree) => {
    const ks = started.filter((a) => a.folder?.endsWith("/folders/keys")).map((a) => a.address);
    const swap = (list, get) => {
      const at = list.map((x, i) => (ks.includes(get(x)) ? i : -1)).filter((i) => i !== -1);
      const out = [...list];
      at.forEach((i, k) => (out[i] = list.find((x) => get(x) === ks[k])));
      return out;
    };
    return { lines: swap(tree.lines, (l) => l.target?.address), order: swap(tree.order, (a) => a) };
  };
  // tree-side's render: entries, CAO terms (cao-alpha's profile from caowin.cache), sub-agents placed once, the context
  // read from w6's turn (opts.noPercent: none), then buildTree with compression (opts.noCompress: without), the folds
  // (folds), the helper folds, the layout option helpers and the focus (#46; opts.noMark: none).
  const build = (folds = ui.folds) => {
    const raw = herdrTerminals();
    const agentList = herdrAgents();
    // #56: panes() as tree-side reads it: each space's pane at its live folder (opts.noPanes: not read, as before #56;
    // opts.noFolders: T3's panes have no cwd either)
    const paneCwd = (a) => (opts.noFolders && a.folder?.includes("/folders/notes/") ? null : (a.paneFolder ?? a.folder ?? null));
    const panes = opts.noPanes ? undefined : live(started).map((a) => ({ terminal: a.address, cwd: paneCwd(a) }));
    const entries = toAgentEntries(agentList, raw, panes);
    const terms = caoInput(raw, { a1: { state: "ok", agent_profile: "developer" } });
    const subs = toSubAgentEntries(raw, agentList, panes);
    const subAddrs = new Set(subs.map((s) => s.address));
    const normal = normalEntries(
      entries.filter((e) => !subAddrs.has(e.address)),
      terms,
    );
    const subAgents = placeSubAgents(
      normalEntries(subs, terms),
      [...normal, ...terms].map((e) => e.address),
    );
    const context = new Map(
      opts.noPercent
        ? []
        : live(caoRun)
            .filter((t) => t.text)
            .map((t) => [t.address, contextLeft(t.text)]),
    );
    // U12 (W3): options.cao from caowin.cao at this render's clock, as tree-side's render
    const fresh = caoFreshness({ cao: ui.cao, now: clock, sawCheck: ui.sawCheck });
    ui.sawCheck = fresh.sawCheck;
    const options = {
      compress: !opts.noCompress,
      helpers: settingsHelpers(),
      // #46: the focused address marks its line, as tree-side's focused()?.shown ?? focused()?.terminal; r2 U2 (probe
      // P-b): during a peek of a known address, focused().terminal is the peeked one
      focus: opts.noMark ? null : (((ui.peek && ui.peeked) || ui.focusAgent) ?? null),
      cao: fresh.state,
    };
    // U8 (W1): first-seen stamps at this render's clock from the CAO terms, sub-agents and entries (opts.noSeen: U8 off)
    ui.seen = seenStep(
      ui.seen,
      [...terms, ...subs, ...entries].map((e) => ({ address: e.address, state: e.state })),
      clock,
    );
    const tree = buildTree({
      agents: entries,
      caoTerms: terms,
      context,
      repos: repos(),
      home: null,
      // U10: machines() as toMachineList gives it: this computer, cao-local (setupCao added it), m2 while added
      machines: [null, "cao-local", ...(ui.m2 ? ["m2"] : [])].map((name) => ({ name, local: name === null, home: null })),
      props: { machine: "cao-local" },
      subAgents,
      helperFolds: ui.helperFolds,
      folds,
      options,
      ...(opts.noSeen ? {} : { seen: ui.seen }),
    });
    // opts.timeText (the negative control's path): the drawn text published on each line, so the lines move with time.
    // U12: opts.noDim drops every dim (the negative control's path); opts.dimAll dims every line
    const timed = opts.timeText
      ? { ...tree, lines: tree.lines.map((l) => (Number.isFinite(l.timeAt) ? { ...l, time: formatAge(clock - l.timeAt) } : l)) }
      : tree;
    const undim = (l) => Object.fromEntries(Object.entries(l).filter(([k]) => k !== "dim"));
    const dimmed = opts.noDim ? timed.lines.map(undim) : opts.dimAll ? timed.lines.map((l) => ({ ...l, dim: true })) : timed.lines;
    // #45: opts.machineMerged folds each machine heading into its one child line, as before #45 (the negative control)
    const merged = opts.machineMerged ? dimmed.flatMap((l, i, all) => machineMerge(l, all[i - 1], all[i + 1])) : dimmed;
    const shown = { ...timed, lines: merged };
    return opts.unsorted ? unsort(shown) : shown;
  };
  // U8: tree-side.tick as tree-side writes it (opts.slowTick: stuck at 15 s)
  const tickOf = (lines) => (opts.slowTick ? 15_000 : tickPeriod({ visible: true, seconds: hasSeconds(lines, clock) }));
  // r2 U5 (T19): the shared list, or this layout's own (opts.localList); whether a recorder copy is shown: in tree, focus
  // and cao (opts.sidebarRecorder: in tree only while the left sidebar shows, as a recorder in the sidebar would be)
  const lastPaneList = () => (opts.localList ? ui.lastPaneBy[ui.layout] : ui.lastPane);
  const recorderShown = () =>
    ["tree", "focus", "cao"].includes(ui.layout) && !(opts.sidebarRecorder && ui.layout === "tree" && ui.sidebarHidden);
  // the focused pane as the mods read it (f?.pane ? f.terminal : null): the focused live space's terminal, none in a peek
  const currentPane = () => (ui.peek ? null : (started.find((a) => a.address === ui.focusTerm && !a.killed)?.address ?? null));
  // the recorder's render: the focused pane first (lib/tree.js lastPaneRecord), written on a change
  const recordFocus = () => {
    if (!recorderShown()) return;
    const next = lastPaneRecord(lastPaneList(), currentPane());
    if (next === null) return;
    if (opts.localList) ui.lastPaneBy[ui.layout] = next;
    else ui.lastPane = next;
  };
  const write = () => {
    recordFocus();
    // U12 (W1): in tree the Sessions copy stamps checkedAt on each check (opts.stampOkOnly: only while the server
    // answers); elsewhere the cao copy writes {auth, unreachable} only on a change, with no checkedAt
    if (ui.layout === "tree" && !(opts.stampOkOnly && fake.downed)) ui.cao = { auth: false, unreachable: fake.downed, checkedAt: clock };
    else if (ui.cao.unreachable !== fake.downed) ui.cao = { auth: false, unreachable: fake.downed };
    const tree = ui.layout === "tree" ? build() : null;
    // #51 (T14): in tree the Sessions copy writes the focused agent's CAO session (opts.noFollow: never, as before #51)
    if (tree && !opts.noFollow) {
      const terms = herdrTerminals().map((t) => ({ address: t.address, session: t.labels?.["cao.session"] }));
      ui.sessionsMark = focusedSessionName(terms, { terminal: ui.focusAgent });
      // r2 U3 (T17): a scroll request when the highlight moves to a listed row (lib/tree.js sessionsScroll), counted in
      // the probe; opts.scrollEachRender: on every render (no memory of the last), opts.noScroll: never
      const names = sessionRows();
      const r = opts.scrollEachRender
        ? { last: ui.sessionsMark, scrollTo: names.includes(ui.sessionsMark) ? names.indexOf(ui.sessionsMark) : null }
        : sessionsScroll(ui.scrolledTo, ui.sessionsMark, names);
      ui.scrolledTo = r.last;
      // r2 U5: with the place the request leaves, the row's top at the view's top (opts.scrollStays: the list stays at 0;
      // opts.listGrows: the list as tall as its content, its parent cutting it, as seen on 2026-12-26)
      const content = 6 + names.length * 33 + 4;
      if (Number.isInteger(r.scrollTo) && !opts.noScroll)
        ui.sessionsScroll = {
          name: r.last,
          index: r.scrollTo,
          n: (ui.sessionsScroll?.n ?? 0) + 1,
          y: opts.scrollStays || opts.listGrows ? 0 : 6 + r.scrollTo * 33,
          view: opts.listGrows ? content : 300,
          content,
        };
    }
    fs.writeFileSync(
      path.join(root, "app/shared.json"),
      JSON.stringify({
        "caowin.colors": ui.colors,
        "caowin.cao": ui.cao,
        "caowin.dialog": ui.until ? { name: "d", until: ui.until } : null,
        ...(tree
          ? {
              "tree-side.lines": tree.lines,
              "tree-side.order": tree.order,
              "tree-side.tops": tree.tops,
              "tree-side.tick": tickOf(tree.lines),
            }
          : {}),
        "caowin.selection": ui.selection,
        "caowin.rside": ui.rside,
        // opts.noViews: no list views, as while the server is down (T12 after C3)
        "caowin.flowsView": opts.noViews ? null : ui.flowsView,
        "caowin.workflowsView": opts.noViews ? null : ui.workflowsView,
        "caowin.sessionsMark": ui.sessionsMark,
        "caowin.sessionsScroll": ui.sessionsScroll,
        "lastpane.list": ui.lastPane ?? null,
        ...(ui.scroll ? { "tree-side.scroll": ui.scroll } : {}),
      }),
    );
    // P3: Herdr saves a shown cao-window-panel as {hidden: false} and drops the entry when hidden (opts.panelHidden: never shown)
    fs.mkdirSync(path.join(root, "app/layouts/.state"), { recursive: true });
    // P2: a --px resize is saved as the agents node's size (opts.resizeIgnored: never)
    const shownPanel = ui.rside?.open === true && !opts.panelHidden;
    const nodes = {
      ...(shownPanel ? { "cao-window-panel": { hidden: false } } : {}),
      ...(ui.agentsPx !== null && !opts.resizeIgnored ? { agents: { size: { px: ui.agentsPx } } } : {}),
    };
    fs.writeFileSync(path.join(root, "app/layouts/.state/tree.json"), JSON.stringify({ nodes }));
  };
  // U6: a Sessions click selects (with the at stamp in tree); in tree it reveals the CAO session's line (opts.noReveal:
  // no scroll): its keys and the headings above unfolded (revealKeys), and tree-side.scroll puts it at the top of the
  // view (the agents block's px less its 31 px header and border), as far as the content allows.
  // Q113 X: every Sessions row here is a no-pane CAO session: in tree the click opens a peek (opts.peekFixOff: the
  // toast instead, at once or opts.lateToast 1 s later; opts.noPeek: neither). #31: in cao too (opts.caoFixOff:
  // upstream's pane.focus and its toast, at once or opts.lateToast 1 s later; opts.caoNoPeek: neither).
  // The Sessions list: the fixture CAO sessions, then the live CAO stand-ins' sessions in start order.
  const sessions = () => [...new Set([...NAMES, ...live(caoRun).map((t) => t.labels["cao.session"])])];
  // r2 U3 (T17): every drawn Sessions row in tree, oldest first: those, then the CAO sessions of labelled panes
  const sessionRows = () => [
    ...new Set([
      ...sessions(),
      ...live(started)
        .map((a) => labelled[a.address]?.["cao.session"])
        .filter(Boolean),
    ]),
  ];
  const H = (l) => (l.kind === "agent" || l.kind === "merged-agent" ? 26 : 22);
  const reveal = (name) => {
    const key = `cao:${name}`;
    const keys = revealKeys(build({}).lines, key);
    if (!keys.length) return;
    // r2 U4 (D8): the supervisor's fold opens too, as revealTick's keys (opts.revealKeepsFold: not, as before U4)
    ui.folds = unfoldKeys(ui.folds, opts.revealKeepsFold ? keys : [...keys, `team:${name}`]);
    const lines = build().lines;
    const top = 6 + lines.slice(0, teamRange(lines, key).first).reduce((s, l) => s + H(l), 0);
    const height = ui.agentsPx === null ? AT.treeListBottom - AT.treeListTop : ui.agentsPx - AT.agentsChrome;
    const content = 12 + lines.reduce((s, l) => s + H(l), 0);
    ui.scroll = { key, y: Math.max(0, Math.min(top, content - height)), height };
  };
  // opts.toastOn: one T8 click that toasts (m8, fold, unfold, sessions-cao-t8, line-cao-t8), so T8's error checks are pinned
  const toastOn = (tag) => opts.toastOn === tag && toast();
  const selectRow = (name) => {
    ui.selection = { kind: "session", name, ...(ui.layout === "tree" || opts.caoStamps ? { at: clock } : {}) };
    const cao = ui.layout !== "tree";
    if (cao ? opts.caoFixOff : opts.peekFixOff) toast(opts.lateToast ? 1_000 : 0);
    else if (!(cao ? opts.caoNoPeek : opts.noPeek)) Object.assign(ui, { peek: true, peeked: null });
    toastOn(`sessions-${name}`);
    if (ui.layout === "tree" && !opts.noReveal) reveal(name);
  };
  const sessionAt = ([x, y], top) => {
    const i = Math.round((y - top) / AT.sessionPitch);
    return Math.abs(x - AT.sessionX) <= 2 && Math.abs(y - (top + i * AT.sessionPitch)) <= 2 ? sessions()[i] : undefined;
  };
  // A click on a tree line runs clickAction as tree-side does: a fold (opts.foldTop: on the top key of a merged heading,
  // not the deepest), an unfold, a helpers flip, a focus (status agent; opts.noFocus: none) or a peek. Ignored:
  // opts.foldIgnored the keys heading, opts.t6NoFold a helpers line, opts.t7NoFold cao-t7's heading.
  const clickLine = (l) => {
    if ((opts.foldIgnored && l.key === KEYS_KEY()) || (opts.t6NoFold && l.kind === "helpers") || (opts.t7NoFold && l.key === "cao:cao-t7"))
      return;
    // r2 U4: opts.nameUnfolds: a click on a supervisor's name opens its folded team too (AC6.1.2 broken)
    if (opts.nameUnfolds && l.fold?.folded) ui.folds = toggleFold(ui.folds, l.fold.key);
    const a = clickAction(l);
    const t8 = l.parts?.[0] === T8.repo; // T8's repository line, merged
    if (a.fold) {
      ui.folds = toggleFold(ui.folds, opts.foldTop && l.keys ? l.keys[0] : a.fold);
      if (t8) toastOn("fold");
    } else if (a.unfold) {
      ui.folds = unfoldKeys(ui.folds, a.unfold);
      if (t8) toastOn("unfold");
    } else if (a.helpers) ui.helperFolds = toggleHelpers(ui.helperFolds, a.helpers, a.folded);
    else if (a.command === "agent.focus") {
      if (!opts.noFocus) ui.focusAgent = a.args.terminal;
      if (t8) toastOn("m8");
    } else if (a.command === "terminal.peek") {
      if (!opts.noPeek) Object.assign(ui, { peek: true, peeked: null });
      toastOn(`line-${l.key}`);
    }
  };
  // In tree: with the agents block resized (120 or 131 px) the panel buttons and Sessions rows of that size, then the
  // list's rows at that size and tree-side.scroll's offset; at weight 3 the rows from the list's top, unscrolled.
  const SIZES = Object.fromEntries([AT.agents120, AT.agents131].map((s) => [s.px, s]));
  const pressTree = (at) => {
    const near = ([x, y]) => inBox(at, x - 2, x + 2, y - 2, y + 2);
    const size = SIZES[ui.agentsPx];
    if (size) {
      for (const list of ["flows", "workflows"])
        if (near(size[list])) {
          if (opts.panelStuck) return true;
          if (opts.panelToast) toast();
          const r = ui.rside ?? { open: false };
          ui.rside = r.open && r.list === list ? { ...r, open: false } : { ...r, open: true, list };
          return true;
        }
      const name = sessionAt(at, size.sessionsTop);
      if (name) return (selectRow(name), true);
    }
    const lines = build().lines;
    const geo = size
      ? { top: size.listTop, x: AT.treeRowX, maxY: size.listBottom, scrollY: ui.scroll?.y ?? 0 }
      : { top: AT.treeListTop, x: AT.treeRowX, maxY: AT.treeListBottom };
    // r2 U4 (T18): a click on a supervisor's fold mark flips its fold and stops there (opts.markNoFold: nothing;
    // opts.markClickThrough: the row's own click runs too, as with no stop_propagation). r2 U5: the mark takes the whole
    // 26 px row height (opts.markTextHigh: only the 12.5 px text, as U4 had it)
    const markHalf = opts.markTextHigh ? 6 : 13;
    const marked = lines.find((l) => {
      const p = l.fold ? treeRowPoint(lines, l.key, geo) : null;
      return p?.kind === "point" && inBox(at, AT.treeFoldX - 2, AT.treeFoldX + 2, p.point[1] - markHalf, p.point[1] + markHalf);
    });
    if (marked) {
      if (!opts.markNoFold) ui.folds = toggleFold(ui.folds, marked.fold.key);
      if (opts.markClickThrough) clickLine(marked);
      return true;
    }
    const hit = lines.find((l) => {
      const p = treeRowPoint(lines, l.key, geo);
      return p.kind === "point" && near(p.point);
    });
    if (!hit) return false;
    clickLine(hit);
    return true;
  };
  if (opts.treeError) {
    fs.mkdirSync(path.join(root, "app/layouts"), { recursive: true });
    fs.writeFileSync(path.join(root, "app/layouts/tree.error"), "block agents: unknown mod");
  }
  const overlays = () => [
    ...(ui.welcome || clock < ui.welcomeUntil ? ["frame-welcome"] : []),
    ...(ui.form || ui.help ? ["cao-window-panel"] : []),
    ...(ui.peek ? ["layout"] : []),
    ...ui.toasts.filter((t) => t.from <= clock && clock < t.until).map(() => "toast"),
  ];
  const leaseLive = () => ui.until > clock;
  const closeProperly = () => ((ui.form = null), (ui.help = false), (ui.until = 0));
  const open = (what) => {
    if (leaseLive()) return; // a closed dialog's lease still live: the button does nothing
    if (what === "help") ui.help = true;
    else ui.form = { dirty: false, question: false, name: "", workdir: "", profile: null, policy: "ask", created: false, filter: "" };
    ui.until = clock + 10_000;
  };
  const inBox = ([x, y], x0, x1, y0, y1) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  const press = (at) => {
    if (opts.clickNothing) return;
    if (ui.welcome) return void (inBox(at, 1094, 1114, 217, 237) && !opts.welcomeSticks && closeWelcome());
    if (opts.peekLingers && clock - ui.closedAt < 250) return;
    // P7 (f): an open peek is modal: a click anywhere closes it and lands nowhere else
    if (ui.peek) return void (ui.peek = false);
    // #47 (T12): the bar's two buttons toggle caowin.rside as rsideStep {type: button} (opts.barStuck: nothing)
    const bar = ["flows", "workflows"].find((list) => inBox(at, AT.treeBar[list][0] - 2, AT.treeBar[list][0] + 2, 21, 25));
    if (ui.layout === "tree" && !ui.form && !ui.help && bar) {
      if (opts.barStuck) return;
      const r = ui.rside ?? { open: false };
      ui.rside = r.open && r.list === bar ? { ...r, open: false } : { ...r, open: true, list: bar };
      // T13 (R-01): with the left sidebar hidden, a press that opens Schedules fetches GET /flows itself (the server up)
      // and publishes the view (opts.noBarFetch: no fetch)
      if (ui.rside.open && bar === "flows" && ui.sidebarHidden && !fake.downed && !opts.noBarFetch) fetchFlows();
      // revision 1: a press that opens Workflows with the sidebar hidden tries GET /workflows (it fails while down)
      if (ui.rside.open && bar === "workflows" && ui.sidebarHidden && !opts.noBarFetch) fetchWorkflows();
      return;
    }
    if (ui.layout === "tree" && !ui.form && !ui.help && pressTree(at)) return;
    if (ui.layout === "cao" && !ui.form && !ui.help && sessionAt(at, AT.caoSessionsTop)) return selectRow(sessionAt(at, AT.caoSessionsTop));
    if (inBox(at, 234, 254, 53, 73) && !ui.form && !ui.help) return open("form");
    if (inBox(at, 1571, 1591, 976, 996) && !ui.form && !ui.help) return open("help");
    const f = ui.form;
    if (!f) return;
    if (inBox(at, 1400, 1475, 885, 910)) {
      // the bottom-right button: Discard on the question, else the form's Close
      if (f.question || f.created || !f.dirty) return closeProperly();
      return void (f.question = true);
    }
    if (inBox(at, 1335, 1399, 885, 910)) {
      if (f.question) return void (f.question = false); // Keep editing
      // W0 (opts.launchLost: Launch sends nothing)
      if (f.policy === "auto" && f.profile && f.workdir && !opts.launchLost) {
        // Launch
        fake.requests.push({ method: "POST", path: "/sessions", query: { agent_profile: f.profile, session_name: f.name }, body: {} });
        fake.launched.push({ session: `cao-${f.name}`, terminal: "c7term01" });
        f.created = true;
      }
      return;
    }
    if (inBox(at, 134, 1468, 176, 204)) ui.focus = "profile";
    else if (inBox(at, 134, 1468, 262, 290)) ui.focus = "name";
    else if (inBox(at, 134, 1468, 431, 459)) ui.focus = "workdir";
    else if (inBox(at, 131, 151, 753, 773)) Object.assign(f, { policy: "auto", dirty: true });
  };
  let profileLost = opts.profileLost ?? 0;
  // r2 U2 (T16): a layout switch as Herdr does it (also by ctrl-shift-a)
  const switchLayout = (name) => {
    // U8: shown again, tree's mods start fresh: no first-seen memory (opts.seenKept: kept, as a stored one would be)
    if (name === "tree" && ui.layout !== "tree" && !opts.seenKept) ui.seen = new Map();
    if (name === "tree" && ui.layout !== "tree") ui.sawCheck = false; // U12: memory only
    if (name === "tree" && ui.layout !== "tree") ui.scrolledTo = undefined; // r2 U3: memory only
    // r2 U5 (T20): focus opens: focus-status takes shared focus.from into memory and clears it (opts.fromKept: kept)
    if (name === "focus" && ui.layout !== "focus") {
      ui.fsFrom = ui.focusFrom ?? null;
      if (!opts.fromKept) ui.focusFrom = null;
    }
    ui.layout = name;
    if (!opts.swapKeeps) Object.assign(ui, { form: null, help: false }); // a layout switch closes windows; the lease stays
  };
  // r2 U2 (T16): a key command at cao-window-side's bar copy or cao-window-tabs, as their nextCommand() loops act;
  // opts.peekNoStep: next-top / prev-top do nothing while a peek is open (the supervisor's Q1 condition broken)
  const modCommand = (c) => {
    if (c === "new") return open("form");
    if (c === "schedules" || c === "workflows") {
      const list = c === "schedules" ? "flows" : "workflows";
      const r = ui.rside ?? { open: false };
      return void (ui.rside = r.open && r.list === list ? { ...r, open: false } : { ...r, open: true, list });
    }
    if ((c !== "next-top" && c !== "prev-top") || (opts.peekNoStep && ui.peek)) return;
    const focus = (ui.peek && ui.peeked) || ui.focusAgent;
    const live = herdrTerminals().map((t) => t.address);
    const r = topStep(build().tops, focus, c === "next-top" ? 1 : -1, live);
    if (r.kind !== "focus") return;
    // the mod closes an open peek before agent.focus (real Herdr keeps the peek over agent.focus, smoke run 2);
    // opts.peekLeftOpen: it does not. focusTerminal: agent.focus for one with a pane, a peek for one without
    if (herdrAgents().some((a) => a.address === r.terminal))
      Object.assign(ui, { focusAgent: r.terminal }, opts.peekLeftOpen && ui.peek ? {} : { peek: false, peeked: null });
    else Object.assign(ui, { peek: true, peeked: r.terminal });
  };
  // r2 U5 (T19): the focused cat -v space, which typed text reaches; Revision 1: in a peek, the peeked terminal (its
  // echo shows what is typed)
  const focusedCat = () =>
    ui.peek
      ? [...started, ...caoRun].find((a) => a.address === ui.peeked && !a.killed)
      : started.find((a) => a.address === ui.focusTerm && !a.killed && a.cat);
  // r2 U5: the keys cao-window-status (tree, cao) and focus-status (focus) take, as their nextCommand() loops act.
  // last-pane (Revision 1): lib/tree.js lastPaneStep on focused() (a peek: the peeked terminal, no pane; the dialog
  // leaves the pane under it, probe) and the dialog's lease: nothing, or overlay.close in a peek then pane.focus.
  // opts.noSkip: the entry after the first, gone or not, and a gone one focuses nothing; opts.afterFirst: the first live
  // one after index 0, the rule before Revision 1; opts.paneFocusKeepsPeek: no overlay.close, and pane.focus alone leaves
  // the peek open (probe); opts.dialogIgnored: the lease is not read, so pane.focus moves the pane under the dialog and
  // the dialog's keys go to that pane (probe); opts.dialogCloses: the dialog is closed first. to-focus: focus.from is the
  // layout, then focus. back: focus-status's memory, else main.
  const statusCommand = (c) => {
    if (c === "last-pane") {
      if (!recorderShown()) return; // opts.sidebarRecorder: no copy shown to take the key
      const live = herdrTerminals().map((t) => t.address);
      const list = lastPaneList();
      const f = ui.peek ? { pane: null, terminal: ui.peeked } : { pane: currentPane() && "p1", terminal: currentPane() };
      const step = lastPaneStep(f, list, live, leaseLive() && !opts.dialogIgnored && !opts.dialogCloses);
      if (step.kind !== "focus") return;
      const target = opts.noSkip
        ? ((Array.isArray(list) && list[1]) ?? null)
        : opts.afterFirst
          ? lastPaneTarget(list, live, Array.isArray(list) ? list[0] : null)
          : step.terminal;
      if (step.closePeek && !opts.paneFocusKeepsPeek) Object.assign(ui, { peek: false, peeked: null });
      if (opts.dialogCloses && ui.form) closeProperly();
      if (target && live.includes(target)) {
        ui.focusTerm = target;
        if (ui.form) ui.form.lostKeys = true;
      }
    } else if (c === "to-focus") {
      ui.focusFrom = ui.layout;
      switchLayout("focus");
    } else if (c === "back") switchLayout(ui.fsFrom ?? "main");
  };
  // r2 U2 (T16): a chord through config/keys.json (the layout's section, else global). opts.keysUnbound: nothing acts;
  // opts.bothCopies: a cao-window-side command acts twice (each shown copy acting, D3 undone)
  const chord = (name) => {
    if (opts.keysUnbound) return;
    // r2 U5 (T19): opts.backtickTyped: Alt + backtick also reaches the focused program as text (cat -v shows ^[`)
    if (opts.backtickTyped && name === "alt-`" && focusedCat()) focusedCat().screen = (focusedCat().screen ?? "") + "^[`";
    const action = KEYS_JSON[`layout:${ui.layout}`]?.[name] ?? KEYS_JSON.global[name];
    if (typeof action !== "string") return;
    if (action.startsWith("layout.switch:")) return switchLayout(action.slice("layout.switch:".length));
    if (action === "agent.next") {
      const order = build().order;
      if (order.length) ui.focusAgent = order[(order.indexOf(ui.focusAgent) + 1) % order.length];
      return;
    }
    const s = action.match(/^(cao-window-status|focus-status)\.(.+)$/);
    if (s) return statusCommand(s[2]);
    const m = action.match(/^cao-window-(side|tabs)\.(.+)$/);
    if (m) for (let n = opts.bothCopies && m[1] === "side" ? 2 : 1; n > 0; n--) modCommand(m[2]);
  };
  const typeKeys = (args) => {
    let held = [];
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "-s") i++;
      else if (args[i] === "-M") held.push(args[++i]);
      else if (args[i] === "-m") held = held.filter((m) => m !== args[++i]);
      // r2 U5: the keysym grave is Herdr's backtick key name
      else if (args[i] === "-k" && held.length) chord(`${held.join("-")}-${args[++i] === "grave" ? "`" : args[i]}`);
      else if (args[i] === "-k") {
        const key = args[++i];
        if (key === "Escape") {
          if (ui.welcome && !opts.welcomeSticks) closeWelcome();
          else if (ui.help && !opts.helpEscStays) closeProperly();
          else if (ui.form && (!ui.form.dirty || opts.escClosesEdited)) closeProperly();
          else if (ui.form) ui.form.question = true;
        }
        if (key === "Tab" && ui.form && ui.focus === "name") ui.focus = "workdir";
        // W0: Enter in Profile chooses the match, and dlChooseProfile sends GET /agents/profiles/<name>
        // (opts.profileLost: the first n Enters are lost, as the race c7 saw)
        if (key === "Return" && ui.form && ui.focus === "profile" && profileLost-- <= 0) {
          ui.form.profile = ui.form.filter;
          fake.requests.push({ method: "GET", path: `/agents/profiles/${ui.form.filter}`, query: {}, body: null });
        }
        if (key === "BackSpace" && ui.form && ui.focus === "profile") ui.form.filter = ui.form.filter.slice(0, -1);
      } else if (opts.keysLost) continue;
      // r2 U5 (Revision 1): a pane.focus under the open dialog took its keys (probe): text reaches that pane
      else if (ui.form?.lostKeys && focusedCat()) focusedCat().screen = (focusedCat().screen ?? "") + args[i];
      else if (ui.form && ui.focus === "name") Object.assign(ui.form, { name: ui.form.name + args[i], dirty: true });
      else if (ui.form && ui.focus === "profile") Object.assign(ui.form, { filter: ui.form.filter + args[i], dirty: true });
      else if (ui.form && ui.focus === "workdir") Object.assign(ui.form, { workdir: ui.form.workdir + args[i], dirty: true });
      else if (!ui.form && focusedCat()) focusedCat().screen = (focusedCat().screen ?? "") + args[i];
    }
  };
  const runIsoFn = (r, cmd, args, o = {}) => {
    calls.push([cmd, ...args]);
    if (o.session) sessionCalls.push(`${args.join(" ")} @${o.session}`);
    let out = { status: 0, stdout: "{}" };
    // U10: m2 comes and goes with hc machine add / rm; a space on m2 needs it (opts.m2StopFails: its stop exits 1)
    if (cmd === "hc" && args[0] === "machine" && args.includes("m2")) ui.m2 = args[1] === "add";
    if (cmd === "hc" && o.session === "m2" && opts.m2StopFails) return { status: 1, stdout: "", stderr: "m2 stuck" };
    if (cmd === "herdr-app" && args[1] === "space.new" && JSON.parse(args[2]).machine === "m2" && !ui.m2)
      return { status: 1, stdout: "", stderr: "no machine m2" };
    if (cmd === "herdr-app" && args[0] === "do" && args[1] === "space.new") {
      const spec = JSON.parse(args[2]);
      const address = `${spec.machine ? `${spec.machine}/` : ""}t${10 + started.length}`;
      // #56 (T15): a space with no argv is a shell, no agent until a stand-in is typed into it (hc send)
      // r2 U5 (T19): a `cat -v` space is no agent; what is typed into it while it has the focus shows on its screen
      const cat = spec.argv?.[0] === "cat";
      const state = cat ? null : (spec.argv?.at(-1) ?? null);
      const typed = cat ? { cat, screen: "" } : {};
      started.push({ address, name: spec.name, folder: spec.folder, state, machine: spec.machine, since: clock, ...typed });
      // opts.toastStays: T8's first start shows a toast that never ends
      if (opts.toastStays && spec.name === "m8") ui.toasts.push({ from: clock, until: Infinity });
      out = { status: 0, stdout: JSON.stringify({ space: "s", tab: "b", terminal: started.at(-1).address }) };
    } else if (cmd === "herdr-app" && args[0] === "do" && args[1] === "layout.switch") switchLayout(args.at(-1));
    else if (cmd === "herdr-app" && args[1] === "terminal.kill") {
      for (const t of [...started, ...hcRun, ...caoRun].filter((x) => x.address === args.at(-1))) t.killed = true;
    } else if (cmd === "herdr-app" && args[1] === "overlay.close") {
      if (ui.peek) Object.assign(ui, { closedAt: clock, paneAway: ui.paneAway || (opts.focusAway === true && ui.agentsPx !== null) });
      ui.peek = ui.peek && opts.peekStays === true;
    } else if (cmd === "herdr-app" && args[1] === "layout.resize") ui.agentsPx = args.includes("--px") ? Number(args.at(-1)) : null;
    // #46 (T12): agent.focus moves the focus (opts.noAgentFocus: none); terminal.peek opens a peek and leaves it
    // #51 (T14): opts.focusSelects: a focus move in tree also writes caowin.selection (what FR1.5 forbids)
    else if (cmd === "herdr-app" && args[1] === "agent.focus") {
      if (!opts.noAgentFocus) ui.focusAgent = args.at(-1);
      const name = labelled[args.at(-1)]?.["cao.session"];
      if (opts.focusSelects && ui.layout === "tree" && name) ui.selection = { kind: "session", name, at: clock };
    } else if (cmd === "herdr-app" && args[1] === "terminal.peek") Object.assign(ui, { peek: true, peeked: args.at(-1) });
    // r2 U5 (T19): pane.focus on a live space's terminal focuses it; layout.toggle flips the left sidebar
    else if (cmd === "herdr-app" && args[1] === "pane.focus") {
      if (started.some((a) => a.address === args.at(-1) && !a.killed)) ui.focusTerm = args.at(-1);
    } else if (cmd === "herdr-app" && args[1] === "layout.toggle") ui.sidebarHidden = !ui.sidebarHidden;
    // #47 (T12): the left sidebar hidden or shown (the bar's presses work either way here)
    // T13 (R-02): opts.showCloses: showing the sidebar closes an open panel (the record and the block)
    else if (cmd === "herdr-app" && ["layout.hide", "layout.show"].includes(args[1])) {
      ui.sidebarHidden = args[1] === "layout.hide";
      if (args[1] === "layout.show" && opts.showCloses && ui.rside?.open) ui.rside = { ...ui.rside, open: false };
      // #48 (FR2.3): shown again in tree with Schedules open, the Sessions copy's poll is due: one fetch (the server up;
      // opts.doublePoll: the bar fetches too, as two pollers would)
      if (args[1] === "layout.show" && ui.layout === "tree" && ui.rside?.open && ui.rside.list === "flows" && !fake.downed) {
        fetchFlows();
        if (opts.doublePoll) fetchFlows();
      }
    }
    // T6: hc run with no labels (a sub-agent or the quiet starter) prints its address; hc ls lists every terminal
    const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
    if (cmd === "hc" && args[0] === "run" && !args.includes("--label")) {
      hcRun.push({
        address: `t${50 + hcRun.length}`,
        parent: flag("--parent"),
        name: flag("--name"),
        state: args.at(-1),
        cwd: flag("--cwd"),
      });
      out = { status: 0, stdout: JSON.stringify({ address: hcRun.at(-1).address, parent: hcRun.at(-1).parent }) };
    }
    if (cmd === "hc" && args[0] === "ls") {
      const parentOf = (a) => (opts.t6Parent && a.folder === path.join(run.root, "folders", "a6") ? { parent: "t1" } : {});
      out = {
        status: 0,
        stdout: JSON.stringify({ terminals: [...started.map((a) => ({ address: a.address, ...parentOf(a) })), ...hcRun] }),
      };
    }
    // #33 review: opts.statusFailsAfterInput: the n status reads after the first close input fail
    const failsAfterInput =
      cmd === "herdr-app" && args[0] === "status" && closeInputs.length > 0 && ++afterInputReads <= (opts.statusFailsAfterInput ?? 0);
    if ((cmd === "herdr-app" && args[0] === "status" && ++statusReads <= (opts.welcomeStatusFails ?? 0)) || failsAfterInput)
      out = { status: 1, stdout: "", stderr: "status not ready" };
    else if (cmd === "herdr-app" && args[0] === "status")
      out = {
        status: 0,
        // probe Q114 B: the focus fields are null before, during and after a peek in the scratch window
        stdout: JSON.stringify({
          space: null,
          tab: null,
          focused_pane: ui.paneAway ? "p9" : null,
          layout: ui.layout,
          agent: ui.focusAgent,
          overlays: overlays(),
          errors: [],
        }),
      };
    if (cmd === "herdr-app" && args[0] === "shot") fs.writeFileSync(args[1], "png");
    if (cmd === "swaymsg" && ++swayReads <= (opts.swaymsgFails ?? 0)) out = { status: 1, stdout: "", stderr: "swaymsg: no socket" };
    else if (cmd === "swaymsg")
      // T13: opts.movedAfterRestart: the window comes back 40 px to the right after the restart
      out = {
        status: 0,
        stdout: JSON.stringify(
          tree(opts.noWindow || swayReads <= (opts.windowLate ?? 0) ? null : ui.moved ? { ...APP, rect: { ...APP.rect, x: 40 } } : APP),
        ),
      };
    if (cmd === "wtype") typeKeys(args);
    // a labelled stand-in terminal makes its CAO session appear in the Sessions list
    const caoStandIn = cmd === "hc" && args[0] === "run" && args.includes("--label");
    if (caoStandIn) ui.colors[args[args.indexOf("--label") + 1].split("=")[1]] = "c";
    const labels = (words) => Object.fromEntries(words.map((w) => w.split("=")));
    if (caoStandIn) {
      // a turn stand-in (sh -c TURN stand-in <from> <to> <text>) ends in <to> with its text on screen (opts.t5Unsorted:
      // idle, so w6 sorts below w5); the others report nothing
      const prog = args.slice(args.indexOf("--") + 1);
      // U8: an until stand-in (sh -c UNTIL stand-in <from> <to> <file>) reports <from> until <file> exists
      const until = prog.length > 3 && prog[2].includes("while [ ! -e") ? prog[6] : null;
      const state = prog.length > 3 ? (until ? prog[4] : opts.t5Unsorted ? "idle" : prog[5]) : undefined;
      caoRun.push({
        address: `cao-local/s${caoRun.length}`,
        labels: labels(args.filter((a, i) => args[i - 1] === "--label")),
        state,
        text: until ? null : prog[6] || null,
        ...(until ? { until, to: prog[5] } : {}),
      });
      out = { status: 0, stdout: JSON.stringify({ address: caoRun.at(-1).address }) };
    }
    if (cmd === "hc" && args[0] === "label") labelled[args[1]] = labels(args.slice(2));
    // r2 U5 (T19): hc read prints a live space's screen (Revision 1: or a CAO stand-in's)
    if (cmd === "hc" && args[0] === "read") {
      const t = [...started, ...caoRun].find((a) => a.address === args[1] && !a.killed);
      out = t ? { status: 0, stdout: t.screen ?? "" } : { status: 1, stdout: "", stderr: `no terminal ${args[1]}` };
    }
    // #56 (T15): `cd <folder> && exec sh -c "... <state>; ..."` typed into a shell: its pane's cwd moves (terminals()
    // keeps the start folder) and it reports the state (opts.sendLost: the text never arrives)
    const sent = cmd === "hc" && args[0] === "send" && !opts.sendLost ? args[2].match(/^cd (\S+) && .*' (\w+); exec sleep/) : null;
    const shell = sent && started.find((a) => a.address === args[1]);
    if (shell) Object.assign(shell, { paneFolder: sent[1], state: sent[2], since: clock });
    write();
    return out;
  };
  let pos = [0, 0];
  const pointer = {
    move: async (x, y) => {
      if (opts.pointerFails) throw new Error('vpointer: no answer to "click" within 3000 ms');
      moves.push([x, y]);
      pos = [x, y];
    },
    click: async () => (press(pos), write()),
  };
  write();
  const lines = [];
  const options = {
    runIsoFn,
    fake,
    names: NAMES,
    flows: 1,
    // T13 (R-02): a Herdr restart: the Sessions block's first sync closes the open record and hides the panel
    // (opts.restartKeeps: kept; opts.restartThrows: the restart fails)
    restartWindow: async () => {
      calls.push(["restart"]);
      if (opts.restartThrows) throw new Error("herdr-app pid 501 did not end within 30 s");
      ui.moved = opts.movedAfterRestart === true;
      if (!opts.restartKeeps && ui.rside?.open) ui.rside = { ...ui.rside, open: false };
      write();
    },
    profile: "developer",
    pointer,
    shotDir: path.join(root, "shots"),
    log: (l) => lines.push(l),
    // U8: time passes for tree-side too: each sleep is followed by a render (shared.json written at the new clock);
    // #48: and by the bar's poll
    sleep: async (ms) => ((clock += ms), barPoll(), write()),
    // #48 (T13): the case's own calls on the fake server: POST /flows adds a name, DELETE /flows/<name> removes it
    // (opts.fakeCallFails: a 500)
    fetchFn: async (url, init) => {
      const u = new URL(url);
      fake.requests.push({ method: init.method, path: u.pathname, query: {}, body: init.body ? JSON.parse(init.body) : null });
      if (opts.fakeCallFails) return { ok: false, status: 500 };
      if (init.method === "POST" && u.pathname === "/flows") ui.flowNames.push(JSON.parse(init.body).name);
      if (init.method === "DELETE") ui.flowNames = ui.flowNames.filter((n) => `/flows/${n}` !== u.pathname);
      // revision 1: POST /workflows adds a name, DELETE /workflows/<name> removes it
      if (init.method === "POST" && u.pathname === "/workflows") ui.workflowNames.push(JSON.parse(init.body).name);
      if (init.method === "DELETE") ui.workflowNames = ui.workflowNames.filter((n) => `/workflows/${n}` !== u.pathname);
      return { ok: true, status: init.method === "POST" ? 201 : 200 };
    },
    now: () => clock,
    runGit: (args, o) => (gitCalls.push([args, o.cwd]), { status: 0 }),
  };
  return { run, calls, moves, ui, fake, lines, options, gitCalls, hcRun, caoRun, settingsHelpers, sessionCalls, started, closeInputs };
}

// #45 (the negative control): m2's heading and its one merged-agent child become one merged-agent line at depth 0,
// the line compressLines drew before #45; every other line kept.
const isM2 = (l) => l?.key === "machine:m2" && l.kind === "heading";
function machineMerge(l, prev, next) {
  if (isM2(prev) && l.kind === "merged-agent") return [];
  if (!isM2(l) || next?.kind !== "merged-agent") return [l];
  return [{ ...next, key: l.key, keys: [l.key, ...(next.keys ?? [next.key])], parts: [...l.parts, ...next.parts], depth: l.depth }];
}

// #33: what see(w) returns at the run's first Herdr command (C1's layout.switch), i.e. just before the first case.
function atFirstDo(w, see) {
  const box = {};
  const inner = w.options.runIsoFn;
  w.options.runIsoFn = (r, cmd, args, o) => {
    if (!("seen" in box) && cmd === "herdr-app" && args[0] === "do") box.seen = see(w);
    return inner(r, cmd, args, o);
  };
  return box;
}

const byId = (results) => Object.fromEntries(results.map((r) => [r.id, r]));
// the layout switches of a run: C1, C8 (main, cao), then T1 to T8 each tree and back to cao, T9 tree, cao and tree (its
// mod restart), cao, T10 tree and cao, (#47 R-02) T13 tree, cao, tree (its hidden sidebar) and cao, (U12) T11 after C3
// tree and cao, (#47) T12 tree, cao, tree (its hidden-sidebar probe) and cao, (#51) T14 tree and cao, (#56) T15 tree
// and cao, then C4
// r2 U2: T16 switches to main itself (its ctrl-shift-a presses are keys, not calls), then to cao for the cao keys and in
// its finally; r2 U3: T17 tree and cao; r2 U4: T18 tree and cao; r2 U5: T19 tree, focus and cao, then tree and cao in
// its finally (the sidebar shown again), T20 tree and main (its ctrl-shift-m presses are keys), cao; then C4
const SWITCHES = [
  "cao",
  "main",
  "cao",
  ...Array.from({ length: 18 }, () => ["tree", "cao"]).flat(),
  "main",
  "cao",
  "cao",
  "tree",
  "cao",
  "tree",
  "cao",
  "tree",
  "focus",
  "cao",
  "tree",
  "cao",
  "tree",
  "main",
  "cao",
  "main",
];
const keysFolded = (w) => Object.keys(w.ui.folds).some((k) => k.endsWith("/folders/keys"));

test("a good run: the welcome closed by one click on its x, then every case ok with a screenshot, its notes printed", async () => {
  const w = world();
  const results = await runCases(w.run, w.options);
  assert.deepEqual(
    results.map((r) => [r.id, r.status, r.problems.join("; ")]),
    IDS.map((id) => [id, "ok", ""]),
  );
  assert.deepEqual(w.moves[0], AT.welcomeClose);
  // T7 (U6, Q109 A; U7 Q123 C): s7, w7 and o7 as cao-t7 stand-ins, agents resized to 131 px (the team's 100 px) and
  // back; the Sessions row clicked twice (reveal, then reveal again after the fold click), Schedules, Workflows,
  // Workflows; the panel closed at the end. T8 (Q122 A) last resizes to 120 px, clicks cao-t8's row once and back.
  // C10 then clicked cao-alpha's row in cao, which wrote no at
  assert.deepEqual(
    w.calls.filter((c) => c[0] === "hc" && c.includes("cao.session=cao-t7")),
    [
      ["hc", ...standInArgs("cao-t7", "s7", { labels: { "cao.profile": "supervisor", "cao.window": "s7" } })],
      ["hc", ...standInArgs("cao-t7", "w7", { labels: { "cao.caller": "s7", "cao.profile": "developer", "cao.window": "w7" } })],
      ["hc", ...standInArgs("cao-t7", "o7", { labels: { "cao.profile": "developer", "cao.window": "o7" } })],
    ],
  );
  assert.deepEqual(
    w.calls.filter((c) => c[2] === "layout.resize"),
    [
      ["herdr-app", "do", "layout.resize", "--id", "agents", "--px", "131"],
      ["herdr-app", "do", "layout.resize", "--id", "agents", "--weight", "3"],
      ["herdr-app", "do", "layout.resize", "--id", "agents", "--px", "120"],
      ["herdr-app", "do", "layout.resize", "--id", "agents", "--weight", "3"],
      // r2 U4: T18, sized as T7
      ["herdr-app", "do", "layout.resize", "--id", "agents", "--px", "131"],
      ["herdr-app", "do", "layout.resize", "--id", "agents", "--weight", "3"],
    ],
  );
  const t7Row = [AT.sessionX, AT.agents131.sessionsTop + 4 * AT.sessionPitch];
  const t8Row = [AT.sessionX, AT.agents120.sessionsTop + 4 * AT.sessionPitch];
  // r2 U4: T18's two Sessions clicks on cao-t18, in the row of cao-t7 (T17's rows gone)
  assert.deepEqual(
    w.moves.filter((m) => m[0] === AT.sessionX),
    [t7Row, t7Row, t8Row, [AT.sessionX, AT.caoSessionsTop], t7Row, t7Row],
  );
  // r2 U4 (T18): s18, w18a (idle) and w18b (blocked) as cao-t18 stand-ins; three clicks on the fold mark
  assert.deepEqual(
    w.calls.filter((c) => c[0] === "hc" && c.includes("cao.session=cao-t18")),
    [
      ["hc", ...standInArgs("cao-t18", "s18", { labels: { "cao.profile": "supervisor", "cao.window": "s18" }, state: "idle" })],
      [
        "hc",
        ...standInArgs("cao-t18", "w18a", {
          labels: { "cao.caller": "s18", "cao.profile": "developer", "cao.window": "w18a" },
          state: "idle",
        }),
      ],
      [
        "hc",
        ...standInArgs("cao-t18", "w18b", {
          labels: { "cao.caller": "s18", "cao.profile": "developer", "cao.window": "w18b" },
          state: "blocked",
        }),
      ],
    ],
  );
  assert.equal(w.moves.filter((m) => m[0] === AT.treeFoldX).length, 3, "fold, fold again, open");
  const { flows, workflows } = AT.agents131;
  assert.deepEqual(
    w.moves.filter((m) => [flows, workflows].some((b) => b[0] === m[0] && b[1] === m[1])),
    [flows, workflows, workflows],
  );
  assert.equal(w.ui.rside.open, false);
  assert.deepEqual(w.ui.folds, {}, "keys, cao-t7 and T8's repository all left open");
  // Q113 X: each T7 Sessions click peeks the no-pane cao-t7 and T7 closes it (T6 closes its own once); T8 closes the
  // peek of its Sessions click and of its click on cao-t8 <dot> supervisor; #31: C10 closes the peek of its click;
  // #46: T12 closes the peek of its FR2.7 probe; r2 U4: T18 closes four (two Sessions clicks, the peek of the hidden
  // w18a, the click on the name)
  assert.equal(w.calls.filter((c) => c[2] === "overlay.close").length, 11);
  assert.equal(w.ui.peek, false);
  // r2 U4: T18's Sessions clicks (tree, with the at stamp) come after C10's click on cao-alpha
  assert.deepEqual(w.ui.selection, { kind: "session", name: "cao-t18", at: w.ui.selection.at });
  for (const f of [
    "T7-reveal.png",
    "T7-panel.png",
    "T7.png",
    "T18-open.png",
    "T18-folded.png",
    "T8-merged.png",
    "T8-split.png",
    "T8-marked.png",
    "T8.png",
    "C10.png",
    "T17-scrolled.png",
  ])
    assert.ok(fs.existsSync(path.join(w.options.shotDir, f)), f);
  // T8: m8 and m8b in the long-named repository's main, s8 in a8f, f8 in its feat-x; h8 under s8; cao-t8's s8c and w8c
  const a8 = path.join(w.run.root, "repos", T8.repo);
  const a8f = path.join(w.run.root, "folders", "a8f");
  // (n9 of T9, T10's three spaces, T11's n11, T12's three spaces, T14's three, T15's four, T16's two, T17's two and r2
  // U5 T19's three come after them)
  assert.deepEqual(w.calls.filter((c) => c[2] === "space.new").slice(-26, -22), [
    ["herdr-app", ...normalStandInArgs("m8", "idle", a8)],
    ["herdr-app", ...normalStandInArgs("s8", "idle", a8f)],
    ["herdr-app", ...normalStandInArgs("m8b", "idle", a8)],
    ["herdr-app", ...normalStandInArgs("f8", "idle", `${a8}-feat-x`)],
  ]);
  assert.deepEqual(
    w.calls.filter((c) => c[0] === "hc" && c.includes("cao.session=cao-t8")),
    [
      ["hc", ...standInArgs("cao-t8", "s8c", { labels: { "cao.profile": "supervisor", "cao.window": "s8c" } })],
      ["hc", ...standInArgs("cao-t8", "w8c", { labels: { "cao.caller": "s8c", "cao.profile": "developer", "cao.window": "w8c" } })],
    ],
  );
  // T8's tree clicks: m8's merged line (focus, P6), the merged heading folded and unfolded (22 px), then at 120 px the
  // revealed cao-t8 <dot> supervisor at the top of the view. U10: the repository line is the first under This computer,
  // below cao-local's block and This computer's heading (226 px of rows in this world), no longer row 0
  const above = 226;
  // #46: then T12's click on n12m's line; r2 U4: T18's click on cao-t18's name is the last at treeRowX
  assert.deepEqual(w.moves.filter((m) => m[0] === AT.treeRowX).slice(-6, -2), [
    [AT.treeRowX, AT.treeListTop + 6 + above + 13],
    [AT.treeRowX, AT.treeListTop + 6 + above + 11],
    [AT.treeRowX, AT.treeListTop + 6 + above + 11],
    [AT.treeRowX, AT.agents120.listTop + 13],
  ]);
  // #46: T12's agent.focus calls, then (#51) T14's, then (r2 U2) T16's one on k16a, then (r2 U3) T17's three come last
  // (T8's focus click on m8 is pinned by its own negative test); T16's keys move the focus after its one
  assert.equal(
    w.calls
      .filter((c) => c[2] === "agent.focus")
      .at(-4)
      .at(-1),
    w.started.find((a) => a.name === T16.first).address,
    "T16's agent.focus",
  );
  // #51 (T14): a14, b14 then n14 focused; the Sessions mark followed to none
  assert.deepEqual(
    w.calls
      .filter((c) => c[2] === "agent.focus")
      .slice(-7, -4)
      .map((c) => c.at(-1)),
    w.started.slice(-14, -11).map((a) => a.address), // T15's four, T16's two, T17's two and T19's three start after them
  );
  assert.equal(w.ui.sessionsMark, null, "T17's target killed: no row highlighted");
  for (const f of ["T14-early.png", "T14-focus-a.png", "T14-focus-b.png", "T14-focus-none.png", "T14.png"])
    assert.ok(fs.existsSync(path.join(w.options.shotDir, f)), f);
  assert.ok(w.lines.some((l) => l.startsWith("note T14 early (R-01): shot T14-early 150 ms after agent.focus")));
  const firstDo = w.calls.findIndex((c) => c[1] === "do");
  assert.ok(!w.calls.slice(0, firstDo).some((c) => c[0] === "wtype"), "no Esc needed for the welcome");
  // #33 (C2): the window found at the first read and the welcome closed by the first input print no note
  assert.ok(!w.lines.some((l) => l.startsWith("note window") || l.startsWith("note welcome")), "one try, no note");
  for (const r of results) assert.ok(fs.existsSync(r.screenshot), r.id);
  assert.ok(fs.existsSync(path.join(w.options.shotDir, "C6-esc.png")));
  // C7 reached the server with the typed name and the first fixture profile; the stored name is in caowin.colors.
  // T13's bar press with the sidebar hidden fetched GET /flows (T12's, after C3, reaches no server); #48: T13 added its
  // flow, the bar's poll fetched it with no press; revision 1: the Workflows press while down reached no server, T13
  // added its workflow once the server was back, the bar's retry loaded it with no press, Schedules again fetched;
  // the shown sidebar's hand-over fetched once, T13's finally removed the flow and the workflow
  assert.deepEqual(
    w.fake.requests.map((r) => [r.method, r.path, r.query.session_name, r.query.agent_profile]),
    [
      ["GET", "/agents/profiles/developer", undefined, undefined],
      ["POST", "/sessions", "c7-smoke", "developer"],
      ["GET", "/flows", undefined, undefined],
      ["POST", "/flows", undefined, undefined],
      ["GET", "/flows", undefined, undefined],
      ["POST", "/workflows", undefined, undefined],
      ["GET", "/workflows", undefined, undefined],
      ["GET", "/workflows/runs", undefined, undefined],
      ["GET", "/flows", undefined, undefined],
      ["GET", "/flows", undefined, undefined],
      ["DELETE", `/flows/${T13_FLOW}`, undefined, undefined],
      ["DELETE", `/workflows/${T13_WORKFLOW}`, undefined, undefined],
    ],
  );
  assert.deepEqual(w.ui.flowNames, ["daily"], "T13 left the fake server's flows as it found them");
  assert.deepEqual(w.ui.workflowNames, [], "T13 left the fake server's workflows as it found them");
  assert.equal(w.fake.downed, true, "C3 took the server down after T13 brought it back");
  for (const f of [
    "T13-hidden.png",
    "T13-refresh.png",
    "T13-wf-down.png",
    "T13-wf-retry.png",
    "T13-shown.png",
    "T13-restart.png",
    "T13.png",
  ])
    assert.ok(fs.existsSync(path.join(w.options.shotDir, f)), f);
  assert.ok("cao-c7-smoke" in readShared(w.run.root)["caowin.colors"]);
  assert.ok(
    w.calls.some((c) => c[0] === "hc" && c[1] === "run" && c.includes("cao.session=cao-c7-smoke")),
    "C7 started the stand-in",
  );
  // every key action is one wtype call with the 400 ms warm-up
  const wtypes = w.calls.filter((c) => c[0] === "wtype");
  assert.ok(wtypes.length >= 6);
  for (const c of wtypes) assert.deepEqual(c.slice(1, 3), ["-s", "400"], c.join(" "));
  assert.deepEqual(
    w.calls.filter((c) => c[1] === "do" && c[2] === "layout.switch").map((c) => c.at(-1)),
    SWITCHES,
  );
  // T1 started the two normal stand-ins before it showed tree, and screenshot tree before it switched back; T2 made
  // the scratch repository, then started one stand-in in its main checkout and one in its worktree; T3 made the
  // scratch folders notes/a and notes/b and started one stand-in in each
  const repo = path.join(w.run.root, "repos");
  const notes = path.join(w.run.root, "folders", "notes");
  assert.deepEqual(w.calls.filter((c) => c[2] === "space.new").slice(0, 11), [
    ["herdr-app", ...normalStandInArgs("tree-a", "working")],
    ["herdr-app", ...normalStandInArgs("tree-b", "idle")],
    ["herdr-app", ...normalStandInArgs("r-main", "idle", path.join(repo, "r"))],
    ["herdr-app", ...normalStandInArgs("r-feat", "working", path.join(repo, "r-feat-x"))],
    ["herdr-app", ...normalStandInArgs("f-a", "idle", path.join(notes, "a"))],
    ["herdr-app", ...normalStandInArgs("f-b", "working", path.join(notes, "b"))],
    ["herdr-app", ...normalStandInArgs("k-idle", "idle", path.join(w.run.root, "folders", "keys"))],
    ["herdr-app", ...normalStandInArgs("k-blocked", "blocked", path.join(w.run.root, "folders", "keys"))],
    ["herdr-app", ...normalStandInArgs("w5", "working", path.join(repo, "r5-feat-x"), { machine: "cao-local" })],
    ["herdr-app", ...normalStandInArgs("n5", "idle", path.join(repo, "r5"))],
    ["herdr-app", ...normalStandInArgs("s6", "idle", path.join(w.run.root, "folders", "a6"))],
  ]);
  // T6 (U9): s6 (t20) checked for a parent first, then h6a and h6b as its sub-agents, a quiet starter in a6 and o6
  // under it; helpers folded through settings.json and back to show at the end; every started terminal killed
  const a6 = path.join(w.run.root, "folders", "a6");
  const firstHc = w.calls.findIndex((c) => c[0] === "hc" && (c[1] === "ls" || c.includes("--parent") || c.includes("--cwd")));
  assert.deepEqual(w.calls[firstHc], ["hc", "ls", "--json"]);
  assert.deepEqual(
    w.calls.filter((c) => c[0] === "hc" && c[1] === "run" && !c.includes("--label")),
    [
      ["hc", ...subAgentArgs("t20", "idle", { name: "h6a" })],
      ["hc", ...subAgentArgs("t20", "blocked", { name: "h6b" })],
      ["hc", ...quietArgs(a6)],
      ["hc", ...subAgentArgs("t52", "idle", { name: "o6", folder: a6 })],
      ["hc", ...subAgentArgs("t22", "idle", { name: "h8" })],
    ],
  );
  // T6, T7, then T8: f8 when it merges the line again, then in its finally everything it started (f8 again); T9, then
  // T10 (U10), then (U12) T11 after C3, then (#46) T12, then (#51) T14, then (#56) T15, then (r2 U2) T16 last
  assert.deepEqual(
    w.calls.filter((c) => c[2] === "terminal.kill").map((c) => c.at(-1)),
    [
      ...["t50", "t51", "t52", "t53", "cao-local/s3", "cao-local/s4", "cao-local/s5"],
      ...["t24", "t21", "t22", "t54", "cao-local/s6", "cao-local/s7", "t23", "t24"],
      ...["t25", "cao-local/s8", "cao-local/s9"],
      ...["m2/t26", "t27", "cao-local/t28", "cao-local/s10"],
      ...["cao-local/t29", "cao-local/s11"],
      ...["m2/t30", "cao-local/t31", "t32", "cao-local/s12"],
      ...["cao-local/t33", "cao-local/t34", "t35"],
      ...["t36", "t37", "t38", "t39"],
      ...["t40", "t41", "cao-local/s13"],
      // r2 U3 (T17): the 29 stand-ins, the target pane, n17
      ...Array.from({ length: 29 }, (_, i) => `cao-local/s${14 + i}`),
      ...["cao-local/t42", "t43"],
      // r2 U4 (T18): s18, w18a, w18b
      ...["cao-local/s43", "cao-local/s44", "cao-local/s45"],
      // r2 U5 (T19): B closed in its steps, then A, C and (Revision 1) the peeked supervisor s19c in its finally
      ...["t45", "t44", "t46", "cao-local/s46"],
    ],
  );
  // T9 (U8): n9 (idle, a pane) in a9f; cao-t9's s9c and w9c (no pane), w9c working until <root>/t9-flag, then idle;
  // the flag removed in the finally; its two screenshots
  const flag = path.join(w.run.root, "t9-flag");
  // (#46: T12's three spaces after T10's three and T11's one; #51: T14's three after them; #56: T15's four; r2 U2:
  // T16's two; r2 U3: T17's two; r2 U5: T19's three)
  assert.deepEqual(w.calls.filter((c) => c[2] === "space.new").at(-22), [
    "herdr-app",
    ...normalStandInArgs(T9.agent, "idle", path.join(w.run.root, "folders", T9.folder)),
  ]);
  assert.deepEqual(
    w.calls.filter((c) => c[0] === "hc" && c.includes("cao.session=cao-t9")),
    [
      ["hc", ...standInArgs("cao-t9", "s9c", { labels: { "cao.profile": "supervisor", "cao.window": "s9c" } })],
      [
        "hc",
        ...standInArgs("cao-t9", "w9c", {
          labels: { "cao.caller": "s9c", "cao.profile": "developer", "cao.window": "w9c" },
          state: ["working", "idle"],
          until: flag,
        }),
      ],
    ],
  );
  assert.equal(fs.existsSync(flag), false, "T9's finally removed its flag");
  for (const f of ["T9-load.png", "T9-counting.png", "T9.png"]) assert.ok(fs.existsSync(path.join(w.options.shotDir, f)), f);
  assert.equal(w.settingsHelpers(), "show");
  assert.ok(w.calls.some((c) => c[2] === "overlay.close"));
  assert.equal(w.ui.peek, false);
  for (const f of ["T6-tree.png", "T6-folded.png"]) assert.ok(fs.existsSync(path.join(w.options.shotDir, f)), f);
  // T5: s5 and w6 as no-pane CAO stand-ins (w6: one working-to-done turn printing Claude Code's context text), then
  // w5's cao.* labels on its cao-local pane
  const caoLabels = (id, more) => ({ "cao.caller": "s5", "cao.profile": "developer", "cao.window": id, ...more });
  assert.deepEqual(
    w.calls.filter((c) => c[0] === "hc" && c.includes("cao.session=cao-t5")),
    [
      ["hc", ...standInArgs("cao-t5", "s5", { labels: { "cao.profile": "supervisor", "cao.window": "sup-t5" } })],
      ["hc", ...standInArgs("cao-t5", "w6", { state: ["working", "done"], text: "37% until auto-compact", labels: caoLabels("w6-t5") })],
      [
        "hc",
        "label",
        "cao-local/t18",
        "cao.session=cao-t5",
        "cao.terminal_id=w5",
        ...Object.entries(caoLabels("w5-t5")).map(([k, v]) => `${k}=${v}`),
      ],
    ],
  );
  assert.ok(fs.existsSync(path.join(w.options.shotDir, "T5-tree.png")));
  assert.deepEqual(
    w.gitCalls.map((c) => c[1]),
    [
      ...[
        w.run.root,
        path.join(repo, "r"),
        path.join(repo, "r"),
        w.run.root,
        path.join(repo, "r5"),
        path.join(repo, "r5"),
        w.run.root,
        a8,
        a8,
      ],
      ...[w.run.root, path.join(repo, "r10"), path.join(repo, "r10"), w.run.root, path.join(repo, "r10c"), path.join(repo, "r10c")],
      ...[w.run.root, path.join(repo, "r12"), path.join(repo, "r12"), w.run.root, path.join(repo, "r12c"), path.join(repo, "r12c")],
      // #56 (T15): r15 with its feat-x and detached worktrees
      ...[w.run.root, path.join(repo, "r15"), path.join(repo, "r15"), path.join(repo, "r15")],
    ],
  );
  assert.ok(fs.statSync(path.join(notes, "b")).isDirectory());
  // T4 clicked the keys heading twice at its computed row (fold, unfold) and left it open; screenshot while folded
  // (T6 then clicks h6a once and its helpers line twice, at the same x; T7 its revealed heading once, at the top of the
  // resized list; T8 its four; #46: T12 n12m's line once; r2 U4: T18 cao-t18's name once)
  const treeClicks = w.moves.filter((m) => m[0] === AT.treeRowX);
  assert.equal(treeClicks.length, 12);
  assert.deepEqual(treeClicks[5], [AT.treeRowX, AT.agents131.listTop + 11]);
  const keysRow = treeClicks.slice(0, 2);
  assert.deepEqual(keysRow[0], keysRow[1]);
  assert.deepEqual(treeClicks[3], treeClicks[4], "T6 clicks its helpers line twice at one place");
  assert.equal(keysFolded(w), false);
  assert.ok(fs.existsSync(path.join(w.options.shotDir, "T4-folded.png")));
  assert.ok(fs.existsSync(path.join(w.options.shotDir, "T3-tree.png")));
  assert.deepEqual(
    w.gitCalls.map((c) => c[0][0]),
    // r (T2), r5 (T5), a8 (T8), r10, r10c (T10), r12, r12c (T12); #56: r15 (T15) with its detached worktree
    [...Array.from({ length: 7 }, () => ["init", "commit", "worktree"]).flat(), "init", "commit", "worktree", "worktree"],
  );
  assert.ok(fs.existsSync(path.join(w.options.shotDir, "T1-tree.png")));
  assert.ok(fs.existsSync(path.join(w.options.shotDir, "T2-tree.png")));
  const r = byId(results);
  assert.deepEqual(r.C8.notes, ["C8: a swap to main with an edited form open closed the form (its typed text is lost)"]);
  assert.deepEqual(r.C9.notes, ["C9: Esc closed the bar help"]);
  assert.ok(w.lines.includes("note C8: a swap to main with an edited form open closed the form (its typed text is lost)"));
  assert.ok(w.lines.includes("ok C6 Esc on an edited form asks; Close asks"));
  assert.deepEqual(r.C6.notes, [
    'C6: Esc with the caret in Session name asked "Discard this form?"',
    'C6: Esc with the caret in Working directory asked "Discard this form?"',
  ]);
});

// U10 (T10): m2 added, n10m on m2 and n10l here in r10, n10c on cao-local in r10c, cao-t10's supervisor s10c; then in
// the finally the T10 terminals killed, m2 removed, its session core stopped, back to cao.
const t10Calls = (w) => {
  const from = w.calls.findIndex((c) => c[0] === "hc" && c[1] === "machine" && c[2] === "add");
  const to = w.calls.findIndex((c, i) => i > from && c[2] === "layout.switch" && c.at(-1) === "cao");
  return w.calls.slice(from, to + 1);
};

test("T10 (U10): m2 added, agents on m2, this computer and cao-local, cao-t10; then killed, m2 removed and stopped, back to cao", async () => {
  const w = world();
  const results = await runCases(w.run, w.options);
  assert.deepEqual(byId(results).T10.problems, []);
  const repos = path.join(w.run.root, "repos");
  const calls = t10Calls(w);
  assert.deepEqual(calls[0], ["hc", ...secondMachineArgs()]);
  assert.deepEqual(
    calls.filter((c) => c[2] === "space.new"),
    [
      ["herdr-app", ...normalStandInArgs("n10m", "idle", path.join(repos, "r10"), { machine: "m2" })],
      ["herdr-app", ...normalStandInArgs("n10l", "idle", path.join(repos, "r10"))],
      ["herdr-app", ...normalStandInArgs("n10c", "idle", path.join(repos, "r10c"), { machine: "cao-local" })],
    ],
  );
  assert.ok(calls.some((c) => c[0] === "hc" && c.includes("cao.session=cao-t10") && c.includes("cao.terminal_id=s10c")));
  const killed = calls.filter((c) => c[2] === "terminal.kill").map((c) => c.at(-1));
  assert.equal(killed.length, 4);
  assert.ok(killed.some((a) => a.startsWith("m2/")) && killed.some((a) => a.startsWith("cao-local/")));
  const rm = calls.findIndex((c) => c[0] === "hc" && c[2] === "rm");
  assert.deepEqual(calls[rm], ["hc", ...secondMachineRemoveArgs()]);
  assert.ok(calls.findIndex((c) => c[2] === "terminal.kill") < rm, "the terminals go before m2");
  assert.deepEqual(w.sessionCalls, ["server stop @m2", "server stop @m2"], "T10's stop, then T12's");
  assert.equal(w.ui.m2, false);
  assert.ok(fs.existsSync(path.join(w.options.shotDir, "T10-machines.png")));
});

test("T10 (U10): no remote lookup (the negative control) fails T10 on m2's line after its 45 s bound; the finally still runs", async () => {
  const w = world({ noRemote: true });
  const results = await runCases(w.run, w.options);
  const r = byId(results);
  assert.equal(r.T10.status, "fail");
  // #45: machine:m2 is its own line; with no remote facts its repository line is missing
  assert.match(r.T10.problems.join("; "), /tree-side\.lines has no line repo:m2\|/);
  for (const id of IDS.filter((x) => x !== "T10")) assert.equal(r[id].status, "ok", id);
  assert.ok(t10Calls(w).some((c) => c[0] === "hc" && c[2] === "rm"));
  assert.deepEqual(w.sessionCalls, ["server stop @m2", "server stop @m2"], "T10's stop, then T12's");
  assert.equal(w.ui.layout === "main", true, "C4 ran after it");
});

test("T10 (U10): a failed m2 stop and a failed first step are T10 problems; the remove, the stop and the switch still run", async () => {
  const stuck = world({ m2StopFails: true });
  assert.match(
    byId(await runCases(stuck.run, stuck.options)).T10.problems.join("; "),
    /m2 core: stop-failed: hc server stop exited 1: m2 stuck/,
  );
  const w = world();
  const runIsoFn = w.options.runIsoFn;
  w.options.runIsoFn = (r, cmd, args, o) =>
    cmd === "hc" && args.includes("cao.session=cao-t10") ? { status: 1, stdout: "", stderr: "no core" } : runIsoFn(r, cmd, args, o);
  const t10 = byId(await runCases(w.run, w.options)).T10;
  assert.match(t10.problems.join("; "), /no core/);
  const calls = t10Calls(w);
  assert.ok(calls.some((c) => c[0] === "hc" && c[2] === "rm"));
  assert.deepEqual(w.sessionCalls, ["server stop @m2", "server stop @m2"], "T10's stop, then T12's");
  assert.equal(calls.at(-1).at(-1), "cao");
});

test("a welcome overlay that stays through 10 s of close attempts fails C5, naming frame-welcome", async () => {
  const w = world({ welcomeSticks: true });
  const results = await runCases(w.run, w.options);
  assert.match(byId(results).C5.problems.join(), /^frame-welcome still listed after 10 s of close attempts \(\d+ close inputs\)$/);
  assert.ok(
    w.lines.some((l) => /^note welcome: still listed after \d+ close inputs, \d+ ms$/.test(l)),
    w.lines.join("\n"),
  );
  const escapes = w.calls.filter((c) => c[0] === "wtype" && c.includes("Escape"));
  assert.ok(escapes.length >= 1);
  assert.equal(w.calls.indexOf(escapes[0]) < w.calls.findIndex((c) => c[1] === "do"), true, "the one Esc comes before C1");
  assert.equal(byId(results).C1.status, "ok");
});

test("lost wtype text does not make C6 fail: the pointer edit keeps the form edited, so Esc still asks", async () => {
  const w = world({ keysLost: true });
  const results = await runCases(w.run, w.options);
  assert.equal(byId(results).C6.status, "ok", byId(results).C6.problems.join("; "));
});

test("Esc that closes an edited form fails C6 with the stop-and-report rule", async () => {
  const w = world({ escClosesEdited: true });
  const results = await runCases(w.run, w.options);
  assert.match(byId(results).C6.problems.join(), /Esc closed the edited form.*BR1\.2/);
});

test("a swap that keeps the form open fails C8 and says so in its note", async () => {
  const w = world({ swapKeeps: true });
  const c8 = byId(await runCases(w.run, w.options)).C8;
  assert.equal(c8.status, "fail");
  assert.match(c8.problems.join(), /still open after the swap/);
  assert.match(c8.notes.join(), /kept the form open/);
});

// W0: the clicks C7 made (the window's rect is at 0,0, so a move is the AT point), from its Profile click on
const c7Moves = (w) => {
  const at = (p) => (m) => m[0] === p[0] && m[1] === p[1];
  const from = w.moves.findIndex(at(AT.profile));
  const to = w.moves.findIndex((m, i) => i > from && at(AT.plus)(m)); // C8 opens its form with +
  const c7 = w.moves.slice(from, to === -1 ? undefined : to);
  return { profile: c7.filter(at(AT.profile)).length, tail: c7.slice(c7.findLastIndex(at(AT.profile))).map(JSON.stringify) };
};
const posted = (w) => w.fake.requests.some((r) => r.method === "POST" && r.path === "/sessions");

test("W0: the profile choice seen at once: C7 clicks Profile once, types it once, and goes on", async () => {
  const w = world();
  const r = byId(await runCases(w.run, w.options));
  assert.equal(r.C7.status, "ok", r.C7.problems.join("; "));
  assert.equal(c7Moves(w).profile, 1);
  assert.ok(!r.C7.notes.some((n) => /typed again/.test(n)), r.C7.notes.join("\n"));
});

test("W0: the profile choice seen only after one retype: C7 clears Profile, types it again once, and goes on", async () => {
  const w = world({ profileLost: 1 });
  const r = byId(await runCases(w.run, w.options));
  assert.equal(r.C7.status, "ok", r.C7.problems.join("; "));
  assert.equal(c7Moves(w).profile, 2);
  assert.ok(
    r.C7.notes.includes("C7: no GET /agents/profiles/developer after Enter in Profile; typed it again once"),
    r.C7.notes.join("\n"),
  );
  assert.ok(posted(w));
  assert.equal(r.C8.status, "ok", r.C8.problems.join("; "));
});

test("W0: the profile choice never seen: a C7 problem, no Launch, and the form closed by Close then Discard", async () => {
  const w = world({ profileLost: Infinity });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.C7.problems, ["the fake server got no GET /agents/profiles/developer after Enter in Profile (typed twice)"]);
  const { profile, tail } = c7Moves(w);
  assert.equal(profile, 2);
  assert.ok(!tail.includes(JSON.stringify(AT.launch)), "no Launch");
  assert.deepEqual(tail.slice(-2), [AT.close, AT.discard].map(JSON.stringify));
  assert.ok(!posted(w));
  assert.equal(r.C8.status, "ok", r.C8.problems.join("; "));
});

test("W0: Launch that sends no POST: a C7 problem, and the form closed by Close then Discard", async () => {
  const w = world({ launchLost: true });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.C7.problems, ["the fake server got no POST /sessions with session_name c7-smoke"]);
  const { tail } = c7Moves(w);
  assert.deepEqual(tail.slice(-3), [AT.launch, AT.close, AT.discard].map(JSON.stringify));
  assert.equal(r.C8.status, "ok", r.C8.problems.join("; "));
});

test("bar help that Esc leaves open is a note, not a failure", async () => {
  const w = world({ helpEscStays: true });
  const c9 = byId(await runCases(w.run, w.options)).C9;
  assert.equal(c9.status, "ok");
  assert.deepEqual(c9.notes, ["C9: Esc left the bar help open"]);
});

test("clicks that reach nothing fail C5 to C9 with what did not open, and the server cases still run", async () => {
  const w = world({ clickNothing: true });
  const r = byId(await runCases(w.run, w.options));
  for (const id of ["C5", "C6", "C7", "C8"]) assert.match(r[id].problems.join(), /New session did not open/, id);
  assert.match(r.C9.problems.join(), /bar help did not open/);
  for (const id of ["C1", "C2", "C3", "C4"]) assert.equal(r[id].status, "ok", id);
});

test("no Herdr node in swaymsg -t get_tree for 10 s fails C5 to C9 with that reason; C1 to C4 still pass", async () => {
  const w = world({ noWindow: true });
  const start = w.options.now();
  const before = atFirstDo(w, () => w.options.now() - start);
  const r = byId(await runCases(w.run, w.options));
  for (const id of ["C5", "C6", "C7", "C8", "C9"])
    assert.ok(r[id].problems.includes("Herdr window not in swaymsg -t get_tree within 10 s"), `${id}: ${r[id].problems.join("; ")}`);
  for (const id of ["C1", "C2", "C3", "C4"]) assert.equal(r[id].status, "ok", id);
  assert.ok(before.seen >= 10_000 && before.seen <= 10_500, `waited ${before.seen} ms before the first case`);
  assert.ok(
    w.lines.some((l) => /^note window: no Herdr window after \d+ reads, \d+ ms$/.test(l)),
    w.lines.join("\n"),
  );
  assert.equal(w.moves.length, 0);
});

test("#33 FR1: a Herdr window that shows only on the third read is waited for; C5 to C9 pass and a note says so", async () => {
  const w = world({ windowLate: 2 });
  const r = byId(await runCases(w.run, w.options));
  for (const id of ["C5", "C6", "C7", "C8", "C9"]) assert.equal(r[id].status, "ok", `${id}: ${r[id].problems.join("; ")}`);
  assert.ok(
    w.lines.includes("note window: Herdr window found after 3 reads, 1000 ms"),
    w.lines.filter((l) => l.startsWith("note")).join("\n"),
  );
});

test("#33 FR1: a swaymsg read that fails is read again; C5 to C9 pass", async () => {
  const w = world({ swaymsgFails: 1 });
  const r = byId(await runCases(w.run, w.options));
  for (const id of ["C5", "C6", "C7", "C8", "C9"]) assert.equal(r[id].status, "ok", `${id}: ${r[id].problems.join("; ")}`);
});

test("#33 FR2: a welcome that ignores its first two close inputs is closed by the third, before C1; a note says so", async () => {
  const w = world({ welcomeIgnores: 2 });
  const before = atFirstDo(w, () => w.ui.welcome);
  const r = byId(await runCases(w.run, w.options));
  assert.equal(before.seen, false, "the welcome is gone before C1");
  assert.equal(r.C5.status, "ok", r.C5.problems.join("; "));
  const notes = w.lines.filter((l) => l.startsWith("note welcome"));
  assert.equal(notes.length, 1, notes.join("\n"));
  assert.match(notes[0], /^note welcome: closed after 3 close inputs, \d+ ms$/);
});

test("#33 C1: a welcome that leaves the overlays 600 ms after its x gets exactly one close input, and no note", async () => {
  const w = world({ welcomeCloseDelay: 600 });
  const before = atFirstDo(w, () => ({ moves: [...w.moves], wtype: w.calls.filter((c) => c[0] === "wtype").length }));
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(before.seen, { moves: [AT.welcomeClose], wtype: 0 });
  assert.equal(r.C5.status, "ok", r.C5.problems.join("; "));
  assert.ok(!w.lines.some((l) => l.startsWith("note welcome")));
});

test("#33 C1: close inputs on a welcome still listed are at least 1000 ms apart", async () => {
  const w = world({ welcomeIgnores: 2 });
  await runCases(w.run, w.options);
  assert.equal(w.closeInputs.length, 3, `close inputs at ${w.closeInputs.join(", ")}`);
  for (let i = 1; i < w.closeInputs.length; i++)
    assert.ok(w.closeInputs[i] - w.closeInputs[i - 1] >= 1_000, `close inputs at ${w.closeInputs.join(", ")}`);
});

test("#33 FR2.1: a herdr-app status read that fails during the welcome wait is read again; the welcome closes, C5 ok", async () => {
  const w = world({ welcomeStatusFails: 1 });
  const r = byId(await runCases(w.run, w.options));
  assert.equal(w.ui.welcome, false);
  assert.equal(r.C5.status, "ok", r.C5.problems.join("; "));
});

test("#33 FR2.2: a failed first status read is read again before any input; with no welcome there, no close input", async () => {
  const w = world({ noWelcome: true, welcomeStatusFails: 1 });
  const r = byId(await runCases(w.run, w.options));
  assert.notDeepEqual(w.moves[0], AT.welcomeClose, "no click on the welcome's x");
  assert.equal(r.C5.status, "ok", r.C5.problems.join("; "));
});

test("#33 FR2.2: status unreadable for the whole welcome wait: no close input, C5 names it", async () => {
  // the wait's 21 status reads: the first look and one per STEP_MS over 10 s; C5's own read then answers
  const w = world({ welcomeStatusFails: 21 });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(w.closeInputs, []);
  assert.match(r.C5.problems.join(), /frame-welcome unknown: status not readable for 10 s: herdr-app status failed: status not ready/);
});

test("#33 review: a status read that fails after a close input sends no blind input; only a clean listed read does", async () => {
  const w = world({ statusFailsAfterInput: 3 });
  const r = byId(await runCases(w.run, w.options));
  const firstDo = w.calls.findIndex((c) => c[1] === "do");
  const escapes = w.calls.slice(0, firstDo).filter((c) => c[0] === "wtype");
  assert.deepEqual(escapes, [], "no Esc after the click closed the welcome");
  assert.equal(w.moves.filter((m) => m[0] === AT.welcomeClose[0] && m[1] === AT.welcomeClose[1]).length, 1, "one click on the x");
  assert.equal(r.C5.status, "ok", r.C5.problems.join("; "));
});

test("a pointer that stops answering fails the clicking cases with its reason, not the run", async () => {
  const w = world({ pointerFails: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.C6.problems.join(), /vpointer: no answer/);
  assert.equal(r.C4.status, "ok");
});

test("a case whose state never comes is a FAIL with its reason after the poll timeout, and later cases still run", async () => {
  const w = world();
  w.ui.colors = { "cao-alpha": "a" };
  const results = await runCases(w.run, w.options);
  const c2 = byId(results).C2;
  assert.equal(c2.status, "fail");
  assert.match(c2.problems.join(), /cao-beta/);
  assert.ok(w.lines.includes("FAIL C2 CAO sessions appear"));
  assert.equal(results.length, IDS.length);
});

test("a tree that never groups the repository fails T2 with what is missing; C3 and C4 still run", async () => {
  const w = world({ noRepo: true });
  const r = byId(await runCases(w.run, w.options));
  assert.equal(r.T2.status, "fail");
  assert.deepEqual(r.T2.problems, ["tree-side.lines has no repository heading r"]);
  assert.equal(r.C3.status, "ok");
  assert.ok(w.lines.includes("FAIL T2 tree groups by repository and worktree"));
});

test("a tree that never groups the scratch folders fails T3 with what is missing; C3 and C4 still run", async () => {
  const w = world({ noFolders: true });
  const r = byId(await runCases(w.run, w.options));
  assert.equal(r.T3.status, "fail");
  assert.deepEqual(r.T3.problems, ["tree-side.lines has no folder heading notes"]);
  assert.equal(r.C3.status, "ok");
  assert.equal(r.C4.status, "ok");
  assert.ok(w.lines.includes("FAIL T3 tree groups folders not in git"));
  assert.deepEqual(
    w.calls.filter((c) => c[1] === "do" && c[2] === "layout.switch").map((c) => c.at(-1)),
    SWITCHES,
    "T3 switches back to cao after it fails",
  );
});

test("a tree that lists fewer agents than were started fails T1, naming the missing one; C3 and C4 still run", async () => {
  const w = world({ treeDrops: true });
  const r = byId(await runCases(w.run, w.options));
  assert.equal(r.T1.status, "fail");
  assert.deepEqual(r.T1.problems, ["tree-side.lines has no agent line for t11"]);
  assert.equal(r.C3.status, "ok");
  assert.equal(r.C4.status, "ok");
  assert.ok(w.lines.includes("FAIL T1 tree shows every agent"));
});

test("a tree.error from Herdr fails T1 with its text", async () => {
  const w = world({ treeError: true });
  const r = byId(await runCases(w.run, w.options));
  assert.ok(r.T1.problems.includes("layouts/tree.error: block agents: unknown mod"), r.T1.problems.join("; "));
});

test("a herdr-app status that fails is a case failure, not a crash", async () => {
  const w = world();
  const inner = w.options.runIsoFn;
  w.options.runIsoFn = (r, cmd, args) => (args[0] === "status" ? { status: 1, stdout: "", stderr: "no window" } : inner(r, cmd, args));
  const results = await runCases(w.run, w.options);
  assert.equal(results[0].status, "fail");
  assert.match(results[0].problems.join(), /no window/);
});

test("a tree that keeps first-seen order fails T4 on the order, before any click; C3 and C4 still run", async () => {
  const w = world({ unsorted: true });
  const r = byId(await runCases(w.run, w.options));
  assert.equal(r.T4.status, "fail");
  assert.deepEqual(r.T4.problems, ["tree-side.lines has t17 after t16", "tree-side.order has t17 after t16"]);
  assert.equal(
    w.moves.filter((m) => m[0] === AT.treeRowX).length,
    10,
    "no fold click in T4; only T6's three, T7's one, T8's four, T12's focus click and T18's click on the name",
  );
  assert.equal(r.C3.status, "ok");
  assert.equal(r.C4.status, "ok");
});

test("a click that folds nothing fails T4 naming the point clicked, and T4 still switches back to cao", async () => {
  const w = world({ foldIgnored: true });
  const r = byId(await runCases(w.run, w.options));
  assert.equal(r.T4.status, "fail");
  assert.match(r.T4.problems.join("; "), /heading dir:\|.*\/folders\/keys is open, wanted folded/);
  assert.match(r.T4.problems.join("; "), new RegExp(`clicked \\(${AT.treeRowX}, \\d+\\)`));
  assert.deepEqual(
    w.calls.filter((c) => c[1] === "do" && c[2] === "layout.switch").map((c) => c.at(-1)),
    SWITCHES,
  );
  assert.equal(r.C4.status, "ok");
});

test("Q88 A in T4: while keys is folded its agents stay in tree-side.order", async () => {
  const w = world();
  const seen = [];
  const click = w.options.pointer.click;
  w.options.pointer.click = async () => {
    await click();
    if (keysFolded(w)) seen.push(readShared(w.run.root)["tree-side.order"]);
  };
  const r = byId(await runCases(w.run, w.options));
  assert.equal(r.T4.status, "ok", r.T4.problems.join("; "));
  assert.equal(seen.length, 1);
  assert.ok(seen[0].includes("t16") && seen[0].includes("t17"));
});

test("T5: a context left that never shows, or workers out of urgency order, fail T5, which still switches back to cao", async () => {
  for (const [opts, want] of [
    [{ noPercent: true }, /w6-t5 shows null, wanted 37/],
    [{ t5Unsorted: true }, /w6-t5 is not above w5-t5/],
  ]) {
    const w = world(opts);
    const r = byId(await runCases(w.run, w.options));
    assert.equal(r.T5.status, "fail");
    assert.match(r.T5.problems.join("; "), want);
    assert.deepEqual(
      w.calls.filter((c) => c[1] === "do" && c[2] === "layout.switch").map((c) => c.at(-1)),
      SWITCHES,
    );
    assert.equal(r.C3.status, "ok");
    assert.ok(w.lines.includes("FAIL T5 tree shows CAO teams"));
  }
});

test("T5: a stand-in that cannot start fails T5 with its reason before tree is shown; a throw after tree still switches back", async () => {
  const w = world();
  const inner = w.options.runIsoFn;
  w.options.runIsoFn = (r, cmd, args) =>
    cmd === "hc" && args.includes("cao.terminal_id=w6") ? { status: 1, stderr: "no core" } : inner(r, cmd, args);
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T5.problems.join("; "), /stand-in cao-t5\/w6.*no core/);
  const w2 = world();
  const inner2 = w2.options.runIsoFn;
  let tree = false;
  w2.options.runIsoFn = (r, cmd, args) => {
    if (args.at(-1) === "tree") tree = true;
    if (tree && cmd === "herdr-app" && args[0] === "shot" && args[1].endsWith("T5-tree.png")) throw new Error("shot crashed");
    return inner2(r, cmd, args);
  };
  const r2 = byId(await runCases(w2.run, w2.options));
  assert.match(r2.T5.problems.join("; "), /shot crashed/);
  assert.equal(
    w2.calls
      .filter((c) => c[1] === "do" && c[2] === "layout.switch")
      .at(-19)
      .at(-1),
    "cao",
    "T5 switched back to cao after the throw (then T6, T7 and T8 tree and cao, T16 main, cao and cao, T19 and T20's eight, C4 main)",
  );
});

test("T6: helpers that never fold fail T6 naming the click; it still puts helpers back to show, kills its terminals, switches to cao", async () => {
  const w = world({ t6NoFold: true });
  const r = byId(await runCases(w.run, w.options));
  assert.equal(r.T6.status, "fail");
  assert.match(r.T6.problems.join("; "), /helpers:t20 is folded, wanted shown/);
  assert.match(r.T6.problems.join("; "), new RegExp(`clicked helpers:t20 at \\(${AT.treeRowX}, \\d+\\)`));
  assert.equal(w.settingsHelpers(), "show");
  assert.deepEqual(
    w.hcRun.slice(0, 4).map((t) => t.killed),
    [true, true, true, true],
  );
  assert.deepEqual(
    w.calls
      .filter((c) => c[1] === "do" && c[2] === "layout.switch")
      .map((c) => c.at(-1))
      .slice(-18),
    [
      ...["tree", "cao", "main", "cao", "cao", "tree", "cao", "tree", "cao"],
      ...["tree", "focus", "cao", "tree", "cao", "tree", "main", "cao", "main"],
    ],
    "T15's tree and cao, T16's main, cao and cao, T17's tree and cao, T18's tree and cao, T19's five, T20's three, C4's main",
  );
  assert.equal(r.C3.status, "ok");
  assert.ok(w.lines.includes("FAIL T6 tree nests sub-agents"));
});

test("T6: a space.new stand-in with a parent (P7) fails T6 before any sub-agent starts; a stand-in that cannot start fails it", async () => {
  const w = world({ t6Parent: true });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T6.problems, ["s6 (t20) has parent t1: a space.new stand-in would be a sub-agent (P7)"]);
  assert.deepEqual(
    w.hcRun.map((t) => t.name),
    ["h8"],
    "no T6 sub-agent (T8's h8 only)",
  );
  const w2 = world();
  const inner = w2.options.runIsoFn;
  w2.options.runIsoFn = (run, cmd, args) => (args.includes("h6b") ? { status: 1, stderr: "no core" } : inner(run, cmd, args));
  const r2 = byId(await runCases(w2.run, w2.options));
  assert.match(r2.T6.problems.join("; "), /hc run.*no core/);
  assert.deepEqual(
    w2.hcRun.slice(0, 1).map((t) => t.killed),
    [true],
    "h6a, started before the failure, is killed",
  );
  assert.equal(w2.settingsHelpers(), "show");
  assert.equal(r2.C4.status, "ok");
});

test("T6: a click on h6a that opens no peek fails T6 with the overlays it saw", async () => {
  const w = world({ noPeek: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T6.problems.join("; "), /no peek after a click on h6a \(overlays \[\]\)/);
  assert.equal(w.settingsHelpers(), "show", "finally sets it on every outcome");
});

// T7's finally on every outcome: the panel closed first (when open), the resize undone (when done), the stand-ins
// killed, back to cao; C10 and the later cases still run. (T8's own resize and kills follow T7's.)
const t7Cleanup = (w) => {
  assert.equal(w.ui.rside?.open === true, false, "panel closed");
  assert.deepEqual(
    w.calls
      .filter((c) => c[2] === "layout.resize")
      .slice(0, 2)
      .map((c) => c.slice(5)),
    [
      ["--px", "131"],
      ["--weight", "3"],
    ],
  );
  assert.deepEqual(
    w.calls
      .filter((c) => c[2] === "terminal.kill" && c.at(-1).startsWith("cao-local/"))
      .slice(0, 3)
      .map((c) => c.at(-1)),
    ["cao-local/s3", "cao-local/s4", "cao-local/s5"],
  );
  assert.equal(w.ui.layout, "main", "C4 ran last");
};

test("T7: a Sessions click that reveals nothing fails T7 naming the scroll; the finally still runs", async () => {
  const w = world({ noReveal: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T7.problems.join("; "), /tree-side\.scroll is for undefined, wanted cao:cao-t7/);
  t7Cleanup(w);
  assert.equal(r.C10.status, "ok");
  // #46 (FR2.4): the reveal no longer marks its line, so T7 passes with no mark at all; T12 checks the mark
  const w2 = world({ noMark: true });
  assert.equal(byId(await runCases(w2.run, w2.options)).T7.status, "ok");
});

test("T7: a heading click that folds nothing fails T7 naming the point; a panel that never shows fails it", async () => {
  const w = world({ t7NoFold: true });
  const r = byId(await runCases(w.run, w.options));
  const head = AT.agents131.listTop + 11;
  assert.match(r.T7.problems.join("; "), new RegExp(`heading cao:cao-t7 is open, wanted folded; clicked \\(${AT.treeRowX}, ${head}\\)`));
  t7Cleanup(w);
  const w2 = world({ panelHidden: true });
  const r2 = byId(await runCases(w2.run, w2.options));
  assert.match(r2.T7.problems.join("; "), /block cao-window-panel is hidden, wanted shown/);
  const { flows } = AT.agents131;
  assert.deepEqual(
    w2.moves.filter((m) => m[0] === flows[0] && m[1] === flows[1]),
    [flows, flows],
    "the open Schedules list is closed by its own button in the finally",
  );
  t7Cleanup(w2);
});

test("T7: a resize Herdr never saves fails T7 before any Sessions click; its undo still runs", async () => {
  const w = world({ resizeIgnored: true });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T7.problems, ["agents is undefined px, wanted 131"]);
  assert.equal(w.ui.selection?.name, "cao-alpha", "no T7 click; only C10's");
  t7Cleanup(w);
});

test("T7: buttons that do nothing fail T7; a stand-in that cannot start fails it before any resize", async () => {
  const w = world({ panelStuck: true });
  assert.match(byId(await runCases(w.run, w.options)).T7.problems.join("; "), /caowin\.rside is closed, wanted open/);
  const w2 = world();
  const inner = w2.options.runIsoFn;
  w2.options.runIsoFn = (run, cmd, args) => (args.includes("cao.window=w7") ? { status: 1, stderr: "no core" } : inner(run, cmd, args));
  const r2 = byId(await runCases(w2.run, w2.options));
  assert.match(r2.T7.problems.join("; "), /hc run.*no core/);
  assert.equal(
    w2.calls.slice(0, t18Start(w2)).filter((c) => c[2] === "layout.resize" && c.includes("131")).length,
    0,
    "T7 never resized (T18's own resize comes last)",
  );
  assert.deepEqual(
    w2.calls
      .filter((c) => c[2] === "terminal.kill" && c.at(-1).startsWith("cao-local/"))
      .slice(0, 1)
      .map((c) => c.at(-1)),
    ["cao-local/s3"],
    "s7, started before the failure, is killed (then T8's)",
  );
  assert.equal(r2.C4.status, "ok");
});

// Q113 X: the negative control's path (no peek, pane.focus's toast) fails T7 on the toast check, not only on the
// missing peek; a toast up to 2 s late is still caught. #31: the same toast in cao (caoFixOff) now fails C10 too.
test("T7: a Sessions click that toasts fails T7 on the toast check (late too); in cao it fails C10", async () => {
  for (const opts of [
    { peekFixOff: true, caoFixOff: true },
    { peekFixOff: true, caoFixOff: true, lateToast: true },
  ]) {
    const w = world(opts);
    const r = byId(await runCases(w.run, w.options));
    assert.deepEqual(
      r.T7.problems.slice(0, 1),
      ['after the Sessions click on cao-t7: 1 new toast shown (overlays ["toast"])'],
      JSON.stringify(opts),
    );
    assert.ok(fs.existsSync(path.join(w.options.shotDir, "T7-reveal.png")), "the shot shows the toast");
    t7Cleanup(w);
    assert.deepEqual(
      r.C10.problems.slice(0, 1),
      ['after the Sessions click on cao-alpha: 1 new toast shown (overlays ["toast"])'],
      JSON.stringify(opts),
    );
  }
});

test("T7: no peek after the Sessions click, a peek overlay.close leaves open, a toast after a panel click, each fail T7", async () => {
  const w = world({ noPeek: true });
  assert.deepEqual(byId(await runCases(w.run, w.options)).T7.problems.slice(0, 1), ["no peek after the Sessions click on cao-t7"]);
  t7Cleanup(w);
  const w2 = world({ peekStays: true });
  assert.match(byId(await runCases(w2.run, w2.options)).T7.problems.join("; "), /peek did not settle after overlay\.close.*"layout"/);
  const w3 = world({ panelToast: true });
  assert.match(byId(await runCases(w3.run, w3.options)).T7.problems.join("; "), /^after the panel clicks: 3 new toasts shown/);
  t7Cleanup(w3);
});

// Q114 B (run 2: the heading click right after the peek's close landed nowhere): a closing peek that still absorbs a
// click for 250 ms after status drops it passes T7, since every click after a close waits for two calm polls.
test("T7: a peek that absorbs clicks briefly after overlay.close still passes T7 (the settle wait before each click)", async () => {
  const w = world({ peekLingers: true });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T7.problems, []);
  assert.deepEqual(r.T8.problems, []);
  assert.equal(w.ui.folds["cao:cao-t7"], undefined);
  assert.equal(w.ui.rside.open, false);
  t7Cleanup(w);
});

test("T7: focus that never comes back after overlay.close fails T7 with the settle message and a screenshot", async () => {
  const w = world({ focusAway: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(
    r.T7.problems[0],
    /^peek did not settle after overlay\.close \(\d+ ms\): .*"focused_pane":"p9".*; screenshot .*T7-peek-settle\.png$/,
  );
  assert.ok(fs.existsSync(path.join(w.options.shotDir, "T7-peek-settle.png")));
  assert.deepEqual(
    w.moves.filter((m) => m[0] === AT.treeRowX),
    w.moves.filter((m) => m[0] === AT.treeRowX && m[1] !== AT.agents131.listTop + 11),
    "no heading click after a peek that never settled",
  );
  t7Cleanup(w);
});

test("T7: the finally closes a peek left open (a failed reveal) before it closes the panel and undoes the resize", async () => {
  const w = world({ noReveal: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T7.problems.join("; "), /tree-side\.scroll is for undefined/);
  const close = w.calls.findIndex((c) => c[2] === "overlay.close" && w.calls.indexOf(c) > w.calls.findIndex((d) => d.includes("--px")));
  const undo = w.calls.findIndex((c) => c.includes("--weight"));
  assert.ok(close !== -1 && close < undo, `overlay.close at ${close}, resize undone at ${undo}`);
  assert.equal(w.ui.peek, false);
  t7Cleanup(w);
});

// ---------- U7 (T8): compression in the real window ----------
// T8's finally on every outcome: the 120 px resize undone when it was made, everything T8 started killed, back to cao.
const t8Cleanup = (w, { resized }) => {
  const resizes = w.calls.filter((c) => c[2] === "layout.resize").slice(2, -2); // r2 U4: T18's two come last
  assert.deepEqual(
    resizes.map((c) => c.slice(5)),
    resized
      ? [
          ["--px", "120"],
          ["--weight", "3"],
        ]
      : [],
  );
  const kills = w.calls.filter((c) => c[2] === "terminal.kill").map((c) => c.at(-1));
  for (const a of ["t21", "t22", "t54", "cao-local/s6", "cao-local/s7"]) assert.ok(kills.includes(a), a);
  assert.deepEqual(w.ui.folds, {}, "T8 leaves no fold");
  assert.equal(w.ui.peek, false);
  assert.equal(w.ui.layout, "main", "C10, C3 and C4 still ran");
};

// The error checks are pinned: a toast after any one of T8's five clicks fails T8, named by that click.
test("T8: a toast after each of its clicks fails T8 naming the click (focus, fold, unfold, Sessions, the CAO line)", async () => {
  for (const [toastOn, where, resized] of [
    ["m8", "after the click on m8's line", false],
    ["fold", "after the fold click", false],
    ["unfold", "after the unfold click", false],
    ["sessions-cao-t8", "after the Sessions click on cao-t8", true],
    ["line-cao:cao-t8", "after the click on cao-t8 . supervisor", true],
  ]) {
    const w = world({ toastOn });
    const r = byId(await runCases(w.run, w.options));
    assert.match(r.T8.problems[0] ?? "", new RegExp(`^${where}: 1 new toast shown`), `${toastOn}: ${r.T8.problems.join("; ")}`);
    assert.equal(r.T7.status, "ok", toastOn);
    t8Cleanup(w, { resized });
  }
});

// U7 review (negative control 2026-12-21T13-59-49-082Z): T7's toast still showed at T8's start, so a start baseline of
// one toast hid the toast of T8's own Sessions click (Herdr's status gives toasts no identity). T8 now starts only
// once no toast shows, so the negative control's path fails T8 on the toast check too.
test("T8: the negative control's path (no peek, a toast) fails T8 on the toast check while T7's toast lingers", async () => {
  const w = world({ peekFixOff: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T7.problems[0] ?? "", /^after the Sessions click on cao-t7: 1 new toast shown/);
  assert.deepEqual(r.T8.problems.slice(0, 1), ['after the Sessions click on cao-t8: 1 new toast shown (overlays ["toast"])']);
  t8Cleanup(w, { resized: true });
});

test("T8: a toast that never clears before T8's first click fails T8 before any click", async () => {
  const w = world({ toastStays: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T8.problems[0] ?? "", /^a toast still shown before T8's first click after 15000 ms/);
  t8Cleanup(w, { resized: false });
});

test("T8: no merged line (compression off) fails T8 at its first check; the finally kills and switches back", async () => {
  const w = world({ noCompress: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(
    r.T8.problems.join("; "),
    /line repo:.*a8-a-rather-long-repository-name-for-the-middle-cut\/\.git is a heading, wanted merged-agent/,
  );
  assert.ok(!w.calls.some((c) => c[2] === "space.new" && c[3].includes('"name":"m8b"')), "no later step ran");
  t8Cleanup(w, { resized: false });
});

test("T8: a click on m8's merged line that focuses nothing fails T8 naming status agent (P6)", async () => {
  const w = world({ noFocus: true });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T8.problems.slice(0, 1), ["after the click on m8's line: status agent is null, wanted t21"]);
  t8Cleanup(w, { resized: false });
});

test("T8: a fold kept on the top heading (not the deepest, Q116 A) fails T8 at the split", async () => {
  const w = world({ foldTop: true });
  const r = byId(await runCases(w.run, w.options));
  const problems = r.T8.problems.join("; ");
  assert.match(problems, /heading repo:.*\/\.git is folded, wanted open/);
  assert.ok(fs.existsSync(path.join(w.options.shotDir, "T8-merged.png")));
  t8Cleanup(w, { resized: false });
});

// #46 (FR2.4): the Sessions click reveals without marking, so T8 passes with no mark; the reveal still fails it
test("T8: a Sessions click with no mark passes T8 (#46); one that reveals nothing fails it; the 120 px resize is undone", async () => {
  const w = world({ noMark: true });
  const r = byId(await runCases(w.run, w.options));
  assert.equal(r.T8.status, "ok", r.T8.problems.join("; "));
  assert.ok(fs.existsSync(path.join(w.options.shotDir, "T8-marked.png")), "the reveal shot is taken");
  t8Cleanup(w, { resized: true });
});

// ---------- U8 (T9): time in state in the real window ----------
// U10: T10 runs after T9 and kills its own four terminals (n10m, n10l, n10c, s10c); U12: T11 its two (n11, s11c); #46:
// T12 its four (n12m, n12c, n12l, s12c); #51: T14 its three (a14, b14, n14); #56: T15 its four (w15, a15, m15, d15); r2
// U2: T16 its three (k16a, k16b, s16c); r2 U3: T17 its 31 (29 stand-ins, the target and n17); r2 U4: T18 its three
// (s18, w18a, w18b); r2 U5: T19 its four (lp19b in its steps, lp19a, lp19c and Revision 1's s19c in its finally) last.
const T10_KILLS = 58;
// T9's finally on every outcome: its flag removed, n9, s9c and w9c killed, back to cao; C10, C3 and C4 still run.
const t9Cleanup = (w) => {
  assert.equal(fs.existsSync(path.join(w.run.root, "t9-flag")), false, "flag removed");
  const kills = w.calls.filter((c) => c[2] === "terminal.kill").map((c) => c.at(-1));
  assert.deepEqual(kills.slice(0, -T10_KILLS).slice(-3), ["t25", "cao-local/s8", "cao-local/s9"]);
  assert.equal(w.ui.layout, "main", "C10, C3 and C4 still ran");
};

test("T9: lines with no timeAt (U8 off) fail T9 at load, naming n9's line; the finally runs", async () => {
  const w = world({ noSeen: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T9.problems.join("; "), /dir:\|.*\/folders\/a9f has no time \(timeAt undefined\)/);
  t9Cleanup(w);
  assert.equal(r.C10.status, "ok");
});

test("T9: a worker that never sees its flag fails T9 with no time on w9c", async () => {
  const w = world({ flagIgnored: true });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T9.problems.slice(0, 1), ["cao-local/s9 has no time (timeAt null)"]);
  t9Cleanup(w);
});

test("T9: a timer stuck at 15 s fails T9 on tree-side.tick (Q126 B)", async () => {
  const w = world({ slowTick: true });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T9.problems.slice(0, 1), ["tree-side.tick is 15000, wanted 1000"]);
  t9Cleanup(w);
});

test("T9: the drawn text in the published lines (the negative control's path) fails T9 on the equal-lines read (R8.12)", async () => {
  const w = world({ timeText: true });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T9.problems.slice(0, 1), ["tree-side.lines changed in 3 s with no state change (R8.12)"]);
  assert.ok(fs.existsSync(path.join(w.options.shotDir, "T9-counting.png")));
  t9Cleanup(w);
});

test("T9: first-seen times kept over a mod restart fail T9 on w9c after the switch back (AC6.2.3)", async () => {
  const w = world({ seenKept: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T9.problems.join("; "), /^after the mod restart: cao-local\/s9 has timeAt \d+, wanted none/);
  t9Cleanup(w);
});

test("T9: a stand-in that cannot start fails T9 before tree is shown; the finally kills what started and removes the flag", async () => {
  const w = world();
  const inner = w.options.runIsoFn;
  w.options.runIsoFn = (run, cmd, args) => (args.includes("cao.window=w9c") ? { status: 1, stderr: "no core" } : inner(run, cmd, args));
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T9.problems.join("; "), /hc run.*no core/);
  const kills = w.calls.filter((c) => c[2] === "terminal.kill").map((c) => c.at(-1));
  assert.deepEqual(kills.slice(0, -T10_KILLS).slice(-2), ["t25", "cao-local/s8"], "n9 and s9c, started before the failure");
  assert.equal(fs.existsSync(path.join(w.run.root, "t9-flag")), false);
  assert.equal(r.C4.status, "ok");
});

test("C10: a click stamp in cao, or a row that selects nothing, fails C10", async () => {
  const w = world({ caoStamps: true });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.C10.problems, ["caowin.selection has at besides kind and name (a click stamp in cao)"]);
  const w2 = world({ clickNothing: true });
  const r2 = byId(await runCases(w2.run, w2.options));
  assert.match(r2.C10.problems.join("; "), /caowin\.selection is null, wanted cao-alpha/);
});

// #31 (FR4): in cao a Sessions click on the no-pane cao-alpha peeks; C10 passes only with no toast or error for 2 s, the
// peek shown, then closed (settled) before C3, and the selection; the later cases still pass.
test("C10 (#31): the fixed click peeks, C10 closes the peek before C3, and C3, T11, C4 pass", async () => {
  const w = world();
  const box = {};
  const down = w.fake.down;
  w.fake.down = async () => ((box.peekAtC3 = w.ui.peek), down());
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual([r.C10.status, r.C10.problems], ["ok", []]);
  assert.equal(box.peekAtC3, false, "no peek open when C3 starts");
  for (const id of ["C3", "T11", "C4"]) assert.equal(r[id].status, "ok", `${id}: ${r[id].problems.join("; ")}`);
  assert.equal(w.ui.selection.name, "cao-t18", "r2 U4: T18's Sessions click comes after C10's");
});

test("C10 (#31): upstream's toast in cao (at once or 1 s late) fails C10; no peek fails it too", async () => {
  for (const opts of [{ caoFixOff: true }, { caoFixOff: true, lateToast: true }]) {
    const w = world(opts);
    const r = byId(await runCases(w.run, w.options));
    assert.deepEqual(
      r.C10.problems,
      ['after the Sessions click on cao-alpha: 1 new toast shown (overlays ["toast"])'],
      JSON.stringify(opts),
    );
    assert.equal(r.T7.status, "ok", "tree keeps its peek");
  }
  const w = world({ caoNoPeek: true });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.C10.problems, ["no peek after the Sessions click on cao-alpha"]);
  assert.equal(r.C4.status, "ok");
});

// ---------- U12 (T11, T10's no-dim check): CAO failure states in the real window ----------

const T11_KEYS = { caoKey: "cao:cao-t11", normalAddress: "cao-local/t29", machineKey: "machine:cao-local" };
const t11Lines = (over = {}) => {
  const { cao = true, normal = false, machine = false } = over;
  const d = (on) => (on ? { dim: true } : {});
  return [
    { ...mh("cao-local", "machine:cao-local"), ...d(machine) },
    { ...mag(["a11"], 1, "cao-local/t29", ["dir:cao-local|/tmp/hs-x/folders/a11"]), ...d(normal) },
    { ...mag(["cao-t11", "supervisor"], 1, "cao-local/s11", ["cao:cao-t11"], { isCao: true }), ...d(cao) },
    { ...mhd(["cao-alpha"], 1, ["cao:cao-alpha"]), ...d(cao) },
    { ...ag("cao-local/a1", 2), isCao: true, ...d(cao) },
  ];
};

test("caoDimProblems (T11, Q143 A): every CAO line dimmed, the normal agent and the cao-local heading not; a missing line is named", () => {
  assert.deepEqual(caoDimProblems(t11Lines(), T11_KEYS), []);
  assert.deepEqual(caoDimProblems(t11Lines({ cao: false }), T11_KEYS), [
    "CAO line cao-t11 \u00b7 supervisor (cao:cao-t11) is not dimmed",
    "CAO line cao-alpha (cao:cao-alpha) is not dimmed",
    "CAO line x (agent:cao-local/a1) is not dimmed",
  ]);
  assert.deepEqual(caoDimProblems(t11Lines({ normal: true }), T11_KEYS), ["the normal agent cao-local/t29 is dimmed"]);
  assert.deepEqual(caoDimProblems(t11Lines({ machine: true }), T11_KEYS), ["machine:cao-local is dimmed"]);
  assert.deepEqual(caoDimProblems([], T11_KEYS), [
    "tree-side.lines has no line cao:cao-t11",
    "tree-side.lines has no line for cao-local/t29",
    "tree-side.lines has no line machine:cao-local",
  ]);
  assert.deepEqual(caoDimProblems(undefined, T11_KEYS).length, 3);
});

test("freshDownProblems (T11, Q146 B): unreachable true AND checkedAt after since; missing, equal, earlier or reachable fail", () => {
  const at = (cao) => ({ "caowin.cao": cao });
  assert.deepEqual(freshDownProblems(at({ auth: false, unreachable: true, checkedAt: 1001 }), 1000), []);
  assert.deepEqual(freshDownProblems(at({ auth: false, unreachable: true }), 1000), [
    "caowin.cao.checkedAt is null, wanted a time after T11's switch to tree at 1000 (only the tree copy writes it)",
  ]);
  for (const checkedAt of [1000, 999])
    assert.deepEqual(freshDownProblems(at({ unreachable: true, checkedAt }), 1000), [
      `caowin.cao.checkedAt ${checkedAt} is not after T11's switch to tree at 1000`,
    ]);
  assert.deepEqual(freshDownProblems(at({ unreachable: false, checkedAt: 2000 }), 1000), ["caowin.cao.unreachable is not true"]);
  assert.equal(freshDownProblems({}, 1000).length, 2);
});

test("noDimProblems (T10, Q146 B): no line with dim is none; each dimmed line is named by its key", () => {
  assert.deepEqual(noDimProblems(t11Lines({ cao: false })), []);
  assert.deepEqual(noDimProblems(t11Lines()), [
    "cao:cao-t11 has dim with the server up",
    "cao:cao-alpha has dim with the server up",
    "agent:cao-local/a1 has dim with the server up",
  ]);
  assert.deepEqual(noDimProblems(undefined), []);
});

// T11's calls: from its first space.new (n11) to its switch back to cao.
const t11Calls = (w) => {
  const from = w.calls.findIndex((c) => c[2] === "space.new" && c.some((a) => typeof a === "string" && a.includes(`"${T11.agent}"`)));
  const to = w.calls.findIndex((c, i) => i > from && c[2] === "layout.switch" && c.at(-1) === "cao");
  return w.calls.slice(from, to + 1);
};

test("T11 (U12, Q146 B): after C3, n11 on cao-local and cao-t11's s11c; since right before tree; fresh down and dims; killed, back to cao", async () => {
  const w = world();
  const now = w.options.now;
  w.options.now = () => (w.calls.push(["now"]), now());
  let downs = 0;
  const down = w.fake.down;
  w.fake.down = async () => (downs++, down());
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T11.problems, []);
  assert.equal(r.C3.status, "ok");
  assert.equal(
    downs,
    4,
    "T13 takes it down and back up (revision 1); C3 brings the server down; T11 calls down again (returns at once); T16 up, then down",
  );
  const calls = t11Calls(w);
  assert.deepEqual(calls[0], [
    "herdr-app",
    ...normalStandInArgs(T11.agent, "idle", path.join(w.run.root, "folders", T11.folder), { machine: "cao-local" }),
  ]);
  assert.deepEqual(calls[1], [
    "hc",
    ...standInArgs(T11.session, T11.supervisor, { labels: { "cao.profile": "supervisor", "cao.window": T11.supervisor } }),
  ]);
  const toTree = calls.findIndex((c) => c[2] === "layout.switch" && c.at(-1) === "tree");
  assert.deepEqual(calls[toTree - 1], ["now"], "since is read right before the switch to tree");
  assert.deepEqual(
    calls.filter((c) => c[2] === "terminal.kill").map((c) => c.at(-1)),
    ["cao-local/t29", "cao-local/s11"],
  );
  assert.equal(calls.at(-1).at(-1), "cao");
  assert.ok(fs.existsSync(path.join(w.options.shotDir, "T11-unreachable.png")));
  assert.equal(w.ui.layout, "main", "C4 ran after it");
});

// ---------- #45, #46, #47 (T12) ----------
// T12's calls: everything after T11's last kill (cao-local/s11)
// (#51: up to T14's first space, a14)
const t14Start = (w) => w.calls.findIndex((c) => c[2] === "space.new" && JSON.parse(c[3]).name === T14.a.agent);
// #56: T14's calls end where T15's first space starts (or at the end when T15 never starts one)
const t15Start = (w) => w.calls.findIndex((c) => c[2] === "space.new" && JSON.parse(c[3]).name === T15.moved);
const t14Calls = (w) => w.calls.slice(t14Start(w), t15Start(w) === -1 ? undefined : t15Start(w));
const t12Calls = (w) =>
  w.calls.slice(
    w.calls.findLastIndex((c) => c[2] === "terminal.kill" && c.at(-1) === "cao-local/s11") + 1,
    t14Start(w) === -1 ? undefined : t14Start(w),
  );

test("T12: m2 added, n12m, n12c, n12l and s12c; the focus moved by a click and two agent.focus; the bar pressed; killed, m2 removed, back to cao", async () => {
  const w = world();
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T12.problems, []);
  assert.equal(r.T11.status, "ok");
  assert.equal(r.C4.status, "ok", "C4 runs after it");
  const calls = t12Calls(w);
  const repos = path.join(w.run.root, "repos");
  assert.ok(
    calls.some(
      (c) =>
        c[2] === "space.new" &&
        c.at(-1) === normalStandInArgs(T12.onCao, "idle", path.join(repos, T12.caoRepo), { machine: "cao-local" }).at(-1),
    ),
  );
  assert.ok(calls.some((c) => c[2] === "space.new" && c.at(-1) === normalStandInArgs(T12.here, "idle", path.join(repos, T12.repo)).at(-1)));
  assert.deepEqual(
    calls.filter((c) => c[2] === "agent.focus").map((c) => c.at(-1)),
    ["cao-local/t31", "t32"],
    "the cao-local id form, then the bare local one",
  );
  assert.deepEqual(
    calls.filter((c) => c[2] === "terminal.kill").map((c) => c.at(-1)),
    ["m2/t30", "cao-local/t31", "t32", "cao-local/s12"],
  );
  assert.deepEqual(
    calls.filter((c) => c[0] === "swaymsg" && c.length === 2).map((c) => c[1]),
    ["floating enable, resize set width 1000 px height 1000 px, move position 0 0", "floating disable"],
  );
  assert.deepEqual(
    calls.filter((c) => c[2] === "layout.hide" || c[2] === "layout.show").map((c) => [c[2], c.at(-1)]),
    [
      ["layout.hide", "sidebar"],
      ["layout.show", "sidebar"],
    ],
  );
  const { flows, workflows } = AT.treeBar;
  assert.deepEqual(
    w.moves.filter((m) => m[1] === flows[1] && (m[0] === flows[0] || m[0] === workflows[0])),
    [flows, workflows, flows, flows, workflows, workflows, flows, flows],
    "T13: Schedules, Workflows (revision 1), Schedules again (the restart closed the panel); T12: Schedules, Workflows, Workflows; then Schedules with the sidebar hidden, and again to close",
  );
  assert.equal(w.ui.rside?.open === true, false, "panel closed");
  assert.ok(calls.some((c) => c[0] === "hc" && c.join(" ") === ["hc", ...secondMachineRemoveArgs()].join(" ")));
  assert.deepEqual(
    calls
      .filter((c) => c[2] === "layout.switch")
      .map((c) => c.at(-1))
      .slice(-2),
    ["tree", "cao"],
    "back to cao after its hidden-sidebar probe (#51: T14, then C4, follow)",
  );
  // R-03: T12-open, taken while Schedules' list is open (its selected fill seen by eye)
  for (const f of ["T12-machine.png", "T12-focus-click.png", "T12-focus-cao.png", "T12-open.png", "T12-narrow.png", "T12.png"])
    assert.ok(fs.existsSync(path.join(w.options.shotDir, f)), f);
  assert.ok(r.T12.notes.some((n) => n.startsWith("T12 peek (FR2.7): cao-local/s12 ")));
  assert.ok(r.T12.notes.includes("T12 hidden sidebar (R-07): Schedules opened the panel within 5 s"));
});

test("T12 (#45): a machine heading merged into its one chain (the negative control) fails T12 on machine:m2 before any click", async () => {
  const w = world({ machineMerged: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T12.problems.join("; "), /machine:m2 is a merged-agent line, wanted a heading alone on its line/);
  assert.deepEqual(
    t12Calls(w).filter((c) => c[2] === "agent.focus"),
    [],
  );
  assert.deepEqual(
    t12Calls(w)
      .filter((c) => c[2] === "terminal.kill")
      .map((c) => c.at(-1)),
    ["m2/t30", "cao-local/t31", "t32", "cao-local/s12"],
  );
  assert.equal(r.C4.status, "ok");
});

test("T12 (#46): no mark (the negative control) fails T12 after the click; a focus that never moves fails it after agent.focus", async () => {
  const w = world({ noMark: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T12.problems.join("; "), /^0 lines marked, wanted 1 \(m2\/t30\); clicked \(\d+, \d+\)/);
  const w2 = world({ noAgentFocus: true });
  const r2 = byId(await runCases(w2.run, w2.options));
  assert.deepEqual(r2.T12.problems, ["the marked line is m2/t30, wanted cao-local/t31", "after agent.focus cao-local/t31"]);
  // T12's switches end in cao (#51: T14, then C4, follow)
  assert.deepEqual(
    t12Calls(w2)
      .filter((c) => c[2] === "layout.switch")
      .map((c) => c.at(-1))
      .slice(-2),
    ["tree", "cao"],
  );
});

test("T12 (#47): with no list views (server down after C3) the bar presses still pass on the panel block and caowin.rside", async () => {
  const w = world({ noViews: true });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T12.problems, []);
  assert.match(r.T7.problems.join("; "), /caowin\.flowsView\.at is not a number/, "T7 still checks the views");
});

test("T12 (#47): bar buttons that do nothing fail T12 naming the point; the sidebar and window are put back", async () => {
  const w = world({ barStuck: true });
  const r = byId(await runCases(w.run, w.options));
  const [x, y] = AT.treeBar.flows;
  assert.match(
    r.T12.problems.join("; "),
    new RegExp(`the selected bar button is none, wanted flows.*clicked the bar's flows at \\(${x}, ${y}\\)`),
  );
  assert.equal(t12Calls(w).filter((c) => c[2] === "layout.hide").length, 0, "stopped before the sidebar probe");
  assert.equal(r.C4.status, "ok");
});

test("T11 (Q146 B): a tree copy that stamps only while the server answers fails T11 on checkedAt after its 30 s bound", async () => {
  const w = world({ stampOkOnly: true });
  let t11At = null;
  const inner = w.options.runIsoFn;
  w.options.runIsoFn = (run, cmd, args, o) => {
    if (args.includes(`cao.session=${T11.session}`)) t11At = w.options.now();
    return inner(run, cmd, args, o);
  };
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T11.problems.join("; "), /^caowin\.cao\.checkedAt is null, wanted a time after T11's switch to tree at \d+/);
  for (const id of IDS.filter((x) => x !== "T11")) assert.equal(r[id].status, "ok", id);
  assert.ok(w.options.now() - t11At >= T11_POLL_MS, "polled for its whole bound");
  assert.equal(t11Calls(w).at(-1).at(-1), "cao");
});

test("T11 (Q143 A): CAO lines that never dim (the negative control's path) fail T11 naming the line; T10 still passes", async () => {
  const w = world({ noDim: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T11.problems.join("; "), /CAO line cao-t11 \u00b7 supervisor \(cao:cao-t11\) is not dimmed/);
  assert.equal(r.T10.status, "ok");
  assert.equal(r.C4.status, "ok");
});

test("T10 (Q146 B): a dimmed line with the server up fails T10 naming it; T11 fails on the normal agent", async () => {
  const w = world({ dimAll: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T10.problems.join("; "), /machine:cao-local has dim with the server up/);
  assert.match(r.T11.problems.join("; "), /the normal agent cao-local\/t29 is dimmed/);
});

test("T11 (Q147 A): a CAO stand-in that cannot start fails T11 before tree is shown; n11 is killed, back to cao", async () => {
  const w = world();
  const inner = w.options.runIsoFn;
  w.options.runIsoFn = (run, cmd, args, o) =>
    args.includes(`cao.session=${T11.session}`) ? { status: 1, stdout: "", stderr: "no core" } : inner(run, cmd, args, o);
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T11.problems.join("; "), /hc run.*no core/);
  const calls = t11Calls(w);
  assert.equal(calls.filter((c) => c[2] === "layout.switch" && c.at(-1) === "tree").length, 0);
  assert.deepEqual(
    calls.filter((c) => c[2] === "terminal.kill").map((c) => c.at(-1)),
    ["cao-local/t29"],
  );
  assert.equal(r.C4.status, "ok");
});

test("T11 (Q147 A): a CAO stand-in that never shows in tree-side.lines fails T11 with the stop rule, before the down checks", async () => {
  const w = world();
  const inner = w.options.runIsoFn;
  // the stand-in starts (an address back) but carries no cao.session label, so tree-side never draws cao-t11
  w.options.runIsoFn = (run, cmd, args, o) =>
    args.includes(`cao.session=${T11.session}`)
      ? inner(
          run,
          cmd,
          args.map((a) => (a === `cao.session=${T11.session}` ? "cao.other=x" : a)),
          o,
        )
      : inner(run, cmd, args, o);
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T11.problems, [
    "tree-side.lines has no line cao:cao-t11",
    "T11 stop (Q147 A): the CAO stand-in did not show in tree-side.lines with the fake CAO server down; report to the supervisor, do not weaken T11",
  ]);
});

// T13 (#47 R-01, R-02): its calls from its sidebar hide (the run's first) to its switch back to cao (the second after it).
const t13Calls = (w) => {
  const from = w.calls.findIndex((c) => c[2] === "layout.hide");
  const caos = w.calls.flatMap((c, i) => (i > from && c[2] === "layout.switch" && c.at(-1) === "cao" ? [i] : []));
  return w.calls.slice(from, caos[1] + 1);
};
const t13Steps = (w) =>
  t13Calls(w)
    .filter((c) => c[0] === "restart" || ["layout.hide", "layout.show", "layout.switch"].includes(c[2]))
    .map((c) => (c[0] === "restart" ? "restart" : `${c[2]} ${c.at(-1)}`));
const barFlowsPresses = (w) => w.moves.filter((m) => m[0] === AT.treeBar.flows[0] && m[1] === AT.treeBar.flows[1]).length;

test("T13 (#47): the bar's Schedules with the sidebar hidden loads the list; shown again it stays; a Herdr restart closes it; back to cao", async () => {
  const w = world();
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T13.problems, []);
  assert.equal(r.C3.status, "ok", "C3 runs after it");
  assert.deepEqual(t13Steps(w), [
    "layout.hide sidebar",
    "layout.switch cao",
    "layout.switch tree",
    "layout.show sidebar",
    "restart",
    "layout.switch cao",
  ]);
  // the press's fetch, then (#48) the bar's poll of the added flow with no press, (revision 1) Schedules pressed again
  // after the Workflows retry, then the hand-over's one fetch
  assert.equal(w.fake.requests.filter((q) => q.method === "GET" && q.path === "/flows").length, 4);
  // T13's two Schedules presses, then T12's three
  assert.equal(barFlowsPresses(w), 5);
  for (const f of ["T13-refresh.png", "T13-wf-down.png", "T13-wf-retry.png", "T13-shown.png"])
    assert.ok(fs.existsSync(path.join(w.options.shotDir, f)), f);
});

// #48 (FR2.1): a bar that does not poll (before #48) never shows the added flow: T13 fails after 35 s with the sidebar
// still hidden, before it shows it; the finally removes the flow and switches back to cao.
test("T13 (#48): no bar poll fails T13 naming the added flow with no press; the finally removes it and switches back to cao", async () => {
  const w = world({ noBarPoll: true });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T13.problems, [`left sidebar hidden, no press, 35 s: caowin.flowsView has no row ${T13_FLOW}`]);
  assert.deepEqual(t13Steps(w), [
    "layout.hide sidebar",
    "layout.switch cao",
    "layout.switch tree",
    "layout.show sidebar",
    "layout.switch cao",
  ]);
  assert.deepEqual(w.ui.flowNames, ["daily"], "the finally removed the flow");
  assert.equal(r.C3.status, "ok");
});

// #48 (FR2.3): two pollers at the hand-over (two GET /flows in the 5 s after showing) fail T13 before the restart; a
// fake server call that fails fails T13 with its status.
test("T13 (#48): two GET /flows at the hand-over fail T13 before the restart; a failed call on the fake server fails it", async () => {
  const w = world({ doublePoll: true });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T13.problems, ["left sidebar shown again: 2 GET /flows in the 5 s after the sidebar was shown, wanted at most 1"]);
  assert.ok(!t13Calls(w).some((c) => c[0] === "restart"), "stopped before the restart");
  const f = world({ fakeCallFails: true });
  const rf = byId(await runCases(f.run, f.options));
  assert.deepEqual(rf.T13.problems, ["POST /flows on the fake CAO server answered 500"]);
});

// #48 revision 1 (FR2.1, FR2.2): a bar that never tries again after a failed load never shows the workflow added once
// the server was back: T13 fails after 70 s with the sidebar still hidden, naming t13-retry; the finally brings nothing
// up twice, removes the flow and the workflow, and switches back to cao; C3 still runs.
test("T13 (#48 revision 1): a bar that never retries fails T13 naming t13-retry with no press; the finally cleans up", async () => {
  const w = world({ noBarRetry: true });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T13.problems, [`left sidebar hidden, server back, no press, 70 s: caowin.workflowsView has no row ${T13_WORKFLOW}`]);
  assert.deepEqual(t13Steps(w), [
    "layout.hide sidebar",
    "layout.switch cao",
    "layout.switch tree",
    "layout.show sidebar",
    "layout.switch cao",
  ]);
  assert.ok(!w.fake.requests.some((q) => q.method === "GET" && q.path === "/workflows"), "no load of the list after the failure");
  assert.deepEqual(w.ui.workflowNames, [], "the finally removed the workflow");
  assert.deepEqual(w.ui.flowNames, ["daily"], "the finally removed the flow");
  assert.equal(w.ui.rside?.open === true, false, "the finally closed the Workflows list");
  assert.equal(r.C3.status, "ok");
});

// revision 1: a server that does not come down (the press's load succeeds) fails T13 on the Workflows view; the
// finally still brings the server up and switches back to cao.
test("T13 (#48 revision 1): a Workflows press whose load does not fail fails T13 on caowin.workflowsView.unreachable", async () => {
  const w = world();
  w.fake.down = async () => {};
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T13.problems, ["server down, the bar's Workflows pressed: caowin.workflowsView.unreachable is false, wanted true"]);
  assert.equal(t13Steps(w).at(-1), "layout.switch cao");
  assert.deepEqual(w.ui.workflowNames, [], "nothing added");
});

test("wfDownProblems and wfRetryProblems (#48 revision 1): unreachable wanted; the added row wanted", () => {
  assert.deepEqual(wfDownProblems({ "caowin.workflowsView": { rows: [], at: null, unreachable: true } }), []);
  assert.deepEqual(wfDownProblems({ "caowin.workflowsView": { rows: [], unreachable: false } }), [
    "caowin.workflowsView.unreachable is false, wanted true",
  ]);
  assert.deepEqual(wfDownProblems({}), ["caowin.workflowsView.unreachable is null, wanted true"]);
  assert.deepEqual(wfRetryProblems({ "caowin.workflowsView": { rows: [{ name: "a" }, { name: "x" }] } }, "x"), []);
  assert.deepEqual(wfRetryProblems({ "caowin.workflowsView": { rows: [{ name: "a" }] } }, "x"), ["caowin.workflowsView has no row x"]);
  assert.deepEqual(wfRetryProblems({}, "x"), ["caowin.workflowsView has no row x"]);
});

test("refreshProblems and handoverProblems (#48): the added row, and at most one GET /flows", () => {
  assert.deepEqual(refreshProblems({ "caowin.flowsView": { rows: [{ name: "daily" }, { name: "x" }] } }, "x"), []);
  assert.deepEqual(refreshProblems({ "caowin.flowsView": { rows: [{ name: "daily" }] } }, "x"), ["caowin.flowsView has no row x"]);
  assert.deepEqual(refreshProblems({}, "x"), ["caowin.flowsView has no row x"]);
  const get = { method: "GET", path: "/flows" };
  assert.deepEqual(handoverProblems([]), []);
  assert.deepEqual(handoverProblems([get, { method: "GET", path: "/workflows" }]), []);
  assert.deepEqual(handoverProblems([get, get]), ["2 GET /flows in the 5 s after the sidebar was shown, wanted at most 1"]);
});

// ---------- #51 (T14): the Sessions highlight follows the focus ----------

test("sessionsMarkProblems and foldedKeys (#51): the mark wanted; a changed selection or fold is named", () => {
  const lines = [{ key: "cao:x", folded: true }, { key: "a" }, { key: "b", folded: false }];
  assert.deepEqual(foldedKeys(lines), ["cao:x"]);
  assert.deepEqual(foldedKeys(null), []);
  const was = { selection: { kind: "session", name: "cao-alpha" }, folded: ["cao:x"] };
  const shared = { "caowin.sessionsMark": "cao-t14a", "caowin.selection": was.selection, "tree-side.lines": lines };
  assert.deepEqual(sessionsMarkProblems(shared, "cao-t14a", was), []);
  assert.deepEqual(sessionsMarkProblems({ ...shared, "caowin.sessionsMark": undefined }, null, was), [], "no key reads as null");
  assert.deepEqual(sessionsMarkProblems(shared, "cao-t14b", was), ['caowin.sessionsMark is "cao-t14a", wanted "cao-t14b"']);
  assert.deepEqual(sessionsMarkProblems({ ...shared, "caowin.selection": { kind: "session", name: "cao-t14a" } }, "cao-t14a", was), [
    'caowin.selection changed to {"kind":"session","name":"cao-t14a"}, was {"kind":"session","name":"cao-alpha"}',
  ]);
  assert.deepEqual(sessionsMarkProblems({ ...shared, "tree-side.lines": [] }, "cao-t14a", was), [
    'the folded lines changed to [], were ["cao:x"]',
  ]);
});

test("T14 (#51): a14 then b14 then n14 focused in tree: the mark follows (cao-t14a, cao-t14b, null), selection and folds kept; killed, back to cao", async () => {
  const w = world();
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T14.problems, []);
  assert.equal(r.C4.status, "ok", "C4 runs after it");
  const calls = t14Calls(w);
  const spaces = calls.filter((c) => c[2] === "space.new").map((c) => JSON.parse(c[3]));
  assert.deepEqual(
    spaces.map((s) => [s.name, s.machine ?? null]),
    [
      [T14.a.agent, "cao-local"],
      [T14.b.agent, "cao-local"],
      [T14.plain, null],
    ],
  );
  const [a, b, n] = w.started.slice(-14, -11).map((s) => s.address); // T15's four, T16's two, T17's two, T19's three after them
  assert.deepEqual(
    calls.filter((c) => c[0] === "hc" && c[1] === "label").map((c) => [c[2], c.find((x) => x.startsWith("cao.session="))]),
    [
      [a, `cao.session=${T14.a.session}`],
      [b, `cao.session=${T14.b.session}`],
    ],
  );
  assert.deepEqual(
    calls.filter((c) => c[2] === "agent.focus").map((c) => c.at(-1)),
    [a, b, n],
  );
  assert.deepEqual(
    calls.filter((c) => c[2] === "terminal.kill").map((c) => c.at(-1)),
    [a, b, n],
  );
  assert.deepEqual(
    calls.filter((c) => c[2] === "layout.switch").map((c) => c.at(-1)),
    ["tree", "cao"],
    "T14's own switches (T15 and C4 follow)",
  );
  assert.deepEqual(
    r.T14.notes.filter((x) => x.startsWith("T14 T14-")).map((x) => x.replace(/ within \d+ ms/, "")),
    [
      'T14 T14-focus-a: caowin.sessionsMark "cao-t14a" of agent.focus',
      'T14 T14-focus-b: caowin.sessionsMark "cao-t14b" of agent.focus',
      "T14 T14-focus-none: caowin.sessionsMark null of agent.focus",
    ],
  );
});

test("T14 (#51): a Sessions block that does not follow focus fails T14 on caowin.sessionsMark after 5 s; one that selects fails it on caowin.selection", async () => {
  const w = world({ noFollow: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T14.problems[0], /^after agent\.focus cao-local\/t\d+: caowin\.sessionsMark is null, wanted "cao-t14a"$/);
  assert.equal(w.ui.layout, "main", "the finally switched back to cao, then C4 ran");
  assert.ok(t14Calls(w).filter((c) => c[2] === "terminal.kill").length === 3, "the finally killed all three");
  const s = world({ focusSelects: true });
  const rs = byId(await runCases(s.run, s.options));
  assert.match(
    rs.T14.problems.join("; "),
    /after agent\.focus cao-local\/t\d+: caowin\.selection changed to \{"kind":"session","name":"cao-t14a"/,
  );
});

test("T13 (R-01): a bar press that fetches nothing fails T13 naming GET /flows, before the restart; the panel is closed and back to cao", async () => {
  const w = world({ noBarFetch: true });
  const r = byId(await runCases(w.run, w.options));
  const text = r.T13.problems.join("; ");
  assert.match(text, /no GET \/flows reached the fake CAO server after the bar's Schedules press/);
  assert.match(text, /caowin\.flowsView has 0 rows, wanted 1/);
  assert.match(text, /caowin\.flowsView\.at is 1, wanted a number >= /);
  assert.deepEqual(t13Steps(w), [
    "layout.hide sidebar",
    "layout.switch cao",
    "layout.switch tree",
    "layout.show sidebar",
    "layout.switch cao",
  ]);
  assert.equal(barFlowsPresses(w), 5, "T13's press and its finally's close, then T12's three");
  assert.ok(!text.includes("in the finally"));
  assert.equal(r.C3.status, "ok");
});

test("T13 (R-02): a panel that closes when the sidebar shows again fails T13; one still shown after the restart fails it", async () => {
  const w = world({ showCloses: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T13.problems.join("; "), /^left sidebar shown again: the selected bar button is none, wanted flows/);
  assert.ok(!t13Calls(w).some((c) => c[0] === "restart"), "stopped before the restart");
  const k = world({ restartKeeps: true });
  const rk = byId(await runCases(k.run, k.options));
  assert.match(rk.T13.problems.join("; "), /after the Herdr restart: the selected bar button is flows, wanted none/);
  assert.match(rk.T13.problems.join("; "), /after the Herdr restart: block cao-window-panel is shown, wanted hidden/);
  assert.equal(barFlowsPresses(k), 6, "T13's two Schedules presses, the finally closed the panel with its own button, T12's three");
  assert.equal(t13Steps(k).at(-1), "layout.switch cao");
});

test("T13: a restart that throws fails T13 with its reason; the finally closes the panel and switches back to cao", async () => {
  const w = world({ restartThrows: true });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T13.problems, ["herdr-app pid 501 did not end within 30 s"]);
  assert.deepEqual(t13Steps(w), [
    "layout.hide sidebar",
    "layout.switch cao",
    "layout.switch tree",
    "layout.show sidebar",
    "restart",
    "layout.switch cao",
  ]);
  assert.equal(barFlowsPresses(w), 6, "T13's two Schedules presses and its finally's close, then T12's three");
  assert.equal(r.C3.status, "ok");
  const none = world();
  delete none.options.restartWindow;
  const rn = byId(await runCases(none.run, none.options));
  assert.match(rn.T13.problems.join("; "), /no restartWindow/);
});

test("T13: a window that comes back elsewhere after the restart fails T13 naming both places", async () => {
  const w = world({ movedAfterRestart: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(
    r.T13.problems.join("; "),
    /the Herdr window moved after the restart: was \{"x":0,"y":0,"width":1600,"height":1000\}, now \{"x":40,/,
  );
});

// ---------- #56 (T15): tree places agents where they run ----------

test("T15 (#56): w15 typed `cd where/b` sits under b, d15 under worktree target-legal; all four killed, back to cao", async () => {
  const w = world();
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T15.problems, []);
  assert.equal(r.C4.status, "ok", "C4 runs after it");
  const calls = w.calls.slice(t15Start(w), t16Start(w)); // r2 U2: T16 runs after it
  const where = path.join(w.run.root, "folders", "where");
  const r15 = path.join(w.run.root, "repos", T15.repo);
  assert.deepEqual(
    calls.filter((c) => c[2] === "space.new").map((c) => JSON.parse(c[3]).name),
    [T15.moved, T15.stay, T15.main, T15.detached],
  );
  const moved = w.started.find((a) => a.name === T15.moved).address;
  assert.deepEqual(
    calls.filter((c) => c[0] === "hc" && c[1] === "send"),
    [["hc", "send", moved, `cd ${where}/b && exec sh -c "printf '\\033]7501;state=%s:app=stand-in\\007' idle; exec sleep 3600"`]],
  );
  assert.deepEqual(w.gitCalls.at(-1), [["worktree", "add", "--detach", path.join(w.run.root, "repos", T15.detach)], r15]);
  assert.equal(calls.filter((c) => c[2] === "terminal.kill").length, 4);
  assert.ok(fs.existsSync(path.join(w.options.shotDir, "T15-tree.png")));
});

test("T15 (#56): a tree that reads no panes() (the bug) fails T15 on folder b; a lost `cd` fails it too; the finally runs", async () => {
  for (const opts of [{ noPanes: true }, { sendLost: true }]) {
    const w = world(opts);
    const r = byId(await runCases(w.run, w.options));
    assert.equal(r.T15.status, "fail", JSON.stringify(opts));
    // both agents in where/a: where's one child a merges with it, so there is no where heading with a line b
    assert.match(r.T15.problems.join("; "), /no folder heading where|folder where has no line b/);
    assert.equal(w.calls.slice(t15Start(w), t16Start(w)).filter((c) => c[2] === "terminal.kill").length, 4, "the finally killed all four");
    assert.equal(w.ui.layout, "main", "back to cao, then C4");
  }
});

// ---------- r2 U2 (T16): the keys of tree and cao ----------

test("chordArgs: each modifier held, the key, the modifiers let go in reverse; a bare key is just -k", () => {
  assert.deepEqual(chordArgs("ctrl-shift-s"), ["-M", "ctrl", "-M", "shift", "-k", "s", "-m", "shift", "-m", "ctrl"]);
  assert.deepEqual(chordArgs("alt-n"), ["-M", "alt", "-k", "n", "-m", "alt"]);
  assert.deepEqual(chordArgs("Escape"), ["-k", "Escape"]);
  // r2 U5: Herdr's backtick is the keysym grave (key-probe 2026-12-26)
  assert.deepEqual(chordArgs(LAST_PANE), ["-M", "alt", "-k", "grave", "-m", "alt"]);
});

test("headsOf, nextHead: the heads of tree-side.tops in order; alt-n / alt-p wrap; no head is first or last; none is null", () => {
  const tops = [
    { address: "a", top: "a" },
    { address: "a1", top: "a" },
    { address: "b", top: "b" },
    { address: "c", top: "c" },
  ];
  assert.deepEqual(headsOf(tops), ["a", "b", "c"]);
  assert.deepEqual(headsOf("x"), []);
  assert.deepEqual(headsOf([null, { address: 1, top: 1 }]), []);
  assert.equal(nextHead(tops, "a", 1), "b");
  assert.equal(nextHead(tops, "c", 1), "a", "wraps");
  assert.equal(nextHead(tops, "a", -1), "c", "wraps back");
  assert.equal(nextHead(tops, "zz", 1), "a");
  assert.equal(nextHead(tops, "zz", -1), "c");
  assert.equal(nextHead([], "a", 1), null);
  // the smoke-side copy agrees with lib/tree.js topStep on a focused head
  for (const at of ["a", "b", "c"])
    for (const dir of [1, -1]) assert.equal(nextHead(tops, at, dir), topStep(tops, at, dir, ["a", "a1", "b", "c"]).terminal);
});

test("topsProblems: every address a head of tree-side.tops; a worker, a missing one or a bad list is named", () => {
  const tops = [
    { address: "a", top: "a" },
    { address: "w", top: "a" },
  ];
  assert.deepEqual(topsProblems(tops, ["a"]), []);
  assert.deepEqual(topsProblems(tops, ["a", "w", "z"]), ["tree-side.tops has no head w", "tree-side.tops has no head z"]);
  assert.deepEqual(topsProblems(undefined, ["a"]), ["tree-side.tops is not a list"]);
});

test("dialogCount: the cao-window-panel overlays, as ids or records; anything else is none", () => {
  assert.equal(dialogCount(["frame-welcome", "cao-window-panel"]), 1);
  assert.equal(dialogCount([{ id: "cao-window-panel" }, "cao-window-panel", "layout"]), 2);
  assert.equal(dialogCount(undefined), 0);
});

const t16Start = (w) => w.calls.findIndex((c) => c[2] === "space.new" && JSON.parse(c[3]).name === T16.first);
// T16 runs last; only C4's switch to main comes after it
// r2 U3: T16's calls end where T17's first stand-in starts (or at the end when T17 never starts one)
const t16Calls = (w) => w.calls.slice(t16Start(w), t17Start(w) === -1 ? undefined : t17Start(w));
const chords = (calls) =>
  calls
    .filter((c) => c[0] === "wtype" && c.includes("-M"))
    .map((c) => {
      const a = c.slice(3);
      return [...a.filter((x, i) => a[i - 1] === "-M"), a[a.indexOf("-k") + 1]].join("-");
    });

test("T16 (r2 U2): ctrl-shift-a, alt-n round the heads incl. from inside s16c's peek, alt-p, sidebar hidden, S/H/U in tree and cao", async () => {
  const w = world();
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T16.problems, []);
  assert.equal(r.C4.status, "ok", "C4 runs after it");
  assert.equal(w.fake.downed, true, "T16 brought the server up for itself and took it down again");
  const calls = t16Calls(w);
  assert.deepEqual(
    calls.filter((c) => c[2] === "space.new").map((c) => JSON.parse(c[3]).name),
    [T16.first, T16.second],
  );
  assert.ok(
    calls.some((c) => c[0] === "hc" && c.includes(`cao.session=${T16.session}`)),
    "s16c started",
  );
  const pressed = chords(calls);
  assert.equal(pressed[0], "ctrl-shift-a", "main -> tree first");
  assert.ok(pressed.filter((k) => k === "alt-n").length >= 4, "round three or more heads, alt-n back, hidden");
  for (const k of ["alt-p", "ctrl-shift-s", "ctrl-shift-h", "ctrl-shift-u"]) assert.ok(pressed.includes(k), k);
  assert.ok(!pressed.includes("alt-shift-n"), "r2 U5 (FR4.2): alt-shift-n is gone");
  assert.deepEqual(
    pressed.slice(-5),
    ["ctrl-shift-s", "ctrl-shift-h", "ctrl-shift-u", "ctrl-shift-u", "ctrl-shift-a"],
    "cao S/H/U, then main",
  );
  assert.ok(
    r.T16.notes.some((n) => n.startsWith("T16 (Q1): alt-n pressed inside the open peek of cao-local/")),
    r.T16.notes.join("\n"),
  );
  assert.deepEqual(
    calls.filter((c) => c[2] === "layout.hide" || c[2] === "layout.show").map((c) => c[2]),
    ["layout.hide", "layout.show"],
  );
  assert.equal(calls.filter((c) => c[2] === "terminal.kill").length, 3, "the finally killed all three");
  for (const f of [
    "T16-peek",
    "T16-from-peek",
    "T16-hidden-alt-n",
    "T16-tree-hidden-new",
    "T16-tree-new",
    "T16-tree-schedules",
    "T16-cao-new",
    "T16-cao-schedules",
  ])
    assert.ok(fs.existsSync(path.join(w.options.shotDir, `${f}.png`)), f);
});

test("T16 (supervisor Q1): alt-n that does nothing inside an open peek fails T16 naming the peek; the finally closes it", async () => {
  const w = world({ peekNoStep: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T16.problems.join("; "), /^alt-n from cao-local\/\S+ inside its open peek: the marked line is cao-local\/\S+, wanted /);
  assert.equal(w.ui.peek, false, "closed by the finally");
  assert.equal(t16Calls(w).filter((c) => c[2] === "terminal.kill").length, 3);
  assert.equal(r.C4.status, "ok");
});

test("T16 (smoke run 2): a mod that leaves the peek open over agent.focus fails T16 at the next alt-n", async () => {
  const w = world({ peekLeftOpen: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T16.problems.join("; "), /^alt-n from \S+ inside its open peek: status agent is \S+, wanted \S+/);
  assert.equal(w.ui.peek, false, "closed by the finally");
});

test("T16 (D3): keys acted on by two side copies (alt-n steps two heads) fail T16; unbound keys fail it at ctrl-shift-a", async () => {
  const w = world({ bothCopies: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T16.problems.join("; "), /^alt-n from \S+: status agent is \S+, wanted \S+$/);
  const u = world({ keysUnbound: true });
  const ru = byId(await runCases(u.run, u.options));
  assert.deepEqual(ru.T16.problems.slice(0, 1), ["main, after ctrl-shift-a: layout is main, wanted tree"]);
  assert.equal(u.ui.layout, "main", "back to cao, then C4");
});

// ---------- r2 U3 (T17): the highlighted Sessions row comes into view in tree ----------

test("sessionsScrollProblems (T17, D10): the probe's name and count wanted; a missing probe is null and 0", () => {
  const shared = { "caowin.sessionsScroll": { name: "cao-t17-30", index: 31, n: 2 } };
  assert.deepEqual(sessionsScrollProblems(shared, { name: "cao-t17-30", n: 2 }), []);
  assert.deepEqual(sessionsScrollProblems(shared, { name: "cao-t17-30", n: 1 }), ["caowin.sessionsScroll.n is 2, wanted 1"]);
  assert.deepEqual(sessionsScrollProblems(shared, { name: "x", n: 2 }), ['caowin.sessionsScroll.name is "cao-t17-30", wanted "x"']);
  assert.deepEqual(sessionsScrollProblems({}, { name: null, n: 0 }), []);
  assert.deepEqual(sessionsScrollProblems({}, { name: "cao-t17-30", n: 1 }), [
    'caowin.sessionsScroll.name is null, wanted "cao-t17-30"',
    "caowin.sessionsScroll.n is 0, wanted 1",
  ]);
});

test("t17Ids (T17): t17-01 to t17-30, zero-padded so names sort as started", () => {
  const ids = t17Ids();
  assert.equal(ids.length, T17.count);
  assert.deepEqual([ids[0], ids[28], ids.at(-1)], ["t17-01", "t17-29", "t17-30"]);
});

// T17's calls: from its first stand-in to the end of the run (C4's switch to main is the last).
const t17Start = (w) => w.calls.findIndex((c) => c[0] === "hc" && c.includes("cao.session=cao-t17-01"));
// r2 U4: T18 starts right after T17 and before C4; C4's switch is kept as the last of T17's (T18's own cut out)
const t18Start = (w) => w.calls.findIndex((c) => c[0] === "hc" && c.includes("cao.session=cao-t18"));
const t18End = (w) => w.calls.findLastIndex((c) => c[2] === "layout.switch" && c.at(-1) === "cao");
const t17Calls = (w) => {
  const from = t18Start(w);
  return from === -1 ? w.calls.slice(t17Start(w)) : [...w.calls.slice(t17Start(w), from), ...w.calls.slice(t18End(w) + 1)];
};

test("T17 (r2 U3): 29 no-pane stand-ins, the target pane last and n17; focus scrolls once, a hold and A-plain-A do not; killed, back to cao", async () => {
  const w = world();
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T17.problems, []);
  assert.equal(r.C4.status, "ok", "C4 runs after it");
  const calls = t17Calls(w);
  const ids = t17Ids();
  assert.deepEqual(
    calls.filter((c) => c[0] === "hc" && c[1] === "run"),
    ids.slice(0, -1).map((id) => ["hc", ...standInArgs(`cao-${id}`, id)]),
  );
  const spaces = calls.filter((c) => c[2] === "space.new").map((c) => JSON.parse(c[3]));
  assert.deepEqual(
    spaces.map((s) => [s.name, s.machine ?? null]),
    [
      [ids.at(-1), "cao-local"],
      [T17.plain, null],
    ],
  );
  const [target, plain] = w.started.slice(-5, -3).map((s) => s.address); // r2 U5: T19's three start after them
  assert.deepEqual(
    calls.filter((c) => c[0] === "hc" && c[1] === "label").map((c) => [c[2], c.find((x) => x.startsWith("cao.session="))]),
    [[target, `cao.session=cao-${ids.at(-1)}`]],
  );
  assert.deepEqual(
    calls.filter((c) => c[2] === "agent.focus").map((c) => c.at(-1)),
    [target, plain, target],
  );
  const kills = calls.filter((c) => c[2] === "terminal.kill").map((c) => c.at(-1));
  assert.equal(kills.length, 31, "every stand-in, the target and n17");
  assert.deepEqual(kills.slice(-2), [target, plain]);
  assert.deepEqual(
    calls.filter((c) => c[2] === "layout.switch").map((c) => c.at(-1)),
    ["tree", "cao", "main"],
    "T17's own switches, then C4's",
  );
  // the last of 34 rows: this world's 4 earlier CAO sessions still listed, the 29 stand-ins, then the target
  assert.deepEqual(w.ui.sessionsScroll, {
    name: `cao-${ids.at(-1)}`,
    index: 33,
    n: w.ui.sessionsScroll.n,
    y: 1095,
    view: 300,
    content: 1132,
  });
  assert.deepEqual(
    r.T17.notes.map((x) => x.replace(/n \d+ -> \d+/, "n N")),
    [`T17: caowin.sessionsScroll named cao-${ids.at(-1)} at index 33 (n N), view 1095-1395 of 1132`],
  );
  assert.ok(fs.existsSync(path.join(w.options.shotDir, "T17.png")));
});

test("T17 (r2 U3): a list scrolled on every render fails T17 3 s later; one never scrolled fails it after agent.focus; the finally runs", async () => {
  const w = world({ scrollEachRender: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T17.problems.join("; "), /^3 s later: caowin\.sessionsScroll\.n is \d+, wanted \d+$/);
  assert.equal(t17Calls(w).filter((c) => c[2] === "terminal.kill").length, 31, "the finally killed everything");
  assert.equal(w.ui.layout, "main", "back to cao, then C4");
  const n = world({ noScroll: true });
  const rn = byId(await runCases(n.run, n.options));
  assert.match(rn.T17.problems[0], /^after agent\.focus cao-local\/t\d+: caowin\.sessionsScroll\.name is null, wanted "cao-t17-30"$/);
});

test("T17 (r2 U5): a list asked to scroll that stays at the top fails T17 after agent.focus; the finally runs", async () => {
  const w = world({ scrollStays: true });
  const r = byId(await runCases(w.run, w.options));
  assert.equal(r.T17.problems.length, 1);
  assert.match(
    r.T17.problems[0],
    /^after agent\.focus cao-local\/t\d+: Sessions row 33 at 1095-1126 is outside the view 0-300 \(content 1132\)$/,
  );
  const g = world({ listGrows: true });
  const rg = byId(await runCases(g.run, g.options));
  assert.match(
    rg.T17.problems.join("; "),
    /^after agent\.focus cao-local\/t\d+: the Sessions list does not scroll: its view 1132 is its whole content 1132, so its parent cuts it$/,
  );
  assert.equal(t17Calls(w).filter((c) => c[2] === "terminal.kill").length, 31, "the finally killed everything");
  assert.equal(w.ui.layout, "main", "back to cao, then C4");
});

test("sessionsInViewProblems (r2 U5): the row inside the view; outside above or below; no place yet", () => {
  const at = (y) => ({ "caowin.sessionsScroll": { name: "a", index: 3, n: 1, y, view: 100, content: 400 } });
  assert.deepEqual(sessionsInViewProblems(at(105)), []);
  assert.deepEqual(sessionsInViewProblems(at(106)), ["Sessions row 3 at 105-136 is outside the view 106-206 (content 400)"]);
  assert.deepEqual(sessionsInViewProblems(at(36)), []);
  assert.deepEqual(sessionsInViewProblems(at(35)), ["Sessions row 3 at 105-136 is outside the view 35-135 (content 400)"]);
  assert.deepEqual(sessionsInViewProblems({ "caowin.sessionsScroll": { name: "a", index: 3, n: 1 } }), [
    "caowin.sessionsScroll has no place (y, view, content) yet",
  ]);
  assert.deepEqual(sessionsInViewProblems({}), ["caowin.sessionsScroll has no place (y, view, content) yet"]);
  const whole = { "caowin.sessionsScroll": { name: "a", index: 33, n: 1, y: 0, view: 1132, content: 1132 } };
  assert.deepEqual(sessionsInViewProblems(whole), []);
  assert.deepEqual(sessionsInViewProblems(whole, { overflows: true }), [
    "the Sessions list does not scroll: its view 1132 is its whole content 1132, so its parent cuts it",
  ]);
});

// ---------- r2 U4 (T18): fold a supervisor's workers (#58) ----------
test("supervisorFoldProblems: the fold key and state, shown and hidden agents, the mark; no line at all", () => {
  const key = "cao:cao-t18";
  const lines = [
    { key, fold: { key: "team:cao-t18", folded: true }, marked: true, target: { address: "a/s" } },
    { key: "x", target: { address: "a/b" } },
  ];
  const base = { key, fold: "team:cao-t18" };
  assert.deepEqual(supervisorFoldProblems(lines, { ...base, folded: true, shown: ["a/s", "a/b"], hidden: ["a/w"], marked: true }), []);
  assert.deepEqual(supervisorFoldProblems(lines, { ...base, folded: false, shown: ["a/w"], hidden: ["a/b"], marked: false }), [
    "cao:cao-t18 is folded, wanted open",
    "tree-side.lines has no line for a/w",
    "a/b is shown while cao:cao-t18 is folded",
    "cao:cao-t18 is marked",
  ]);
  assert.deepEqual(supervisorFoldProblems([{ key }], { ...base, folded: false }), [
    "cao:cao-t18 has fold null, wanted the key team:cao-t18",
  ]);
  assert.deepEqual(supervisorFoldProblems(null, base), ["tree-side.lines has no line cao:cao-t18"]);
});

test("T18 (r2 U4): s18, w18a and w18b started; the mark folds (w18b blocked stays), the name peeks; killed, open, back to cao", async () => {
  const w = world();
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T18.problems, []);
  assert.equal(r.C4.status, "ok", "C4 runs after it");
  assert.deepEqual(
    w.calls
      .filter((c) => c[2] === "terminal.kill")
      .slice(-7, -4)
      .map((c) => c.at(-1)),
    ["cao-local/s43", "cao-local/s44", "cao-local/s45"], // s18, w18a, w18b: this world's stand-in addresses (T19's four after)
  );
  assert.deepEqual(w.ui.folds, {}, "T18 leaves its fold open");
  assert.equal(w.ui.peek, false);
  for (const f of ["T18-open.png", "T18-folded.png"]) assert.ok(fs.existsSync(path.join(w.options.shotDir, f)), f);
});

test("T18 (r2 U4): a mark that folds nothing fails T18 naming the click; one whose click reaches the row fails on the peek", async () => {
  const n = world({ markNoFold: true });
  const rn = byId(await runCases(n.run, n.options));
  assert.match(rn.T18.problems.join("; "), /cao:cao-t18 is open, wanted folded/);
  assert.match(rn.T18.problems.join("; "), /clicked the mark at \(40, \d+\)/);
  assert.equal(n.ui.layout, "main", "back to cao, then C4");
  const t = world({ markClickThrough: true });
  const rt = byId(await runCases(t.run, t.options));
  assert.match(rt.T18.problems.join("; "), /a click on the fold mark also peeked s18/);
  assert.deepEqual(t.ui.folds, {}, "the finally opens the fold again");
  assert.equal(t.ui.peek, false, "the finally closes the peek");
});

test("T18 (r2 U4): a Sessions click that leaves the fold folded fails T18 after the second click", async () => {
  const w = world({ revealKeepsFold: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T18.problems.join("; "), /cao:cao-t18 is folded, wanted open/);
  assert.deepEqual(w.ui.folds, {}, "the finally opens the fold again");
});

// review-01 Major: the name is clicked while the team is folded, and the mark opens it again in a good run
test("T18 (r2 U4): a name click that opens a folded team fails T18 on the click on the name; three mark clicks in a good run", async () => {
  const w = world({ nameUnfolds: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T18.problems.join("; "), /after the click on the name: cao:cao-t18 is open, wanted folded/);
  assert.equal(w.ui.peek, false);
  const g = world();
  await runCases(g.run, g.options);
  assert.equal(g.moves.filter((m) => m[0] === AT.treeFoldX).length, 3, "fold, fold again, open");
});

test("T18 (r2 U5): a mark whose click area is only its text fails T18 on the click near the row's top edge", async () => {
  const w = world({ markTextHigh: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T18.problems.join("; "), /cao:cao-t18 is open, wanted folded; after folding again \(clicked the mark at \(40, \d+\)\)/);
  assert.equal(w.ui.layout, "main", "back to cao, then C4");
  const g = world();
  await runCases(g.run, g.options);
  const ys = g.moves.filter((m) => m[0] === AT.treeFoldX).map((m) => m[1]);
  assert.deepEqual([ys[1] - ys[0], ys[2] - ys[0]], [-AT.treeFoldEdge, AT.treeFoldEdge], "centre, top edge, bottom edge");
});

// ---------- r2 U5 (T19, T20): the last pane on Alt + backtick; ctrl-shift-m tree -> focus and back ----------

test("lastPaneProblems (T19): the mark on the wanted screen only; a backtick on any screen is named", () => {
  assert.deepEqual(lastPaneProblems({ t1: "a", t2: "b" }, "t2", "b"), []);
  assert.deepEqual(lastPaneProblems({ t1: "a", t2: "b" }, "t1", "b"), ["b reached t2, wanted only t1", "b did not reach t1"]);
  assert.deepEqual(lastPaneProblems({ t1: "a^[`", t2: "" }, "t1", "a"), ['a backtick reached t1: "a^[`"']);
  assert.deepEqual(lastPaneProblems({}, "t1", "a"), ["a did not reach t1"]);
  // Revision 1: want null (the dialog keeps the keys): the mark on no screen
  assert.deepEqual(lastPaneProblems({ t1: "a", t2: "" }, null, "b"), []);
  assert.deepEqual(lastPaneProblems({ t1: "ab", t2: "" }, null, "b"), ["b reached t1, wanted on no screen"]);
});

// T19's calls: from its first cat -v space to its finally's layout.toggle, then its switch to cao; T20's after that
const t19Start = (w) => w.calls.findIndex((c) => c[2] === "space.new" && JSON.parse(c[3]).name === T19.a);
const t20Start = (w) => {
  const toggled = w.calls.findLastIndex((x) => x[2] === "layout.toggle");
  return w.calls.findIndex((c, i) => i > toggled && c[2] === "layout.switch") + 1;
};
const switchesFrom = (calls) => calls.filter((c) => c[2] === "layout.switch").map((c) => c.at(-1));

test("T19 (r2 U5): in tree (sidebar hidden) B -> A -> B, C with B closed -> A -> C, a tree move, a peek -> A, focus, then cao", async () => {
  const w = world();
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T19.problems, []);
  assert.equal(r.T20.status, "ok");
  assert.equal(r.C4.status, "ok", "C4 runs after them");
  const calls = w.calls.slice(t19Start(w));
  const spaces = calls.filter((c) => c[2] === "space.new").map((c) => JSON.parse(c[3]));
  assert.deepEqual(
    spaces.map((s) => [s.name, s.argv]),
    [T19.a, T19.b, T19.c].map((n) => [n, ["cat", "-v"]]),
    "each its own space",
  );
  const [a, b, c] = w.started.slice(-3);
  assert.equal(chords(calls).filter((k) => k === "alt-grave").length, 8, "two, two after the close, the peek, the dialog, focus, cao");
  assert.deepEqual(
    chords(w.calls.slice(t19Start(w), t20Start(w))).filter((k) => k !== "alt-grave"),
    ["ctrl-shift-s"],
    "Revision 1: the New session dialog opened once, in tree",
  );
  assert.equal(w.ui.form, null, "the dialog closed again");
  const sup = w.caoRun.find((t) => t.labels["cao.session"] === T19.session);
  assert.deepEqual(
    calls.filter((x) => x[0] === "hc" && x.includes(`cao.session=${T19.session}`)),
    [["hc", ...standInArgs(T19.session, T19.supervisor, { labels: { "cao.profile": "supervisor", "cao.window": T19.supervisor } })]],
  );
  assert.deepEqual(
    calls.filter((x) => x[2] === "terminal.peek").map((x) => x.at(-1)),
    [sup.address],
    "Revision 1: the supervisor peeked once",
  );
  assert.deepEqual(
    calls.filter((x) => x[2] === "pane.focus").map((x) => x.at(-1)),
    [a.address, b.address, c.address, a.address],
  );
  assert.deepEqual(
    calls.filter((x) => x[2] === "terminal.kill").map((x) => x.at(-1)),
    [b.address, a.address, c.address, sup.address],
    "B closed in the steps, A, C and the supervisor by the finally",
  );
  assert.equal(calls.filter((x) => x[2] === "layout.toggle").length, 2, "hidden, shown again by the finally");
  assert.equal(w.ui.sidebarHidden, false);
  assert.deepEqual(switchesFrom(w.calls.slice(t19Start(w), t20Start(w))), ["tree", "focus", "cao", "tree", "cao"]);
  // one letter per step: A gets a (focus), c (key), f (key, B skipped), h (tree move), i (key in the peek), l (cao);
  // C e, g, k (focus); j (the key in the dialog) and the peeked supervisor: no screen
  assert.deepEqual([a.screen, b.screen, c.screen, sup.screen ?? ""], ["acfhil", "bd", "egk", ""]);
  assert.equal(w.ui.peek, false, "the key closed the peek");
  assert.deepEqual(w.ui.lastPane.slice(0, 3), [a.address, c.address, b.address], "the list keeps the closed B");
  for (const f of ["T19-tree", "T19-focus"]) assert.ok(fs.existsSync(path.join(w.options.shotDir, `${f}.png`)), f);
});

test("T19: a press that reaches the program fails at the first press; unbound keys fail it there too", async () => {
  const w = world({ backtickTyped: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T19.problems[0], /^alt-` from \S+: a backtick reached \S+: /);
  assert.equal(w.ui.layout, "main", "back to cao, then C4");
  const u = world({ keysUnbound: true });
  const ru = byId(await runCases(u.run, u.options));
  assert.match(ru.T19.problems[0], /^alt-` from (\S+): c reached \1, wanted only \S+$/);
});

test("T19: a key that does not skip a closed pane fails after the close; a recorder in the sidebar fails with it hidden", async () => {
  const w = world({ noSkip: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T19.problems[0], /^alt-` from \S+, \S+ closed: f reached \S+, wanted only \S+$/);
  const s = world({ sidebarRecorder: true });
  const rs = byId(await runCases(s.run, s.options));
  assert.match(rs.T19.problems[0], /^alt-` from \S+: c reached \S+, wanted only \S+$/);
  assert.equal(s.ui.sidebarHidden, false, "shown again by the finally");
});

test("T19 (Revision 1): the key in a peek going to the pane before A, or a peek left open, fails at the peek step", async () => {
  const w = world({ afterFirst: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T19.problems[0], /^alt-` from (\S+) inside the peek of \S+: i reached \S+, wanted only \1$/);
  assert.ok(
    r.T19.notes.some((n) => n.startsWith("T19 peek: herdr-app status {")),
    "the status and hc read noted",
  );
  assert.equal(w.ui.peek, false);
  const k = world({ paneFocusKeepsPeek: true });
  const rk = byId(await runCases(k.run, k.options));
  assert.match(rk.T19.problems[0], /^alt-` from (\S+) inside the peek of (\S+): i reached \2, wanted only \1$/);
  assert.match(rk.T19.problems.join("; "), /inside the peek of \S+: the peek is still open/);
  assert.equal(k.ui.peek, false, "the finally closes it");
  assert.equal(rk.C4.status, "ok");
});

test("T19 (FR3.6): a list kept per layout fails the press in focus after a move made in tree", async () => {
  const w = world({ localList: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T19.problems[0], /^focus, alt-` from \S+: k reached \S+, wanted only \S+$/);
});

test("T19 (Revision 1): with the New session dialog open, a key that moves the focus or closes the dialog fails", async () => {
  const dialogStep = /^alt-` from (\S+) with the New session dialog open: /;
  const w = world({ dialogIgnored: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T19.problems[0], dialogStep);
  assert.match(r.T19.problems.join("; "), /dialog open: j reached \S+, wanted on no screen/, "the focus moved under the dialog");
  assert.equal(w.ui.form, null, "the finally closes the dialog");
  assert.equal(r.C4.status, "ok");
  const k = world({ dialogCloses: true });
  const rk = byId(await runCases(k.run, k.options));
  assert.match(rk.T19.problems[0], new RegExp(`${dialogStep.source}the dialog is no longer open$`));
  assert.equal(rk.C4.status, "ok");
});

test("T20 (r2 U5): ctrl-shift-m tree -> focus -> tree, then tree -> focus, main by the list, main -> focus -> main", async () => {
  const w = world();
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T20.problems, []);
  const calls = w.calls.slice(t20Start(w));
  assert.deepEqual(chords(calls), ["ctrl-shift-m", "ctrl-shift-m", "ctrl-shift-m", "ctrl-shift-m", "ctrl-shift-m"]);
  assert.deepEqual(switchesFrom(calls), ["tree", "main", "cao", "main"], "T20's own switches, then C4's");
  assert.equal(w.ui.focusFrom, null, "the record cleared when focus opened");
});

test("T20 (FR2.4): a record that is not cleared when focus opens sends the last ctrl-shift-m to tree; the finally runs", async () => {
  const w = world({ fromKept: true });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T20.problems, ["focus (opened from main), after ctrl-shift-m: layout is tree, wanted main"]);
  assert.equal(r.C4.status, "ok");
});
