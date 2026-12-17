// The Agents section of the `tree` layout (block `agents`): the heading "Agents" and one line per agent Herdr lists in
// agents(), each its name and Herdr's status mark, drawn as a cao-window-side row. A click focuses the agent (or peeks at
// one without a pane). The rules live in lib/tree.js; this file reads Herdr's live data and draws.
// Why its own mod: Herdr's sheet-side cannot be grown into the tree, and the CAO mods stay as they are in `cao`.
// It publishes its lines to shared "tree-side.lines" (a read-only probe for the smoke test), only when they change.
// It never runs exec, hc or fetch, writes a file, or writes a caowin.* key. Its props (machine, caoPort) are for U5.
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, terminals, run, theme, setShared } from "herdr";
import { shapeMark } from "./ui.js";
import { buildTree, clickAction, toAgentEntries } from "./tree.js";

const LINES_KEY = "tree-side.lines";

export default class TreeSide extends View {
  init() {
    this.published = null;
  }

  // shared() re-renders every mod, so the lines are written only when they differ from the last ones written.
  publish(lines) {
    const text = JSON.stringify(lines);
    if (text === this.published) return;
    this.published = text;
    setShared(LINES_KEY, lines);
  }

  lineView(t, line) {
    return h_flex().id(`tree-${line.key}`).py(4).pr(8).pl(8 + line.depth * 14).gap(6).items_center().text_size(12.5).rounded(6)
      .cursor_pointer().hover((st) => st.bg(t.hover))
      .on_click(() => {
        const action = clickAction(line);
        if (action.command) run(action.command, action.args);   // fire-and-forget: run() returns nothing
      })
      .child(div().flex_1().min_w(0).truncate().child(line.parts.join(" ")))   // truncates: the agent's name
      .child(shapeMark(line.mark, t));
  }

  render() {
    const t = theme();
    const tree = buildTree({ agents: toAgentEntries(agents(), terminals()) });
    const lines = tree.lines ?? [];
    this.publish(lines);
    return v_flex().id("tree-side").size_full().min_h(0).overflow_y_scrollbar().bg(t.chrome)
      .border_t(1).border_color(t.border).text_color(t.foreground).text_size(13)
      .child(h_flex().px(12).py(6).flex_none().text_size(12).font_bold().text_color(t.muted).child("Agents"))
      .child(v_flex().p(6).gap(2).children(lines.map((line) => this.lineView(t, line))));
  }
}
