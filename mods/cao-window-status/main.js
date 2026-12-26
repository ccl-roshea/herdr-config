// Changed by herdr-config from CAO v2.6.0 examples/herdr-app-cao-window: no setWindowTitle call (the main window's title stays the operator's); (r2 U5) nextCommand() takes layout tree's and cao's keys last-pane (Alt + backtick: lib/tree.js lastPaneStep, overlay.close in a peek, then pane.focus; nothing while the New session dialog's lease is live) and to-focus (ctrl-shift-m in tree: the shown layout into shared focus.from, then layout.switch focus), and render records the focused pane in shared lastpane.list (lib/tree.js lastPaneRecord).
// The status bar: "cao, S sessions, A asking, R replied, W working" (middle dots between the parts) from Herdr's
// push data (no HTTP). Each count is a button with a resting faint fill, a hover and, for the filter that is on, a
// highlight; asking, replied and working filter the Sessions block, and the sessions part clears the filter. A
// "?" button ends the bar and opens the status bar help in the dialog. The Dock badge with the asking count lives
// here, not in the toast mod, so it works with or without a toast mod. "CAO unreachable" comes from the Sessions
// block's health probe (shared "caowin.cao"); the counts keep updating without it.
//
// This mod also deletes the Draft with AI author sessions a closed dialog left behind: the dialog's own copy
// dies with it, and this mod is always drawn. It reads the records in `caowin.authors` and the dialog's lease,
// and asks lib/shell.js which names to delete; it writes no lease and clears nothing at start, because a dead
// lease record is harmless.
//
// r2 U5 (#61, #62): the bar is the one copy always shown in tree (left sidebar hidden too) and cao, so it records the
// last panes and takes their keys there: render runs again on every focus change and puts the focused pane first in
// shared lastpane.list, writing only when the list changes (no timer, no render loop); focus-status does the same in
// focus. It never drops a gone pane from the list; the key skips it.
import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { exec, machines, spaces, terminals, focused, run, theme, props, shared, setShared, setBadge, checking, nextCommand } from "herdr";
import { callCao } from "./cao.js";
import { createStore } from "./store.js";
import { openDialog, dialogBusyNotice } from "./ui.js";
import { draftCall } from "./draft-view.js";
import { buildModel, holdModel, statusCounts, seenState, nextFilter } from "./logic.js";
import { statusParts, authorDeletes, afterDelete, deleteStarted, deleteEnded, dialogLive } from "./shell.js";
import { lastPaneRecord, lastPaneStep, LASTPANE_KEY } from "./tree.js";

const KEYS = { filter: "caowin.filter", cao: "caowin.cao", authors: "caowin.authors", drafts: "caowin.drafts", dialog: "caowin.dialog" };
const listOf = (v) => (Array.isArray(v) ? v : []);

export default class CaoStatus extends View {
  init(_initial, cx) {
    this.store = createStore({ getShared: shared, setShared, local: localStorage });
    this.lastModel = null;                          // the last model that had sessions
    this.badge = undefined;                         // the last text given to setBadge; it does not outlive the app
    this.machine = undefined;                       // the CAO machine of the last model, for the delete calls
    this.inFlight = [];                             // the names this mod has a DELETE out for (in memory only)
    if (checking()) return;                         // a check renders once: no timers, no badge, no title, no exec
    this.syncBadge();
    cx.timer.every(1000, () => { this.syncBadge(); this.cleanAuthors(); });
    this.watchCommands(cx);
  }

  // r2 U5: layout tree's and cao's keys. last-pane (Alt + backtick, FR3.3, FR3.4): pane.focus on the newest live pane
  // in the list that is not the focused one (Revision 1, lib/tree.js lastPaneStep: in a peek, overlay.close first and
  // then the pane it was opened from; the New session dialog open, by its lease: nothing); none: nothing.
  // to-focus (ctrl-shift-m in tree, FR2.1): the shown layout into shared focus.from, which focus-status takes when
  // focus opens, then focus. Anything else is ignored.
  watchCommands(cx) {
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "last-pane") {
          const live = listOf(terminals()).map((t) => t?.address);
          const step = lastPaneStep(focused(), shared(LASTPANE_KEY), live, dialogLive(this.store.get(KEYS.dialog), Date.now()));
          // overlay.close with no id, as cao-window-side next-top does (an id of "layout" does not close the peek)
          if (step.kind === "focus" && step.closePeek) run("overlay.close", {});
          if (step.kind === "focus") run("pane.focus", { terminal: step.terminal });
        } else if (c === "to-focus") {
          setShared("focus.from", shared("layout") ?? null);
          run("layout.switch", { name: "focus" });
        }
        cx.notify();
      }
    });
  }

  // r2 U5 (FR3.2): called from render, which runs again on every focus change. A focus with no pane (a peek) records
  // nothing; the list is written only when it changes, so the render that write causes ends here.
  recordFocus() {
    if (checking()) return;
    const f = focused();
    const next = lastPaneRecord(shared(LASTPANE_KEY), f?.pane ? f.terminal : null);
    if (next !== null) setShared(LASTPANE_KEY, next);
  }

  // The model and the counts of the CAO terminals; the fallback answers come from the Sessions block's copy.
  counts() {
    const saved = shared("caowin.cache");
    const m = buildModel(terminals() ?? [], spaces(), props(), {
      cache: saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {},
      drafts: listOf(shared("caowin.drafts")), pins: listOf(shared("caowin.pins")), local: shared("caowin.seen") ?? {},
    });
    this.machine = m.machine;
    // A lost connection empties terminals(): keep counting the last non-empty model, and keep the badge.
    const connected = machines().some((x) => x.name === m.machine && x.layout !== "unavailable");
    const { model } = holdModel(this.lastModel, m, connected);
    if (m.sessions.length > 0) this.lastModel = m;
    return statusCounts(model.sessions, model.replied, (t) => seenState(t, model.local) === "unknown");
  }

  syncBadge() {
    const asking = this.counts().asking;
    const text = asking > 0 ? String(asking) : null;
    if (text === this.badge) return;
    this.badge = text;
    setBadge(text);
  }

  cfg() { return { machine: this.machine, port: props()?.caoPort }; }

  // ---------- author sessions a closed dialog left behind ----------

  // Once a second: the recorded author sessions whose dialog is no longer live, not already being deleted.
  cleanAuthors() {
    const authors = listOf(this.store.get(KEYS.authors));
    if (authors.length === 0) return;
    for (const name of authorDeletes(authors, this.store.get(KEYS.dialog), Date.now(), this.inFlight)) this.deleteAuthor(name);
  }

  // DELETE /sessions/<name>. The name is in the in-flight list from before the request is sent until its answer
  // arrives, whatever the answer is; the answer is recorded (a 2xx or a 404 is a success, anything else a try).
  async deleteAuthor(name) {
    this.inFlight = deleteStarted(this.inFlight, name);
    let ok = false;
    try {
      // draftCall refuses a name that is not an author session of this window, so no other session is deleted from here.
      const outcome = await callCao(exec, this.cfg(), draftCall({ type: "delete", sessionName: name }));
      ok = outcome.kind === "ok" || (outcome.kind === "error" && outcome.status === 404);
    } catch {
      ok = false;
    }
    this.inFlight = deleteEnded(this.inFlight, name);
    const next = afterDelete(listOf(this.store.get(KEYS.authors)), listOf(this.store.get(KEYS.drafts)), name, ok, Date.now());
    this.store.set(KEYS.authors, next.authors);
    this.store.set(KEYS.drafts, next.drafts);
  }

  // ---------- drawing ----------

  // One part of the bar. A count is a button: a resting faint fill, a hover, and the highlight of the filter that is on.
  partView(t, part) {
    const cell = h_flex().id(`cao-bar-${part.id}`).h(20).px(6).items_center().rounded(4).text_color(t.muted);   // fixed: one line of a 28 px status bar
    if (!part.button) return cell.when(part.id === "unreachable", (e) => e.text_color(t.blocked)).child(part.text);
    return cell.px(7).bg(part.resting ? t.surface : t.chrome)   // px 7: the 1 px the old outline took
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .when(part.active, (e) => e.bg(t.selected).text_color(t.foreground))
      .on_click(() => this.store.set(KEYS.filter, part.action === "filter" ? nextFilter(this.store.get(KEYS.filter) ?? null, part.filter) : null))
      .child(part.text);
  }

  render() {
    this.recordFocus();
    const t = theme();
    const parts = statusParts(this.counts(), this.store.get(KEYS.filter) ?? null, { unreachable: this.store.get(KEYS.cao)?.unreachable === true });
    return h_flex().id("cao-status").size_full().px(8).gap(2).items_center().bg(t.chrome).border_t(1).border_color(t.border)
      .text_size(12).children(parts.map((part) => this.partView(t, part)))
      .when(dialogBusyNotice() !== null, (e) => e.child(h_flex().id("cao-bar-busy").h(20).px(6).items_center().text_color(t.blocked).child(dialogBusyNotice())))   // fixed: one line of a 28 px status bar
      .child(div().flex_1())
      .child(h_flex().id("cao-bar-help").w(20).h(20).flex_none().items_center().justify_center().rounded(4).bg(t.surface)   // fixed: a control with one character
        .text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { openDialog({ kind: "bar-help" }); cx.notify(); })
        .child("?"));
  }
}
