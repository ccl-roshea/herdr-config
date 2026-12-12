// Gathering the facts through an injected run(cmd, args): the git calls, in order, and what each answer means.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gatherFacts, gatherState, githubRepo } from "../lib/release/facts.mjs";

const SHA = "a".repeat(40);

// answers: "cmd arg arg" -> {status, stdout, stderr}; a missing key answers status 0, empty stdout.
function stub(answers = {}) {
  const calls = [];
  const run = (cmd, args) => {
    calls.push([cmd, ...args].join(" "));
    return { status: 0, stdout: "", stderr: "", ...answers[[cmd, ...args].join(" ")] };
  };
  return { run, calls };
}

const GREEN = {
  "git rev-parse --abbrev-ref HEAD": { stdout: "main\n" },
  "git rev-parse HEAD": { stdout: `${SHA}\n` },
  "git rev-parse origin/main": { stdout: `${SHA}\n` },
  "git rev-list --left-right --count HEAD...origin/main": { stdout: "0\t0\n" },
  "git describe --tags --abbrev=0": { status: 128, stderr: "fatal: No names found" },
  "git remote get-url origin": { stdout: "git@github.com:ccl-roshea/herdr-config.git\n" },
};

test("origin's GitHub owner and name, from the https and ssh forms; anything else is null", () => {
  for (const url of [
    "https://github.com/ccl-roshea/herdr-config",
    "https://github.com/ccl-roshea/herdr-config.git",
    "https://github.com/ccl-roshea/herdr-config/",
    "git@github.com:ccl-roshea/herdr-config.git",
    "git@github.com:ccl-roshea/herdr-config",
    "ssh://git@github.com/ccl-roshea/herdr-config.git",
  ])
    assert.equal(githubRepo(url), "ccl-roshea/herdr-config", url);
  for (const url of [
    "",
    undefined,
    "https://gitlab.com/a/b.git",
    "https://github.com.evil.com/a/b",
    "git@evil.com:github.com/a/b",
    "https://github.com/a",
    "https://github.com/a/b/c",
    "/srv/git/herdr-config.git",
  ])
    assert.equal(githubRepo(url), null, String(url));
});

test("the state re-read after the suite: branch, clean tree and HEAD", () => {
  const { run, calls } = stub({ ...GREEN, "git status --porcelain": { stdout: "?? x\n" } });
  assert.deepEqual(gatherState(run), { branch: "main", clean: false, head: SHA });
  assert.deepEqual(calls, ["git rev-parse --abbrev-ref HEAD", "git status --porcelain", "git rev-parse HEAD"]);
});

test("green: fetch first, then the reads; no tag anywhere and no earlier tag", () => {
  const { run, calls } = stub(GREEN);
  assert.deepEqual(gatherFacts("v0.1.0", run), {
    branch: "main",
    clean: true,
    head: SHA,
    originMain: SHA,
    ahead: 0,
    behind: 0,
    tagLocal: false,
    tagRemote: false,
    previousTag: null,
    origin: "git@github.com:ccl-roshea/herdr-config.git",
    repo: "ccl-roshea/herdr-config",
  });
  assert.deepEqual(calls, [
    "git fetch origin",
    "git rev-parse --abbrev-ref HEAD",
    "git status --porcelain",
    "git rev-parse HEAD",
    "git rev-parse origin/main",
    "git rev-list --left-right --count HEAD...origin/main",
    "git tag -l v0.1.0",
    "git ls-remote --tags origin refs/tags/v0.1.0",
    "git describe --tags --abbrev=0",
    "git remote get-url origin",
  ]);
});

test("a dirty tree, counts, tags here and on origin, and an earlier tag are read", () => {
  const { run } = stub({
    ...GREEN,
    "git status --porcelain": { stdout: " M README.md\n" },
    "git rev-list --left-right --count HEAD...origin/main": { stdout: "2\t1\n" },
    "git tag -l v0.2.0": { stdout: "v0.2.0\n" },
    "git ls-remote --tags origin refs/tags/v0.2.0": { stdout: `${SHA}\trefs/tags/v0.2.0\n` },
    "git describe --tags --abbrev=0": { stdout: "v0.1.0\n" },
  });
  const f = gatherFacts("v0.2.0", run);
  assert.equal(f.clean, false);
  assert.equal(f.ahead, 2);
  assert.equal(f.behind, 1);
  assert.equal(f.tagLocal, true);
  assert.equal(f.tagRemote, true);
  assert.equal(f.previousTag, "v0.1.0");
});

test("a failed fetch or read stops with git's words; nothing after it runs", () => {
  for (const key of ["git fetch origin", "git rev-parse origin/main", "git ls-remote --tags origin refs/tags/v0.1.0"]) {
    const { run, calls } = stub({ ...GREEN, [key]: { status: 1, stderr: "boom" } });
    assert.throws(() => gatherFacts("v0.1.0", run), { message: `${key} exited 1: boom` }, key);
    assert.equal(calls.at(-1), key);
  }
});

test("a command that cannot start is an error too", () => {
  const run = () => ({ status: null, error: new Error("spawn git ENOENT"), stdout: "", stderr: "" });
  assert.throws(() => gatherFacts("v0.1.0", run), /git fetch origin could not run: spawn git ENOENT/);
});
