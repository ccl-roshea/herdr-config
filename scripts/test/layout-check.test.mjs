import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkCaoLayout, checkLayouts, checkOtherLayout, checkTreeLayout } from "../lib/layout-check.mjs";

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

test("tree.json holds the CAO blocks where the spec puts them, with cao.json's props", () => {
  const tree = readRepo("layouts/tree.json");
  const caoProps = nodeOf(readRepo("layouts/cao.json"), "cao-sessions").content.props;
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
    ["tabs", "work-body", "status"],
  );
  assert.deepEqual(nodeOf(tree, "status").size, { px: 28 });
  assert.deepEqual(
    nodeOf(tree, "sheet").children.map((c) => c.id),
    ["main", "panel", "cao-window-panel"],
  );
  assert.equal(tree.title, undefined);
});

// U5 (NFR4.2): tree-side picks the supervisor as cao does, so its two profile lists equal every CAO block's.
const modBlocks = (node) => [...(node?.content?.mod ? [node] : []), ...(node?.children ?? []).flatMap(modBlocks)];
test("tree.json: tree-side's hiddenRootProfiles and talkableProfiles equal every cao-window-* block's in tree.json and cao.json", () => {
  const side = nodeOf(readRepo("layouts/tree.json"), "agents").content.props;
  const cao = ["layouts/tree.json", "layouts/cao.json"].flatMap((f) =>
    modBlocks(readRepo(f)).filter((b) => /^cao-window-/.test(b.content.mod)),
  );
  assert.ok(cao.length >= 6, `${cao.length} CAO blocks`);
  for (const b of cao) {
    assert.deepEqual(side.hiddenRootProfiles, b.content.props.hiddenRootProfiles, b.id);
    assert.deepEqual(side.talkableProfiles, b.content.props.talkableProfiles, b.id);
  }
});

test("checkLayouts checks layouts/tree.json with the tree rules, not the only-cao.json rule", () => {
  const root = path.join(tmp, "tree-repo");
  fs.mkdirSync(path.join(root, "layouts"), { recursive: true });
  for (const m of ["cao-window-side", "cao-window-status", "cao-window-panel", "tree-side"])
    fs.mkdirSync(path.join(root, "dist/mods", m), { recursive: true });
  fs.cpSync(path.join(repo, FIXTURE), path.join(root, FIXTURE));
  fs.writeFileSync(path.join(root, "layouts/cao.json"), JSON.stringify(layout(brand, side())));
  fs.cpSync(path.join(repo, "layouts/tree.json"), path.join(root, "layouts/tree.json"));
  assert.deepEqual(checkLayouts(root, []), []);
  fs.writeFileSync(path.join(root, "layouts/tree.json"), JSON.stringify(treeWith((t) => (nodeOf(t, "agents").content.mod = "sheet-side"))));
  assert.deepEqual(checkLayouts(root, []), ["layouts/tree.json: agents: runs sheet-side, want tree-side"]);
  fs.rmSync(path.join(root, FIXTURE));
  assert.match(checkLayouts(root, []).join("\n"), /test\/fixtures\/main-0\.1\.21\.json: missing/);
});

// U6 (NFR4.2, CT4): treeSessions turns on the Sessions block's buttons, polls and panel sync in `tree` only.
test("TL6.1: the real tree.json and cao.json pass the treeSessions rule", () => {
  assert.deepEqual(checkTree(readRepo("layouts/tree.json")), []);
  assert.deepEqual(checkCaoLayout(readRepo("layouts/cao.json"), all), []);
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
  assert.deepEqual(ids, ["sidebar-top", "spaces", "agents", "sidebar-footer", "tabs", "files", "changes", "cao-window-panel", "status"]);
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

test("TL6.4: cao.json with treeSessions on any block fails", () => {
  const cao = readRepo("layouts/cao.json");
  nodeOf(cao, "cao-sessions").content.props.treeSessions = true;
  assert.deepEqual(checkCaoLayout(cao, all), ["cao-sessions: treeSessions is set; only layouts/tree.json sets it"]);
  assert.deepEqual(checkCaoLayout(layout(brand, block("s", "cao-window-side", { machine: "cao-local", treeSessions: false })), all), [
    "s: treeSessions is set; only layouts/tree.json sets it",
  ]);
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
