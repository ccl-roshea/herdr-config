// npm test: the one entry point. Runs every check in scripts/checks.mjs in order, prints one line per check
// (ok, FAIL or skip, with its duration), then a summary. Exits non-zero only when a check that ran failed;
// a skipped check is never counted as passed. `--report <file>` also writes the results as JSON (reportOf).
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

export function onPath(tool, env = process.env) {
  for (const dir of (env.PATH ?? "").split(path.delimiter).filter(Boolean)) {
    try {
      fs.accessSync(path.join(dir, tool), fs.constants.X_OK);
      if (fs.statSync(path.join(dir, tool)).isFile()) return true;
    } catch {
      // not in this folder
    }
  }
  return false;
}

const ms = (start) => Math.round(performance.now() - start);

export async function runChecks(checks, { log = console.log, hasTool = onPath } = {}) {
  const t0 = performance.now();
  const results = [];
  for (const check of checks) {
    const start = performance.now();
    const missing = (check.needs ?? []).find((t) => !hasTool(t));
    let r;
    if (missing) r = { status: "skip", detail: `${missing} not found` };
    else {
      try {
        r = await check.run();
      } catch (e) {
        r = { status: "fail", detail: e.message };
      }
      if (!["pass", "fail", "skip"].includes(r?.status)) r = { status: "fail", detail: `unknown result ${JSON.stringify(r)}` };
    }
    results.push({ name: check.name, ...r });
    if (r.status === "skip") log(`skip ${check.name}: ${r.detail} (${ms(start)} ms)`);
    else log(`${r.status === "pass" ? "ok" : "FAIL"} ${check.name} (${ms(start)} ms)`);
    if (r.status === "fail" && r.detail) for (const line of String(r.detail).split("\n")) log(`  ${line}`);
  }
  const count = (s) => results.filter((r) => r.status === s).length;
  log(`${count("pass")} passed, ${count("fail")} failed, ${count("skip")} skipped (${ms(t0)} ms total)`);
  return { exitCode: count("fail") > 0 ? 1 : 0, results };
}

// The structured result the release script reads (NFR2.2): never the log text.
export function reportOf(results) {
  const count = (s) => results.filter((r) => r.status === s).length;
  return {
    checks: results.map(({ name, status, detail }) => ({ name, status, detail: detail == null ? "" : String(detail) })),
    passed: count("pass"),
    failed: count("fail"),
    skipped: count("skip"),
  };
}

// argv: [] or ["--report", <file>]. Anything else refuses before a check runs.
export async function main(argv, { checks, ...opts }) {
  if (argv.length !== 0 && !(argv.length === 2 && argv[0] === "--report" && argv[1]))
    throw new Error("usage: node scripts/check.mjs [--report <file>]");
  const { exitCode, results } = await runChecks(checks, opts);
  if (argv[0] === "--report") fs.writeFileSync(argv[1], `${JSON.stringify(reportOf(results), null, 2)}\n`);
  return exitCode;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { CHECKS } = await import("./checks.mjs");
  try {
    process.exitCode = await main(process.argv.slice(2), { checks: CHECKS });
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
}
