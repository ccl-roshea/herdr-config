// The Agents section of the `tree` layout (block `agents`): the heading "Agents", then agents on this computer grouped
// under a repository heading and a worktree heading (branch, or folder name when detached), then every other agent as
// a folder heading tree (U3): agents on this computer with no repository facts (not in git, bare, or a lookup pending or
// failed) under their folders, nested from the deepest folder they share, `~` for Herdr's home(); then folderless agents
// as plain lines (U10: a remote agent groups the same way on its own machine). Each agent line is its name and Herdr's status
// mark, drawn as a cao-window-side row. With no agent at all it draws one dim "No agents" line, not clickable (U11).
// Headings sort by label, agents most urgent first (U4). A click on an agent line focuses the agent (or peeks at one
// without a pane); a click on a heading folds or unfolds it (marker `v` open, `>` folded), the folds kept in
// localStorage "tree-side.folds" (read in each render, read again before a click writes). The rules live in
// lib/tree.js; this file reads Herdr's live data and draws.
// Why its own mod: Herdr's sheet-side cannot be grown into the tree, and the CAO mods stay as they are in `cao`.
// It publishes its lines to shared "tree-side.lines" (a read-only probe for the smoke test), only when they change, and
// its agent order (folded agents included) to Herdr's setAgentOrder with the probe "tree-side.order", only when it
// changes and never while checking(), so agent.next, agent.prev and agent.select follow the tree. r2 U2: with it, the
// top-level agents "tree-side.tops" (buildTree's tops) that cao-window-side's alt-n / alt-p step over.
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
// #46: the focused agent's line (focused().shown, else focused().terminal, matched exactly; buildTree's options.focus)
// has the selected background; hidden by a fold, its nearest shown ancestor has it. Herdr renders again on each focus
// change, so no timer or poll. U6: the selected CAO session (caowin.selection, read only) no longer marks a line.
// A Sessions click (a new name, or a new `at` stamp) reveals that team, never on start: the heading and every heading
// above it are removed from "tree-side.folds" (read again before the write; a failed write leaves the folds), then the
// lines' scroll area scrolls its last line into view, then its heading, and writes the probe "tree-side.scroll"
// ({key, y, height}) once. A click with no team line yet waits until the line appears; another selection cancels it.
// The lines sit in their own bounded scroll area under the fixed "Agents" header. No fetch of its own; no timer or spawn
// beyond one one-shot `cx.timer.after(0)` redraw per scroll step (2 per reveal), as notify throws in render [Q111 A].
// U7: path compression (buildTree's options.compress, always on): a heading with exactly one child shares its line with
// it, down the chain, parts joined by " \u00b7 " (PART_SEP); a chain ending in one agent is a merged agent line (its mark
// and CAO context left, no name; a CAO one says `supervisor`), with its helpers, sub-agents and workers below. A merged
// line too long for its row is cut in the middle by Herdr's text_ellipsis_middle [Q118 A] (r2 U3: every tree line is).
// A click on an open merged heading folds its deepest heading [Q116 A]; on a folded one it removes all its keys
// from "tree-side.folds" (read-modify-write). A merged agent line has no fold [Q117 A]: a click focuses or peeks its
// agent. No new key, timer, spawn or command.
// U8: time in state. Each agent and merged agent row draws, at its right end (r2 U3: after the context left), how long the
// agent has been in its state (`12s`, `5m`, `2h`, `3d`) in a fixed 28 px column: from Herdr's since, else from when this
// copy first saw a new status (first-seen memory in this.seen, never stored, so a restart shows no time until the next
// change). The lines carry the start (timeAt), never the drawn text, so a tick writes no shared key. The one timer
// (setTick, the only cx.timer.every: cancelled and re-created only when its period must change) runs at 1 s while a
// row shows a seconds time, else at 15 s, also on a hidden window; every tick re-reads agents() and terminals() and
// stamps first-seen changes, since render does not run while hidden (probe P2). It writes the probe "tree-side.tick"
// (the period in ms) in render, only when the period changed.
// U10: machines. Each render reads Herdr's machines(); while the CAO machine (prop machine, default cao-local) is listed
// or top-level agents sit on more than one machine, each machine is a heading (`This computer` for this one) with its
// repositories, folders and CAO sessions one level deeper. An agent on another machine gets the same three read-only git
// commands, run there with exec's `on` (local lookups first, at most 2 remote of the 4 in flight; a remote folder with
// facts is not looked up again, a failed one after 15 s). Each remote machine's home is read once its layout is ready
// with exec("printenv", ["HOME"], {on}) in its own cx.spawn (homeReads, never while checking()): one read per machine,
// at most 2 at once, expired after 20 s, a failed one tried again after 15 s doubling to 240 s; this.homes is memory
// only, pruned when a machine goes, so its folders read `~` at its home.
// U12: CAO failure states. Each render reads shared "caowin.cao" (read only) and gives caoFreshness's state to buildTree
// as options.cao: unreachable, or stale when its checkedAt is more than 30 s old (a missing one counts only once this
// copy has seen one: this.sawCheck, memory only). CAO lines then carry dim and are drawn at opacity 0.5; normal agents,
// sub-agents and the machine heading never dim. No new key, timer, spawn or command.
// r2 U3 (FR3.1, FR3.4): marks first. Every row starts with a 14 px mark slot (empty on headings, helpers and "No
// agents"), then the indent and the text, cut in the middle; an agent row ends with the 30 px context slot (empty on a
// plain row) and the 28 px time slot, right-aligned, so marks share one x and times another (lib/tree.js rowSlots).
// Heights unchanged. No new key, timer, spawn or command.
// #56: readHerdr also reads panes() in the same read as agents() and terminals(), so an agent sits under its pane's
// live folder (it follows a `cd`), and a detached worktree is headed by its folder name. No new key, timer or spawn.
// r2 U4 (#58): a CAO supervisor with workers has a fold mark (`v` open, `>` folded) before its name, in the last
// indent step, so its name keeps its x; a click on the mark folds or unfolds (key team:<CAO session name> in
// "tree-side.folds", the same read-modify-write as a heading), a click elsewhere on the row focuses or peeks as before.
// It never runs fetch, writes a file, or writes a caowin.* key; hc only as ["read", address]. Props: machine (U10: the
// CAO machine), caoPort (unused yet), hiddenRootProfiles and talkableProfiles (as cao.json, for classify).
import { View, div } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import {
  agents, terminals, panes, focused, run, theme, setShared, setAgentOrder, exec, hc, checking, window, home, props, shared, layoutOptions, machines,
} from "herdr";
import { shapeMark } from "./ui.js";
import {
  PART_SEP, REFRESH_MS, buildTree, caoFreshness, caoInput, capFolds, capHelpers, clickAction, contextLeft, dueHomes, dueLookups, dueReads,
  hasSeconds, homeStep, lookupRepo, lookupStep, normalEntries, orderChanged, placeSubAgents, publishOrder,
  readFolds, readHelperFolds, readHome, readStep, refreshTick, repoKey, revealScrollStep, revealTick, rowSlots, seenStep, tickPeriod,
  toAgentEntries, toMachineList, toSubAgentEntries, toggleFold, toggleHelpers, unfoldKeys,
} from "./tree.js";

const LINES_KEY = "tree-side.lines";
const TICK_KEY = "tree-side.tick";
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
    this.sentTops = null;     // r2 U2: the last tops sent with it (tree-side.tops)
    this.repos = new Map();   // the lookup cache, changed only through lookupStep
    this.reads = new Map();   // the context reads (U5), changed only through readStep
    this.scroll = ScrollHandle.new();   // U6: the lines' scroll area (Herdr: create it in init, not in render)
    this.sel = {};            // U6: revealTick's state; the first selection read is only recorded
    this.reveal = null;       // U6: {key, step} while a reveal scrolls, advanced by revealScrollStep
    this.seen = new Map();    // U8: first-seen memory, changed only through seenStep; memory only
    this.seconds = false;     // U8: whether the last render drew a seconds time (hasSeconds)
    this.tick = null;         // U8: the one timer's Task
    this.tickMs = null;       // U8: its period
    this.sentTick = null;     // U8: the period last written to tree-side.tick
    this.homes = new Map();   // U10: remote homes, changed only through homeStep; memory only
    this.sawCheck = false;    // U12: whether caowin.cao has shown a checkedAt to this copy; memory only
    if (checking()) return;
    this.setTick(REFRESH_MS, cx);
  }

  // U8 (W5, Q126 B): the only cx.timer.every. Switches the period by cancelling the held task and starting a new one,
  // only when the period must change (probe P6: works from render's cx and from the timer's own callback).
  setTick(ms, cx) {
    if (ms === this.tickMs) return;
    this.tick?.cancel();
    this.tickMs = ms;
    this.tick = cx.timer.every(ms, (cx) => this.onTick(cx));
  }

  // U8 (W5): every tick stamps first-seen changes from a fresh read, whatever visible says (render does not run while
  // hidden, probe P2, and a compositor-hidden window need not say false, #53); seenStep keeps a stamp render already
  // made. A shown or unknown window redraws (U2), before the period is set again.
  onTick(cx) {
    const visible = window()?.visible;
    this.seen = seenStep(this.seen, this.readHerdr().records, Date.now());
    if (refreshTick({ visible })) cx.notify();
    this.setTick(tickPeriod({ visible, seconds: this.seconds }), cx);
  }

  // U8 (W1 steps 1-2): Herdr's live lists and the entries render builds from them, plus seenStep's records: CAO terms,
  // then sub-agents, then agent entries, so the first record of an address is the one it is drawn as.
  readHerdr() {
    const raw = terminals();
    const agentList = agents();
    const paneList = panes();
    const entries = toAgentEntries(agentList, raw, paneList);
    const terms = caoInput(raw, shared("caowin.cache"));
    const subs = toSubAgentEntries(raw, agentList, paneList);
    const records = [...terms, ...subs, ...entries].map((e) => ({ address: e.address, state: e.state }));
    return { entries, terms, subs, records };
  }

  // shared() re-renders every mod, so the lines are written only when they differ from the last ones written.
  publish(lines) {
    const text = JSON.stringify(lines);
    if (text === this.published) return;
    this.published = text;
    setShared(LINES_KEY, lines);
  }

  // Expires stuck lookups, prunes unused keys, then starts the due ones; each answer lands by its token. U10: the key is
  // <machine>|<folder>; a remote one runs on its machine (`on`), a local one (machine empty) here.
  lookups(entries, cx) {
    const now = Date.now();
    this.repos = lookupStep(lookupStep(this.repos, { type: "expire", now }), { type: "prune", keys: entries.map(repoKey), now });
    for (const key of dueLookups(entries, this.repos, now)) {
      this.repos = lookupStep(this.repos, { type: "start", key, now });
      const { token } = this.repos.get(key);
      const bar = key.indexOf("|");
      const folder = key.slice(bar + 1);
      const on = key.slice(0, bar) || null;
      cx.spawn(async (cx) => {
        const outcome = await lookupRepo(exec, folder, { timeout: GIT_TIMEOUT_MS, on });   // never throws
        this.repos = lookupStep(this.repos, { type: "done", key, token, outcome, now: Date.now() });
        cx.notify();
      });
    }
  }

  // U10 (W1 step 2, R10.11): expires stuck home reads, prunes machines no longer listed, then reads each due remote
  // machine's home; an answer lands by its token, a reject or bad output is a failed read (no `~` there for now).
  homeReads(list, cx) {
    const now = Date.now();
    const names = (Array.isArray(list) ? list : []).map((m) => m?.name);
    this.homes = homeStep(homeStep(this.homes, { type: "expire", now }), { type: "prune", names });
    for (const name of dueHomes(list, this.homes, now)) {
      this.homes = homeStep(this.homes, { type: "start", name, now });
      const { token } = this.homes.get(name);
      cx.spawn(async (cx) => {
        let out = null;
        try {
          out = await exec("printenv", ["HOME"], { on: name, timeout: GIT_TIMEOUT_MS });
        } catch { /* unreachable machine or timeout: a failed read, tried again after its wait */ }
        this.homes = homeStep(this.homes, { type: "done", name, token, home: readHome(out), now: Date.now() });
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

  // U7 (W2, W6), r2 U3 (D9, FR3.4): a line's text, its parts joined by PART_SEP. Every tree line too long for its row is
  // cut in the middle by Herdr (text_ellipsis_middle; probe P1: no companion needed), so its start and end stay readable.
  lineText(line) {
    // truncates: the line's text, in the middle
    return div().flex_1().min_w(0).text_ellipsis_middle().child(line.parts.join(PART_SEP));
  }

  // r2 U3 (W4, D8): every row starts with the mark slot, so marks sit in one column whatever the depth; then the indent
  // and the text. s is rowSlots(line, now); a null mark is an empty slot of the same width.
  markSlot(t, s) {
    // fixed: 14 px, the widest status mark
    return s.mark === null ? div().flex_none().w(14) : shapeMark(s.mark, t);
  }

  // The indent (s.indent * 14) and the row's text, with the heading marker before it when given.
  body(line, s, marker) {
    return h_flex().flex_1().min_w(0).pl(s.indent * 14).gap(6).items_center()
      .when(marker !== null, (e) => e.child(div().flex_none().w(8).child(marker)))
      .child(this.lineText(line));
  }

  // r2 U4 (D9, D11): a supervisor's fold mark in the indent step rowSlots gave it, then its name; the mark is its own
  // click target and stops the press, so the row does not focus too. r2 U5: the target is the row's full 26 px height
  // (h_full on the body and the mark, the glyph centred in it); it looks the same.
  foldBody(t, line, s) {
    return h_flex().flex_1().min_w(0).h_full().pl(s.indent * 14).items_center()
      // fixed: 14 px, one indent step (the 8 px marker and the 6 px gap of a heading)
      .child(h_flex().id(`tree-fold-${line.fold.key}`).flex_none().w(14).h_full().items_center().text_color(t.muted).cursor_pointer().child(s.fold)
        .on_click((_e, cx) => {
          cx.stop_propagation();
          this.toggle(line.fold.key, cx);
        }))
      .child(this.lineText(line));
  }

  // Headings, (U7) merged headings and (U9) helpers lines: the empty mark slot, a marker, the label, a click that folds
  // or unfolds. #46: a marked heading (over the focused agent, hidden by its fold) has the selected background.
  headingView(t, line, s) {
    return h_flex().id(`tree-${line.key}`).h(22).pr(8).pl(8).gap(6).items_center().text_size(12).rounded(6)
      .when(line.marked === true, (e) => e.bg(t.selected))
      .when(line.dim === true, (e) => e.opacity(0.5))   // U12: a CAO line while CAO is unreachable or stale
      .text_color(t.muted).cursor_pointer().hover((st) => st.bg(t.hover))
      .on_click((_e, cx) => {
        const action = clickAction(line);
        if (action.fold) this.toggle(action.fold, cx);
        else if (action.unfold) this.unfold(action.unfold, cx);
        else if (action.helpers) this.toggleHelper(action.helpers, action.folded, cx);
      })
      .child(this.markSlot(t, s))
      .child(this.body(line, s, line.folded ? ">" : "v"));
  }

  // The agent row's trailing part, for agent and merged-agent lines (r2 U3, D8): the context left (empty on a plain
  // row, so every agent row has the slot), then the time in state (U8), right-aligned; both always drawn, so the times
  // share one x.
  agentTail(t, s) {
    return [
      // fixed: 30 px, "100%"
      div().flex_none().w(30).text_size(11).text_color(t.muted).child(s.context),
      // fixed: 28 px, "59m"
      div().flex_none().w(28).text_size(11).text_color(t.muted).text_right().child(s.time),
    ];
  }

  // "No agents" (U11): dim, the height of a heading line, no click; the empty mark slot keeps the text in its column.
  emptyView(t, line, s) {
    return h_flex().id(`tree-${line.key}`).h(22).px(8).gap(6).items_center().text_size(12).text_color(t.dim)
      .child(this.markSlot(t, s))
      .child(this.body(line, s, null));
  }

  // Agent and (U7) merged agent lines: the mark, the text, the context and time columns; a click focuses or peeks. A
  // merged agent line has no fold [Q117 A]. #46: a marked one (the focused agent's line) has the selected background,
  // as a heading.
  lineView(t, line, now) {
    const s = rowSlots(line, now);
    if (line.kind === "heading" || line.kind === "merged-heading" || line.kind === "helpers") return this.headingView(t, line, s);
    if (line.kind === "empty") return this.emptyView(t, line, s);
    return h_flex().id(`tree-${line.key}`).h(26).pr(8).pl(8).gap(6).items_center().text_size(12.5).rounded(6)
      .when(line.marked === true, (e) => e.bg(t.selected))
      .when(line.dim === true, (e) => e.opacity(0.5))   // U12: marks and times stay in place, only dimmed
      .cursor_pointer().hover((st) => st.bg(t.hover))
      .on_click(() => {
        const action = clickAction(line);
        if (action.command) run(action.command, action.args);   // fire-and-forget: run() returns nothing
      })
      .child(this.markSlot(t, s))
      .child(s.fold === null ? this.body(line, s, null) : this.foldBody(t, line, s))
      .children(this.agentTail(t, s));
  }

  render(cx) {
    const t = theme();
    const { entries, terms, subs, records } = this.readHerdr();
    // U8 (W1): one clock read per render, for the first-seen stamps, the drawn times and the seconds check
    const now = Date.now();
    this.seen = seenStep(this.seen, records, now);
    // U9: sub-agents placed once (W1), so the git lookups and the tree agree; a CAO term with a parent is only CAO
    const subAddrs = new Set(subs.map((s) => s.address));
    const normal = normalEntries(entries.filter((e) => !subAddrs.has(e.address)), terms);
    const placement = placeSubAgents(normalEntries(subs, terms), [...normal, ...terms].map((e) => e.address));
    // U10: machines() each render (P2: the mod re-renders when a machine is added or removed)
    const machineList = typeof machines === "function" ? (machines() ?? []) : [];
    if (!checking()) {
      this.lookups([...normal, ...placement.orphans], cx);   // no lookup for a CAO agent or a nested sub-agent (NFR7.4)
      this.contextReads(terms, cx);
      this.homeReads(machineList, cx);
    }
    const h = home();
    const p = props() ?? {};
    // context: the reads that hold a number, so an unknown one draws nothing (FR6.4)
    const context = new Map([...this.reads].filter(([, v]) => Number.isFinite(v.percent)).map(([a, v]) => [a, v.percent]));
    // U12 (W3): CAO freshness from caowin.cao and this render's now; the reveal's build spreads input, so it gets it too
    const caoNow = caoFreshness({ cao: shared("caowin.cao"), now, sawCheck: this.sawCheck });
    this.sawCheck = caoNow.sawCheck;
    // folder headings are drawn as U2's headings (headingView); an unknown home names no folder `~`
    // #46: options.focus marks the focused agent's line (FR2.2: focused().shown, else focused().terminal)
    const input = {
      agents: entries, caoTerms: terms, context, repos: this.repos, home: typeof h === "string" && h !== "" ? h : null,
      // U10: the machine level (machine headings, remote keys, remote homes) and the CAO machine's name
      machines: toMachineList(machineList, this.homes, h),
      props: { hiddenRootProfiles: p.hiddenRootProfiles, talkableProfiles: p.talkableProfiles, machine: p.machine ?? "cao-local" },
      subAgents: placement, helperFolds: loadHelperFolds(),
      seen: this.seen,   // U8: agent lines get timeAt (also in the reveal's build, which spreads input)
      options: {
        compress: true,   // U7: one-child chains on one line, also in the reveal's build (it spreads input)
        helpers: typeof layoutOptions === "function" ? layoutOptions()?.helpers : undefined,
        focus: focused()?.shown ?? focused()?.terminal ?? null,
        cao: caoNow.state,   // U12: unreachable or stale dims the CAO lines (Q143 A)
      },
    };
    if (!checking()) this.revealSelection(input);   // before the folds are read, so an unfold shows in this render
    const tree = buildTree({ ...input, folds: loadFolds() });
    const lines = tree.lines ?? [];
    if (!checking() && this.reveal) this.scrollStep(lines, cx);
    this.publish(lines);
    // the order before folding (Q88 A); sent only when it changes, so setShared's re-render does not loop. r2 U2 (D8):
    // the tops (alt-n / alt-p) go with it; a change in either sends both (a no-pane head changes the tops only)
    const topKeys = (tops) => (Array.isArray(tops) ? tops.map((t) => `${t.address} ${t.top}`) : null);
    const changed = orderChanged(this.sentOrder, tree.order) || orderChanged(topKeys(this.sentTops), topKeys(tree.tops));
    if (!checking() && Array.isArray(tree.order) && changed) {
      if (publishOrder(tree.order, { setAgentOrder, setShared }, tree.tops).kind === "published") {
        this.sentOrder = tree.order;
        this.sentTops = tree.tops;
      }
    }
    // U8 (W1 step 7, Q126 B): 1 s while a row shows a seconds time, else 15 s; the probe only when the period changed
    this.seconds = hasSeconds(lines, now);
    if (!checking()) {
      this.setTick(tickPeriod({ visible: window()?.visible, seconds: this.seconds }), cx);
      if (this.tickMs !== this.sentTick) {
        this.sentTick = this.tickMs;
        setShared(TICK_KEY, this.tickMs);
      }
    }
    // U6 (W3): the header stays fixed; the lines are the direct children of one bounded scroll area (flex_1, min_h 0),
    // so scroll_to_item(index) reaches line index. Unscrolled, every row is where it was.
    return v_flex().id("tree-side").size_full().min_h(0).bg(t.chrome)
      .border_t(1).border_color(t.border).text_color(t.foreground).text_size(13)
      .child(h_flex().h(30).px(12).flex_none().items_center().text_size(12).font_bold().text_color(t.muted).child("Agents"))
      .child(v_flex().id("tree-lines").flex_1().min_h(0).p(6).gap(0).overflow_y_scrollbar().track_scroll(this.scroll)
        .children(lines.map((line) => this.lineView(t, line, now))));
  }
}
