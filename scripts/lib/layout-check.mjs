// Layout check: layouts/cao.json and layouts/tree.json are each Herdr 0.1.21's `main` (the fixture) plus named edits,
// undone by one undoEdits and then compared deep-equal: cao's CAO blocks (checkCaoLayout), tree's CAO blocks and
// tree-side (checkTreeLayout), and (#47) tree's top-bar row: sheet-tabs untouched, then the cao-tree-bar block. CAO blocks name only CAO mods that exist, on machine cao-local, never the unported brand
// or toast mods; no other shipped layout runs a CAO mod. Why: the layouts follow the Herdr the hosts run (#23). Reads
// files, never writes one.
import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";

const CAO_MOD = /^cao-window-/;
const NOT_SHIPPED = new Set(["cao-window-brand", "cao-window-toast"]);

function blocks(node, out = []) {
  if (node?.content?.mod) out.push(node);
  for (const child of node?.children ?? []) blocks(child, out);
  return out;
}

// The tabs mod's RSIDE_BLOCK: its Schedules and Workflows buttons show and hide this block id.
const PANEL = "cao-window-panel";
// Props that may differ per block: which list a side block shows, the panel's dialog host, and (U6, CT4) the Sessions
// block's tree-only duties.
const PER_BLOCK = new Set(["section", "host", "treeSessions"]);
const TREE_SESSIONS = "treeSessions";

// Every cao-window-* block: shipped, its mod has a folder, on cao-local, and the props of the first CAO block apart
// from PER_BLOCK. modExists(mod) says whether mods/<mod> or dist/mods/<mod> is a folder.
function caoBlockProblems(all, modExists) {
  const problems = [];
  let first;
  for (const { id, content } of all) {
    if (!CAO_MOD.test(content.mod)) continue;
    if (NOT_SHIPPED.has(content.mod)) {
      problems.push(`${id}: ${content.mod} is not shipped`);
      continue;
    }
    if (!modExists(content.mod)) problems.push(`${id}: mod ${content.mod} has no folder in mods/ or dist/mods/`);
    if (content.props?.machine !== "cao-local")
      problems.push(`${id}: machine is ${JSON.stringify(content.props?.machine)}, want "cao-local"`);
    if (!first) first = { id, props: content.props ?? {} };
    else {
      const props = content.props ?? {};
      for (const key of new Set([...Object.keys(first.props), ...Object.keys(props)]))
        if (!PER_BLOCK.has(key) && JSON.stringify(props[key]) !== JSON.stringify(first.props[key]))
          problems.push(`${id}: prop ${key} differs from ${first.id}`);
    }
  }
  return problems;
}

const hiddenPanel = (all) => all.some((b) => b.id === PANEL && b.content.mod === PANEL && b.hidden === true);

// ---------- the 0.1.21 fixture, shared by layouts/cao.json and layouts/tree.json ----------

export const FIXTURE = "test/fixtures/main-0.1.21.json";
const nodeById = (node, id) => (node?.id === id ? node : (node?.children ?? []).map((c) => nodeById(c, id)).find(Boolean));

// The named edits a layout makes to the fixture. added: block ids the fixture does not have. replaced: a layout block
// id -> [fixture block id, ...keys]: with no keys the fixture block comes back whole; with keys only those come back,
// so the block's other keys (place, size, min, window_drag) must already be the fixture block's. wrapped: a row id -> the
// id of its child that stands in for it: undone, the row is that child with the row's size (#47: the top-bar row is
// sheet-tabs' 46 px, the tabs block in it the fixture's but for its size; the row's other children go).
const TREE_EDITS = {
  added: ["cao-sessions", PANEL],
  replaced: { status: ["work-bottom"], agents: ["agents", "size", "content"] },
  wrapped: { "top-bar": "tabs" },
};
// #47 (FR3.1, FR3.5, FR3.7): cao-window-side's `bar` section, in the top-bar row right of sheet-tabs.
const BAR = "cao-tree-bar";
// #23 (FR1.1-FR1.4, Q169 A, Q170 A): Sessions and Agents in spaces' and agents' places, the CAO tabs in tabs' place,
// the panel block after panel, status for work-bottom.
const CAO_EDITS = {
  added: [PANEL],
  replaced: {
    "cao-sessions": ["spaces", "id", "content"],
    "cao-agents": ["agents", "id", "content"],
    "cao-window-tabs": ["tabs", "id", "content"],
    status: ["work-bottom"],
  },
};
const CAO_NAMED = [...Object.keys(CAO_EDITS.replaced), ...CAO_EDITS.added];

// The layout with its edits undone. Returns a new tree; the input is left alone.
function undoEdits(node, fixture, edits) {
  const swap = edits.replaced[node?.id];
  if (swap) {
    const [from, ...keys] = swap;
    const was = nodeById(fixture, from);
    return keys.length ? { ...node, ...Object.fromEntries(keys.map((k) => [k, was?.[k]])) } : was;
  }
  const inner = edits.wrapped?.[node?.id] && node.children?.find((c) => c?.id === edits.wrapped[node.id]);
  if (inner) return { ...inner, size: node.size };
  if (!Array.isArray(node?.children)) return node;
  return { ...node, children: node.children.filter((c) => !edits.added.includes(c?.id)).map((c) => undoEdits(c, fixture, edits)) };
}

// Where a and b first differ, as a path whose array steps name the node id, or null when they are equal.
function firstDiff(a, b, where) {
  if (isDeepStrictEqual(a, b)) return null;
  if (a && b && typeof a === "object" && typeof b === "object" && Array.isArray(a) === Array.isArray(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const step = Array.isArray(a) ? `[${a[k]?.id ?? b[k]?.id ?? k}]` : `.${k}`;
      const found = firstDiff(a[k], b[k], `${where}${step}`);
      if (found) return found;
    }
  }
  return where;
}

// ---------- layouts/cao.json ----------

// layout: layouts/cao.json; fixture: Herdr 0.1.21's `main` (FIXTURE). Problem lines; an empty list is a pass.
export function checkCaoLayout(layout, fixture, modExists) {
  const problems = [];
  const at = firstDiff(undoEdits(layout, fixture, CAO_EDITS), fixture, "layout");
  if (at) problems.push(`differs from ${FIXTURE} at ${at} (outside the ${CAO_NAMED.join(", ")} blocks)`);
  // the edits must be made: the fixture alone, undone, equals itself
  for (const id of CAO_NAMED)
    if (!CAO_MOD.test(nodeById(layout, id)?.content?.mod ?? "")) problems.push(`no block "${id}" running a cao-window-* mod`);
  return [...problems, ...checkCaoBlocks(layout, modExists)];
}

// The CAO-block rules of layouts/cao.json, wherever its blocks sit.
export function checkCaoBlocks(layout, modExists) {
  const all = blocks(layout);
  const problems = caoBlockProblems(all, modExists);
  if (all.some((b) => b.content.mod === "cao-window-tabs") && !hiddenPanel(all))
    problems.push(`no hidden block "${PANEL}" running ${PANEL}, which the cao-window-tabs buttons open`);
  // U6 (CT4): `cao` stays as upstream, so no block there sets treeSessions, whatever its value.
  for (const { id, content } of all)
    if (Object.hasOwn(content.props ?? {}, TREE_SESSIONS)) problems.push(`${id}: ${TREE_SESSIONS} is set; only layouts/tree.json sets it`);
  return problems;
}

// ---------- layouts/tree.json (functional-spec.md, layout-check rules 1-6) ----------

const TREE_MOD = "tree-side";

// tree: layouts/tree.json; fixture: Herdr 0.1.21's `main` (FIXTURE). Problem lines; an empty list is a pass. Rule 1:
// tree.json with TREE_EDITS undone equals the fixture.
export function checkTreeLayout(tree, fixture, modExists) {
  const problems = [];
  const at = firstDiff(undoEdits(tree, fixture, TREE_EDITS), fixture, "layout");
  if (at) problems.push(`differs from ${FIXTURE} at ${at} (outside the agents, cao-sessions, status, ${PANEL} and top-bar blocks)`);
  const bar = nodeById(tree, "top-bar")?.children?.find((c) => c?.id === BAR);
  if (!bar) problems.push(`no block "${BAR}" in the top-bar row`);
  else {
    if (bar.content?.mod !== "cao-window-side") problems.push(`${BAR}: runs ${bar.content?.mod}, want cao-window-side`);
    else if (bar.content.props?.section !== "bar")
      problems.push(`${BAR}: section is ${JSON.stringify(bar.content.props?.section)}, want "bar"`);
    if (bar.window_drag !== true) problems.push(`${BAR}: window_drag is not true`);
  }
  const agents = nodeById(tree, "agents");
  if (agents?.content?.mod !== TREE_MOD) problems.push(`agents: runs ${agents?.content?.mod}, want ${TREE_MOD}`);
  else if (!modExists(TREE_MOD)) problems.push(`agents: mod ${TREE_MOD} has no folder in mods/ or dist/mods/`);
  const all = blocks(tree);
  problems.push(...caoBlockProblems(all, modExists));
  if (!hiddenPanel(all)) problems.push(`no hidden block "${PANEL}" running ${PANEL}`);
  // U6 (CT4): in `tree` the Sessions block polls the lists and shows the panel, so it must have the prop.
  if (nodeById(tree, "cao-sessions")?.content?.props?.[TREE_SESSIONS] !== true) problems.push(`cao-sessions: ${TREE_SESSIONS} is not true`);
  // Q112 B: a second block with the prop would poll the lists twice and fight over the panel, whatever its value.
  for (const { id, content } of all)
    if (id !== "cao-sessions" && Object.hasOwn(content.props ?? {}, TREE_SESSIONS))
      problems.push(`${id}: ${TREE_SESSIONS} is set; only cao-sessions sets it`);
  return problems;
}

export const checkOtherLayout = (layout, name) =>
  blocks(layout)
    .filter((b) => CAO_MOD.test(b.content.mod))
    .map((b) => `${name}: ${b.id} names ${b.content.mod}; only layouts/cao.json may run a CAO mod`);

// ported: repository paths that are upstream references (layouts/cao-window.json), not shipped layouts.
export function checkLayouts(root, ported) {
  const read = (rel) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(root, rel), "utf8"));
    } catch (e) {
      throw new Error(e.code === "ENOENT" ? `${rel}: missing` : `${rel}: not JSON: ${e.message}`, { cause: e });
    }
  };
  const modExists = (m) => ["mods", "dist/mods"].some((d) => fs.statSync(path.join(root, d, m), { throwIfNoEntry: false })?.isDirectory());
  const problems = [];
  const names = fs
    .readdirSync(path.join(root, "layouts"))
    .filter((f) => f.endsWith(".json"))
    .map((f) => `layouts/${f}`);
  for (const rel of ["layouts/cao.json", ...names.filter((n) => n !== "layouts/cao.json" && !ported.includes(n)).sort()]) {
    try {
      const layout = read(rel);
      if (rel === "layouts/cao.json") problems.push(...checkCaoLayout(layout, read(FIXTURE), modExists).map((p) => `${rel}: ${p}`));
      else if (rel === "layouts/tree.json") problems.push(...checkTreeLayout(layout, read(FIXTURE), modExists).map((p) => `${rel}: ${p}`));
      else problems.push(...checkOtherLayout(layout, rel));
    } catch (e) {
      problems.push(e.message);
    }
  }
  return problems;
}
