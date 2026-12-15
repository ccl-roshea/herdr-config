import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BUILD_MODS } from "../build.mjs";
import { MOD_CHECK_TARGETS } from "../checks.mjs";
import { herdrCheckCall, runHerdrCheck } from "../lib/herdr-check.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "herdr-check-test-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const root = path.join(tmp, "repo");
fs.mkdirSync(path.join(root, "dist/mods/m"), { recursive: true });
fs.mkdirSync(path.join(root, "mods/m"), { recursive: true });

test("herdrCheckCall runs herdr-app check on the folder with HOME and XDG_CONFIG_HOME set to the scratch folder", () => {
  const call = herdrCheckCall("/r/dist/mods/m", "/scratch", { PATH: "/bin", HOME: "/home/op", XDG_CONFIG_HOME: "/home/op/.config" });
  assert.deepEqual(call, {
    cmd: "herdr-app",
    args: ["check", "/r/dist/mods/m"],
    env: { PATH: "/bin", HOME: "/scratch", XDG_CONFIG_HOME: "/scratch" },
  });
});

test("a passing check runs once in a scratch home that is removed after", async () => {
  const calls = [];
  const r = await runHerdrCheck(root, "m", {
    run: (cmd, args, opts) => {
      calls.push({ cmd, args, home: opts.env.HOME, existed: fs.existsSync(opts.env.HOME) });
      return { status: 0, stdout: "ok", stderr: "" };
    },
  });
  assert.equal(r.status, "pass");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].cmd, "herdr-app");
  assert.deepEqual(calls[0].args, ["check", fs.realpathSync(path.join(root, "dist/mods/m"))]);
  assert.ok(calls[0].existed, "the scratch home exists while the check runs");
  assert.equal(fs.existsSync(calls[0].home), false, "and is removed after");
  assert.notEqual(calls[0].home, os.homedir());
});

test("a non-zero exit is a fail carrying stderr, and the scratch home is still removed", async () => {
  let home;
  const r = await runHerdrCheck(root, "m", {
    run: (cmd, args, opts) => ((home = opts.env.HOME), { status: 1, stdout: "", stderr: "mod.json: bad id" }),
  });
  assert.equal(r.status, "fail");
  assert.match(r.detail, /mod\.json: bad id/);
  assert.equal(fs.existsSync(home), false);
});

test("a runner error (herdr-app cannot start) is a fail", async () => {
  const r = await runHerdrCheck(root, "m", { run: () => ({ error: new Error("spawn herdr-app ENOENT") }) });
  assert.equal(r.status, "fail");
  assert.match(r.detail, /ENOENT/);
});

test("a folder outside dist/mods/ after realpath is refused without running herdr-app", async () => {
  fs.symlinkSync(path.join(root, "mods/m"), path.join(root, "dist/mods/link"));
  const ran = [];
  const run = (...a) => (ran.push(a), { status: 0 });
  for (const mod of ["link", "../../mods/m", "missing"]) {
    const r = await runHerdrCheck(root, mod, { run });
    assert.equal(r.status, "fail", mod);
    assert.match(r.detail, /refused|missing/, mod);
  }
  assert.equal(ran.length, 0);
});

test("a moved mod (from mods/) is checked on a copy in the scratch home, so Herdr's type files never land in the source", async () => {
  fs.writeFileSync(path.join(root, "mods/m/main.js"), "// mod\n");
  fs.writeFileSync(path.join(root, "mods/m/mod.json"), "{}\n");
  let seen;
  const r = await runHerdrCheck(root, "m", {
    from: "mods",
    run: (cmd, args, opts) => {
      seen = { dir: args[1], home: opts.env.HOME, files: fs.readdirSync(args[1]).sort() };
      fs.writeFileSync(path.join(args[1], "jsconfig.json"), "{}\n"); // as herdr-app check does
      return { status: 0 };
    },
  });
  assert.equal(r.status, "pass");
  assert.ok(seen.dir.startsWith(seen.home), "the copy is inside the scratch home");
  assert.deepEqual(seen.files, ["main.js", "mod.json"]);
  assert.deepEqual(fs.readdirSync(path.join(root, "mods/m")).sort(), ["main.js", "mod.json"], "the source is untouched");
  assert.equal(fs.existsSync(seen.home), false);
  const missing = await runHerdrCheck(root, "gone", { from: "mods", run: () => assert.fail("must not run") });
  assert.equal(missing.status, "fail");
  assert.match(missing.detail, /^gone: mods\/gone is missing/);
});

test("the mod check covers the four built CAO mods in dist/mods/ and the five moved mods in mods/", () => {
  assert.deepEqual(MOD_CHECK_TARGETS, [
    ...BUILD_MODS.map((mod) => ({ mod, from: "dist/mods" })),
    ...["focus-status", "files-key", "changes-key", "worktree-key", "teardown-key"].map((mod) => ({ mod, from: "mods" })),
  ]);
});

test("no script names the operator's Herdr home", () => {
  const files = fs
    .readdirSync(path.join(repo, "scripts"), { recursive: true })
    .filter((f) => /\.(m?js|sh)$/.test(f) && !f.startsWith("test"));
  for (const f of files) assert.doesNotMatch(fs.readFileSync(path.join(repo, "scripts", f), "utf8"), /\.config\/herdr-app/, f);
});
