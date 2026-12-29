// #68: the layout `cao` and the mod `cao-window-tabs` are gone from what the release packs, and `tree` keeps both
// icons. Why: `tree` replaced `cao`; a leftover file or key would ship a layout nobody uses. Reads the repo's index,
// keys.json, build.mjs and lib/tree.js only; never builds, packs or runs a mod.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BUILD_MODS } from "../build.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

// what `git archive` of the next commit packs: the index
function tracked() {
  const r = spawnSync("git", ["-C", repo, "ls-files"], { encoding: "utf8" });
  assert.equal(r.status, 0, `git ls-files: ${r.stderr}`);
  return r.stdout.trim().split("\n");
}

// the files buildMods (scripts/build.mjs) writes: main.js, then mod.json and the .svg copied from mods/<mod>/
const distFiles = () =>
  BUILD_MODS.flatMap((m) => [
    `dist/mods/${m}/main.js`,
    ...fs
      .readdirSync(path.join(repo, "mods", m))
      .filter((f) => f === "mod.json" || f.endsWith(".svg"))
      .map((f) => `dist/mods/${m}/${f}`),
  ]);

test("#68: the repo packs no layouts/cao.json and nothing under mods/cao-window-tabs/", () => {
  const files = tracked();
  assert.ok(!files.includes("layouts/cao.json"), "layouts/cao.json is tracked");
  assert.deepEqual(
    files.filter((f) => f.startsWith("mods/cao-window-tabs/")),
    [],
  );
});

test("#68: config/keys.json has no layout:cao; its sections are global, terminal, layout:focus, layout:main, layout:tree", () => {
  const keys = JSON.parse(fs.readFileSync(path.join(repo, "config/keys.json"), "utf8"));
  assert.equal(Object.hasOwn(keys, "layout:cao"), false);
  assert.deepEqual(Object.keys(keys), ["global", "terminal", "layout:focus", "layout:main", "layout:tree"]);
});

test("#68: the build makes nothing under dist/mods/cao-window-tabs/ and ships both icons in dist/mods/cao-window-side/", () => {
  const dist = distFiles();
  assert.deepEqual(
    dist.filter((f) => f.startsWith("dist/mods/cao-window-tabs/")),
    [],
  );
  assert.ok(dist.includes("dist/mods/cao-window-side/flows.svg"), "no dist/mods/cao-window-side/flows.svg");
  assert.ok(dist.includes("dist/mods/cao-window-side/workflows.svg"), "no dist/mods/cao-window-side/workflows.svg");
});

test("#68 (FR3.2, R-03): lib/tree.js names both icons in cao-window-side, and every .svg it names is built", () => {
  const icons = [...fs.readFileSync(path.join(repo, "lib/tree.js"), "utf8").matchAll(/mods\/[\w-]+\/[\w-]+\.svg/g)].map((m) => m[0]);
  assert.ok(icons.includes("mods/cao-window-side/flows.svg"), "lib/tree.js does not name mods/cao-window-side/flows.svg");
  assert.ok(icons.includes("mods/cao-window-side/workflows.svg"), "lib/tree.js does not name mods/cao-window-side/workflows.svg");
  const dist = distFiles();
  for (const icon of icons) assert.ok(dist.includes(`dist/${icon}`), `dist/${icon} is not built`);
});

// #72: no layout runs cao-window-side with section "agents" since #68, so the section and the three icons only it drew
// are gone. Why: code and installed files that nothing reaches.
test("#72: the repo packs no crown or pin icon, and cao-window-side has no agents section", () => {
  const files = tracked();
  for (const f of ["crown.svg", "pin-filled.svg", "pin-tilted.svg"])
    assert.ok(!files.includes(`mods/cao-window-side/${f}`), `mods/cao-window-side/${f} is tracked`);
  assert.deepEqual(
    distFiles().filter((f) => /\/(crown|pin-filled|pin-tilted)\.svg$/.test(f)),
    [],
  );
  const src = fs.readFileSync(path.join(repo, "mods/cao-window-side/main.js"), "utf8");
  for (const gone of ["tickAgents", "agentsBody", "agentRowView", "cao-agents", "crownIcon", "pinIcon", '=== "agents"'])
    assert.ok(!src.includes(gone), `mods/cao-window-side/main.js still has ${gone}`);
});
