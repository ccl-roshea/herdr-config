// The one `gh release create` (NFR3.2, NFR3.5, NFR3.6, NFR3.9) and the text a late failure prints.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lateFailureText, publishArgs } from "../lib/release/publish.mjs";

const SHA = "a".repeat(40);
const HASH = "b".repeat(64);
const base = { version: "v0.1.0", file: "/tmp/x/herdr-config-v0.1.0.tar.gz", sha: SHA, sha256: HASH, repo: "o/n" };

test("the first release: the tag made by gh at the sha, the sha256 line first in the notes, generated notes, no start tag", () => {
  assert.deepEqual(publishArgs({ ...base, previousTag: null }), [
    "release",
    "create",
    "v0.1.0",
    "/tmp/x/herdr-config-v0.1.0.tar.gz",
    "--target",
    SHA,
    "--title",
    "v0.1.0",
    "--notes",
    `sha256: ${HASH}`,
    "--generate-notes",
    "--repo",
    "o/n",
  ]);
});

test("a later release starts its generated notes at the previous tag", () => {
  const args = publishArgs({ ...base, version: "v0.2.0", previousTag: "v0.1.0" });
  assert.deepEqual(args.slice(-5), ["--generate-notes", "--notes-start-tag", "v0.1.0", "--repo", "o/n"]);
  assert.equal(args[2], "v0.2.0");
  assert.ok(!args.includes("--token"));
});

test("a late failure names the tag, what failed, and both cleanup commands for the supervisor", () => {
  const text = lateFailureText("v0.1.0", "gh release create exited 1: HTTP 502", "o/n");
  assert.match(text, /v0\.1\.0/);
  assert.match(text, /gh release create exited 1: HTTP 502/);
  assert.match(text, /^ {2}gh release delete v0\.1\.0 --yes --repo o\/n$/m);
  assert.match(text, /^ {2}git push --delete origin v0\.1\.0$/m);
});
