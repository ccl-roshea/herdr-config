import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, theme, spaces, panes, exec, home, notify, openOverlay, closeOverlay } from "herdr";

// Key target (mod.open:teardown-key): reopens itself as a dialog over the
// focused pane's checkout and runs `teardown` on it: its claudes get /exit,
// then its space, checkout and branch go. A refusal shows teardown's stderr.
// Uncommitted changes ask once; Enter reruns with --discard, which drops them
// and still refuses an unmerged branch. Never --force.
// This computer only: teardown cannot reach another machine's checkout.

export default class TeardownKey extends View {
  init(_props, cx) {
    const p = props() ?? {};
    if (!p.folder) {
      // The key's own 1x1 overlay: hand over to the dialog and go.
      const space = spaces().find((s) => s.active);
      const folder = panes().find((x) => x.focused)?.cwd ?? space?.folder;
      if (!folder) notify({ title: "Teardown", body: "No checkout: the focused pane has no folder.", level: "error" });
      else if (p.overlay) openOverlay({ mod: "teardown-key", kind: "dialog", width: 480, height: 200, props: { folder, machine: space?.machine ?? null } });
      if (p.overlay) closeOverlay(p.overlay);
      return;
    }
    this.busy = false;
    this.handle = cx.focus_handle();
    this.handle.focus();
    if (p.machine) this.error = "Teardown works on this computer only.";
    else this.go(false, cx);
  }

  go(discard, cx) {
    this.busy = true;
    this.dirty = false;
    this.error = "";
    cx.notify();
    cx.spawn(async (cx) => {
      let r;
      try { r = await exec("teardown", ["-C", props().folder, ...(discard ? ["--discard"] : [])], { timeout: 600_000 }); }
      catch (error) { r = { code: -1, stderr: String(error) }; }
      this.busy = false;
      if (r.code === 0) return closeOverlay(props().overlay);
      this.error = (r.stderr || `teardown exited ${r.code}`).trim().replace(/^teardown: /, "");
      // Changes found before any step (3) or left by the agents' exit hooks (6): offer --discard.
      this.dirty = (r.code === 3 && /uncommitted changes/.test(this.error)) || (r.code === 6 && /left changes/.test(this.error));
      cx.notify();
    });
  }

  key(e, cx) {
    if (this.busy) return; // teardown cannot be cancelled: its result must be seen
    if (e.key === "escape") closeOverlay(props().overlay);
    else if (e.key === "enter" && this.dirty && !this.busy) this.go(true, cx);
    else return;
    cx.stop_propagation();
  }

  render() {
    if (!props()?.folder) return div();
    const t = theme();
    const hint = this.busy ? "working…" : this.dirty ? "↵ tear down, losing them · esc cancel" : "esc close";
    return v_flex()
      .id("teardown-key")
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .size_full()
      .p(16)
      .gap(10)
      .bg(t.popover)
      .text_size(13)
      .child(div().font_semibold().text_color(t.foreground).child("Teardown"))
      .child(div().text_size(11).text_color(t.dim).truncate().child(props().folder.replace(home(), "~")))
      .when(this.busy, (el) => el.child(div().text_color(t.muted).child("Exiting agents, closing the space, removing the checkout and branch…")))
      .when(Boolean(this.error), (el) => el.child(div().text_color(t.blocked).child(this.error)))
      .child(div().flex_1())
      .child(h_flex().justify_end().text_size(11).text_color(t.dim).child(hint));
  }
}
