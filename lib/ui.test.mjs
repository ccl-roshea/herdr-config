// lib/ui.js under node (ticket #31, Q161 A): what a focusTerminal call runs (agent.focus, pane.focus, or a terminal.peek
// for a terminal with no pane) and hasPane. Why: every CAO click and the tabs wheel go through focusTerminal, and a
// pane.focus on a terminal with no pane only shows a toast. module.registerHooks maps the host modules (gpui-kit,
// gpui-base, herdr) to small stand-ins whose run() records its calls and whose agents() / panes() return lists the
// test sets; crypto and the shared modules load as they are. Never starts Herdr or reads the operator's home.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const HOST = {
  "gpui-kit": "export const div = () => {}; export const image = () => {}; export const svg = () => {};",
  "gpui-base": "export const h_flex = () => {};",
  herdr: [
    "export const calls = []; let lists = { agents: [], panes: [] };",
    "export const setLists = (l) => { lists = l; calls.length = 0; };",
    "export const agents = () => lists.agents; export const panes = () => lists.panes;",
    "export const run = (command, args) => { calls.push([command, args]); };",
    "export const openOverlay = () => {}; export const props = () => ({}); export const shared = () => undefined; export const setShared = () => {};",
  ].join("\n"),
};
registerHooks({
  resolve(specifier, context, next) {
    if (!Object.hasOwn(HOST, specifier)) return next(specifier, context);
    return { url: `data:text/javascript,${encodeURIComponent(HOST[specifier])}`, shortCircuit: true };
  },
});
const host = await import("herdr");
const ui = await import("./ui.js");

const T = "cao-local/s7";
const ran = ({ agents = [], panes = [] }, address) => {
  host.setLists({ agents, panes });
  ui.focusTerminal(address);
  return host.calls.slice();
};

test("focusTerminal (FR1): a terminal with no pane is peeked, never pane.focus", () => {
  assert.deepEqual(ran({ agents: [{ address: "cao-local/x" }], panes: [{ terminal: "cao-local/y" }] }, T), [
    ["terminal.peek", { terminal: T }],
  ]);
});

test("focusTerminal (FR1.1): a terminal agents() lists gets agent.focus", () => {
  assert.deepEqual(ran({ agents: [{ address: T }] }, T), [["agent.focus", { terminal: T }]]);
});

test("focusTerminal (FR1.2): a terminal only panes() lists (by terminal) gets pane.focus", () => {
  assert.deepEqual(ran({ panes: [{ terminal: T }] }, T), [["pane.focus", { terminal: T }]]);
});

test("focusTerminal: an address that is not a non-empty string keeps upstream's two-way focus (pane.focus)", () => {
  for (const bad of [undefined, null, "", 7]) assert.deepEqual(ran({}, bad), [["pane.focus", { terminal: bad }]], String(bad));
});

test("hasPane (FR2): true for a terminal agents() or panes() lists, false otherwise", () => {
  assert.equal(typeof ui.hasPane, "function", "lib/ui.js exports hasPane");
  host.setLists({ agents: [{ address: "a1" }], panes: [{ terminal: "p1" }] });
  assert.equal(ui.hasPane("a1"), true);
  assert.equal(ui.hasPane("p1"), true);
  assert.equal(ui.hasPane(T), false);
  assert.equal(ui.hasPane("p1x"), false, "matched whole, not by prefix");
  assert.deepEqual(host.calls, [], "hasPane runs nothing");
});
