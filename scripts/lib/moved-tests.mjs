// The `cfg command tests` check (FR11.3): cfg's tests for handoff, teardown and herdr-recover (test/cfg/), run
// unchanged. They find their files through CFG_PAYLOAD, laid out as cfg's payload, so the check builds that layout
// as a temporary tree of links to the files here, runs each test with bash, and removes the tree. The tests use
// scratch git repositories and stub herdr-app, hc and gh on PATH; they never drive a Herdr window.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const CFG_TESTS = ["handoff", "teardown", "recover", "record"];
const COMMANDS = ["handoff", "teardown", "herdr-recover"];

// dir: an empty or missing folder. Each cfg payload path the tests read, linked to its file here.
export function payloadTree(root, dir) {
  const link = (target, rel) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.symlinkSync(path.join(root, target), path.join(dir, rel));
  };
  for (const c of COMMANDS) link(`bin/${c}`, `root/usr/bin/${c}`);
  link("claude-marketplace", "root/usr/share/cfg-desktop/claude-marketplace");
  link("test/cfg/hc.stub", "tests/hc.stub");
}

// The tests stub herdr-app, hc, gh and claude on PATH; these variables would point a missed stub at the operator's
// own Herdr core, window or display, so the tests never get them.
const testEnv = (env) =>
  Object.fromEntries(Object.entries(env).filter(([k]) => !/^(HC_|HERDR_)/.test(k) && k !== "WAYLAND_DISPLAY" && k !== "DISPLAY"));

const spawnRun = (cmd, args, opts) => spawnSync(cmd, args, { ...opts, encoding: "utf8", timeout: 120_000 });

export async function runCfgTests(root, { run = spawnRun, env = process.env } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "herdr-config-payload-"));
  try {
    payloadTree(root, dir);
    const problems = [];
    for (const t of CFG_TESTS) {
      const r = run("bash", [path.join(root, "test/cfg", t)], { cwd: root, env: { ...testEnv(env), CFG_PAYLOAD: dir } });
      if (r.error) problems.push(`test/cfg/${t}: ${r.error.message}`);
      else if (r.status !== 0)
        problems.push(`test/cfg/${t} exited ${r.status}\n${`${r.stdout ?? ""}${r.stderr ?? ""}`.trim().split("\n").slice(-20).join("\n")}`);
    }
    return problems.length ? { status: "fail", detail: problems.join("\n") } : { status: "pass", detail: CFG_TESTS.join(", ") };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
