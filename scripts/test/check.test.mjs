import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { main, onPath, runChecks } from "../check.mjs";
import { CHECKS } from "../checks.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "check-test-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const quiet = () => {
  const lines = [];
  return { lines, log: (l) => lines.push(l) };
};
const pass = (name) => ({ name, run: async () => ({ status: "pass" }) });

test("all checks passing exits 0 and the summary counts them, with durations", async () => {
  const { lines, log } = quiet();
  const r = await runChecks([pass("a"), pass("b")], { log, hasTool: () => true });
  assert.equal(r.exitCode, 0);
  assert.match(lines[0], /^ok a \(\d+ ms\)$/);
  assert.match(lines.at(-1), /^2 passed, 0 failed, 0 skipped \(\d+ ms total\)$/);
});

test("a failing check exits non-zero, prints its detail, and later checks still run", async () => {
  const { lines, log } = quiet();
  const bad = { name: "bad", run: async () => ({ status: "fail", detail: "lib/x.js: broken" }) };
  const r = await runChecks([bad, pass("after")], { log, hasTool: () => true });
  assert.equal(r.exitCode, 1);
  assert.ok(lines.some((l) => /^FAIL bad \(\d+ ms\)$/.test(l)));
  assert.ok(lines.includes("  lib/x.js: broken"));
  assert.ok(lines.some((l) => l.startsWith("ok after")));
});

test("a check that throws is a fail, not a crash", async () => {
  const { lines, log } = quiet();
  const r = await runChecks(
    [
      {
        name: "boom",
        run: async () => {
          throw new Error("no dist");
        },
      },
    ],
    { log, hasTool: () => true },
  );
  assert.equal(r.exitCode, 1);
  assert.ok(lines.includes("  no dist"));
});

test("a check whose tool is missing prints one skip line, is not counted passed, and does not fail the run", async () => {
  const { lines, log } = quiet();
  let ran = false;
  const modCheck = { name: "mod check", needs: ["herdr-app"], run: async () => ((ran = true), { status: "pass" }) };
  const r = await runChecks([pass("a"), modCheck], { log, hasTool: (t) => t !== "herdr-app" });
  assert.equal(ran, false);
  assert.equal(r.exitCode, 0);
  assert.equal(lines.filter((l) => l.startsWith("skip")).length, 1);
  assert.match(
    lines.find((l) => l.startsWith("skip")),
    /^skip mod check: herdr-app not found \(\d+ ms\)$/,
  );
  assert.match(lines.at(-1), /^1 passed, 0 failed, 1 skipped/);
  assert.deepEqual(
    r.results.map((x) => x.status),
    ["pass", "skip"],
  );
});

test("a check may skip itself with a reason", async () => {
  const { lines, log } = quiet();
  const r = await runChecks([{ name: "s", run: async () => ({ status: "skip", detail: "no display" }) }], { log, hasTool: () => true });
  assert.equal(r.exitCode, 0);
  assert.match(lines[0], /^skip s: no display/);
});

test("a check returning an unknown status is a fail", async () => {
  const { log } = quiet();
  const r = await runChecks([{ name: "odd", run: async () => ({ status: "passed" }) }], { log, hasTool: () => true });
  assert.equal(r.exitCode, 1);
});

test("the registry runs build, ported tests, notice, moved files, bundle, layout, release docs, lint, unit tests and coverage, cfg command tests, mod check, smoke test, in that order", () => {
  assert.deepEqual(
    CHECKS.map((c) => c.name),
    [
      "build",
      "ported tests",
      "notice",
      "moved files",
      "bundle",
      "layout",
      "release docs",
      "lint",
      "unit tests and coverage",
      "cfg command tests",
      "mod check",
      "smoke test",
    ],
  );
  assert.deepEqual(CHECKS.find((c) => c.name === "mod check").needs, ["herdr-app"]);
  assert.deepEqual(CHECKS.find((c) => c.name === "smoke test").needs, [
    "herdr-app",
    "hc",
    "sway",
    "swaymsg",
    "wtype",
    "cc",
    "wayland-scanner",
    "pkg-config",
    "curl",
  ]);
  for (const c of CHECKS) assert.equal(typeof c.run, "function", c.name);
});

test("the smoke test is skipped with a printed line when a tool is missing, or when HERDR_SMOKE_SKIP=1", async () => {
  const smoke = CHECKS.find((c) => c.name === "smoke test");
  for (const tool of smoke.needs) {
    const { lines, log } = quiet();
    const r = await runChecks([smoke], { log, hasTool: (t) => t !== tool });
    assert.equal(r.exitCode, 0, tool);
    assert.equal(r.results[0].status, "skip", tool);
    assert.match(lines[0], new RegExp(`^skip smoke test: ${tool} not found \\(\\d+ ms\\)$`));
  }
  const saved = process.env.HERDR_SMOKE_SKIP;
  process.env.HERDR_SMOKE_SKIP = "1";
  try {
    const out = quiet();
    await runChecks([smoke], { log: out.log, hasTool: () => true });
    assert.match(out.lines[0], /^skip smoke test: HERDR_SMOKE_SKIP=1 \(\d+ ms\)$/);
  } finally {
    if (saved === undefined) delete process.env.HERDR_SMOKE_SKIP;
    else process.env.HERDR_SMOKE_SKIP = saved;
  }
});

test("the registry's notice, moved files and layout checks pass on this repository", async () => {
  for (const name of ["notice", "moved files", "layout"])
    assert.equal((await CHECKS.find((c) => c.name === name).run()).status, "pass", name);
});

test("onPath finds an executable on PATH and not a missing or non-executable one", () => {
  fs.writeFileSync(path.join(tmp, "tool-x"), "#!/bin/sh\n", { mode: 0o755 });
  fs.writeFileSync(path.join(tmp, "plain"), "", { mode: 0o644 });
  const env = { PATH: `/nonexistent${path.delimiter}${tmp}` };
  assert.equal(onPath("tool-x", env), true);
  assert.equal(onPath("plain", env), false);
  assert.equal(onPath("nope", env), false);
  assert.equal(onPath("tool-x", {}), false);
});

test("--report <file> writes every check's name, status and detail, and the counts, as JSON", async () => {
  const file = path.join(tmp, "report.json");
  const checks = [
    pass("a"),
    { name: "bad", run: async () => ({ status: "fail", detail: "broken" }) },
    { name: "mod check", needs: ["herdr-app"], run: async () => ({ status: "pass" }) },
  ];
  const { lines, log } = quiet();
  const code = await main(["--report", file], { checks, log, hasTool: (t) => t !== "herdr-app" });
  assert.equal(code, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), {
    checks: [
      { name: "a", status: "pass", detail: "" },
      { name: "bad", status: "fail", detail: "broken" },
      { name: "mod check", status: "skip", detail: "herdr-app not found" },
    ],
    passed: 1,
    failed: 1,
    skipped: 1,
  });
  assert.match(lines.at(-1), /^1 passed, 1 failed, 1 skipped/);
});

test("without --report nothing is written and the output is unchanged; a bad argument refuses before any check runs", async () => {
  const before = fs.readdirSync(tmp);
  const { lines, log } = quiet();
  assert.equal(await main([], { checks: [pass("a")], log, hasTool: () => true }), 0);
  assert.deepEqual(fs.readdirSync(tmp), before);
  assert.equal(lines.length, 2);
  let ran = false;
  const spy = { name: "spy", run: async () => ((ran = true), { status: "pass" }) };
  for (const argv of [["--report"], ["--nope"], ["--report", "a", "b"]])
    await assert.rejects(main(argv, { checks: [spy], log, hasTool: () => true }), /usage: node scripts\/check\.mjs \[--report <file>\]/);
  assert.equal(ran, false);
});
