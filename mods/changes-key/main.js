import { View, div } from "gpui-kit";
import { props, run, layout, closeOverlay } from "herdr";

// Key target (mod.open:changes-key): toggles the side panel's changes view, as main's tab-bar button does, then closes.
const WANT = "changes";
function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) { const f = find(child, id); if (f) return f; }
  return null;
}

export default class Toggle extends View {
  render() {
    const overlay = props()?.overlay;
    if (overlay && !this.done) {
      this.done = true;
      const root = layout(), panel = find(root, "panel"), body = find(root, "panel-body");
      if (panel && !panel.hidden && body?.active === WANT) run("layout.hide", { id: "panel" });
      else if (panel) { run("layout.select", { stack: "panel-body", child: WANT }); run("layout.show", { id: "panel" }); }
      closeOverlay(overlay);
    }
    return div();
  }
}
