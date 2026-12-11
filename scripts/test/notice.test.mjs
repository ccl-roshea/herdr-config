import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NOTICE_PREFIX, checkNotices } from "../lib/notice.mjs";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "notice-test-"));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const put = (rel, data) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), data);
};
const sha = (data) => createHash("sha256").update(data).digest("hex");
const manifest = (...pairs) => ({ files: pairs.map(([local, original]) => ({ upstream: local, local, sha256: sha(original) })) });

test("an unchanged ported file passes", () => {
  put("lib/a.js", "export const a = 1;\n");
  assert.deepEqual(checkNotices(root, manifest(["lib/a.js", "export const a = 1;\n"])), []);
});

test("a changed file without a notice fails, naming the file", () => {
  put("lib/b.js", "export const b = 2;\n");
  const problems = checkNotices(root, manifest(["lib/b.js", "export const b = 1;\n"]));
  assert.equal(problems.length, 1);
  assert.match(problems[0], /lib\/b\.js/);
  assert.match(problems[0], /notice/);
});

test("a changed file with the notice in its first 5 lines passes; on line 6 it fails", () => {
  put("lib/c.js", `#!/bin/sh\n// ${NOTICE_PREFIX} examples/herdr-app-cao-window: x.\nexport const c = 2;\n`);
  assert.deepEqual(checkNotices(root, manifest(["lib/c.js", "export const c = 1;\n"])), []);
  put("lib/d.js", `1\n2\n3\n4\n5\n// ${NOTICE_PREFIX}: late.\n`);
  assert.equal(checkNotices(root, manifest(["lib/d.js", "x"])).length, 1);
});

test("a changed JSON file needs a sibling <file>.notice holding the notice", () => {
  put("mods/m/mod.json", '{"id":"m2"}\n');
  const m = manifest(["mods/m/mod.json", '{"id":"m"}\n']);
  assert.match(checkNotices(root, m)[0], /mods\/m\/mod\.json/);
  put("mods/m/mod.json.notice", `${NOTICE_PREFIX} examples/herdr-app-cao-window: id changed.\n`);
  assert.deepEqual(checkNotices(root, m), []);
});

test("a manifest file that is missing (renamed or deleted) fails, naming it", () => {
  const problems = checkNotices(root, manifest(["lib/gone.js", "x"]));
  assert.equal(problems.length, 1);
  assert.match(problems[0], /lib\/gone\.js/);
  assert.match(problems[0], /missing/);
});

test("CRLF and BOM bytes are compared as they are", () => {
  put("lib/crlf.js", "a\r\nb\r\n");
  assert.deepEqual(checkNotices(root, manifest(["lib/crlf.js", "a\r\nb\r\n"])), []);
  assert.equal(checkNotices(root, manifest(["lib/crlf.js", "a\nb\n"])).length, 1, "LF upstream, CRLF here is a change");
});
