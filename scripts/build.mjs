// npm run build: bundles each mod in BUILD_MODS into dist/mods/<mod>/ with the ported bundler (scripts/bundle.sh).
// Writes only under dist/; never imports or runs the code it bundles.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Later Units append their mod here.
export const BUILD_MODS = ["cao-window-side", "cao-window-status", "cao-window-tabs", "cao-window-panel", "tree-side"];

const byteOrder = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
const files = (dir, keep) =>
  fs
    .readdirSync(dir)
    .filter(keep)
    .sort(byteOrder)
    .map((f) => path.join(dir, f));

// lib/*.js, then the mod's other .js, then its main.js: the order upstream's bundle_mod used, sorted by bytes
// here so neither the shell's glob nor the locale decides it.
export function bundleFileList(root, mod) {
  const modDir = path.join(root, "mods", mod);
  return [
    ...files(path.join(root, "lib"), (f) => f.endsWith(".js")),
    ...files(modDir, (f) => f.endsWith(".js") && f !== "main.js"),
    ...files(modDir, (f) => f === "main.js"),
  ];
}

export function buildMods(root, { mods = BUILD_MODS, env = process.env } = {}) {
  for (const mod of mods) {
    const src = path.join(root, "mods", mod);
    if (!fs.existsSync(path.join(src, "mod.json"))) throw new Error(`${mod}: no mod.json in mods/${mod}`);
    const r = spawnSync("sh", [path.join(root, "scripts/bundle.sh"), ...bundleFileList(root, mod)], {
      encoding: "utf8",
      env: { ...env, LC_ALL: "C" },
      maxBuffer: 64 * 1024 * 1024,
    });
    if (r.error) throw new Error(`${mod}: cannot run the bundler: ${r.error.message}`);
    if (r.status !== 0) throw new Error(`${mod}: the bundler exited ${r.status}: ${r.stderr.trim()}`);
    const out = path.join(root, "dist/mods", mod);
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, "main.js"), r.stdout);
    for (const f of files(src, (f) => f === "mod.json" || f.endsWith(".svg"))) fs.copyFileSync(f, path.join(out, path.basename(f)));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    buildMods(path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."));
    console.log(`built ${BUILD_MODS.join(", ")} into dist/mods/`);
  } catch (e) {
    console.error(`build: ${e.message}`);
    process.exit(1);
  }
}
