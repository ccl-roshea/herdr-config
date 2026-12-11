// The upstream manifest: which files here are ported from CAO, from where, and their sha256 at the ported commit.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const SOURCE = Object.freeze({
  repository: "https://github.com/awslabs/cli-agent-orchestrator",
  path: "examples/herdr-app-cao-window",
  tag: "v2.6.0",
  commit: "1e8ca3aef851dca6694c626f354f654ca3c9f53b",
});

// Bytes as they are on disk: no line-ending or BOM normalisation.
export const hashFile = (file) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");

const isEntry = (e) => e && typeof e.upstream === "string" && typeof e.local === "string" && /^[0-9a-f]{64}$/.test(e.sha256 ?? "");

export function loadManifest(file) {
  let m;
  try {
    m = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    throw new Error(`${file}: cannot read the manifest: ${e.message}`, { cause: e });
  }
  if (!Array.isArray(m?.files) || !m.files.every(isEntry)) {
    throw new Error(`${file}: not a manifest (want files: [{upstream, local, sha256}])`);
  }
  return m;
}

export const portedPaths = (manifest) => manifest.files.map((e) => e.local);

// renames maps a local path to its upstream path where they differ (scripts/bundle.sh comes from install.sh).
export function buildManifest(upstreamDir, localPaths, renames = {}) {
  const files = localPaths.map((local) => {
    const upstream = renames[local] ?? local;
    const file = path.join(upstreamDir, upstream);
    if (!fs.existsSync(file)) throw new Error(`${local}: no upstream file ${upstream}`);
    return { upstream, local, sha256: hashFile(file) };
  });
  files.sort((a, b) => (a.local < b.local ? -1 : a.local > b.local ? 1 : 0));
  return { source: { ...SOURCE }, files };
}
