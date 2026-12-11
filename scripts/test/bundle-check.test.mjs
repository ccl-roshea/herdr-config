import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkBundle } from "../lib/bundle-check.mjs";
import { buildMods } from "../build.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bundle-check-test-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test("a module with only host imports passes", () => {
  assert.deepEqual(checkBundle('import { exec } from "herdr";\nexport const a = 1;\n', "m/main.js"), []);
});

test("a relative import fails, naming the file", () => {
  const problems = checkBundle('import { a } from "./a.js";\n', "m/main.js");
  assert.equal(problems.length, 1);
  assert.match(problems[0], /m\/main\.js/);
  assert.match(problems[0], /relative import "\.\/a\.js"/);
  assert.equal(checkBundle('import "../side.js";\n', "x").length, 1, "a bare relative import");
  assert.equal(checkBundle('export * from "./b.js";\n', "x").length, 1, "a relative re-export");
  assert.equal(checkBundle('const m = await import("./c.js");\n', "x").length, 1, "a relative dynamic import");
});

test("a file that does not parse as a module fails, naming the file", () => {
  const problems = checkBundle("const = ;\n", "m/main.js");
  assert.equal(problems.length, 1);
  assert.match(problems[0], /m\/main\.js: does not parse/);
});

test('running the cao command fails: exec("cao", ...) and an argv whose first element is "cao"', () => {
  assert.equal(checkBundle('exec("cao", ["launch"]);\n', "x").length, 1);
  assert.equal(checkBundle('await herdr.exec("cao", []);\n', "x").length, 1, "a member exec");
  assert.equal(checkBundle('exec("env", ["cao", "launch"]);\n', "x").length, 1, "an argv array starting with cao, passed to exec");
  assert.equal(checkBundle('exec("sh", ["-c", "cao launch"]);\n', "x").length, 0, "shown as text in a later element: not argv[0]");
  assert.equal(checkBundle('exec(["cao", "launch"]);\n', "x").length, 1, "an argv array whose first element is cao");
  assert.match(checkBundle('exec("cao");\n', "m/main.js")[0], /m\/main\.js:1: runs the cao command/);
});

test("display text that names cao passes, as do regex .exec calls and curl", () => {
  const src = [
    "const line = `cao launch --headless --agents ${p}`;",
    'const parts = ["cao", "workflow", "run", w];',
    "const m = /x/.exec(line);",
    'exec("curl", ["-s", "http://127.0.0.1:9889/health"]);',
  ].join("\n");
  assert.deepEqual(checkBundle(src, "x"), []);
});

test("the real built dist/mods/cao-window-side/main.js passes", () => {
  const root = path.join(tmp, "repo");
  for (const rel of ["lib", "mods", "scripts/bundle.sh"]) fs.cpSync(path.join(repo, rel), path.join(root, rel), { recursive: true });
  buildMods(root);
  const main = path.join(root, "dist/mods/cao-window-side/main.js");
  assert.deepEqual(checkBundle(fs.readFileSync(main, "utf8"), "dist/mods/cao-window-side/main.js"), []);
});
