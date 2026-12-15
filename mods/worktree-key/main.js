import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { props, run, theme, spaces, panes, exec, home, openOverlay, closeOverlay } from "herdr";

// Key target (mod.open:worktree-key): reopens itself as a dialog over the
// focused pane's repo. Type a branch: a checkout that matches is opened, and a
// name no checkout has is made by `handoff`, so it lands in <repo>/.worktrees/.
// This computer only: a space on another machine gets Herdr's own Open dialog.
// place, spaceOf and checkouts follow Herdr's `worktree` mod; mods cannot share code.

// Where a space is now: its first terminal's live folder, else where it was made.
function place(s, all) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return all.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder || null;
}
// The space showing a checkout: the deepest checkout its first terminal is in.
function spaceOf(path, list) {
  const inside = (p, dir) => p === dir || p.startsWith(dir + "/");
  const all = panes();
  return spaces().find((s) => {
    if (s.machine) return false;
    const at = place(s, all);
    return at && inside(at, path) && !list.some((c) => c.path.length > path.length && inside(at, c.path));
  });
}
// `git worktree list --porcelain` as [{ path, branch }], the main checkout first.
function checkouts(porcelain) {
  return porcelain.split(/\n\n+/).flatMap((block) => {
    const lines = block.split("\n");
    const path = lines.find((l) => l.startsWith("worktree "))?.slice(9);
    if (!path || lines.some((l) => l === "bare" || l.startsWith("prunable"))) return [];
    return [{ path, branch: lines.find((l) => l.startsWith("branch refs/heads/"))?.slice(18) ?? null }];
  });
}
// The rows for what is typed: the checkout on exactly that branch first, then
// those whose branch contains it, then "new" unless a checkout has that branch.
function rows(list, text) {
  const f = text.trim();
  const exact = list.filter((c) => c.branch === f);
  const partial = list.filter((c) => c.branch !== f && (c.branch ?? "detached").toLowerCase().includes(f.toLowerCase()));
  return f && !exact.length ? [...partial, { create: f }] : [...exact, ...partial];
}

export default class WorktreeKey extends View {
  init(_props, cx) {
    const p = props() ?? {};
    if (!p.folder) {
      // The key's own 1x1 overlay: hand over to the dialog and go.
      const space = spaces().find((s) => s.active);
      const folder = panes().find((x) => x.focused)?.cwd ?? space?.folder;
      if (space?.machine && p.overlay) openOverlay({ mod: "worktree", kind: "dialog", width: 560, height: 480, props: { space: space.id, folder, action: "open" } });
      else if (folder && p.overlay) openOverlay({ mod: "worktree-key", kind: "dialog", width: 560, height: 420, props: { folder } });
      if (p.overlay) closeOverlay(p.overlay);
      return;
    }
    this.text = "";
    this.at = 0;
    this.error = "";
    this.input = InputState.new({ value: "", placeholder: "branch: open its worktree, or make one" });
    this.input.on("change", (_e, cx) => { this.text = this.input.value(); this.at = 0; this.error = ""; cx.notify(); });
    this.input.on("submit", (_e, cx) => this.pick(this.shown()[this.at], cx));
    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.spawn(async (cx) => {
      try {
        const r = await exec("git", ["worktree", "list", "--porcelain"], { cwd: p.folder });
        if (r.code === 0) this.list = checkouts(r.stdout ?? "");
        else this.error = (r.stderr || `${p.folder} is not in a git repository.`).trim();
      } catch (error) { this.error = String(error); }
      cx.notify();
      cx.timer.after(100, () => this.input.focus()); // the input mounts with the list
    });
  }

  shown() {
    return rows(this.list ?? [], this.text);
  }

  // Enter reaches here from the input and from the dialog itself: one press acts once.
  pick(row, cx) {
    if (!row || this.busy || this.done) return;
    if (!row.create) {
      this.done = true;
      const s = spaceOf(row.path, this.list);
      run(s ? "space.select" : "space.new", s ? { id: s.id } : { folder: row.path, tab: row.branch ?? "detached" }); // a named tab, not "1" in go-to
      return closeOverlay(props().overlay);
    }
    this.busy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      let r;
      try { r = await exec("handoff", ["-C", props().folder, row.create], { timeout: 600_000 }); }
      catch (error) { r = { code: -1, stderr: String(error) }; }
      if (r.code !== 0) {
        this.busy = false;
        this.error = (r.stderr || `handoff exited ${r.code}`).trim();
        return cx.notify();
      }
      // handoff opens the space in the background; a key press wants to be taken
      // there. The space list may trail the call, so look for up to 2 s.
      const path = (r.stdout ?? "").trim();
      let made;
      for (let i = 0; path && i < 20 && !(made = spaceOf(path, [{ path }])); i++) await new Promise((next) => cx.timer.after(100, next));
      if (made) run("space.select", { id: made.id });
      closeOverlay(props().overlay);
    });
  }

  key(e, cx) {
    const n = this.shown().length;
    if (e.key === "escape") return closeOverlay(props().overlay);
    if (e.key === "enter") this.pick(this.shown()[this.at], cx);
    else if ((e.key === "down" || e.key === "up") && n) this.at = (this.at + (e.key === "down" ? 1 : n - 1)) % n;
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  render() {
    if (!props()?.folder) return div();
    const t = theme();
    const shown = this.shown();
    const row = (c, i) =>
      h_flex()
        .id(`wt-${i}`)
        .flex_none()
        .h(30)
        .px(10)
        .gap(8)
        .items_center()
        .rounded(6)
        .cursor_pointer()
        .when(i === this.at, (el) => el.bg(t.selected))
        .on_click((_e, cx) => this.pick(c, cx))
        .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(c.create ?? c.branch ?? "detached"))
        .child(div().flex_none().text_size(11).text_color(c.create ? t.accent : t.dim).child(c.create ? "new worktree" : c.path.replace(home(), "~")));
    return v_flex()
      .id("worktree-key")
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .size_full()
      .p(16)
      .gap(10)
      .bg(t.popover)
      .text_size(13)
      .child(div().font_semibold().text_color(t.foreground).child("Worktree"))
      .when(Boolean(this.list), (el) =>
        el
          .child(Input.new(this.input).h(32).px(10).items_center().rounded(6).border(1).border_color(t.accent).bg(t.background).text_color(t.foreground))
          .child(v_flex().id("wt-list").flex_1().min_h(0).overflow_y_scroll().children(shown.map(row))),
      )
      .when(!this.list && !this.error, (el) => el.child(div().text_color(t.muted).child("\u2026")))
      .when(Boolean(this.error), (el) => el.child(div().text_color(t.blocked).child(this.error)))
      .when(!this.list, (el) => el.child(div().flex_1()))
      .child(h_flex().justify_end().text_size(11).text_color(t.dim).child(this.busy ? "working…" : "↑↓ choose · ↵ open or make · esc close"));
  }
}
