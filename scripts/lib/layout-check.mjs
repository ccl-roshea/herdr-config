// Layout check: layouts/cao.json names only CAO mods that exist, on machine cao-local, keeps Herdr's own brand
// row, and never the unported brand or toast mods; layouts/tree.json is Herdr 0.1.21's `main` (the fixture) plus the
// CAO blocks and tree-side (checkTreeLayout); no other shipped layout runs a CAO mod. Reads files, never writes one.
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

export function checkCaoLayout(layout, modExists) {
  const all = blocks(layout);
  const problems = [];
  if (!all.some((b) => b.id === "brand" && !CAO_MOD.test(b.content.mod))) problems.push(`no block "brand" of Herdr's own`);
  problems.push(...caoBlockProblems(all, modExists));
  if (all.some((b) => b.content.mod === "cao-window-tabs") && !hiddenPanel(all))
    problems.push(`no hidden block "${PANEL}" running ${PANEL}, which the cao-window-tabs buttons open`);
  // U6 (CT4): `cao` stays as upstream, so no block there sets treeSessions, whatever its value.
  for (const { id, content } of all)
    if (Object.hasOwn(content.props ?? {}, TREE_SESSIONS)) problems.push(`${id}: ${TREE_SESSIONS} is set; only layouts/tree.json sets it`);
  return problems;
}

// ---------- layouts/tree.json (functional-spec.md, layout-check rules 1-6) ----------

export const TREE_FIXTURE = "test/fixtures/main-0.1.21.json";
const TREE_MOD = "tree-side";
// The blocks tree.json adds to the fixture; `status` takes work-bottom's place and `agents` keeps its place.
const TREE_ADDED = new Set(["cao-sessions", PANEL]);
const nodeById = (node, id) => (node?.id === id ? node : (node?.children ?? []).map((c) => nodeById(c, id)).find(Boolean));

// Rule 1: tree.json with its changes undone: the added blocks out, work-bottom back for status, the fixture's agents
// content and size back. Returns a new tree; the input is left alone.
function undoTree(node, fixture) {
  if (node?.id === "status") return nodeById(fixture, "work-bottom");
  if (node?.id === "agents") {
    const was = nodeById(fixture, "agents");
    return { ...node, size: was?.size, content: was?.content };
  }
  if (!Array.isArray(node?.children)) return node;
  return { ...node, children: node.children.filter((c) => !TREE_ADDED.has(c?.id)).map((c) => undoTree(c, fixture)) };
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

// tree: layouts/tree.json; fixture: Herdr 0.1.21's `main` (TREE_FIXTURE). Problem lines; an empty list is a pass.
export function checkTreeLayout(tree, fixture, modExists) {
  const problems = [];
  const at = firstDiff(undoTree(tree, fixture), fixture, "layout");
  if (at) problems.push(`differs from ${TREE_FIXTURE} at ${at} (outside the agents, cao-sessions, status and ${PANEL} blocks)`);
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
      if (rel === "layouts/cao.json") problems.push(...checkCaoLayout(layout, modExists).map((p) => `${rel}: ${p}`));
      else if (rel === "layouts/tree.json")
        problems.push(...checkTreeLayout(layout, read(TREE_FIXTURE), modExists).map((p) => `${rel}: ${p}`));
      else problems.push(...checkOtherLayout(layout, rel));
    } catch (e) {
      problems.push(e.message);
    }
  }
  return problems;
}
