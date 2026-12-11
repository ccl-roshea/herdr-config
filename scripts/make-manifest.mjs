// One-off: node scripts/make-manifest.mjs <upstream examples/herdr-app-cao-window dir>
// Writes upstream-manifest.json for the ported files (lib/, test/, mods/, layouts/cao-window.json, scripts/bundle.sh),
// hashing each file as it is upstream at the ported commit.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildManifest } from "./lib/manifest.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const upstream = process.argv[2];
if (!upstream || !fs.statSync(upstream, { throwIfNoEntry: false })?.isDirectory()) {
  console.error("usage: node scripts/make-manifest.mjs <upstream dir>");
  process.exit(2);
}

const walk = (rel) =>
  fs
    .readdirSync(path.join(root, rel), { withFileTypes: true })
    .flatMap((d) => (d.isDirectory() ? walk(`${rel}/${d.name}`) : [`${rel}/${d.name}`]))
    .filter((p) => !p.endsWith(".notice"));

const local = [...walk("lib"), ...walk("test"), ...walk("mods"), "layouts/cao-window.json", "scripts/bundle.sh"];
const manifest = buildManifest(upstream, local, { "scripts/bundle.sh": "install.sh" });
fs.writeFileSync(path.join(root, "upstream-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`upstream-manifest.json: ${manifest.files.length} files`);
