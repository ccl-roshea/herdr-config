import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  AT,
  CASES,
  caoTeamProblems,
  downProblems,
  findWindow,
  focusOf,
  folderProblems,
  foldProblems,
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
  toastProblems,
  treeProblems,
  treeRowPoint,
} from "../smoke/cases.mjs";
import { normalStandInArgs, quietArgs, standInArgs, subAgentArgs } from "../smoke/home.mjs";
import { makeRoot, newRun } from "../smoke/iso.mjs";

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

test("the cases run C1, C2, C5 to C9 on cao with the server up, then T1 to T7 (tree, server still up), C10 (cao), then C3 (down), then C4", () => {
  assert.deepEqual(
    CASES.map((c) => c.id),
    ["C1", "C2", "C5", "C6", "C7", "C8", "C9", "T1", "T2", "T3", "T4", "T5", "T6", "T7", "C10", "C3", "C4"],
  );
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

// ---------- U6 (T7, C10): reveal, Sessions rows, the selection, the panel ----------
const t7Lines = (marked = true, folded = false) => [
  { ...hd("r", 0), key: "repo:r" },
  ag("t1", 1),
  { ...hd("cao-t7", 0), key: "cao:cao-t7", folded, ...(marked ? { marked: true } : {}) },
  ...(folded ? [] : [ag("cao-local/s3", 1), ag("cao-local/s4", 2)]),
];
// cao:cao-t7's top in the scroll area's content: the 6 px padding, then r (22) and t1 (26)
const T7_TOP = 6 + 22 + 26;

test("revealProblems: the marked, open heading inside the view tree-side.scroll reports; the 6 px padding counts", () => {
  assert.deepEqual(revealProblems(t7Lines(), { key: "cao:cao-t7", y: T7_TOP, height: 22 }, "cao:cao-t7"), []);
  assert.deepEqual(revealProblems(t7Lines(), { key: "cao:cao-t7", y: 0, height: 200 }, "cao:cao-t7"), []);
  assert.match(revealProblems(t7Lines(), { key: "cao:cao-t7", y: T7_TOP - 6, height: 22 }, "cao:cao-t7").join(), /outside the view/);
  assert.match(revealProblems(t7Lines(), { key: "cao:cao-t7", y: T7_TOP + 6, height: 22 }, "cao:cao-t7").join(), /outside the view/);
  assert.match(revealProblems(t7Lines(), { key: "cao:cao-t7", y: T7_TOP + 30, height: 89 }, "cao:cao-t7").join(), /outside the view/);
});

test("revealProblems: no line, not marked, folded, a scroll for another key or none, each named", () => {
  const view = { key: "cao:cao-t7", y: 0, height: 200 };
  assert.deepEqual(revealProblems(t7Lines(), view, "cao:x"), ["tree-side.lines has no line cao:x"]);
  assert.deepEqual(revealProblems(t7Lines(false), view, "cao:cao-t7"), ["cao:cao-t7 is not marked"]);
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

// T3's lines: notes at any depth, with exactly headings a and b one level down, one agent line under each.
const FOLDERS = { parent: "notes", children: ["a", "b"] };
const notesAt = (d) => [hd("notes", d), hd("a", d + 1), ag("t30", d + 2), hd("b", d + 1), ag("t31", d + 2)];

test("T3's check: heading notes at any depth holding exactly a and b, one agent line under each", () => {
  assert.deepEqual(folderProblems(notesAt(0), FOLDERS), []);
  assert.deepEqual(folderProblems([hd("hs-x", 0), ag("t1", 1), hd("folders", 1), ...notesAt(2), ag("t9", 0)], FOLDERS), []);
  assert.deepEqual(folderProblems([...GROUPED, ...notesAt(0)], FOLDERS), []);
});

test("T3's check: a missing notes heading or child, an extra line under notes, or a wrong agent count fails, naming it", () => {
  assert.deepEqual(folderProblems([ag("t30", 0), ag("t31", 0)], FOLDERS), ["tree-side.lines has no folder heading notes"]);
  assert.deepEqual(folderProblems(undefined, FOLDERS), ["tree-side.lines has no folder heading notes"]);
  assert.deepEqual(folderProblems([hd("notes", 0), hd("a", 1), ag("t30", 2), ag("t31", 2)], FOLDERS), [
    "folder a has 2 agent lines, wanted 1",
    "folder notes has no heading b",
  ]);
  assert.deepEqual(folderProblems([...notesAt(0), hd("c", 1), ag("t32", 2)], FOLDERS), ["folder notes has an extra line c at depth 1"]);
  assert.deepEqual(folderProblems([...notesAt(0), ag("t32", 1)], FOLDERS), ["folder notes has an extra line t32 at depth 1"]);
  // b outside notes's block (shallower) is misplaced: notes has no b
  assert.deepEqual(folderProblems([hd("notes", 1), hd("a", 2), ag("t30", 3), hd("b", 1), ag("t31", 2)], FOLDERS), [
    "folder notes has no heading b",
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
const GROUPED = [hd("r", 0), hd("main", 1), ag("t20", 2), hd("feat-x", 1), ag("t21", 2), ag("t10", 0)];
const WANT = { repo: "r", worktrees: ["main", "feat-x"] };

test("T2's check: one heading r at depth 0 with headings main and feat-x at depth 1, one agent line under each", () => {
  assert.deepEqual(repoProblems(GROUPED, WANT), []);
  assert.deepEqual(repoProblems([ag("t20", 0), ag("t21", 0)], WANT), ["tree-side.lines has no repository heading r"]);
  assert.deepEqual(repoProblems(undefined, WANT), ["tree-side.lines has no repository heading r"]);
  assert.deepEqual(repoProblems([hd("r", 0), hd("main", 1), ag("t20", 2), ag("t21", 2)], WANT), [
    "worktree main has 2 agent lines, wanted 1",
    "repository r has no worktree heading feat-x",
  ]);
  assert.deepEqual(
    repoProblems([hd("r", 0), hd("main", 1), hd("feat-x", 1), ag("t21", 2), hd("other", 0), hd("x", 1), ag("t9", 2)], WANT),
    ["worktree main has 0 agent lines, wanted 1"],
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
const T5_ADDR = { w5: "cao-local/t9", n5: "t20" };
const t5Lines = () => [
  { ...hd("r5", 0), key: "repo:/x/r5/.git" },
  { ...hd("main", 1), key: "wt:/x/r5" },
  ag("t20", 2),
  { ...hd("cao-alpha", 0), key: "cao:cao-alpha" },
  cao("developer", 1, "cao-local/t1"),
  { ...hd("cao-t5", 0), key: "cao:cao-t5" },
  cao("sup-t5", 1, "cao-local/t3"),
  cao("w6-t5", 2, "cao-local/t4", 37),
  cao("w5-t5", 2, "cao-local/t9"),
];
const t5Order = ["t20", "cao-local/t9"];

test("T5's check: cao-t5 with sup-t5 at d1, w6 (done, 37%) above w5 (working) at d2; w5 and n5 once; order; cao-alpha's cached name", () => {
  assert.deepEqual(caoTeamProblems(t5Lines(), t5Order, T5_ADDR), []);
});

test("T5's check: each wrong tree fails, naming what is wrong", () => {
  const without = (i) => t5Lines().filter((_, k) => k !== i);
  const swap = (lines, i, j) => (([lines[i], lines[j]] = [lines[j], lines[i]]), lines);
  const set = (i, over) => t5Lines().map((l, k) => (k === i ? { ...l, ...over } : l));
  const cases = [
    [without(5), t5Order, /no heading cao:cao-t5/],
    [set(6, { parts: ["s5"] }), t5Order, /first line under cao-t5 is s5, wanted sup-t5 at depth 1/],
    [swap(t5Lines(), 7, 8), t5Order, /w6-t5 is not above w5-t5/],
    [without(7), t5Order, /no w6-t5 at depth 2/],
    [[...t5Lines(), ag("cao-local/t9", 0)], t5Order, /2 lines for w5-t5/],
    [set(8, { target: { address: "cao-local/t8", hasPane: true } }), t5Order, /w5-t5 is not at cao-local\/t9/],
    [without(2), t5Order, /0 lines for n5/],
    [set(1, { parts: ["feat-x"] }), t5Order, /n5 is not under r5 > main/],
    [t5Lines(), ["t20"], /tree-side.order has w5-t5 0 times/],
    [t5Lines(), [...t5Order, "cao-local/t3"], /tree-side.order has sup-t5/],
    [t5Lines(), "x", /tree-side.order is not a list/],
    [set(4, { parts: ["a1b2c3d4"] }), t5Order, /cao-alpha shows no developer/],
    [set(7, { contextPercent: null }), t5Order, /w6-t5 shows null, wanted 37/],
    [set(8, { contextPercent: 0 }), t5Order, /w5-t5 shows 0, wanted null/],
    [set(6, { contextPercent: 5 }), t5Order, /sup-t5 shows 5, wanted null/],
    [null, t5Order, /no heading cao:cao-t5/],
  ];
  for (const [lines, order, want] of cases) assert.match(caoTeamProblems(lines, order, T5_ADDR).join("; "), want);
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
function world(opts = {}) {
  const root = scratch();
  const run = { ...newRun(root), gatePassed: true };
  const calls = [];
  const moves = [];
  let clock = 1_000_000;
  const ui = {
    layout: "main",
    welcome: true,
    form: null,
    help: false,
    until: 0,
    focus: null,
    colors: { "cao-alpha": "a", "cao-beta": "b" },
    keysFolded: false,
    // U6 (T7, C10): caowin.selection, caowin.rside, cao-t7's fold, tree-side.scroll, the agents block resized
    selection: null,
    rside: null,
    t7Folded: false,
    scroll: null,
    resized: false,
    // Q113 X (probe P7): toasts shown, {from, until} on the clock; a toast lasts TOAST_MS
    toasts: [],
    // Q114 B: when overlay.close last closed a peek (opts.peekLingers: a click within 250 ms of it is absorbed, as
    // run 2 saw); opts.focusAway: from a close in T7 (agents resized) on, status reports focused_pane "p9" (never back)
    closedAt: -Infinity,
    paneAway: false,
  };
  const TOAST_MS = 8_000;
  const toast = (delay = 0) => ui.toasts.push({ from: clock + delay, until: clock + delay + TOAST_MS });
  const fake = { downed: false, requests: [], launched: [], down: async () => (fake.downed = true) };
  // the stand-ins space.new started; tree-side lists them while layout tree is shown (opts.treeDrops: all but the last).
  // One started in a folder of the scratch repository goes under r and its worktree (opts.noRepo: stays plain).
  const started = [];
  const gitCalls = [];
  // U5 (T5): CAO stand-ins hc run started ({address, labels}) and the cao.* labels hc label gave a pane.
  const caoRun = [];
  const labelled = {};
  // U9 (T6): terminals hc run started with no labels ({address, parent, name, state, cwd, killed}): sub-agents of s6,
  // the quiet starter in a6 and its orphan o6. Their helpers fold: the own fold (a click) else settings.json's option.
  const hcRun = [];
  const a6 = () => path.join(run.root, "folders", "a6");
  const s6 = () => started.find((a) => a.folder === a6());
  const settingsHelpers = () => {
    try {
      return JSON.parse(fs.readFileSync(path.join(root, "app", "settings.json"), "utf8")).layouts.tree.helpers;
    } catch {
      return undefined;
    }
  };
  const t6Folded = () => ui.helpersOwn ?? settingsHelpers() === "folded";
  const subLine = (t, depth) => ({
    key: `agent:${t.address}`,
    kind: "agent",
    depth,
    parts: [t.name],
    isSub: true,
    target: { address: t.address, hasPane: false },
  });
  const t6Block = () => {
    const s = s6();
    if (!s) return [];
    const live = hcRun.filter((t) => !t.killed);
    const kids = live
      .filter((t) => t.parent === s.address)
      .sort((a, b) => (a.state === "blocked" ? 0 : 1) - (b.state === "blocked" ? 0 : 1));
    const folded = t6Folded();
    const showKids = folded ? kids.filter((k) => k.state === "blocked") : kids;
    const n = folded ? kids.length - showKids.length : kids.length;
    const quiet = live.filter((t) => t.parent === null && t.cwd === a6()).map((t) => t.address);
    const helpers = {
      key: `helpers:${s.address}`,
      kind: "helpers",
      depth: 4,
      parts: [`${n} helper${n === 1 ? "" : "s"}`],
      folded,
      starter: s.address,
      target: null,
    };
    return [
      { key: `dir:|${a6()}`, kind: "heading", depth: 2, parts: ["a6"] },
      { key: `agent:${s.address}`, kind: "agent", depth: 3, parts: ["s6"], target: { address: s.address, hasPane: true } },
      ...(kids.length ? [helpers] : []),
      ...showKids.map((k) => subLine(k, 4)),
      ...live.filter((t) => quiet.includes(t.parent)).map((o) => subLine(o, 3)),
    ];
  };
  // U6 (T7): cao-t7's team (s7, w7) while its stand-ins live; the heading marked while cao-t7 is selected (opts.noMark:
  // never), its team hidden while folded.
  const t7Lines = () => {
    const team = caoRun.filter((t) => t.labels["cao.session"] === "cao-t7" && !t.killed);
    if (!team.length) return [];
    const marked = ui.selection?.name === "cao-t7" && !opts.noMark;
    const line = (t, depth) => ({
      key: `agent:${t.address}`,
      kind: "agent",
      depth,
      parts: [t.labels["cao.window"]],
      isCao: true,
      target: { address: t.address, hasPane: false },
    });
    return [
      { key: "cao:cao-t7", kind: "heading", depth: 0, parts: ["cao-t7"], folded: ui.t7Folded, ...(marked ? { marked: true } : {}) },
      ...(ui.t7Folded ? [] : team.map((t, i) => line(t, i + 1))),
    ];
  };
  const caoLines = () => [...t5CaoLines(), ...t7Lines()];
  const t5CaoLines = () => {
    const team = caoRun.filter((t) => t.labels["cao.session"] === "cao-t5");
    if (!team.length) return [];
    const caoLine = (name, depth, address, hasPane, contextPercent = null) => ({
      key: `agent:${address}`,
      kind: "agent",
      depth,
      parts: [name],
      isCao: true,
      contextPercent,
      target: { address, hasPane },
    });
    const panes = started.filter((a) => labelled[a.address]?.["cao.session"] === "cao-t5");
    const sup = team.find((t) => t.labels["cao.profile"] === "supervisor");
    const workers = [
      ...team.filter((t) => t !== sup).map((t) => caoLine(t.labels["cao.window"], 2, t.address, false, opts.noPercent ? null : 37)),
      ...panes.map((a) => caoLine(labelled[a.address]["cao.window"], 2, a.address, true)),
    ];
    return [
      { key: "cao:cao-alpha", kind: "heading", depth: 0, parts: ["cao-alpha"] },
      caoLine("developer", 1, "cao-local/a1", false),
      { key: "cao:cao-t5", kind: "heading", depth: 0, parts: ["cao-t5"] },
      ...(sup ? [caoLine(sup.labels["cao.window"], 1, sup.address, false)] : []),
      ...(opts.t5Unsorted ? workers.reverse() : workers),
    ];
  };
  const treeLines = (all = false) => {
    const shown = (opts.treeDrops ? started.slice(0, -1) : started).filter((a) => !labelled[a.address]);
    const line = (a, depth) => ({ kind: "agent", depth, target: { address: a.address, hasPane: true } });
    // T2's r and T5's r5: <root>/repos/<repo> is main, <root>/repos/<repo>-feat-x is feat-x
    const inRepo = opts.noRepo ? [] : shown.filter((a) => a.folder?.includes("/repos/") && !a.machine);
    const repoOf = (a) => path.basename(a.folder).replace(/-feat-x$/, "");
    const grouped = [...new Set(inRepo.map(repoOf))].flatMap((repo) => [
      { kind: "heading", depth: 0, parts: [repo] },
      ...inRepo
        .filter((a) => repoOf(a) === repo)
        .flatMap((a) => [{ kind: "heading", depth: 1, parts: [a.folder.endsWith("-feat-x") ? "feat-x" : "main"] }, line(a, 2)]),
    ]);
    // T3's stand-ins in <root>/folders/notes/<name>: root > folders > notes > <name> (opts.noFolders: stay plain)
    const inNotes = opts.noFolders ? [] : shown.filter((a) => a.folder?.includes("/folders/notes/"));
    // T4's stand-ins in <root>/folders/keys: root > folders > keys, blocked first (opts.unsorted: as started), hidden
    // while keys is folded (they stay in the order: Q88 A)
    const inKeys = shown.filter((a) => a.folder?.endsWith("/folders/keys"));
    const sortedKeys = opts.unsorted
      ? inKeys
      : [...inKeys].sort((a, b) => (a.state === "blocked" ? 0 : 1) - (b.state === "blocked" ? 0 : 1));
    const keys = inKeys.length
      ? [
          { key: KEYS_KEY(), kind: "heading", depth: 2, parts: ["keys"], folded: (all ? false : ui.keysFolded) === true },
          ...(ui.keysFolded && !all ? [] : sortedKeys.map((a) => line(a, 3))),
        ]
      : [];
    const folders =
      inNotes.length || inKeys.length
        ? [
            { kind: "heading", depth: 0, parts: [path.basename(root)] },
            { kind: "heading", depth: 1, parts: ["folders"] },
            ...t6Block(),
            ...keys,
            ...(inNotes.length ? [{ kind: "heading", depth: 2, parts: ["notes"] }] : []),
            ...inNotes.flatMap((a) => [{ kind: "heading", depth: 3, parts: [path.basename(a.folder)] }, line(a, 4)]),
          ]
        : [];
    const plain = shown.filter((a) => !inRepo.includes(a) && !inNotes.includes(a) && !inKeys.includes(a) && a.folder !== a6());
    return [...grouped, ...folders, ...caoLines(), ...plain.map((a) => line(a, 0))];
  };
  const KEYS_KEY = () => `dir:|${path.join(run.root, "folders", "keys")}`;
  const treeOrder = () =>
    treeLines(true)
      .filter((l) => l.kind === "agent" && l.target.hasPane)
      .map((l) => l.target.address);
  const write = () => {
    fs.writeFileSync(
      path.join(root, "app/shared.json"),
      JSON.stringify({
        "caowin.colors": ui.colors,
        "caowin.cao": { auth: false, unreachable: fake.downed },
        "caowin.dialog": ui.until ? { name: "d", until: ui.until } : null,
        ...(ui.layout === "tree" ? { "tree-side.lines": treeLines(), "tree-side.order": treeOrder() } : {}),
        "caowin.selection": ui.selection,
        "caowin.rside": ui.rside,
        "caowin.flowsView": { rows: [], at: 1 },
        "caowin.workflowsView": { rows: [], at: 1 },
        ...(ui.scroll ? { "tree-side.scroll": ui.scroll } : {}),
      }),
    );
    // P3: Herdr saves a shown cao-window-panel as {hidden: false} and drops the entry when hidden (opts.panelHidden: never shown)
    fs.mkdirSync(path.join(root, "app/layouts/.state"), { recursive: true });
    // P2: a --px resize is saved as the agents node's size (opts.resizeIgnored: never)
    const shownPanel = ui.rside?.open === true && !opts.panelHidden;
    const nodes = {
      ...(shownPanel ? { "cao-window-panel": { hidden: false } } : {}),
      ...(ui.resized && !opts.resizeIgnored ? { agents: { size: { px: 120 } } } : {}),
    };
    fs.writeFileSync(path.join(root, "app/layouts/.state/tree.json"), JSON.stringify({ nodes }));
  };
  // U6: a Sessions click selects (with the at stamp in tree); in tree a click on cao-t7 reveals it (opts.noReveal: no
  // scroll): unfolded, and tree-side.scroll puts its heading at the top of the 89 px view.
  // Q113 X: every Sessions row here is a no-pane CAO session: in cao the click is upstream's pane.focus and its toast;
  // in tree it opens a peek (opts.peekFixOff: the toast instead, at once or opts.lateToast 1 s later; opts.noPeek:
  // neither).
  const SESSIONS = [...NAMES, "cao-c7-smoke", "cao-t5", "cao-t7"];
  const selectRow = (name) => {
    ui.selection = { kind: "session", name, ...(ui.layout === "tree" || opts.caoStamps ? { at: clock } : {}) };
    if (ui.layout !== "tree" || opts.peekFixOff) toast(opts.lateToast ? 1_000 : 0);
    else if (!opts.noPeek) ui.peek = true;
    if (ui.layout !== "tree" || name !== "cao-t7" || opts.noReveal) return;
    ui.t7Folded = false;
    const lines = treeLines();
    const i = lines.findIndex((l) => l.key === "cao:cao-t7");
    ui.scroll = { key: "cao:cao-t7", y: 6 + lines.slice(0, i).reduce((s, l) => s + (l.kind === "agent" ? 26 : 22), 0), height: 89 };
  };
  const sessionAt = ([x, y], top) => {
    const i = Math.round((y - top) / AT.sessionPitch);
    return Math.abs(x - AT.sessionX) <= 2 && Math.abs(y - (top + i * AT.sessionPitch)) <= 2 ? SESSIONS[i] : undefined;
  };
  const pressT7 = (at) => {
    const near = ([x, y]) => inBox(at, x - 2, x + 2, y - 2, y + 2);
    for (const list of ["flows", "workflows"])
      if (near(list === "flows" ? AT.treeFlows : AT.treeWorkflows)) {
        if (opts.panelStuck) return true;
        if (opts.panelToast) toast();
        const r = ui.rside ?? { open: false };
        ui.rside = r.open && r.list === list ? { ...r, open: false } : { ...r, open: true, list };
        return true;
      }
    const name = sessionAt(at, AT.treeSessionsTop);
    if (name) return (selectRow(name), true);
    if (ui.scroll) {
      const geo = { top: AT.treeListTopResized, x: AT.treeRowX, maxY: AT.treeListBottomResized, scrollY: ui.scroll.y };
      const p = treeRowPoint(treeLines(), "cao:cao-t7", geo);
      if (p.kind === "point" && near(p.point)) return (opts.t7NoFold || (ui.t7Folded = !ui.t7Folded), true);
    }
    return false;
  };
  if (opts.treeError) {
    fs.mkdirSync(path.join(root, "app/layouts"), { recursive: true });
    fs.writeFileSync(path.join(root, "app/layouts/tree.error"), "block agents: unknown mod");
  }
  const overlays = () => [
    ...(ui.welcome ? ["frame-welcome"] : []),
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
    if (ui.welcome) return void (inBox(at, 1094, 1114, 217, 237) && !opts.welcomeSticks && (ui.welcome = false));
    if (opts.peekLingers && clock - ui.closedAt < 250) return;
    // P7 (f): an open peek is modal: a click anywhere closes it and lands nowhere else
    if (ui.peek) return void (ui.peek = false);
    // a click on the keys heading's computed row folds or unfolds it (opts.foldIgnored: nothing happens)
    if (ui.layout === "tree" && !ui.form && !ui.help && pressT7(at)) return;
    if (ui.layout === "cao" && !ui.form && !ui.help && sessionAt(at, AT.caoSessionsTop)) return selectRow(sessionAt(at, AT.caoSessionsTop));
    if (ui.layout === "tree" && !ui.form && !ui.help) {
      const row = treeRowPoint(treeLines(), KEYS_KEY(), { top: AT.treeListTop, x: AT.treeRowX, maxY: AT.treeListBottom });
      if (row.kind === "point" && inBox(at, row.point[0] - 2, row.point[0] + 2, row.point[1] - 2, row.point[1] + 2))
        return void (opts.foldIgnored || (ui.keysFolded = !ui.keysFolded));
      // T6: a click on s6's helpers line flips its own fold (opts.t6NoFold: nothing); one on h6a peeks
      const hit = (key) => {
        const p = treeRowPoint(treeLines(), key, { top: AT.treeListTop, x: AT.treeRowX, maxY: AT.treeListBottom });
        return p.kind === "point" && inBox(at, p.point[0] - 2, p.point[0] + 2, p.point[1] - 2, p.point[1] + 2);
      };
      if (s6() && hit(`helpers:${s6().address}`)) return void (opts.t6NoFold || (ui.helpersOwn = !t6Folded()));
      const h6a = hcRun.find((t) => t.name === "h6a");
      if (h6a && hit(`agent:${h6a.address}`)) return void (opts.noPeek || (ui.peek = true));
    }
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
      if (f.policy === "auto" && f.profile && f.workdir) {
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
  const typeKeys = (args) => {
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "-s") i++;
      else if (args[i] === "-k") {
        const key = args[++i];
        if (key === "Escape") {
          if (ui.welcome && !opts.welcomeSticks) ui.welcome = false;
          else if (ui.help && !opts.helpEscStays) closeProperly();
          else if (ui.form && (!ui.form.dirty || opts.escClosesEdited)) closeProperly();
          else if (ui.form) ui.form.question = true;
        }
        if (key === "Tab" && ui.form && ui.focus === "name") ui.focus = "workdir";
        if (key === "Return" && ui.form && ui.focus === "profile") ui.form.profile = ui.form.filter;
      } else if (opts.keysLost) continue;
      else if (ui.form && ui.focus === "name") Object.assign(ui.form, { name: ui.form.name + args[i], dirty: true });
      else if (ui.form && ui.focus === "profile") Object.assign(ui.form, { filter: ui.form.filter + args[i], dirty: true });
      else if (ui.form && ui.focus === "workdir") Object.assign(ui.form, { workdir: ui.form.workdir + args[i], dirty: true });
    }
  };
  const runIsoFn = (r, cmd, args) => {
    calls.push([cmd, ...args]);
    let out = { status: 0, stdout: "{}" };
    if (cmd === "herdr-app" && args[0] === "do" && args[1] === "space.new") {
      const spec = JSON.parse(args[2]);
      const address = `${spec.machine ? `${spec.machine}/` : ""}t${10 + started.length}`;
      started.push({ address, folder: spec.folder, state: spec.argv.at(-1), machine: spec.machine });
      out = { status: 0, stdout: JSON.stringify({ space: "s", tab: "b", terminal: started.at(-1).address }) };
    } else if (cmd === "herdr-app" && args[0] === "do" && args[1] === "layout.switch") {
      ui.layout = args.at(-1);
      if (!opts.swapKeeps) Object.assign(ui, { form: null, help: false }); // a layout switch closes windows; the lease stays
    } else if (cmd === "herdr-app" && args[1] === "terminal.kill") {
      for (const t of [...hcRun, ...caoRun].filter((x) => x.address === args.at(-1))) t.killed = true;
    } else if (cmd === "herdr-app" && args[1] === "overlay.close") {
      if (ui.peek) Object.assign(ui, { closedAt: clock, paneAway: ui.paneAway || (opts.focusAway === true && ui.resized) });
      ui.peek = ui.peek && opts.peekStays === true;
    } else if (cmd === "herdr-app" && args[1] === "layout.resize") ui.resized = args.includes("--px");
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
      const parentOf = (a) => (opts.t6Parent && a.folder === a6() ? { parent: "t1" } : {});
      out = {
        status: 0,
        stdout: JSON.stringify({ terminals: [...started.map((a) => ({ address: a.address, ...parentOf(a) })), ...hcRun] }),
      };
    }
    if (cmd === "herdr-app" && args[0] === "status")
      out = {
        status: 0,
        // probe Q114 B: the focus fields are null before, during and after a peek in the scratch window
        stdout: JSON.stringify({
          space: null,
          tab: null,
          focused_pane: ui.paneAway ? "p9" : null,
          layout: ui.layout,
          agent: null,
          overlays: overlays(),
          errors: [],
        }),
      };
    if (cmd === "herdr-app" && args[0] === "shot") fs.writeFileSync(args[1], "png");
    if (cmd === "swaymsg") out = { status: 0, stdout: JSON.stringify(tree(opts.noWindow ? null : APP)) };
    if (cmd === "wtype") typeKeys(args);
    // a labelled stand-in terminal makes its CAO session appear in the Sessions list
    const caoStandIn = cmd === "hc" && args[0] === "run" && args.includes("--label");
    if (caoStandIn) ui.colors[args[args.indexOf("--label") + 1].split("=")[1]] = "c";
    const labels = (words) => Object.fromEntries(words.map((w) => w.split("=")));
    if (caoStandIn) {
      caoRun.push({ address: `cao-local/s${caoRun.length}`, labels: labels(args.filter((a, i) => args[i - 1] === "--label")) });
      out = { status: 0, stdout: JSON.stringify({ address: caoRun.at(-1).address }) };
    }
    if (cmd === "hc" && args[0] === "label") labelled[args[1]] = labels(args.slice(2));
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
    profile: "developer",
    pointer,
    shotDir: path.join(root, "shots"),
    log: (l) => lines.push(l),
    sleep: async (ms) => (clock += ms),
    now: () => clock,
    runGit: (args, o) => (gitCalls.push([args, o.cwd]), { status: 0 }),
  };
  return { run, calls, moves, ui, fake, lines, options, gitCalls, hcRun, settingsHelpers };
}

const byId = (results) => Object.fromEntries(results.map((r) => [r.id, r]));

test("a good run: the welcome closed by one click on its x, then every case ok with a screenshot, its notes printed", async () => {
  const w = world();
  const results = await runCases(w.run, w.options);
  assert.deepEqual(
    results.map((r) => [r.id, r.status, r.problems.join("; ")]),
    ["C1", "C2", "C5", "C6", "C7", "C8", "C9", "T1", "T2", "T3", "T4", "T5", "T6", "T7", "C10", "C3", "C4"].map((id) => [id, "ok", ""]),
  );
  assert.deepEqual(w.moves[0], AT.welcomeClose);
  // T7 (U6, Q109 A): s7 and w7 as cao-t7 stand-ins, agents resized to 120 px and back; the Sessions row clicked twice
  // (reveal, then reveal again after the fold click), Schedules, Workflows, Workflows; the panel closed at the end;
  // C10 then clicked cao-alpha's row in cao, which wrote no at
  assert.deepEqual(
    w.calls.filter((c) => c[0] === "hc" && c.includes("cao.session=cao-t7")),
    [
      ["hc", ...standInArgs("cao-t7", "s7", { labels: { "cao.profile": "supervisor", "cao.window": "s7" } })],
      ["hc", ...standInArgs("cao-t7", "w7", { labels: { "cao.caller": "s7", "cao.profile": "developer", "cao.window": "w7" } })],
    ],
  );
  assert.deepEqual(
    w.calls.filter((c) => c[2] === "layout.resize"),
    [
      ["herdr-app", "do", "layout.resize", "--id", "agents", "--px", "120"],
      ["herdr-app", "do", "layout.resize", "--id", "agents", "--weight", "3"],
    ],
  );
  const t7Row = [AT.sessionX, AT.treeSessionsTop + 4 * AT.sessionPitch];
  assert.deepEqual(
    w.moves.filter((m) => m[0] === AT.sessionX),
    [t7Row, t7Row, [AT.sessionX, AT.caoSessionsTop]],
  );
  assert.deepEqual(
    w.moves.filter((m) => [AT.treeFlows, AT.treeWorkflows].some((b) => b[0] === m[0] && b[1] === m[1])),
    [AT.treeFlows, AT.treeWorkflows, AT.treeWorkflows],
  );
  assert.equal(w.ui.rside.open, false);
  assert.equal(w.ui.t7Folded, false);
  // Q113 X: each T7 Sessions click peeks the no-pane cao-t7 and T7 closes it (T6 closes its own once)
  assert.equal(w.calls.filter((c) => c[2] === "overlay.close").length, 3);
  assert.equal(w.ui.peek, false);
  assert.deepEqual(w.ui.selection, { kind: "session", name: "cao-alpha" });
  for (const f of ["T7-reveal.png", "T7-panel.png", "T7.png", "C10.png"]) assert.ok(fs.existsSync(path.join(w.options.shotDir, f)), f);
  const firstDo = w.calls.findIndex((c) => c[1] === "do");
  assert.ok(!w.calls.slice(0, firstDo).some((c) => c[0] === "wtype"), "no Esc needed for the welcome");
  for (const r of results) assert.ok(fs.existsSync(r.screenshot), r.id);
  assert.ok(fs.existsSync(path.join(w.options.shotDir, "C6-esc.png")));
  // C7 reached the server with the typed name and the first fixture profile; the stored name is in caowin.colors
  assert.deepEqual(
    w.fake.requests.map((r) => [r.method, r.path, r.query.session_name, r.query.agent_profile]),
    [["POST", "/sessions", "c7-smoke", "developer"]],
  );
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
    ["cao", "main", "cao", "tree", "cao", "tree", "cao", "tree", "cao", "tree", "cao", "tree", "cao", "tree", "cao", "tree", "cao", "main"],
  );
  // T1 started the two normal stand-ins before it showed tree, and screenshot tree before it switched back; T2 made
  // the scratch repository, then started one stand-in in its main checkout and one in its worktree; T3 made the
  // scratch folders notes/a and notes/b and started one stand-in in each
  const repo = path.join(w.run.root, "repos");
  const notes = path.join(w.run.root, "folders", "notes");
  assert.deepEqual(
    w.calls.filter((c) => c[2] === "space.new"),
    [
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
    ],
  );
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
    ],
  );
  assert.deepEqual(
    w.calls.filter((c) => c[2] === "terminal.kill").map((c) => c.at(-1)),
    ["t50", "t51", "t52", "t53", "cao-local/s3", "cao-local/s4"],
  );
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
    [w.run.root, path.join(repo, "r"), path.join(repo, "r"), w.run.root, path.join(repo, "r5"), path.join(repo, "r5")],
  );
  assert.ok(fs.statSync(path.join(notes, "b")).isDirectory());
  // T4 clicked the keys heading twice at its computed row (fold, unfold) and left it open; screenshot while folded
  // (T6 then clicks h6a once and its helpers line twice, at the same x; T7 its revealed heading once, at the top of the
  // resized list)
  const treeClicks = w.moves.filter((m) => m[0] === AT.treeRowX);
  assert.equal(treeClicks.length, 6);
  assert.deepEqual(treeClicks[5], [AT.treeRowX, AT.treeListTopResized + 11]);
  const keysRow = treeClicks.slice(0, 2);
  assert.deepEqual(keysRow[0], keysRow[1]);
  assert.deepEqual(treeClicks[3], treeClicks[4], "T6 clicks its helpers line twice at one place");
  assert.equal(w.ui.keysFolded, false);
  assert.ok(fs.existsSync(path.join(w.options.shotDir, "T4-folded.png")));
  assert.ok(fs.existsSync(path.join(w.options.shotDir, "T3-tree.png")));
  assert.deepEqual(
    w.gitCalls.map((c) => c[0][0]),
    ["init", "commit", "worktree", "init", "commit", "worktree"],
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

test("a welcome overlay that stays after its x and one Esc fails C5, naming frame-welcome", async () => {
  const w = world({ welcomeSticks: true });
  const results = await runCases(w.run, w.options);
  assert.match(byId(results).C5.problems.join(), /frame-welcome/);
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

test("no Herdr node in swaymsg -t get_tree fails C5 to C9 with that reason; C1 to C4 still pass", async () => {
  const w = world({ noWindow: true });
  const r = byId(await runCases(w.run, w.options));
  for (const id of ["C5", "C6", "C7", "C8", "C9"]) assert.match(r[id].problems.join(), /Herdr node not found in swaymsg -t get_tree/, id);
  for (const id of ["C1", "C2", "C3", "C4"]) assert.equal(r[id].status, "ok", id);
  assert.equal(w.moves.length, 0);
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
  assert.equal(results.length, 17);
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
    ["cao", "main", "cao", "tree", "cao", "tree", "cao", "tree", "cao", "tree", "cao", "tree", "cao", "tree", "cao", "tree", "cao", "main"],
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
  assert.equal(w.moves.filter((m) => m[0] === AT.treeRowX).length, 4, "no fold click in T4; only T6's three and T7's one");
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
    ["cao", "main", "cao", "tree", "cao", "tree", "cao", "tree", "cao", "tree", "cao", "tree", "cao", "tree", "cao", "tree", "cao", "main"],
  );
  assert.equal(r.C4.status, "ok");
});

test("Q88 A in T4: while keys is folded its agents stay in tree-side.order", async () => {
  const w = world();
  const seen = [];
  const click = w.options.pointer.click;
  w.options.pointer.click = async () => {
    await click();
    if (w.ui.keysFolded) seen.push(readShared(w.run.root)["tree-side.order"]);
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
      [
        "cao",
        "main",
        "cao",
        "tree",
        "cao",
        "tree",
        "cao",
        "tree",
        "cao",
        "tree",
        "cao",
        "tree",
        "cao",
        "tree",
        "cao",
        "tree",
        "cao",
        "main",
      ],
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
      .at(-4)
      .at(-1),
    "cao",
    "T5 switched back to cao after the throw (then T6 tree, cao, C4 main)",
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
    w.hcRun.map((t) => t.killed),
    [true, true, true, true],
  );
  assert.deepEqual(
    w.calls
      .filter((c) => c[1] === "do" && c[2] === "layout.switch")
      .map((c) => c.at(-1))
      .slice(-3),
    ["tree", "cao", "main"],
  );
  assert.equal(r.C3.status, "ok");
  assert.ok(w.lines.includes("FAIL T6 tree nests sub-agents"));
});

test("T6: a space.new stand-in with a parent (P7) fails T6 before any sub-agent starts; a stand-in that cannot start fails it", async () => {
  const w = world({ t6Parent: true });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T6.problems, ["s6 (t20) has parent t1: a space.new stand-in would be a sub-agent (P7)"]);
  assert.equal(w.hcRun.length, 0);
  const w2 = world();
  const inner = w2.options.runIsoFn;
  w2.options.runIsoFn = (run, cmd, args) => (args.includes("h6b") ? { status: 1, stderr: "no core" } : inner(run, cmd, args));
  const r2 = byId(await runCases(w2.run, w2.options));
  assert.match(r2.T6.problems.join("; "), /hc run.*no core/);
  assert.deepEqual(
    w2.hcRun.map((t) => t.killed),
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
// killed, back to cao; C10 and the later cases still run.
const t7Cleanup = (w) => {
  assert.equal(w.ui.rside?.open === true, false, "panel closed");
  assert.deepEqual(
    w.calls.filter((c) => c[2] === "layout.resize").map((c) => c.slice(5)),
    [
      ["--px", "120"],
      ["--weight", "3"],
    ],
  );
  assert.deepEqual(
    w.calls.filter((c) => c[2] === "terminal.kill" && c.at(-1).startsWith("cao-local/")).map((c) => c.at(-1)),
    ["cao-local/s3", "cao-local/s4"],
  );
  assert.equal(w.ui.layout, "main", "C4 ran last");
};

test("T7: a Sessions click that reveals nothing fails T7 naming the scroll; the finally still runs", async () => {
  const w = world({ noReveal: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T7.problems.join("; "), /tree-side\.scroll is for undefined, wanted cao:cao-t7/);
  t7Cleanup(w);
  assert.equal(r.C10.status, "ok");
  const w2 = world({ noMark: true });
  assert.match(byId(await runCases(w2.run, w2.options)).T7.problems.join("; "), /cao:cao-t7 is not marked/);
});

test("T7: a heading click that folds nothing fails T7 naming the point; a panel that never shows fails it", async () => {
  const w = world({ t7NoFold: true });
  const r = byId(await runCases(w.run, w.options));
  assert.match(r.T7.problems.join("; "), new RegExp(`heading cao:cao-t7 is open, wanted folded; clicked \\(${AT.treeRowX}, 890\\)`));
  t7Cleanup(w);
  const w2 = world({ panelHidden: true });
  const r2 = byId(await runCases(w2.run, w2.options));
  assert.match(r2.T7.problems.join("; "), /block cao-window-panel is hidden, wanted shown/);
  assert.deepEqual(
    w2.moves.filter((m) => m[0] === AT.treeFlows[0] && m[1] === AT.treeFlows[1]),
    [AT.treeFlows, AT.treeFlows],
    "the open Schedules list is closed by its own button in the finally",
  );
  t7Cleanup(w2);
});

test("T7: a resize Herdr never saves fails T7 before any Sessions click; its undo still runs", async () => {
  const w = world({ resizeIgnored: true });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.T7.problems, ["agents is undefined px, wanted 120"]);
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
  assert.equal(w2.calls.filter((c) => c[2] === "layout.resize").length, 0);
  assert.deepEqual(
    w2.calls.filter((c) => c[2] === "terminal.kill" && c.at(-1).startsWith("cao-local/")).map((c) => c.at(-1)),
    ["cao-local/s3"],
    "s7, started before the failure, is killed",
  );
  assert.equal(r2.C4.status, "ok");
});

// Q113 X: the negative control's path (no peek, pane.focus's toast) fails T7 on the toast check, not only on the
// missing peek; a toast up to 2 s late is still caught; C10 keeps upstream's toast in cao and reads none.
test("T7: a Sessions click that toasts fails T7 on the toast check (late too); C10 still passes", async () => {
  for (const opts of [{ peekFixOff: true }, { peekFixOff: true, lateToast: true }]) {
    const w = world(opts);
    const r = byId(await runCases(w.run, w.options));
    assert.deepEqual(
      r.T7.problems.slice(0, 1),
      ['after the Sessions click on cao-t7: 1 new toast shown (overlays ["toast"])'],
      JSON.stringify(opts),
    );
    assert.ok(fs.existsSync(path.join(w.options.shotDir, "T7-reveal.png")), "the shot shows the toast");
    t7Cleanup(w);
    assert.equal(r.C10.status, "ok");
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
  assert.equal(w.ui.t7Folded, false);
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
    w.moves.filter((m) => m[0] === AT.treeRowX && m[1] !== 890),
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

test("C10: a click stamp in cao, or a row that selects nothing, fails C10", async () => {
  const w = world({ caoStamps: true });
  const r = byId(await runCases(w.run, w.options));
  assert.deepEqual(r.C10.problems, ["caowin.selection has at besides kind and name (a click stamp in cao)"]);
  const w2 = world({ clickNothing: true });
  const r2 = byId(await runCases(w2.run, w2.options));
  assert.match(r2.C10.problems.join("; "), /caowin\.selection is null, wanted cao-alpha/);
});
