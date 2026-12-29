// The `release docs` check (NFR5.1, NFR6.1, contract C7), in `npm test` after the build: the checklist template
// has boxes and fits one screen; every record in docs/release/checklists/ is named vX.Y.Z.md; the README's
// "Install layout" rows up to v0.3.0 equal C1's paths and targets and the files the build made or the tree has; the checklist,
// the release step file and the README keep the word rule (GLOSSARY.md).
import fs from "node:fs";
import path from "node:path";
import { RECORD_NAME, RECORDS_DIR, TEMPLATE_PATH, countBoxes } from "./checklist.mjs";
import { HERDR_TYPE_FILES } from "./tarball.mjs";

export const SCREEN_LINES = 40;
const mod = (name, files) => ({ src: `dist/mods/${name}/`, files, target: `mods/${name}/` });

// C1 paths_v0_1_0 (contract-summary.md), each target relative to Herdr's home: no script here names the operator's
// home, so a README target is checked as "~/" ... "herdr-app/" plus this. #68: as the tarball holds it now, not as
// v0.1.0 shipped it: the layout `cao` and the mod cao-window-tabs are gone, their two icons are cao-window-side's.
export const C1_V0_1_0 = [
  mod("cao-window-side", ["main.js", "mod.json", "crown.svg", "pin-filled.svg", "pin-tilted.svg", "flows.svg", "workflows.svg"]),
  mod("cao-window-status", ["main.js", "mod.json"]),
  mod("cao-window-panel", ["main.js", "mod.json"]),
];
// C1 paths_added_v0_2_0: the files moved from cfg, shipped from source. A target starting with / is that exact path
// (cfg installs the commands there); null is a path cfg chooses (the marketplace). settings.json is never shipped.
const moved = (name) => ({ src: `mods/${name}/`, files: ["main.js", "mod.json"], target: `mods/${name}/` });
const file = (src, target) => ({ src, files: [path.basename(src)], target });
export const C1_V0_2_0 = [
  ...["focus-status", "files-key", "changes-key", "worktree-key", "teardown-key"].map(moved),
  file("layouts/focus.json", "layouts/focus.json"),
  file("config/keys.json", "keys.json"),
  file("config/programs.json", "programs.json"),
  file("config/AGENTS.local.md", "AGENTS.local.md"),
  ...["handoff", "teardown", "herdr-recover"].map((c) => file(`bin/${c}`, `/usr/bin/${c}`)),
  {
    src: "claude-marketplace/",
    files: [".claude-plugin/marketplace.json", "plugins/herdr-recover/.claude-plugin/plugin.json", "plugins/herdr-recover/session-label"],
    target: null,
  },
];
// C1 paths_added_v0_3_0 (stage 2, contract CT1): the tree layout and its built Agents mod.
export const C1_V0_3_0 = [mod("tree-side", ["main.js", "mod.json"]), file("layouts/tree.json", "layouts/tree.json")];
const C1 = [
  ...C1_V0_1_0.map((c) => ({ ...c, from: "v0.1.0" })),
  ...C1_V0_2_0.map((c) => ({ ...c, from: "v0.2.0" })),
  ...C1_V0_3_0.map((c) => ({ ...c, from: "v0.3.0" })),
];
// shortcut: the home part of a README target is checked by its ends only (see above); a mistyped middle passes.
function targetOk(readmeTarget, target) {
  if (target === null) return readmeTarget !== "";
  if (target.startsWith("/")) return readmeTarget === target;
  return readmeTarget.startsWith("~/") && readmeTarget.endsWith(`/herdr-app/${target}`);
}
const targetWords = (target) => (target === null ? "a path cfg chooses" : target.startsWith("/") ? target : `<Herdr home>/${target}`);
export const WORD_FILES = [TEMPLATE_PATH, "docs/release/README.md", "README.md"];

const semver = (v) => (v.match(/^v(\d+)\.(\d+)\.(\d+)$/) ?? []).slice(1).map(Number);
const atOrBelow = (v, max) => {
  const [a, b] = [semver(v), semver(max)];
  if (a.length !== 3) return false;
  const i = a.findIndex((n, k) => n !== b[k]);
  return i === -1 || a[i] < b[i];
};
const unquote = (s) => s.replaceAll("`", "").trim();

// The "Install layout" table's rows whose From is at or below `version`, as {src, files, target}.
export function installRows(readme, version) {
  const at = readme.split("\n").findIndex((l) => /^#+ Install layout\s*$/.test(l));
  if (at === -1) return [];
  const rows = [];
  for (const line of readme.split("\n").slice(at + 1)) {
    if (line.startsWith("#")) break;
    if (!line.startsWith("| `")) continue;
    const [src, files, target, from] = line.split("|").slice(1, -1);
    if (!atOrBelow(unquote(from ?? ""), version)) continue;
    rows.push({ src: unquote(src), files: (files ?? "").split(",").map(unquote).filter(Boolean), target: unquote(target ?? "") });
  }
  return rows;
}

const sorted = (list) => [...list].sort();
const same = (a, b) => sorted(a).join() === sorted(b).join();

// The files a C1 source holds: a folder's files (at any depth) without Herdr's type files, or the file itself. Under
// dist/ they are what the build made; elsewhere what the tree has.
function built(root, src) {
  const at = path.join(root, src);
  if (!fs.existsSync(at)) return null;
  if (!src.endsWith("/")) return [path.basename(src)];
  return fs
    .readdirSync(at, { recursive: true })
    .map((f) => f.split(path.sep).join("/"))
    .filter((f) => fs.statSync(path.join(at, f)).isFile() && !HERDR_TYPE_FILES.includes(path.basename(f)));
}

// The README's rows and the files against C1's paths up to `version` (a v0.1.0 build never sees the v0.2.0 rows).
export function installProblems(root, readme, version = "v0.3.0") {
  const rows = installRows(readme, version);
  const paths = C1.filter((c) => atOrBelow(c.from, version));
  const problems = rows.filter((r) => !paths.some((c) => c.src === r.src)).map((r) => `README install table: ${r.src} is not in C1`);
  for (const c of paths) {
    const row = rows.find((r) => r.src === c.src);
    if (!row) {
      problems.push(`README install table: no row for ${c.src}`);
      continue;
    }
    if (!targetOk(row.target, c.target))
      problems.push(`README install table: ${c.src} links to ${row.target}, C1 says ${targetWords(c.target)}`);
    const made = built(root, c.src);
    const what = c.src.startsWith("dist/") ? "the build makes" : "the tree has";
    if (!made) problems.push(`${c.src} is missing${c.src.startsWith("dist/") ? ": run the build first" : ""}`);
    else if (!same(made, c.files)) problems.push(`${c.src}: ${what} ${sorted(made).join(", ")}, C1 lists ${sorted(c.files).join(", ")}`);
    if (made && !same(row.files, made))
      problems.push(`README install table: ${c.src} lists ${sorted(row.files).join(", ")}, ${what} ${sorted(made).join(", ")}`);
  }
  return problems;
}

// Prose only: fenced blocks and `code` spans are skipped (paths such as /flows and flows.svg are names, not words).
export function wordProblems(text, file) {
  let fenced = false;
  const problems = [];
  text.split("\n").forEach((raw, i) => {
    if (raw.trimStart().startsWith("```")) fenced = !fenced;
    if (fenced || raw.trimStart().startsWith("```")) return;
    const line = raw.replace(/`[^`]*`/g, "``");
    for (const m of line.matchAll(/\bsessions?\b/gi)) {
      const before = line.slice(0, m.index);
      const after = line.slice(m.index + m[0].length);
      if (/\b(CAO|CC) $/.test(before) || (m[0] === "Session" && after.startsWith(" name"))) continue;
      problems.push(`${file} line ${i + 1}: "${m[0]}" without CAO or CC (GLOSSARY.md)`);
    }
    for (const m of line.matchAll(/\bflows?\b/gi)) problems.push(`${file} line ${i + 1}: "${m[0]}": say Schedules for CAO's flows`);
  });
  return problems;
}

export function releaseDocsProblems(root) {
  const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
  const template = read(TEMPLATE_PATH);
  const problems = [];
  const boxes = countBoxes(template);
  if (boxes.ticked + boxes.unticked === 0) problems.push(`${TEMPLATE_PATH} has no boxes`);
  const lines = template.replace(/\n$/, "").split("\n").length;
  if (lines > SCREEN_LINES) problems.push(`${TEMPLATE_PATH} has ${lines} lines: more than one screen (${SCREEN_LINES})`);
  const dir = path.join(root, RECORDS_DIR);
  if (fs.existsSync(dir))
    for (const n of fs.readdirSync(dir).sort()) if (!RECORD_NAME.test(n)) problems.push(`${RECORDS_DIR}/${n} is not named vX.Y.Z.md`);
  problems.push(...installProblems(root, read("README.md")));
  for (const f of WORD_FILES) problems.push(...wordProblems(read(f), f));
  return problems;
}
