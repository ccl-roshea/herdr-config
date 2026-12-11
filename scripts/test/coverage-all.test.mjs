// Every new-code module is loaded by the test run, so node's coverage report lists each one even where
// `--test-coverage-include-all` does not exist (Node 24): an untested file then shows its uncovered lines
// instead of dropping out of the 80% floor.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CHECKS, newCodeFiles } from "../checks.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const manifest = JSON.parse(fs.readFileSync(path.join(repo, "upstream-manifest.json"), "utf8"));
const ported = manifest.files.map((f) => f.local);

test("every new-code module loads without running a command-line entry point", async () => {
  const files = newCodeFiles(repo, ported, { withTests: false });
  assert.ok(files.length >= 8, files.join(", "));
  for (const f of files) await import(pathToFileURL(path.join(repo, f)).href);
});

test("the coverage check uses only flags every supported Node accepts", () => {
  const src = CHECKS.find((c) => c.name === "unit tests and coverage").run.toString();
  assert.doesNotMatch(src, /--test-coverage-include-all/);
  assert.match(src, /--test-coverage-lines=80/);
});
