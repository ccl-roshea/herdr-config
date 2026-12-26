// Changed by herdr-config from cfg f402c08: (r2 U5) the keys of layout focus (last-pane, back), the focus.from record taken in init, and the focused pane recorded in shared lastpane.list from render.
import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, theme, run, terminals, focused, shared, setShared, checking, nextCommand } from "herdr";

// Status line for the focus layout: space, its tabs (active one underlined in accent, click to select), branch.
// r2 U5 (#61, #62): the one copy of ours in focus. init takes shared focus.from (the layout ctrl-shift-m came from,
// written by cao-window-status in tree) into memory and clears it at once, so it never goes stale; back (ctrl-shift-m)
// goes there, else main. render records the focused pane first in shared lastpane.list, written only when it changes
// (no timer); last-pane (Alt + backtick) focuses the newest live pane in it that is not the focused one (in a peek:
// overlay.close, then the pane it was opened from; the New session dialog open: nothing). Never drops a gone pane.
export default class FocusStatus extends View {
  init(_initial, cx) {
    this.from = null;
    if (checking()) return;
    this.from = shared("focus.from") ?? null;
    setShared("focus.from", null);
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "back") run("layout.switch", { name: this.from ?? "main" });
        else if (c === "last-pane") {
          const live = (terminals() ?? []).map((t) => t?.address);
          // shortcut: lib/shell.js dialogLive without its clock-set-back check (no lib/ here), copy it if that case shows up
          const lease = shared("caowin.dialog");
          const step = fsLastPaneStep(focused(), shared("lastpane.list"), live, Number.isFinite(lease?.until) && Date.now() < lease.until);
          // overlay.close with no id, as cao-window-side next-top does (an id of "layout" does not close the peek)
          if (step.kind === "focus" && step.closePeek) run("overlay.close", {});
          if (step.kind === "focus") run("pane.focus", { terminal: step.terminal });
        }
        cx.notify();
      }
    });
  }

  // Called from render, which runs again on every focus change; a focus with no pane (a peek) records nothing.
  recordFocus() {
    if (checking()) return;
    const f = focused();
    const next = fsLastPaneRecord(shared("lastpane.list"), f?.pane ? f.terminal : null);
    if (next !== null) setShared("lastpane.list", next);
  }

  render() {
    this.recordFocus();
    const t = theme();
    const space = spaces().find(s => s.active);
    const tabs = (space?.tabs ?? []).filter(c => !c.settled || c.active);
    const tab = c => h_flex().id(`tab-${c.id}`).px(8).h_full().items_center().border_b(2)
      .border_color(c.active ? t.accent : "#00000000")
      .text_color(c.active ? t.foreground : c.status === "blocked" ? t.blocked : t.dim).hover(s => s.text_color(t.foreground))
      .on_click(() => run("tab.select", { id: c.id }))
      .child(`${c.index} ${c.name}${c.zoomed ? " ⤢" : ""}`);
    return h_flex().size_full().px(6).gap(2).items_center().bg(t.chrome).text_size(13).text_color(t.muted)
      .child(div().px(7).font_semibold().text_color(t.accent).child(space?.name ?? ""))
      .children(tabs.map(tab))
      .child(div().flex_1())
      .when(Boolean(space?.branch), el => el.child(div().px(7).text_color(t.dim).child(space.branch)));
  }
}

// A copy of lib/tree.js lastPaneRecord, lastPaneTarget and lastPaneStep (this mod ships from source, with no lib/), named fs... so no
// name is also a lib/ name (lib/names.test.mjs); keep the two the same text: scripts/test/tree.test.mjs compares them.
// FR3.2, FR3.4: list: the stored list; current: the focused terminal, or none (a dialog, no pane). -> the list to write
// (current first, its older place dropped, at most 5), or null when nothing changes. Gone panes are kept: terminals()
// can be empty or incomplete for a moment, so only lastPaneTarget skips them.
function fsLastPaneRecord(list, current) {
  if (typeof current !== "string" || current === "") return null;
  const old = Array.isArray(list) ? list : [];
  if (old[0] === current) return null;
  return [current, ...old.filter((t) => t !== current)].slice(0, 5); // the last 5 panes (packet Q1 A)
}

// FR3.3, FR3.4 (Revision 1): the first terminal in list that is in alive (terminals() addresses) and is not current
// (the focused pane as the recorder reads it, or none), or null. With a pane in focus that is the one before it; in a
// peek, which records nothing, it is the pane the peek was opened from.
function fsLastPaneTarget(list, alive, current) {
  const live = new Set(Array.isArray(alive) ? alive : []);
  return (Array.isArray(list) ? list : []).find((t) => t !== current && live.has(t)) ?? null;
}

// FR3.3 (Revision 1, packet herdr-config-r2x-cg-peek A): what Alt + backtick does. f: focused(); dialogOpen: the New
// session dialog's lease is live (focused() still shows the pane under that dialog, smoke probe). -> {kind: "none"}
// (the dialog is open, or no live target: a peek stays open), or {kind: "focus", terminal, closePeek}: closePeek in a
// peek (a terminal, no pane), where pane.focus alone leaves the peek over the pane (smoke probe), so overlay.close first.
function fsLastPaneStep(f, list, alive, dialogOpen) {
  if (dialogOpen) return { kind: "none" };
  const terminal = fsLastPaneTarget(list, alive, f?.pane ? f.terminal : null);
  if (terminal === null) return { kind: "none" };
  return { kind: "focus", terminal, closePeek: !f?.pane && Boolean(f?.terminal) };
}
