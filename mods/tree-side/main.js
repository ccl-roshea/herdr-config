// The Agents section of the `tree` layout (block `agents`): the heading "Agents", then agents on this computer grouped
// under a repository heading and a worktree heading (branch, or short commit when detached), then every other agent as
// a folder heading tree (U3): agents on this computer with no repository facts (not in git, bare, or a lookup pending or
// failed) under their folders, nested from the deepest folder they share, `~` for Herdr's home(); then remote and
// folderless agents as plain lines. Each agent line is its name and Herdr's status
// mark, drawn as a cao-window-side row. With no agent at all it draws one dim "No agents" line, not clickable (U11).
// Headings sort by label, agents most urgent first (U4). A click on an agent line focuses the agent (or peeks at one
// without a pane); a click on a heading folds or unfolds it (marker `v` open, `>` folded), the folds kept in
// localStorage "tree-side.folds" (read in each render, read again before a click writes). The rules live in
// lib/tree.js; this file reads Herdr's live data and draws.
// Why its own mod: Herdr's sheet-side cannot be grown into the tree, and the CAO mods stay as they are in `cao`.
// It publishes its lines to shared "tree-side.lines" (a read-only probe for the smoke test), only when they change, and
// its agent order (folded agents included) to Herdr's setAgentOrder with the probe "tree-side.order", only when it
// changes and never while checking(), so agent.next, agent.prev and agent.select follow the tree.
// Fixed row heights (header 30, list padding 6, heading 22, agent 26) so the smoke test can compute where a row is.
// The git lookups run async in cx.spawn through exec("git", ...) with three fixed read-only commands (lib/tree.js),
// at most 4 at once, cached per machine|folder; render never awaits one and starts none while checking().
// A Herdr timer redraws every REFRESH_MS (15 s) while the window is not known to be hidden, so the re-lookup runs even
// when no agent pushes; it is never started while checking().
// U5: CAO teams after the folders: terminals() labelled with cao.session and cao.terminal_id, profile and caller
// filled from shared "caowin.cache" (read only), one heading per CAO session, the supervisor first with its workers
// below; a Herdr agent at a CAO agent's address is drawn only as that CAO agent and gets no git lookup. A CAO line
// shows the context left (`37%`) after its mark, read with `hc read <address>` once per finished turn, at most 4 at
// once, in cx.spawn, never while checking(); render never awaits one, and a failed read keeps the last value.
// U9: sub-agents (terminals() records with a parent) nested under their starter, one level deeper, at any depth; one
// with no shown starter is an orphan, placed under its folder like an agent (with a git lookup). Each starter gets a
// helpers line first under it (`v N helpers` shown, `> N helpers` folded; blocked sub-agents always shown); a click on
// it flips that starter's helpers, kept in localStorage "tree-side.helpers" ({address: boolean}, read in each render,
// read again before a click writes, at most 500); the start state is the layout option helpers (layoutOptions(), read
// in render). A sub-agent with no pane is peeked at and stays out of the agent order; a kept one (pane) focuses and
// keeps its tree place in the order, also while folded.
// U6: the selected CAO session (caowin.selection, read only) marks its team's heading with the selected background.
// A Sessions click (a new name, or a new `at` stamp) reveals that team, never on start: the heading and every heading
// above it are removed from "tree-side.folds" (read again before the write; a failed write leaves the folds), then the
// lines' scroll area scrolls its last line into view, then its heading, and writes the probe "tree-side.scroll"
// ({key, y, height}) once. A click with no team line yet waits until the line appears; another selection cancels it.
// The lines sit in their own bounded scroll area under the fixed "Agents" header. No fetch of its own; no timer or spawn
// beyond one one-shot `cx.timer.after(0)` redraw per scroll step (2 per reveal), as notify throws in render [Q111 A].
// U7: path compression (buildTree's options.compress, always on): a heading with exactly one child shares its line with
// it, down the chain, parts joined by " \u00b7 " (PART_SEP); a chain ending in one agent is a merged agent line (its mark
// and CAO context left, no name; a CAO one says `supervisor`), with its helpers, sub-agents and workers below. A merged
// line too long for its row is cut in the middle by Herdr's text_ellipsis_middle [Q118 A]; other lines keep the end
// cut. A click on an open merged heading folds its deepest heading [Q116 A]; on a folded one it removes all its keys
// from "tree-side.folds" (read-modify-write). A merged agent line has no fold [Q117 A]: a click focuses or peeks its
// agent. No new key, timer, spawn or command.
// It never runs fetch, writes a file, or writes a caowin.* key; hc only as ["read", address]. Props: machine and
// caoPort (unused yet), hiddenRootProfiles and talkableProfiles (as cao.json, for classify).
import { View, div } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import {
  agents, terminals, run, theme, setShared, setAgentOrder, exec, hc, checking, window, home, props, shared, layoutOptions,
} from "herdr";
import { shapeMark } from "./ui.js";
import { sessionSelection } from "./agents.js";
import {
  PART_SEP, REFRESH_MS, buildTree, caoInput, capFolds, capHelpers, clickAction, contextLeft, dueLookups, dueReads, lookupRepo,
  lookupStep, normalEntries, orderChanged, placeSubAgents, publishOrder, readFolds, readHelperFolds, readStep, refreshTick,
  repoKey, revealScrollStep, revealTick, toAgentEntries, toSubAgentEntries, toggleFold, toggleHelpers, unfoldKeys,
} from "./tree.js";

const LINES_KEY = "tree-side.lines";
const FOLDS_KEY = "tree-side.folds";
const HELPERS_KEY = "tree-side.helpers";
const SCROLL_KEY = "tree-side.scroll";
const SELECTION_KEY = "caowin.selection";
const GIT_TIMEOUT_MS = 5000;

// A storage error reads as no folds; a failed write keeps the folds as they were (the click does nothing).
function loadFolds() {
  try {
    return readFolds(localStorage.getItem(FOLDS_KEY));
  } catch {
    return {};
  }
}

// U9: the same for helper folds.
function loadHelperFolds() {
  try {
    return readHelperFolds(localStorage.getItem(HELPERS_KEY));
  } catch {
    return {};
  }
}

export default class TreeSide extends View {
  init(_props, cx) {
    this.published = null;
    this.sentOrder = null;    // the last order sent to setAgentOrder
    this.repos = new Map();   // the lookup cache, changed only through lookupStep
    this.reads = new Map();   // the context reads (U5), changed only through readStep
    this.scroll = ScrollHandle.new();   // U6: the lines' scroll area (Herdr: create it in init, not in render)
    this.sel = {};            // U6: revealTick's state; the first selection read is only recorded
    this.reveal = null;       // U6: {key, step} while a reveal scrolls, advanced by revealScrollStep
    if (checking()) return;
    cx.timer.every(REFRESH_MS, (cx) => {
      if (refreshTick({ visible: window()?.visible })) cx.notify();
    });
  }

  // shared() re-renders every mod, so the lines are written only when they differ from the last ones written.
  publish(lines) {
    const text = JSON.stringify(lines);
    if (text === this.published) return;
    this.published = text;
    setShared(LINES_KEY, lines);
  }

  // Expires stuck lookups, prunes unused keys, then starts the due ones; each answer lands by its token.
  lookups(entries, cx) {
    const now = Date.now();
    this.repos = lookupStep(lookupStep(this.repos, { type: "expire", now }), { type: "prune", keys: entries.map(repoKey), now });
    for (const key of dueLookups(entries, this.repos, now)) {
      this.repos = lookupStep(this.repos, { type: "start", key, now });
      const { token } = this.repos.get(key);
      const folder = key.slice(key.indexOf("|") + 1);
      cx.spawn(async (cx) => {
        const outcome = await lookupRepo(exec, folder, { timeout: GIT_TIMEOUT_MS });   // never throws
        this.repos = lookupStep(this.repos, { type: "done", key, token, outcome, now: Date.now() });
        cx.notify();
      });
    }
  }

  // U5: expires stuck reads, prunes gone terminals, then reads each finished turn's screen once; answers land by token.
  contextReads(terms, cx) {
    const now = Date.now();
    this.reads = readStep(readStep(this.reads, { type: "expire", now }), { type: "prune", addresses: terms.map((t) => t.address) });
    for (const { address, key } of dueReads(terms, this.reads)) {
      this.reads = readStep(this.reads, { type: "start", address, key, now });
      const { token } = this.reads.get(address);
      cx.spawn(async (cx) => {
        let done = { ok: false };
        try {
          const r = await hc(["read", address]);
          if (r?.code === 0) done = { ok: true, percent: contextLeft(r.stdout) };
        } catch { /* a failed read keeps the last value; the next turn reads again */ }
        this.reads = readStep(this.reads, { type: "done", address, token, ...done });
        cx.notify();
      });
    }
  }

  // Read-modify-write, so a fold made in another view of this mod is kept.
  toggle(key, cx) {
    try {
      localStorage.setItem(FOLDS_KEY, JSON.stringify(capFolds(toggleFold(loadFolds(), key))));
    } catch {
      return;
    }
    cx.notify();
  }

  // U7 (W3): a folded merged heading's click removes all its keys, the same read-modify-write as toggle.
  unfold(keys, cx) {
    try {
      localStorage.setItem(FOLDS_KEY, JSON.stringify(capFolds(unfoldKeys(loadFolds(), keys))));
    } catch {
      return;
    }
    cx.notify();
  }

  // U9: the same read-modify-write for one starter's helpers.
  toggleHelper(starter, folded, cx) {
    try {
      localStorage.setItem(HELPERS_KEY, JSON.stringify(capHelpers(toggleHelpers(loadHelperFolds(), starter, folded))));
    } catch {
      return;
    }
    cx.notify();
  }

  // U6 (W2): one revealTick per render; when the reveal fires, the team heading and the headings above it are unfolded
  // (a fresh read of the folds, then the write; a failed write leaves them) and the scroll steps start.
  revealSelection(input) {
    const r = revealTick(this.sel, shared(SELECTION_KEY), () => buildTree({ ...input, folds: {} }).lines ?? []);
    this.sel = r.state;
    if (!r.keys.length) return;
    try {
      localStorage.setItem(FOLDS_KEY, JSON.stringify(capFolds(unfoldKeys(loadFolds(), r.keys))));
    } catch { /* left as it was: the heading still shows, folded */ }
    this.reveal = { key: r.keys[0], step: "last" };
  }

  // U6 (W3): one scroll step per render while a reveal runs; the request runs after layout, so the next render reads it.
  // cx.notify() throws during render, so the next render is asked for by a one-shot timer, at most 2 per reveal [Q111 A].
  scrollStep(lines, cx) {
    const { action, next } = revealScrollStep(this.reveal, lines);
    this.reveal = next;
    if (Number.isInteger(action?.scrollTo)) {
      this.scroll.scroll_to_item(action.scrollTo);
      cx.timer.after(0, (cx) => cx.notify());
    } else if (action?.probe) {
      setShared(SCROLL_KEY, { key: action.probe, y: this.scroll.offset().y, height: this.scroll.viewport_size().height });
    }
  }

  // U7 (W2, W6): a line's text, its parts joined by PART_SEP. A merged line too long for its row is cut in the middle by
  // Herdr (text_ellipsis_middle; probe P1: no companion needed) [Q118 A]; other lines keep the end cut.
  lineText(line) {
    const text = div().flex_1().min_w(0);
    const merged = line.kind === "merged-heading" || line.kind === "merged-agent";
    return (merged ? text.text_ellipsis_middle() : text.truncate()).child(line.parts.join(PART_SEP));
  }

  // Headings, (U7) merged headings and (U9) helpers lines: a marker, the label, a click that folds or unfolds. U6: a
  // marked heading (the selected CAO session's) has the selected background.
  headingView(t, line) {
    return h_flex().id(`tree-${line.key}`).h(22).pr(8).pl(8 + line.depth * 14).gap(6).items_center().text_size(12).rounded(6)
      .when(line.marked === true, (e) => e.bg(t.selected))
      .text_color(t.muted).cursor_pointer().hover((st) => st.bg(t.hover))
      .on_click((_e, cx) => {
        const action = clickAction(line);
        if (action.fold) this.toggle(action.fold, cx);
        else if (action.unfold) this.unfold(action.unfold, cx);
        else if (action.helpers) this.toggleHelper(action.helpers, action.folded, cx);
      })
      .child(div().flex_none().w(8).child(line.folded ? ">" : "v"))
      .child(this.lineText(line));
  }

  // The agent row's trailing part, for agent and merged-agent lines: the mark, then on a CAO line the context left.
  agentTail(t, line) {
    return [
      shapeMark(line.mark, t),
      // U5 (M2): fixed width so marks keep one column; nothing when unknown
      ...(line.isCao ? [div().flex_none().w(30).text_size(11).text_color(t.muted)
        .child(Number.isFinite(line.contextPercent) ? `${line.contextPercent}%` : "")] : []),
    ];
  }

  // "No agents" (U11): dim, the height of a heading line, no click.
  emptyView(t, line) {
    return h_flex().id(`tree-${line.key}`).h(22).px(8).items_center().text_size(12).text_color(t.dim)
      .child(div().flex_1().min_w(0).truncate().child(line.parts.join(" ")));
  }

  // Agent and (U7) merged agent lines: the text, the mark, the context column; a click focuses or peeks. A merged agent
  // line has no fold [Q117 A]. U6/U7: a marked one (`cao-A \u00b7 supervisor`, the selected CAO session) has the selected
  // background, as a heading.
  lineView(t, line) {
    if (line.kind === "heading" || line.kind === "merged-heading" || line.kind === "helpers") return this.headingView(t, line);
    if (line.kind === "empty") return this.emptyView(t, line);
    return h_flex().id(`tree-${line.key}`).h(26).pr(8).pl(8 + line.depth * 14).gap(6).items_center().text_size(12.5).rounded(6)
      .when(line.marked === true, (e) => e.bg(t.selected))
      .cursor_pointer().hover((st) => st.bg(t.hover))
      .on_click(() => {
        const action = clickAction(line);
        if (action.command) run(action.command, action.args);   // fire-and-forget: run() returns nothing
      })
      .child(this.lineText(line))
      .children(this.agentTail(t, line));
  }

  render(cx) {
    const t = theme();
    const raw = terminals();
    const agentList = agents();
    const entries = toAgentEntries(agentList, raw);
    const terms = caoInput(raw, shared("caowin.cache"));
    // U9: sub-agents placed once (W1), so the git lookups and the tree agree; a CAO term with a parent is only CAO
    const subs = toSubAgentEntries(raw, agentList);
    const subAddrs = new Set(subs.map((s) => s.address));
    const normal = normalEntries(entries.filter((e) => !subAddrs.has(e.address)), terms);
    const placement = placeSubAgents(normalEntries(subs, terms), [...normal, ...terms].map((e) => e.address));
    if (!checking()) {
      this.lookups([...normal, ...placement.orphans], cx);   // no lookup for a CAO agent or a nested sub-agent (NFR7.4)
      this.contextReads(terms, cx);
    }
    const h = home();
    const p = props() ?? {};
    // context: the reads that hold a number, so an unknown one draws nothing (FR6.4)
    const context = new Map([...this.reads].filter(([, v]) => Number.isFinite(v.percent)).map(([a, v]) => [a, v.percent]));
    // folder headings are drawn as U2's headings (headingView); an unknown home names no folder `~`
    // U6: options.selection marks the selected CAO session's heading (Q104 A)
    const input = {
      agents: entries, caoTerms: terms, context, repos: this.repos, home: typeof h === "string" && h !== "" ? h : null,
      props: { hiddenRootProfiles: p.hiddenRootProfiles, talkableProfiles: p.talkableProfiles },
      subAgents: placement, helperFolds: loadHelperFolds(),
      options: {
        compress: true,   // U7: one-child chains on one line, also in the reveal's build (it spreads input)
        helpers: typeof layoutOptions === "function" ? layoutOptions()?.helpers : undefined,
        selection: sessionSelection(shared(SELECTION_KEY))?.name ?? null,
      },
    };
    if (!checking()) this.revealSelection(input);   // before the folds are read, so an unfold shows in this render
    const tree = buildTree({ ...input, folds: loadFolds() });
    const lines = tree.lines ?? [];
    if (!checking() && this.reveal) this.scrollStep(lines, cx);
    this.publish(lines);
    // the order before folding (Q88 A); sent only when it changes, so setShared's re-render does not loop
    if (!checking() && Array.isArray(tree.order) && orderChanged(this.sentOrder, tree.order)) {
      if (publishOrder(tree.order, { setAgentOrder, setShared }).kind === "published") this.sentOrder = tree.order;
    }
    // U6 (W3): the header stays fixed; the lines are the direct children of one bounded scroll area (flex_1, min_h 0),
    // so scroll_to_item(index) reaches line index. Unscrolled, every row is where it was.
    return v_flex().id("tree-side").size_full().min_h(0).bg(t.chrome)
      .border_t(1).border_color(t.border).text_color(t.foreground).text_size(13)
      .child(h_flex().h(30).px(12).flex_none().items_center().text_size(12).font_bold().text_color(t.muted).child("Agents"))
      .child(v_flex().id("tree-lines").flex_1().min_h(0).p(6).gap(0).overflow_y_scrollbar().track_scroll(this.scroll)
        .children(lines.map((line) => this.lineView(t, line))));
  }
}
