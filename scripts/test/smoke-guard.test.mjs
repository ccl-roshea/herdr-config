// The static guard over the smoke-test modules (BR1.6, BR1.4): no process starts outside the one spawner and the
// two operator reads, and nothing is ever ended by name.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SPAWN_ALLOWED, guardProblems } from "../lib/spawn-guard.mjs";

const smokeDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../smoke");

test("the allowed spawners are runIso and the two operator reads, nothing else", () => {
  assert.deepEqual(SPAWN_ALLOWED, ["runIso", "readOperatorCore", "readOperatorHome"]);
});

// home.mjs alone also has runScratchGit: git for case T2's scratch repository, kept out of runIso (it talks to no
// compositor or core), in the scratch env.
const EXTRA = { "home.mjs": ["runScratchGit"] };

test("every scripts/smoke/*.mjs passes the guard (home.mjs with its one git spawner runScratchGit)", () => {
  const files = fs.readdirSync(smokeDir).filter((f) => f.endsWith(".mjs"));
  assert.ok(files.includes("iso.mjs"), files.join(", "));
  for (const f of files)
    assert.deepEqual(guardProblems(fs.readFileSync(path.join(smokeDir, f), "utf8"), f, [...SPAWN_ALLOWED, ...(EXTRA[f] ?? [])]), [], f);
  assert.match(
    guardProblems(fs.readFileSync(path.join(smokeDir, "home.mjs"), "utf8"), "home.mjs").join(),
    /line \d+: spawnSync outside runIso/,
    "without its extra spawner home.mjs fails: the git spawn is the only one",
  );
});

// A throwaway probe (Code Generation's probes, scripts/smoke/probe-*.mjs) never reaches a commit: it is deleted first.
test("no probe-*.mjs is left in scripts/smoke/", () => {
  assert.deepEqual(
    fs.readdirSync(smokeDir).filter((f) => /^probe-.*\.mjs$/.test(f)),
    [],
  );
});

test("scripts/window.mjs passes the guard, its one spawner runWindow; the same forbidden names fail there", () => {
  const file = path.join(smokeDir, "../window.mjs");
  const allowed = [...SPAWN_ALLOWED, "runWindow"];
  assert.deepEqual(guardProblems(fs.readFileSync(file, "utf8"), "window.mjs", allowed), []);
  assert.match(guardProblems(`// Xvfb\nconst a = 1;`, "window.mjs", allowed).join(), /window\.mjs line 1: Xvfb/);
  assert.match(
    guardProblems(`import { spawn } from "node:child_process"; export function other() { spawn("hc"); }`, "window.mjs", allowed).join(),
    /spawn outside runIso, readOperatorCore, readOperatorHome, runWindow/,
  );
});

test("a spawn outside runIso fails the guard, for every child_process starter and alias", () => {
  const cases = [
    `import { spawnSync } from "node:child_process"; export function f() { spawnSync("hc", ["run"]); }`,
    `import { spawn } from "node:child_process"; export const f = () => spawn("herdr-app", []);`,
    `import cp from "node:child_process"; export function f() { cp.execFile("hc", []); }`,
    `import cp from "node:child_process"; export function f() { cp.execFileSync("hc", []); }`,
    `import { exec } from "node:child_process"; exec("hc ls");`,
    `import { execSync } from "node:child_process"; function g() { execSync("hc ls"); }`,
    `import { spawnSync } from "node:child_process"; const run = spawnSync; export function f() { run("hc"); }`,
    `import { spawnSync } from "node:child_process"; export function f({ s = spawnSync } = {}) { s("hc"); }`,
  ];
  for (const src of cases)
    assert.ok(
      guardProblems(src, "x.mjs").some((p) => /spawn|exec/.test(p)),
      src,
    );
});

test("the same calls inside runIso, readOperatorCore or readOperatorHome pass", () => {
  const src = `import { spawn, spawnSync } from "node:child_process";
    export function runIso(run, cmd, args, { impl = { spawn, spawnSync } } = {}) { return impl.spawnSync(cmd, args); }
    export const readOperatorCore = ({ run = spawnSync } = {}) => run("hc", ["server", "status"]);
    export function readOperatorHome() { return []; }`;
  assert.deepEqual(guardProblems(src, "ok.mjs"), []);
});

test("naming a forbidden program anywhere in a smoke module fails the guard, even in a comment", () => {
  for (const name of ["Hyprland", "ydotool", "dotool", "wlrctl", "Xvfb", "xdotool"]) {
    for (const src of [`runIso(run, "${name}", []);`, `const p = \`/usr/bin/${name}\`;`, `// start ${name} here\nconst a = 1;`]) {
      const problems = guardProblems(src, "x.mjs");
      assert.ok(
        problems.some((p) => p.includes(`${name} is never run by the smoke test`)),
        `${name}: ${src}`,
      );
    }
  }
  assert.match(guardProblems(`const a = 1;\nconst b = "Xvfb";`, "x.mjs").join(), /x\.mjs line 2: Xvfb/);
  // the env name the sway pre-start check looks for is not the program
  assert.deepEqual(guardProblems(`const k = "HYPRLAND_INSTANCE_SIGNATURE"; const w = "wtype";`, "ok.mjs"), []);
});

test("ending a process by name fails the guard; ending one by its pid passes", () => {
  const bad = [
    `runIso(run, "hc", ["kill", "t1"]);`,
    `const c = "pkill -f herdr-app";`,
    "const c = `killall ${name}`;",
    `process.kill(name, "SIGTERM");`,
    `process.kill(run.pids[0]);`,
  ];
  for (const src of bad)
    assert.ok(
      guardProblems(src, "x.mjs").some((p) => /kill/.test(p)),
      src,
    );
  assert.deepEqual(
    guardProblems(`for (const pid of run.pids) process.kill(pid, "SIGTERM"); kill(pid, 0); const s = "SIGKILL";`, "ok.mjs"),
    [],
  );
});
