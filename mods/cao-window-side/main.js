// Changed by herdr-config from CAO v2.6.0 examples/herdr-app-cao-window: with block prop treeSessions (layout tree only), Schedules and Workflows buttons beside "+", the right sidebar's list polls and show/hide (as cao-window-tabs), and a click stamp on the selected CAO session; every click on a CAO session whose terminal has no pane peeks it, in every layout, through lib/ui.js focusTerminal (#31); (U12), with treeSessions, a 10 s health check stamping checkedAt in caowin.cao, the heading Sessions (unreachable), no retry note and dimmed rows while CAO is unreachable; (#47) a section `bar` (layout tree, right of sheet-tabs): a divider and the labelled Schedules and Workflows buttons, a press writing caowin.rside and a run mark caowin.barRun, and showing or hiding the panel and fetching the open list once itself while the Sessions block is not shown; the Sessions block's first panel sync keeps a panel opened by a bar press of this Herdr run; (#51) with treeSessions, the Sessions row highlighted is the focused agent's CAO session (followed on the tick, published to caowin.sessionsMark), never the stored selection; and (#48) the bar block ticking on the Sessions timer line and polling the open list itself while the Sessions block is not shown; (r2 U2) every copy reads nextCommand() and the bar copy alone acts on layout tree's keys: new (the "+"), schedules and workflows (the bar buttons, via barAct), next-top and prev-top (alt-n / alt-p over tree-side.tops, lib/tree.js topStep); (r2 U3) badges with two letters in the theme's fg or bg (sessionBadge(..., t)), and with treeSessions the highlighted Sessions row scrolled into view once per highlight change (ScrollHandle, newSessionsScroll, trackSessions, probe caowin.sessionsScroll); (r2 U5) with treeSessions the root clips instead of scrolling, so the Sessions list scrolls itself, and the probe gets the list's place {y, view, content} once the request has run (sessionsSettle). (#72) The "agents" section (the selected session's header lines, agent tree, pins, recap and flow link) is removed: no layout runs it since #68.
// The left sidebar of the CAO window: one mod, its layout blocks told apart by props().section. "sessions" is
// one line per session (lib/agents.js sessionLine) with the header "+" that opens the dialog; "bar" is the Schedules
// and Workflows buttons of layout tree. Every row is one line: a session's letter badge, a name that ends in an
// ellipsis when it does not fit, and at the right end the state mark; the
// state's words and the other facts are the row's tooltip, and an honesty label is never cut (each
// `truncate()` below says what it cuts). The rules live in
// lib/agents.js, lib/shell.js and lib/logic.js; this file watches Herdr's push data, fetches the per-terminal fallback for
// terminals without a cao.profile label, and the health probe, and draws. The Sessions copy runs `tick`.
//
// Every CAO call goes through callCao (lib/cao.js): exec on the CAO machine through herdr-core, never
// fetch. The mods share state through shared() keys under "caowin." (KEYS below).
//
// With props().treeSessions only (layout tree): the Schedules / Workflows buttons, the two list polls, the right
// sidebar's show / hide, and a click stamp `at`. Without it this mod writes nothing new. Never fetch; CAO calls
// only through callCao. All of it sits in the new methods below (treeButtons, syncLayout, pollFlows, pollWorkflows,
// publishList, clickStamp), each opening with `if (!this.treeSessions) return`.
// #31: a click on a terminal with no pane peeks it (terminal.peek) in every layout; focusTerminal (lib/ui.js) does it,
// so openRow is upstream's again.
// U12, with treeSessions only: /health every 10 s (healthMs), each answer from the server writes caowin.cao once with
// checkedAt (stampHealth, the only new write), and while CAO is unreachable the title reads `Sessions (unreachable)`
// (unreachableHead), the `CAO unreachable, retrying` note goes (treeNote) and the rows dim (unreachableDim). The same
// new-method rule: each opens with `if (!this.treeSessions) return`, so `cao` keeps 60 s and change-only writes.
// #47, section "bar" only (layout tree's cao-tree-bar block): render draws barView and returns. A press writes caowin.rside with rsideStep, as the Sessions header's buttons; the Sessions block's tick
// (syncLayout, 1 s) shows or hides the panel. A hidden block does not tick (probe R-07: left sidebar hidden, Schedules
// opened nothing), so while barSyncsLayout(layout()) says the Sessions block is not shown, the press itself sends
// layout.show or layout.hide, and fetches the list it opens once through pollFlows / pollWorkflows (review R-01; the
// bar runs those and publishList, this.listPolls): one block at a time does it (lib/tree.js barPress).
// Review R-02: caowin.rside is kept across a Herdr restart (shared.json), so a press also writes caowin.barRun = RUN,
// made once per module load (one Herdr run, shared by the copies), and syncLayout's first step keeps a panel whose
// record a press of this run opened (lib/tree.js barLayoutState); one left open from the last run is hidden.
// #48: the bar now polls. init starts the Sessions timer line for section "bar" too (no third timer), and tick hands
// the bar copy to tickBar, which polls the open list through pollFlows / pollWorkflows (their due and retry rules)
// only while lib/tree.js barPollList names it: the Sessions block not shown, a list open. One poller at a time.
// #51, with treeSessions only: the Sessions row highlighted is the focused agent's CAO session (highlightedSession,
// lib/tree.js focusedSessionName, tree-side's focus reader), none for a plain pane; tick's followFocus repaints when
// it moves and writes caowin.sessionsMark (the smoke probe) on change. The stored selection is only read, never
// written, so no reveal and no fold opens. Layout cao keeps the stored selection as the highlight.
// r2 U2: layout tree's keys arrive as `cao-window-side.<cmd>` at every shown copy (probe P-a); each copy drains its
// nextCommand() and only the bar copy acts (onCommand), so one press does one thing, sidebar shown or hidden.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { exec, hc, spaces, machines, terminals, focused, layout, run, theme, props, shared, setShared, checking, window, nextCommand } from "herdr";
import { callCao, seg, AUTH_MESSAGE } from "./cao.js";
import { createStore } from "./store.js";
import { shapeMark, sessionBadge, focusTerminal, hasPane, openDialog, dialogBusyNotice } from "./ui.js";
import { sessionLine, sessionSelection, sessionsHeader, foldSummary, badgeColors, badgeFill } from "./agents.js";
import { rsideStep, rsideLayoutStep, initialLayoutState, listView } from "./shell.js";
import { flowRows, publishedFlows, flowsPollDue } from "./flows.js";
import { workflowsPollDue, WORKFLOW_RUNS_LIMIT } from "./workflows-view.js";
import { sessionsButtons, barButtons, barPress, barLayoutState, barPollList, focusedSessionName, TREE_HEALTH_MS, healthStamp, treeSessionsHead, treeSessionsNote, topStep, TOPS_KEY, sessionsScroll, sessionsSettle, SESSIONS_SCROLL_KEY } from "./tree.js";
import {
  buildModel, holdModel, sharedCache, cacheKey, shownBlock, fallbackPlan, markPending, fallbackResult, prunePins, initialObs, observe, quietHint,
  filterSessions, navStep, applyOutcome, writesDisabled,
  headerNote, rememberFinishedSeen, seenWrite, seenVerify, SEEN_MODE_DEFAULT,
} from "./logic.js";

const KEYS = {
  selection: "caowin.selection", pins: "caowin.pins", seen: "caowin.seen", drafts: "caowin.drafts",
  filter: "caowin.filter", cache: "caowin.cache", cao: "caowin.cao",
  colors: "caowin.colors",                    // session name -> the colour name of its letter badge (Herdr's spaces rule, see badgeColors)
  rside: "caowin.rside",                      // the right sidebar's state
  flows: "caowin.flows",                      // the trimmed flow list this mod publishes in layout tree
  barRun: "caowin.barRun",                    // #47 R-02: the run mark (RUN) of the last bar press
  sessionsMark: "caowin.sessionsMark",        // #51: the session the Sessions block highlights in `tree`, or null; only the smoke run reads it
};
// #47 R-02: one mark per Herdr run. Module code runs once per source version and is shared by copies (Herdr's API
// guide), so the bar and Sessions copies see the same value, and a restart makes a new one.
const RUN = `${Date.now()}-${Math.random()}`;
// The layout block of each section (make-window.jq) and the size a fold returns to.
const BLOCKS = {
  sessions: { id: "cao-sessions", title: "Sessions", open: { weight: 1 } },
  bar: { id: "cao-tree-bar", title: "", open: { px: 210 } },   // #47: never folds; #48: ticks only to poll the open list (tickBar)
};
// treeSessions only: the keys cao-window-tabs keeps in `cao`, and the right sidebar's block.
const TREE_KEYS = {
  flowsView: "caowin.flowsView", workflowsView: "caowin.workflowsView",
  flowsStamp: "caowin.flowsStamp", workflowsStamp: "caowin.workflowsStamp",
};
const RSIDE_BLOCK = "cao-window-panel";
const TICK_MS = 1000;
const HEALTH_MS = 60_000;
const COLLAPSED_PX = 34;        // the header row: what a fold resizes the block to
const COLLAPSED_MAX_PX = 40;    // a block this short or shorter reads as folded
const listOf = (v) => (Array.isArray(v) ? v : []);

// The small text of a row that must be read whole (an honesty label, a note, an age): it does not shrink and
// does not wrap, so the name beside it is what gives way, and none of it is ever cut (cao-window-honesty-labels).
const whole = (text, color) => div().flex_none().whitespace_nowrap().text_size(10.5).text_color(color).child(text);

export default class CaoSide extends View {
  init(_initial, cx) {
    this.section = Object.hasOwn(BLOCKS, props()?.section) ? props().section : "sessions";
    this.store = createStore({ getShared: shared, setShared, local: localStorage });
    const saved = this.store.get(KEYS.cache);
    this.cache = saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};   // terminal id -> fallbackResult entry
    this.obs = initialObs(Date.now());              // quiet-worker observation
    this.seenState = { mode: SEEN_MODE_DEFAULT, pending: null };
    this.view = {};                                 // every callCao outcome, folded by applyOutcome
    this.lastHealth = 0;
    this.quiet = "";
    this.lastModel = null;                          // the last model that had sessions
    this.nav = { index: 0, active: false };
    this.items = [];
    this.height = null;
    this.width = null;   // the block's width as last drawn: the Sessions title is shortened to it (sessionsHeader)
    this.keys = cx.focus_handle();
    this.treeSessions = props()?.treeSessions === true;   // layout tree only: the U6 methods below run only with it
    this.listPolls = this.treeSessions || this.section === "bar";   // #47 R-01: the bar also runs pollFlows, pollWorkflows, publishList
    this.newSessionsScroll();                       // r2 U3: before the check's return, so a check render can attach it
    if (checking()) return;                         // a check renders once: no timers, no exec
    if (this.section === "sessions" || this.section === "bar") cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    this.watchCommands(cx);
  }

  // r2 U2 (D3): every tree copy (sessions, bar) drains its key commands (each shown copy gets each press, probe P-a);
  // only `bar` acts. The keys are bound in layout tree only, so `cao` copies get none.
  watchCommands(cx) {
    if (!this.listPolls) return;
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (this.section === "bar") this.onCommand(c, cx);
      }
    });
  }

  // r2 U2 (D4, D7): layout tree's keys, the same handlers as the buttons. new: the "+" (auth and open-dialog guards as
  // there); schedules / workflows: the bar's buttons; next-top / prev-top: alt-n / alt-p over tree-side's top-level
  // agents (lib/tree.js topStep), focusTerminal peeking one with no pane. Anything else is ignored.
  // shortcut: while the tree sidebar is hidden tree-side does not render, so the tops are the last ones it published
  // (filtered by live terminals()); an agent started since is not stepped to until the sidebar shows; upgrade if missed.
  onCommand(c, cx) {
    if (!this.listPolls) return;
    if (c === "new") this.newSession();
    else if (c === "schedules") this.barAct("flows", cx);
    else if (c === "workflows") this.barAct("workflows", cx);
    else if (c === "next-top" || c === "prev-top") {
      const f = focused();
      const live = listOf(terminals()).map((x) => x?.address);
      const r = topStep(shared(TOPS_KEY), f?.shown ?? f?.terminal ?? null, c === "next-top" ? 1 : -1, live);
      // An open peek (shown null, terminal the peeked one) stays over agent.focus (smoke run 2), so it is closed first.
      // shortcut: overlay.close with no id (an id of "layout" does not close the peek: smoke), so it closes the top
      // overlay; only when focused() reads as a peek; give it the peek's id if Herdr names one.
      if (r.kind === "focus" && f && f.shown == null && f.terminal && hasPane(r.terminal)) run("overlay.close", {});
      if (r.kind === "focus") focusTerminal(r.terminal);
    }
    cx.notify();
  }

  model() {
    const m = buildModel(terminals() ?? [], spaces(), props(), {
      cache: this.cache, drafts: listOf(this.store.get(KEYS.drafts)), pins: listOf(this.store.get(KEYS.pins)),
      local: this.store.get(KEYS.seen) ?? {},
    });
    // "loading" counts as connected: the machine is known, its layout is not read yet.
    const connected = machines().some((x) => x.name === m.machine && x.layout !== "unavailable");
    // A lost connection empties terminals(): keep the last non-empty list and draw it dimmed.
    const held = holdModel(this.lastModel, m, connected);
    if (m.sessions.length > 0) this.lastModel = m;
    return { ...held.model, dimmed: held.dimmed };
  }

  // Three things need time: the per-terminal fallback and health fetches, the pin prune, and the seen check.
  tick(cx) {
    if (this.tickBar(cx)) return;
    const m = this.model();
    const now = Date.now();
    this.obs = observe(this.obs, m.terms, now);
    const quiet = m.sessions.filter((s) => quietHint(s, this.obs, m.props?.quietMinutes ?? 10, now)).map((s) => s.name).join();
    if (quiet !== this.quiet) { this.quiet = quiet; cx.notify(); }
    const pruned = prunePins(m.pins, m.terms);
    if (pruned.changed) this.store.set(KEYS.pins, pruned.pins);
    this.watchSeen(m, now);
    this.syncCache(m);
    this.followFocus(cx, m);
    // treeSessions only (Q107 B): the panel sync and the list polls run whether or not this block is shown
    this.syncLayout();
    this.pollFlows(cx, m);
    this.pollWorkflows(cx, m);
    if (!shownBlock(layout(), BLOCKS[this.section].id)) return;     // a hidden block fetches nothing
    const ids = fallbackPlan(this.cache, m.terms, now);
    if (ids.length) {
      this.cache = markPending(this.cache, ids, now);
      for (const id of ids) this.fetchTerminal(cx, id, m);
    }
    if (now - this.lastHealth >= this.healthMs()) {
      this.lastHealth = now;
      this.fetchHealth(cx, m);
    }
  }

  cfg(m) { return { machine: m.machine, port: m.props?.caoPort }; }

  // GET /terminals/{id}, once per terminal without a cao.profile label (an older server, or a restored window).
  fetchTerminal(cx, id, m) {
    cx.spawn(async (cx) => {
      let outcome;
      try { outcome = await callCao(exec, this.cfg(m), { path: `/terminals/${seg(id)}`, maxTime: 4 }); }
      catch { outcome = { kind: "error", status: 0, detail: "unsafe terminal id" }; }
      this.report(outcome);
      this.syncCache(this.model(), { [id]: fallbackResult(this.cache, id, outcome, Date.now())[id] });
      cx.notify();
    });
  }

  // Merges what another copy published under the shared key into this copy's cache, prunes it to the terminals still listed and
  // publishes what the other mods use (sharedCache), only when that differs from what is stored. The stored value is read first and
  // is part of what is published, so this copy never overwrites an entry it does not hold. `fetched` holds the entries a finished
  // fetch added.
  syncCache(m, fetched = {}) {
    const stored = this.store.get(KEYS.cache);
    const next = sharedCache(this.cache, m.terms.map((x) => x.id), fetched, stored);
    this.cache = next.cache;
    if (cacheKey(next.published) === cacheKey(stored)) return;
    this.store.set(KEYS.cache, next.published);
  }

  // GET /health at start and every minute: the "CAO unreachable" note works when no fallback fetch runs.
  fetchHealth(cx, m) {
    cx.spawn(async (cx) => {
      this.report(await callCao(exec, this.cfg(m), { path: "/health", maxTime: 4 }));
      cx.notify();
    });
  }

  // Folds the outcome into the view and publishes auth and unreachable once per change, for every mod.
  report(outcome) {
    this.view = applyOutcome(this.view, outcome, Date.now());
    const next = { auth: this.view.auth === true, unreachable: this.view.unreachable === true };
    if (this.stampHealth(outcome, next)) return;   // U12: treeSessions wrote it with checkedAt
    const was = this.store.get(KEYS.cao);
    if (was?.auth !== next.auth || was?.unreachable !== next.unreachable) this.store.set(KEYS.cao, next);
  }

  // The focused talkable agent counts as seen while this window is active: it is remembered per window
  // and, in write mode, marked with `hc label` (verified by seenVerify; a failed or unseen write switches
  // to the per-window map for the rest of the run).
  watchSeen(m, now) {
    const f = focused()?.terminal;
    if (typeof f !== "string" || window().active !== true) return;
    const t = m.terms.find((x) => x.address === f || String(x.address).endsWith(`/${f}`));
    if (!t?.talkable) return;
    const local = rememberFinishedSeen(m.local, t);
    if (local !== m.local) this.store.set(KEYS.seen, local);
    const p = this.seenState.pending;
    if (p) {
      const live = m.terms.find((x) => x.id === p.id);
      this.seenState = seenVerify(this.seenState, live ? { id: live.id, seen: live.seen } : null, now);
      return;
    }
    const cmd = seenWrite(t, t.address, true, m.machine, this.seenState.mode);
    if (!cmd) return;
    this.seenState = { ...this.seenState, pending: { id: t.id, turn: t.turn, at: now } };
    const mine = this.seenState.pending;
    // A failure counts only for the write that failed: an older call returning after a newer write began must not end that one.
    const failed = () => { if (this.seenState.pending === mine) this.seenState = seenVerify(this.seenState, { failed: true }, Date.now()); };
    hc(cmd).then((r) => { if (r?.code !== 0) failed(); }, failed);
  }

  // The one writer of the selected session.
  selectSession(name) {
    this.store.set(KEYS.selection, { kind: "session", name, ...this.clickStamp() });
  }

  // ---------- treeSessions only (layout tree, U6): each method returns first without the prop ----------

  // The click stamp: a second click on the same session is a new event for tree-side's reveal (CT3).
  clickStamp() {
    if (!this.treeSessions) return {};
    return { at: Date.now() };
  }

  // cao-window-tabs' syncLayout: one rsideLayoutStep per call; the first of a run hides the panel and closes the record.
  syncLayout() {
    if (!this.treeSessions) return;
    this.layoutState = barLayoutState(this.layoutState ?? initialLayoutState(), this.store.get(KEYS.rside), this.store.get(KEYS.barRun), RUN);
    const tree = layout();
    const shown = tree !== null && typeof tree === "object" ? shownBlock(tree, RSIDE_BLOCK) !== null : undefined;
    const step = rsideLayoutStep(this.store.get(KEYS.rside), shown, this.layoutState);
    this.layoutState = step.state;
    if (JSON.stringify(step.rside) !== JSON.stringify(this.store.get(KEYS.rside))) this.store.set(KEYS.rside, step.rside);
    if (step.send === "show") run("layout.show", { id: RSIDE_BLOCK });
    else if (step.send === "hide") run("layout.hide", { id: RSIDE_BLOCK });
  }

  // Writes a shared key only when its value changed (cao-window-tabs' publish).
  publishList(key, value) {
    if (!this.listPolls) return;
    if (JSON.stringify(value) !== JSON.stringify(this.store.get(key))) this.store.set(key, value);
  }

  // cao-window-tabs' pollFlows: GET /flows every 30 s and after a write moved the stamp; publishes the list view and
  // the trimmed flow list.
  pollFlows(cx, m) {
    if (!this.listPolls) return;
    this.flowsPoll ??= { view: {}, at: null, busy: false, seen: this.store.get(TREE_KEYS.flowsStamp) };
    const p = this.flowsPoll;
    const stamp = this.store.get(TREE_KEYS.flowsStamp);
    if (!flowsPollDue({ shown: true, inFlight: p.busy, lastAt: p.at, stamp, seenStamp: p.seen }, Date.now())) return;
    Object.assign(p, { seen: stamp, at: Date.now(), busy: true });
    cx.spawn(async (cx2) => {
      try {
        const outcome = await callCao(exec, this.cfg(m), { path: "/flows", maxTime: 8 });
        p.view = applyOutcome(p.view, outcome, Date.now());
        if (outcome.kind === "ok") this.publishList(KEYS.flows, publishedFlows(flowRows(outcome.json)));
        this.publishList(TREE_KEYS.flowsView, listView("flows", p.view));
      } finally {
        p.busy = false;
        cx2.notify();
      }
    });
  }

  // cao-window-tabs' pollWorkflows: GET /workflows and its runs every 60 s (5 s while a run runs) and after a write.
  pollWorkflows(cx, m) {
    if (!this.listPolls) return;
    this.wfPoll ??= { view: {}, runs: {}, at: null, busy: false, seen: this.store.get(TREE_KEYS.workflowsStamp) };
    const p = this.wfPoll;
    const stamp = this.store.get(TREE_KEYS.workflowsStamp);
    if (!workflowsPollDue({ shown: true, inFlight: p.busy, lastAt: p.at, runs: p.runs.data, stamp, seenStamp: p.seen }, Date.now())) return;
    Object.assign(p, { seen: stamp, at: Date.now(), busy: true });
    cx.spawn(async (cx2) => {
      try {
        const cfg = this.cfg(m);
        const listed = await callCao(exec, cfg, { path: "/workflows", maxTime: 8 });
        p.view = applyOutcome(p.view, listed, Date.now());
        if (listed.kind !== "unreachable") {         // the runs read would only fail the same way
          const runs = await callCao(exec, cfg, { path: "/workflows/runs", query: { limit: WORKFLOW_RUNS_LIMIT }, maxTime: 8 });
          p.runs = applyOutcome(p.runs, runs, Date.now());
        }
        this.publishList(TREE_KEYS.workflowsView, listView("workflows", p.view, p.runs));
      } finally {
        p.busy = false;
        cx2.notify();
      }
    });
  }

  // The Sessions header's Schedules and Workflows buttons left of "+" (Q106 A): icons only, 22 px square like "+", the
  // word as tooltip and accessibility label, the selected fill while its list is open. A press acts as the `cao` top
  // bar's: sync, rsideStep {type: button}, sync. Without the prop: "+" alone, as upstream.
  treeButtons(t, plus) {
    if (!this.treeSessions) return plus;
    const button = (b) => h_flex().id(b.id).w(22).h(22).flex_none().items_center().justify_center().rounded(6)   // fixed: an icon-only control
      .bg(b.selected ? t.selected : t.surface).text_color(b.selected ? t.foreground : t.muted)
      .cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(b.tooltip).accessibility_label(b.tooltip)
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.syncLayout();
        this.store.set(KEYS.rside, rsideStep(this.store.get(KEYS.rside), { type: "button", list: b.list }));
        this.syncLayout();
        cx.notify();
      })
      .child(svg(b.icon).size(14).flex_none());
    return h_flex().id("cao-tree-buttons").flex_none().gap(6).items_center()
      .children(sessionsButtons(this.store.get(KEYS.rside)).map(button))
      .child(plus);
  }

  // ---------- release 1: #51 (treeSessions only) and #48 (the bar copy only); each returns first without its role ----------

  // #51 (FR1.1, FR1.3, FR1.6): the session whose Sessions row is highlighted. Layout cao: the stored selection, as given.
  // tree: the focused agent's CAO session, or null for a plain pane (no row), whatever the stored selection.
  highlightedSession(name, m) {
    if (!this.treeSessions) return name;
    return focusedSessionName(m.terms, focused());
  }

  // #51 (FR1.2, NFR2): on the Sessions tick, when the focused agent's session changed since the last check, repaint (the
  // highlight moves within 1 s, however the focus moved) and write it to caowin.sessionsMark once. Reads the selection
  // nowhere and writes it never (FR1.5).
  followFocus(cx, m) {
    if (!this.treeSessions) return;
    const name = focusedSessionName(m.terms, focused());
    if (name === this.markedSession) return;
    this.markedSession = name;
    if (this.store.get(KEYS.sessionsMark) !== name) this.store.set(KEYS.sessionsMark, name);
    cx.notify();
  }

  // ---------- r2 U3 (treeSessions only): the highlighted Sessions row comes into view ----------

  // D6 (W3 step 1): the Sessions list's scroll handle, made in init (Herdr: never in render), before the check's return.
  newSessionsScroll() {
    if (!this.treeSessions) return;
    this.sessionsHandle = ScrollHandle.new();
    this.scrolledTo = undefined;   // the name last scrolled to (lib/tree.js sessionsScroll); memory only
  }

  // r2 U5: render's root keeps upstream's scrollbar without treeSessions; with it the root clips, so the Sessions list's
  // flex_1 gets the block's height and scrolls itself. Inside a scrolling root it grew to all its rows (T17 2026-12-26:
  // view 0-1132 of 1132) and never scrolled; overflow_hidden() after overflow_y_scrollbar() still scrolled the root.
  rootScroll(root) {
    if (!this.treeSessions) return root.overflow_y_scrollbar();
    return root.overflow_hidden();
  }

  // D5-D7, D10 (W3 steps 3-6): only when the highlight moves to a listed row, scroll_to_item(index) once, after layout
  // (a visible row stays put), and write the probe caowin.sessionsScroll {name, index, n + 1}; never while checking().
  // A highlight unchanged, or a plain pane, asks for nothing, so a wheel scroll stays. No timer or poll of its own: the
  // highlight repaints on the 1 s tick (followFocus). Layout cao: the list as it is.
  trackSessions(list, sessions, m) {
    if (!this.treeSessions) return list;
    const highlighted = this.highlightedSession(sessionSelection(this.store.get(KEYS.selection))?.name, m);
    const r = sessionsScroll(this.scrolledTo, highlighted, sessions.map((s) => s.name));
    this.scrolledTo = r.last;
    if (Number.isInteger(r.scrollTo) && !checking()) {
      this.sessionsHandle.scroll_to_item(r.scrollTo);
      const n = this.store.get(SESSIONS_SCROLL_KEY)?.n;
      this.store.set(SESSIONS_SCROLL_KEY, { name: r.last, index: r.scrollTo, n: (Number.isInteger(n) ? n : 0) + 1 });
      this.scrollSettling = true;
    } else if (this.scrollSettling && !checking()) {
      // r2 U5: the place the request left, from the handle (the last frame's), until a later frame shows it again
      const h = this.sessionsHandle;
      const s = sessionsSettle(this.store.get(SESSIONS_SCROLL_KEY), h.offset(), h.viewport_size(), h.content_size());
      if (s.write) this.store.set(SESSIONS_SCROLL_KEY, s.write);
      this.scrollSettling = !s.settled;
    }
    return list.track_scroll(this.sessionsHandle);
  }

  // #48 (FR2.1-FR2.4): the bar copy's tick: polls the open list (pollFlows / pollWorkflows: their due and retry rules,
  // this copy's poll state) only while barPollList names it, so the Sessions block's tick and this one never both poll.
  // True for the bar copy (tick stops there), false for any other.
  tickBar(cx) {
    if (!this.listPolls) return false;
    if (this.section !== "bar") return false;
    const list = barPollList(this.store.get(KEYS.rside), layout());
    if (list === "flows") this.pollFlows(cx, this.model());
    else if (list === "workflows") this.pollWorkflows(cx, this.model());
    return true;
  }

  // ---------- treeSessions only (layout tree, U12): CAO failure states; each method returns first without the prop ----------

  // The /health period: 10 s in `tree` (Q73 A), so checkedAt stays fresh; upstream's 60 s without the prop.
  healthMs() {
    if (!this.treeSessions) return HEALTH_MS;
    return TREE_HEALTH_MS;
  }

  // An outcome from a call that reached the server writes caowin.cao once, with checkedAt (CT3); true when it wrote, so
  // report skips its change-only write. A refused call or the local `unsafe terminal id` error stamps nothing.
  stampHealth(outcome, next) {
    if (!this.treeSessions) return false;
    const checkedAt = healthStamp(outcome, Date.now());
    if (checkedAt === null) return false;
    this.store.set(KEYS.cao, { ...next, checkedAt });
    return true;
  }

  // Q144 A: the title reads `Sessions (unreachable)` while CAO is unreachable, folded or not; the tip and the rest stay.
  unreachableHead(head) {
    if (!this.treeSessions) return head;
    return { ...head, ...treeSessionsHead({ title: head.title, tip: head.tip, unreachable: this.store.get(KEYS.cao)?.unreachable === true }) };
  }

  // Q144 A: the heading says unreachable, so the `CAO unreachable, retrying` note goes; other notes stay.
  treeNote(note, m) {
    if (!this.treeSessions) return note;
    return treeSessionsNote({ note, connected: m.connected, unreachable: this.store.get(KEYS.cao)?.unreachable === true });
  }

  // Q144 A: the Sessions rows dim (as the machine-lost dim) while CAO is unreachable.
  unreachableDim() {
    if (!this.treeSessions) return false;
    return this.store.get(KEYS.cao)?.unreachable === true;
  }

  // A click or Enter on a session line: its first talkable agent gets the pane, and the session is selected.
  openRow(s) {
    const t = s.talkable[0] ?? s.terms[0];
    if (t) focusTerminal(t.address);
    this.selectSession(s.name);
  }

  // The header "+" opens the New session dialog, unless CAO wants auth (no write is tried).
  newSession() {
    if (writesDisabled(this.store.get(KEYS.cao))) return;
    openDialog({ kind: "new-session" });
  }

  clearFilter() {
    this.store.set(KEYS.filter, null);
  }

  // Enter on a row: a session line selects its session and focuses its agent, and an agent row focuses its
  // terminal (the selected session stays).
  openItem(item, m) {
    if (item.section === "sessions") {
      const s = m.sessions.find((x) => x.name === item.id);
      if (s) this.openRow(s);
    }
  }

  // ---------- fold: the block's height lives in the layout, which Herdr saves ----------

  isFolded(section) {
    const px = shownBlock(layout(), BLOCKS[section].id)?.size?.px;
    return typeof px === "number" && px <= COLLAPSED_MAX_PX;
  }

  setFold(section, folded) {
    if (this.isFolded(section) === folded) return;
    const block = BLOCKS[section];
    const key = `caowin.fold.${section}`;
    if (folded) {
      if (!block.open.weight && this.height > COLLAPSED_MAX_PX) this.store.setLocal(key, Math.round(this.height));
      run("layout.resize", { id: block.id, px: COLLAPSED_PX });
      return;
    }
    const saved = Number(this.store.getLocal(key));
    run("layout.resize", { id: block.id, ...(block.open.weight ? block.open : { px: saved > COLLAPSED_MAX_PX ? saved : block.open.px }) });
  }

  onKey(e, cx) {
    const m = e.modifiers ?? {};
    if (m.control || m.alt || m.platform || m.function) return;
    const index = Math.min(this.nav.index, Math.max(this.items.length - 1, 0));
    const step = navStep({ items: this.items, index, folded: { [this.section]: this.isFolded(this.section) } }, String(e.key ?? "").toLowerCase());
    this.nav = { index: step.index, active: true };
    const a = step.action;
    const item = a && this.items[step.index];
    if (a?.type === "fold") this.setFold(a.section, a.folded);
    else if (a?.type === "open" && item) this.openItem(item, this.model());
    cx.notify();
  }

  // ---------- drawing ----------

  // The title, its tooltip and the folded summary of this block's header, and whether it carries the filter's clear control.
  // Sessions: `Sessions` (or `Sessions M of S . filter: <name>` while a filter is on, shortened by sessionsHeader to what fits
  // the block's width, the whole text in the tooltip) and its count when folded;
  headParts(m, folded) {
    const filter = this.store.get(KEYS.filter) ?? null;
    const head = sessionsHeader(m.sessions, filterSessions(m.sessions, filter, m.replied), filter, this.width);
    return this.unreachableHead(folded ? { title: "Sessions", tip: "Sessions", summary: foldSummary("sessions", m.sessions), clearable: false } : { title: head.text, tip: head.full, summary: "", clearable: head.clearable });
  }

  headerView(t, m, folded) {
    const cao = this.store.get(KEYS.cao);
    const off = writesDisabled(cao, this.view);
    const head = this.headParts(m, folded);
    const plus = h_flex().id(`cao-plus-${this.section}`).w(22).h(22).flex_none().items_center().justify_center().rounded(6)   // fixed: a control with one character
      .bg(t.surface).text_color(off ? t.dim : t.foreground).when(off, (e) => e.opacity(0.5))
      .when(!off, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { cx.stop_propagation(); this.newSession(); cx.notify(); }))
      .child("+");
    return h_flex().id(`cao-head-${this.section}`).min_h(COLLAPSED_PX - 1).flex_none().px(12).py(4).gap(6).items_center()
      .cursor_pointer().on_click((_e, cx) => { this.setFold(this.section, !folded); cx.notify(); })
      .child(div().w(12).flex_none().text_color(t.dim).child(folded ? "\u25b8" : "\u25be"))   // fixed: the fold arrow
      .child(div().id(`cao-title-${this.section}`).min_w(0).truncate().text_size(11.5).font_medium().text_color(t.dim).tooltip(head.tip).child(head.title))   // truncates: the title with the session's name; the tooltip has it whole
      .child(div().id(`cao-summary-${this.section}`).flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).tooltip(head.summary).child(head.summary))   // truncates: the folded summary, a session's name; the tooltip has it whole
      .when(head.clearable, (e) => e.child(h_flex().id("cao-clear-filter-head").px(7).py(2).flex_none().items_center().rounded(4).bg(t.surface)   // px and py 1 px more than the old outline took
        .text_size(11).text_color(t.foreground).cursor_pointer().hover((st) => st.bg(t.hover))
        .on_click((_e, cx) => { cx.stop_propagation(); this.clearFilter(); cx.notify(); })
        .child("clear")))
      .child(this.treeButtons(t, plus));
  }

  // The lines under the header: what is wrong, in the words of lib/logic.js and lib/cao.js.
  noticeLines(t, m) {
    const cao = this.store.get(KEYS.cao);
    const note = this.treeNote(headerNote({ connected: m.connected, unreachable: cao?.unreachable === true }), m);
    return [cao?.auth === true ? AUTH_MESSAGE : null, note, this.store.notice(), dialogBusyNotice()].filter(Boolean)
      .map((line) => div().flex_none().px(12).pb(4).text_size(11).text_color(t.blocked).child(line));
  }

  // The colour name of every session's badge: Herdr's spaces rule (badgeColors, lib/agents.js) over all the sessions, not only the ones
  // the filter lists, kept under KEYS.colors and written when it changes, as Herdr's spaces mod does in its render.
  badgeColours(m) {
    const next = badgeColors(this.store.get(KEYS.colors), m.sessions.map((s) => s.name));
    if (next.changed) this.store.set(KEYS.colors, next.colors);
    return next.colors;
  }

  // One line per session. A filter that matches nothing leaves a line that clears it.
  sessionsBody(t, m) {
    const now = Date.now();
    const colors = this.badgeColours(m);
    const filter = this.store.get(KEYS.filter) ?? null;
    const sessions = filterSessions(m.sessions, filter, m.replied);
    const list = v_flex().id("cao-sessions-list").flex_1().min_h(0).overflow_y_scrollbar().p(6).gap(2)
      .when(m.dimmed || this.unreachableDim(), (e) => e.opacity(0.5))
      .children(sessions.map((s) => this.sessionLineView(s, m, t, now, colors)))
      .when(sessions.length === 0 && filter === null, (e) => e.child(div().px(16).py(20).text_size(12).text_center().text_color(t.dim).child("No CAO sessions")))
      // A count that falls to zero leaves the status bar, so the filter must be clearable here too.
      .when(sessions.length === 0 && filter !== null, (e) => e.child(h_flex().id("cao-clear-filter").px(16).py(20).justify_center()
        .text_size(12).text_color(t.dim).cursor_pointer().on_click(() => this.clearFilter())
        .child("No session matches this filter. Click to clear it.")));
    return this.trackSessions(list, sessions, m);   // r2 U3: layout tree only; cao gets the list as it is
  }

  // One session as one line, styled like a row of Herdr's spaces list: its letter badge, its name, the "draft" tag, the
  // "stuck?" hint with its label, and at the right end the status shape of the first talkable agent, with an extra mark before it when the
  // session needs you or has a reply the shape does not show (a shape and a colour, no word). The name gives way to the rest;
  // the words of the state are the tooltip.
  sessionLineView(s, m, t, now, colors) {
    const quiet = quietHint(s, this.obs, m.props?.quietMinutes ?? 10, now);
    const line = sessionLine(s, { replied: m.replied, quiet, colors });
    const index = this.items.length;
    this.items.push({ kind: "row", section: "sessions", id: s.name, worker: false });
    const selected = this.highlightedSession(sessionSelection(this.store.get(KEYS.selection))?.name, m) === s.name;
    return h_flex().id(`cao-s-${s.name}`).py(5).px(8).gap(9).items_center().rounded(6)
      .when(selected, (e) => e.bg(t.selected)).when(!selected && this.nav.active && this.nav.index === index, (e) => e.bg(t.hover))
      .cursor_pointer().hover((st) => st.bg(t.hover)).tooltip(line.tip)
      .on_click(() => { this.nav = { index, active: false }; this.openRow(s); })
      .child(sessionBadge(line.badge, badgeFill(line.badge.color, t), t))
      .child(div().flex_1().min_w(0).truncate().child(line.name))   // truncates: the session's name; the tooltip has it whole
      .when(line.draft, (e) => e.child(whole("draft", t.muted)))
      .when(line.hint !== null, (e) => e.child(h_flex().id(`cao-stuck-${s.name}`).flex_none().gap(4).items_center().cursor_pointer()
        .on_click((_e, cx) => { cx.stop_propagation(); this.selectSession(s.name); cx.notify(); })
        .child(whole(line.hint.text, t.ansi1)).child(whole(line.hint.label, t.dim))))
      .when(line.extra !== null, (e) => e.child(shapeMark(line.extra, t)))
      .when(line.shape !== null, (e) => e.child(shapeMark(line.shape, t)));
  }

  // #47 (FR3.2, FR3.3, FR3.5): the `bar` section: a 1 px divider, then Schedules and Workflows drawn as cao-window-tabs'
  // barButton (icon 14, word 12, the selected fill while its list is open, the hover fill). Review R-04: placed as
  // sheet-tabs' Files and Changes beside it (a 35 px strip at the bottom of the row, buttons 28 px high, centred), so
  // both pairs share height and baseline. Empty space drags the window (the block's window_drag); a button stops the
  // press. A press writes caowin.rside and the run mark (R-02); while the Sessions block is not shown (R-07) it also
  // shows or hides the panel and fetches the list it opens (R-01, lib/tree.js barPress).
  // shortcut: one send per press, no resend or adopt as rsideLayoutStep; upgrade if a press is seen lost while hidden.
  // While the Sessions block is hidden, the press fetches the list it opens at once and tickBar (#48) keeps it fresh;
  // a failure publishes this copy's view (the same note, no rows it never fetched).
  barView(t) {
    const button = (b) => h_flex().id(b.id).h(28).px(8).gap(5).flex_none().items_center().rounded(6)   // fixed: sheet-tabs' panelButton height; one short word and an icon
      .bg(b.selected ? t.selected : t.chrome).text_size(12).text_color(b.selected ? t.foreground : t.muted)
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        this.barAct(b.list, cx);
        cx.notify();
      })
      .child(svg(b.icon).size(14).flex_none())
      .child(div().pb(2).child(b.label));   // fixed: centred with 2 px below, the 12 px word sits 1 px higher, on sheet-tabs' 12.5 px baseline (R-04)
    return h_flex().id("cao-tree-bar").size_full().px(8).items_end().bg(t.chrome)
      .child(h_flex().id("cao-tree-bar-strip").h(35).flex_1().gap(4).items_center()   // fixed: sheet-tabs' TAB_HEIGHT strip, so the buttons line up with Files and Changes
        .child(div().id("cao-tree-bar-divider").w(1).h(16).flex_none().mx(4).bg(t.border))   // fixed: a 1 px rule left of the buttons, no text
        .children(barButtons(this.store.get(KEYS.rside)).map(button)));
  }

  // A bar button's press (r2 U2: moved out of barView so ctrl-shift-h / ctrl-shift-u run the same code).
  barAct(list, cx) {
    if (!this.listPolls) return;
    const p = barPress(this.store.get(KEYS.rside), list, layout());
    this.store.set(KEYS.barRun, RUN);
    this.store.set(KEYS.rside, p.rside);
    if (p.send) run(`layout.${p.send}`, { id: RSIDE_BLOCK });
    if (p.fetch === "flows") this.pollFlows(cx, this.model());
    else if (p.fetch === "workflows") this.pollWorkflows(cx, this.model());
  }

  render(cx) {
    const t = theme();
    if (this.section === "bar") return this.barView(t);
    const m = this.model();
    const folded = this.isFolded(this.section);
    this.items = [{ kind: "header", section: this.section }];
    const root = this.rootScroll(v_flex().id(`cao-side-${this.section}`).size_full().min_h(0)).bg(t.chrome)
      .border_t(1).border_color(t.border).text_color(t.foreground).text_size(13)
      .track_focus(this.keys).on_key_down((e, cx) => this.onKey(e, cx)).on_click(() => this.keys.focus())
      .on_size_change((size, cx) => {
        const width = size?.width ?? null;
        this.height = size?.height ?? null;
        if (width !== this.width) { this.width = width; cx?.notify(); }   // the title follows a drag of the sidebar's edge
      })
      .child(this.headerView(t, m, folded));
    if (folded) return root;
    const body = this.sessionsBody(t, m);
    return root.children(this.noticeLines(t, m)).when(Boolean(body), (e) => e.child(body));
  }
}
