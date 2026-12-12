// The suite's structured result (NFR2.1, NFR2.2): any fail or skip, a missing or bad report, or a non-zero exit refuses.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readReport, reportProblems } from "../lib/release/report.mjs";

const check = (name, status, detail = "") => ({ name, status, detail });
const report = (checks) =>
  JSON.stringify({
    checks,
    passed: checks.filter((c) => c.status === "pass").length,
    failed: checks.filter((c) => c.status === "fail").length,
    skipped: checks.filter((c) => c.status === "skip").length,
  });
const GREEN = report([check("build", "pass"), check("mod check", "pass"), check("smoke test", "pass")]);

test("every check passed and exit 0: nothing refused", () => {
  assert.deepEqual(reportProblems({ exitCode: 0, text: GREEN }), []);
});

test("a skipped check refuses, the smoke test or any other, with its reason", () => {
  for (const name of ["smoke test", "mod check", "lint"]) {
    const got = reportProblems({ exitCode: 0, text: report([check("build", "pass"), check(name, "skip", "HERDR_SMOKE_SKIP=1")]) });
    assert.deepEqual(got, [`check "${name}" was skipped (HERDR_SMOKE_SKIP=1): a release needs every check run`], name);
  }
});

test("a failed check refuses with its name", () => {
  assert.match(reportProblems({ exitCode: 1, text: report([check("lint", "fail", "x")]) }).join("\n"), /check "lint" failed/);
});

test("a non-zero exit refuses even when the report reads green", () => {
  assert.deepEqual(reportProblems({ exitCode: 2, text: GREEN }), ["scripts/check.mjs exited 2"]);
});

test("a missing, unreadable or malformed report refuses", () => {
  const rows = [
    [null, /^no report from scripts\/check\.mjs --report/],
    ["{not json", /^the check report is not JSON/],
    ["[]", /^the check report has no checks list/],
    [JSON.stringify({ checks: [] }), /^the check report lists no checks/],
    [JSON.stringify({ checks: [{ name: "a", status: "ok" }] }), /^the check report has an unknown status "ok" for "a"/],
    [JSON.stringify({ checks: [null] }), /^the check report has an unknown status/],
  ];
  for (const [text, want] of rows) {
    const got = reportProblems({ exitCode: 0, text });
    assert.equal(got.length, 1, String(text));
    assert.match(got[0], want, String(text));
  }
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hc-report-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test("readReport gives the file's text, or null when there is none", () => {
  const file = path.join(tmp, "report.json");
  assert.equal(readReport(file), null);
  fs.writeFileSync(file, GREEN);
  assert.equal(readReport(file), GREEN);
});
