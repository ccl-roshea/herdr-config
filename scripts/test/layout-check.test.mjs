import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkCaoBlocks, checkLayouts, checkOtherLayout, checkTreeLayout } from "../lib/layout-check.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "layout-check-test-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const block = (id, mod, props) => ({ id, type: "block", content: { mod, ...(props ? { props } : {}) } });
const layout = (...blocks) => ({ id: "root", type: "row", children: [{ id: "sidebar", type: "column", children: blocks }] });
const brand = block("brand", "workspace-chrome");
const side = (machine = "cao-local") => block("cao-sessions", "cao-window-side", { machine, caoPort: 9889, section: "sessions" });
const all = () => true;

test("a layout with Herdr's brand and a cao-window-side block on cao-local passes", () => {
  assert.deepEqual(checkCaoBlocks(layout(brand, side()), all), []);
});

test("a cao-window-* mod with no folder fails, naming it", () => {
  const problems = checkCaoBlocks(layout(brand, side()), () => false);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /cao-sessions.*cao-window-side.*no folder/);
});

test("a cao-window-* block whose machine is not cao-local fails", () => {
  assert.match(checkCaoBlocks(layout(brand, side("cao")), all)[0], /cao-sessions: machine is "cao", want "cao-local"/);
  assert.equal(checkCaoBlocks(layout(brand, block("x", "cao-window-side")), all).length, 1, "no props at all");
});

// #23 (FR2.1): no "brand" rule any more (the fixture check covers Herdr's own blocks); the unshipped brand mod still fails.
test("a block naming cao-window-brand fails; a layout with no brand block passes the CAO-block rules", () => {
  assert.deepEqual(checkCaoBlocks(layout(side()), all), []);
  assert.deepEqual(checkCaoBlocks(layout(block("brand", "cao-window-brand", { machine: "cao-local" }), side()), all), [
    "brand: cao-window-brand is not shipped",
  ]);
});

test("a block naming cao-window-toast fails", () => {
  const problems = checkCaoBlocks(layout(brand, side(), block("t", "cao-window-toast", { machine: "cao-local" })), all);
  assert.deepEqual(problems, ["t: cao-window-toast is not shipped"]);
});

test("Herdr's built-in mods are not checked for folders", () => {
  const seen = [];
  checkCaoBlocks(layout(brand, block("files", "files"), block("ch", "changes"), side()), (m) => (seen.push(m), true));
  assert.deepEqual(seen, ["cao-window-side"]);
});

test("another shipped layout that names a cao-window-* mod fails; one without passes", () => {
  assert.match(
    checkOtherLayout(layout(brand, side()), "layouts/focus.json")[0],
    /layouts\/focus\.json: cao-sessions names cao-window-side/,
  );
  assert.deepEqual(checkOtherLayout(layout(brand), "layouts/focus.json"), []);
});

// #68: moved from cao.json to tree.json, and merged with the old "tree rules, not the only-cao.json rule" test.
test("checkLayouts reads layouts/: tree.json with the tree rules against the mods, the other layouts for CAO mods, ported references skipped", () => {
  const root = path.join(tmp, "repo");
  fs.mkdirSync(path.join(root, "layouts"), { recursive: true });
  for (const m of ["cao-window-side", "cao-window-status", "cao-window-panel", "tree-side"])
    fs.mkdirSync(path.join(root, "mods", m), { recursive: true });
  fs.cpSync(path.join(repo, FIXTURE), path.join(root, FIXTURE));
  fs.cpSync(path.join(repo, "layouts/tree.json"), path.join(root, "layouts/tree.json"));
  fs.writeFileSync(path.join(root, "layouts/cao-window.json"), JSON.stringify(layout(side("cao"))));
  assert.deepEqual(checkLayouts(root, ["layouts/cao-window.json"]), []);
  fs.rmSync(path.join(root, "mods/tree-side"), { recursive: true });
  assert.deepEqual(checkLayouts(root, ["layouts/cao-window.json"]), [
    "layouts/tree.json: agents: mod tree-side has no folder in mods/ or dist/mods/",
  ]);
  fs.mkdirSync(path.join(root, "mods/tree-side"));
  fs.writeFileSync(path.join(root, "layouts/focus.json"), JSON.stringify(layout(side())));
  assert.deepEqual(checkLayouts(root, ["layouts/cao-window.json"]), [
    "layouts/focus.json: cao-sessions names cao-window-side; only layouts/tree.json may run a CAO mod",
  ]);
  fs.writeFileSync(path.join(root, "layouts/focus.json"), "{");
  assert.match(checkLayouts(root, ["layouts/cao-window.json"])[0], /layouts\/focus\.json: not JSON/);
  fs.rmSync(path.join(root, "layouts/focus.json"));
  fs.writeFileSync(path.join(root, "layouts/tree.json"), JSON.stringify(treeWith((t) => (nodeOf(t, "agents").content.mod = "sheet-side"))));
  assert.deepEqual(checkLayouts(root, ["layouts/cao-window.json"]), ["layouts/tree.json: agents: runs sheet-side, want tree-side"]);
  fs.rmSync(path.join(root, FIXTURE));
  assert.match(checkLayouts(root, []).join("\n"), /test\/fixtures\/main-0\.1\.21\.json: missing/);
  fs.rmSync(path.join(root, "layouts/tree.json"));
  assert.ok(checkLayouts(root, []).some((p) => /layouts\/tree\.json: missing/.test(p)));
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

// Inline sample blocks for the CAO-block rules; the tabs block is a sample name only (#68: the mod is gone, the rule
// that it needs a hidden panel block went with it).
const tabsBlock = (props = C5_PROPS) => block("cao-window-tabs", "cao-window-tabs", props);
const panelBlock = (over = {}, props = C5_PROPS) => ({ ...block("cao-window-panel", "cao-window-panel", props), hidden: true, ...over });
const c5Side = (props = {}) => block("cao-sessions", "cao-window-side", { ...C5_PROPS, section: "sessions", ...props });

// W2a.2: every cao-window-* block carries one set of props, apart from section and host.
test("a cao-window-* block whose machine differs from the others fails, naming the prop", () => {
  const problems = checkCaoBlocks(layout(brand, c5Side(), tabsBlock({ ...C5_PROPS, machine: "cao" })), all);
  assert.ok(problems.includes("cao-window-tabs: prop machine differs from cao-sessions"), problems.join("\n"));
});

test("a cao-window-* block whose quietMinutes differs fails, naming the prop", () => {
  assert.deepEqual(checkCaoBlocks(layout(brand, c5Side(), tabsBlock(), panelBlock({}, { ...C5_PROPS, quietMinutes: 5 })), all), [
    "cao-window-panel: prop quietMinutes differs from cao-sessions",
  ]);
  assert.deepEqual(checkCaoBlocks(layout(brand, c5Side({ talkableProfiles: ["x"] }), panelBlock()), all), [
    "cao-window-panel: prop talkableProfiles differs from cao-sessions",
  ]);
  const { caoPort, ...noPort } = C5_PROPS;
  assert.equal(caoPort, 9889);
  assert.deepEqual(checkCaoBlocks(layout(brand, c5Side(), panelBlock({}, noPort)), all), [
    "cao-window-panel: prop caoPort differs from cao-sessions",
  ]);
});

test("cao-window-* blocks equal apart from section and host pass", () => {
  const dialogHost = panelBlock({ id: "cao-dialog", hidden: false }, { ...C5_PROPS, host: "dialog" });
  assert.deepEqual(checkCaoBlocks(layout(brand, c5Side(), c5Side({ section: "agents" }), tabsBlock(), panelBlock(), dialogHost), all), []);
});

// Layout `tree` (functional-spec.md, layout-check rules 1-6): Herdr 0.1.21's `main` plus the CAO blocks and tree-side.
const readRepo = (rel) => JSON.parse(fs.readFileSync(path.join(repo, rel), "utf8"));
const FIXTURE = "test/fixtures/main-0.1.21.json";
const nodeOf = (node, id) => (node.id === id ? node : (node.children ?? []).map((c) => nodeOf(c, id)).find(Boolean));
// A deep copy of the real tree.json with one change made by `change(copy)`.
const treeWith = (change) => {
  const copy = readRepo("layouts/tree.json");
  change(copy);
  return copy;
};
const checkTree = (tree, modExists = all) => checkTreeLayout(tree, readRepo(FIXTURE), modExists);

test("the real layouts/tree.json passes the tree rules against the 0.1.21 fixture", () => {
  assert.deepEqual(checkTree(readRepo("layouts/tree.json")), []);
});

test("tree.json: a fixture node that drifted fails rule 1, naming where", () => {
  const problems = checkTree(treeWith((t) => (nodeOf(t, "sidebar-top").size = { px: 50 })));
  assert.equal(problems.length, 1, problems.join("\n"));
  assert.match(problems[0], /differs from test\/fixtures\/main-0\.1\.21\.json at .*sidebar-top/);
  assert.equal(checkTree(treeWith((t) => delete t.options.helpers)).length, 1, "a root option dropped");
  assert.equal(checkTree(treeWith((t) => nodeOf(t, "work").children.push({ id: "extra", type: "row", children: [] }))).length, 1);
});

test("tree.json: an agents block that does not run tree-side, or whose mod has no folder, fails rule 2", () => {
  const problems = checkTree(treeWith((t) => (nodeOf(t, "agents").content = { mod: "sheet-side", props: { part: "agents" } })));
  assert.ok(
    problems.some((p) => /agents: runs sheet-side, want tree-side/.test(p)),
    problems.join("\n"),
  );
  assert.deepEqual(
    checkTree(readRepo("layouts/tree.json"), (m) => m !== "tree-side"),
    ["agents: mod tree-side has no folder in mods/ or dist/mods/"],
  );
});

test("tree.json: a CAO block off cao-local fails rule 3", () => {
  const problems = checkTree(treeWith((t) => (nodeOf(t, "cao-sessions").content.props.machine = "cao")));
  assert.ok(
    problems.some((p) => /cao-sessions: machine is "cao", want "cao-local"/.test(p)),
    problems.join("\n"),
  );
});

test("tree.json: CAO props that differ fail rule 3, except section and host", () => {
  assert.deepEqual(checkTree(treeWith((t) => (nodeOf(t, "status").content.props.quietMinutes = 5))), [
    "status: prop quietMinutes differs from cao-sessions",
  ]);
  assert.deepEqual(checkTree(treeWith((t) => (nodeOf(t, "cao-window-panel").content.props.host = "dialog"))), []);
  assert.deepEqual(checkTree(treeWith((t) => (nodeOf(t, "cao-sessions").content.mod = "cao-window-toast"))), [
    "cao-sessions: cao-window-toast is not shipped",
  ]);
});

test("tree.json: a cao-window-panel block that is shown, or missing, fails rule 4", () => {
  assert.deepEqual(checkTree(treeWith((t) => (nodeOf(t, "cao-window-panel").hidden = false))), [
    'no hidden block "cao-window-panel" running cao-window-panel',
  ]);
  const gone = checkTree(
    treeWith((t) => {
      const sheet = nodeOf(t, "sheet");
      sheet.children = sheet.children.filter((c) => c.id !== "cao-window-panel");
    }),
  );
  assert.ok(gone.includes('no hidden block "cao-window-panel" running cao-window-panel'), gone.join("\n"));
});

// #68: the props came from cao.json's cao-sessions block, which were the C5 props with section "sessions".
test("tree.json holds the CAO blocks where the spec puts them, with the C5 props", () => {
  const tree = readRepo("layouts/tree.json");
  const caoProps = { ...C5_PROPS, section: "sessions" };
  assert.deepEqual(
    nodeOf(tree, "sidebar-lists").children.map((c) => c.id),
    ["spaces", "cao-sessions", "agents"],
  );
  assert.deepEqual(nodeOf(tree, "cao-sessions").content, { mod: "cao-window-side", props: { ...caoProps, treeSessions: true } });
  assert.deepEqual(nodeOf(tree, "agents").content, {
    mod: "tree-side",
    props: { machine: "cao-local", caoPort: 9889, hiddenRootProfiles: ["memory_manager"], talkableProfiles: [] },
  });
  assert.deepEqual(nodeOf(tree, "agents").size, { weight: 3 });
  assert.deepEqual(nodeOf(tree, "cao-sessions").size, { weight: 1 });
  assert.deepEqual(
    nodeOf(tree, "work").children.map((c) => c.id),
    ["top-bar", "work-body", "status"],
    "#47: the tabs block's slot is the top-bar row",
  );
  assert.deepEqual(
    nodeOf(tree, "top-bar").children.map((c) => c.id),
    ["tabs", "cao-tree-bar"],
  );
  assert.deepEqual(nodeOf(tree, "status").size, { px: 28 });
  assert.deepEqual(
    nodeOf(tree, "sheet").children.map((c) => c.id),
    ["main", "panel", "cao-window-panel"],
  );
  assert.equal(tree.title, undefined);
});

// U5 (NFR4.2): tree-side picks the supervisor as the CAO blocks do, so its two profile lists equal every CAO block's.
const modBlocks = (node) => [...(node?.content?.mod ? [node] : []), ...(node?.children ?? []).flatMap(modBlocks)];
test("tree.json: tree-side's hiddenRootProfiles and talkableProfiles equal every cao-window-* block's in tree.json", () => {
  const side = nodeOf(readRepo("layouts/tree.json"), "agents").content.props;
  const cao = modBlocks(readRepo("layouts/tree.json")).filter((b) => /^cao-window-/.test(b.content.mod));
  assert.ok(cao.length >= 4, `${cao.length} CAO blocks`);
  for (const b of cao) {
    assert.deepEqual(side.hiddenRootProfiles, b.content.props.hiddenRootProfiles, b.id);
    assert.deepEqual(side.talkableProfiles, b.content.props.talkableProfiles, b.id);
  }
});

// U6 (NFR4.2, CT4): treeSessions turns on the Sessions block's buttons, polls and panel sync in `tree` only.
test("TL6.1: the real tree.json passes the treeSessions rule", () => {
  assert.deepEqual(checkTree(readRepo("layouts/tree.json")), []);
  assert.equal(nodeOf(readRepo("layouts/tree.json"), "cao-sessions").content.props.treeSessions, true);
});

test("TL6.2: tree.json without treeSessions true on cao-sessions fails", () => {
  assert.deepEqual(checkTree(treeWith((t) => delete nodeOf(t, "cao-sessions").content.props.treeSessions)), [
    "cao-sessions: treeSessions is not true",
  ]);
  assert.deepEqual(checkTree(treeWith((t) => (nodeOf(t, "cao-sessions").content.props.treeSessions = "yes"))), [
    "cao-sessions: treeSessions is not true",
  ]);
});

test("TL6.3: treeSessions false on status is the Q112 B problem only, no props-differ problem", () => {
  assert.deepEqual(checkTree(treeWith((t) => (nodeOf(t, "status").content.props.treeSessions = false))), [
    "status: treeSessions is set; only cao-sessions sets it",
  ]);
});

// Q112 B: in tree.json only cao-sessions sets treeSessions; any other block with a content.mod that sets it, whatever
// the value, fails. Rule 1 may also name a fixture block it changed; the Q112 B problem must be there each time.
test("TL6.5: treeSessions true, false or null on any block but cao-sessions fails", () => {
  const ids = modBlocks(readRepo("layouts/tree.json"))
    .map((b) => b.id)
    .filter((id) => id !== "cao-sessions");
  assert.deepEqual(ids, [
    "sidebar-top",
    "spaces",
    "agents",
    "sidebar-footer",
    "tabs",
    "cao-tree-bar", // #47
    "files",
    "changes",
    "cao-window-panel",
    "status",
  ]);
  for (const id of ids)
    for (const value of [true, false, null]) {
      const problems = checkTree(
        treeWith((t) => {
          const c = nodeOf(t, id).content;
          c.props = { ...(c.props ?? {}), treeSessions: value };
        }),
      );
      assert.ok(problems.includes(`${id}: treeSessions is set; only cao-sessions sets it`), `${id} ${value}: ${problems.join("\n")}`);
    }
  assert.deepEqual(checkTree(readRepo("layouts/tree.json")), []);
});

// ---------- #47: the top bar's row, sheet-tabs then cao-tree-bar (FR3.1-FR3.9) ----------
const topBar = (t) => nodeOf(t, "top-bar");
const treeBar = (t) => nodeOf(t, "cao-tree-bar");

test("#47: the real tree.json's top-bar row holds the fixture's tabs block (weight 1), then cao-tree-bar; it passes", () => {
  const tree = readRepo("layouts/tree.json");
  const fixtureTabs = nodeOf(readRepo(FIXTURE), "tabs");
  assert.deepEqual(
    nodeOf(tree, "work").children.map((c) => c.id),
    ["top-bar", "work-body", "status"],
  );
  assert.equal(topBar(tree).type, "row");
  assert.deepEqual(topBar(tree).size, fixtureTabs.size, "the row takes the tabs block's 46 px");
  assert.deepEqual(
    topBar(tree).children.map((c) => c.id),
    ["tabs", "cao-tree-bar"],
  );
  assert.deepEqual(nodeOf(tree, "tabs"), { ...fixtureTabs, size: { weight: 1 } }, "sheet-tabs as Herdr ships it, never patched");
  const { treeSessions, ...sessionsProps } = nodeOf(tree, "cao-sessions").content.props;
  assert.equal(treeSessions, true);
  assert.deepEqual(treeBar(tree), {
    id: "cao-tree-bar",
    type: "block",
    size: { px: 210 },
    window_drag: true,
    content: { mod: "cao-window-side", props: { ...sessionsProps, section: "bar" } },
  });
  assert.deepEqual(checkTree(tree), []);
});

test("#47 (FR3.6): a tabs block in the row that differs from the fixture's, other than its size, fails rule 1", () => {
  for (const change of [
    (t) => (nodeOf(t, "tabs").content = { mod: "sheet-tabs", props: { x: 1 } }),
    (t) => (nodeOf(t, "tabs").window_drag = false),
    (t) => (nodeOf(t, "tabs").content.mod = "cao-window-tabs"),
  ]) {
    const problems = checkTree(treeWith(change));
    assert.ok(
      problems.some((p) => /differs from test\/fixtures\/main-0\.1\.21\.json at .*tabs/.test(p)),
      problems.join("\n"),
    );
  }
  assert.ok(
    checkTree(treeWith((t) => (topBar(t).size = { px: 50 }))).some((p) => /differs from .* at .*tabs.*size/.test(p)),
    "the row's size is the tabs block's",
  );
});

test("#47 (FR3.1, FR3.5, FR3.7): cao-tree-bar missing, not cao-window-side, not section bar or not window_drag fails", () => {
  const gone = checkTree(treeWith((t) => (topBar(t).children = topBar(t).children.filter((c) => c.id !== "cao-tree-bar"))));
  assert.ok(gone.includes('no block "cao-tree-bar" in the top-bar row'), gone.join("\n"));
  const noRow = checkTree(treeWith((t) => (nodeOf(t, "work").children[0] = nodeOf(readRepo(FIXTURE), "tabs"))));
  assert.ok(noRow.includes('no block "cao-tree-bar" in the top-bar row'), noRow.join("\n"));
  assert.ok(
    checkTree(treeWith((t) => (treeBar(t).content.mod = "cao-window-tabs"))).includes(
      "cao-tree-bar: runs cao-window-tabs, want cao-window-side",
    ),
  );
  assert.deepEqual(checkTree(treeWith((t) => (treeBar(t).content.props.section = "sessions"))), [
    'cao-tree-bar: section is "sessions", want "bar"',
  ]);
  assert.deepEqual(checkTree(treeWith((t) => delete treeBar(t).window_drag)), ["cao-tree-bar: window_drag is not true"]);
  assert.deepEqual(checkTree(treeWith((t) => (treeBar(t).content.props.quietMinutes = 1))), [
    "cao-tree-bar: prop quietMinutes differs from cao-sessions",
  ]);
});

test("#47: cao-tree-bar setting treeSessions still fails: one mod shows and hides the panel", () => {
  for (const value of [true, false])
    assert.deepEqual(checkTree(treeWith((t) => (treeBar(t).content.props.treeSessions = value))), [
      "cao-tree-bar: treeSessions is set; only cao-sessions sets it",
    ]);
});

// main is Herdr's own layout (the fixture), not shipped here
test("#47 (FR3.8): layouts main and focus stay as they were: no top-bar, no cao-tree-bar", () => {
  for (const f of [FIXTURE, "layouts/focus.json"]) {
    const l = readRepo(f);
    assert.equal(nodeOf(l, "top-bar"), undefined, f);
    assert.equal(nodeOf(l, "cao-tree-bar"), undefined, f);
  }
});
