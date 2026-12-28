// The C1 asset (NFR3.5): one real run of git archive, tar and gzip on a fixture repository with no remote, in a
// fresh temp folder removed after; plus the commands it runs, with a stub.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BUILD_MODS } from "../build.mjs";
import { buildTarball, tarballName } from "../lib/release/tarball.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hc-rel-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const run = (cmd, args) => spawnSync(cmd, args, { encoding: "utf8" });
const repo = path.join(tmp, "repo");
const git = (...args) => {
  const r = run("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args]);
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};
const write = (rel, text) => {
  fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
  fs.writeFileSync(path.join(repo, rel), text);
};

function fixture() {
  fs.mkdirSync(repo);
  git("init", "-q", "-b", "main");
  write(".gitignore", "dist/\n");
  write("README.md", "fixture\n");
  write("layouts/cao.json", "{}\n");
  git("add", ".");
  git("commit", "-q", "-m", "one");
  write("dist/mods/m/main.js", "// built\n");
  write("dist/mods/m/mod.json", "{}\n");
  // what `herdr-app check` leaves in a mod folder: not shipped
  write("dist/mods/m/gpui-kit.d.ts", "// types\n");
  write("dist/mods/m/jsconfig.json", "{}\n");
  write("untracked.txt", "not in the tarball\n");
  assert.equal(git("remote"), "", "the fixture has no remote");
  return git("rev-parse", "HEAD");
}

const list = (file) => run("tar", ["-tzf", file]).stdout.trim().split("\n").sort();
const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

test("the tarball is herdr-config-<v>.tar.gz: one top folder, the commit's tree plus dist/, and its sha256", () => {
  const sha = fixture();
  const out1 = fs.mkdtempSync(path.join(tmp, "out-"));
  const a = buildTarball({ root: repo, version: "v0.1.0", sha, dir: out1, run, mods: ["m"] });
  assert.equal(tarballName("v0.1.0"), "herdr-config-v0.1.0.tar.gz");
  assert.equal(a.file, path.join(out1, "herdr-config-v0.1.0.tar.gz"));
  assert.deepEqual(fs.readdirSync(out1), ["herdr-config-v0.1.0.tar.gz"]);
  const files = list(a.file);
  assert.deepEqual(new Set(files.map((f) => f.split("/")[0])), new Set(["herdr-config-v0.1.0"]));
  assert.deepEqual(
    files.filter((f) => !f.endsWith("/")),
    [
      "herdr-config-v0.1.0/.gitignore",
      "herdr-config-v0.1.0/README.md",
      "herdr-config-v0.1.0/dist/mods/m/main.js",
      "herdr-config-v0.1.0/dist/mods/m/mod.json",
      "herdr-config-v0.1.0/layouts/cao.json",
    ],
  );
  assert.equal(a.sha256, sha256(a.file));
  assert.match(a.sha256, /^[0-9a-f]{64}$/);
  // the same tree twice: the same file list (FR12.1), and here the same bytes
  const out2 = fs.mkdtempSync(path.join(tmp, "out-"));
  const b = buildTarball({ root: repo, version: "v0.1.0", sha, dir: out2, run, mods: ["m"] });
  assert.deepEqual(list(b.file), files);
  assert.equal(b.sha256, a.sha256);
});

test("v0.2.0: a moved command keeps its executable bit in the tarball (cfg links it into /usr/bin)", () => {
  const root = path.join(tmp, "exec");
  const g = (...args) =>
    assert.equal(
      run("git", ["-C", root, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args]).status,
      0,
    );
  fs.mkdirSync(path.join(root, "bin"), { recursive: true });
  fs.mkdirSync(path.join(root, "dist/mods/m"), { recursive: true });
  g("init", "-q", "-b", "main");
  fs.writeFileSync(path.join(root, "bin/handoff"), "#!/bin/bash\n", { mode: 0o755 });
  fs.writeFileSync(path.join(root, "bin/notes"), "x\n", { mode: 0o644 });
  g("add", ".");
  g("commit", "-q", "-m", "one");
  const sha = run("git", ["-C", root, "rev-parse", "HEAD"]).stdout.trim();
  const out = fs.mkdtempSync(path.join(tmp, "out-"));
  const { file } = buildTarball({ root, version: "v0.2.0", sha, dir: out, run, mods: ["m"] });
  const modes = Object.fromEntries(
    run("tar", ["-tvzf", file])
      .stdout.trim()
      .split("\n")
      .map((l) => [l.split(/\s+/).at(-1), l.split(/\s+/)[0]]),
  );
  // git archive applies tar.umask 0002, so 775 and 664: only the executable bits matter to cfg
  assert.match(modes["herdr-config-v0.2.0/bin/handoff"], /^-rwxr.xr-x$/);
  assert.match(modes["herdr-config-v0.2.0/bin/notes"], /^-rw-r.-r--$/);
});

test("the commands: git archive of the sha, tar --append of each built dist/mods/<mod> with a fixed owner and time, gzip -n; no shell", () => {
  const calls = [];
  const dir = fs.mkdtempSync(path.join(tmp, "stub-"));
  const stub = (cmd, args) => {
    calls.push([cmd, ...args]);
    if (cmd === "git" && args.includes("show")) return { status: 0, stdout: "1700000000\n" };
    if (cmd === "gzip") fs.writeFileSync(path.join(dir, "herdr-config-v0.2.0.tar.gz"), "gz");
    return { status: 0, stdout: "" };
  };
  const root = path.join(tmp, "stubroot");
  fs.mkdirSync(path.join(root, "dist"), { recursive: true });
  const r = buildTarball({ root, version: "v0.2.0", sha: "f".repeat(40), dir, run: stub, mods: ["a", "b"] });
  const tar = path.join(dir, "herdr-config-v0.2.0.tar");
  assert.deepEqual(calls, [
    ["git", "-C", root, "show", "-s", "--format=%ct", "f".repeat(40)],
    ["git", "-C", root, "archive", "--format=tar", "--prefix=herdr-config-v0.2.0/", "-o", tar, "f".repeat(40)],
    [
      "tar",
      "--append",
      "-f",
      tar,
      "-C",
      root,
      "--sort=name",
      "--owner=0",
      "--group=0",
      "--numeric-owner",
      "--mtime=@1700000000",
      "--transform=s,^,herdr-config-v0.2.0/,",
      "--exclude=gpui-kit.d.ts",
      "--exclude=jsconfig.json",
      "dist/mods/a",
      "dist/mods/b",
    ],
    ["gzip", "-n", tar],
  ]);
  assert.equal(r.sha256, crypto.createHash("sha256").update("gz").digest("hex"));
});

test("#68 (FR2.2): a stale dist/mods/cao-window-tabs/ from an older build is not packed", () => {
  const root = path.join(tmp, "stale");
  const g = (...args) =>
    assert.equal(
      run("git", ["-C", root, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args]).status,
      0,
    );
  fs.mkdirSync(root);
  g("init", "-q", "-b", "main");
  fs.writeFileSync(path.join(root, "README.md"), "fixture\n");
  g("add", ".");
  g("commit", "-q", "-m", "one");
  for (const m of [...BUILD_MODS, "cao-window-tabs"]) {
    fs.mkdirSync(path.join(root, "dist/mods", m), { recursive: true });
    fs.writeFileSync(path.join(root, "dist/mods", m, "main.js"), "// built\n");
  }
  const sha = run("git", ["-C", root, "rev-parse", "HEAD"]).stdout.trim();
  const out = fs.mkdtempSync(path.join(tmp, "out-"));
  const files = list(buildTarball({ root, version: "v0.5.0", sha, dir: out, run }).file);
  assert.deepEqual(
    files.filter((f) => f.includes("/dist/mods/cao-window-tabs/")),
    [],
  );
  assert.ok(files.includes("herdr-config-v0.5.0/dist/mods/cao-window-side/main.js"));
});

test("no dist/ or a failing command stops with its words", () => {
  const empty = fs.mkdtempSync(path.join(tmp, "nodist-"));
  assert.throws(
    () => buildTarball({ root: empty, version: "v0.1.0", sha: "a", dir: empty, run: () => ({ status: 0 }) }),
    /dist\/ is missing/,
  );
  fs.mkdirSync(path.join(empty, "dist"));
  const failing = (cmd) => (cmd === "tar" ? { status: 2, stderr: "tar: no" } : { status: 0, stdout: "1\n" });
  assert.throws(
    () => buildTarball({ root: empty, version: "v0.1.0", sha: "a", dir: empty, run: failing }),
    /^Error: tar --append .* exited 2: tar: no$/,
  );
});
