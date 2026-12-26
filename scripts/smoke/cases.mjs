// The smoke cases (BR2.4): each acts through Herdr commands, clicks (the pointer helper) and keys (wtype), asserts
// on `herdr-app status`, the scratch shared.json or the fake server's request log, and saves a screenshot through
// runIso. No pixel comparison. A case returns its problems (empty = ok) and may add notes, printed as `note ...`.
// U10: cao-local is configured in every run, so tree-side draws machine headings; checks that name a depth (T2, T5, T8)
// count from the machine heading (machineBase). T10 adds a second scratch machine m2 and removes it again.
// U12: T10 (server up) also checks that no tree line is dimmed; T11 runs after C3 with the fake CAO server down and
// passes only when the tree copy stamped caowin.cao after T11's switch to tree and every CAO line is dimmed [Q146 B].
// #33: before the cases, the run waits up to 10 s for Herdr's window and up to 10 s for the welcome to close.
// #23: AT.caoSessionsBottom re-measured for layout `cao` rebuilt from Herdr 0.1.21's `main`.
// #45-#47: T12 (after T11, server still down: the focus mark and the bar need no CAO call) adds m2 again for a machine heading with one child chain, moves the focus mark
// by a click and by agent.focus, presses the bar's Schedules and Workflows, probes a peek and a hidden left sidebar
// (notes), and shoots the window at 1000 px wide.
// #47 R-01, R-02: T13 (after C10, server up) presses the bar's Schedules with the left sidebar hidden (the list loads by
// itself), shows the sidebar (the panel stays), then restarts the scratch Herdr (ctx.restartWindow): the panel is hidden.
// #48: T13, sidebar still hidden after the press, adds a flow on the fake server (POST /flows through ctx.fetchFn) and
// waits for the list to show it with no press (the bar's own poll), then counts the GET /flows of the hand-over.
// #48 revision 1: before the hand-over, T13 takes the fake server down (fake.down), presses the bar's Workflows (its one
// fetch fails), brings the server back (fake.up) with a new workflow and waits up to 70 s for the list to show it with
// no press (the bar's retry and the Workflows refresh), then presses Schedules again for the hand-over.
// #51: T14 (before T15 and C4; the Sessions highlight needs no CAO call) focuses an agent of each of two CAO sessions and a
// plain agent, and reads caowin.sessionsMark, the session the Sessions block highlights; the stored selection and the
// folds never change.
// #56: T15 (after T14) starts a shell in where/a, types `cd where/b` and a stand-in into it, and starts a stand-in in a
// detached worktree target-legal: the first sits under folder b (its pane's live folder), the second under the
// worktree heading target-legal (its folder name, not its short commit).
// r2 U2: T16 (last before C4; it brings the fake server up for itself and takes it down again) presses the keys with wtype: ctrl-shift-a, S/H/U in tree (sidebar shown and hidden)
// and cao, alt-n round tree-side.tops' heads (a no-pane CAO supervisor peeked, and alt-n pressed inside that peek steps
// on), alt-p. r2 U5 (FR4.2): its alt-shift-n step went with the key.
// r2 U3: T17 (after T16, before C4; fake server down) starts 29 no-pane CAO stand-ins, a target CAO pane last and a
// plain agent; in tree, focusing the target scrolls its Sessions row into view once (probe caowin.sessionsScroll), a
// 3 s hold and a plain pane then the target again ask for no scroll.
// r2 U5 (#62): T19 (after T18, before C4) starts three `cat -v` spaces A, B, C (each its own space) and, in tree with
// the left sidebar hidden, presses Alt + backtick: B to A and back, C with B closed to A (skipped) and back, from A in
// a peek of a no-pane CAO supervisor back to A (the peek closed), from A with the New session dialog open nothing (the
// dialog stays, the focus stays), a move in tree then the key in focus, then the key in cao. After each focus move or press it types one letter and reads every
// screen (hc read): only the wanted one has it, and none shows a backtick (the press never reaches the program).
// r2 U5 (#61): T20 (after T19) presses ctrl-shift-m tree -> focus -> tree, then tree -> focus, layout.switch main,
// ctrl-shift-m main -> focus, and ctrl-shift-m must end in main (the record of tree was cleared when focus opened).
import fs from "node:fs";
import path from "node:path";
import { runIso, stopScratchSession } from "./iso.mjs";
import {
  cdStandInSendArgs,
  makeScratchFolders,
  makeScratchRepo,
  quietArgs,
  secondMachineArgs,
  secondMachineRemoveArgs,
  setLayoutOption,
  standInArgs,
  startCatSpace,
  startCaoPane,
  startMachineAgent,
  startNormalAgents,
  startShellSpace,
  startTerminal,
  subAgentArgs,
} from "./home.mjs";

const POLL_MS = 15_000;
const DOWN_POLL_MS = 75_000; // the side mod probes /health once a minute (mods/cao-window-side HEALTH_MS = 60 s), plus a margin
const STEP_MS = 500;
const SETTLE_MS = 1_000;
const WINDOW_WAIT_MS = 10_000; // #33 FR1: how long the start-up waits for Herdr's window in swaymsg -t get_tree
const WELCOME_WAIT_MS = 10_000; // #33 FR2: how long the start-up tries to close the welcome
const CLOSE_POLL_MS = 1_000; // #33 C1: overlay reads after each close input before the next one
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
  // layout tree (U4): the y where tree-side's list starts (below its 30 px "Agents" header, above the list's 6 px
  // padding), measured from T1-tree.png (2026-12-17: block border y 415-416, "Agents" glyphs 427-437 centred in a
  // 417-447 header, first heading row 453-475); x inside the Agents block; the block's visible bottom (above the footer).
  treeListTop: 447,
  treeRowX: 60,
  // r2 U4 (T18): x of a supervisor's fold mark at depth 1 (under the machine heading), the column of the machine
  // heading's own `v` (T5-tree.png, 2026-12-26: `v` glyph x 34-42, supervisor names from x 48); its 14 px target is 34-48.
  treeFoldX: 40,
  // r2 U5 (T18): a mark click 11 px off the row's centre, 2 px inside a 26 px agent row's edge, above or below the
  // 12.5 px text, so it hits only when the mark's click area is the full row height
  treeFoldEdge: 11,
  treeListBottom: 960,
  // U6 (T7, C10; probe P4, 2026-12-18, P1-scrolled.png and P4-cao.png, five Sessions rows): a Sessions row's centre y
  // (first row, then a 33 px pitch) and the list's visible bottom, in tree and in cao; x inside the row's name.
  // shortcut: fixed coordinates from one layout and zoom 1, as `plus`; re-measure from a T7 or T8 screenshot if they move.
  sessionX: 100,
  sessionPitch: 33,
  caoSessionsTop: 101,
  // #23 (FR5): cao from 0.1.21's `main` (footer 32 px, was 69) moves the Sessions/Agents divider down from y 488 to
  // y 506-507 (probe-23 measure/cao.png, x 150); the visible bottom stays 2 px above it: 486 -> 504. caoSessionsTop
  // (first row badge 92-109) and `plus` (52-74) did not move.
  caoSessionsBottom: 504,
  // The agents block resized to px in tree: the Sessions rows (first centre, visible bottom), the Sessions header's
  // buttons (left of "+", 22 px each with a 6 px gap) and the Agents list's visible part (below the 30 px header, above
  // the footer at 968). The block takes px plus nothing; its view is px - agentsChrome (31: header 30, border 1).
  // 120 px (U6 probe P2, T8 since U7): border y 847-848, list 879-967, view 89.
  // 131 px (U7 probe P4, 2026-12-21, P4c-T7-131.png): cao-t7's team with o7 is 22 + 3 x 26 = 100 px (tree-side.lines), so
  // T7 sizes the block to 100 + 31; the Sessions block moves up 6 px (row highlight 613-643, was 619-649), border y
  // 836-837, list 868-967, view 100.
  agentsChrome: 31,
  agents120: { px: 120, sessionsTop: 502, sessionsBottom: 846, flows: [188, 464], workflows: [216, 464], listTop: 879, listBottom: 967 },
  agents131: { px: 131, sessionsTop: 496, sessionsBottom: 835, flows: [188, 458], workflows: [216, 458], listTop: 868, listBottom: 967 },
  // #47 (T12): tree's cao-tree-bar block (the window's right 210 px, y 0-46): the centres of its Schedules and Workflows
  // buttons (block left + 8 padding + divider 4 + 1 + 4, gap 4; a button 8 + icon 14 + 5 + its word + 8).
  // shortcut: estimated from the drawing code at 1600 px and zoom 1, not measured; re-measure from T12-machine.png.
  treeBar: { flows: [1455, 23], workflows: [1550, 23] },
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

// U7: a line holds a heading key as its key or in its keys (a merged line); a one-line copy of lib/tree.js lineHas
// (the smoke modules import nothing from lib/).
export const lineHas = (line, key) => line?.key === key || (Array.isArray(line?.keys) && line.keys.includes(key));
// U7: an agent's own line, or the merged line that holds it (a heading chain ending in one agent).
const isAgentLine = (l) => l?.kind === "agent" || l?.kind === "merged-agent";
const DOT = String.fromCharCode(0xb7); // the middle dot of PART_SEP (lib/tree.js), "<dot>" in comments: ASCII source
const lineText = (l) => (l?.parts ?? []).join(` ${DOT} `);

// T1: tree-side lists one agent line per started agent, and no "No agents" line while one exists (U11); errorText is
// layouts/tree.error's text, or null.
export function treeProblems(shared, addresses, errorText) {
  if (errorText !== null) return [`layouts/tree.error: ${errorText}`];
  const lines = Array.isArray(shared["tree-side.lines"]) ? shared["tree-side.lines"] : [];
  const shown = new Set(lines.filter(isAgentLine).map((l) => l.target?.address));
  const out = addresses.filter((a) => !shown.has(a)).map((a) => `tree-side.lines has no agent line for ${a}`);
  const n = addresses.length;
  if (n > 0 && lines.some((l) => l?.kind === "empty"))
    out.push(`tree-side.lines shows No agents while ${n} agent${n === 1 ? "" : "s"} exist${n === 1 ? "s" : ""}`);
  return out;
}

// The lines after list[at] deeper than it (its block).
const blockAfter = (list, at) => {
  const end = list.findIndex((l, k) => k > at && !(l?.depth > list[at].depth));
  return list.slice(at + 1, end === -1 ? list.length : end);
};
// U7: in a block, the line at depth named name (its first part) is that agent's merged line: [] or what is wrong.
function mergedChildProblems(block, depth, [name, address], what, missing) {
  const l = block.find((x) => x?.depth === depth && x.parts?.[0] === name);
  if (!l) return [missing];
  if (l.kind !== "merged-agent") return [`${what} ${name} is a ${l.kind} line, wanted a merged agent line`];
  return l.target?.address === address ? [] : [`${what} ${name} holds ${l.target?.address}, wanted ${address}`];
}

// T2 (U7): in tree-side's lines, a depth-0 heading `repo` whose block holds at depth 1 one merged agent line per
// worktree ([name, address]: `main` holds the agent started there). U10: depth, the heading's depth (machineBase).
export function repoProblems(lines, { repo, worktrees, depth = 0 }) {
  const list = Array.isArray(lines) ? lines : [];
  const at = list.findIndex((l) => l?.kind === "heading" && l.depth === depth && l.parts?.[0] === repo);
  if (at === -1) return [`tree-side.lines has no repository heading ${repo}`];
  const block = blockAfter(list, at);
  return worktrees.flatMap((wt) =>
    mergedChildProblems(block, depth + 1, wt, "worktree", `repository ${repo} has no worktree line ${wt[0]}`),
  );
}

// ---------- U10: machines ----------

// The depth one under the machine heading holding machineKey (`machine:` this computer, `machine:cao-local`), for the
// checks that name a depth (T2, T5, T8). #45: a machine heading never merges, so no plain heading is a named problem,
// never a silently wrong depth.
export function machineBase(lines, machineKey) {
  const l = (Array.isArray(lines) ? lines : []).find((x) => lineHas(x, machineKey));
  if (l?.kind === "heading") return { kind: "depth", depth: l.depth + 1 };
  return { kind: "missing", reason: `tree-side.lines has no machine heading ${machineKey}` };
}

// T10: the depth-0 lines' first parts (a machine's label, plain or merged) are want, in order.
export function machineProblems(lines, want) {
  const got = (Array.isArray(lines) ? lines : []).filter((l) => l?.depth === 0).map((l) => l.parts?.[0]);
  return JSON.stringify(got) === JSON.stringify(want) ? [] : [`machine lines ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`];
}

// T10: the machine line holding machineKey, with its block, has a line holding key.
export function underMachineProblems(lines, machineKey, key) {
  const list = Array.isArray(lines) ? lines : [];
  const at = list.findIndex((l) => lineHas(l, machineKey));
  if (at === -1) return [`tree-side.lines has no machine line ${machineKey}`];
  return [list[at], ...blockAfter(list, at)].some((l) => lineHas(l, key)) ? [] : [`${machineKey} holds no line ${key}`];
}

// T3 (U7): in tree-side's lines, `parent` at any depth d (a heading, or the last part of a merged heading: a parent
// folder with one child folder merges with it) whose block holds at depth d+1 exactly one merged agent line per child
// ([name, address]).
export function folderProblems(lines, { parent, children }) {
  const list = Array.isArray(lines) ? lines : [];
  const at = list.findIndex(
    (l) => (l?.kind === "heading" && l.parts?.[0] === parent) || (l?.kind === "merged-heading" && l.parts?.at(-1) === parent),
  );
  if (at === -1) return [`tree-side.lines has no folder heading ${parent}`];
  const d = list[at].depth;
  const block = blockAfter(list, at);
  const out = children.flatMap((child) => mergedChildProblems(block, d + 1, child, "folder", `folder ${parent} has no line ${child[0]}`));
  const names = children.map(([name]) => name);
  for (const l of block.filter((x) => x?.depth === d + 1 && !names.includes(x.parts?.[0])))
    out.push(`folder ${parent} has an extra line ${l.kind === "agent" ? l.target?.address : l.parts?.[0]} at depth ${d + 1}`);
  return out;
}

// T4: where tree-side draws the row of key, from its fixed heights (heading and empty 22, agent 26) and the list's
// padding 6: top + 6 + the rows above + half its own. A key not shown, or a row below maxY (scrolled out), is an error.
// U6 (T7): scrollY, the list's scroll offset (tree-side.scroll's y), moves every row up; a row above top is an error.
// U7: a merged agent line is an agent row (26), a merged heading a heading row (22); a line is found by lineHas.
const TREE_LIST_PAD = 6;
const rowHeight = (l) => (isAgentLine(l) ? 26 : 22);
// A row's top in the scroll area's content (what offset().y counts): the padding, then the rows above.
const contentTop = (list, i) => TREE_LIST_PAD + list.slice(0, i).reduce((s, l) => s + rowHeight(l), 0);
// The index of the line holding key and of its team's last line (every line after it deeper than it), or null.
function teamOf(lines, key) {
  const list = Array.isArray(lines) ? lines : [];
  const first = list.findIndex((l) => lineHas(l, key));
  if (first === -1) return null;
  return { list, first, last: first + blockAfter(list, first).length };
}
// U7 (T7, Q123 C): the px the line holding key and its team take in the list, or null when no line holds it.
export function teamHeight(lines, key) {
  const t = teamOf(lines, key);
  return t && t.list.slice(t.first, t.last + 1).reduce((s, l) => s + rowHeight(l), 0);
}
export function treeRowPoint(lines, key, { top, x, maxY, scrollY = 0 }) {
  const list = Array.isArray(lines) ? lines : [];
  const i = list.findIndex((l) => lineHas(l, key));
  if (i === -1) return { kind: "error", reason: `tree-side.lines has no line ${key}` };
  const y = top + contentTop(list, i) - scrollY + rowHeight(list[i]) / 2;
  if (y > maxY) return { kind: "error", reason: `row ${key} at y ${y} is below ${maxY}, the Agents list's visible bottom` };
  if (y < top) return { kind: "error", reason: `row ${key} at y ${y} is above ${top}, scrolled out of the Agents list` };
  return { kind: "point", point: [x, y] };
}

// U6 (T7): the revealed heading key is a line, open, and tree-side.scroll ({key, y, height}, in the scroll area's
// content, the 6 px padding counted, the 30 px header not) holds its row in view. U7: the line found by lineHas (a merged
// CAO line too); Q123 C: its whole team (every line after it deeper than it) in view as well. #46 (FR2.4): the reveal
// no longer marks the line, and the mark follows the focus, so its mark is not checked here.
export function revealProblems(lines, scroll, key) {
  const team = teamOf(lines, key);
  if (team === null) return [`tree-side.lines has no line ${key}`];
  const { list, first: i, last } = team;
  const out = [];
  if (list[i].folded === true) out.push(`${key} is folded`);
  if (scroll?.key !== key) return [...out, `tree-side.scroll is for ${scroll?.key}, wanted ${key}`];
  if (!Number.isFinite(scroll.y) || !Number.isFinite(scroll.height)) return [...out, "tree-side.scroll has no numeric y and height"];
  const view = `the view ${scroll.y}-${scroll.y + scroll.height}`;
  const rowTop = contentTop(list, i);
  const rowBottom = rowTop + rowHeight(list[i]);
  const teamBottom = contentTop(list, last) + rowHeight(list[last]);
  if (rowTop < scroll.y || rowBottom > scroll.y + scroll.height) out.push(`${key} at ${rowTop}-${rowBottom} is outside ${view}`);
  else if (teamBottom > scroll.y + scroll.height) out.push(`${key} and its team at ${rowTop}-${teamBottom} is outside ${view}`);
  return out;
}

// U6 (T7, C10): a Sessions row's point by its name's place in order (the Sessions order, oldest first): top is the
// first row's centre; an absent name, or a row below maxY (the list's visible bottom), is an error.
export function sessionRowPoint(order, name, { top, pitch, x, maxY }) {
  const i = Array.isArray(order) ? order.indexOf(name) : -1;
  if (i === -1) return { kind: "error", reason: `Sessions has no row ${name}` };
  const y = top + i * pitch;
  if (y > maxY) return { kind: "error", reason: `Sessions row ${name} at y ${y} is below ${maxY}, the list's visible bottom` };
  return { kind: "point", point: [x, y] };
}

// U6 (C10): in cao a Sessions click writes {kind: session, name} and nothing else (no click stamp).
export function selectionProblems(shared, name) {
  const s = shared["caowin.selection"];
  if (s?.kind !== "session" || s.name !== name) return [`caowin.selection is ${JSON.stringify(s ?? null)}, wanted ${name}`];
  const extra = Object.keys(s).filter((k) => k !== "kind" && k !== "name");
  return extra.length ? [`caowin.selection has ${extra.join(", ")} besides kind and name (a click stamp in cao)`] : [];
}

// U6 (T7): caowin.rside open on list (with that list's view read: its at a number), or closed.
export function panelProblems(shared, { open, list }) {
  const r = shared["caowin.rside"];
  const isOpen = r?.open === true;
  if (isOpen !== open) return [`caowin.rside is ${isOpen ? "open" : "closed"}, wanted ${open ? "open" : "closed"}`];
  if (!open) return [];
  const out = r.list === list ? [] : [`caowin.rside shows ${r.list}, wanted ${list}`];
  if (!Number.isFinite(shared[`caowin.${list}View`]?.at)) out.push(`caowin.${list}View.at is not a number`);
  return out;
}

// U6 (T7, Q113 X, probe P7): Herdr lists each toast shown as an overlay "toast" in `herdr-app status` (no text;
// errors stays empty for a failed pane.focus). A toast beyond those of baseline (the overlays at T7's start) is a problem.
const TOAST = "toast";
const toastCount = (overlays) => (Array.isArray(overlays) ? overlays : []).filter((o) => o === TOAST || o?.id === TOAST).length;
export function toastProblems(entries, baseline) {
  const n = toastCount(entries) - toastCount(baseline);
  return n > 0 ? [`${n} new toast${n === 1 ? "" : "s"} shown (overlays ${JSON.stringify(entries)})`] : [];
}

// Q114 B (T7 run 2: a click right after overlay.close landed nowhere): the next click waits until status shows no peek
// in two consecutive polls and the focus back. Focus is status's space, tab, focused_pane and agent (probe 2026-12-18:
// all four null before, during and after a peek in the scratch window; nothing else in status, nor sway's focused,
// changes), compared with their values before the peek. Bounded by PEEK_SETTLE_MS of waiting.
export const PEEK_SETTLE_MS = 15_000;
const FOCUS_FIELDS = ["space", "tab", "focused_pane", "agent"];
export const focusOf = (status) => Object.fromEntries(FOCUS_FIELDS.map((k) => [k, status?.[k] ?? null]));
const settledPoll = (status, focus) =>
  Boolean(status) &&
  !JSON.stringify(status.overlays ?? []).includes(`"${PEEK}"`) &&
  JSON.stringify(focusOf(status)) === JSON.stringify(focus);
// polls: the statuses read since overlay.close (null for a failed read); waited: ms slept so far.
export function peekSettle(polls, focus, waited) {
  if (polls.length >= 2 && polls.slice(-2).every((s) => settledPoll(s, focus))) return { kind: "settled" };
  if (waited < PEEK_SETTLE_MS) return { kind: "wait" };
  const last = polls.at(-1);
  return {
    kind: "timeout",
    reason:
      `peek did not settle after overlay.close (${PEEK_SETTLE_MS} ms): overlays ${JSON.stringify(last?.overlays ?? null)}, ` +
      `focus ${JSON.stringify(focusOf(last))}, wanted ${JSON.stringify(focus)}`,
  };
}

// U6 (T7, probe P3): whether block cao-window-panel is shown in tree. Herdr saves a shown block in
// app/layouts/.state/tree.json as nodes["cao-window-panel"] = {hidden: false} and drops the entry when it is hidden;
// status has no such field. A missing or half-written file reads as hidden.
function treeState(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, "app", "layouts", ".state", "tree.json"), "utf8"))?.nodes ?? {};
  } catch {
    return {};
  }
}
export const panelShown = (root) => treeState(root)[PANEL]?.hidden === false;
// U6 (T7, probe P2): the agents block's saved px size in tree (layout.resize --px records it there), or undefined.
export const agentsPx = (root) => treeState(root).agents?.size?.px;

// T4: agent first above agent second in tree-side.lines, and before it in tree-side.order (what Herdr's keys follow).
export function orderProblems(lines, order, { first, second }) {
  const list = Array.isArray(lines) ? lines : [];
  const at = (a) => list.findIndex((l) => isAgentLine(l) && l.target?.address === a);
  const out = [first, second].filter((a) => at(a) === -1).map((a) => `tree-side.lines has no agent line for ${a}`);
  if (!out.length && at(first) > at(second)) out.push(`tree-side.lines has ${first} after ${second}`);
  if (!Array.isArray(order)) return [...out, "tree-side.order is not a list"];
  const missing = [first, second].filter((a) => !order.includes(a)).map((a) => `tree-side.order has no ${a}`);
  if (!missing.length && order.indexOf(first) > order.indexOf(second)) missing.push(`tree-side.order has ${first} after ${second}`);
  return [...out, ...missing];
}

// T4: heading key marked folded (nothing deeper right under it) or open (a deeper line right under it). U7: also a
// merged heading holding key (lineHas); a merged agent line is never a fold target [Q117 A].
export function foldProblems(lines, key, folded) {
  const list = Array.isArray(lines) ? lines : [];
  const i = list.findIndex((l) => (l?.kind === "heading" || l?.kind === "merged-heading") && lineHas(l, key));
  if (i === -1) return [`tree-side.lines has no heading ${key}`];
  const h = list[i];
  if ((h.folded === true) !== folded)
    return [`heading ${key} is ${h.folded === true ? "folded" : "open"}, wanted ${folded ? "folded" : "open"}`];
  const next = list[i + 1];
  const under = next !== undefined && next.depth > h.depth;
  if (folded && under) return [`folded heading ${key} still shows ${next.kind === "agent" ? next.target?.address : next.parts?.[0]}`];
  if (!folded && !under) return [`open heading ${key} shows nothing under it`];
  return [];
}

// U7 (T8): the line holding key is of that kind with those parts and, when given, those keys, that target address and
// that depth.
export function mergedProblems(lines, { key, kind, parts, keys, address, depth }) {
  const l = (Array.isArray(lines) ? lines : []).find((x) => lineHas(x, key));
  if (!l) return [`tree-side.lines has no line ${key}`];
  const out = [];
  if (l.kind !== kind) out.push(`line ${key} is a ${l.kind}, wanted ${kind}`);
  if (JSON.stringify(l.parts) !== JSON.stringify(parts))
    out.push(`line ${key} reads ${JSON.stringify(l.parts)}, wanted ${JSON.stringify(parts)}`);
  if (keys !== undefined && JSON.stringify(l.keys) !== JSON.stringify(keys))
    out.push(`line ${key} holds keys ${JSON.stringify(l.keys)}, wanted ${JSON.stringify(keys)}`);
  if (address !== undefined && l.target?.address !== address) out.push(`line ${key} holds ${l.target?.address}, wanted ${address}`);
  if (depth !== undefined && l.depth !== depth) out.push(`line ${key} is at depth ${l.depth}, wanted ${depth}`);
  return out;
}

// U7 (T8): the lines one level under the line holding key (in its block) are exactly wanted, in order; each is named
// by its target address, else its key (so helpers:<starter> names a helpers line).
export function underProblems(lines, key, wanted) {
  const list = Array.isArray(lines) ? lines : [];
  const at = list.findIndex((l) => lineHas(l, key));
  if (at === -1) return [`tree-side.lines has no line ${key}`];
  const got = blockAfter(list, at)
    .filter((l) => l?.depth === list[at].depth + 1)
    .map((l) => l.target?.address ?? l.key);
  return JSON.stringify(got) === JSON.stringify(wanted) ? [] : [`under ${key}: ${JSON.stringify(got)}, wanted ${JSON.stringify(wanted)}`];
}

// T5 (U5): CAO session cao-t5's stand-ins by their CAO names (cao.window; a window equal to the CAO terminal id would
// not be a name), and the context text w6 prints in its finished turn.
export const T5 = {
  session: "cao-t5",
  supervisor: "sup-t5",
  done: "w6-t5",
  working: "w5-t5",
  context: "37% until auto-compact",
  percent: 37,
};

// T5 (U7): in tree-side's lines, `cao-t5 <dot> supervisor` (FR13.13), the merged agent line holding cao:cao-t5 at d0, is
// sup-t5 (s5) with no context left, and w6 (done) is above w5 (working) at d1 right under it; one line each for w5 and
// for n5 (`r5 <dot> main`); w5 once in the order, sup-t5 not; cao-alpha's merged line has the row name developer
// (agentName: its profile from caowin.cache, Q93 A); context left 37 on w6, none on w5.
// U10: depth, the depth cao-t5's line is wanted at (one under cao-local's machine heading, machineBase), 0 by default.
export function caoTeamProblems(lines, order, { s5, w5, n5, depth = 0 }) {
  const list = Array.isArray(lines) ? lines : [];
  const key = `cao:${T5.session}`;
  const at = list.findIndex((l) => lineHas(l, key));
  if (at === -1) return [`tree-side.lines has no line ${key}`];
  const sup = list[at];
  const block = blockAfter(list, at);
  const out = [];
  const want = `${T5.session} ${DOT} supervisor`;
  if (sup.kind !== "merged-agent" || sup.depth !== depth || lineText(sup) !== want)
    out.push(`${key} is a ${sup.kind} ${lineText(sup)} at depth ${sup.depth}, wanted ${want}, a merged agent line at depth ${depth}`);
  if (sup.target?.address !== s5) out.push(`${want} holds ${sup.target?.address}, wanted ${T5.supervisor} (${s5})`);
  const named = (name) => block.find((l) => l?.kind === "agent" && l.parts?.[0] === name);
  for (const name of [T5.done, T5.working]) if (named(name)?.depth !== sup.depth + 1) out.push(`${T5.session} has no ${name} at depth 1`);
  if (named(T5.done) && named(T5.working) && block.indexOf(named(T5.done)) > block.indexOf(named(T5.working)))
    out.push(`${T5.done} is not above ${T5.working}`);
  for (const [name, address] of [
    [T5.working, w5],
    ["n5", n5],
  ]) {
    const n = list.filter((l) => l?.target?.address === address).length;
    if (n !== 1) out.push(`${n} lines for ${name} (${address}), wanted 1`);
  }
  if (named(T5.working) && named(T5.working).target?.address !== w5) out.push(`${T5.working} is not at ${w5}`);
  if (!list.some((l) => l?.kind === "merged-agent" && lineText(l) === `r5 ${DOT} main` && l.target?.address === n5))
    out.push(`n5 is not r5 ${DOT} main`);
  if (!Array.isArray(order)) out.push("tree-side.order is not a list");
  else {
    const n = order.filter((a) => a === w5).length;
    if (n !== 1) out.push(`tree-side.order has ${T5.working} ${n} times, wanted once`);
    if (order.includes(sup.target?.address)) out.push(`tree-side.order has ${T5.supervisor}, which has no pane`);
  }
  const alpha = list.find((l) => lineHas(l, "cao:cao-alpha"));
  if (alpha?.kind !== "merged-agent" || alpha.agentName !== "developer")
    out.push("cao-alpha shows no developer (the profile from caowin.cache)");
  for (const [name, line, percent] of [
    [T5.done, named(T5.done), T5.percent],
    [T5.supervisor, sup, null],
    [T5.working, named(T5.working), null],
  ])
    if (line && line.contextPercent !== percent) out.push(`${name} shows ${line.contextPercent}, wanted ${percent}`);
  return out;
}

// T6 (U9): the names T6's stand-ins get (s6 by space.new, the others by hc run --name) and the folder s6 works in: a6
// sorts before T3's notes and T4's keys, so T6's rows sit in the visible part of the list (clicks and screenshot).
export const T6 = { folder: "a6", starter: "s6", idle: "h6a", blocked: "h6b", orphan: "o6" };

// T6: in tree-side's lines, right under s6 (depth d) the helpers line at d+1 (`2 helpers` shown, `1 helper` folded),
// then h6b (blocked) and, when shown, h6a, at d+1; h6a nowhere while folded; o6 an agent line right under the folder
// heading dir:|<dir>, not nested; the order has s6 and none of h6a, h6b, o6 (no pane).
// U7: s6 may be its own line or a merged agent line; the folder heading is found by lineHas (a merged heading too).
export function subAgentProblems(lines, order, { starter, blocked, idle, orphan, dir, folded }) {
  const list = Array.isArray(lines) ? lines : [];
  const at = list.findIndex((l) => isAgentLine(l) && l.target?.address === starter);
  if (at === -1) return [`tree-side.lines has no agent line for ${T6.starter} (${starter})`];
  const d = list[at].depth;
  const out = [];
  const helpers = list[at + 1];
  const text = folded ? "1 helper" : "2 helpers";
  if (helpers?.key !== `helpers:${starter}` || helpers.depth !== d + 1)
    out.push(`the line right under ${T6.starter} is not helpers:${starter} at depth ${d + 1}`);
  else {
    if (helpers.parts?.[0] !== text) out.push(`helpers:${starter} reads ${helpers.parts?.[0]}, wanted ${text}`);
    if ((helpers.folded === true) !== folded)
      out.push(`helpers:${starter} is ${helpers.folded ? "folded" : "shown"}, wanted ${folded ? "folded" : "shown"}`);
  }
  const subs = folded
    ? [[blocked, T6.blocked]]
    : [
        [blocked, T6.blocked],
        [idle, T6.idle],
      ];
  subs.forEach(([address, name], i) => {
    const l = list[at + 2 + i];
    if (l?.target?.address !== address || l.depth !== d + 1 || l.parts?.[0] !== name)
      out.push(`${name} (${address}) is not line ${i + 2} under ${T6.starter} at depth ${d + 1}`);
  });
  if (folded && list.some((l) => l?.target?.address === idle)) out.push(`${T6.idle} still shows while folded`);
  const o = list.findIndex((l) => l?.kind === "agent" && l.target?.address === orphan);
  const h = list.findIndex((l) => lineHas(l, `dir:|${dir}`));
  if (o === -1) out.push(`tree-side.lines has no line for ${T6.orphan} (${orphan})`);
  else if (h === -1 || o < h || list[o].depth !== list[h].depth + 1 || list.slice(h + 1, o).some((l) => l.depth <= list[h].depth))
    out.push(`${T6.orphan} is not under dir:|${dir}`);
  else if (list[o].parts?.[0] !== T6.orphan) out.push(`${T6.orphan} (${orphan}) reads ${list[o].parts?.[0]}`);
  if (!Array.isArray(order)) return [...out, "tree-side.order is not a list"];
  if (!order.includes(starter)) out.push(`tree-side.order has no ${T6.starter}`);
  for (const [address, name] of [
    [idle, T6.idle],
    [blocked, T6.blocked],
    [orphan, T6.orphan],
  ])
    if (order.includes(address)) out.push(`tree-side.order has ${name}, which has no pane`);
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

// The overlays shown (ids or records), or throws when status cannot be read; overlays() as text, matched by id text.
function overlayList(ctx) {
  const s = readStatus(ctx.run, ctx.runIsoFn);
  if (s.problem) throw new Error(s.problem);
  return s.status.overlays ?? [];
}
const overlays = (ctx) => JSON.stringify(overlayList(ctx));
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

// Herdr's first-run welcome (BR2.3, #33 FR2): while it is listed, for up to WELCOME_WAIT_MS, one close input at a time
// (a click on its x, then Esc, in turn), each followed by up to CLOSE_POLL_MS of overlay reads before the next (C1), so
// a slow close never gets a second click on what lies under it. Only a clean status read that lists it earns an input
// (a failed read is read again); not listed: no input. C5 reports ctx.welcomeProblem when it stays.
async function dismissWelcome(ctx) {
  // "listed", "gone", or ": <error>" when status could not be read
  const look = () => {
    try {
      return overlays(ctx).includes(WELCOME) ? "listed" : "gone";
    } catch (e) {
      return `: ${e.message}`;
    }
  };
  try {
    if (!ctx.rect) return;
    const start = ctx.now();
    const left = () => ctx.now() - start < WELCOME_WAIT_MS;
    // a clean read: a failed one is read again until one answers or time is up, so no input goes out blind (FR2.2)
    const clean = async () => {
      let seen = look();
      while (seen.startsWith(":") && left()) {
        await ctx.sleep(STEP_MS);
        seen = look();
      }
      return seen;
    };
    let inputs = 0;
    let seen = await clean();
    while (seen === "listed" && left()) {
      if (inputs++ % 2 === 0) {
        await ctx.pointer.move(ctx.rect.x + AT.welcomeClose[0], ctx.rect.y + AT.welcomeClose[1]);
        await ctx.pointer.click();
      } else must(ctx.runIsoFn(ctx.run, "wtype", ["-s", "400", "-k", "Escape"]), "wtype -k Escape");
      // C1: up to CLOSE_POLL_MS of reads for it to go before anything else; then a clean read decides the next input
      await poll(() => (look() === "gone" ? [] : ["listed or unread"]), ctx.sleep, CLOSE_POLL_MS);
      seen = await clean();
    }
    const ms = ctx.now() - start;
    if (seen === "gone") {
      if (inputs > 1) ctx.log(`note welcome: closed after ${inputs} close inputs, ${ms} ms`);
      return;
    }
    if (inputs > 1) ctx.log(`note welcome: still listed after ${inputs} close inputs, ${ms} ms`);
    ctx.welcomeProblem =
      seen === "listed"
        ? `${WELCOME} still listed after ${WELCOME_WAIT_MS / 1000} s of close attempts (${inputs} close inputs)`
        : `${WELCOME} unknown: status not readable for ${WELCOME_WAIT_MS / 1000} s${seen}`;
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
  if (overlays(ctx).includes(WELCOME))
    return [ctx.welcomeProblem ?? `${WELCOME} is still listed: Herdr's welcome overlay was not dismissed`];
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

// W0: every way out of C7, a failure included, closes a form left open (Close, then Discard on its question), so one
// failure does not break the cases after it.
async function c7(ctx, notes) {
  try {
    return await c7Launch(ctx, notes);
  } finally {
    if (isOpen(ctx)) await click(ctx, AT.close);
    if (isOpen(ctx)) await click(ctx, AT.discard);
  }
}

// W0: the profile is chosen once dlChooseProfile sends GET /agents/profiles/<name>; not seen in time (an Enter lost to
// the race), C7 clears the field and types it again once.
async function c7Launch(ctx, notes) {
  await openForm(ctx);
  const from = ctx.fake.requests.length;
  const want = `/agents/profiles/${ctx.profile}`;
  const chose = () => (ctx.fake.requests.slice(from).some((r) => r.method === "GET" && r.path === want) ? [] : ["no"]);
  await click(ctx, AT.profile);
  await keys(ctx, ctx.profile, "-k", "Return"); // the one match is highlighted; Enter chooses it (comboStep)
  if ((await poll(chose, ctx.sleep)).length) {
    notes.push(`C7: no GET ${want} after Enter in Profile; typed it again once`);
    await click(ctx, AT.profile);
    const clear = Array.from(ctx.profile, () => ["-k", "BackSpace"]).flat(); // whatever part of the name arrived
    await keys(ctx, ...clear, ctx.profile, "-k", "Return");
    if ((await poll(chose, ctx.sleep)).length) return [`the fake server got no GET ${want} after Enter in Profile (typed twice)`];
  }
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
  const [r1, r2] = startNormalAgents(ctx.run, { runIsoFn: ctx.runIsoFn, list });
  layoutSwitch(ctx, "tree");
  // U7: each worktree holds one agent, so it is that agent's merged line
  const want = {
    repo: "r",
    worktrees: [
      ["main", r1],
      ["feat-x", r2],
    ],
  };
  // U10: r sits under This computer's machine heading (cao-local is always configured here)
  const problems = await poll(() => {
    const lines = readShared(ctx.run.root)["tree-side.lines"];
    const base = machineBase(lines, "machine:");
    return [...statusCheck("tree")(ctx), ...(base.kind === "depth" ? repoProblems(lines, { ...want, depth: base.depth }) : [base.reason])];
  }, ctx.sleep);
  const tree = shot(ctx, "T2-tree");
  layoutSwitch(ctx, "cao");
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...(tree.problem ? [tree.problem] : []), ...statusCheck("cao")(ctx)];
}

// T3: scratch folders notes/a and notes/b under the run's root (not in git), one stand-in in each, tree shown until
// tree-side nests them notes > a, b at whatever depth the other agents' folders put notes, then back to cao. U7: a and
// b each hold one agent, so each is that agent's merged line.
async function t3(ctx) {
  const made = makeScratchFolders(ctx.run.root, ["notes/a", "notes/b"]);
  if (made.kind !== "folders") return [made.reason];
  const [a, b] = made.paths;
  const list = [
    ["f-a", "idle", a],
    ["f-b", "working", b],
  ];
  const [fa, fb] = startNormalAgents(ctx.run, { runIsoFn: ctx.runIsoFn, list });
  layoutSwitch(ctx, "tree");
  const want = {
    parent: "notes",
    children: [
      ["a", fa],
      ["b", fb],
    ],
  };
  const problems = await poll(
    () => [...statusCheck("tree")(ctx), ...folderProblems(readShared(ctx.run.root)["tree-side.lines"], want)],
    ctx.sleep,
  );
  const tree = shot(ctx, "T3-tree");
  layoutSwitch(ctx, "cao");
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...(tree.problem ? [tree.problem] : []), ...statusCheck("cao")(ctx)];
}

// T4: scratch folder keys under the run's root, k-idle started before k-blocked; tree shown until k-blocked sorts above
// k-idle in the lines and in the order sent to Herdr; then a click on the keys heading (at its computed row) folds it,
// with both agents still in the order (Q88 A), and a second click unfolds it. Every outcome leaves keys open, if a
// click can, and switches back to cao.
const treeProbe = (ctx) => {
  const s = readShared(ctx.run.root);
  return { lines: s["tree-side.lines"], order: s["tree-side.order"] };
};
const treeGeometry = () => ({ top: AT.treeListTop, x: AT.treeRowX, maxY: AT.treeListBottom });

async function clickFold(ctx, key, folded) {
  const row = treeRowPoint(treeProbe(ctx).lines, key, treeGeometry());
  if (row.kind === "error") return [row.reason];
  await click(ctx, row.point);
  const problems = await poll(() => foldProblems(treeProbe(ctx).lines, key, folded), ctx.sleep);
  return problems.length ? [...problems, `clicked (${row.point[0]}, ${row.point[1]})`] : [];
}

async function t4Steps(ctx, key, want) {
  const order = await poll(() => {
    const p = treeProbe(ctx);
    return [...statusCheck("tree")(ctx), ...orderProblems(p.lines, p.order, want)];
  }, ctx.sleep);
  if (order.length) return order;
  const fold = await clickFold(ctx, key, true);
  if (fold.length) return fold;
  const kept = [want.first, want.second].filter((a) => !(treeProbe(ctx).order ?? []).includes(a));
  const shut = shot(ctx, "T4-folded");
  const unfold = await clickFold(ctx, key, false);
  return [
    ...kept.map((a) => `tree-side.order lost ${a} while keys was folded (Q88 A)`),
    ...unfold,
    ...(shut.problem ? [shut.problem] : []),
  ];
}

async function t4(ctx) {
  const made = makeScratchFolders(ctx.run.root, ["keys"]);
  if (made.kind !== "folders") return [made.reason];
  const [dir] = made.paths;
  const list = [
    ["k-idle", "idle", dir],
    ["k-blocked", "blocked", dir],
  ];
  const [idle, blocked] = startNormalAgents(ctx.run, { runIsoFn: ctx.runIsoFn, list });
  const key = `dir:|${dir}`;
  layoutSwitch(ctx, "tree");
  let problems;
  try {
    problems = await t4Steps(ctx, key, { first: blocked, second: idle });
  } catch (e) {
    problems = [e.message];
  }
  try {
    if (foldProblems(treeProbe(ctx).lines, key, true).length === 0) await clickFold(ctx, key, false);
  } catch (e) {
    problems.push(`keys left folded: ${e.message}`);
  }
  layoutSwitch(ctx, "cao");
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...statusCheck("cao")(ctx)];
}

// T5 (U5): a scratch repository r5 with worktree r5-feat-x; CAO session cao-t5 on cao-local: supervisor s5 and worker
// w6 with no pane (w6 runs one working-to-done turn and prints Claude Code's context text, so tree-side reads it),
// worker w5 with a pane in r5-feat-x (a Herdr agent at a CAO address: drawn once, as CAO); a normal n5 in r5. Tree is
// shown until caoTeamProblems is empty; every outcome after that switches back to cao.
async function t5(ctx) {
  const { main, worktree } = makeScratchRepo(ctx.run.root, { runGit: ctx.runGit, name: "r5" });
  const worker = (id) => ({ "cao.caller": "s5", "cao.profile": "developer", "cao.window": id });
  const address = {}; // U7: s5's address, which `cao-t5 <dot> supervisor` holds (hc run prints {address, ...})
  for (const [id, opts] of [
    ["s5", { labels: { "cao.profile": "supervisor", "cao.window": T5.supervisor } }],
    ["w6", { state: ["working", "done"], text: T5.context, labels: worker(T5.done) }],
  ]) {
    const r = ctx.runIsoFn(ctx.run, "hc", standInArgs(T5.session, id, opts));
    must(r, `stand-in ${T5.session}/${id}`);
    address[id] = JSON.parse(r.stdout).address;
  }
  const labels = { "cao.session": T5.session, "cao.terminal_id": "w5", ...worker(T5.working) };
  const w5 = startCaoPane(ctx.run, { name: "w5", state: "working", folder: worktree, labels }, { runIsoFn: ctx.runIsoFn });
  const [n5] = startNormalAgents(ctx.run, { runIsoFn: ctx.runIsoFn, list: [["n5", "idle", main]] });
  layoutSwitch(ctx, "tree");
  let problems;
  try {
    problems = await poll(() => {
      const p = treeProbe(ctx);
      const base = machineBase(p.lines, "machine:cao-local"); // U10: cao-t5 sits under cao-local's machine heading
      if (base.kind !== "depth") return [base.reason];
      return [...statusCheck("tree")(ctx), ...caoTeamProblems(p.lines, p.order, { s5: address.s5, w5, n5, depth: base.depth })];
    }, ctx.sleep);
    const tree = shot(ctx, "T5-tree");
    if (tree.problem) problems.push(tree.problem);
  } finally {
    layoutSwitch(ctx, "cao");
  }
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...statusCheck("cao")(ctx)];
}

// T6 (U9): the overlay a terminal.peek shows in herdr-app status (spec T6 step 4).
const PEEK = "layout";

// T6 after the stand-ins are up: the shown tree, a click on h6a peeks (closed again), helpers folded by the layout
// option (setLayoutOption), then two clicks on the helpers line unfold and fold it. Screenshots shown and folded.
async function t6Steps(ctx, want) {
  const check = (folded) => () => {
    const p = treeProbe(ctx);
    return [...statusCheck("tree")(ctx), ...subAgentProblems(p.lines, p.order, { ...want, folded })];
  };
  let problems = await poll(check(false), ctx.sleep);
  if (problems.length) return problems;
  const tree = shot(ctx, "T6-tree");
  const row = treeRowPoint(treeProbe(ctx).lines, `agent:${want.idle}`, treeGeometry());
  if (row.kind === "error") return [row.reason];
  await click(ctx, row.point);
  const peek = await poll(
    () => (overlays(ctx).includes(PEEK) ? [] : [`no peek after a click on ${T6.idle} (overlays ${overlays(ctx)})`]),
    ctx.sleep,
  );
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "overlay.close"]), "overlay.close");
  if (peek.length) return peek;
  const set = setLayoutOption(ctx.run.root, "tree", "helpers", "folded");
  if (set.kind === "error") return [set.reason];
  problems = await poll(check(true), ctx.sleep);
  if (problems.length) return problems;
  for (const folded of [false, true]) {
    const at = treeRowPoint(treeProbe(ctx).lines, `helpers:${want.starter}`, treeGeometry());
    if (at.kind === "error") return [at.reason];
    await click(ctx, at.point);
    problems = await poll(check(folded), ctx.sleep);
    if (problems.length) return [...problems, `clicked helpers:${want.starter} at (${at.point[0]}, ${at.point[1]})`];
  }
  const shut = shot(ctx, "T6-folded");
  return [tree.problem, shut.problem].filter(Boolean);
}

// T6 (U9): s6 in folder a6 (checked to have no parent, P7), sub-agents h6a (idle) and h6b (blocked) started by hc run
// --parent s6, and o6 started by a quiet sh terminal (P3: an outlived child goes with terminal.kill), so o6 is an
// orphan under a6. Every outcome after the first hc run sets helpers back to show, kills what it started (it may be
// gone) and switches back to cao.
async function t6(ctx) {
  const made = makeScratchFolders(ctx.run.root, [T6.folder]);
  if (made.kind !== "folders") return [made.reason];
  const [dir] = made.paths;
  const [starter] = startNormalAgents(ctx.run, { runIsoFn: ctx.runIsoFn, list: [[T6.starter, "idle", dir]] });
  const ls = ctx.runIsoFn(ctx.run, "hc", ["ls", "--json"]);
  must(ls, "hc ls --json");
  const parent = JSON.parse(ls.stdout).terminals?.find((t) => t?.address === starter)?.parent;
  if (parent) return [`${T6.starter} (${starter}) has parent ${parent}: a space.new stand-in would be a sub-agent (P7)`];
  const started = [];
  const add = (args) => {
    const address = startTerminal(ctx.run, args, { runIsoFn: ctx.runIsoFn });
    started.push(address); // kept the moment hc returns it, so a later failure still kills it
    return address;
  };
  let problems;
  try {
    const idle = add(subAgentArgs(starter, "idle", { name: T6.idle }));
    const blocked = add(subAgentArgs(starter, "blocked", { name: T6.blocked }));
    const orphan = add(subAgentArgs(add(quietArgs(dir)), "idle", { name: T6.orphan, folder: dir }));
    layoutSwitch(ctx, "tree");
    problems = await t6Steps(ctx, { starter, idle, blocked, orphan, dir });
  } catch (e) {
    problems = [e.message];
  } finally {
    const back = setLayoutOption(ctx.run.root, "tree", "helpers", "show");
    if (back.kind === "error") problems.push(back.reason);
    for (const a of started) {
      try {
        ctx.runIsoFn(ctx.run, "herdr-app", ["do", "terminal.kill", "--terminal", a]);
      } catch {
        // it may be gone already; the run's teardown stops the scratch core anyway
      }
    }
    try {
      layoutSwitch(ctx, "cao");
    } catch (e) {
      problems.push(e.message);
    }
  }
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...statusCheck("cao")(ctx)];
}

// T7 (U6): CAO session cao-t7's stand-ins, supervisor s7 and worker w7 (caller s7), no pane. U7: a third, o7, with no
// caller, so cao-t7 has two top-level agents and stays a heading of its own (not merged with s7).
export const T7 = { session: "cao-t7", supervisor: "s7", worker: "w7", other: "o7" };
const T7_KEY = `cao:${T7.session}`;
// The Sessions order (probe P4: oldest first, sortSessions): the fixture CAO sessions, then the ones C7 and T5 start,
// then session (T7's, or T8's once T7 has killed its own).
const sessionsOrder = (ctx, session) => [...ctx.names, `cao-${C7_NAME}`, T5.session, session];
// size: AT.agents120 or AT.agents131, the agents block resized to that px.
const sessionsGeometry = (size) => ({ top: size.sessionsTop, pitch: AT.sessionPitch, x: AT.sessionX, maxY: size.sessionsBottom });
const resizedGeometry = (size, scrollY) => ({ top: size.listTop, x: AT.treeRowX, maxY: size.listBottom, scrollY });
const resizeAgents = (ctx, args) =>
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "layout.resize", "--id", "agents", ...args]), `layout.resize agents ${args.join(" ")}`);
// After a --px resize: poll until Herdr has saved that size, then settle (the Sessions rows move with it).
async function resized(ctx, px) {
  const problems = await poll(
    () => (agentsPx(ctx.run.root) === px ? [] : [`agents is ${agentsPx(ctx.run.root)} px, wanted ${px}`]),
    ctx.sleep,
  );
  if (!problems.length) await ctx.sleep(SETTLE_MS);
  return problems;
}
const panelCheck = (ctx, want) => {
  const shown = panelShown(ctx.run.root);
  return [
    ...panelProblems(readShared(ctx.run.root), want),
    ...(shown === want.open ? [] : [`block ${PANEL} is ${shown ? "shown" : "hidden"}, wanted ${want.open ? "shown" : "hidden"}`]),
  ];
};
const revealCheck = (ctx) => () => {
  const s = readShared(ctx.run.root);
  return [...revealProblems(s["tree-side.lines"], s["tree-side.scroll"], T7_KEY), ...foldProblems(s["tree-side.lines"], T7_KEY, false)];
};

// Q113 X: the opposite of poll: checks for up to ms and returns the first problems seen (a late toast too), else [].
const ERROR_WATCH_MS = 2_000;
async function watch(check, sleep, ms = ERROR_WATCH_MS) {
  for (let waited = 0; ; waited += STEP_MS) {
    const problems = await check();
    if (problems.length || waited >= ms) return problems;
    await sleep(STEP_MS);
  }
}
// U7 review (negative control 2026-12-21T13-59-49-082Z): status gives a toast no identity, so a toast still shown at a
// case's start (T7's, at T8's) would hide a new one in its place. T7 and T8 start once no toast shows (bounded): their
// baseline then holds none. Returns that status read, or throws.
const TOAST_CLEAR_MS = 15_000;
async function toastFreeStatus(ctx, who) {
  let s;
  const problems = await poll(
    () => {
      s = readStatus(ctx.run, ctx.runIsoFn);
      if (s.problem) return [s.problem];
      const shown = JSON.stringify(s.status.overlays);
      return toastCount(s.status.overlays)
        ? [`a toast still shown before ${who}'s first click after ${TOAST_CLEAR_MS} ms (overlays ${shown})`]
        : [];
    },
    ctx.sleep,
    TOAST_CLEAR_MS,
  );
  if (problems.length) throw new Error(problems[0]);
  return s.status;
}
// T7's error check (P7): a toast beyond T7's start baseline, or any status error (statusProblems), named by where.
// layout: the layout status must show (C10 passes cao).
const t7ErrorCheck = (ctx, baseline, where, layout = "tree") =>
  watch(() => {
    const s = readStatus(ctx.run, ctx.runIsoFn);
    const problems = s.problem ? [s.problem] : [...toastProblems(s.status.overlays, baseline), ...statusProblems(s.status, layout)];
    return problems.map((p) => `${where}: ${p}`);
  }, ctx.sleep);
// overlay.close (as T6), then the settle wait (Q114 B): status polled SETTLE_POLL_MS apart until peekSettle says
// settled against focus (the focus fields before the peek); its timeout fails with its own message and a screenshot
// (shotName: T8 names its own).
const SETTLE_POLL_MS = 250;
async function closePeek(ctx, focus, shotName = "T7-peek-settle") {
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "overlay.close"]), "overlay.close");
  const polls = [];
  for (let waited = 0; ; waited += SETTLE_POLL_MS) {
    polls.push(readStatus(ctx.run, ctx.runIsoFn).status ?? null);
    const step = peekSettle(polls, focus, waited);
    if (step.kind === "settled") return [];
    if (step.kind === "timeout") {
      const s = shot(ctx, shotName);
      return [`${step.reason}; screenshot ${s.file}`, ...(s.problem ? [s.problem] : [])];
    }
    await ctx.sleep(SETTLE_POLL_MS);
  }
}
// Q113 X: after a Sessions click on the no-pane cao-t7: no toast or error, a peek opened (P7 d), then closed (P7 e),
// since an open peek is modal and the next click would only close it (P7 f).
// where: the click, for the problems; shotName: the settle timeout's screenshot (T8 names its own); layout: as
// t7ErrorCheck (C10: cao).
async function t7AfterSessionsClick(
  ctx,
  baseline,
  focus,
  where = `after the Sessions click on ${T7.session}`,
  shotName = undefined,
  layout = "tree",
) {
  const errors = await t7ErrorCheck(ctx, baseline, where, layout);
  if (errors.length) return errors;
  const peek = await poll(() => (overlays(ctx).includes(PEEK) ? [] : [`no peek ${where}`]), ctx.sleep);
  return peek.length ? peek : closePeek(ctx, focus, shotName);
}

// T7 after the stand-ins are up and tree is shown (Q109 A): agents resized so the team is below the visible list; a
// click on cao-t7's Sessions row reveals it (in view, open, tree-side.scroll; #46: not marked for it); a click on the now visible
// heading (its point from tree-side.scroll) folds it; a second Sessions click unfolds and reveals it again; then
// Schedules opens the panel, Workflows switches, Workflows again closes it. Screenshots revealed and panel open.
// U7 (Q123 C): the size is AT.agents131, made for cao-t7's whole team (s7, w7 under it, o7) measured in tree-side.lines;
// T7 checks that team still fits it before the resize, and each reveal checks the whole team is in view.
// Q113 X: after each Sessions click no toast or error, then the peek of the no-pane cao-t7 opened and closed
// (t7AfterSessionsClick); after the panel clicks the error check once more. The baseline is the overlays at T7's start.
// shortcut: the second reveal's scroll check reads tree-side.scroll, which may still hold the first reveal's equal
// value; add a per-reveal stamp to the probe if a regression ever hides behind it.
async function t7Steps(ctx, state) {
  const start = await toastFreeStatus(ctx, "T7");
  const baseline = start.overlays ?? [];
  state.focus = focusOf(start); // Q114 B: "focus back" after each peek's close means these values again
  const size = AT.agents131;
  // the whole team drawn (each stand-in a line), then its height against the size
  let problems = await poll(() => {
    const lines = treeProbe(ctx).lines ?? [];
    if (!lines.some((l) => lineHas(l, T7_KEY))) return [`tree-side.lines has no line ${T7_KEY}`];
    return state.started.filter((a) => !lines.some((l) => l?.target?.address === a)).map((a) => `tree-side.lines has no line for ${a}`);
  }, ctx.sleep);
  if (problems.length) return problems;
  const need = teamHeight(treeProbe(ctx).lines, T7_KEY) + AT.agentsChrome;
  if (need > size.px) return [`T7 budget: ${T7.session}'s team needs the agents block at ${need} px, it is resized to ${size.px}`];
  resizeAgents(ctx, ["--px", String(size.px)]);
  state.resized = true;
  // the Sessions rows move with the resize (header y 248 before, 458 after): click only once Herdr has it, and settled
  problems = await resized(ctx, size.px);
  if (problems.length) return problems;
  const row = sessionRowPoint(sessionsOrder(ctx, T7.session), T7.session, sessionsGeometry(size));
  if (row.kind === "error") return [row.reason];
  await click(ctx, row.point);
  problems = await poll(revealCheck(ctx), ctx.sleep);
  const revealed = shot(ctx, "T7-reveal"); // also on a failed reveal: where the click landed
  if (problems.length) return [...problems, `clicked (${row.point[0]}, ${row.point[1]})`];
  problems = await t7AfterSessionsClick(ctx, baseline, state.focus);
  if (problems.length) return problems;
  const s = readShared(ctx.run.root);
  const head = treeRowPoint(s["tree-side.lines"], T7_KEY, resizedGeometry(size, s["tree-side.scroll"].y));
  if (head.kind === "error") return [head.reason];
  await click(ctx, head.point);
  problems = await poll(() => foldProblems(treeProbe(ctx).lines, T7_KEY, true), ctx.sleep);
  if (problems.length) return [...problems, `clicked (${head.point[0]}, ${head.point[1]})`];
  await click(ctx, row.point);
  problems = await poll(revealCheck(ctx), ctx.sleep);
  if (problems.length) return [...problems.map((p) => `after the second Sessions click: ${p}`)];
  problems = await t7AfterSessionsClick(ctx, baseline, state.focus);
  if (problems.length) return problems;
  let panel = null;
  for (const [at, want] of [
    [size.flows, { open: true, list: "flows" }],
    [size.workflows, { open: true, list: "workflows" }],
    [size.workflows, { open: false }],
  ]) {
    await click(ctx, at);
    problems = await poll(() => panelCheck(ctx, want), ctx.sleep);
    if (problems.length) return problems;
    panel ??= shot(ctx, "T7-panel"); // Schedules open, the team revealed, the two buttons
  }
  problems = await t7ErrorCheck(ctx, baseline, "after the panel clicks");
  return [...problems, revealed.problem, panel.problem].filter(Boolean);
}

// T7 (U6): every outcome after the first stand-in closes an open peek first (Q113 X: it is modal and may cover the
// panel buttons), then the panel (its own button, while the points hold), then undoes the resize, kills what it
// started (it may be gone) and switches back to cao; each step on its own.
async function t7(ctx) {
  const state = { started: [], resized: false };
  let problems;
  try {
    for (const [id, labels] of [
      [T7.supervisor, { "cao.profile": "supervisor", "cao.window": T7.supervisor }],
      [T7.worker, { "cao.caller": T7.supervisor, "cao.profile": "developer", "cao.window": T7.worker }],
      [T7.other, { "cao.profile": "developer", "cao.window": T7.other }],
    ])
      state.started.push(startTerminal(ctx.run, standInArgs(T7.session, id, { labels }), { runIsoFn: ctx.runIsoFn }));
    layoutSwitch(ctx, "tree");
    problems = await t7Steps(ctx, state);
  } catch (e) {
    problems = [e.message];
  }
  try {
    // the same settle wait before the panel click below (focus as at T7's start; T7 opens a peek only after reading it)
    if (overlays(ctx).includes(PEEK)) problems.push(...(await closePeek(ctx, state.focus)).map((p) => `closing the peek: ${p}`));
  } catch (e) {
    problems.push(`closing the peek: ${e.message}`);
  }
  try {
    const rside = readShared(ctx.run.root)["caowin.rside"];
    if (rside?.open === true) {
      await click(ctx, rside.list === "workflows" ? AT.agents131.workflows : AT.agents131.flows);
      problems.push(...(await poll(() => panelCheck(ctx, { open: false }), ctx.sleep)).map((p) => `closing the panel: ${p}`));
    }
  } catch (e) {
    problems.push(`closing the panel: ${e.message}`);
  }
  try {
    if (state.resized) resizeAgents(ctx, ["--weight", "3"]);
  } catch (e) {
    problems.push(e.message);
  }
  killAll(ctx, state.started);
  try {
    layoutSwitch(ctx, "cao");
  } catch (e) {
    problems.push(e.message);
  }
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...statusCheck("cao")(ctx)];
}

// ---------- r2 U4 (T18): fold a supervisor's workers (#58) ----------

// CAO session cao-t18: supervisor s18, workers w18a (idle) and w18b (blocked), all no-pane stand-ins as T7's, so the
// Spaces block, and with it the Sessions rows of AT.agents131, stay as T7 measured them. Runs after T17, last before
// C4: once T17 has killed its stand-ins the Sessions rows are T7's again (sessionsOrder), cao-t18 in cao-t7's row.
export const T18 = { session: "cao-t18", supervisor: "s18", idle: "w18a", blocked: "w18b" };
const T18_KEY = `cao:${T18.session}`;
const T18_FOLD = `team:${T18.session}`;

// T18 (FR5.1, FR5.3): the line holding key carries fold {key: fold, folded}; each of shown has an agent line, none of
// hidden has one; marked (when given) is whether that line has the focus mark.
export function supervisorFoldProblems(lines, { key, fold, folded, shown = [], hidden = [], marked }) {
  const list = Array.isArray(lines) ? lines : [];
  const head = list.find((l) => lineHas(l, key));
  if (!head) return [`tree-side.lines has no line ${key}`];
  const out = [];
  if (head.fold?.key !== fold) out.push(`${key} has fold ${JSON.stringify(head.fold ?? null)}, wanted the key ${fold}`);
  else if (head.fold.folded !== folded) out.push(`${key} is ${head.fold.folded ? "folded" : "open"}, wanted ${folded ? "folded" : "open"}`);
  const has = (a) => list.some((l) => l?.target?.address === a);
  out.push(...shown.filter((a) => !has(a)).map((a) => `tree-side.lines has no line for ${a}`));
  out.push(...hidden.filter(has).map((a) => `${a} is shown while ${key} is folded`));
  if (marked !== undefined && (head.marked === true) !== marked) out.push(`${key} is ${marked ? "not " : ""}marked`);
  return out;
}

// T18 steps (AC6.1.1-AC6.1.6), agents resized to AT.agents131 as T7: the team open with the mark; a Sessions click
// reveals it (the peek of the no-pane s18 closed again); a click on the mark folds it: w18a gone, w18b (blocked) shown,
// no peek (the row's own click did not run); a peek of the hidden w18a marks s18's line; a second Sessions click
// unfolds it; the mark folds it again, a click on the name peeks s18 and leaves it folded, the mark opens it. Shots
// T18-open, T18-folded.
async function t18Steps(ctx, state) {
  const [s, idle, blocked] = state.started;
  const size = AT.agents131;
  const want = (more) => () => supervisorFoldProblems(treeProbe(ctx).lines, { key: T18_KEY, fold: T18_FOLD, ...more });
  let problems = await poll(want({ folded: false, shown: [s, idle, blocked] }), ctx.sleep);
  if (problems.length) return problems;
  resizeAgents(ctx, ["--px", String(size.px)]);
  state.resized = true;
  problems = await resized(ctx, size.px);
  if (problems.length) return problems;
  const focusNow = () => focusOf(readStatus(ctx.run, ctx.runIsoFn).status);
  const peeked = async (where, shotName) => {
    const focus = focusNow();
    const p = await poll(() => (overlays(ctx).includes(PEEK) ? [] : [`no peek ${where}`]), ctx.sleep);
    return p.length ? p : closePeek(ctx, focus, shotName);
  };
  const sessionsClick = async (where) => {
    const row = sessionRowPoint(sessionsOrder(ctx, T18.session), T18.session, sessionsGeometry(size));
    if (row.kind === "error") return [row.reason];
    await click(ctx, row.point);
    const p = await poll(() => {
      const sh = readShared(ctx.run.root);
      return revealProblems(sh["tree-side.lines"], sh["tree-side.scroll"], T18_KEY);
    }, ctx.sleep);
    return p.length ? [...p, where] : peeked(where, "T18-peek-settle");
  };
  const rowAt = () => {
    const sh = readShared(ctx.run.root);
    return treeRowPoint(sh["tree-side.lines"], T18_KEY, resizedGeometry(size, sh["tree-side.scroll"]?.y ?? 0));
  };
  problems = await sessionsClick(`after the first Sessions click on ${T18.session}`);
  if (problems.length) return problems;
  const shots = [shot(ctx, "T18-open")];
  let row = rowAt();
  if (row.kind === "error") return [row.reason];
  await click(ctx, [AT.treeFoldX, row.point[1]]);
  problems = await poll(want({ folded: true, shown: [s, blocked], hidden: [idle] }), ctx.sleep);
  if (problems.length) return [...problems, `clicked the mark at (${AT.treeFoldX}, ${row.point[1]})`];
  await ctx.sleep(SETTLE_MS);
  if (overlays(ctx).includes(PEEK)) return ["a click on the fold mark also peeked s18 (the row's click ran too)"];
  shots.push(shot(ctx, "T18-folded"));
  const focus = focusNow();
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "terminal.peek", "--terminal", idle]), `terminal.peek ${idle}`);
  problems = await poll(want({ folded: true, marked: true }), ctx.sleep);
  const closed = await closePeek(ctx, focus, "T18-peek-settle");
  if (problems.length) return [...problems, `during the peek of the hidden ${idle}`];
  if (closed.length) return closed;
  problems = await sessionsClick(`after the second Sessions click on ${T18.session}`);
  if (problems.length) return problems;
  problems = await poll(want({ folded: false, shown: [s, idle, blocked] }), ctx.sleep);
  if (problems.length) return [...problems, "after the second Sessions click"];
  // fold again, click the name (a peek of s18; the fold stays), then the mark opens it (review-01 Major)
  // r2 U5: these two clicks land dy px off the row's centre, near its top and bottom edge, outside the mark's text: the
  // mark's click area is the whole 26 px row height
  const markClick = async (folded, where, dy) => {
    const at = rowAt();
    if (at.kind === "error") return [at.reason];
    await click(ctx, [AT.treeFoldX, at.point[1] + dy]);
    const p = await poll(want({ folded }), ctx.sleep);
    return p.length ? [...p, `${where} (clicked the mark at (${AT.treeFoldX}, ${at.point[1] + dy}))`] : [];
  };
  problems = await markClick(true, "after folding again", -AT.treeFoldEdge);
  if (problems.length) return problems;
  row = rowAt();
  if (row.kind === "error") return [row.reason];
  await click(ctx, row.point);
  problems = await peeked(`after the click on ${T18.session}'s name`, "T18-peek-settle");
  if (problems.length) return problems;
  problems = want({ folded: true })().map((p) => `after the click on the name: ${p}`);
  if (problems.length) return problems;
  problems = await markClick(false, "after the mark click that opens it", AT.treeFoldEdge);
  return [...problems, ...shots.filter((x) => x.problem).map((x) => x.problem)];
}

// T18's finally: a fold left folded (a failed step) is clicked open again, so no team:cao-t18 key stays in the folds.
async function t18Unfold(ctx) {
  const sh = readShared(ctx.run.root);
  const head = (Array.isArray(sh["tree-side.lines"]) ? sh["tree-side.lines"] : []).find((l) => lineHas(l, T18_KEY));
  if (head?.fold?.folded !== true) return [];
  const row = treeRowPoint(sh["tree-side.lines"], T18_KEY, resizedGeometry(AT.agents131, sh["tree-side.scroll"]?.y ?? 0));
  if (row.kind === "error") return [row.reason];
  await click(ctx, [AT.treeFoldX, row.point[1]]);
  return poll(() => supervisorFoldProblems(treeProbe(ctx).lines, { key: T18_KEY, fold: T18_FOLD, folded: false }), ctx.sleep);
}

// T18: every outcome closes an open peek, opens a fold left folded, sizes agents back, kills what T18 started and
// switches back to cao.
async function t18(ctx) {
  const state = { started: [], resized: false };
  let problems;
  try {
    const sup = { "cao.profile": "supervisor", "cao.window": T18.supervisor };
    const worker = (id) => ({ "cao.caller": T18.supervisor, "cao.profile": "developer", "cao.window": id });
    for (const [id, labels, st] of [
      [T18.supervisor, sup, "idle"],
      [T18.idle, worker(T18.idle), "idle"],
      [T18.blocked, worker(T18.blocked), "blocked"],
    ])
      state.started.push(startTerminal(ctx.run, standInArgs(T18.session, id, { labels, state: st }), { runIsoFn: ctx.runIsoFn }));
    layoutSwitch(ctx, "tree");
    problems = await t18Steps(ctx, state);
  } catch (e) {
    problems = [e.message];
  }
  try {
    // a peek takes the clicks, so it is closed before the unfold, and again after it (a broken mark's click may peek)
    const unpeek = async () => {
      if (overlays(ctx).includes(PEEK)) await closePeek(ctx, focusOf(readStatus(ctx.run, ctx.runIsoFn).status), "T18-peek-settle");
    };
    await unpeek();
    if (state.resized) problems.push(...(await t18Unfold(ctx)).map((p) => `unfolding in the finally: ${p}`));
    await unpeek();
    if (state.resized) resizeAgents(ctx, ["--weight", "3"]);
  } catch (e) {
    problems.push(e.message);
  }
  killAll(ctx, state.started);
  try {
    layoutSwitch(ctx, "cao");
  } catch (e) {
    problems.push(e.message);
  }
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...statusCheck("cao")(ctx)];
}

// Kills each terminal a case started (it may be gone already; the run's teardown stops the scratch core anyway).
function killAll(ctx, addresses) {
  for (const a of addresses) {
    try {
      ctx.runIsoFn(ctx.run, "herdr-app", ["do", "terminal.kill", "--terminal", a]);
    } catch {
      // it may be gone already
    }
  }
}

// T8 (U7): one repository with one worktree (main) and one agent (m8), its name long enough for the middle cut (Q124
// A); folder a8f with s8 and its sub-agent h8; CAO session cao-t8 with supervisor s8c and worker w8c (no pane). Then m8b
// in main (a merged heading), f8 in feat-x (a split) and f8 killed (merged again). a8... sorts first among repositories,
// so its line is row 0 of the list; a8f sorts after T6's a6.
export const T8 = {
  repo: "a8-a-rather-long-repository-name-for-the-middle-cut",
  folder: "a8f",
  main: "m8",
  second: "m8b",
  feat: "f8",
  starter: "s8",
  helper: "h8",
  session: "cao-t8",
  supervisor: "s8c",
  worker: "w8c",
};
const T8_KEY = `cao:${T8.session}`;
const T8_LINE = `${T8.session} ${DOT} supervisor`;

// A tree row's point at weight 3 (unscrolled: probe P4 2026-12-21 saw T8's lines from row 0 after T7), or the problem.
const t8Point = (ctx, key, geometry = treeGeometry()) => {
  const row = treeRowPoint(treeProbe(ctx).lines, key, geometry);
  return row.kind === "error" ? { problem: `T8 budget: ${row.reason}` } : row;
};

// T8 (Q122 A) at weight 3: the merged lines (and T8-merged with the middle cut), a click on m8's line focuses it (P6),
// m8b makes a merged heading whose fold click folds the deepest heading (Q116 A), f8 splits it with main still folded
// (T8-split), f8 killed merges it folded again, an unfold click opens it. Then last, the agents block at 120 px: a
// Sessions click on cao-t8 reveals `cao-t8 <dot> supervisor` (Q119 B, T8-marked: #46, the reveal only) and peeks (closed with the
// settle wait), and a click on that line peeks too (closed). The error check after each click; its baseline is the
// overlays at T8's start. Every started address goes to state.started at once, for the finally.
async function t8Steps(ctx, state) {
  const { main, worktree } = makeScratchRepo(ctx.run.root, { runGit: ctx.runGit, name: T8.repo });
  const made = makeScratchFolders(ctx.run.root, [T8.folder]);
  if (made.kind !== "folders") return [made.reason];
  const add = (address) => (state.started.push(address), address);
  const space = (name, folder) => add(startNormalAgents(ctx.run, { runIsoFn: ctx.runIsoFn, list: [[name, "idle", folder]] })[0]);
  const term = (args) => add(startTerminal(ctx.run, args, { runIsoFn: ctx.runIsoFn }));
  const m8 = space(T8.main, main);
  const s8 = space(T8.starter, made.paths[0]);
  const h8 = term(subAgentArgs(s8, "idle", { name: T8.helper }));
  const s8c = term(standInArgs(T8.session, T8.supervisor, { labels: { "cao.profile": "supervisor", "cao.window": T8.supervisor } }));
  const caoWorker = { "cao.caller": T8.supervisor, "cao.profile": "developer", "cao.window": T8.worker };
  const w8c = term(standInArgs(T8.session, T8.worker, { labels: caoWorker }));
  layoutSwitch(ctx, "tree");
  const baseline = (await toastFreeStatus(ctx, "T8")).overlays ?? [];
  // the keys tree-side gives T8's headings (git's common dir and top level, absolute; the folder's path)
  const repoKey = `repo:${path.join(main, ".git")}`;
  const mainKey = `wt:${main}`;
  const dirKey = `dir:|${made.paths[0]}`;
  Object.assign(state, { repoKey, mainKey });
  const lines = () => treeProbe(ctx).lines;
  // U10: the repository sits under This computer's machine heading (depth here), cao-t8 under cao-local's (depth cao)
  let here = 0;
  let cao = 0;
  const merged = { key: repoKey, keys: [repoKey, mainKey], parts: [T8.repo, "main"] };
  let problems = await poll(() => {
    const p = treeProbe(ctx);
    const bases = [machineBase(p.lines, "machine:"), machineBase(p.lines, "machine:cao-local")];
    if (bases.some((b) => b.kind !== "depth")) return bases.filter((b) => b.kind !== "depth").map((b) => b.reason);
    [here, cao] = bases.map((b) => b.depth);
    return [
      ...mergedProblems(p.lines, { ...merged, depth: here, kind: "merged-agent", address: m8 }),
      ...mergedProblems(p.lines, { key: dirKey, kind: "merged-agent", parts: [T8.folder], address: s8 }),
      ...underProblems(p.lines, dirKey, [`helpers:${s8}`, h8]),
      ...mergedProblems(p.lines, { key: T8_KEY, kind: "merged-agent", parts: [T8.session, "supervisor"], address: s8c, depth: cao }),
      ...underProblems(p.lines, T8_KEY, [w8c]),
      ...orderProblems(p.lines, p.order, { first: m8, second: s8 }),
    ];
  }, ctx.sleep);
  const shots = [shot(ctx, "T8-merged")]; // AC13.1.9: the middle cut of the repository's line, checked by eye (P1's bar)
  if (problems.length) return problems;
  // P6: the merged agent line focuses its agent; status agent names it
  const at = t8Point(ctx, repoKey);
  if (at.problem) return [at.problem];
  await click(ctx, at.point);
  const where = "after the click on m8's line";
  problems = await poll(() => {
    const agent = focusOf(readStatus(ctx.run, ctx.runIsoFn).status).agent;
    return agent === m8 ? [] : [`${where}: status agent is ${agent}, wanted ${m8}`];
  }, ctx.sleep);
  if (problems.length) return problems;
  problems = await t7ErrorCheck(ctx, baseline, where);
  if (problems.length) return problems;
  // M4: a second agent in main makes a merged heading; its fold click folds the deepest heading, main [Q116 A]
  const m8b = space(T8.second, main);
  problems = await poll(
    () => [...mergedProblems(lines(), { ...merged, depth: here, kind: "merged-heading" }), ...underProblems(lines(), repoKey, [m8, m8b])],
    ctx.sleep,
  );
  if (problems.length) return problems;
  if (t8Point(ctx, repoKey).problem) return [t8Point(ctx, repoKey).problem];
  problems = await clickFold(ctx, repoKey, true);
  if (problems.length) return problems;
  problems = await t7ErrorCheck(ctx, baseline, "after the fold click");
  if (problems.length) return problems;
  const kept = [m8, m8b].filter((a) => !(treeProbe(ctx).order ?? []).includes(a));
  if (kept.length) return kept.map((a) => `tree-side.order lost ${a} while ${T8.repo} ${DOT} main was folded (Q88 A)`);
  // AC13.1.10: an agent in feat-x splits the line: the repository open, main folded with nothing under it, feat-x shown
  const f8 = space(T8.feat, worktree);
  problems = await poll(
    () => [
      ...foldProblems(lines(), repoKey, false),
      ...foldProblems(lines(), mainKey, true),
      ...mergedProblems(lines(), { key: `wt:${worktree}`, kind: "merged-agent", parts: ["feat-x"], address: f8, depth: here + 1 }),
    ],
    ctx.sleep,
  );
  shots.push(shot(ctx, "T8-split"));
  if (problems.length) return problems;
  // f8 gone: merged again, still folded; an unfold click opens it (all its keys)
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "terminal.kill", "--terminal", f8]), `terminal.kill ${T8.feat}`);
  problems = await poll(
    () => [...mergedProblems(lines(), { ...merged, depth: here, kind: "merged-heading" }), ...foldProblems(lines(), repoKey, true)],
    ctx.sleep,
  );
  if (problems.length) return problems;
  if (t8Point(ctx, repoKey).problem) return [t8Point(ctx, repoKey).problem];
  problems = await clickFold(ctx, repoKey, false);
  if (problems.length) return problems;
  problems = await poll(() => underProblems(lines(), repoKey, [m8, m8b]), ctx.sleep);
  if (problems.length) return problems;
  problems = await t7ErrorCheck(ctx, baseline, "after the unfold click");
  if (problems.length) return problems;
  return [...(await t8Resized(ctx, state, baseline)), ...shots.map((s) => s.problem)].filter(Boolean);
}

// T8 last (Q122 A): the agents block at 120 px so cao-t8's line can come into view (P4: it is below the window at
// weight 3). Focus is read again right before each peek, since m8's click moved it.
async function t8Resized(ctx, state, baseline) {
  const size = AT.agents120;
  resizeAgents(ctx, ["--px", String(size.px)]);
  state.resized = true;
  let problems = await resized(ctx, size.px);
  if (problems.length) return problems;
  const row = sessionRowPoint(sessionsOrder(ctx, T8.session), T8.session, sessionsGeometry(size));
  if (row.kind === "error") return [row.reason];
  const focus = () => (state.focus = focusOf(readStatus(ctx.run, ctx.runIsoFn).status));
  focus();
  await click(ctx, row.point);
  problems = await poll(() => {
    const s = readShared(ctx.run.root);
    return revealProblems(s["tree-side.lines"], s["tree-side.scroll"], T8_KEY);
  }, ctx.sleep);
  const marked = shot(ctx, "T8-marked"); // U6's reveal of `cao-t8 <dot> supervisor` (#46: no selection mark)
  if (problems.length) return [...problems, `clicked (${row.point[0]}, ${row.point[1]})`];
  problems = await t7AfterSessionsClick(ctx, baseline, state.focus, `after the Sessions click on ${T8.session}`, "T8-peek-settle");
  if (problems.length) return problems;
  const s = readShared(ctx.run.root);
  const at = t8Point(ctx, T8_KEY, resizedGeometry(size, s["tree-side.scroll"].y));
  if (at.problem) return [at.problem];
  focus();
  await click(ctx, at.point);
  problems = await t7AfterSessionsClick(ctx, baseline, state.focus, `after the click on ${T8_LINE}`, "T8-peek-settle");
  return [...problems, marked.problem].filter(Boolean);
}

// T8: every outcome after the first start closes an open peek, unfolds a T8 heading left folded (only unresized: the
// points are weight 3's), undoes the resize, kills what T8 started and switches back to cao; each step on its own.
async function t8(ctx) {
  const state = { started: [], resized: false, focus: null, repoKey: null, mainKey: null };
  let problems;
  try {
    problems = await t8Steps(ctx, state);
  } catch (e) {
    problems = [e.message];
  }
  try {
    if (overlays(ctx).includes(PEEK))
      problems.push(...(await closePeek(ctx, state.focus, "T8-peek-settle")).map((p) => `closing the peek: ${p}`));
  } catch (e) {
    problems.push(`closing the peek: ${e.message}`);
  }
  try {
    const folded = (treeProbe(ctx).lines ?? []).find(
      (l) => l?.folded === true && [state.repoKey, state.mainKey].some((k) => lineHas(l, k)),
    );
    if (folded && !state.resized) problems.push(...(await clickFold(ctx, folded.key, false)).map((p) => `unfolding: ${p}`));
  } catch (e) {
    problems.push(`unfolding: ${e.message}`);
  }
  try {
    if (state.resized) resizeAgents(ctx, ["--weight", "3"]);
  } catch (e) {
    problems.push(e.message);
  }
  killAll(ctx, state.started);
  try {
    layoutSwitch(ctx, "cao");
  } catch (e) {
    problems.push(e.message);
  }
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...statusCheck("cao")(ctx)];
}

// ---------- U8 (T9): time in state ----------

// T9: the line holding key (lineHas), or the agent line whose target is that address. want "none": its timeAt is null
// (no time drawn). Else {minAt, maxS}: timeAt a number, not before minAt (when given), at most 1 s after now (clock
// jitter), and the seconds the row draws (floor((now - timeAt) / 1000)) at most maxS. The smoke modules import nothing
// from lib/, so the seconds are computed here.
const TIME_SKEW_MS = 1_000;
export function timeProblems(lines, key, want, now) {
  const list = Array.isArray(lines) ? lines : [];
  const l = list.find((x) => lineHas(x, key)) ?? list.find((x) => isAgentLine(x) && x.target?.address === key);
  if (!l) return [`tree-side.lines has no line ${key}`];
  if (want === "none") return l.timeAt === null ? [] : [`${key} has timeAt ${JSON.stringify(l.timeAt)}, wanted none`];
  if (!Number.isFinite(l.timeAt)) return [`${key} has no time (timeAt ${JSON.stringify(l.timeAt)})`];
  if (want.minAt !== undefined && l.timeAt < want.minAt) return [`${key} timeAt ${l.timeAt} is before ${want.minAt}`];
  if (l.timeAt > now + TIME_SKEW_MS) return [`${key} timeAt ${l.timeAt} is more than 1 s after now ${now}`];
  const s = Math.floor((now - l.timeAt) / 1000);
  return s <= want.maxS ? [] : [`${key} shows ${s}s, wanted at most ${want.maxS}s`];
}

// T9 (Q126 B, Q128 A): the probe tree-side.tick (the one timer's period) is ms.
export function tickProblems(shared, ms) {
  const v = shared?.["tree-side.tick"] ?? null;
  return v === ms ? [] : [`tree-side.tick is ${JSON.stringify(v)}, wanted ${ms}`];
}

// T9: folder a9f with normal agent n9 (idle, a pane: Herdr's since); CAO session cao-t9 with supervisor s9c and worker
// w9c (caller s9c), no pane, w9c working until the flag file under the run's root exists, then idle. a9f sorts first
// among T9's folders, so n9's merged line a9f is the folder's one-child chain.
export const T9 = { folder: "a9f", agent: "n9", session: "cao-t9", supervisor: "s9c", worker: "w9c" };
const T9_KEY = `cao:${T9.session}`;
const T9_SLACK_S = 20; // seconds a time may run past the moment it was looked for (polls, renders, a slow core)
const T9_STILL_MS = 3_000;

// T9 steps 1-4 (functional-spec.md, Smoke case T9): load (n9 has a time, s9c and w9c none), the flag (w9c counts from
// it, the timer at 1 s, the shared lines the same text 3 s apart), then a mod restart (w9c none again, n9 the same).
async function t9Steps(ctx, state) {
  const made = makeScratchFolders(ctx.run.root, [T9.folder]);
  if (made.kind !== "folders") return [made.reason];
  const dirKey = `dir:|${made.paths[0]}`;
  const startedAt = ctx.now();
  const add = (address) => (state.started.push(address), address);
  const n9 = add(startNormalAgents(ctx.run, { runIsoFn: ctx.runIsoFn, list: [[T9.agent, "idle", made.paths[0]]] })[0]);
  const supLabels = { "cao.profile": "supervisor", "cao.window": T9.supervisor };
  add(startTerminal(ctx.run, standInArgs(T9.session, T9.supervisor, { labels: supLabels }), { runIsoFn: ctx.runIsoFn }));
  const workerLabels = { "cao.caller": T9.supervisor, "cao.profile": "developer", "cao.window": T9.worker };
  const workerOpts = { labels: workerLabels, state: ["working", "idle"], until: state.flag };
  const w9c = add(startTerminal(ctx.run, standInArgs(T9.session, T9.worker, workerOpts), { runIsoFn: ctx.runIsoFn }));
  layoutSwitch(ctx, "tree");
  const lines = () => treeProbe(ctx).lines;
  // step 2 (AC6.2.2, FR13.10): n9's merged line a9f counts from since; the no-pane supervisor and worker show none
  let problems = await poll(() => {
    const now = ctx.now();
    return [
      ...statusCheck("tree")(ctx),
      ...mergedProblems(lines(), { key: dirKey, kind: "merged-agent", parts: [T9.folder], address: n9 }),
      ...timeProblems(lines(), dirKey, { minAt: startedAt - TIME_SKEW_MS, maxS: Math.floor((now - startedAt) / 1000) + T9_SLACK_S }, now),
      ...timeProblems(lines(), T9_KEY, "none", now),
      ...timeProblems(lines(), w9c, "none", now),
    ];
  }, ctx.sleep);
  const loaded = shot(ctx, "T9-load");
  if (problems.length) return problems;
  const n9At = (lines() ?? []).find((l) => lineHas(l, dirKey)).timeAt;
  // step 3 (AC6.2.2, Q126 B, R8.12): the flag turns w9c idle: its time starts then, the timer runs at 1 s
  const flagAt = ctx.now();
  fs.writeFileSync(state.flag, "");
  problems = await poll(() => {
    const now = ctx.now();
    return [
      ...timeProblems(lines(), w9c, { minAt: flagAt - TIME_SKEW_MS, maxS: T9_SLACK_S }, now),
      ...tickProblems(readShared(ctx.run.root), 1000),
    ];
  }, ctx.sleep);
  if (problems.length) return problems;
  const before = JSON.stringify(lines());
  await ctx.sleep(T9_STILL_MS);
  const counting = shot(ctx, "T9-counting"); // a seconds time on w9c and times on the rows, checked by eye
  if (JSON.stringify(lines()) !== before) return ["tree-side.lines changed in 3 s with no state change (R8.12)"];
  // step 4 (AC6.2.3): another layout and back starts tree-side fresh: w9c no time until its next change, n9 its since
  layoutSwitch(ctx, "cao");
  await ctx.sleep(SETTLE_MS);
  layoutSwitch(ctx, "tree");
  problems = await poll(() => {
    const l = (lines() ?? []).find((x) => lineHas(x, dirKey));
    return [
      ...timeProblems(lines(), w9c, "none", ctx.now()),
      ...(l?.timeAt === n9At ? [] : [`${T9.folder} timeAt ${l?.timeAt}, wanted ${n9At} (its since) after the mod restart`]),
    ];
  }, ctx.sleep);
  return [...problems.map((p) => `after the mod restart: ${p}`), loaded.problem, counting.problem].filter(Boolean);
}

// T9: every outcome after the folder removes the flag, kills what T9 started and switches back to cao; each on its own.
async function t9(ctx) {
  const state = { started: [], flag: path.join(ctx.run.root, "t9-flag") };
  let problems;
  try {
    problems = await t9Steps(ctx, state);
  } catch (e) {
    problems = [e.message];
  }
  try {
    fs.rmSync(state.flag, { force: true });
  } catch (e) {
    problems.push(e.message);
  }
  killAll(ctx, state.started);
  try {
    layoutSwitch(ctx, "cao");
  } catch (e) {
    problems.push(e.message);
  }
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...statusCheck("cao")(ctx)];
}

// ---------- U10 (T10): machines ----------

export const T10 = { repo: "r10", caoRepo: "r10c", remote: "n10m", here: "n10l", onCao: "n10c", session: "cao-t10", supervisor: "s10c" };
// More than one remote retry cycle (a first lookup that fails while m2 is still loading, the 15 s retry, a second lookup,
// the next redraw): one early failed lookup does not fail T10; a timeout is a named failure, never a skip.
export const T10_POLL_MS = 45_000;
const M2_START_MS = 15_000; // m2 may still be loading right after hc machine add (probe P2: listed ~0.5 s later)

// A space on m2 right after the add may be refused while m2 loads: tried again every STEP_MS up to M2_START_MS.
async function startOnM2(ctx, agent) {
  for (let waited = 0; ; waited += STEP_MS) {
    try {
      return startMachineAgent(ctx.run, agent, { runIsoFn: ctx.runIsoFn });
    } catch (e) {
      if (waited >= M2_START_MS) throw e;
    }
    await ctx.sleep(STEP_MS);
  }
}

// T10 steps 1-3 (functional-spec.md, Smoke case T10): m2 added; n10m on m2 and n10l here, both in r10; n10c on
// cao-local in r10c; cao-t10's supervisor s10c. Then the machine lines cao-local, m2, This computer; m2's one chain
// merged (`m2 <dot> r10 <dot> main`, so its lookup ran on m2: FR3.8); r10c and cao-t10 under cao-local, the repository
// first (Q132 A); r10 under This computer too, keyed apart (R10.9).
async function t10Steps(ctx, state) {
  const r10 = makeScratchRepo(ctx.run.root, { runGit: ctx.runGit, name: T10.repo }).main;
  const r10c = makeScratchRepo(ctx.run.root, { runGit: ctx.runGit, name: T10.caoRepo }).main;
  must(ctx.runIsoFn(ctx.run, "hc", secondMachineArgs()), `hc ${secondMachineArgs().join(" ")}`);
  state.m2 = true;
  const add = (address) => (state.started.push(address), address);
  const n10m = add(await startOnM2(ctx, { name: T10.remote, state: "idle", folder: r10, machine: "m2" }));
  add(startNormalAgents(ctx.run, { runIsoFn: ctx.runIsoFn, list: [[T10.here, "idle", r10]] })[0]);
  add(startMachineAgent(ctx.run, { name: T10.onCao, state: "idle", folder: r10c, machine: "cao-local" }, { runIsoFn: ctx.runIsoFn }));
  const supLabels = { "cao.profile": "supervisor", "cao.window": T10.supervisor };
  add(startTerminal(ctx.run, standInArgs(T10.session, T10.supervisor, { labels: supLabels }), { runIsoFn: ctx.runIsoFn }));
  layoutSwitch(ctx, "tree");
  const m2Repo = `repo:m2|${path.join(r10, ".git")}`;
  const m2Keys = [m2Repo, `wt:m2|${r10}`];
  const caoRepo = `repo:cao-local|${path.join(r10c, ".git")}`;
  const caoKey = `cao:${T10.session}`;
  const problems = await poll(
    () => {
      const lines = treeProbe(ctx).lines;
      const list = Array.isArray(lines) ? lines : [];
      const before = list.findIndex((l) => lineHas(l, caoRepo)) < list.findIndex((l) => lineHas(l, caoKey));
      return [
        ...statusCheck("tree")(ctx),
        ...machineProblems(lines, ["cao-local", "m2", "This computer"]),
        // #45: machine:m2 keeps its own line; its one chain merges one level deeper
        ...mergedProblems(lines, { key: "machine:m2", kind: "heading", parts: ["m2"], depth: 0 }),
        ...mergedProblems(lines, { key: m2Repo, kind: "merged-agent", parts: [T10.repo, "main"], keys: m2Keys, address: n10m, depth: 1 }),
        ...underMachineProblems(lines, "machine:cao-local", caoRepo),
        ...underMachineProblems(lines, "machine:cao-local", caoKey),
        ...(before ? [] : [`${T10.caoRepo} is not above ${T10.session} under cao-local`]),
        ...underMachineProblems(lines, "machine:", `repo:${path.join(r10, ".git")}`),
        ...noDimProblems(lines), // U12 (Q146 B): the undimmed state, seen in a window, with the server up
      ];
    },
    ctx.sleep,
    T10_POLL_MS,
  );
  const machines = shot(ctx, "T10-machines"); // the machine headings, m2 included, checked by eye
  return [...problems, machines.problem].filter(Boolean);
}

// T10: every outcome after the add kills what T10 started, removes m2, stops its hc session's core (refused or
// stop-failed is a problem; no-core is not) and switches back to cao; each step on its own.
async function t10(ctx) {
  const state = { started: [], m2: false };
  let problems;
  try {
    problems = await t10Steps(ctx, state);
  } catch (e) {
    problems = [e.message];
  }
  killAll(ctx, state.started);
  if (state.m2)
    try {
      must(ctx.runIsoFn(ctx.run, "hc", secondMachineRemoveArgs()), `hc ${secondMachineRemoveArgs().join(" ")}`);
    } catch (e) {
      problems.push(e.message);
    }
  const o = stopScratchSession(ctx.run, "m2", { runIsoFn: ctx.runIsoFn });
  if (o.kind === "refused" || o.kind === "stop-failed") problems.push(`m2 core: ${o.kind}: ${o.reason}`);
  try {
    layoutSwitch(ctx, "cao");
  } catch (e) {
    problems.push(e.message);
  }
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...statusCheck("cao")(ctx)];
}

// ---------- #45, #46, #47 (T12): the machine line, the focus mark, the bar ----------

// T12 (#45, FR1.1): the machine heading holding machineKey is a plain heading, alone on its line, with exactly one
// line one level under it (its one child chain, merged).
export function machineLineProblems(lines, machineKey) {
  const list = Array.isArray(lines) ? lines : [];
  const at = list.findIndex((l) => lineHas(l, machineKey));
  if (at === -1) return [`tree-side.lines has no line ${machineKey}`];
  const out = list[at].kind === "heading" ? [] : [`${machineKey} is a ${list[at].kind} line, wanted a heading alone on its line`];
  const n = blockAfter(list, at).filter((l) => l?.depth === list[at].depth + 1).length;
  if (n !== 1) out.push(`${machineKey} has ${n} lines one level under it, wanted its one child chain`);
  return out;
}

// T12 (#46, FR2.1, FR2.3): exactly one line is marked, and it is address's line.
export function focusProblems(lines, address) {
  const marked = (Array.isArray(lines) ? lines : []).filter((l) => l?.marked === true);
  if (marked.length !== 1) return [`${marked.length} lines marked, wanted 1 (${address})`];
  const got = marked[0].target?.address ?? marked[0].key;
  return got === address ? [] : [`the marked line is ${got}, wanted ${address}`];
}

// T12 (#47, FR3.3): the bar button drawn selected is open's (flows, workflows, or null for none). The bar draws its
// selected fill from caowin.rside (lib/tree.js barButtons), so the record is what is read; the fill itself is seen on
// the screenshots.
export function barProblems(rside, open) {
  const selected = rside?.open === true ? rside.list : null;
  return selected === open ? [] : [`the selected bar button is ${selected ?? "none"}, wanted ${open ?? "none"}`];
}

export const T12 = { repo: "r12", caoRepo: "r12c", remote: "n12m", onCao: "n12c", here: "n12l", session: "cao-t12", supervisor: "s12c" };
const T12_NARROW = "floating enable, resize set width 1000 px height 1000 px, move position 0 0";
const T12_WIDE = "floating disable";
const T12_SYNC_MS = 5_000; // FR3.7: the Sessions block's 1 s tick shows or hides the panel; a margin
// #47: the panel block shown or hidden as want.open, and the selected bar button (from caowin.rside) want's list or none.
const t12PanelCheck = (ctx, want) => {
  const shown = panelShown(ctx.run.root);
  return [
    ...barProblems(readShared(ctx.run.root)["caowin.rside"], want.open ? want.list : null),
    ...(shown === want.open ? [] : [`block ${PANEL} is ${shown ? "shown" : "hidden"}, wanted ${want.open ? "shown" : "hidden"}`]),
  ];
};
const agentLineOf = (lines, address) => (Array.isArray(lines) ? lines : []).find((l) => isAgentLine(l) && l.target?.address === address);

// T12 steps (NFR2): m2 added, n12m on m2 in r12 (m2's one chain), n12c on cao-local in r12c, n12l here in r12, cao-t12's
// supervisor s12c (no pane). In tree: m2's heading alone on its line over its one chain (#45, shot T12-machine); a click
// on n12m's line marks it (shot T12-focus-click), agent.focus on n12c marks its cao-local line (Q181, shot
// T12-focus-cao), then on n12l its bare one (the id forms, FR2.3); a peek of s12c, whether its line is marked noted
// (FR2.7); Schedules, Workflows, Workflows on the bar: the panel opens, switches, closes, the selected button follows
// (#47); with the left sidebar hidden and tree shown again, Schedules still opens the panel (R-07, noted); the window
// at 1000 px wide, shot T12-narrow (nothing overlaps: by eye).
async function t12Steps(ctx, state, notes) {
  const r12 = makeScratchRepo(ctx.run.root, { runGit: ctx.runGit, name: T12.repo }).main;
  const r12c = makeScratchRepo(ctx.run.root, { runGit: ctx.runGit, name: T12.caoRepo }).main;
  must(ctx.runIsoFn(ctx.run, "hc", secondMachineArgs()), `hc ${secondMachineArgs().join(" ")}`);
  state.m2 = true;
  const add = (address) => (state.started.push(address), address);
  const n12m = add(await startOnM2(ctx, { name: T12.remote, state: "idle", folder: r12, machine: "m2" }));
  const onCao = { name: T12.onCao, state: "idle", folder: r12c, machine: "cao-local" };
  const n12c = add(startMachineAgent(ctx.run, onCao, { runIsoFn: ctx.runIsoFn }));
  const n12l = add(startNormalAgents(ctx.run, { runIsoFn: ctx.runIsoFn, list: [[T12.here, "idle", r12]] })[0]);
  const supLabels = { "cao.profile": "supervisor", "cao.window": T12.supervisor };
  const s12c = add(startTerminal(ctx.run, standInArgs(T12.session, T12.supervisor, { labels: supLabels }), { runIsoFn: ctx.runIsoFn }));
  layoutSwitch(ctx, "tree");
  const lines = () => treeProbe(ctx).lines;
  let problems = await poll(
    () => [
      ...statusCheck("tree")(ctx),
      ...state.started.filter((a) => !agentLineOf(lines(), a)).map((a) => `tree-side.lines has no line for ${a}`),
      ...machineLineProblems(lines(), "machine:m2"),
    ],
    ctx.sleep,
  );
  const shots = [shot(ctx, "T12-machine")];
  if (problems.length) return problems;
  // #46, focus change 1: a click on n12m's line (its point from the lines, as T8's)
  const at = treeRowPoint(lines(), agentLineOf(lines(), n12m).key, treeGeometry());
  if (at.kind === "error") return [at.reason];
  await click(ctx, at.point);
  problems = await poll(() => focusProblems(lines(), n12m), ctx.sleep);
  shots.push(shot(ctx, "T12-focus-click"));
  if (problems.length) return [...problems, `clicked (${at.point[0]}, ${at.point[1]})`];
  // focus change 2 (Q181): agent.focus on the cao-local terminal; then the bare local one (FR2.3: both id forms)
  for (const [address, name] of [
    [n12c, "T12-focus-cao"],
    [n12l, null],
  ]) {
    must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "agent.focus", "--terminal", address]), `agent.focus ${address}`);
    problems = await poll(() => focusProblems(lines(), address), ctx.sleep);
    if (name) shots.push(shot(ctx, name));
    if (problems.length) return [...problems, `after agent.focus ${address}`];
  }
  // FR2.7 (probe): is a peek reported as the focus? Its line marked or not is a note, never a problem.
  const before = focusOf(readStatus(ctx.run, ctx.runIsoFn).status);
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "terminal.peek", "--terminal", s12c]), `terminal.peek ${s12c}`);
  problems = await poll(() => (overlays(ctx).includes(PEEK) ? [] : [`no peek after terminal.peek ${s12c}`]), ctx.sleep);
  if (problems.length) return problems;
  await ctx.sleep(SETTLE_MS);
  const marked = (Array.isArray(lines()) ? lines() : []).filter((l) => l?.marked === true).map((l) => l.target?.address ?? l.key);
  notes.push(
    `T12 peek (FR2.7): ${s12c} ${marked.includes(s12c) ? "is" : "is not"} marked during its peek; marked: ${JSON.stringify(marked)}`,
  );
  problems = await closePeek(ctx, before, "T12-peek-settle");
  if (problems.length) return problems;
  // #47: Schedules opens the panel, Workflows switches it, Workflows again closes it; the selected button follows.
  // T12 runs after C3 (server down), so the lists hold no rows: the panel block shown or hidden and caowin.rside are
  // checked, not the list views (T7 checks those with the server up).
  const press = async (list, want) => {
    await click(ctx, AT.treeBar[list]);
    const p = await poll(() => t12PanelCheck(ctx, want), ctx.sleep);
    return p.length ? [...p, `clicked the bar's ${list} at (${AT.treeBar[list][0]}, ${AT.treeBar[list][1]})`] : [];
  };
  for (const [list, want, name] of [
    ["flows", { open: true, list: "flows" }, "T12-open"], // R-03: Schedules' selected fill, seen by eye
    ["workflows", { open: true, list: "workflows" }, null],
    ["workflows", { open: false }, null],
  ]) {
    problems = await press(list, want);
    if (name) shots.push(shot(ctx, name));
    if (problems.length) return problems;
  }
  // R-07 (probe): tree shown again with the left sidebar hidden, a Schedules press still opens the panel
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "layout.hide", "--id", "sidebar"]), "layout.hide sidebar");
  state.sidebarHidden = true;
  layoutSwitch(ctx, "cao");
  await ctx.sleep(SETTLE_MS);
  layoutSwitch(ctx, "tree");
  await ctx.sleep(SETTLE_MS);
  await click(ctx, AT.treeBar.flows);
  const hidden = await poll(() => t12PanelCheck(ctx, { open: true, list: "flows" }), ctx.sleep, T12_SYNC_MS);
  notes.push(`T12 hidden sidebar (R-07): Schedules ${hidden.length ? "did not open" : "opened"} the panel within ${T12_SYNC_MS / 1000} s`);
  if (hidden.length) return hidden.map((p) => `left sidebar hidden, after Schedules: ${p}`);
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "layout.show", "--id", "sidebar"]), "layout.show sidebar");
  state.sidebarHidden = false;
  problems = await press("flows", { open: false });
  if (problems.length) return problems;
  // FR3.6: at 1000 px wide sheet-tabs and the bar are two blocks, so nothing overlaps (seen on T12-narrow)
  must(ctx.runIsoFn(ctx.run, "swaymsg", [T12_NARROW]), "swaymsg resize to 1000 px");
  state.narrow = true;
  await ctx.sleep(SETTLE_MS);
  shots.push(shot(ctx, "T12-narrow"));
  return shots.map((s) => s.problem).filter(Boolean);
}

// T12: every outcome after the add closes an open peek, shows the left sidebar and puts the window back if need be,
// kills what T12 started, removes m2, stops its core (as T10) and switches back to cao; each step on its own.
async function t12(ctx, notes) {
  const state = { started: [], m2: false, sidebarHidden: false, narrow: false };
  let problems;
  try {
    problems = await t12Steps(ctx, state, notes);
  } catch (e) {
    problems = [e.message];
  }
  const step = (f) => {
    try {
      f();
    } catch (e) {
      problems.push(e.message);
    }
  };
  step(() => overlays(ctx).includes(PEEK) && must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "overlay.close"]), "overlay.close"));
  if (state.sidebarHidden)
    step(() => must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "layout.show", "--id", "sidebar"]), "layout.show sidebar"));
  if (state.narrow) step(() => must(ctx.runIsoFn(ctx.run, "swaymsg", [T12_WIDE]), "swaymsg floating disable"));
  // the window back at full width first
  problems.push(...(await closeBarList(ctx)));
  killAll(ctx, state.started);
  if (state.m2) step(() => must(ctx.runIsoFn(ctx.run, "hc", secondMachineRemoveArgs()), `hc ${secondMachineRemoveArgs().join(" ")}`));
  const o = stopScratchSession(ctx.run, "m2", { runIsoFn: ctx.runIsoFn });
  if (o.kind === "refused" || o.kind === "stop-failed") problems.push(`m2 core: ${o.kind}: ${o.reason}`);
  step(() => layoutSwitch(ctx, "cao"));
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...statusCheck("cao")(ctx)];
}

// #47 (T12, T13 finally): an open list is closed by its own bar button, as T7 closes its own (tree only, where the bar
// is); the problems seen, prefixed "in the finally".
async function closeBarList(ctx) {
  const open = readShared(ctx.run.root)["caowin.rside"];
  if (!(open?.open === true && AT.treeBar[open.list] && readStatus(ctx.run, ctx.runIsoFn).status?.layout === "tree")) return [];
  try {
    await click(ctx, AT.treeBar[open.list]);
    return (await poll(() => t12PanelCheck(ctx, { open: false }), ctx.sleep)).map((p) => `in the finally: ${p}`);
  } catch (e) {
    return [e.message];
  }
}

// ---------- #47 R-01, R-02 (T13): the bar with the left sidebar hidden, and after a Herdr restart ----------

const FLOWS_OPEN = { open: true, list: "flows" };
const sidebar = (ctx, verb) =>
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", `layout.${verb}`, "--id", "sidebar"]), `layout.${verb} sidebar`);
const rectOf = (r) => JSON.stringify({ x: r?.x, y: r?.y, width: r?.width, height: r?.height });

// T13 (R-01): the press fetched GET /flows itself (a request after sent) and published a fresh view of the fixture flows:
// caowin.flowsView.at no earlier than 1 s before the press at t0 (the mod and this runner read the same machine clock;
// the 1 s is slack for when each read it), with one row per fixture flow.
function barFetchProblems(shared, requests, { sent, t0, flows }) {
  const fetched = requests.slice(sent).some((r) => r.method === "GET" && r.path === "/flows");
  const out = fetched ? [] : ["no GET /flows reached the fake CAO server after the bar's Schedules press"];
  const view = shared["caowin.flowsView"];
  if (!(Number.isFinite(view?.at) && view.at >= t0 - 1000))
    out.push(`caowin.flowsView.at is ${JSON.stringify(view?.at ?? null)}, wanted a number >= ${t0 - 1000} (the press at ${t0}, less 1 s)`);
  const n = Array.isArray(view?.rows) ? view.rows.length : 0;
  if (n !== flows) out.push(`caowin.flowsView has ${n} rows, wanted ${flows} (the fixture flows)`);
  return out;
}

// #48 (T13, FR2.1): the flow T13 adds on the fake server, and how long the list may take to show it with no press: the
// flows due interval (30 s) and a margin.
export const T13_FLOW = "t13-refresh";
const T13_REFRESH_MS = 35_000;
// T13 (FR2.1): caowin.flowsView lists name (a fetch after the change, published with no press).
export function refreshProblems(shared, name) {
  const rows = shared["caowin.flowsView"]?.rows;
  return Array.isArray(rows) && rows.some((r) => r?.name === name) ? [] : [`caowin.flowsView has no row ${name}`];
}
// #48 revision 1 (T13, FR2.1, FR2.2): the workflow T13 adds once the fake server is back, and how long the Workflows
// list may take to show it with no press: the workflows due interval from the failed load (WORKFLOW_POLL_MS, 60 s,
// lib/workflows.js) and a margin.
export const T13_WORKFLOW = "t13-retry";
const T13_RETRY_MS = 70_000;
const WORKFLOWS_OPEN = { open: true, list: "workflows" };
// T13 (FR2.2): caowin.workflowsView says the server is unreachable (the press's one fetch failed and was published).
export function wfDownProblems(shared) {
  const u = shared["caowin.workflowsView"]?.unreachable;
  return u === true ? [] : [`caowin.workflowsView.unreachable is ${JSON.stringify(u ?? null)}, wanted true`];
}
// T13 (FR2.1, FR2.2): caowin.workflowsView lists name (a load after the server came back, published with no press).
export function wfRetryProblems(shared, name) {
  const rows = shared["caowin.workflowsView"]?.rows;
  return Array.isArray(rows) && rows.some((r) => r?.name === name) ? [] : [`caowin.workflowsView has no row ${name}`];
}
// T13 (FR2.3): the requests of a hand-over window hold at most one GET /flows.
export function handoverProblems(requests) {
  const n = requests.filter((r) => r.method === "GET" && r.path === "/flows").length;
  return n <= 1 ? [] : [`${n} GET /flows in the ${T12_SYNC_MS / 1000} s after the sidebar was shown, wanted at most 1`];
}
// A call on the fake CAO server itself (not through Herdr): T13 changes its flows with it. Throws on a non-2xx answer.
async function fakeCall(ctx, method, pathname, body) {
  const r = await ctx.fetchFn(`${ctx.fake.url}${pathname}`, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!r.ok) throw new Error(`${method} ${pathname} on the fake CAO server answered ${r.status}`);
}

// T13 after a restart: status in tree, no welcome, the panel hidden and caowin.rside closed.
const restartedCheck = (ctx) => () => {
  const s = readStatus(ctx.run, ctx.runIsoFn);
  if (s.problem) return [s.problem];
  const welcome = JSON.stringify(s.status.overlays ?? []).includes(WELCOME) ? [`${WELCOME} still listed`] : [];
  return [...statusProblems(s.status, "tree"), ...welcome, ...t12PanelCheck(ctx, { open: false })];
};

// T13 steps (server up, before C3): tree with the panel closed; the left sidebar hidden (T12's R-07 way); the bar's
// Schedules loads the list by itself (R-01, shot T13-hidden); #48: a flow added on the fake server shows in the list
// within 35 s with no press (FR2.1, shot T13-refresh); revision 1: the server down, the bar's Workflows press fails
// (shot T13-wf-down), the server back with t13-retry, the list shows it within 70 s with no press (FR2.1, FR2.2, shot
// T13-wf-retry), Schedules pressed again; the sidebar shown again, the panel stays open for 5 s
// (R-02 kept, shot T13-shown) with at most one GET /flows in those 5 s (FR2.3); the scratch Herdr restarted with the panel left open: the window where it was, the
// panel hidden and caowin.rside closed (R-02 hidden, shot T13-restart).
async function t13Steps(ctx, state) {
  layoutSwitch(ctx, "tree");
  let problems = await poll(() => [...statusCheck("tree")(ctx), ...t12PanelCheck(ctx, { open: false })], ctx.sleep);
  if (problems.length) return problems.map((p) => `before the press: ${p}`);
  sidebar(ctx, "hide");
  state.sidebarHidden = true;
  layoutSwitch(ctx, "cao");
  await ctx.sleep(SETTLE_MS);
  layoutSwitch(ctx, "tree");
  await ctx.sleep(SETTLE_MS);
  const sent = ctx.fake.requests.length;
  const t0 = ctx.now();
  await click(ctx, AT.treeBar.flows);
  problems = await poll(
    () => [
      ...t12PanelCheck(ctx, FLOWS_OPEN),
      ...barFetchProblems(readShared(ctx.run.root), ctx.fake.requests, { sent, t0, flows: ctx.flows }),
    ],
    ctx.sleep,
  );
  const shots = [shot(ctx, "T13-hidden")];
  if (problems.length)
    return [...problems, `left sidebar hidden, clicked the bar's flows at (${AT.treeBar.flows[0]}, ${AT.treeBar.flows[1]})`];
  await fakeCall(ctx, "POST", "/flows", { name: T13_FLOW, schedule: "0 9 * * *" });
  state.flowAdded = true;
  problems = await poll(() => refreshProblems(readShared(ctx.run.root), T13_FLOW), ctx.sleep, T13_REFRESH_MS);
  shots.push(shot(ctx, "T13-refresh"));
  if (problems.length) return problems.map((p) => `left sidebar hidden, no press, ${T13_REFRESH_MS / 1000} s: ${p}`);
  // revision 1: one wait proves a Workflows list refreshes with no press and loads after the server was down and back
  await ctx.fake.down();
  state.serverDown = true;
  await click(ctx, AT.treeBar.workflows);
  problems = await poll(() => [...t12PanelCheck(ctx, WORKFLOWS_OPEN), ...wfDownProblems(readShared(ctx.run.root))], ctx.sleep);
  shots.push(shot(ctx, "T13-wf-down"));
  if (problems.length) return problems.map((p) => `server down, the bar's Workflows pressed: ${p}`);
  await ctx.fake.up();
  state.serverDown = false;
  await fakeCall(ctx, "POST", "/workflows", { name: T13_WORKFLOW });
  state.workflowAdded = true;
  problems = await poll(() => wfRetryProblems(readShared(ctx.run.root), T13_WORKFLOW), ctx.sleep, T13_RETRY_MS);
  shots.push(shot(ctx, "T13-wf-retry"));
  if (problems.length) return problems.map((p) => `left sidebar hidden, server back, no press, ${T13_RETRY_MS / 1000} s: ${p}`);
  // Schedules again: the hand-over below checks the flows list, as before revision 1
  await click(ctx, AT.treeBar.flows);
  problems = await poll(() => t12PanelCheck(ctx, FLOWS_OPEN), ctx.sleep);
  if (problems.length) return problems.map((p) => `Schedules pressed again: ${p}`);
  const beforeShow = ctx.fake.requests.length;
  sidebar(ctx, "show");
  state.sidebarHidden = false;
  problems = await watch(() => t12PanelCheck(ctx, FLOWS_OPEN), ctx.sleep, T12_SYNC_MS);
  shots.push(shot(ctx, "T13-shown"));
  if (problems.length) return problems.map((p) => `left sidebar shown again: ${p}`);
  problems = handoverProblems(ctx.fake.requests.slice(beforeShow));
  if (problems.length) return problems.map((p) => `left sidebar shown again: ${p}`);
  problems = t12PanelCheck(ctx, FLOWS_OPEN);
  if (problems.length) return problems.map((p) => `before the restart: ${p}`);
  const before = ctx.rect;
  await ctx.restartWindow();
  const { rect, rectProblem } = await windowRect(ctx);
  if (!rect) return [`after the Herdr restart: ${rectProblem}`];
  ctx.rect = rect;
  const moved =
    rectOf(rect) === rectOf(before) ? [] : [`the Herdr window moved after the restart: was ${rectOf(before)}, now ${rectOf(rect)}`];
  await dismissWelcome(ctx);
  problems = await poll(restartedCheck(ctx), ctx.sleep);
  shots.push(shot(ctx, "T13-restart"));
  return [...moved, ...problems.map((p) => `after the Herdr restart: ${p}`), ...shots.map((s) => s.problem).filter(Boolean)];
}

// T13: every outcome brings the fake server back up if T13 took it down (revision 1), shows the left sidebar if hidden,
// closes an open list with its own bar button, removes the flow and the workflow it added on the fake server (#48) and
// switches back to cao; each step on its own.
async function t13(ctx) {
  const state = { sidebarHidden: false, flowAdded: false, serverDown: false, workflowAdded: false };
  let problems;
  try {
    problems = await t13Steps(ctx, state);
  } catch (e) {
    problems = [e.message];
  }
  if (state.serverDown)
    try {
      await ctx.fake.up();
    } catch (e) {
      problems.push(e.message);
    }
  if (state.sidebarHidden)
    try {
      sidebar(ctx, "show");
    } catch (e) {
      problems.push(e.message);
    }
  problems.push(...(await closeBarList(ctx)));
  if (state.flowAdded)
    try {
      await fakeCall(ctx, "DELETE", `/flows/${T13_FLOW}`);
    } catch (e) {
      problems.push(e.message);
    }
  if (state.workflowAdded)
    try {
      await fakeCall(ctx, "DELETE", `/workflows/${T13_WORKFLOW}`);
    } catch (e) {
      problems.push(e.message);
    }
  try {
    layoutSwitch(ctx, "cao");
  } catch (e) {
    problems.push(e.message);
  }
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...statusCheck("cao")(ctx)];
}

// ---------- U12 (T11): CAO failure states ----------

// T11: the CAO session's line and the normal agent's line are in the lines (a missing one is named).
function t11ShownProblems(lines, { caoKey, normalAddress }) {
  const list = Array.isArray(lines) ? lines : [];
  return [
    ...(list.some((l) => lineHas(l, caoKey)) ? [] : [`tree-side.lines has no line ${caoKey}`]),
    ...(list.some((l) => isAgentLine(l) && l.target?.address === normalAddress)
      ? []
      : [`tree-side.lines has no line for ${normalAddress}`]),
  ];
}

// T11 (Q143 A): every CAO line (one holding a cao: key, caoKey's included, or any isCao line) has dim; the normal agent's line and the machine
// heading do not. A missing line is a problem, never a pass.
export function caoDimProblems(lines, { caoKey, normalAddress, machineKey }) {
  const list = Array.isArray(lines) ? lines : [];
  const out = t11ShownProblems(list, { caoKey, normalAddress });
  const caoKeyed = (x) => [x?.key, ...(Array.isArray(x?.keys) ? x.keys : [])].some((k) => typeof k === "string" && k.startsWith("cao:"));
  for (const l of list.filter((x) => caoKeyed(x) || x?.isCao === true))
    if (l.dim !== true) out.push(`CAO line ${lineText(l)} (${l.key}) is not dimmed`);
  if (list.find((l) => isAgentLine(l) && l.target?.address === normalAddress)?.dim === true)
    out.push(`the normal agent ${normalAddress} is dimmed`);
  const machine = list.find((l) => lineHas(l, machineKey));
  if (!machine) out.push(`tree-side.lines has no line ${machineKey}`);
  else if (machine.dim === true) out.push(`${machineKey} is dimmed`);
  return out;
}

// T11 (Q146 B): caowin.cao says unreachable AND has a checkedAt later than since (T11's switch to tree). C3 left
// unreachable true, and only the tree copy writes checkedAt, so this proves that copy checked by itself.
export function freshDownProblems(shared, since) {
  const cao = shared?.["caowin.cao"];
  const out = cao?.unreachable === true ? [] : ["caowin.cao.unreachable is not true"];
  const at = cao?.checkedAt;
  if (!Number.isFinite(at))
    out.push(
      `caowin.cao.checkedAt is ${JSON.stringify(at ?? null)}, wanted a time after T11's switch to tree at ${since} (only the tree copy writes it)`,
    );
  else if (!(at > since)) out.push(`caowin.cao.checkedAt ${at} is not after T11's switch to tree at ${since}`);
  return out;
}

// T10 (Q146 B): with the server up, no line has dim.
export const noDimProblems = (lines) =>
  (Array.isArray(lines) ? lines : [])
    .filter((l) => l !== null && typeof l === "object" && Object.hasOwn(l, "dim"))
    .map((l) => `${l.key} has dim with the server up`);

// T11: normal agent n11 on cao-local in folder a11; CAO session cao-t11 with supervisor s11c (no pane: needs only Herdr,
// not the fake server). T11_POLL_MS: the 10 s check, the 4 s call limit, the 1 s tick and a margin.
export const T11 = { folder: "a11", agent: "n11", session: "cao-t11", supervisor: "s11c" };
export const T11_POLL_MS = 30_000;
const T11_STOP =
  "T11 stop (Q147 A): the CAO stand-in did not show in tree-side.lines with the fake CAO server down; report to the supervisor, do not weaken T11";

// T11 (Q146 B, after C3): the stand-ins, the server down (already: returns at once), since right before the switch to
// tree; both lines shown (else stop, Q147 A); then caowin.cao fresh and down, CAO lines dimmed, the rest not.
// The heading `Sessions (unreachable)`, no retry note and the dimmed Sessions rows: by eye on T11-unreachable.
async function t11Steps(ctx, state) {
  const made = makeScratchFolders(ctx.run.root, [T11.folder]);
  if (made.kind !== "folders") return [made.reason];
  const add = (address) => (state.started.push(address), address);
  const agent = { name: T11.agent, state: "idle", folder: made.paths[0], machine: "cao-local" };
  const n11 = add(startMachineAgent(ctx.run, agent, { runIsoFn: ctx.runIsoFn }));
  const supLabels = { "cao.profile": "supervisor", "cao.window": T11.supervisor };
  add(startTerminal(ctx.run, standInArgs(T11.session, T11.supervisor, { labels: supLabels }), { runIsoFn: ctx.runIsoFn }));
  await ctx.fake.down();
  const since = ctx.now();
  layoutSwitch(ctx, "tree");
  const keys = { caoKey: `cao:${T11.session}`, normalAddress: n11, machineKey: "machine:cao-local" };
  const lines = () => treeProbe(ctx).lines;
  let problems = await poll(() => t11ShownProblems(lines(), keys), ctx.sleep);
  if (problems.length) return [...problems, T11_STOP];
  problems = await poll(
    () => [...freshDownProblems(readShared(ctx.run.root), since), ...caoDimProblems(lines(), keys)],
    ctx.sleep,
    T11_POLL_MS,
  );
  const unreachable = shot(ctx, "T11-unreachable");
  return [...problems, unreachable.problem].filter(Boolean);
}

// T11: every outcome after the folder kills what T11 started and switches back to cao; each step on its own.
async function t11(ctx) {
  const state = { started: [] };
  let problems;
  try {
    problems = await t11Steps(ctx, state);
  } catch (e) {
    problems = [e.message];
  }
  killAll(ctx, state.started);
  try {
    layoutSwitch(ctx, "cao");
  } catch (e) {
    problems.push(e.message);
  }
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...statusCheck("cao")(ctx)];
}

// C10 (U6, NFR4.3): in cao, a click on the first fixture CAO session's row, found by name, writes {kind, name} only.
// #31 (FR4): that CAO session's terminal has no pane, so the click peeks it: C10 starts once no toast shows
// (toastFreeStatus), then after the click no toast or error for 2 s, the peek shown and closed with T7's settle wait
// (t7AfterSessionsClick, layout cao; timeout shot C10-peek-settle). A peek still open after a failure is closed too,
// so C3 never starts under one. The selection is checked on every outcome.
async function c10(ctx) {
  const start = await toastFreeStatus(ctx, "C10");
  const focus = focusOf(start);
  const geometry = { top: AT.caoSessionsTop, pitch: AT.sessionPitch, x: AT.sessionX, maxY: AT.caoSessionsBottom };
  const row = sessionRowPoint(sessionsOrder(ctx, T8.session), ctx.names[0], geometry);
  if (row.kind === "error") return [row.reason];
  await click(ctx, row.point);
  const where = `after the Sessions click on ${ctx.names[0]}`;
  const problems = await t7AfterSessionsClick(ctx, start.overlays ?? [], focus, where, "C10-peek-settle", "cao");
  if (overlays(ctx).includes(PEEK)) problems.push(...(await closePeek(ctx, focus, "C10-peek-settle")).map((p) => `closing the peek: ${p}`));
  return [
    ...problems,
    ...(await poll(() => selectionProblems(readShared(ctx.run.root), ctx.names[0]), ctx.sleep)),
    ...statusCheck("cao")(ctx),
  ];
}

// ---------- #51 (T14): the Sessions highlight follows the focus in tree ----------

// Two CAO sessions, each with one agent that has a pane, and one plain agent. T14 runs after C3 (server down): the
// highlight is read from terminals() and focused(), never from a CAO call.
export const T14 = { a: { session: "cao-t14a", agent: "a14" }, b: { session: "cao-t14b", agent: "b14" }, plain: "n14" };
const T14_EARLY_MS = 150; // R-01: a shot this soon after the first focus move shows whether Herdr repainted by itself
// The keys of the folded lines in tree-side.lines, sorted (the folds as drawn).
export const foldedKeys = (lines) =>
  (Array.isArray(lines) ? lines : [])
    .filter((l) => l?.folded === true)
    .map((l) => l.key)
    .sort();
// T14 (FR1.1, FR1.3, FR1.5): caowin.sessionsMark is want (a CAO session name, or null); caowin.selection and the
// folded lines are still was's.
export function sessionsMarkProblems(shared, want, was) {
  const mark = shared["caowin.sessionsMark"] ?? null;
  const out = mark === want ? [] : [`caowin.sessionsMark is ${JSON.stringify(mark)}, wanted ${JSON.stringify(want)}`];
  const selection = shared["caowin.selection"] ?? null;
  if (JSON.stringify(selection) !== JSON.stringify(was.selection))
    out.push(`caowin.selection changed to ${JSON.stringify(selection)}, was ${JSON.stringify(was.selection)}`);
  const folded = foldedKeys(shared["tree-side.lines"]);
  if (JSON.stringify(folded) !== JSON.stringify(was.folded))
    out.push(`the folded lines changed to ${JSON.stringify(folded)}, were ${JSON.stringify(was.folded)}`);
  return out;
}

// T14 steps (NFR2): a14 in cao-t14a and b14 in cao-t14b (CAO panes on cao-local), n14 plain; in tree, agent.focus on
// a14 (an early shot T14-early 150 ms after, noted), then b14, then n14: caowin.sessionsMark follows (cao-t14a,
// cao-t14b, null; shots T14-focus-a, T14-focus-b, T14-focus-none), each within 5 s (the time noted), caowin.selection
// and the folds as at the start throughout.
async function t14Steps(ctx, state, notes) {
  const add = (address) => (state.started.push(address), address);
  const pane = ({ session, agent }) =>
    add(
      startCaoPane(
        ctx.run,
        {
          name: agent,
          state: "idle",
          labels: { "cao.session": session, "cao.terminal_id": agent, "cao.profile": "developer", "cao.window": agent },
        },
        { runIsoFn: ctx.runIsoFn },
      ),
    );
  const a = pane(T14.a);
  const b = pane(T14.b);
  const plain = add(startNormalAgents(ctx.run, { runIsoFn: ctx.runIsoFn, list: [[T14.plain, "idle"]] })[0]);
  layoutSwitch(ctx, "tree");
  const lines = () => treeProbe(ctx).lines;
  let problems = await poll(
    () => [
      ...statusCheck("tree")(ctx),
      ...state.started.filter((x) => !agentLineOf(lines(), x)).map((x) => `tree-side.lines has no line for ${x}`),
    ],
    ctx.sleep,
  );
  if (problems.length) return problems;
  // The Spaces block hidden, so the Sessions block is tall enough to show cao-t14a and cao-t14b on the shots
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "layout.hide", "--id", "spaces"]), "layout.hide spaces");
  state.spacesHidden = true;
  await ctx.sleep(SETTLE_MS);
  const start = readShared(ctx.run.root);
  const was = { selection: start["caowin.selection"] ?? null, folded: foldedKeys(start["tree-side.lines"]) };
  const shots = [];
  for (const [address, want, name] of [
    [a, T14.a.session, "T14-focus-a"],
    [b, T14.b.session, "T14-focus-b"],
    [plain, null, "T14-focus-none"],
  ]) {
    must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "agent.focus", "--terminal", address]), `agent.focus ${address}`);
    const t0 = ctx.now();
    if (address === a) {
      await ctx.sleep(T14_EARLY_MS);
      shots.push(shot(ctx, "T14-early"));
      const early = JSON.stringify(readShared(ctx.run.root)["caowin.sessionsMark"] ?? null);
      notes.push(
        `T14 early (R-01): shot T14-early ${T14_EARLY_MS} ms after agent.focus ${a} (caowin.sessionsMark then ${early}); whether the ${T14.a.session} row moved before the 1 s tick is seen on it`,
      );
    }
    problems = await poll(() => sessionsMarkProblems(readShared(ctx.run.root), want, was), ctx.sleep, T12_SYNC_MS);
    shots.push(shot(ctx, name));
    if (problems.length) return problems.map((p) => `after agent.focus ${address}: ${p}`);
    notes.push(`T14 ${name}: caowin.sessionsMark ${JSON.stringify(want)} within ${ctx.now() - t0} ms of agent.focus`);
  }
  return shots.map((s) => s.problem).filter(Boolean);
}

// T14: every outcome kills what T14 started and switches back to cao; each step on its own.
async function t14(ctx, notes) {
  const state = { started: [], spacesHidden: false };
  let problems;
  try {
    problems = await t14Steps(ctx, state, notes);
  } catch (e) {
    problems = [e.message];
  }
  if (state.spacesHidden)
    try {
      must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "layout.show", "--id", "spaces"]), "layout.show spaces");
    } catch (e) {
      problems.push(e.message);
    }
  killAll(ctx, state.started);
  try {
    layoutSwitch(ctx, "cao");
  } catch (e) {
    problems.push(e.message);
  }
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...statusCheck("cao")(ctx)];
}

// ---------- #56 (T15): tree places agents where they run ----------

// w15: a shell started in where/a, then `cd where/b` and a stand-in typed into it; a15: a stand-in started in where/a
// (so where keeps two children and never merges); m15 in repository r15's main and d15 in its detached worktree
// target-legal (so r15 keeps two worktree lines).
export const T15 = {
  from: "where/a",
  to: "where/b",
  repo: "r15",
  detach: "target-legal",
  moved: "w15",
  stay: "a15",
  main: "m15",
  detached: "d15",
};
const SHELL_UP_MS = 3_000;

// T15 steps (NFR6, AC5.1.7): where holds a (a15) and b (w15, moved there by its `cd`); r15 holds main (m15) and
// target-legal (d15). Shot T15-tree.
async function t15Steps(ctx, state) {
  const made = makeScratchFolders(ctx.run.root, [T15.from, T15.to]);
  if (made.kind !== "folders") return [made.reason];
  const [from, to] = made.paths;
  const { main, detached } = makeScratchRepo(ctx.run.root, { runGit: ctx.runGit, name: T15.repo, detach: T15.detach });
  const add = (address) => (state.started.push(address), address);
  const moved = add(startShellSpace(ctx.run, T15.moved, from, { runIsoFn: ctx.runIsoFn }));
  const list = [
    [T15.stay, "idle", from],
    [T15.main, "idle", main],
    [T15.detached, "working", detached],
  ];
  const [stay, m, d] = startNormalAgents(ctx.run, { runIsoFn: ctx.runIsoFn, list }).map(add);
  await ctx.sleep(SHELL_UP_MS); // shortcut: a fixed wait for the shell to take input, as the #56 probe; poll its pane if it flakes
  must(ctx.runIsoFn(ctx.run, "hc", cdStandInSendArgs(moved, to, "idle")), `hc send ${moved}`);
  layoutSwitch(ctx, "tree");
  const folder = {
    parent: "where",
    children: [
      ["a", stay],
      ["b", moved],
    ],
  };
  const repo = {
    repo: T15.repo,
    worktrees: [
      ["main", m],
      [T15.detach, d],
    ],
  };
  const problems = await poll(() => {
    const lines = treeProbe(ctx).lines;
    const base = machineBase(lines, "machine:");
    const repoCheck = base.kind === "depth" ? repoProblems(lines, { ...repo, depth: base.depth }) : [base.reason];
    return [...statusCheck("tree")(ctx), ...folderProblems(lines, folder), ...repoCheck];
  }, ctx.sleep);
  const tree = shot(ctx, "T15-tree");
  return [...problems, tree.problem].filter(Boolean);
}

// T15: every outcome kills what T15 started and switches back to cao.
async function t15(ctx) {
  const state = { started: [] };
  let problems;
  try {
    problems = await t15Steps(ctx, state);
  } catch (e) {
    problems = [e.message];
  }
  killAll(ctx, state.started);
  try {
    layoutSwitch(ctx, "cao");
  } catch (e) {
    problems.push(e.message);
  }
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...statusCheck("cao")(ctx)];
}

// ---------- r2 U2 (T16): the keys of tree and cao ----------

// wtype arguments for a Herdr key name ("ctrl-shift-s", "alt-n"): each modifier held, the key, the modifiers let go.
// r2 U5: Herdr's backtick is the keysym grave (key-probe 2026-12-26).
export function chordArgs(chord) {
  const parts = String(chord).split("-");
  const key = parts.pop();
  return [...parts.flatMap((m) => ["-M", m]), "-k", key === "`" ? "grave" : key, ...[...parts].reverse().flatMap((m) => ["-m", m])];
}
// tree-side.tops' heads (address === top), in line order; anything else is none.
export const headsOf = (tops) =>
  (Array.isArray(tops) ? tops : []).filter((t) => typeof t?.address === "string" && t.address === t.top).map((t) => t.address);
// The head alt-n (dir 1) or alt-p (-1) should reach from head address, wrapping; from no head, the first or last; null
// with no head. A smoke-side copy of lib/tree.js topStep's rule for a focused head (the smoke modules import nothing from lib/).
export function nextHead(tops, address, dir) {
  const heads = headsOf(tops);
  if (!heads.length) return null;
  const i = heads.indexOf(address);
  if (i === -1) return dir === 1 ? heads[0] : heads.at(-1);
  return heads[(i + dir + heads.length) % heads.length];
}
// T16: each address is a head in tree-side.tops (r2 U2 D8).
export function topsProblems(tops, addresses) {
  if (!Array.isArray(tops)) return ["tree-side.tops is not a list"];
  const heads = headsOf(tops);
  return addresses.filter((a) => !heads.includes(a)).map((a) => `tree-side.tops has no head ${a}`);
}
// T16: how many New CAO session dialogs (cao-window-panel overlays) are listed.
export const dialogCount = (overlays) => (Array.isArray(overlays) ? overlays : []).filter((o) => o === PANEL || o?.id === PANEL).length;

export const T16 = { first: "k16a", second: "k16b", session: "cao-t16", supervisor: "s16c" };
const press = (ctx, chord) => keys(ctx, ...chordArgs(chord));
const layoutIs = (ctx, want) => () => statusCheck(want)(ctx);
// T16: the focus is on address: a pane agent by status agent (also with the tree sidebar hidden, when tree-side does
// not render); a no-pane one by its peek and tree-side's mark (focused().terminal during a peek, probe P-b).
function focusedOn(ctx, address, hasPane) {
  const s = readStatus(ctx.run, ctx.runIsoFn);
  if (s.problem) return [s.problem];
  if (hasPane) return s.status.agent === address ? [] : [`status agent is ${s.status.agent}, wanted ${address}`];
  const peek = JSON.stringify(s.status.overlays ?? []).includes(`"${PEEK}"`) ? [] : [`no peek of ${address}`];
  return [...peek, ...focusProblems(treeProbe(ctx).lines, address)];
}
// T16: one New CAO session dialog opens on chord, and closes again (Close on the untouched form; Discard if it asks).
async function oneDialog(ctx, chord, where) {
  await waitNoLease(ctx);
  await press(ctx, chord);
  const problems = await poll(() => (isOpen(ctx) ? [] : [`${where}: ${chord} opened no New CAO session dialog`]), ctx.sleep);
  if (problems.length) return problems;
  await ctx.sleep(SETTLE_MS); // a second copy acting would open its own or be refused by then
  const n = dialogCount(overlayList(ctx));
  const out = n === 1 ? [] : [`${where}: ${chord} gave ${n} dialogs, wanted 1`];
  const s = shot(ctx, `T16-${where}-new`);
  await click(ctx, AT.close);
  if (isOpen(ctx)) await click(ctx, AT.discard);
  return [...out, ...(isOpen(ctx) ? [`${where}: the dialog did not close`] : []), s.problem].filter(Boolean);
}
// T16: chord sets caowin.rside to want (the panel block too in tree, where its saved state is read).
async function panelKey(ctx, chord, want, where) {
  await press(ctx, chord);
  const check = () =>
    where === "tree" ? t12PanelCheck(ctx, want) : barProblems(readShared(ctx.run.root)["caowin.rside"], want.open ? want.list : null);
  const problems = await poll(check, ctx.sleep, T12_SYNC_MS);
  return problems.map((p) => `${where}, after ${chord}: ${p}`);
}

// T16 steps (US2.1, US2.2, US2.4): k16a and k16b (panes) and cao-t16's supervisor s16c (no pane). ctrl-shift-a takes
// main to tree. alt-n from k16a walks every head of tree-side.tops round to k16a again: a pane head by status agent, s16c
// by its peek and mark, and the alt-n pressed inside that open peek must reach the head after s16c (supervisor Q1,
// noted); alt-p steps back. The tree sidebar hidden: alt-n still steps, ctrl-shift-s still opens one dialog. Shown again:
// ctrl-shift-s one dialog; ctrl-shift-h Schedules, ctrl-shift-u Workflows, again closed (one action per press: two
// copies acting would toggle twice); ctrl-shift-a tree -> main -> tree. In cao:
// ctrl-shift-s, ctrl-shift-h, ctrl-shift-u, ctrl-shift-a -> main. Shots T16-*.
async function t16Steps(ctx, state, notes) {
  const add = (address) => (state.started.push(address), address);
  const list = [
    [T16.first, "idle"],
    [T16.second, "idle"],
  ];
  const [first] = startNormalAgents(ctx.run, { runIsoFn: ctx.runIsoFn, list }).map(add);
  const supLabels = { "cao.profile": "supervisor", "cao.window": T16.supervisor };
  const sup = add(startTerminal(ctx.run, standInArgs(T16.session, T16.supervisor, { labels: supLabels }), { runIsoFn: ctx.runIsoFn }));
  layoutSwitch(ctx, "main");
  await ctx.sleep(SETTLE_MS);
  await press(ctx, "ctrl-shift-a");
  let problems = await poll(layoutIs(ctx, "tree"), ctx.sleep);
  if (problems.length) return problems.map((p) => `main, after ctrl-shift-a: ${p}`);
  const tops = () => readShared(ctx.run.root)["tree-side.tops"];
  problems = await poll(() => topsProblems(tops(), state.started), ctx.sleep);
  if (problems.length) return problems;
  const hasPane = (a) => agentLineOf(treeProbe(ctx).lines, a)?.target?.hasPane === true;
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "agent.focus", "--terminal", first]), `agent.focus ${first}`);
  problems = await poll(() => focusedOn(ctx, first, true), ctx.sleep);
  if (problems.length) return problems.map((p) => `after agent.focus ${first}: ${p}`);
  const shots = [];
  // alt-n round every head (AC2.4.1-AC2.4.4), back to k16a (the wrap)
  let at = first;
  let insidePeek = false;
  for (let n = headsOf(tops()).length; n > 0; n--) {
    const want = nextHead(tops(), at, 1);
    const peekOpen = overlays(ctx).includes(PEEK);
    await press(ctx, "alt-n");
    problems = await poll(() => focusedOn(ctx, want, hasPane(want)), ctx.sleep);
    if (want === sup) shots.push(shot(ctx, "T16-peek"));
    if (problems.length) return problems.map((p) => `alt-n from ${at}${peekOpen ? " inside its open peek" : ""}: ${p}`);
    if (peekOpen && at === sup) {
      insidePeek = true;
      shots.push(shot(ctx, "T16-from-peek"));
      notes.push(`T16 (Q1): alt-n pressed inside the open peek of ${sup} stepped to ${want}`);
    }
    at = want;
  }
  if (at !== first) return [`alt-n round ${headsOf(tops()).length} heads ended on ${at}, wanted ${first}`];
  if (!insidePeek) return [`alt-n never stepped from inside the open peek of ${sup}`];
  // alt-p (AC2.4.1): back one head, then alt-n forward again
  const back = nextHead(tops(), first, -1);
  await press(ctx, "alt-p");
  problems = await poll(() => focusedOn(ctx, back, hasPane(back)), ctx.sleep);
  if (problems.length) return problems.map((p) => `alt-p from ${first}: ${p}`);
  await press(ctx, "alt-n");
  problems = await poll(() => focusedOn(ctx, first, true), ctx.sleep);
  if (problems.length) return problems.map((p) => `alt-n from ${back}: ${p}`);
  // the tree sidebar hidden (AC2.4.5, AC2.1.6): alt-n still steps, ctrl-shift-s still opens one dialog
  const ahead = nextHead(tops(), first, 1);
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "layout.hide", "--id", "sidebar"]), "layout.hide sidebar");
  state.sidebarHidden = true;
  await ctx.sleep(SETTLE_MS);
  if (hasPane(ahead)) {
    await press(ctx, "alt-n");
    problems = await poll(() => focusedOn(ctx, ahead, true), ctx.sleep);
    shots.push(shot(ctx, "T16-hidden-alt-n"));
    if (problems.length) return problems.map((p) => `sidebar hidden, alt-n from ${first}: ${p}`);
  } else notes.push(`T16: the head after ${first} (${ahead}) has no pane; the hidden alt-n step is not checked`);
  problems = await oneDialog(ctx, "ctrl-shift-s", "tree-hidden");
  if (problems.length) return problems;
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "layout.show", "--id", "sidebar"]), "layout.show sidebar");
  state.sidebarHidden = false;
  await ctx.sleep(SETTLE_MS);
  // S/H/U in tree (US2.1, D1, D3)
  problems = await oneDialog(ctx, "ctrl-shift-s", "tree");
  if (problems.length) return problems;
  for (const [chord, want, name] of [
    ["ctrl-shift-h", { open: true, list: "flows" }, "T16-tree-schedules"],
    ["ctrl-shift-u", { open: true, list: "workflows" }, null],
    ["ctrl-shift-u", { open: false }, null],
  ]) {
    problems = await panelKey(ctx, chord, want, "tree");
    if (name) shots.push(shot(ctx, name));
    if (problems.length) return problems;
  }
  // ctrl-shift-a tree -> main -> tree (FR2.2, D10)
  await press(ctx, "ctrl-shift-a");
  problems = await poll(layoutIs(ctx, "main"), ctx.sleep);
  if (problems.length) return problems.map((p) => `tree, after ctrl-shift-a: ${p}`);
  await press(ctx, "ctrl-shift-a");
  problems = await poll(layoutIs(ctx, "tree"), ctx.sleep);
  if (problems.length) return problems.map((p) => `main, after ctrl-shift-a: ${p}`);
  // S/H/U in cao (US2.1, D2), then ctrl-shift-a -> main
  layoutSwitch(ctx, "cao");
  await ctx.sleep(SETTLE_MS);
  problems = await oneDialog(ctx, "ctrl-shift-s", "cao");
  if (problems.length) return problems;
  for (const [chord, want, name] of [
    ["ctrl-shift-h", { open: true, list: "flows" }, "T16-cao-schedules"],
    ["ctrl-shift-u", { open: true, list: "workflows" }, null],
    ["ctrl-shift-u", { open: false }, null],
  ]) {
    problems = await panelKey(ctx, chord, want, "cao");
    if (name) shots.push(shot(ctx, name));
    if (problems.length) return problems;
  }
  await press(ctx, "ctrl-shift-a");
  problems = await poll(layoutIs(ctx, "main"), ctx.sleep);
  if (problems.length) return problems.map((p) => `cao, after ctrl-shift-a: ${p}`);
  return shots.map((s) => s.problem).filter(Boolean);
}

// T16: every outcome closes an open peek and dialog, shows the tree sidebar, closes an open list, kills what T16
// started, takes the server down again and switches back to cao; each step on its own.
// T16 runs after C3 with the server up again (the CAO lines on its shots as normal), and takes it down again after.
async function t16(ctx, notes) {
  const state = { started: [], sidebarHidden: false, serverUp: false };
  let problems;
  try {
    await ctx.fake.up();
    state.serverUp = true;
    problems = await t16Steps(ctx, state, notes);
  } catch (e) {
    problems = [e.message];
  }
  const step = async (f) => {
    try {
      await f();
    } catch (e) {
      problems.push(e.message);
    }
  };
  await step(() => overlays(ctx).includes(PEEK) && must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "overlay.close"]), "overlay.close"));
  await step(async () => {
    if (isOpen(ctx)) await click(ctx, AT.close);
    if (isOpen(ctx)) await click(ctx, AT.discard);
  });
  if (state.sidebarHidden)
    await step(() => must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "layout.show", "--id", "sidebar"]), "layout.show sidebar"));
  await step(async () => {
    const open = readShared(ctx.run.root)["caowin.rside"];
    if (open?.open !== true) return;
    layoutSwitch(ctx, "tree");
    await ctx.sleep(SETTLE_MS);
    problems.push(...(await closeBarList(ctx)));
  });
  killAll(ctx, state.started);
  if (state.serverUp) await step(() => ctx.fake.down());
  await step(() => layoutSwitch(ctx, "cao"));
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...statusCheck("cao")(ctx)];
}

// ---------- r2 U3 (T17): the highlighted Sessions row comes into view in tree ----------

// 29 no-pane CAO stand-ins (one CAO session each, cao-t17-01..29), then the target, a CAO pane (cao-t17-30) started
// after every other row so it is the last Sessions row (oldest first; the zero padding keeps equal times in order),
// and one plain agent n17. With the Spaces block shown, 30+ rows overflow the Sessions block.
export const T17 = { count: 30, plain: "n17" };
export const t17Ids = () => Array.from({ length: T17.count }, (_, i) => `t17-${String(i + 1).padStart(2, "0")}`);
const T17_HOLD_MS = 3_000; // 3 ticks with the highlight unchanged: no new scroll request (AC3.2.2)

// T17 (D10): the probe caowin.sessionsScroll {name, index, n} names `name` with count `n`; a missing probe is null, 0.
export function sessionsScrollProblems(shared, { name, n }) {
  const probe = shared["caowin.sessionsScroll"] ?? null;
  const out = [];
  if ((probe?.name ?? null) !== name)
    out.push(`caowin.sessionsScroll.name is ${JSON.stringify(probe?.name ?? null)}, wanted ${JSON.stringify(name)}`);
  if ((probe?.n ?? 0) !== n) out.push(`caowin.sessionsScroll.n is ${probe?.n ?? 0}, wanted ${n}`);
  return out;
}
// r2 U5: the probe's row is in the Sessions list's view: its place {y, view, content} (the handle's, once the request
// has run) holds the row, whose top in the content is the padding 6 then index rows at AT.sessionPitch (31 px + gap 2).
// overflows: more rows than fit, so the list itself must scroll (a view as tall as its content is cut by its parent:
// T17 2026-12-26, view 0-1132 of 1132).
export function sessionsInViewProblems(shared, { overflows = false } = {}) {
  const p = shared["caowin.sessionsScroll"] ?? null;
  if (![p?.index, p?.y, p?.view, p?.content].every(Number.isFinite)) return ["caowin.sessionsScroll has no place (y, view, content) yet"];
  if (overflows && p.view >= p.content)
    return [`the Sessions list does not scroll: its view ${p.view} is its whole content ${p.content}, so its parent cuts it`];
  const top = 6 + p.index * AT.sessionPitch;
  const bottom = top + AT.sessionPitch - 2;
  if (top >= p.y && bottom <= p.y + p.view) return [];
  return [`Sessions row ${p.index} at ${top}-${bottom} is outside the view ${p.y}-${p.y + p.view} (content ${p.content})`];
}
const markIs = (ctx, want) => () => {
  const mark = readShared(ctx.run.root)["caowin.sessionsMark"] ?? null;
  return mark === want ? [] : [`caowin.sessionsMark is ${JSON.stringify(mark)}, wanted ${JSON.stringify(want)}`];
};

// T17 steps (FR3.2, FR3.3): in tree, every row listed; agent.focus on the target: the probe names it, n + 1 (AC3.2.1,
// AC3.2.3); 3 s later n unchanged (AC3.2.2); n17 then the target again: n unchanged (AC3.2.4); shot T17 (AC3.3.3).
async function t17Steps(ctx, state, notes) {
  const add = (address) => (state.started.push(address), address);
  const ids = t17Ids();
  const targetId = ids.at(-1);
  const name = `cao-${targetId}`;
  for (const id of ids.slice(0, -1)) add(startTerminal(ctx.run, standInArgs(`cao-${id}`, id), { runIsoFn: ctx.runIsoFn }));
  const labels = { "cao.session": name, "cao.terminal_id": targetId, "cao.profile": "developer", "cao.window": targetId };
  const target = add(startCaoPane(ctx.run, { name: targetId, state: "idle", labels }, { runIsoFn: ctx.runIsoFn }));
  const plain = add(startNormalAgents(ctx.run, { runIsoFn: ctx.runIsoFn, list: [[T17.plain, "idle"]] })[0]);
  layoutSwitch(ctx, "tree");
  const lines = () => treeProbe(ctx).lines;
  let problems = await poll(
    () => [
      ...statusCheck("tree")(ctx),
      ...state.started.filter((x) => !agentLineOf(lines(), x)).map((x) => `tree-side.lines has no line for ${x}`),
    ],
    ctx.sleep,
  );
  if (problems.length) return problems;
  await ctx.sleep(SETTLE_MS);
  const n0 = readShared(ctx.run.root)["caowin.sessionsScroll"]?.n ?? 0;
  const want = { name, n: n0 + 1 };
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "agent.focus", "--terminal", target]), `agent.focus ${target}`);
  // r2 U5: the row is in view once the request has run (the probe's place), not only asked for
  const seen = () => {
    const sh = readShared(ctx.run.root);
    const named = sessionsScrollProblems(sh, want);
    return named.length ? named : sessionsInViewProblems(sh, { overflows: true });
  };
  problems = await poll(seen, ctx.sleep, T12_SYNC_MS);
  if (problems.length) return problems.map((p) => `after agent.focus ${target}: ${p}`);
  const probe = readShared(ctx.run.root)["caowin.sessionsScroll"];
  notes.push(
    `T17: caowin.sessionsScroll named ${probe.name} at index ${probe.index} (n ${n0} -> ${probe.n}), view ${probe.y}-${probe.y + probe.view} of ${probe.content}`,
  );
  await ctx.sleep(SETTLE_MS); // r2 U5: the list has settled before the shot
  const scrolled = shot(ctx, "T17-scrolled"); // r2 U4 (supervisor): the Sessions list seen while scrolled, in tree
  if (scrolled.problem) return [scrolled.problem];
  await ctx.sleep(T17_HOLD_MS);
  problems = sessionsScrollProblems(readShared(ctx.run.root), want);
  if (problems.length) return problems.map((p) => `3 s later: ${p}`);
  for (const [address, mark] of [
    [plain, null],
    [target, name],
  ]) {
    must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "agent.focus", "--terminal", address]), `agent.focus ${address}`);
    problems = await poll(markIs(ctx, mark), ctx.sleep, T12_SYNC_MS);
    if (problems.length) return problems.map((p) => `after agent.focus ${address}: ${p}`);
  }
  await ctx.sleep(SETTLE_MS);
  problems = sessionsScrollProblems(readShared(ctx.run.root), want);
  if (problems.length) return problems.map((p) => `${T17.plain}, then the target again: ${p}`);
  const s = shot(ctx, "T17");
  return s.problem ? [s.problem] : [];
}

// T17: every outcome kills what T17 started and switches back to cao; each step on its own.
async function t17(ctx, notes) {
  const state = { started: [] };
  let problems;
  try {
    problems = await t17Steps(ctx, state, notes);
  } catch (e) {
    problems = [e.message];
  }
  killAll(ctx, state.started);
  try {
    layoutSwitch(ctx, "cao");
  } catch (e) {
    problems.push(e.message);
  }
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...statusCheck("cao")(ctx)];
}

// ---------- r2 U5 (T19, T20): the last pane on Alt + backtick; ctrl-shift-m tree -> focus and back ----------

export const T19 = { a: "lp19a", b: "lp19b", c: "lp19c", session: "cao-t19", supervisor: "s19c" };
// the key spelling a real key press proved (key-probe 2026-12-26); wtype presses it as Alt + grave (chordArgs)
export const LAST_PANE = "alt-`";
// one letter typed after each focus move or press, a new one each time, so a screen shows where each one went
const T19_MARKS = "abcdefghijklmnop";

// T19 (FR3.1, FR3.3): screens: {address: hc read text} of the live cat -v terminals. mark is on want's screen and on no
// other, and no screen shows a backtick (cat -v shows an Alt + backtick that reached the program as ^[`). want null
// (Revision 1: the dialog keeps the keys): mark is on no screen.
export function lastPaneProblems(screens, want, mark) {
  const out = [];
  for (const [address, text] of Object.entries(screens)) {
    if (text.includes("`")) out.push(`a backtick reached ${address}: ${JSON.stringify(text.trim().slice(-40))}`);
    if (address !== want && text.includes(mark))
      out.push(`${mark} reached ${address}, ${want === null ? "wanted on no screen" : `wanted only ${want}`}`);
  }
  if (want !== null && !(screens[want] ?? "").includes(mark)) out.push(`${mark} did not reach ${want}`);
  return out;
}

// T19: the focus is on want: the next mark typed (wtype) shows on want's screen only, read from every live cat -v
// terminal in state.cats (hc read; a failed read is a problem). Problems carry where.
async function t19FocusOn(ctx, state, want, where) {
  const mark = T19_MARKS[state.marks++];
  await keys(ctx, mark);
  const check = () => {
    const screens = {};
    for (const address of state.cats) {
      const r = ctx.runIsoFn(ctx.run, "hc", ["read", address]);
      if (r.error || r.status !== 0) return [`hc read ${address} failed: ${(r.stderr || r.stdout || "").trim()}`];
      screens[address] = r.stdout;
    }
    return lastPaneProblems(screens, want, mark);
  };
  return (await poll(check, ctx.sleep)).map((p) => `${where}: ${p}`);
}
// T19: Alt + backtick from `from`, then the focus on want.
async function t19Press(ctx, state, from, want, where = `${LAST_PANE} from ${from}`) {
  await press(ctx, LAST_PANE);
  return t19FocusOn(ctx, state, want, where);
}
// T19: pane.focus on address, then the focus on it.
async function t19Focus(ctx, state, address) {
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "pane.focus", "--terminal", address]), `pane.focus ${address}`);
  await ctx.sleep(SETTLE_MS);
  return t19FocusOn(ctx, state, address, `pane.focus ${address}`);
}
// T19 (Revision 1): from `from`, a peek of a no-pane CAO supervisor (a peek records nothing), then Alt + backtick: the
// peek closed and `from` has the focus; the supervisor's screen is read with the cat -v ones (typed text echoes there),
// so neither the mark nor a backtick may reach it. A failure notes herdr-app status and the supervisor's hc read.
async function t19PeekPress(ctx, state, from, notes) {
  const labels = { "cao.profile": "supervisor", "cao.window": T19.supervisor };
  const sup = startTerminal(ctx.run, standInArgs(T19.session, T19.supervisor, { labels }), { runIsoFn: ctx.runIsoFn });
  state.cats.push(sup);
  // a terminal hc run just started can be unknown to Herdr for a moment ("no running terminal"), so the peek is retried
  const peekOf = () => {
    const r = ctx.runIsoFn(ctx.run, "herdr-app", ["do", "terminal.peek", "--terminal", sup]);
    return !r.error && r.status === 0 ? [] : [`terminal.peek ${sup} failed: ${(r.stderr || r.stdout || r.error?.message || "").trim()}`];
  };
  const where = `${LAST_PANE} from ${from} inside the peek of ${sup}`;
  let opened = await poll(peekOf, ctx.sleep);
  if (!opened.length) opened = await poll(() => (overlays(ctx).includes(PEEK) ? [] : [`no peek after terminal.peek ${sup}`]), ctx.sleep);
  if (opened.length) return opened;
  await press(ctx, LAST_PANE);
  const problems = await t19FocusOn(ctx, state, from, where);
  if (overlays(ctx).includes(PEEK)) problems.push(`${where}: the peek is still open`);
  if (problems.length) {
    const s = readStatus(ctx.run, ctx.runIsoFn);
    const r = ctx.runIsoFn(ctx.run, "hc", ["read", sup]);
    notes.push(`T19 peek: herdr-app status ${s.problem ?? JSON.stringify(s.status)}; hc read ${sup}: ${JSON.stringify(r.stdout ?? "")}`);
  }
  return problems;
}
// T19 (Revision 1): from `from`, the New session dialog opened (ctrl-shift-s), then Alt + backtick: the dialog is still
// open (overlay and lease), herdr-app status shows the same focused pane, and the next mark reaches no screen (the
// dialog keeps the keys; a pane.focus under it would give them to that pane, probe). Then the dialog is closed.
async function t19DialogPress(ctx, state, from) {
  const where = `${LAST_PANE} from ${from} with the New session dialog open`;
  await waitNoLease(ctx);
  await press(ctx, "ctrl-shift-s");
  const opened = await poll(() => (isOpen(ctx) ? [] : [`ctrl-shift-s opened no New CAO session dialog`]), ctx.sleep);
  if (opened.length) return opened;
  const paneOf = () => readStatus(ctx.run, ctx.runIsoFn).status?.focused_pane ?? null;
  const before = paneOf();
  await press(ctx, LAST_PANE);
  const problems = isOpen(ctx) && leaseLive(ctx) ? [] : [`${where}: the dialog is no longer open`];
  const after = paneOf();
  if (after !== before) problems.push(`${where}: the focused pane moved from ${before} to ${after}`);
  problems.push(...(await t19FocusOn(ctx, state, null, where)));
  if (problems.length) return problems;
  await click(ctx, AT.close);
  if (isOpen(ctx)) await click(ctx, AT.discard); // the typed mark made the form edited: Close asks first
  return isOpen(ctx) ? [`${where}: the dialog did not close`] : [];
}

// T19 steps (FR3.1-FR3.6): A, B and C are cat -v terminals, each in a space of its own, so every press below crosses
// spaces, not only tabs. In tree with the left sidebar hidden (FR3.5): A, B; the key -> A, again -> B. C; B closed; the
// key -> A (B skipped), again -> C. A move to A made in tree; a peek of a no-pane CAO supervisor, the key -> A, the
// peek closed (Revision 1); the New session dialog open, the key does nothing (Revision 1); in focus the key -> C (the list carried over). In cao the key -> A. Every check also finds
// no backtick on any screen. Shots T19-tree, T19-focus.
async function t19Steps(ctx, state, notes) {
  const [a, b, c] = [T19.a, T19.b, T19.c].map((name) => {
    const address = startCatSpace(ctx.run, name, ctx.run.root, { runIsoFn: ctx.runIsoFn });
    state.cats.push(address);
    return address;
  });
  notes.push(`T19: A ${a}, B ${b}, C ${c}, each in its own space`);
  layoutSwitch(ctx, "tree");
  let problems = await poll(layoutIs(ctx, "tree"), ctx.sleep);
  if (problems.length) return problems;
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "layout.toggle", "--id", "sidebar"]), "layout.toggle sidebar");
  state.toggled = true;
  await ctx.sleep(SETTLE_MS);
  const steps = [
    () => t19Focus(ctx, state, a),
    () => t19Focus(ctx, state, b),
    () => t19Press(ctx, state, b, a),
    () => t19Press(ctx, state, a, b),
    () => t19Focus(ctx, state, c),
  ];
  for (const step of steps) {
    problems = await step();
    if (problems.length) return problems;
  }
  const tree = shot(ctx, "T19-tree");
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "terminal.kill", "--terminal", b]), `terminal.kill ${b}`);
  state.cats = state.cats.filter((x) => x !== b);
  await ctx.sleep(SETTLE_MS);
  for (const step of [
    () => t19Press(ctx, state, c, a, `${LAST_PANE} from ${c}, ${b} closed`),
    () => t19Press(ctx, state, a, c),
    () => t19Focus(ctx, state, a),
    () => t19PeekPress(ctx, state, a, notes),
    () => t19DialogPress(ctx, state, a),
  ]) {
    problems = await step();
    if (problems.length) return problems;
  }
  layoutSwitch(ctx, "focus");
  problems = await poll(layoutIs(ctx, "focus"), ctx.sleep);
  if (problems.length) return problems;
  problems = await t19Press(ctx, state, a, c, `focus, ${LAST_PANE} from ${a}`);
  if (problems.length) return problems;
  const focus = shot(ctx, "T19-focus");
  layoutSwitch(ctx, "cao");
  problems = await poll(layoutIs(ctx, "cao"), ctx.sleep);
  if (problems.length) return problems;
  problems = await t19Press(ctx, state, c, a, `cao, ${LAST_PANE} from ${c}`);
  return [...problems, tree.problem, focus.problem].filter(Boolean);
}

// T19: every outcome shows the tree sidebar again, kills what T19 started and is still live, and switches back to cao;
// each step on its own.
async function t19(ctx, notes) {
  const state = { cats: [], marks: 0, toggled: false };
  let problems;
  try {
    problems = await t19Steps(ctx, state, notes);
  } catch (e) {
    problems = [e.message];
  }
  try {
    if (overlays(ctx).includes(PEEK)) ctx.runIsoFn(ctx.run, "herdr-app", ["do", "overlay.close"]); // a failed peek step
    if (isOpen(ctx)) await click(ctx, AT.close); // a failed dialog step
    if (isOpen(ctx)) await click(ctx, AT.discard);
  } catch (e) {
    problems.push(e.message);
  }
  if (state.toggled)
    try {
      layoutSwitch(ctx, "tree");
      await ctx.sleep(SETTLE_MS);
      must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "layout.toggle", "--id", "sidebar"]), "layout.toggle sidebar");
    } catch (e) {
      problems.push(e.message);
    }
  killAll(ctx, state.cats);
  try {
    layoutSwitch(ctx, "cao");
  } catch (e) {
    problems.push(e.message);
  }
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...statusCheck("cao")(ctx)];
}

// T20 steps (FR2.1-FR2.4): tree -> ctrl-shift-m -> focus -> ctrl-shift-m -> tree; then exactly tree -> ctrl-shift-m ->
// focus -> layout.switch main (as the layout list does) -> ctrl-shift-m -> focus -> ctrl-shift-m, which must end in main.
async function t20Steps(ctx) {
  const key = async (from, want) => {
    await press(ctx, "ctrl-shift-m");
    return (await poll(layoutIs(ctx, want), ctx.sleep)).map((p) => `${from}, after ctrl-shift-m: ${p}`);
  };
  layoutSwitch(ctx, "tree");
  let problems = await poll(layoutIs(ctx, "tree"), ctx.sleep);
  if (problems.length) return problems;
  for (const [from, want] of [
    ["tree", "focus"],
    ["focus", "tree"],
    ["tree", "focus"],
  ]) {
    problems = await key(from, want);
    if (problems.length) return problems;
  }
  layoutSwitch(ctx, "main");
  problems = await poll(layoutIs(ctx, "main"), ctx.sleep);
  if (problems.length) return problems.map((p) => `layout.switch main: ${p}`);
  for (const [from, want] of [
    ["main", "focus"],
    ["focus (opened from main)", "main"],
  ]) {
    problems = await key(from, want);
    if (problems.length) return problems;
  }
  return [];
}

// T20: every outcome switches back to cao.
async function t20(ctx) {
  let problems;
  try {
    problems = await t20Steps(ctx);
  } catch (e) {
    problems = [e.message];
  }
  try {
    layoutSwitch(ctx, "cao");
  } catch (e) {
    problems.push(e.message);
  }
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...statusCheck("cao")(ctx)];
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
  { id: "T4", title: "tree keeps its order and folds", run: t4 },
  { id: "T5", title: "tree shows CAO teams", run: t5 },
  { id: "T6", title: "tree nests sub-agents", run: t6 },
  { id: "T7", title: "tree reveals a CAO session and opens the panel", run: t7 },
  { id: "T8", title: "tree compresses one-child chains", run: t8 },
  { id: "T9", title: "tree shows time in state", run: t9 },
  { id: "T10", title: "tree groups by machine", run: t10 },
  { id: "C10", title: "cao Sessions click peeks a no-pane CAO session, no toast, no click stamp", run: c10 },
  { id: "T13", title: "tree: the bar with the left sidebar hidden, and after a Herdr restart", run: t13 },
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
  { id: "T11", title: "tree dims CAO lines while CAO is unreachable", run: t11 },
  { id: "T12", title: "tree: the machine line, the focus mark, the bar's two buttons", run: t12 },
  { id: "T14", title: "tree: the Sessions highlight follows the focus", run: t14 },
  { id: "T15", title: "tree places agents where they run", run: t15 },
  { id: "T16", title: "keys: ctrl-shift-a, S/H/U in tree and cao, alt-n/alt-p over top-level agents (from inside a peek too)", run: t16 },
  { id: "T17", title: "tree: the highlighted Sessions row comes into view", run: t17 },
  { id: "T18", title: "tree folds a supervisor's workers", run: t18 },
  {
    id: "T19",
    title: "keys: Alt + backtick goes to the last pane in tree (sidebar hidden), focus and cao, skipping a closed one",
    run: t19,
  },
  { id: "T20", title: "keys: ctrl-shift-m tree -> focus -> back, and never to a stale layout", run: t20 },
  { id: "C4", title: "swap back to main", run: (ctx) => (layoutSwitch(ctx, "main"), statusCheck("main")(ctx)) },
];

const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// #33 FR1: the window's rect, read again every STEP_MS until it shows or WINDOW_WAIT_MS pass, with the reads made and
// the ms waited; or the reason the clicking cases cannot run (the last read's error, if it failed).
async function windowRect(ctx) {
  const start = ctx.now();
  let reads = 0;
  let rect = null;
  const read = () => {
    reads++;
    try {
      const r = ctx.runIsoFn(ctx.run, "swaymsg", ["-t", "get_tree", "-r"]);
      must(r, "swaymsg -t get_tree");
      rect = findWindow(JSON.parse(r.stdout))?.rect ?? null;
      return rect ? [] : [""];
    } catch (e) {
      return [`: ${e.message}`];
    }
  };
  const [error] = await poll(read, ctx.sleep, WINDOW_WAIT_MS);
  if (rect) return { rect, reads, ms: ctx.now() - start };
  return { rectProblem: `Herdr window not in swaymsg -t get_tree within ${WINDOW_WAIT_MS / 1000} s${error}`, reads, ms: ctx.now() - start };
}

export async function runCases(
  run,
  {
    runIsoFn = runIso,
    runGit,
    fake,
    names,
    flows,
    profile,
    pointer,
    shotDir,
    log = console.log,
    sleep = realSleep,
    now = Date.now,
    // T13: smokeRun's restart of the scratch app; a caller without one fails T13 loudly
    restartWindow = async () => {
      throw new Error("no restartWindow: T13 needs the one smokeRun passes");
    },
    // #48 (T13): the HTTP client for calls on the fake CAO server itself (fakeCall)
    fetchFn = fetch,
  },
) {
  fs.mkdirSync(shotDir, { recursive: true });
  const ctx = { run, runIsoFn, runGit, fake, names, flows, profile, pointer, shotDir, log, sleep, now, restartWindow, fetchFn };
  const { reads, ms, ...rect } = await windowRect(ctx);
  Object.assign(ctx, rect);
  if (reads > 1) log(`note window: ${rect.rect ? "Herdr window found" : "no Herdr window"} after ${reads} reads, ${ms} ms`);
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
