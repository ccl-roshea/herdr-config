// Layout check: layouts/cao.json names only CAO mods that exist, on machine cao-local, keeps Herdr's own brand
// row, and never the unported brand or toast mods; no other shipped layout runs a CAO mod.
import fs from "node:fs";
import path from "node:path";

const CAO_MOD = /^cao-window-/;
const NOT_SHIPPED = new Set(["cao-window-brand", "cao-window-toast"]);

function blocks(node, out = []) {
  if (node?.content?.mod) out.push(node);
  for (const child of node?.children ?? []) blocks(child, out);
  return out;
}

// modExists(mod) says whether mods/<mod> or dist/mods/<mod> is a folder.
export function checkCaoLayout(layout, modExists) {
  const all = blocks(layout);
  const problems = [];
  if (!all.some((b) => b.id === "brand" && !CAO_MOD.test(b.content.mod))) problems.push(`no block "brand" of Herdr's own`);
  for (const { id, content } of all) {
    if (!CAO_MOD.test(content.mod)) continue;
    if (NOT_SHIPPED.has(content.mod)) {
      problems.push(`${id}: ${content.mod} is not shipped`);
      continue;
    }
    if (!modExists(content.mod)) problems.push(`${id}: mod ${content.mod} has no folder in mods/ or dist/mods/`);
    if (content.props?.machine !== "cao-local")
      problems.push(`${id}: machine is ${JSON.stringify(content.props?.machine)}, want "cao-local"`);
  }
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
      problems.push(
        ...(rel === "layouts/cao.json" ? checkCaoLayout(layout, modExists).map((p) => `${rel}: ${p}`) : checkOtherLayout(layout, rel)),
      );
    } catch (e) {
      problems.push(e.message);
    }
  }
  return problems;
}
