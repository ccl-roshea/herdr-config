// lib/ui.js under node (ticket #31, Q161 A): what a focusTerminal call runs (agent.focus, pane.focus, or a terminal.peek
// for a terminal with no pane) and hasPane. Why: every CAO click and the tabs wheel go through focusTerminal, and a
// pane.focus on a terminal with no pane only shows a toast. module.registerHooks maps the host modules (gpui-kit,
// gpui-base, herdr) to small stand-ins whose run() records its calls and whose agents() / panes() return lists the
// test sets; crypto and the shared modules load as they are. Never starts Herdr or reads the operator's home.
// r2 U3: badgeInk (the badge letter colour, the runtime theme() fg or bg with the higher contrast) and withAlpha (the bang
// background), with Herdr's runtime theme() values per panel, not the theme files'.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

// ---- r2 U3: the badge letter colour (FR1.4, D11) ----
// Herdr's runtime theme() fg/bg per panel (measured in q1-1C.png), and the theme files' ansi1-6 badge fills.
const PANELS = {
  "everforest-day": {
    t: { foreground: "#1B1B1E", background: "#FDF6E3" },
    fills: ["#F85552", "#8DA101", "#DFA000", "#3A94C5", "#DF69BA", "#35A77C"],
    want: "#1B1B1E",
  },
  "everforest-night": {
    t: { foreground: "#EEEEEF", background: "#2D353B" },
    fills: ["#E67E80", "#A7C080", "#DBBC7F", "#7FBBB3", "#D699B6", "#83C092"],
    want: "#2D353B",
  },
  "eink-light": {
    t: { foreground: "#1B1B1E", background: "#FFFFFF" },
    fills: ["#EE0000", "#008822", "#AA6600", "#0033EE", "#9900DD", "#006699"],
    want: "#FFFFFF",
  },
};
// The grey panel is eink-light drawn in grey: the same theme() and the same code, so the same letter colour.
PANELS["eink-light grey"] = PANELS["eink-light"];

for (const [panel, { t, fills, want }] of Object.entries(PANELS)) {
  test(`badgeInk (FR1.4) ${panel}: every ansi1-6 fill takes ${want}, as q1-1C.png`, () => {
    for (const fill of fills) assert.equal(ui.badgeInk(fill, t), want, fill);
  });
}

test("badgeInk (AC1.1.4): everforest-day fill #3A94C5 takes fg #1B1B1E (5.09:1 against bg's 3.13:1)", () => {
  assert.equal(ui.badgeInk("#3A94C5", PANELS["everforest-day"].t), "#1B1B1E");
});

test("badgeInk (AC1.1.5): a stored hex fill gets its ink by contrast too; alpha in the fill is ignored", () => {
  const t = PANELS["everforest-night"].t;
  assert.equal(ui.badgeInk("#111111", t), "#EEEEEF", "a dark stored fill takes the light fg");
  assert.equal(ui.badgeInk("#fff", t), "#2D353B", "a light #rgb fill takes the dark bg");
  assert.equal(ui.badgeInk("#11111100", t), "#EEEEEF");
});

test("badgeInk: a tie goes to fg, and the theme's own string comes back", () => {
  assert.equal(ui.badgeInk("#3A94C5", { foreground: "#ABC", background: "#aabbcc" }), "#ABC");
});

test("badgeInk: an unreadable fill takes fg; an unreadable fg or bg drops out", () => {
  const t = PANELS["eink-light"].t;
  for (const bad of ["#zz", "red", "", undefined, null, 7]) assert.equal(ui.badgeInk(bad, t), "#1B1B1E", JSON.stringify(bad));
  assert.equal(ui.badgeInk("#0033EE", { foreground: "nope", background: "#FFFFFF" }), "#FFFFFF");
  assert.equal(ui.badgeInk("#EEEEEE", { foreground: "#1B1B1E", background: undefined }), "#1B1B1E");
  assert.equal(ui.badgeInk("#0033EE", { foreground: "#000000", background: 5 }), "#000000", "fg left alone wins even at low contrast");
});

// ---- r2 U3: the bang background (FR1.5) ----

test("withAlpha (FR1.5): the 3 hex forms, any case, get alpha 0x26", () => {
  assert.equal(ui.UI_BANG_ALPHA, 0x26);
  assert.equal(ui.withAlpha("#F85552", 0x26), "#f8555226");
  assert.equal(ui.withAlpha("#f85552", 0x26), "#f8555226");
  assert.equal(ui.withAlpha("#e01", 0x26), "#ee001126");
  assert.equal(ui.withAlpha("#E01", 0x26), "#ee001126");
  assert.equal(ui.withAlpha("#F8555280", 0x26), "#f8555226", "its own alpha is replaced");
  assert.equal(ui.withAlpha("#f8555280", 0x26), "#f8555226");
});

test("withAlpha: the alpha's ends", () => {
  assert.equal(ui.withAlpha("#000000", 0), "#00000000");
  assert.equal(ui.withAlpha("#000000", 255), "#000000ff");
});

test("withAlpha: a bad colour or a bad alpha is null", () => {
  for (const bad of ["#zz", "#12345", "F85552", "red", "", undefined, null, 5]) assert.equal(ui.withAlpha(bad, 0x26), null, JSON.stringify(bad));
  for (const bad of [256, -1, 1.5, "26", NaN, undefined]) assert.equal(ui.withAlpha("#F85552", bad), null, String(bad));
});

test("sessionBadge draws two letters at 9.5 px bold in badgeInk(fill, t), no fixed colour", () => {
  const src = readFileSync(new URL("./ui.js", import.meta.url), "utf8");
  const body = src.slice(src.indexOf("export function sessionBadge"), src.indexOf("// The crown of a session's main agent"));
  assert.ok(body.length > 50, "fixture: found the function");
  assert.match(body, /export function sessionBadge\(badge, fill, t\)/);
  assert.match(body, /\.text_size\(9\.5\)\.font_bold\(\)\.text_color\(badgeInk\(fill, t\)\)\.child\(badge\.letters\)/);
  assert.doesNotMatch(body, /#[0-9a-fA-F]{3,8}\b/, "no hex literal");
});
