// The smoke cases (BR2.4): each acts through Herdr commands, clicks (the pointer helper) and keys (wtype), asserts
// on `herdr-app status`, the scratch shared.json or the fake server's request log, and saves a screenshot through
// runIso. No pixel comparison. A case returns its problems (empty = ok) and may add notes, printed as `note ...`.
import fs from "node:fs";
import path from "node:path";
import { runIso } from "./iso.mjs";
import {
  makeScratchFolders,
  makeScratchRepo,
  quietArgs,
  setLayoutOption,
  standInArgs,
  startCaoPane,
  startNormalAgents,
  startTerminal,
  subAgentArgs,
} from "./home.mjs";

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
  // layout tree (U4): the y where tree-side's list starts (below its 30 px "Agents" header, above the list's 6 px
  // padding), measured from T1-tree.png (2026-12-17: block border y 415-416, "Agents" glyphs 427-437 centred in a
  // 417-447 header, first heading row 453-475); x inside the Agents block; the block's visible bottom (above the footer).
  treeListTop: 447,
  treeRowX: 60,
  treeListBottom: 960,
  // U6 (T7, C10; probe P4, 2026-12-18, P1-scrolled.png and P4-cao.png, five Sessions rows): a Sessions row's centre y
  // (first row, then a 33 px pitch) and the list's visible bottom, in tree and in cao; x inside the row's name. In tree
  // the header's buttons sit left of "+" (233-255, y 464), 22 px each with a 6 px gap. With agents resized to 120 px
  // (P2) its border is y 847-848, so its list starts at 879 below the 30 px header and ends above the footer at 968.
  // shortcut: fixed coordinates from one layout and zoom 1, as `plus`; re-measure from a T7 screenshot if they move.
  sessionX: 100,
  sessionPitch: 33,
  treeSessionsTop: 502,
  treeSessionsBottom: 846,
  caoSessionsTop: 101,
  caoSessionsBottom: 486,
  treeFlows: [188, 464],
  treeWorkflows: [216, 464],
  treeListTopResized: 879,
  treeListBottomResized: 967,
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

// T4: where tree-side draws the row of key, from its fixed heights (heading and empty 22, agent 26) and the list's
// padding 6: top + 6 + the rows above + half its own. A key not shown, or a row below maxY (scrolled out), is an error.
// U6 (T7): scrollY, the list's scroll offset (tree-side.scroll's y), moves every row up; a row above top is an error.
const TREE_LIST_PAD = 6;
const rowHeight = (l) => (l?.kind === "agent" ? 26 : 22);
// A row's top in the scroll area's content (what offset().y counts): the padding, then the rows above.
const contentTop = (list, i) => TREE_LIST_PAD + list.slice(0, i).reduce((s, l) => s + rowHeight(l), 0);
export function treeRowPoint(lines, key, { top, x, maxY, scrollY = 0 }) {
  const list = Array.isArray(lines) ? lines : [];
  const i = list.findIndex((l) => l?.key === key);
  if (i === -1) return { kind: "error", reason: `tree-side.lines has no line ${key}` };
  const y = top + contentTop(list, i) - scrollY + rowHeight(list[i]) / 2;
  if (y > maxY) return { kind: "error", reason: `row ${key} at y ${y} is below ${maxY}, the Agents list's visible bottom` };
  if (y < top) return { kind: "error", reason: `row ${key} at y ${y} is above ${top}, scrolled out of the Agents list` };
  return { kind: "point", point: [x, y] };
}

// U6 (T7): the revealed heading key is a line, marked and open, and tree-side.scroll ({key, y, height}, in the scroll
// area's content, the 6 px padding counted, the 30 px header not) holds its whole row in view.
export function revealProblems(lines, scroll, key) {
  const list = Array.isArray(lines) ? lines : [];
  const i = list.findIndex((l) => l?.key === key);
  if (i === -1) return [`tree-side.lines has no line ${key}`];
  const out = [];
  if (list[i].marked !== true) out.push(`${key} is not marked`);
  if (list[i].folded === true) out.push(`${key} is folded`);
  if (scroll?.key !== key) return [...out, `tree-side.scroll is for ${scroll?.key}, wanted ${key}`];
  if (!Number.isFinite(scroll.y) || !Number.isFinite(scroll.height)) return [...out, "tree-side.scroll has no numeric y and height"];
  const rowTop = contentTop(list, i);
  const rowBottom = rowTop + rowHeight(list[i]);
  if (rowTop < scroll.y || rowBottom > scroll.y + scroll.height)
    out.push(`${key} at ${rowTop}-${rowBottom} is outside the view ${scroll.y}-${scroll.y + scroll.height}`);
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
  const at = (a) => list.findIndex((l) => l?.kind === "agent" && l.target?.address === a);
  const out = [first, second].filter((a) => at(a) === -1).map((a) => `tree-side.lines has no agent line for ${a}`);
  if (!out.length && at(first) > at(second)) out.push(`tree-side.lines has ${first} after ${second}`);
  if (!Array.isArray(order)) return [...out, "tree-side.order is not a list"];
  const missing = [first, second].filter((a) => !order.includes(a)).map((a) => `tree-side.order has no ${a}`);
  if (!missing.length && order.indexOf(first) > order.indexOf(second)) missing.push(`tree-side.order has ${first} after ${second}`);
  return [...out, ...missing];
}

// T4: heading key marked folded (nothing deeper right under it) or open (a deeper line right under it).
export function foldProblems(lines, key, folded) {
  const list = Array.isArray(lines) ? lines : [];
  const i = list.findIndex((l) => l?.kind === "heading" && l.key === key);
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

// T5: in tree-side's lines, heading cao:cao-t5 at d0 with sup-t5 right under it at d1 and w6 (done) above w5 (working)
// at d2; one line each for w5 (in that block) and n5 (under r5 > main); w5 once in the order, sup-t5 not; cao-alpha's
// agent named developer (its profile from caowin.cache); context left 37 on w6, none on sup-t5 and w5.
export function caoTeamProblems(lines, order, { w5, n5 }) {
  const list = Array.isArray(lines) ? lines : [];
  // the lines under the first depth-0 heading matching, or null
  const blockOf = (match) => {
    const at = list.findIndex((l) => l?.kind === "heading" && l.depth === 0 && match(l));
    if (at === -1) return null;
    const end = list.findIndex((l, k) => k > at && !(l?.depth > 0));
    return list.slice(at + 1, end === -1 ? list.length : end);
  };
  const block = blockOf((l) => l.key === `cao:${T5.session}`);
  if (!block) return [`tree-side.lines has no heading cao:${T5.session}`];
  const out = [];
  const named = (name) => block.find((l) => l?.kind === "agent" && l.parts?.[0] === name);
  const sup = block[0];
  if (sup?.kind !== "agent" || sup.depth !== 1 || sup.parts?.[0] !== T5.supervisor)
    out.push(`the first line under ${T5.session} is ${sup?.parts?.[0]}, wanted ${T5.supervisor} at depth 1`);
  for (const name of [T5.done, T5.working]) if (named(name)?.depth !== 2) out.push(`${T5.session} has no ${name} at depth 2`);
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
  const r5 = blockOf((l) => l.parts?.[0] === "r5");
  const main = r5?.findIndex((l) => l?.kind === "heading" && l.depth === 1 && l.parts?.[0] === "main") ?? -1;
  if (main === -1 || r5[main + 1]?.target?.address !== n5) out.push("n5 is not under r5 > main");
  if (!Array.isArray(order)) out.push("tree-side.order is not a list");
  else {
    const n = order.filter((a) => a === w5).length;
    if (n !== 1) out.push(`tree-side.order has ${T5.working} ${n} times, wanted once`);
    if (sup && order.includes(sup.target?.address)) out.push(`tree-side.order has ${T5.supervisor}, which has no pane`);
  }
  if (!(blockOf((l) => l.key === "cao:cao-alpha") ?? []).some((l) => l?.kind === "agent" && l.parts?.[0] === "developer"))
    out.push("cao-alpha shows no developer (the profile from caowin.cache)");
  for (const [name, want] of [
    [T5.done, T5.percent],
    [T5.supervisor, null],
    [T5.working, null],
  ]) {
    const got = named(name)?.contextPercent;
    if (named(name) && got !== want) out.push(`${name} shows ${got}, wanted ${want}`);
  }
  return out;
}

// T6 (U9): the names T6's stand-ins get (s6 by space.new, the others by hc run --name) and the folder s6 works in: a6
// sorts before T3's notes and T4's keys, so T6's rows sit in the visible part of the list (clicks and screenshot).
export const T6 = { folder: "a6", starter: "s6", idle: "h6a", blocked: "h6b", orphan: "o6" };

// T6: in tree-side's lines, right under s6 (depth d) the helpers line at d+1 (`2 helpers` shown, `1 helper` folded),
// then h6b (blocked) and, when shown, h6a, at d+1; h6a nowhere while folded; o6 an agent line right under the folder
// heading dir:|<dir>, not nested; the order has s6 and none of h6a, h6b, o6 (no pane).
export function subAgentProblems(lines, order, { starter, blocked, idle, orphan, dir, folded }) {
  const list = Array.isArray(lines) ? lines : [];
  const at = list.findIndex((l) => l?.kind === "agent" && l.target?.address === starter);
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
  const h = list.findIndex((l) => l?.key === `dir:|${dir}`);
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
  for (const [id, opts] of [
    ["s5", { labels: { "cao.profile": "supervisor", "cao.window": T5.supervisor } }],
    ["w6", { state: ["working", "done"], text: T5.context, labels: worker(T5.done) }],
  ])
    must(ctx.runIsoFn(ctx.run, "hc", standInArgs(T5.session, id, opts)), `stand-in ${T5.session}/${id}`);
  const labels = { "cao.session": T5.session, "cao.terminal_id": "w5", ...worker(T5.working) };
  const w5 = startCaoPane(ctx.run, { name: "w5", state: "working", folder: worktree, labels }, { runIsoFn: ctx.runIsoFn });
  const [n5] = startNormalAgents(ctx.run, { runIsoFn: ctx.runIsoFn, list: [["n5", "idle", main]] });
  layoutSwitch(ctx, "tree");
  let problems;
  try {
    problems = await poll(() => {
      const p = treeProbe(ctx);
      return [...statusCheck("tree")(ctx), ...caoTeamProblems(p.lines, p.order, { w5, n5 })];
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

// T7 (U6): CAO session cao-t7's stand-ins, supervisor s7 and worker w7 (caller s7), no pane.
export const T7 = { session: "cao-t7", supervisor: "s7", worker: "w7" };
const T7_KEY = `cao:${T7.session}`;
// The Sessions order (probe P4: oldest first, sortSessions): the fixture CAO sessions, then the ones C7, T5 and T7 start.
const sessionsOrder = (ctx) => [...ctx.names, `cao-${C7_NAME}`, T5.session, T7.session];
const treeSessionsGeometry = () => ({ top: AT.treeSessionsTop, pitch: AT.sessionPitch, x: AT.sessionX, maxY: AT.treeSessionsBottom });
const resizedGeometry = (scrollY) => ({ top: AT.treeListTopResized, x: AT.treeRowX, maxY: AT.treeListBottomResized, scrollY });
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
// T7's error check (P7): a toast beyond T7's start baseline, or any status error (statusProblems), named by where.
const t7ErrorCheck = (ctx, baseline, where) =>
  watch(() => {
    const s = readStatus(ctx.run, ctx.runIsoFn);
    const problems = s.problem ? [s.problem] : [...toastProblems(s.status.overlays, baseline), ...statusProblems(s.status, "tree")];
    return problems.map((p) => `${where}: ${p}`);
  }, ctx.sleep);
// overlay.close (as T6), then the settle wait (Q114 B): status polled SETTLE_POLL_MS apart until peekSettle says
// settled against focus (the focus fields before the peek); its timeout fails with its own message and a screenshot.
const SETTLE_POLL_MS = 250;
async function closePeek(ctx, focus) {
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "overlay.close"]), "overlay.close");
  const polls = [];
  for (let waited = 0; ; waited += SETTLE_POLL_MS) {
    polls.push(readStatus(ctx.run, ctx.runIsoFn).status ?? null);
    const step = peekSettle(polls, focus, waited);
    if (step.kind === "settled") return [];
    if (step.kind === "timeout") {
      const s = shot(ctx, "T7-peek-settle");
      return [`${step.reason}; screenshot ${s.file}`, ...(s.problem ? [s.problem] : [])];
    }
    await ctx.sleep(SETTLE_POLL_MS);
  }
}
// Q113 X: after a Sessions click on the no-pane cao-t7: no toast or error, a peek opened (P7 d), then closed (P7 e),
// since an open peek is modal and the next click would only close it (P7 f).
async function t7AfterSessionsClick(ctx, baseline, focus) {
  const where = `after the Sessions click on ${T7.session}`;
  const errors = await t7ErrorCheck(ctx, baseline, where);
  if (errors.length) return errors;
  const peek = await poll(() => (overlays(ctx).includes(PEEK) ? [] : [`no peek ${where}`]), ctx.sleep);
  return peek.length ? peek : closePeek(ctx, focus);
}

// T7 after the stand-ins are up and tree is shown (Q109 A): agents resized to 120 px so the team is below the visible
// list; a click on cao-t7's Sessions row reveals it (in view, marked, open, tree-side.scroll); a click on the now
// visible heading (its point from tree-side.scroll) folds it; a second Sessions click unfolds and reveals it again;
// then Schedules opens the panel, Workflows switches, Workflows again closes it. Screenshots revealed and panel open.
// Q113 X: after each Sessions click no toast or error, then the peek of the no-pane cao-t7 opened and closed
// (t7AfterSessionsClick); after the panel clicks the error check once more. The baseline is the overlays at T7's start.
// shortcut: the second reveal's scroll check reads tree-side.scroll, which may still hold the first reveal's equal
// value; add a per-reveal stamp to the probe if a regression ever hides behind it.
async function t7Steps(ctx, state) {
  const start = readStatus(ctx.run, ctx.runIsoFn);
  if (start.problem) throw new Error(start.problem);
  const baseline = start.status.overlays ?? [];
  state.focus = focusOf(start.status); // Q114 B: "focus back" after each peek's close means these values again
  let problems = await poll(
    () => ((treeProbe(ctx).lines ?? []).some((l) => l?.key === T7_KEY) ? [] : [`tree-side.lines has no line ${T7_KEY}`]),
    ctx.sleep,
  );
  if (problems.length) return problems;
  must(ctx.runIsoFn(ctx.run, "herdr-app", ["do", "layout.resize", "--id", "agents", "--px", "120"]), "layout.resize agents --px 120");
  state.resized = true;
  // the Sessions rows move with the resize (header y 248 before, 464 after): click only once Herdr has it, and settled
  problems = await poll(() => (agentsPx(ctx.run.root) === 120 ? [] : [`agents is ${agentsPx(ctx.run.root)} px, wanted 120`]), ctx.sleep);
  if (problems.length) return problems;
  await ctx.sleep(SETTLE_MS);
  const row = sessionRowPoint(sessionsOrder(ctx), T7.session, treeSessionsGeometry());
  if (row.kind === "error") return [row.reason];
  await click(ctx, row.point);
  problems = await poll(revealCheck(ctx), ctx.sleep);
  const revealed = shot(ctx, "T7-reveal"); // also on a failed reveal: where the click landed
  if (problems.length) return [...problems, `clicked (${row.point[0]}, ${row.point[1]})`];
  problems = await t7AfterSessionsClick(ctx, baseline, state.focus);
  if (problems.length) return problems;
  const s = readShared(ctx.run.root);
  const head = treeRowPoint(s["tree-side.lines"], T7_KEY, resizedGeometry(s["tree-side.scroll"].y));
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
    [AT.treeFlows, { open: true, list: "flows" }],
    [AT.treeWorkflows, { open: true, list: "workflows" }],
    [AT.treeWorkflows, { open: false }],
  ]) {
    await click(ctx, at);
    problems = await poll(() => panelCheck(ctx, want), ctx.sleep);
    if (problems.length) return problems;
    panel ??= shot(ctx, "T7-panel"); // Schedules open, the team revealed and marked, the two buttons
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
      await click(ctx, rside.list === "workflows" ? AT.treeWorkflows : AT.treeFlows);
      problems.push(...(await poll(() => panelCheck(ctx, { open: false }), ctx.sleep)).map((p) => `closing the panel: ${p}`));
    }
  } catch (e) {
    problems.push(`closing the panel: ${e.message}`);
  }
  try {
    if (state.resized)
      must(
        ctx.runIsoFn(ctx.run, "herdr-app", ["do", "layout.resize", "--id", "agents", "--weight", "3"]),
        "layout.resize agents --weight 3",
      );
  } catch (e) {
    problems.push(e.message);
  }
  for (const a of state.started) {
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
  await ctx.sleep(SETTLE_MS);
  return [...problems, ...statusCheck("cao")(ctx)];
}

// C10 (U6, NFR4.3): in cao, a click on the first fixture CAO session's row, found by name, writes {kind, name} only.
async function c10(ctx) {
  const geometry = { top: AT.caoSessionsTop, pitch: AT.sessionPitch, x: AT.sessionX, maxY: AT.caoSessionsBottom };
  const row = sessionRowPoint(sessionsOrder(ctx), ctx.names[0], geometry);
  if (row.kind === "error") return [row.reason];
  await click(ctx, row.point);
  return [...(await poll(() => selectionProblems(readShared(ctx.run.root), ctx.names[0]), ctx.sleep)), ...statusCheck("cao")(ctx)];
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
  { id: "C10", title: "cao Sessions click writes no click stamp", run: c10 },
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
