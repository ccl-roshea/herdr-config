import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkCaoLayout, checkLayouts, checkOtherLayout } from "../lib/layout-check.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "layout-check-test-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const block = (id, mod, props) => ({ id, type: "block", content: { mod, ...(props ? { props } : {}) } });
const layout = (...blocks) => ({ id: "root", type: "row", children: [{ id: "sidebar", type: "column", children: blocks }] });
const brand = block("brand", "workspace-chrome");
const side = (machine = "cao-local") => block("cao-sessions", "cao-window-side", { machine, caoPort: 9889, section: "sessions" });
const all = () => true;

test("a layout with Herdr's brand and a cao-window-side block on cao-local passes", () => {
  assert.deepEqual(checkCaoLayout(layout(brand, side()), all), []);
});

test("a cao-window-* mod with no folder fails, naming it", () => {
  const problems = checkCaoLayout(layout(brand, side()), () => false);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /cao-sessions.*cao-window-side.*no folder/);
});

test("a cao-window-* block whose machine is not cao-local fails", () => {
  assert.match(checkCaoLayout(layout(brand, side("cao")), all)[0], /cao-sessions: machine is "cao", want "cao-local"/);
  assert.equal(checkCaoLayout(layout(brand, block("x", "cao-window-side")), all).length, 1, "no props at all");
});

test("no brand block of Herdr's own fails", () => {
  assert.match(checkCaoLayout(layout(side()), all)[0], /brand/);
  const caoBrand = block("brand", "cao-window-brand", { machine: "cao-local" });
  const problems = checkCaoLayout(layout(caoBrand, side()), all);
  assert.ok(problems.some((p) => /no block "brand" of Herdr's own/.test(p)));
  assert.ok(problems.some((p) => /cao-window-brand is not shipped/.test(p)));
});

test("a block naming cao-window-toast fails", () => {
  const problems = checkCaoLayout(layout(brand, side(), block("t", "cao-window-toast", { machine: "cao-local" })), all);
  assert.deepEqual(problems, ["t: cao-window-toast is not shipped"]);
});

test("Herdr's built-in mods are not checked for folders", () => {
  const seen = [];
  checkCaoLayout(layout(brand, block("files", "files"), block("ch", "changes"), side()), (m) => (seen.push(m), true));
  assert.deepEqual(seen, ["cao-window-side"]);
});

test("another shipped layout that names a cao-window-* mod fails; one without passes", () => {
  assert.match(
    checkOtherLayout(layout(brand, side()), "layouts/focus.json")[0],
    /layouts\/focus\.json: cao-sessions names cao-window-side/,
  );
  assert.deepEqual(checkOtherLayout(layout(brand), "layouts/focus.json"), []);
});

test("checkLayouts reads layouts/: cao.json against the mods, the other layouts for CAO mods, ported references skipped", () => {
  const root = path.join(tmp, "repo");
  fs.mkdirSync(path.join(root, "layouts"), { recursive: true });
  fs.mkdirSync(path.join(root, "mods/cao-window-side"), { recursive: true });
  fs.writeFileSync(path.join(root, "layouts/cao.json"), JSON.stringify(layout(brand, side())));
  fs.writeFileSync(path.join(root, "layouts/cao-window.json"), JSON.stringify(layout(side("cao"))));
  assert.deepEqual(checkLayouts(root, ["layouts/cao-window.json"]), []);
  fs.writeFileSync(path.join(root, "layouts/focus.json"), JSON.stringify(layout(side())));
  assert.equal(checkLayouts(root, ["layouts/cao-window.json"]).length, 1);
  fs.writeFileSync(path.join(root, "layouts/focus.json"), "{");
  assert.match(checkLayouts(root, ["layouts/cao-window.json"])[0], /layouts\/focus\.json: not JSON/);
  fs.rmSync(path.join(root, "layouts/cao.json"));
  assert.ok(checkLayouts(root, []).some((p) => /layouts\/cao\.json: missing/.test(p)));
});

// Contract C5: the props every CAO block carries.
const C5_PROPS = {
  machine: "cao-local",
  caoPort: 9889,
  talkableProfiles: [],
  hiddenRootProfiles: ["memory_manager"],
  quietMinutes: 10,
  holdMaxSeconds: 120,
  draftProfile: null,
  draftProviders: ["claude_code"],
  contextPercentRegex: null,
};

// W2a.1: the tabs mod's Schedules and Workflows buttons show and hide the block with id cao-window-panel.
const tabsBlock = (props = C5_PROPS) => block("cao-window-tabs", "cao-window-tabs", props);
const panelBlock = (over = {}, props = C5_PROPS) => ({ ...block("cao-window-panel", "cao-window-panel", props), hidden: true, ...over });
const c5Side = (props = {}) => block("cao-sessions", "cao-window-side", { ...C5_PROPS, section: "sessions", ...props });

test("a layout with the tabs mod and no cao-window-panel block fails, naming the missing id", () => {
  assert.deepEqual(checkCaoLayout(layout(brand, c5Side(), tabsBlock()), all), [
    'no hidden block "cao-window-panel" running cao-window-panel, which the cao-window-tabs buttons open',
  ]);
});

test("a panel block under another id fails", () => {
  const problems = checkCaoLayout(layout(brand, tabsBlock(), panelBlock({ id: "rside" })), all);
  assert.ok(problems.some((p) => /no hidden block "cao-window-panel"/.test(p)));
});

test("a cao-window-panel block that is not hidden fails", () => {
  assert.equal(checkCaoLayout(layout(brand, tabsBlock(), panelBlock({ hidden: false })), all).length, 1);
  const { hidden, ...shown } = panelBlock();
  assert.equal(hidden, true);
  assert.match(checkCaoLayout(layout(brand, tabsBlock(), shown), all)[0], /no hidden block "cao-window-panel"/);
});

test("a hidden cao-window-panel block running cao-window-panel satisfies the tabs mod", () => {
  assert.deepEqual(checkCaoLayout(layout(brand, c5Side(), tabsBlock(), panelBlock()), all), []);
  assert.equal(
    checkCaoLayout(layout(brand, tabsBlock(), panelBlock({ content: { mod: "files" } })), all).length,
    1,
    "the id alone is not enough: it must run cao-window-panel",
  );
});

// W2a.2: every cao-window-* block carries one set of props, apart from section and host.
test("a cao-window-* block whose machine differs from the others fails, naming the prop", () => {
  const problems = checkCaoLayout(layout(brand, c5Side(), tabsBlock({ ...C5_PROPS, machine: "cao" })), all);
  assert.ok(problems.includes("cao-window-tabs: prop machine differs from cao-sessions"), problems.join("\n"));
});

test("a cao-window-* block whose quietMinutes differs fails, naming the prop", () => {
  assert.deepEqual(checkCaoLayout(layout(brand, c5Side(), tabsBlock(), panelBlock({}, { ...C5_PROPS, quietMinutes: 5 })), all), [
    "cao-window-panel: prop quietMinutes differs from cao-sessions",
  ]);
  assert.deepEqual(checkCaoLayout(layout(brand, c5Side({ talkableProfiles: ["x"] }), panelBlock()), all), [
    "cao-window-panel: prop talkableProfiles differs from cao-sessions",
  ]);
  const { caoPort, ...noPort } = C5_PROPS;
  assert.equal(caoPort, 9889);
  assert.deepEqual(checkCaoLayout(layout(brand, c5Side(), panelBlock({}, noPort)), all), [
    "cao-window-panel: prop caoPort differs from cao-sessions",
  ]);
});

test("cao-window-* blocks equal apart from section and host pass", () => {
  const dialogHost = panelBlock({ id: "cao-dialog", hidden: false }, { ...C5_PROPS, host: "dialog" });
  assert.deepEqual(checkCaoLayout(layout(brand, c5Side(), c5Side({ section: "agents" }), tabsBlock(), panelBlock(), dialogHost), all), []);
});

test("the real layouts/cao.json runs the CAO status mod in block status, at Herdr's size, with the C5 props", () => {
  const cao = JSON.parse(fs.readFileSync(path.join(repo, "layouts/cao.json"), "utf8"));
  const find = (node) => (node.id === "status" ? node : (node.children ?? []).map(find).find(Boolean));
  const status = find(cao);
  assert.ok(status, 'a block with id "status"');
  assert.deepEqual(status.size, { px: 28 });
  assert.deepEqual(status.content, { mod: "cao-window-status", props: C5_PROPS });
});

test("the real layouts/cao.json runs the CAO tabs mod in block cao-window-tabs, at upstream's size, with the C5 props, in place of Herdr's tabs", () => {
  const cao = JSON.parse(fs.readFileSync(path.join(repo, "layouts/cao.json"), "utf8"));
  const blocks = (node) => [node, ...(node.children ?? []).flatMap(blocks)];
  const tabs = blocks(cao).find((n) => n.id === "cao-window-tabs");
  assert.ok(tabs, 'a block with id "cao-window-tabs"');
  assert.deepEqual(tabs.size, { px: 34 });
  assert.equal(tabs.min, 34);
  assert.equal(tabs.window_drag, true);
  assert.deepEqual(tabs.content, { mod: "cao-window-tabs", props: C5_PROPS });
  assert.equal(
    blocks(cao).some((n) => n.id === "tabs" || n.content?.mod === "tabs"),
    false,
    "no block runs Herdr's own tabs mod",
  );
});

test("the real layouts/cao.json holds the hidden cao-window-panel block right after Herdr's panel, in the row with main, with the C5 props and no host", () => {
  const cao = JSON.parse(fs.readFileSync(path.join(repo, "layouts/cao.json"), "utf8"));
  const nodes = (node) => [node, ...(node.children ?? []).flatMap(nodes)];
  const row = nodes(cao).find((n) => (n.children ?? []).some((c) => c.id === "main"));
  const ids = row.children.map((c) => c.id);
  assert.equal(ids[ids.indexOf("panel") + 1], "cao-window-panel", ids.join(", "));
  assert.deepEqual(row.children[ids.indexOf("cao-window-panel")], {
    id: "cao-window-panel",
    type: "block",
    size: { px: 368 },
    hidden: true,
    min: 280,
    max: 900,
    content: { mod: "cao-window-panel", props: C5_PROPS },
  });
});

test("the real layouts/cao.json passes", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(repo, "upstream-manifest.json"), "utf8"));
  assert.deepEqual(
    checkLayouts(
      repo,
      manifest.files.map((f) => f.local),
    ),
    [],
  );
});
