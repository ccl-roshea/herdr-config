import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, theme, run } from "herdr";

// Status line for the focus layout: space, its tabs (active one underlined in accent, click to select), branch.
export default class FocusStatus extends View {
  render() {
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
