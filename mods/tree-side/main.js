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
// It never runs hc or fetch, writes a file, or writes a caowin.* key. Its props (machine, caoPort) are for U5.
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, terminals, run, theme, setShared, setAgentOrder, exec, checking, window, home } from "herdr";
import { shapeMark } from "./ui.js";
import {
  REFRESH_MS, buildTree, capFolds, clickAction, dueLookups, lookupRepo, lookupStep, orderChanged, publishOrder, readFolds,
  refreshTick, repoKey, toAgentEntries, toggleFold,
} from "./tree.js";

const LINES_KEY = "tree-side.lines";
const FOLDS_KEY = "tree-side.folds";
const GIT_TIMEOUT_MS = 5000;

// A storage error reads as no folds; a failed write keeps the folds as they were (the click does nothing).
function loadFolds() {
  try {
    return readFolds(localStorage.getItem(FOLDS_KEY));
  } catch {
    return {};
  }
}

export default class TreeSide extends View {
  init(_props, cx) {
    this.published = null;
    this.sentOrder = null;    // the last order sent to setAgentOrder
    this.repos = new Map();   // the lookup cache, changed only through lookupStep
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

  // Read-modify-write, so a fold made in another view of this mod is kept.
  toggle(key, cx) {
    try {
      localStorage.setItem(FOLDS_KEY, JSON.stringify(capFolds(toggleFold(loadFolds(), key))));
    } catch {
      return;
    }
    cx.notify();
  }

  headingView(t, line) {
    return h_flex().id(`tree-${line.key}`).h(22).pr(8).pl(8 + line.depth * 14).gap(6).items_center().text_size(12).rounded(6)
      .text_color(t.muted).cursor_pointer().hover((st) => st.bg(t.hover))
      .on_click((_e, cx) => {
        const action = clickAction(line);
        if (action.fold) this.toggle(action.fold, cx);
      })
      .child(div().flex_none().w(8).child(line.folded ? ">" : "v"))
      .child(div().flex_1().min_w(0).truncate().child(line.parts.join(" ")));
  }

  // "No agents" (U11): dim, the height of a heading line, no click.
  emptyView(t, line) {
    return h_flex().id(`tree-${line.key}`).h(22).px(8).items_center().text_size(12).text_color(t.dim)
      .child(div().flex_1().min_w(0).truncate().child(line.parts.join(" ")));
  }

  lineView(t, line) {
    if (line.kind === "heading") return this.headingView(t, line);
    if (line.kind === "empty") return this.emptyView(t, line);
    return h_flex().id(`tree-${line.key}`).h(26).pr(8).pl(8 + line.depth * 14).gap(6).items_center().text_size(12.5).rounded(6)
      .cursor_pointer().hover((st) => st.bg(t.hover))
      .on_click(() => {
        const action = clickAction(line);
        if (action.command) run(action.command, action.args);   // fire-and-forget: run() returns nothing
      })
      .child(div().flex_1().min_w(0).truncate().child(line.parts.join(" ")))   // truncates: the agent's name
      .child(shapeMark(line.mark, t));
  }

  render(cx) {
    const t = theme();
    const entries = toAgentEntries(agents(), terminals());
    if (!checking()) this.lookups(entries, cx);
    const h = home();
    // folder headings are drawn as U2's headings (headingView); an unknown home names no folder `~`
    const tree = buildTree({
      agents: entries, repos: this.repos, home: typeof h === "string" && h !== "" ? h : null, folds: loadFolds(),
    });
    const lines = tree.lines ?? [];
    this.publish(lines);
    // the order before folding (Q88 A); sent only when it changes, so setShared's re-render does not loop
    if (!checking() && Array.isArray(tree.order) && orderChanged(this.sentOrder, tree.order)) {
      if (publishOrder(tree.order, { setAgentOrder, setShared }).kind === "published") this.sentOrder = tree.order;
    }
    return v_flex().id("tree-side").size_full().min_h(0).overflow_y_scrollbar().bg(t.chrome)
      .border_t(1).border_color(t.border).text_color(t.foreground).text_size(13)
      .child(h_flex().h(30).px(12).flex_none().items_center().text_size(12).font_bold().text_color(t.muted).child("Agents"))
      .child(v_flex().p(6).gap(0).children(lines.map((line) => this.lineView(t, line))));
  }
}
