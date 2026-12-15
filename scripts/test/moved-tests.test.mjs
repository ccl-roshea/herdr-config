// The `cfg command tests` check (FR11.3, NFR5): cfg's own tests for handoff, teardown and herdr-recover run
// unchanged, pointed by CFG_PAYLOAD at a temporary tree of links laid out as cfg's payload. Here with a stub runner;
// the check itself runs them for real (scratch repositories, stub herdr-app and hc).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runChecks } from "../check.mjs";
import { CHECKS } from "../checks.mjs";
import { CFG_TESTS, payloadTree, runCfgTests } from "../lib/moved-tests.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "moved-tests-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// A repository holding the moved commands, marketplace and tests, as this one does.
function fixture(name) {
  const root = path.join(tmp, name);
  const write = (rel, text, mode = 0o644) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text, { mode });
  };
  for (const c of ["handoff", "teardown", "herdr-recover"]) write(`bin/${c}`, `#!/bin/bash\necho ${c}\n`, 0o755);
  write("claude-marketplace/.claude-plugin/marketplace.json", "{}\n");
  for (const t of CFG_TESTS) write(`test/cfg/${t}`, "#!/bin/bash\n", 0o755);
  write("test/cfg/hc.stub", "#!/bin/bash\n");
  return root;
}

const read = (p) => fs.readFileSync(p, "utf8");

test("the payload tree links cfg's paths to the files here, and nothing else", () => {
  const root = fixture("tree");
  const dir = path.join(tmp, "payload");
  payloadTree(root, dir);
  for (const c of ["handoff", "teardown", "herdr-recover"]) {
    assert.equal(fs.realpathSync(path.join(dir, "root/usr/bin", c)), path.join(root, "bin", c));
    fs.accessSync(path.join(dir, "root/usr/bin", c), fs.constants.X_OK);
  }
  assert.equal(fs.realpathSync(path.join(dir, "root/usr/share/cfg-desktop/claude-marketplace")), path.join(root, "claude-marketplace"));
  assert.equal(read(path.join(dir, "tests/hc.stub")), read(path.join(root, "test/cfg/hc.stub")));
  assert.deepEqual(fs.readdirSync(dir, { recursive: true }).sort(), [
    "root",
    "root/usr",
    "root/usr/bin",
    "root/usr/bin/handoff",
    "root/usr/bin/herdr-recover",
    "root/usr/bin/teardown",
    "root/usr/share",
    "root/usr/share/cfg-desktop",
    "root/usr/share/cfg-desktop/claude-marketplace",
    // readdir follows the folder link: these two are the fixture's own files
    "root/usr/share/cfg-desktop/claude-marketplace/.claude-plugin",
    "root/usr/share/cfg-desktop/claude-marketplace/.claude-plugin/marketplace.json",
    "tests",
    "tests/hc.stub",
  ]);
});

test("each moved test runs with bash and CFG_PAYLOAD on a tree that exists during the run and is removed after", async () => {
  const root = fixture("pass");
  const calls = [];
  const run = (cmd, args, opts) => {
    calls.push({
      cmd,
      args,
      payload: opts.env.CFG_PAYLOAD,
      existed: fs.existsSync(path.join(opts.env.CFG_PAYLOAD, "root/usr/bin/handoff")),
    });
    return { status: 0, stdout: "ok 1 - x\n1..1\n", stderr: "" };
  };
  const r = await runCfgTests(root, { run, env: { PATH: "/usr/bin" } });
  assert.equal(r.status, "pass");
  assert.equal(r.detail, "handoff, teardown, recover, record");
  assert.deepEqual(
    calls.map((c) => [c.cmd, ...c.args]),
    CFG_TESTS.map((t) => ["bash", path.join(root, "test/cfg", t)]),
  );
  assert.ok(calls.every((c) => c.existed));
  assert.equal(new Set(calls.map((c) => c.payload)).size, 1);
  assert.equal(fs.existsSync(calls[0].payload), false, "the tree is removed after");
});

test("the moved tests never see the operator's Herdr or display variables", async () => {
  const root = fixture("clean-env");
  const envs = [];
  const run = (cmd, args, opts) => (envs.push(opts.env), { status: 0, stdout: "", stderr: "" });
  const env = {
    PATH: "/usr/bin",
    HOME: "/home/x",
    HC_TERMINAL_ID: "t1",
    HC_SESSION: "cao",
    HERDR_APP_HOME: "/h",
    WAYLAND_DISPLAY: "wayland-1",
    DISPLAY: ":1",
  };
  await runCfgTests(root, { run, env });
  for (const e of envs) {
    for (const k of ["HC_TERMINAL_ID", "HC_SESSION", "HERDR_APP_HOME", "WAYLAND_DISPLAY", "DISPLAY"]) assert.equal(e[k], undefined, k);
    assert.equal(e.PATH, "/usr/bin");
  }
});

test("a failing test is a fail naming it with its last output, the others still run, and the tree is removed", async () => {
  const root = fixture("fail");
  const ran = [];
  let payload;
  const run = (cmd, args, opts) => {
    payload = opts.env.CFG_PAYLOAD;
    ran.push(path.basename(args[0]));
    return path.basename(args[0]) === "teardown"
      ? { status: 1, stdout: "ok 1 - a\nnot ok 2 - b\n1..2\n", stderr: "" }
      : { status: 0, stdout: "" };
  };
  const r = await runCfgTests(root, { run, env: {} });
  assert.equal(r.status, "fail");
  assert.match(r.detail, /^test\/cfg\/teardown exited 1\n/);
  assert.match(r.detail, /not ok 2 - b/);
  assert.deepEqual(ran, CFG_TESTS);
  assert.equal(fs.existsSync(payload), false);
});

test("a test that cannot start is a fail", async () => {
  const r = await runCfgTests(fixture("error"), { run: () => ({ error: new Error("spawn bash ENOENT") }), env: {} });
  assert.equal(r.status, "fail");
  assert.match(r.detail, /test\/cfg\/handoff: spawn bash ENOENT/);
});

test("the registry runs cfg command tests after the unit tests and before the mod check, and skips it with a line when bash, git or jq is missing", async () => {
  const names = CHECKS.map((c) => c.name);
  assert.equal(names.indexOf("cfg command tests"), names.indexOf("unit tests and coverage") + 1);
  assert.equal(names.indexOf("mod check"), names.indexOf("cfg command tests") + 1);
  const check = CHECKS.find((c) => c.name === "cfg command tests");
  assert.deepEqual(check.needs, ["bash", "git", "jq"]);
  for (const tool of check.needs) {
    const lines = [];
    const r = await runChecks([check], { log: (l) => lines.push(l), hasTool: (t) => t !== tool });
    assert.equal(r.results[0].status, "skip", tool);
    assert.match(lines[0], new RegExp(`^skip cfg command tests: ${tool} not found`));
  }
});
