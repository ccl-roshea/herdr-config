// The refusals that touch nothing (NFR3.3, NFR3.4): one row each.
import { test } from "node:test";
import assert from "node:assert/strict";
import { driftProblems, refusals, versionProblem } from "../lib/release/refuse.mjs";

const GREEN = {
  branch: "main",
  clean: true,
  head: "a".repeat(40),
  originMain: "a".repeat(40),
  ahead: 0,
  behind: 0,
  tagLocal: false,
  tagRemote: false,
  previousTag: null,
  origin: "git@github.com:ccl-roshea/herdr-config.git",
  repo: "ccl-roshea/herdr-config",
};

test("an origin that is not a GitHub URL is refused, naming it", () => {
  assert.deepEqual(refusals("v0.1.0", { ...GREEN, origin: "https://gitlab.com/a/b.git", repo: null }), [
    "origin https://gitlab.com/a/b.git is not a GitHub URL (https://github.com/<owner>/<name> or git@github.com:<owner>/<name>)",
  ]);
});

test("after the suite: the branch, a clean tree and HEAD must be what they were", () => {
  const now = { branch: "main", clean: true, head: GREEN.head };
  assert.deepEqual(driftProblems(GREEN, now), []);
  assert.deepEqual(driftProblems(GREEN, { branch: "x", clean: false, head: "b".repeat(40) }), [
    "after the suite: the branch is x, not main",
    "after the suite: the working tree is not clean (git status --porcelain lists changes)",
    `after the suite: HEAD moved from ${GREEN.head} to ${"b".repeat(40)}`,
  ]);
});

test("a version is vX.Y.Z and nothing else", () => {
  for (const v of ["v0.1.0", "v0.2.0", "v10.20.30"]) assert.equal(versionProblem(v), null, v);
  for (const v of [undefined, "", "0.1.0", "v0.1", "v0.1.0-rc1", "v0.1.0 ", "--release", "v0.1.0;rm"])
    assert.match(versionProblem(v), /^version .* is not vX\.Y\.Z/, String(v));
});

test("green facts refuse nothing", () => {
  assert.deepEqual(refusals("v0.1.0", GREEN), []);
});

test("each fact out of place gives its own refusal", () => {
  const rows = [
    [{ branch: "aidlc/x" }, /^not on main \(on aidlc\/x\)$/],
    [{ clean: false }, /^the working tree is not clean/],
    [{ originMain: "b".repeat(40), ahead: 2 }, /^HEAD is 2 commits ahead of origin\/main/],
    [{ originMain: "b".repeat(40), behind: 1 }, /^HEAD is 1 commit behind origin\/main/],
    [{ originMain: "b".repeat(40), ahead: 1, behind: 3 }, /^HEAD and origin\/main have diverged \(1 ahead, 3 behind\)/],
    [{ tagLocal: true }, /^tag v0\.1\.0 exists locally$/],
    [{ tagRemote: true }, /^tag v0\.1\.0 exists on origin$/],
  ];
  for (const [change, want] of rows) {
    const got = refusals("v0.1.0", { ...GREEN, ...change });
    assert.equal(got.length, 1, JSON.stringify(change));
    assert.match(got[0], want);
  }
});

test("a HEAD that differs from origin/main with no counts still refuses", () => {
  assert.match(refusals("v0.1.0", { ...GREEN, originMain: "c".repeat(40) })[0], /^HEAD .* is not origin\/main/);
});

test("several problems are all listed", () => {
  assert.equal(refusals("v0.1.0", { ...GREEN, branch: "x", clean: false, tagLocal: true }).length, 3);
});
