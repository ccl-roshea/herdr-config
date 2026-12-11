import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildManifest, hashFile, loadManifest, portedPaths } from "../lib/manifest.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "manifest-test-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (rel, data) => {
  const p = path.join(tmp, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, data);
  return p;
};
const sha = (data) => createHash("sha256").update(data).digest("hex");

test("hashFile hashes the bytes as they are: CRLF and a BOM are not normalised", () => {
  const crlf = Buffer.from("a\r\nb\r\n");
  const bom = Buffer.from("﻿x\n");
  assert.equal(hashFile(put("crlf.txt", crlf)), sha(crlf));
  assert.equal(hashFile(put("bom.txt", bom)), sha(bom));
  assert.notEqual(hashFile(put("lf.txt", "a\nb\n")), sha(crlf));
});

test("loadManifest reads the entries and portedPaths lists their local paths", () => {
  const entries = [
    { upstream: "lib/a.js", local: "lib/a.js", sha256: "0".repeat(64) },
    { upstream: "install.sh", local: "scripts/bundle.sh", sha256: "1".repeat(64) },
  ];
  const p = put("m1.json", JSON.stringify({ source: { tag: "v2.6.0" }, files: entries }));
  const m = loadManifest(p);
  assert.deepEqual(m.files, entries);
  assert.deepEqual(portedPaths(m), ["lib/a.js", "scripts/bundle.sh"]);
});

test("loadManifest refuses a file that is not a manifest, naming the file", () => {
  assert.throws(() => loadManifest(put("bad1.json", "{not json")), /bad1\.json/);
  assert.throws(() => loadManifest(put("bad2.json", JSON.stringify({ files: [{ local: "x" }] }))), /bad2\.json/);
  assert.throws(
    () => loadManifest(put("bad3.json", JSON.stringify({ files: [{ upstream: "a", local: "a", sha256: "zz" }] }))),
    /bad3\.json/,
  );
  assert.throws(() => loadManifest(path.join(tmp, "missing.json")), /missing\.json/);
});

test("buildManifest records upstream path, local path and the upstream file's sha256", () => {
  const up = path.join(tmp, "up");
  put("up/lib/a.js", "export const a = 1;\n");
  put("up/install.sh", "#!/bin/sh\n");
  const m = buildManifest(up, ["scripts/bundle.sh", "lib/a.js"], { "scripts/bundle.sh": "install.sh" });
  assert.deepEqual(m.files, [
    { upstream: "lib/a.js", local: "lib/a.js", sha256: sha("export const a = 1;\n") },
    { upstream: "install.sh", local: "scripts/bundle.sh", sha256: sha("#!/bin/sh\n") },
  ]);
  assert.equal(m.source.commit, "1e8ca3aef851dca6694c626f354f654ca3c9f53b");
});

test("buildManifest fails when a local path has no upstream file", () => {
  assert.throws(() => buildManifest(path.join(tmp, "up"), ["lib/none.js"]), /lib\/none\.js/);
});
