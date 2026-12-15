// The moved-files manifest (FR11.1, gate R-03): which files here were moved from `cfg`, from where, at which commit,
// and their sha256 there. A file changed here says why in `changed`; a changed file that takes comments (anything
// but JSON) also carries the notice line near its top.
import fs from "node:fs";
import path from "node:path";
import { hashFile } from "./manifest.mjs";
import { HERDR_TYPE_FILES } from "./release/tarball.mjs";

// The five mods moved from cfg; shipped as they are (mods/<mod>/), not bundled.
export const MOVED_MODS = ["focus-status", "files-key", "changes-key", "worktree-key", "teardown-key"];

export const movedNotice = (commit) => `Changed by herdr-config from cfg ${commit}`;
const NOTICE_LINES = 5;

const isEntry = (e) =>
  e &&
  typeof e.local === "string" &&
  typeof e.cfg === "string" &&
  /^[0-9a-f]{64}$/.test(e.sha256 ?? "") &&
  (e.changed === undefined || typeof e.changed === "string");

export function loadMoved(file) {
  let m;
  try {
    m = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    throw new Error(`${file}: cannot read the moved-files manifest: ${e.message}`, { cause: e });
  }
  if (typeof m?.source?.commit !== "string" || !Array.isArray(m.roots) || !Array.isArray(m.files) || !m.files.every(isEntry))
    throw new Error(`${file}: not a moved-files manifest (want source.commit, roots, files: [{local, cfg, sha256, changed?}])`);
  return m;
}

// Every file under the moved roots (a root ending in / is a folder), as repository paths.
function underRoots(root, roots) {
  const out = [];
  for (const r of roots) {
    const at = path.join(root, r);
    if (!r.endsWith("/")) {
      if (fs.existsSync(at)) out.push(r);
      continue;
    }
    if (!fs.existsSync(at)) continue;
    for (const f of fs.readdirSync(at, { recursive: true }))
      if (fs.statSync(path.join(at, f)).isFile() && !HERDR_TYPE_FILES.includes(path.basename(f)))
        out.push(`${r}${f.split(path.sep).join("/")}`);
  }
  return out.sort();
}

// One problem line per failing file; an empty list is a pass.
export function checkMoved(root, manifest) {
  const { commit } = manifest.source;
  const problems = [];
  for (const { local, cfg, sha256, changed } of manifest.files) {
    const file = path.join(root, local);
    if (!fs.existsSync(file)) {
      problems.push(`${local}: listed in moved-files.json but missing`);
      continue;
    }
    if (changed === undefined) {
      if (hashFile(file) !== sha256) problems.push(`${local}: differs from cfg's ${cfg} at ${commit} and is not marked changed`);
      continue;
    }
    if (hashFile(file) === sha256) problems.push(`${local}: marked changed but equals cfg's ${cfg} at ${commit}`);
    if (!changed.trim()) problems.push(`${local}: marked changed with no reason`);
    else if (
      !local.endsWith(".json") &&
      !fs
        .readFileSync(file, "utf8")
        .split("\n", NOTICE_LINES)
        .some((l) => l.includes(movedNotice(commit)))
    )
      problems.push(`${local}: changed from cfg but has no notice "${movedNotice(commit)}"`);
  }
  const listed = new Set(manifest.files.map((f) => f.local));
  for (const f of underRoots(root, manifest.roots))
    if (!listed.has(f)) problems.push(`${f}: under a moved path but not in moved-files.json`);
  return problems;
}
