import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import config, { IGNORES } from "../../eslint.config.js";
import { newCodeFiles } from "../checks.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const manifest = JSON.parse(fs.readFileSync(path.join(repo, "upstream-manifest.json"), "utf8"));
const ported = manifest.files.map((f) => f.local);

test("the lint ignore list holds every ported path, every file moved from cfg, dist/ and node_modules/", () => {
  for (const p of ported) assert.ok(IGNORES.includes(p), p);
  const moved = JSON.parse(fs.readFileSync(path.join(repo, "moved-files.json"), "utf8")).files.map((f) => f.local);
  for (const p of moved) assert.ok(IGNORES.includes(p), p);
  assert.ok(IGNORES.includes("dist/**"));
  assert.ok(IGNORES.includes("node_modules/**"));
  assert.deepEqual(config[0], { ignores: IGNORES }, "the ignores are a global ignore block");
});

test("no new file is ignored, and new files are linted and covered", () => {
  const fresh = newCodeFiles(repo, ported);
  assert.ok(fresh.includes("scripts/check.mjs"));
  assert.ok(fresh.includes("scripts/test/check.test.mjs"));
  assert.ok(!fresh.includes("scripts/bundle.sh"));
  for (const f of fresh) assert.ok(!IGNORES.includes(f), f);
  const covered = newCodeFiles(repo, ported, { withTests: false });
  assert.ok(covered.every((f) => !f.startsWith("scripts/test/")));
  assert.ok(covered.includes("scripts/lib/notice.mjs"));
});
