// Every new-code module is loaded by the test run, so node's coverage report lists each one even where
// `--test-coverage-include-all` does not exist (Node 24): an untested file then shows its uncovered lines
// instead of dropping out of the 80% floor.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CHECKS, newCodeFiles, testFiles } from "../checks.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const manifest = JSON.parse(fs.readFileSync(path.join(repo, "upstream-manifest.json"), "utf8"));
const ported = manifest.files.map((f) => f.local);

test("every new-code module loads without running a command-line entry point", async () => {
  const files = newCodeFiles(repo, ported, { withTests: false });
  assert.ok(files.length >= 8, files.join(", "));
  for (const f of files) await import(pathToFileURL(path.join(repo, f)).href);
});

test("a non-ported lib/*.js is new code (lint and coverage reach it); ported lib files and lib tests are not", () => {
  const files = newCodeFiles(repo, ported);
  assert.ok(files.includes("lib/tree.js"), files.join(", "));
  assert.ok(!files.includes("lib/logic.js"), "ported");
  assert.ok(!files.some((f) => f.startsWith("lib/") && !f.endsWith(".js")), "only lib/*.js");
  assert.ok(newCodeFiles(repo, ported, { withTests: false }).includes("lib/tree.js"), "measured by the coverage run");
});

test("the coverage check uses only flags every supported Node accepts", () => {
  const src = CHECKS.find((c) => c.name === "unit tests and coverage").run.toString();
  assert.doesNotMatch(src, /--test-coverage-include-all/);
  assert.match(src, /--test-coverage-lines=80/);
});

test("node --test gets test files, never a directory (Node 24 runs a directory as a file)", () => {
  const files = testFiles(repo);
  assert.ok(files.length >= 9, files.join(", "));
  for (const f of files) assert.match(f, /^scripts\/test\/[^/]+\.test\.mjs$/);
  assert.ok(files.includes("scripts/test/coverage-all.test.mjs"));
  const src = CHECKS.find((c) => c.name === "unit tests and coverage").run.toString();
  assert.doesNotMatch(src, /"scripts\/test\/"/);
  const pkg = JSON.parse(fs.readFileSync(path.join(repo, "package.json"), "utf8"));
  assert.doesNotMatch(pkg.scripts["test:unit"], /scripts\/test\/(\s|$)/);
});
