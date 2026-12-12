// The suite's result as the release reads it (NFR2.1, NFR2.2): the JSON `scripts/check.mjs --report <file>` writes,
// never its log. A release needs every check run and passed: a fail or a skip refuses, as does a missing or
// malformed report or a non-zero exit.
import fs from "node:fs";

const STATUSES = ["pass", "fail", "skip"];

export function readReport(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}

function shapeProblem(text) {
  if (text == null) return { problem: "no report from scripts/check.mjs --report" };
  let json;
  try {
    json = JSON.parse(text);
  } catch (e) {
    return { problem: `the check report is not JSON: ${e.message}` };
  }
  if (!Array.isArray(json?.checks)) return { problem: "the check report has no checks list" };
  if (json.checks.length === 0) return { problem: "the check report lists no checks" };
  const odd = json.checks.find((c) => !STATUSES.includes(c?.status));
  if (odd !== undefined)
    return { problem: `the check report has an unknown status ${JSON.stringify(odd?.status)} for ${JSON.stringify(odd?.name)}` };
  return { checks: json.checks };
}

// exitCode: scripts/check.mjs's exit status; text: the report file's text, or null when it was not written.
export function reportProblems({ exitCode, text }) {
  const { problem, checks } = shapeProblem(text);
  const problems = exitCode === 0 ? [] : [`scripts/check.mjs exited ${exitCode}`];
  if (problem) return [...problems, problem];
  for (const c of checks) {
    if (c.status === "fail") problems.push(`check "${c.name}" failed`);
    if (c.status === "skip") problems.push(`check "${c.name}" was skipped (${c.detail}): a release needs every check run`);
  }
  return problems;
}
