// The rules of the `tree` layout's Agents section (contract CT2), for the mod tree-side: Herdr's agents() and terminals()
// to agent entries, entries to the lines the mod draws (grouped by repository and worktree, U2; agents with no
// repository facts by folder, nested from the deepest folder they share, U3; "No agents" when there is none, U11;
// sorted, with folded headings hiding their lines, U4), a line's name and mark, what a click does, the folds kept in
// localStorage and the order sent to Herdr (U4), and the git lookup with its cache (which folders to look up, and when).
// A failed or pending lookup has no rule of its own: its agent has no facts, so the folder rule places it.
// Why here: pure, so node tests it and the coverage floor reaches it; the mod only draws what these return.
// Never imports Herdr, reads a clock, a file or the network, mutates its arguments or throws: bad input is an outcome.
// lookupRepo runs git only through the exec it is given, and only three fixed read-only commands.
// Top-level names are unique across lib/*.js (bundle mode puts every shared module in one scope): helpers are
// prefixed `tr`.
// U5: CAO teams from terminals() labels (one heading per CAO session, the supervisor first, workers under their
// callers), one line per address (a CAO agent wins over the Herdr agent at its address), and the context left read
// from a CAO agent's screen text (contextLeft) once per finished turn (dueReads, readStep); the hc read itself is the
// mod's. lib/logic.js and lib/agents.js are used as they are (ported).
// U9: sub-agents (terminals() records with a parent) nested under their starter at any depth, placed once by
// placeSubAgents (orphans to their folder by FR3), with a helpers line first under each starter (`v N helpers` shown,
// `> N helpers` folded; blocked ones always shown with those between them and the folded agent); helper folds per
// starter address (tree-side.helpers), start state from the layout option helpers.
// #46: the mark (options.focus, the focused address, exact match; replaces U6's options.selection mark, Q104 A). U6: the reveal of a selected CAO session's team (revealStep, revealTick,
// revealKeys, unfoldKeys, teamRange, revealScrollStep; a click with no team line waits, Q105 A) and the Sessions
// header's two buttons (sessionsButtons, Q106 A; #47: barButtons, the same two with their words, for cao-window-side's
// `bar` block right of sheet-tabs), and whether a Sessions click peeks a no-pane terminal
// (sessionClickAction, Q113 X). The scroll, the fold write, the peek command and the drawing are the mods'.
// U7: path compression (compressLines, options.compress): a heading with one child shares its line with it, down the
// chain, parts joined by PART_SEP; a line holds its heading keys (lineHas), so folds, the mark and the reveal find it.
// #45: a machine heading (key machine:...) never joins its child; the chain below it merges as before.
// The middle cut of a long merged line is Herdr's (tree-side), never a width here.
// U8: time in state. formatAge (the drawn text), seenStep (first-seen memory for agents with no since), input.seen gives
// each agent line timeAt (the start, epoch ms, or null; never the elapsed text, so a tick changes no line), hasSeconds
// and tickPeriod (the one timer at 1 s or 15 s). The clock, the drawing and the timer are tree-side's.
// U10: machines. With input.machines (toMachineList of Herdr's machines()), a heading per machine at depth 0 while the
// CAO machine (props.machine, default cao-local) is listed or top-level agents sit on more than one machine; each
// machine's repositories, folders, CAO sessions and plain lines one level deeper (trMachineSection); remote keys carry
// the machine (`repo:<m>|`, `wt:<m>|`, `dir:<m>|`). Remote git lookups run on their machine (lookupRepo's `on`), local
// keys first, at most 2 remote of the 4 in flight; a remote key with facts is not looked up again, a failed one is
// after STALE_MS (dueLookups). Remote homes (`printenv HOME`, the mod's) are tracked by homeStep, dueHomes, readHome.
// U12: CAO failure states. caoFreshness turns caowin.cao and a given now into options.cao (unreachable, or stale when
// checkedAt is more than FRESH_MS old), and buildTree then dims CAO lines only (trIsCaoLine); for cao-window-side's
// Sessions copy in `tree`: the 10 s health period (TREE_HEALTH_MS), which outcomes stamp checkedAt (healthStamp), the
// heading `Sessions (unreachable)` (treeSessionsHead) and the note without its retry line (treeSessionsNote).
// r2 U2: alt-n / alt-p over top-level agents. buildTree's tops ({address, top} per agent line, before folding) go out
// with the order (publishOrder, TOPS_KEY); topStep picks the next live head from them. The focus call is the mod's.
// r2 U3: sessionsScroll (whether cao-window-side's Sessions list in `tree` scrolls the highlighted row into view, and
// SESSIONS_SCROLL_KEY, its probe) and rowSlots (a tree row's mark, depth, context and time slots, marks first). Both
// pure; the scroll call and the drawing are the mods'.
// r2 U5 part 2 (#62): the last-pane list (LASTPANE_KEY, lastPaneRecord, lastPaneTarget) for Alt + backtick in tree, focus
// and cao; mods/focus-status holds a copy of the two functions. The focused() read, the write and pane.focus are the mods'.
import { agentName, sessionSelection } from "./agents.js";
import { caoTerms, callerTree, classify, sessionsFrom, shownBlock, statusShape, termOf, withFallback } from "./logic.js";
import { barButtonLabel, initialLayoutState, rsideStep } from "./shell.js";

const trText = (v) => (typeof v === "string" && v !== "" ? v : null);
// panes() by terminal address; mod panes (terminal null) and bad records left out.
const trPaneIndex = (paneList) =>
  new Map((Array.isArray(paneList) ? paneList : []).filter((p) => trText(p?.terminal) !== null).map((p) => [p.terminal, p]));
// Herdr names a tab nobody named by its place: 1, 2, ...
const trNumbered = /^\d+$/;

// agentList: agents() (address, status, since, tab_name, space_name, program); terminalList: terminals() (address, cwd,
// parent). terminals() is indexed once by address. Every agents() record has a pane, so hasPane is true.
// #56 (FR4.2): paneList: panes() (terminal, cwd), indexed once by terminal (the full address, remote prefix included).
// The folder is the pane's cwd, which follows a `cd`; terminals().cwd (where the terminal started) only when there is
// no pane at that address or its cwd is empty.
export function toAgentEntries(agentList, terminalList, paneList) {
  const terms = new Map((Array.isArray(terminalList) ? terminalList : []).map((t) => [t?.address, t]));
  const panes = trPaneIndex(paneList);
  return (Array.isArray(agentList) ? agentList : [])
    .filter((a) => trText(a?.address) !== null)
    .map((a) => {
      const t = terms.get(a.address);
      const slash = a.address.lastIndexOf("/");
      return {
        address: a.address,
        machine: slash === -1 ? null : a.address.slice(0, slash),
        terminalId: a.address.slice(slash + 1),
        folder: trText(panes.get(a.address)?.cwd) ?? trText(t?.cwd),
        tabName: trText(a.tab_name),
        spaceName: trText(a.space_name),
        programName: trText(a.program?.name),
        state: a.status,
        since: Number.isFinite(a.since) ? a.since : null,
        parent: trText(t?.parent),
        hasPane: true,
      };
    });
}

// U9 (FR8.1, R9.1, R9.11, Q99 A): the terminals() records with a parent as sub-agent entries. A kept one (its address in
// agents(), so it has a pane) takes its state and since from agents(); any other its state from termOf (a word, or
// state in an object; none is unknown) and no since. CAO terms are taken out by the caller (normalEntries).
// #56 (FR4.2): the folder from panes() as in toAgentEntries.
export function toSubAgentEntries(terminalList, agentList, paneList) {
  const paned = new Map((Array.isArray(agentList) ? agentList : []).map((a) => [a?.address, a]));
  const panes = trPaneIndex(paneList);
  return (Array.isArray(terminalList) ? terminalList : [])
    .filter((t) => trText(t?.address) !== null && trText(t.parent) !== null)
    .map((t) => {
      const a = paned.get(t.address);
      const slash = t.address.lastIndexOf("/");
      return {
        address: t.address,
        machine: slash === -1 ? null : t.address.slice(0, slash),
        terminalId: t.address.slice(slash + 1),
        folder: trText(panes.get(t.address)?.cwd) ?? trText(t.cwd),
        termName: trText(t.name),
        programName: trText(t.program?.name),
        state: a ? a.status : termOf(t).state,
        since: a && Number.isFinite(a.since) ? a.since : null,
        parent: t.parent,
        hasPane: a !== undefined,
        isSub: true,
      };
    });
}

// U9 (W2, NFR7.2): each sub-agent nested under its starter (a shown address or another sub-agent) or an orphan (FR8.2).
// A parent chain that reaches neither is a cycle: its lowest address becomes an orphan, its other members and their
// children stay nested, so each sub-agent is placed exactly once. shownAddresses: a Set or a list.
export function placeSubAgents(subs, shownAddresses) {
  const list = (Array.isArray(subs) ? subs : []).filter((s) => trText(s?.address) !== null);
  const shown = new Set(shownAddresses ?? []);
  const byAddr = new Map(list.map((s) => [s.address, s]));
  const kids = new Map();
  const orphans = [];
  for (const s of list) {
    if (!shown.has(s.parent) && !byAddr.has(s.parent)) orphans.push(s);
    else kids.set(s.parent, [...(kids.get(s.parent) ?? []), s]);
  }
  const reached = new Set(orphans.map((o) => o.address));
  const reach = (from) => {
    for (const k of kids.get(from) ?? []) {
      if (reached.has(k.address)) continue;
      reached.add(k.address);
      reach(k.address);
    }
  };
  [...shown, ...reached].forEach(reach);
  const cuts = new Set();
  for (const s of list) {
    if (reached.has(s.address)) continue; // reached from a shown address, an orphan or an earlier cut
    // every parent up from here is an unreached sub-agent, so the walk ends on a repeat: the cycle
    const step = new Map(); // address -> its place on the walk
    let at = s.address;
    while (!step.has(at)) {
      step.set(at, step.size);
      at = byAddr.get(at).parent;
    }
    const cut = [...step.keys()].slice(step.get(at)).sort()[0];
    cuts.add(cut);
    reached.add(cut);
    reach(cut);
  }
  const nested = new Map();
  for (const [p, ks] of kids)
    if (ks.some((k) => !cuts.has(k.address)))
      nested.set(
        p,
        ks.filter((k) => !cuts.has(k.address)),
      );
  return { nested, orphans: [...orphans, ...list.filter((s) => cuts.has(s.address))] };
}

// A named tab, else the space name, else the terminal id. A CAO entry (U5): its CAO name (agentName), digits kept.
// A sub-agent (U9, FR8.3): its terminal name, else its program name, else the terminal id; never a tab or space name.
export function lineName(entry) {
  if (entry?.isSub === true) return trText(entry.termName) ?? trText(entry.programName) ?? trText(entry.terminalId) ?? "";
  if (entry?.isCao === true) return trText(entry.name) ?? trText(entry.terminalId) ?? "";
  const tab = trText(entry?.tabName);
  if (tab !== null && !trNumbered.test(tab)) return tab;
  return trText(entry?.spaceName) ?? trText(entry?.terminalId) ?? "";
}

// Herdr's state word to one of its four marks (spinner, ring, dot, bang); a word Herdr adds later draws "none".
export const markOf = (state) => statusShape(state);

// A repository's folder: the common dir's parent when it ends in /.git (a checkout), else the common dir (bare).
const trRepoPath = (dir) => (dir.endsWith("/.git") ? dir.slice(0, -5) : dir.replace(/\/+$/, ""));

// commonDirs: git common dirs, repeats allowed. Each gets its folder name; when that is taken (FR3.7), in alphabetical
// order of full path the first keeps it and each later one grows by a parent folder until free, else its full path.
export function repoLabels(commonDirs) {
  if (!Array.isArray(commonDirs)) return { kind: "error", reason: "repoLabels: commonDirs is not a list" };
  const labels = new Map();
  const taken = new Set();
  for (const dir of [...new Set(commonDirs.filter((d) => trText(d) !== null))].sort()) {
    const parts = trRepoPath(dir).split("/").filter(Boolean);
    let n = 1;
    while (taken.has(parts.slice(-n).join("/")) && n < parts.length) n++;
    const label = taken.has(parts.slice(-n).join("/")) ? trRepoPath(dir) : parts.slice(-n).join("/");
    taken.add(label);
    labels.set(dir, label);
  }
  return labels;
}

const trAgentLine = (e, depth) => ({
  key: `agent:${e.address}`,
  kind: "agent",
  parts: [lineName(e)],
  depth,
  mark: markOf(e.state),
  ...(e.isSub === true ? { isSub: true } : {}),
  target: { address: e.address, hasPane: e.hasPane === true },
});
const trHeading = (key, label, depth) => ({ key, kind: "heading", parts: [label], depth, mark: "none", target: null, folded: false });

// U4 (FR7.1). Text order: case-insensitive, then code point.
const trCmpText = (a, b) => {
  const x = String(a ?? "");
  const y = String(b ?? "");
  const lx = x.toLowerCase();
  const ly = y.toLowerCase();
  if (lx !== ly) return lx < ly ? -1 : 1;
  return x === y ? 0 : x < y ? -1 : 1;
};
// Headings ({label, key}): by label, then by key (two detached worktrees in folders of one name).
const trByLabel = (a, b) => trCmpText(a.label, b.label) || trCmpText(a.key, b.key);
// Most urgent first; a state Herdr adds later sorts after idle.
const TR_URGENCY = { blocked: 0, done: 1, working: 2, idle: 3 };
const trRank = (state) => TR_URGENCY[state] ?? 4;
// Agent entries: by urgency, then name, then address.
const trByUrgency = (a, b) => trRank(a.state) - trRank(b.state) || trCmpText(lineName(a), lineName(b)) || trCmpText(a.address, b.address);
const trSorted = (list, cmp) => [...list].sort(cmp);
// U11 (FR12.1): no agent at all; shaped as a heading line, no target, so a click runs nothing.
const trEmpty = () => ({ key: "empty:agents", kind: "empty", parts: ["No agents"], depth: 0, mark: "none", target: null });

// A folder as path segments: repeated `/` collapsed, `.` segments and a trailing `/` dropped; `..` left as given
// (Herdr gives absolute paths).
const trSegs = (p) => p.split("/").filter((s) => s !== "" && s !== ".");
const trDirPath = (segs) => `/${segs.join("/")}`;

// FR3.4, FR3.5: local agents with no facts under folder headings. The root is the deepest folder they all share (by
// segments); one heading per folder from there down, depth-first: a folder's heading, its own agents (by urgency), then
// its sub-folders (by label), U4. A heading is named `~` for home, `/` for the file system root, else its last
// segment. Keys dir:<machine>|<path>, the machine empty for this computer (U10: owner, one machine's agents only).
// emit: an agent's lines (its line and its sub-agent block, U9).
function trFolderLines(entries, home, emit, owner = "") {
  const homePath = trText(home) === null ? null : trDirPath(trSegs(home));
  const items = entries.map((e) => ({ e, segs: trSegs(e.folder) }));
  let root = items[0].segs;
  for (const { segs } of items) {
    let n = 0;
    while (n < root.length && n < segs.length && root[n] === segs[n]) n++;
    root = root.slice(0, n);
  }
  const node = () => ({ agents: [], kids: new Map() });
  const top = node();
  for (const { e, segs } of items) {
    let at = top;
    for (const s of segs.slice(root.length)) {
      if (!at.kids.has(s)) at.kids.set(s, node());
      at = at.kids.get(s);
    }
    at.agents.push(e);
  }
  const labelOf = (segs) => {
    const dir = trDirPath(segs);
    return { key: `dir:${owner}|${dir}`, label: dir === homePath ? "~" : (segs.at(-1) ?? "/") };
  };
  const walk = (n, segs, depth) => {
    const { key, label } = labelOf(segs);
    const kids = [...n.kids].map(([s, k]) => ({ ...labelOf([...segs, s]), segs: [...segs, s], node: k }));
    return [
      trHeading(key, label, depth),
      ...trSorted(n.agents, trByUrgency).flatMap((e) => emit(e, depth + 1)),
      ...trSorted(kids, trByLabel).flatMap((k) => walk(k.node, k.segs, depth + 1)),
    ];
  };
  return walk(top, root, 0);
}

// input: {agents: AgentEntry[], repos?: lookup cache (Map<repoKey, {state, facts?}>), home?: Herdr's home() or null,
// folds?: {<headingKey>: true}} (later Units add fields). Agents whose key has facts go under a repository heading
// (depth 0) and a worktree heading (depth 1, its branch, or its folder name when detached, #56) at depth 2; headings sort by label, agents by
// urgency then name then address (U4); local agents with a folder and no facts
// (not in git, bare, or a lookup pending or failed with no earlier facts) go under folder headings (U3); remote and
// folderless agents follow as depth-0 lines, so a failed or unanswered lookup never drops one. No agent gives the
// single "No agents" line. Headings carry folded; lines under a folded heading are left out (U4). order is the
// selectable agents' addresses in line order, folded ones included (Q88 A), for setAgentOrder (U4).
// U5 (W1): terminals() and shared caowin.cache to the CAO terms: caoTerms, then withFallback fills the profile and the
// caller of a term with no cao.profile label from the cache (Q93 A), so a team looks the same here and in `cao`.
export const caoInput = (terminalList, cache) => withFallback(caoTerms(terminalList), cache);

// U5 (FR5.1-FR5.3): the entries whose address is no CAO term's address; a CAO agent is drawn only as that.
export function normalEntries(entries, caoTermList) {
  const cao = new Set((Array.isArray(caoTermList) ? caoTermList : []).map((t) => t?.address));
  return (Array.isArray(entries) ? entries : []).filter((e) => !cao.has(e?.address));
}

// A CAO term as an agent entry; hasPane and since from the agents() entry at its address.
function trCaoEntry(t, paned) {
  const slash = t.address.lastIndexOf("/");
  const a = paned.get(t.address);
  return {
    address: t.address,
    machine: slash === -1 ? null : t.address.slice(0, slash),
    terminalId: t.address.slice(slash + 1),
    caoId: t.id,
    caoSession: t.session,
    caller: t.caller ?? null,
    profile: t.profile ?? null,
    state: t.state,
    name: agentName(t),
    since: a?.since ?? null,
    hasPane: a !== undefined,
    isCao: true,
  };
}

// One CAO session's lines (Q92 A): its heading, the supervisor (classify's pick, as `cao` makes it, in terminals()
// order; Q94 A: a pick with a listed caller stays under it and the top of its team goes first) with its team below,
// then every other agent with no listed caller (callerTree cuts cycles) by urgency, each with its team below.
// U9 (Q101 A): an agent's sub-agent block (block) comes right after its line, before its CAO workers.
// r2 U4 (#58, D1-D3): the supervisor with workers carries fold {key: team:<CAO session name>, folded} (folds from
// tree-side.folds); folded, each worker's lines get hidden, as a helpers fold does, unless one of them draws bang.
function trCaoSession(s, entryOf, percentOf, props, { block, folds }) {
  const { byId, parent } = callerTree(s.terms);
  const kids = new Map();
  for (const t of s.terms) if (parent.has(t.id)) kids.set(parent.get(t.id), [...(kids.get(parent.get(t.id)) ?? []), t]);
  let head = classify(s.terms, props).talkable[0];
  while (parent.has(head.id)) head = byId.get(parent.get(head.id));
  const line = (t, depth) => ({ ...trAgentLine(entryOf.get(t), depth), contextPercent: percentOf(t.address), isCao: true });
  const byUrgency = (list) => trSorted(list, (a, b) => trByUrgency(entryOf.get(a), entryOf.get(b)));
  const team = (t, depth) => byUrgency(kids.get(t.id) ?? []).map((k) => walk(k, depth + 1));
  const walk = (t, depth) => [line(t, depth), ...block(t.address, depth), ...team(t, depth).flat()];
  const headLines = () => {
    const own = [line(head, 1), ...block(head.address, 1)]; // the block first, so each address is drawn once as before
    const workers = team(head, 1);
    if (!workers.length) return own;
    const fold = { key: `team:${s.label}`, folded: folds[`team:${s.label}`] === true };
    const shows = (w) => !fold.folded || w.some((l) => l.hidden !== true && l.mark === "bang"); // a bang the helpers fold hid keeps nothing
    return [{ ...own[0], fold }, ...own.slice(1), ...workers.flatMap((w) => (shows(w) ? w : w.map((l) => ({ ...l, hidden: true }))))];
  };
  const others = byUrgency(s.terms.filter((t) => t !== head && !parent.has(t.id)));
  return [trHeading(s.key, s.label, 0), ...headLines(), ...others.flatMap((t) => walk(t, 1))];
}

function trCaoLines(terms, agents, context, props, tools) {
  const paned = new Map(agents.map((a) => [a?.address, a]));
  const entryOf = new Map(terms.map((t) => [t, trCaoEntry(t, paned)]));
  const percents = context instanceof Map ? context : new Map();
  const percentOf = (address) => (Number.isFinite(percents.get(address)) ? percents.get(address) : null);
  const sessions = sessionsFrom(terms).map((s) => ({ key: `cao:${s.name}`, label: s.name, terms: s.terms }));
  return trSorted(sessions, trByLabel).flatMap((s) => trCaoSession(s, entryOf, percentOf, props, tools));
}

// U9 (W3 step 3, Q98 A, Q100 A): emit (an agent's line and its sub-agent block) and block (the block alone) for one
// buildTree call. A block is the helpers line, then the starter's sub-agents by urgency, each with its own block.
// Folded (own fold when stored, else options.helpers === "folded"): only a sub-agent that is blocked or has a blocked
// one below it shows; the others are marked hidden and counted. Each address is drawn once (R9.9).
function trSubBlocks(nested, options, helperFolds) {
  const own = trIsObject(helperFolds) ? helperFolds : {};
  const isFolded = (a) => (Object.hasOwn(own, a) && typeof own[a] === "boolean" ? own[a] : options?.helpers === "folded");
  const memo = new Map();
  const blockedBelow = (e) => {
    if (!memo.has(e.address)) memo.set(e.address, e.state === "blocked" || (nested.get(e.address) ?? []).some(blockedBelow));
    return memo.get(e.address);
  };
  const drawn = new Set();
  const firstTime = (address) => {
    if (drawn.has(address)) return false;
    drawn.add(address);
    return true;
  };
  const block = (a, depth) => {
    const kids = trSorted(nested.get(a) ?? [], trByUrgency).filter((k) => firstTime(k.address));
    if (!kids.length) return [];
    const folded = isFolded(a);
    const shows = kids.map((k) => !folded || blockedBelow(k));
    const n = folded ? shows.filter((s) => !s).length : kids.length;
    const helpers = { key: `helpers:${a}`, kind: "helpers", parts: [`${n} helper${n === 1 ? "" : "s"}`], count: n };
    return [
      { ...helpers, depth: depth + 1, mark: "none", folded, starter: a, target: null },
      ...kids.flatMap((k, i) => {
        const lines = [trAgentLine(k, depth + 1), ...block(k.address, depth + 1)];
        return shows[i] ? lines : lines.map((l) => ({ ...l, hidden: true }));
      }),
    ];
  };
  const emit = (e, depth) => (firstTime(e.address) ? [trAgentLine(e, depth), ...block(e.address, depth)] : []);
  return { emit, block };
}

// U9: the placement from placeSubAgents, used as is; anything else is no sub-agents.
const trPlacement = (p) => ({
  nested: p?.nested instanceof Map ? p.nested : new Map(),
  orphans: Array.isArray(p?.orphans) ? p.orphans.filter((o) => trText(o?.address) !== null) : [],
});

// input: also caoTerms (caoInput's terms), context (Map<address, context left>) and props ({hiddenRootProfiles,
// talkableProfiles}) for classify (U5). CAO session headings follow the folders, before the plain lines.
// U9: also subAgents (placeSubAgents' {nested, orphans}, used as is), options ({helpers: show | folded}) and
// helperFolds ({<starterAddress>: boolean}). An agents entry that is also a sub-agent (kept, Q99 A) is drawn only as the
// sub-agent; orphans join the normal entries (FR8.2) and count against "No agents".
export function buildTree(input) {
  if (!Array.isArray(input?.agents)) return { kind: "error", reason: "buildTree: agents is not a list" };
  const terms = (Array.isArray(input.caoTerms) ? input.caoTerms : []).filter((t) => trText(t?.address) !== null);
  const subs = trPlacement(input.subAgents);
  const subAddrs = new Set([...[...subs.nested.values()].flat(), ...subs.orphans].map((s) => s?.address));
  const normal = [
    ...normalEntries(
      input.agents.filter((e) => !subAddrs.has(e?.address)),
      terms,
    ),
    ...subs.orphans,
  ];
  // U10 (R10.1, R10.2): the machine level only with a machines list; an entry whose name is not a string or null is skipped
  const machines = Array.isArray(input.machines) ? input.machines.filter((m) => m?.name === null || trText(m?.name) !== null) : null;
  const cao = trText(input.props?.machine) ?? "cao-local";
  const configured = machines !== null && machines.some((m) => m.name === cao);
  if (normal.length === 0 && terms.length === 0 && !configured) return { lines: [trEmpty()], order: [], tops: [] };
  const tools = { ...trSubBlocks(subs.nested, input.options, input.helperFolds), home: input.home, folds: trFolds(input.folds) };
  let lines;
  if (machines === null) lines = trMachineSection(normal, terms, input, tools, undefined);
  // Q134 C: the empty CAO machine heading, then "No agents", both at depth 0
  else if (normal.length === 0 && terms.length === 0) lines = [trHeading(`machine:${cao}`, cao, 0), trEmpty()];
  else lines = trMachineLines(normal, terms, input, tools, { machines, cao, configured });
  // U8 (W3): with a seen Map every agent line gets timeAt, before compression (a merged agent line copies it).
  const timed = input.seen instanceof Map ? trTimes(lines, input.agents, input.seen) : lines;
  // Q88 A: order is taken before folding, so Herdr's agent keys still reach an agent under a folded heading; the same
  // for a kept sub-agent hidden by a helpers fold (Q99 A). Then hidden lines are dropped, so the flag never leaves.
  const order = timed.filter((l) => l.kind === "agent" && l.target.hasPane).map((l) => l.target.address);
  const tops = trTops(timed); // r2 U2 (D8): from the same lines, panes or not
  // U7: options.compress merges one-child chains after order is taken and before folding (FR13.6, FR13.12).
  const shown = timed.filter((l) => l.hidden !== true);
  const shaped = input.options?.compress === true ? compressLines(shown) : shown;
  // #46 (FR2.1-FR2.10): the focused agent's line, else its nearest shown ancestor, is marked; no other line gets the field.
  const folded = trFold(shaped, trFolds(input.folds));
  const at = trFocusLine(folded, timed, trText(input.options?.focus));
  const out = at === -1 ? folded : folded.map((l, i) => (i === at ? { ...l, marked: true } : l));
  // U12 (W4, Q143 A): last, only while CAO is unreachable or stale, CAO lines get dim; every other line is as it was
  const dim = input.options?.cao === "unreachable" || input.options?.cao === "stale";
  return { lines: dim ? out.map((l) => (trIsCaoLine(l) ? { ...l, dim: true } : l)) : out, order, tops };
}

// r2 U2 (D8, step rule): [{address, top}] for every agent line, in line order. Walking down with a stack of agent
// ancestors, every line first pops the agents at its depth or deeper, so a heading ends the agents above it. A CAO agent
// line's top is the first agent line under its CAO session heading (the supervisor); any other agent line takes its
// nearest agent ancestor's top, else is its own top. Headings and helpers lines get no entry.
function trTops(lines) {
  const stack = [];
  const tops = [];
  let caoHead = null;
  for (const l of lines) {
    while (stack.length && stack.at(-1).depth >= l.depth) stack.pop();
    if (l.kind === "heading") caoHead = null;
    if (l.kind !== "agent") continue;
    const address = l.target.address;
    if (l.isCao === true && caoHead === null) caoHead = address;
    const top = l.isCao === true ? caoHead : (stack.at(-1)?.top ?? address);
    stack.push({ depth: l.depth, top });
    tops.push({ address, top });
  }
  return tops;
}

// #46 (FR2.3, FR2.6): the index in out (the drawn lines) of the line to mark for focus, or -1. The line whose
// target.address equals focus exactly; else that address in all (the lines before helpers hiding, compression and
// folding) and, walking up from it, the first line also drawn (found by lineHas, so a merged line holding it counts): an
// ancestor (smaller depth) or its block's helpers line (same depth; a helper hidden by its fold sits beside it), never a
// sibling. r2 U4 (D7): that helpers line only while the line last walked to is not a CAO line, so a hidden worker (or a
// sub-agent of one) never marks its supervisor's helpers line.
function trFocusLine(out, all, focus) {
  if (focus === null) return -1;
  const shown = out.findIndex((l) => l.target?.address === focus);
  if (shown !== -1) return shown;
  const from = all.findIndex((l) => l.target?.address === focus);
  if (from === -1) return -1;
  let depth = all[from].depth;
  let cur = all[from];
  for (let j = from - 1; j >= 0; j--) {
    const l = all[j];
    if (l.depth > depth || (l.depth === depth && (l.kind !== "helpers" || cur.isCao === true))) continue;
    depth = l.depth;
    cur = l;
    const i = out.findIndex((o) => lineHas(o, l.key));
    if (i !== -1) return i;
  }
  return -1;
}

// ---------- U10: machines ----------

// W3: one machine's lines from depth 0 (buildTree's body before U10): repositories (labels among this machine's only,
// Q136 A), folders (nested at tools.home), CAO sessions, plain lines (Q132 A). machine: undefined without a machines
// list (remote agents stay plain lines, as before U10), "" this computer (keys as before), else a machine name, which
// its repository, worktree and folder keys carry. tools: {emit, block} (trSubBlocks) and home.
function trMachineSection(normal, terms, input, tools, machine) {
  const repos = input.repos instanceof Map ? input.repos : new Map();
  const owner = trText(machine) ?? "";
  const tag = owner === "" ? "" : `${owner}|`;
  const groups = new Map(); // commonDir -> Map<topLevel, {label, agents}>
  const folders = [];
  const plain = [];
  for (const e of normal) {
    const v = repos.get(repoKey(e));
    const f = v?.facts ?? null; // a refreshing or failed key keeps its last facts, so the agent stays grouped
    if (!f) {
      ((machine !== undefined || e.machine === null) && trText(e.folder) !== null ? folders : plain).push(e);
      continue;
    }
    if (!groups.has(f.commonDir)) groups.set(f.commonDir, new Map());
    const wts = groups.get(f.commonDir);
    // #56 (FR4.1): a detached worktree by its folder name, not its short commit
    if (!wts.has(f.topLevel)) wts.set(f.topLevel, { label: f.branch ?? trSegs(f.topLevel).at(-1) ?? f.topLevel, agents: [] });
    wts.get(f.topLevel).agents.push(e);
  }
  const labels = repoLabels([...groups.keys()]);
  const lines = [];
  const repoList = [...groups].map(([dir, wts]) => ({ key: `repo:${tag}${dir}`, label: labels.get(dir), wts }));
  for (const r of trSorted(repoList, trByLabel)) {
    lines.push(trHeading(r.key, r.label, 0));
    const wtList = [...r.wts].map(([top, w]) => ({ key: `wt:${tag}${top}`, label: w.label, agents: w.agents }));
    for (const w of trSorted(wtList, trByLabel))
      lines.push(trHeading(w.key, w.label, 1), ...trSorted(w.agents, trByUrgency).flatMap((e) => tools.emit(e, 2)));
  }
  if (folders.length) lines.push(...trFolderLines(folders, tools.home, tools.emit, owner));
  lines.push(...trCaoLines(terms, input.agents, input.context, input.props, tools));
  lines.push(...trSorted(plain, trByUrgency).flatMap((e) => tools.emit(e, 0)));
  return lines;
}

// W3 (R10.2-R10.7, R10.14, Q133 A): top-level entries by machine ("" this computer), CAO sessions by the machine of
// their first term. Headings show while the CAO machine is configured or more than one machine has entries; then the
// machines with entries, plus the configured CAO machine (empty if need be), by label, each section one level deeper.
// Otherwise the one machine's section from depth 0.
function trMachineLines(normal, terms, input, tools, { machines, cao, configured }) {
  const by = new Map();
  const add = (m, kind, x) => {
    if (!by.has(m)) by.set(m, { normal: [], terms: [] });
    by.get(m)[kind].push(x);
  };
  for (const e of normal) add(e.machine ?? "", "normal", e);
  const sessionAt = new Map();
  for (const t of terms) {
    if (!sessionAt.has(t.session)) sessionAt.set(t.session, t.address.includes("/") ? t.address.slice(0, t.address.lastIndexOf("/")) : "");
    add(sessionAt.get(t.session), "terms", t);
  }
  const homeOf = (m) => (m === "" ? input.home : (machines.find((x) => x.name === m)?.home ?? null));
  const section = (m) => trMachineSection(by.get(m)?.normal ?? [], by.get(m)?.terms ?? [], input, { ...tools, home: homeOf(m) }, m);
  if (!configured && by.size === 1) return section([...by.keys()][0]);
  const headed = [...new Set([...by.keys(), ...(configured ? [cao] : [])])].map((m) => ({
    m,
    key: `machine:${m}`,
    label: m === "" ? "This computer" : m,
  }));
  return trSorted(headed, trByLabel).flatMap((h) => [
    trHeading(h.key, h.label, 0),
    ...section(h.m).map((l) => ({ ...l, depth: l.depth + 1 })),
  ]);
}

// TC10.23: machines() and the remote homes to buildTree's machines: this computer (null) with localHome, a remote
// machine with its home once read, else null. An entry whose name is not a string or null is skipped; a bad list is [].
export function toMachineList(list, homes, localHome) {
  if (!Array.isArray(list)) return [];
  const h = trCache(homes);
  return list
    .filter((m) => m?.name === null || trText(m?.name) !== null)
    .map((m) =>
      m.name === null
        ? { name: null, local: true, home: trText(localHome) }
        : { name: m.name, local: false, home: h.get(m.name)?.state === "home" ? trText(h.get(m.name).home) : null },
    );
}

// R10.11 (Q137 A): remote homes, Map<machine, {state: pending | home | failed, token, at, fails, home}>, changed only by
// homeStep (a new Map each time). A failed read waits 15 s, doubling per failure up to 240 s; at most 2 pending.
const TR_HOME_IN_FLIGHT = 2;
const TR_HOME_WAIT_MAX_MS = 240_000;
const trHomeWait = (fails) => Math.min(TR_STALE_MS * 2 ** Math.max(0, fails - 1), TR_HOME_WAIT_MAX_MS);

// The home in `printenv HOME`'s answer: the first stdout line at code 0 when it is an absolute path, else null.
export function readHome(outcome) {
  if (outcome?.code !== 0) return null;
  const first = String(outcome.stdout ?? "").split("\n")[0];
  return first.startsWith("/") ? first : null;
}

// event: {type: start, name, now} | {type: done, name, token, home, now} | {type: expire, now} | {type: prune, names}.
// A done whose token is not the pending one is a late answer: dropped; a pending read older than 20 s is failed. An
// unknown event, or a prune with no list, leaves the homes.
export function homeStep(homes, event) {
  const h = trCache(homes);
  const next = new Map(h);
  const was = h.get(event?.name);
  switch (event?.type) {
    case "start":
      next.set(event.name, { state: "pending", token: (was?.token ?? 0) + 1, at: event.now, fails: was?.fails ?? 0, home: null });
      return next;
    case "done": {
      if (was?.state !== "pending" || was.token !== event.token) return h;
      const home = trText(event.home);
      const base = { token: was.token, at: event.now };
      next.set(
        event.name,
        home === null ? { ...base, state: "failed", home, fails: was.fails + 1 } : { ...base, state: "home", home, fails: was.fails },
      );
      return next;
    }
    case "expire":
      for (const [k, v] of h)
        if (v.state === "pending" && event.now - v.at > TR_STUCK_MS)
          next.set(k, { state: "failed", home: null, token: v.token, at: event.now, fails: v.fails + 1 });
      return next;
    case "prune":
      if (!Array.isArray(event.names)) return h;
      for (const k of h.keys()) if (!event.names.includes(k)) next.delete(k);
      return next;
    default:
      return homes;
  }
}

// The machines whose home to read now: remote (a name), layout ready, not pending, with no entry or a failure older
// than its wait; at most TR_HOME_IN_FLIGHT pending in all. Run expire and prune first. A bad list or homes is [].
export function dueHomes(list, homes, now) {
  if (!Array.isArray(list) || !(homes instanceof Map)) return [];
  const pending = [...homes.values()].filter((v) => v?.state === "pending").length;
  const isDue = (v) => !v || (v.state === "failed" && now - v.at >= trHomeWait(v.fails));
  const names = list.filter((m) => trText(m?.name) !== null && m.layout === "ready" && isDue(homes.get(m.name))).map((m) => m.name);
  return [...new Set(names)].slice(0, Math.max(0, TR_HOME_IN_FLIGHT - pending));
}

// ---------- U7: path compression ----------

// FR13.4: the parts of a merged line are joined by space, middle dot, space (written as an escape: ASCII source).
export const PART_SEP = " \u00b7 ";

// R7.12: whether the line holds a heading key, as its key or in its keys (a merged line).
export function lineHas(line, key) {
  if (!trIsObject(line)) return false;
  return line.key === key || (Array.isArray(line.keys) && line.keys.includes(key));
}

// A chain of headings as one line: the top heading's key, every key top first, every label (W2).
function trMergedHeading(chain, depth) {
  const keys = chain.map((l) => l.key);
  const parts = chain.flatMap((l) => l.parts);
  return { key: keys[0], keys, kind: "merged-heading", parts, depth, mark: "none", target: null, folded: false };
}

// A chain of headings ending in an agent: the agent line's fields, the headings' keys and labels, then `supervisor` on
// a CAO line (FR13.13); the agent's own name only as agentName, never drawn (FR13.2).
function trMergedAgent(chain, depth) {
  const heads = chain.slice(0, -1);
  const agent = chain.at(-1);
  const keys = heads.map((l) => l.key);
  return {
    ...agent,
    key: keys[0],
    keys,
    kind: "merged-agent",
    parts: [...heads.flatMap((l) => l.parts), ...(agent.isCao === true ? ["supervisor"] : [])],
    agentName: agent.parts?.[0] ?? "",
    depth,
  };
}

// R7.1-R7.6: lines in draw order (a child one level deeper than its parent) to new lines where a heading with exactly
// one child line, a heading or an agent one level deeper, shares that child's line, down the chain. An agent's children
// never merge; everything under a merged line moves up by the lines merged into it. A line deeper than its parent by
// more than one is a child of the nearest shallower line and never merges. Two passes: the children by a stack of open
// ancestors, then one walk that emits each line once (NFR7.2).
export function compressLines(lines) {
  if (!Array.isArray(lines)) return { kind: "error", reason: "compressLines: lines is not a list" };
  const kids = lines.map(() => []);
  const roots = [];
  const open = [];
  lines.forEach((l, i) => {
    while (open.length && lines[open.at(-1)].depth >= l.depth) open.pop();
    (open.length ? kids[open.at(-1)] : roots).push(i);
    open.push(i);
  });
  // #45 (FR1.1, FR1.5): a machine heading keeps its own line; the merge starts at its child.
  const joins = (i) =>
    lines[i].kind === "heading" &&
    !String(lines[i].key).startsWith("machine:") &&
    kids[i].length === 1 &&
    ["heading", "agent"].includes(lines[kids[i][0]].kind) &&
    lines[kids[i][0]].depth === lines[i].depth + 1;
  const out = [];
  const emit = (i, shift) => {
    const chain = [i];
    while (joins(chain.at(-1))) chain.push(kids[chain.at(-1)][0]);
    const depth = lines[i].depth - shift;
    const links = chain.map((k) => lines[k]);
    if (chain.length === 1) out.push({ ...lines[i], depth });
    else out.push(links.at(-1).kind === "agent" ? trMergedAgent(links, depth) : trMergedHeading(links, depth));
    for (const k of kids[chain.at(-1)]) emit(k, shift + chain.length - 1);
  };
  for (const r of roots) emit(r, 0);
  return out;
}

// ---------- U6: the reveal of a selected CAO session's team ----------

// RevealState {seen, name, at, pending}; anything else reads as unseen.
const trRevealState = (s) =>
  trIsObject(s) && s.seen === true
    ? { seen: true, name: trText(s.name), at: Number.isFinite(s.at) ? s.at : null, pending: trText(s.pending) }
    : { seen: false, name: null, at: null, pending: null };

// R6.1, R6.10: event {type: selection, raw} | {type: done} -> {state}. The first selection seen is only recorded
// (absent or malformed too, as name null). Later, a new name or the same name with a new numeric at sets pending
// (a newer one replaces a waiting one); the same name with no at is no event and clears the stored at; a malformed
// value is no event. done clears pending, so a reveal fires once.
export function revealStep(state, event) {
  const s = trRevealState(state);
  if (event?.type === "done") return { state: { ...s, pending: null } };
  if (event?.type !== "selection") return { state: s };
  const sel = sessionSelection(event.raw);
  const at = sel && Number.isFinite(event.raw.at) ? event.raw.at : null;
  if (!s.seen) return { state: { seen: true, name: sel?.name ?? null, at, pending: null } };
  if (!sel) return { state: s };
  const isEvent = sel.name !== s.name || (at !== null && at !== s.at);
  return { state: { ...s, name: sel.name, at, pending: isEvent ? sel.name : s.pending } };
}

// One render's step: the selection read now, linesOf (the unfolded lines) called only while a reveal is pending.
// keys: the headings to unfold when the reveal fires now, else []; with no team line yet the reveal waits (Q105 A).
export function revealTick(state, raw, linesOf) {
  const s = revealStep(state, { type: "selection", raw }).state;
  if (s.pending === null) return { state: s, keys: [] };
  const keys = revealKeys(linesOf(), `cao:${s.pending}`);
  if (!keys.length) return { state: s, keys };
  // r2 U4 (D8): the supervisor's fold opens too; last, as keys[0] is the scroll target
  return { state: revealStep(s, { type: "done" }).state, keys: [...keys, `team:${s.pending}`] };
}

// R6.3: the key, then the nearest heading above it at each smaller depth; [] when the key is not a line.
// U7 (W5): the line found by lineHas; after the key its other keys, and every key of a merged-heading above.
export function revealKeys(lines, key) {
  const list = Array.isArray(lines) ? lines : [];
  const i = list.findIndex((l) => lineHas(l, key));
  if (i === -1) return [];
  const keysOf = (l) => (Array.isArray(l.keys) ? l.keys : [l.key]);
  const keys = [key, ...keysOf(list[i]).filter((k) => k !== key)];
  let depth = list[i].depth;
  for (let j = i - 1; j >= 0 && depth > 0; j--) {
    if ((list[j]?.kind === "heading" || list[j]?.kind === "merged-heading") && list[j].depth < depth) {
      keys.push(...keysOf(list[j]));
      depth = list[j].depth;
    }
  }
  return keys;
}

// A new folds object without the keys; the input is left alone.
export function unfoldKeys(folds, keys) {
  const drop = new Set(Array.isArray(keys) ? keys : []);
  return Object.fromEntries(Object.entries(trFolds(folds)).filter(([k]) => !drop.has(k)));
}

// R6.2: the heading's index and the index of the last line deeper than it, or null when the key is not a line.
// U7: the line found by lineHas, so a merged line holding the key counts.
export function teamRange(lines, key) {
  const list = Array.isArray(lines) ? lines : [];
  const first = list.findIndex((l) => lineHas(l, key));
  if (first === -1) return null;
  let last = first;
  while (last + 1 < list.length && list[last + 1]?.depth > list[first].depth) last++;
  return { first, last };
}

// W3, R6.4: reveal {key, step: last | first | probe} -> {action, next}. last scrolls the team's last line into view,
// first its heading, probe asks the mod to publish the scroll; a gone line or a bad reveal ends it.
const TR_NEXT_STEP = { last: "first", first: "probe" };
export function revealScrollStep(reveal, lines) {
  const end = { action: null, next: null };
  if (!trIsObject(reveal) || trText(reveal.key) === null || !["last", "first", "probe"].includes(reveal.step)) return end;
  const range = teamRange(lines, reveal.key);
  if (range === null) return end;
  if (reveal.step === "probe") return { action: { probe: reveal.key }, next: null };
  return { action: { scrollTo: range[reveal.step] }, next: { key: reveal.key, step: TR_NEXT_STEP[reveal.step] } };
}

// R6.11 (Q106 A): the Sessions header's buttons in `tree`, Schedules then Workflows, the word as tooltip; the icons
// live in mods/cao-window-side/ (#68: moved from the removed cao-window-tabs); selected while its list is open in
// rside (caowin.rside); a bad rside selects none.
const TR_BUTTONS = [
  { id: "cao-tree-flows", list: "flows", icon: "mods/cao-window-side/flows.svg", tooltip: "Schedules" },
  { id: "cao-tree-workflows", list: "workflows", icon: "mods/cao-window-side/workflows.svg", tooltip: "Workflows" },
];
export function sessionsButtons(rside) {
  const open = trIsObject(rside) && rside.open === true ? rside.list : null;
  return TR_BUTTONS.map((b) => ({ ...b, selected: b.list === open }));
}

// #47 (FR3.2, FR3.3, Q179 A): cao-window-side's `bar` block right of sheet-tabs: the same two lists and icons as the
// Sessions header's, each with its word (barButtonLabel, as the `cao` top bar), ids cao-tree-bar-*.
export const barButtons = (rside) =>
  sessionsButtons(rside).map((b) => ({ ...b, id: b.id.replace("cao-tree-", "cao-tree-bar-"), label: barButtonLabel(b.list) }));

// #47 (FR3.7, R-07): the Sessions block (cao-sessions) shows or hides the panel on its tick, and a hidden block does not
// tick (probe: left sidebar hidden, Schedules opened nothing). So a bar press shows or hides the panel itself, only while
// the layout is known and the Sessions block is not shown; never both.
export const barSyncsLayout = (tree) => tree !== null && typeof tree === "object" && shownBlock(tree, "cao-sessions") === null;

// #47 (review R-01, R-07): what a bar press does. The new record (rsideStep {type: button}); while the Sessions block is
// not shown (barSyncsLayout) also the panel command and the open list to fetch once, since that block's tick (sync and
// list polls) does not run then. -> {rside, send: "show" | "hide" | null, fetch: "flows" | "workflows" | null}
export function barPress(rside, list, tree) {
  const next = rsideStep(rside, { type: "button", list });
  const own = barSyncsLayout(tree);
  return { rside: next, send: own ? (next.open ? "show" : "hide") : null, fetch: own && next.open ? next.list : null };
}

// #48 (FR2.3, FR2.4): the list the bar block polls on its tick: the open one ("flows" | "workflows"), only while the
// Sessions block is not shown (barSyncsLayout), whose tick polls it otherwise; else null. One poller at a time.
export function barPollList(rside, tree) {
  if (!barSyncsLayout(tree) || !trIsObject(rside) || rside.open !== true) return null;
  return rside.list === "flows" || rside.list === "workflows" ? rside.list : null;
}

// #51 (FR1.1, FR1.3, FR1.4): the CAO session of the focused agent, for the Sessions highlight in `tree`. The focus as
// tree-side reads it (#46: focus.shown, else focus.terminal), matched exactly to a terminal's address; that terminal's
// session, else null (a plain pane, no session label, bad input).
export function focusedSessionName(terms, focus) {
  const at = trText(focus?.shown ?? focus?.terminal); // the same read as tree-side, so both agree (FR1.4)
  if (at === null || !Array.isArray(terms)) return null;
  return trText(terms.find((t) => t?.address === at)?.session);
}

// #47 (review R-02): caowin.rside is kept in shared.json across a Herdr restart, so an open record may be the last
// run's. Before the first panel sync of a run (rsideLayoutStep, which closes the record and hides the panel), a record
// opened by a bar press of this run (mark, the press's run mark, equal to run) counts as that first sync done: the
// panel stays. Anything else, the state as given, so a panel left open from the last run is hidden as in layout cao.
export const barLayoutState = (state, rside, mark, run) =>
  state?.started !== true && rside?.open === true && typeof run === "string" && run !== "" && mark === run
    ? { ...initialLayoutState(), started: true }
    : state;

// R6.12 (Q113 X): what a click does with a CAO terminal: a peek when it has no pane (in neither agents() nor panes();
// probe P8: both use the address form "cao-local/tN"), else {kind: "focus"}, the upstream focus path. #31: lib/ui.js
// focusTerminal and hasPane call it, so every layout and the tabs wheel follow it. A bad address focuses; a non-array list counts as empty; a pane with no terminal is ignored.
export function sessionClickAction(address, agentList, paneList) {
  const terminal = trText(address);
  if (terminal === null) return { kind: "focus" };
  const list = (v) => (Array.isArray(v) ? v : []);
  const hasPane = list(agentList).some((a) => a?.address === terminal) || list(paneList).some((p) => p?.terminal === terminal);
  return hasPane ? { kind: "focus" } : { kind: "peek", command: "terminal.peek", args: { terminal } };
}

// U4 (FR7.2): headings marked folded from folds; every line under a folded heading, until the next line at its depth
// or less, left out. New line objects: the lines given are left alone. U7 (R7.7, R7.9): a merged-heading is folded
// when any of its keys is; a merged-agent never folds, a stored fold on its keys waits until the chain splits [Q117 A].
function trFold(lines, folds) {
  const out = [];
  let hideBelow = null;
  for (const l of lines) {
    if (hideBelow !== null && l.depth > hideBelow) continue;
    hideBelow = null;
    if (l.kind !== "heading" && l.kind !== "merged-heading") {
      out.push(l);
      continue;
    }
    const isFolded = (l.kind === "heading" ? [l.key] : l.keys).some((k) => folds[k] === true);
    out.push({ ...l, folded: isFolded });
    if (isFolded) hideBelow = l.depth;
  }
  return out;
}

// The only git commands the lookup runs, all read-only (NFR4.4). git 2.31+ for --path-format.
const TR_GIT_TOP = ["rev-parse", "--path-format=absolute", "--git-common-dir", "--show-toplevel"];
const TR_GIT_BRANCH = ["symbolic-ref", "-q", "--short", "HEAD"];
const TR_GIT_SHORT = ["rev-parse", "--short", "HEAD"];

// exec: Herdr's exec(cmd, args, {cwd, timeout, on}), injected. A thrown or rejected call is {failed: reason}. U10: on
// (a machine name) only when it is a string, so a local call's options stay {cwd, timeout}.
async function trGit(exec, args, folder, timeout, on) {
  try {
    const r = await exec("git", [...args], typeof on === "string" ? { cwd: folder, timeout, on } : { cwd: folder, timeout });
    return {
      code: r?.code,
      lines: String(r?.stdout ?? "")
        .split("\n")
        .filter((l) => l !== ""),
    };
  } catch (e) {
    return { failed: `git ${args[0]}: ${e?.message ?? e}` };
  }
}

// The repository facts of a folder: up to three git commands with argument arrays, in the folder, on this computer or
// (U10, FR3.8) on machine `on`. Branch from symbolic-ref (also before the first commit); a detached HEAD gives the short
// commit. Never throws.
export async function lookupRepo(exec, folder, { timeout, on } = {}) {
  if (typeof exec !== "function" || trText(folder) === null) return { kind: "failed", reason: "lookupRepo: no exec or folder" };
  const git = (args) => trGit(exec, args, folder, timeout, on);
  const top = await git(TR_GIT_TOP);
  if (top.failed) return { kind: "failed", reason: top.failed };
  if (top.code !== 0 || top.lines.length < 2) return { kind: "failed", reason: `git rev-parse exited ${top.code}` };
  const facts = { kind: "facts", commonDir: top.lines[0], topLevel: top.lines[1], branch: null, shortCommit: null };
  const head = await git(TR_GIT_BRANCH);
  if (head.failed) return { kind: "failed", reason: head.failed };
  if (head.code === 0 && head.lines.length) return { ...facts, branch: head.lines[0] };
  if (head.code !== 1) return { kind: "failed", reason: `git symbolic-ref exited ${head.code}` };
  const short = await git(TR_GIT_SHORT);
  if (short.failed) return { kind: "failed", reason: short.failed };
  if (short.code !== 0 || !short.lines.length) return { kind: "failed", reason: `git rev-parse --short exited ${short.code}` };
  return { ...facts, shortCommit: short.lines[0] };
}

// The lookup cache: Map<repoKey, {state: pending | facts | failed, token, at, facts?, reason?}>, changed only by
// lookupStep (a new Map each time). Times in ms (NFR7.2).
const TR_STUCK_MS = 20_000; // pending longer: failed, so its slot frees
// Facts or failed older than this are looked up again; with the 15 s redraw (REFRESH_MS) a `git switch` shows within
// 30 s plus lookup time.
export const STALE_MS = 15_000;
const TR_STALE_MS = STALE_MS;
const TR_UNUSED_MS = 300_000; // no entry uses the key and it is older: dropped
const TR_IN_FLIGHT = 4;

export const repoKey = (entry) => `${entry?.machine ?? ""}|${entry?.folder}`;
const trCache = (cache) => (cache instanceof Map ? cache : new Map());
// The last facts a key had, carried through a refresh or a failure so its agents stay under their headings.
const trKeep = (v) => (v?.facts ? { facts: v.facts } : {});

// event: {type: start, key, now} | {type: done, key, token, outcome, now} | {type: expire, now} | {type: prune, keys, now}.
// A done whose token is not the key's pending one is a late answer: dropped. An unknown event leaves the cache.
export function lookupStep(cache, event) {
  const c = trCache(cache);
  const next = new Map(c);
  switch (event?.type) {
    case "start":
      next.set(event.key, { ...trKeep(c.get(event.key)), state: "pending", token: (c.get(event.key)?.token ?? 0) + 1, at: event.now });
      return next;
    case "done": {
      const was = c.get(event.key);
      if (was?.state !== "pending" || was.token !== event.token) return c;
      const o = event.outcome;
      const got = o?.kind === "facts" ? { state: "facts", facts: o } : { state: "failed", reason: o?.reason ?? "no outcome" };
      next.set(event.key, {
        ...trKeep(was),
        state: got.state,
        token: was.token,
        at: event.now,
        ...(got.facts ? { facts: got.facts } : { reason: got.reason }),
      });
      return next;
    }
    case "expire":
      for (const [k, v] of c)
        if (v.state === "pending" && event.now - v.at > TR_STUCK_MS)
          next.set(k, { ...trKeep(v), state: "failed", token: v.token, at: event.now, reason: "no answer within 20 s" });
      return next;
    case "prune": {
      const used = new Set(Array.isArray(event.keys) ? event.keys : []);
      for (const [k, v] of c) if (!used.has(k) && event.now - v.at > TR_UNUSED_MS) next.delete(k);
      return next;
    }
    default:
      return cache;
  }
}

export const pendingCount = (cache) => [...trCache(cache).values()].filter((v) => v.state === "pending").length;

// U10 (R10.18): at most 2 of the 4 in flight are remote, so local lookups keep 2 slots whatever a machine does.
const TR_REMOTE_IN_FLIGHT = 2;
const trIsRemote = (key) => !key.startsWith("|");

// The keys to look up now: entries with a folder whose key is new; local facts or failed older than STALE_MS (15 s);
// U10 (Q135 C): a remote key (another machine's) with facts is not looked up again while it has an entry, a failed one
// is after STALE_MS. Pending keys wait. Due local keys first, then remote ones; at most 4 in flight, at most 2 of them
// remote, so the rest wait for a later frame. Run expire first.
export function dueLookups(entries, cache, now) {
  const c = trCache(cache);
  const local = [];
  const remote = [];
  for (const e of Array.isArray(entries) ? entries : []) {
    if (trText(e?.folder) === null) continue;
    const key = repoKey(e);
    const v = c.get(key);
    const far = trIsRemote(key);
    const stale = v && now - v.at >= TR_STALE_MS && (far ? v.state === "failed" : v.state !== "pending");
    const into = far ? remote : local;
    if ((!v || stale) && !into.includes(key)) into.push(key);
  }
  const free = TR_IN_FLIGHT - pendingCount(c);
  const remoteFree = TR_REMOTE_IN_FLIGHT - [...c].filter(([k, v]) => v.state === "pending" && trIsRemote(k)).length;
  const out = local.slice(0, Math.max(0, free));
  return [...out, ...remote.slice(0, Math.max(0, Math.min(remoteFree, free - out.length)))];
}

// U5 (W3, ADR-006): the context reads, Map<address, {state: pending | done, key, token, at, percent}>, changed only by
// readStep (a new Map each time). The key is the term's turn: Herdr raises it each time the state leaves working (probe
// P1, 2026-12-18), so one read is due per finished turn.
export const READ_TTL_MS = 20_000; // pending longer: done as failed, so its slot frees
export const MAX_READS = 4;
const trFinished = (state) => state === "done" || state === "idle";

// The reads to start now, as {address, key}: finished terms whose turn is at least 1 and has no read yet, none pending
// for the address; at most MAX_READS in flight. Run expire first.
export function dueReads(terms, reads) {
  const r = trCache(reads);
  const pending = [...r.values()].filter((v) => v.state === "pending").length;
  const due = [];
  for (const t of Array.isArray(terms) ? terms : []) {
    const v = r.get(t?.address);
    if (!trFinished(t?.state) || !(t.turn >= 1) || v?.state === "pending" || v?.key === t.turn) continue;
    if (!due.some((d) => d.address === t.address)) due.push({ address: t.address, key: t.turn });
  }
  return due.slice(0, Math.max(0, MAX_READS - pending));
}

// event: {type: start, address, key, now} | {type: done, address, token, ok, percent} | {type: expire, now} |
// {type: prune, addresses}. start, a failed done and an expiry keep the last percent; a done ok sets it (null: no
// match). A done whose token is not the pending one is a late answer: dropped. An unknown event leaves the reads.
export function readStep(reads, event) {
  const r = trCache(reads);
  const next = new Map(r);
  const was = r.get(event?.address);
  switch (event?.type) {
    case "start":
      next.set(event.address, {
        state: "pending",
        key: event.key,
        token: (was?.token ?? 0) + 1,
        at: event.now,
        percent: was?.percent ?? null,
      });
      return next;
    case "done":
      if (was?.state !== "pending" || was.token !== event.token) return r;
      next.set(event.address, { ...was, state: "done", percent: event.ok === true ? (event.percent ?? null) : was.percent });
      return next;
    case "expire":
      for (const [k, v] of r) if (v.state === "pending" && event.now - v.at >= READ_TTL_MS) next.set(k, { ...v, state: "done" });
      return next;
    case "prune": {
      const live = new Set(Array.isArray(event.addresses) ? event.addresses : []);
      for (const k of r.keys()) if (!live.has(k)) next.delete(k);
      return next;
    }
    default:
      return reads;
  }
}

// Q95: Claude Code's context texts (read from its installed binary, 2026-12-18), as context left: `N% until
// auto-compact` is N, `N% context used` (auto-compact off) is 100 - N, `auto-compact next` is 0. The last one on the
// screen wins; none, or a number out of 0-100, is null (unknown, FR6.4). Screen text is only matched, never kept.
// shortcut: the patterns follow Claude Code's screen text as of 2026-12-18; upgrade them when Claude Code changes it.
const TR_CONTEXT = /(\d+)% until auto-compact|(\d+)% context used|auto-compact next/g;
export function contextLeft(text) {
  if (typeof text !== "string") return null;
  const last = [...text.matchAll(TR_CONTEXT)].at(-1);
  if (!last) return null;
  const n = last[1] !== undefined ? Number(last[1]) : last[2] !== undefined ? 100 - Number(last[2]) : 0;
  return n >= 0 && n <= 100 ? n : null;
}

// An agent with a Herdr pane is focused; one without is peeked at (Herdr's guide). A heading folds or unfolds its key
// (U4); the caller does the fold, so command is null. A helpers line (U9, Q98 A) flips its starter's helpers, in both
// states; the caller stores it. U7 (R7.7, R7.8): an open merged-heading folds its deepest key [Q116 A], a folded one
// unfolds every key of the line; a merged-agent runs its agent's command, as an agent line.
export function clickAction(line) {
  if (line?.kind === "heading" && trText(line.key) !== null) return { command: null, fold: line.key };
  if (line?.kind === "merged-heading" && Array.isArray(line.keys) && line.keys.length)
    return line.folded === true ? { command: null, unfold: [...line.keys] } : { command: null, fold: line.keys.at(-1) };
  if (line?.kind === "helpers" && trText(line.starter) !== null) return { command: null, helpers: line.starter, folded: !line.folded };
  const address = trText(line?.target?.address);
  if (address === null) return { kind: "error", reason: "clickAction: the line has no target" };
  return { command: line.target.hasPane ? "agent.focus" : "terminal.peek", args: { terminal: address } };
}

// U4 (FR7.2, CT6): folds are {<headingKey>: true}, only folded keys. The stored text (localStorage tree-side.folds) to
// folds: anything but a JSON object is no folds, and only true values count.
const trIsObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const trFolds = (folds) => (trIsObject(folds) ? folds : {});
export function readFolds(text) {
  let v;
  try {
    v = JSON.parse(text);
  } catch {
    return {};
  }
  return trIsObject(v) ? Object.fromEntries(Object.entries(v).filter(([, f]) => f === true)) : {};
}

// A new object: the key added at the end (fold) or removed (unfold).
export function toggleFold(folds, key) {
  const f = trFolds(folds);
  if (f[key] === true) return Object.fromEntries(Object.entries(f).filter(([k]) => k !== key));
  return { ...f, [key]: true };
}

// The last max keys in insertion order, so stored folds stay bounded.
export const capFolds = (folds, max = 500) => Object.fromEntries(Object.entries(trFolds(folds)).slice(-max));

// U9 (CT6): helper folds are {<starterAddress>: boolean} (true folded, false shown), in localStorage tree-side.helpers.
// The stored text to helper folds: own boolean values of a JSON object only, else none. Object.fromEntries defines own
// properties, so a key like __proto__ never reaches the prototype.
export function readHelperFolds(text) {
  let v;
  try {
    v = JSON.parse(text);
  } catch {
    return {};
  }
  return trIsObject(v) ? Object.fromEntries(Object.entries(v).filter(([, f]) => typeof f === "boolean")) : {};
}

// A new object: the starter's key moved to the end with its new value, so capHelpers drops the least recently set.
export const toggleHelpers = (helperFolds, address, folded) =>
  Object.fromEntries([...Object.entries(trFolds(helperFolds)).filter(([k]) => k !== address), [address, folded === true]]);

// The last max starters, as capFolds. shortcut: a Herdr restart can give a new agent an old terminal id, which then
// inherits that id's fold; key by something steadier if it shows in use.
export const capHelpers = (helperFolds, max = 500) => capFolds(helperFolds, max);

// U4 (FR7.3): whether the order differs from the last one sent (null: none sent yet).
export const orderChanged = (last, next) =>
  !Array.isArray(last) || !Array.isArray(next) || last.length !== next.length || last.some((a, i) => a !== next[i]);

export const ORDER_KEY = "tree-side.order";
export const TOPS_KEY = "tree-side.tops";
// Herdr's agent order, then the tree-side.order probe the smoke test reads, then buildTree's tops for alt-n / alt-p
// (TOPS_KEY, r2 U2 D8); all or nothing.
export function publishOrder(order, { setAgentOrder, setShared } = {}, tops) {
  if (!Array.isArray(order)) return { kind: "error", reason: "publishOrder: order is not a list" };
  if (!Array.isArray(tops)) return { kind: "error", reason: "publishOrder: tops is not a list" };
  if (typeof setAgentOrder !== "function" || typeof setShared !== "function")
    return { kind: "error", reason: "publishOrder: no setAgentOrder or setShared" };
  setAgentOrder(order);
  setShared(ORDER_KEY, order);
  setShared(TOPS_KEY, tops);
  return { kind: "published", order, tops };
}

// r2 U2 (D7, FR2.6): alt-n / alt-p in `tree`. tops: buildTree's [{address, top}] (shared TOPS_KEY); focus: the focused
// address (focused().shown ?? focused().terminal) or null; dir 1 | -1; live: every terminals() address at the press.
// Heads are entries with address === top that are live. The anchor is the index of the focus entry's top when that head
// is listed, else the focus entry's own; none (focus not listed) goes to the first head (1) or the last (-1). Steps to the
// next head by line position and wraps; a dead current head still steps from its position. -> {kind: focus, terminal} or
// {kind: none}.
export function topStep(tops, focus, dir, live) {
  if (!Array.isArray(tops) || !Array.isArray(live) || (dir !== 1 && dir !== -1)) return { kind: "none" };
  const list = tops.filter((t) => trText(t?.address) !== null && trText(t?.top) !== null);
  const alive = new Set(live);
  const heads = list.flatMap((t, i) => (t.address === t.top && alive.has(t.address) ? [{ address: t.address, i }] : []));
  if (heads.length === 0) return { kind: "none" };
  const own = list.findIndex((t) => t.address === focus);
  const head = own === -1 ? -1 : list.findIndex((t) => t.address === list[own].top && t.top === t.address);
  const anchor = head !== -1 ? head : own !== -1 ? own : dir === 1 ? -1 : Infinity;
  const pick = dir === 1 ? (heads.find((h) => h.i > anchor) ?? heads[0]) : (heads.findLast((h) => h.i < anchor) ?? heads.at(-1));
  return { kind: "focus", terminal: pick.address };
}

// The redraw timer (supervisor review of U2): tree-side's cx.timer.every(REFRESH_MS) redraws so the re-lookup (STALE_MS) and
// the stuck-lookup expiry run even when no agent pushes (a `git switch` under an idle agent shows within 30 s plus lookup). A window known
// to be hidden skips the redraw (Herdr's timers keep running while hidden); unknown (no window, a check) redraws.
export const REFRESH_MS = 15000;
export const refreshTick = (opts) => opts?.visible !== false;

// ---------- U8: time in state ----------

// FR6.3, R8.1, R8.6: elapsed ms as its largest whole unit, rounded down (`12s`, `5m`, `2h`, `3d`); below zero (a clock
// ahead) `0s`; not a finite number is null, no time. lib/agents.js ageShort (ported) says `now` under a minute: not used.
export function formatAge(ms) {
  if (typeof ms !== "number" || !Number.isFinite(ms)) return null;
  if (ms < 0) return "0s";
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

// R8.5: Herdr's four status words; anything else (`unknown`) is no status.
const TR_STATUS = new Set(["working", "blocked", "idle", "done"]);

// W2 (FR6.5, R8.3-R8.5): the first-seen memory, Map<address, {state, at}>, at the ms a change was seen or null (a status
// seen, no change yet). records: {address, state}, the first per address wins. An unchanged state keeps its entry
// object; a new status word stamps now (not a number: stamps nothing); no status keeps what was; an address not in
// records is dropped. A new Map each time; bad seen reads as empty, bad records give an empty Map.
export function seenStep(seen, records, now) {
  const old = seen instanceof Map ? seen : new Map();
  const next = new Map();
  if (!Array.isArray(records)) return next;
  const done = new Set();
  for (const r of records) {
    const address = trText(r?.address);
    if (address === null || done.has(address)) continue;
    done.add(address);
    const was = old.get(address);
    if (!TR_STATUS.has(r.state)) {
      if (was) next.set(address, was);
    } else if (!was) next.set(address, { state: r.state, at: null });
    else if (was.state === r.state || !Number.isFinite(now)) next.set(address, was);
    else next.set(address, { state: r.state, at: now });
  }
  return next;
}

// W3 (FR6.5, R8.2, R8.11): each agent line's start: its since in agents() (entries), else the seen change, else null.
// New line objects; other lines as given. U7's merged agent line copies its agent line, so it carries the same start.
function trTimes(lines, agents, seen) {
  const sinceOf = new Map(agents.filter((e) => Number.isFinite(e?.since)).map((e) => [e.address, e.since]));
  const seenAt = (address) => (Number.isFinite(seen.get(address)?.at) ? seen.get(address).at : null);
  return lines.map((l) => (l.kind === "agent" ? { ...l, timeAt: sinceOf.get(l.target.address) ?? seenAt(l.target.address) } : l));
}

// W5 (Q126 B): whether a line buildTree returned draws a seconds time at now. A future timeAt draws `0s` but does not
// count (R8.6: no 1 s ticking from clock skew).
export function hasSeconds(lines, now) {
  if (!Array.isArray(lines) || !Number.isFinite(now)) return false;
  return lines.some(
    (l) =>
      (l?.kind === "agent" || l?.kind === "merged-agent") &&
      Number.isFinite(l.timeAt) &&
      l.timeAt <= now &&
      formatAge(now - l.timeAt).endsWith("s"),
  );
}

// W5 (Q126 B, R8.10): the one timer's period: TREE_TICK_MS while a seconds time shows on a window not known to be
// hidden, else REFRESH_MS (U2's). Not TICK_MS: two CAO mods hold that name, and bundle mode shares one scope.
export const TREE_TICK_MS = 1000;
export function tickPeriod(opts) {
  return opts?.visible !== false && opts?.seconds === true ? TREE_TICK_MS : REFRESH_MS;
}

// ---------- U12: CAO failure states ----------

// FR12.5: CAO data older than this is stale. TREE_HEALTH_MS: the Sessions copy's /health period in `tree` (Q73 A).
export const FRESH_MS = 30_000;
export const TREE_HEALTH_MS = 10_000;

// W3 (CT3, R12.7): caowin.cao, now (epoch ms) and whether this copy has seen a checkedAt to {state, sawCheck}.
// unreachable === true wins; a finite checkedAt is stale more than FRESH_MS before now (a future one is ok) and sets
// sawCheck; no usable checkedAt is stale only once one was seen. A bad caowin.cao reads as {}; never throws.
export function caoFreshness({ cao, now, sawCheck } = {}) {
  const c = cao !== null && typeof cao === "object" ? cao : {};
  const stamped = Number.isFinite(c.checkedAt);
  const saw = sawCheck === true || stamped;
  if (c.unreachable === true) return { state: "unreachable", sawCheck: saw };
  if (stamped) return { state: Number.isFinite(now) && now - c.checkedAt > FRESH_MS ? "stale" : "ok", sawCheck: true };
  return { state: saw ? "stale" : "ok", sawCheck: saw };
}

// W1 step 4: the checkedAt a callCao outcome stamps: now for a call that reached the server (ok, unreachable, auth,
// approval_required, an error with an HTTP status above 0), else null (refused, the local `unsafe terminal id` error).
const TR_CHECKS = new Set(["ok", "unreachable", "auth", "approval_required"]);
export function healthStamp(outcome, now) {
  if (!Number.isFinite(now)) return null;
  const kind = outcome?.kind;
  if (TR_CHECKS.has(kind)) return now;
  return kind === "error" && Number.isFinite(outcome.status) && outcome.status > 0 ? now : null;
}

// W2 (Q144 A): the Sessions header in `tree`: `Sessions (unreachable)` while unreachable, folded or not; the tip as given,
// so a filter's text stays in the tooltip.
export function treeSessionsHead({ title, tip, unreachable } = {}) {
  return { title: unreachable === true ? "Sessions (unreachable)" : title, tip };
}

// W2 (Q144 A): headerNote's note in `tree`: the retry note (connected, unreachable) is dropped, as the heading says it;
// `CAO machine not connected` and null stay.
export function treeSessionsNote({ note, connected, unreachable } = {}) {
  if (connected !== false && unreachable === true) return null;
  return note ?? null;
}

// Q143 A: a CAO line is a CAO agent line (isCao: supervisor, worker, a merged line ending in one), a CAO session
// heading (key cao:...) or a merged line holding one. The machine heading, normal agents, sub-agents, helpers are not.
function trIsCaoLine(l) {
  if (l.isCao === true) return true;
  return [l.key, ...(Array.isArray(l.keys) ? l.keys : [])].some((k) => typeof k === "string" && k.startsWith("cao:"));
}

// ---------- r2 U3: the highlighted Sessions row comes into view, marks-first rows ----------

// D10: cao-window-side's probe, {name, index, n}, written once per scroll request (layout tree only).
export const SESSIONS_SCROLL_KEY = "caowin.sessionsScroll";

// D7 (FR3.2): whether the Sessions list scrolls a row into view. last: the name last scrolled to (undefined until the
// first); highlighted: the highlighted CAO session's name, or null on a plain pane; names: the drawn rows, in order.
// Only a new, listed highlight scrolls, so a manual scroll stays while it is unchanged and a plain pane forgets nothing;
// a highlight not listed (yet, or filtered out) keeps last and is tried again. -> {last, scrollTo: index | null}
export function sessionsScroll(last, highlighted, names) {
  const list = Array.isArray(names) ? names : [];
  if (trText(highlighted) === null || highlighted === last) return { last, scrollTo: null };
  const index = list.indexOf(highlighted);
  return index < 0 ? { last, scrollTo: null } : { last: highlighted, scrollTo: index };
}

// r2 U5 (T17 proof): where the Sessions list is after a scroll request, from its ScrollHandle (offset(), viewport_size(),
// content_size(); all zero before the first frame). probe: the stored caowin.sessionsScroll. -> {write, settled}: write is
// the probe with {y, view, content} when they changed (null when not), settled once a later frame shows the same place.
export function sessionsSettle(probe, offset, viewport, content) {
  const place = { y: offset?.y, view: viewport?.height, content: content?.height };
  if (![place.y, place.view, place.content].every(Number.isFinite) || place.view <= 0) return { write: null, settled: false };
  const same = probe?.y === place.y && probe?.view === place.view && probe?.content === place.content;
  return same ? { write: null, settled: true } : { write: { ...(probe ?? {}), ...place }, settled: false };
}

// D8 (FR3.1): the slots of a tree row, marks first. An agent or merged agent line: its mark, the context left (`37%`
// on a CAO line with a number, else ""), the time in state (formatAge at now, else ""), so every agent row has both
// slots and the times share one x. Any other line: an empty mark slot (null) and no context or time slot (null).
// depth: a whole number >= 0, else 0. r2 U4 (D9, D10): indent, the 14 px steps before the text, is depth; an agent row
// with a fold (a supervisor with workers) also has fold "v" (open) or ">" (folded) and gives the mark one step
// (none at depth 0), so its name keeps its x. -> {mark, depth, indent, fold, context, time}
export function rowSlots(line, now) {
  if (line === null || typeof line !== "object") return { mark: null, depth: 0, indent: 0, fold: null, context: null, time: null };
  const depth = Number.isInteger(line.depth) && line.depth >= 0 ? line.depth : 0;
  if (line.kind !== "agent" && line.kind !== "merged-agent")
    return { mark: null, depth, indent: depth, fold: null, context: null, time: null };
  const context = line.isCao === true && Number.isFinite(line.contextPercent) ? `${line.contextPercent}%` : "";
  const time = typeof line.timeAt === "number" ? (formatAge(now - line.timeAt) ?? "") : "";
  const fold = trIsObject(line.fold) ? (line.fold.folded === true ? ">" : "v") : null;
  return { mark: line.mark ?? null, depth, indent: fold === null ? depth : Math.max(0, depth - 1), fold, context, time };
}

// ---------- r2 U5 part 2 (#62): the last pane on Alt + backtick ----------

// FR3.6: the shared list, newest first, kept across tree, focus and cao.
export const LASTPANE_KEY = "lastpane.list";

// lastPaneRecord, lastPaneTarget and lastPaneStep are copied in mods/focus-status/main.js (shipped from source, no lib/ there); the
// two copies stay the same text (scripts/test/tree.test.mjs compares them).
// FR3.2, FR3.4: list: the stored list; current: the focused terminal, or none (a dialog, no pane). -> the list to write
// (current first, its older place dropped, at most 5), or null when nothing changes. Gone panes are kept: terminals()
// can be empty or incomplete for a moment, so only lastPaneTarget skips them.
export function lastPaneRecord(list, current) {
  if (typeof current !== "string" || current === "") return null;
  const old = Array.isArray(list) ? list : [];
  if (old[0] === current) return null;
  return [current, ...old.filter((t) => t !== current)].slice(0, 5); // the last 5 panes (packet Q1 A)
}

// FR3.3, FR3.4 (Revision 1): the first terminal in list that is in alive (terminals() addresses) and is not current
// (the focused pane as the recorder reads it, or none), or null. With a pane in focus that is the one before it; in a
// peek, which records nothing, it is the pane the peek was opened from.
export function lastPaneTarget(list, alive, current) {
  const live = new Set(Array.isArray(alive) ? alive : []);
  return (Array.isArray(list) ? list : []).find((t) => t !== current && live.has(t)) ?? null;
}

// FR3.3 (Revision 1, packet herdr-config-r2x-cg-peek A): what Alt + backtick does. f: focused(); dialogOpen: the New
// session dialog's lease is live (focused() still shows the pane under that dialog, smoke probe). -> {kind: "none"}
// (the dialog is open, or no live target: a peek stays open), or {kind: "focus", terminal, closePeek}: closePeek in a
// peek (a terminal, no pane), where pane.focus alone leaves the peek over the pane (smoke probe), so overlay.close first.
export function lastPaneStep(f, list, alive, dialogOpen) {
  if (dialogOpen) return { kind: "none" };
  const terminal = lastPaneTarget(list, alive, f?.pane ? f.terminal : null);
  if (terminal === null) return { kind: "none" };
  return { kind: "focus", terminal, closePeek: !f?.pane && Boolean(f?.terminal) };
}
