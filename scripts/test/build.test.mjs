import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BUILD_MODS, bundleFileList, buildMods } from "../build.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "build-test-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const listTree = (dir) =>
  fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => path.relative(dir, path.join(d.parentPath, d.name)))
    .sort();

// A small copy of the repository: the real lib, mods and bundler, so the build runs on what ships.
const copyRepo = (name) => {
  const root = path.join(tmp, name);
  for (const rel of ["lib", "mods", "scripts/bundle.sh"]) fs.cpSync(path.join(repo, rel), path.join(root, rel), { recursive: true });
  return root;
};

test("the build list is the side mod, then the status mod, then the tabs mod, then the panel mod, then the tree mod", () => {
  assert.deepEqual(BUILD_MODS, ["cao-window-side", "cao-window-status", "cao-window-tabs", "cao-window-panel", "tree-side"]);
});

test("the tree mod bundles the library (lib/tree.js with it), then its main.js", () => {
  const list = bundleFileList(repo, "tree-side").map((f) => path.relative(repo, f));
  assert.equal(list.at(-1), "mods/tree-side/main.js");
  assert.ok(list.includes("lib/tree.js"));
  assert.ok(
    list.slice(0, -1).every((f) => f.startsWith("lib/")),
    "the library comes first",
  );
});

test("the panel mod bundles the library, then dialog.js, sidebar.js, templates.js, then main.js", () => {
  const list = bundleFileList(repo, "cao-window-panel").map((f) => path.relative(repo, f));
  assert.deepEqual(
    list.filter((f) => f.startsWith("mods/")),
    [
      "mods/cao-window-panel/dialog.js",
      "mods/cao-window-panel/sidebar.js",
      "mods/cao-window-panel/templates.js",
      "mods/cao-window-panel/main.js",
    ],
  );
  assert.ok(
    list.slice(0, -4).every((f) => f.startsWith("lib/")),
    "the library comes first",
  );
});

test("the file list is lib/*.js, then the mod's other .js, then main.js, each group in byte order", () => {
  const root = path.join(tmp, "order");
  for (const f of ["lib/a.js", "lib/Z.js", "lib/b.test.mjs", "mods/m/main.js", "mods/m/z.js", "mods/m/B.js", "mods/m/mod.json"]) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), "");
  }
  assert.deepEqual(
    bundleFileList(root, "m").map((f) => path.relative(root, f)),
    ["lib/Z.js", "lib/a.js", "mods/m/B.js", "mods/m/z.js", "mods/m/main.js"],
  );
});

test("the build writes the side mod (main.js, mod.json, three drawings), the status mod (main.js, mod.json), the tabs mod (main.js, mod.json, two drawings), the panel mod and the tree mod (main.js, mod.json each), and nothing else anywhere", () => {
  const root = copyRepo("one");
  const before = listTree(root);
  buildMods(root);
  const added = listTree(root).filter((f) => !before.includes(f));
  assert.deepEqual(added, [
    "dist/mods/cao-window-panel/main.js",
    "dist/mods/cao-window-panel/mod.json",
    "dist/mods/cao-window-side/crown.svg",
    "dist/mods/cao-window-side/main.js",
    "dist/mods/cao-window-side/mod.json",
    "dist/mods/cao-window-side/pin-filled.svg",
    "dist/mods/cao-window-side/pin-tilted.svg",
    "dist/mods/cao-window-status/main.js",
    "dist/mods/cao-window-status/mod.json",
    "dist/mods/cao-window-tabs/flows.svg",
    "dist/mods/cao-window-tabs/main.js",
    "dist/mods/cao-window-tabs/mod.json",
    "dist/mods/cao-window-tabs/workflows.svg",
    "dist/mods/tree-side/main.js",
    "dist/mods/tree-side/mod.json",
  ]);
  for (const mod of BUILD_MODS) {
    const main = fs.readFileSync(path.join(root, "dist/mods", mod, "main.js"), "utf8");
    assert.doesNotMatch(main, /from\s+["']\.\.?\//, `${mod}: no relative import is left`);
    assert.match(main, /from "herdr"/, `${mod}: the host import stays`);
  }
});

test("a second build, from a different locale, is byte-identical and rebuilds from clean", () => {
  const root = copyRepo("twice");
  buildMods(root, { env: { ...process.env, LC_ALL: "en_US.UTF-8", LANG: "en_US.UTF-8" } });
  const first = fs.readFileSync(path.join(root, "dist/mods/cao-window-side/main.js"));
  fs.writeFileSync(path.join(root, "dist/mods/cao-window-side/stale.js"), "x");
  buildMods(root, { env: { ...process.env, LC_ALL: "C" } });
  assert.ok(first.equals(fs.readFileSync(path.join(root, "dist/mods/cao-window-side/main.js"))));
  assert.equal(fs.existsSync(path.join(root, "dist/mods/cao-window-side/stale.js")), false);
});

test("a bundler error fails the build with its message", () => {
  const root = copyRepo("broken");
  fs.writeFileSync(path.join(root, "scripts/bundle.sh"), "echo boom >&2; exit 3\n");
  assert.throws(() => buildMods(root), /boom/);
});

test("a mod with no mod.json is refused", () => {
  const root = copyRepo("nomodjson");
  fs.rmSync(path.join(root, "mods/cao-window-side/mod.json"));
  assert.throws(() => buildMods(root), /mod\.json/);
});
