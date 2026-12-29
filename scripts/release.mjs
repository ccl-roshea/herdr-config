// npm run release -- vX.Y.Z [--release]: the release script (FR10, contract C1). Run by the supervisor on `main`
// after the operator merged the ticked checklist record. In order: the refusals that touch nothing (version, main,
// clean tree, HEAD = origin/main, no such tag here or on origin, origin a GitHub URL, the checklist record), the whole
// suite through `scripts/check.mjs --report` (any fail or skip refuses), the branch, clean tree and HEAD read again
// (any change refuses), then the tarball and one `gh release create --repo <origin>`, which makes the tag and the
// Release together. Without --release it stops after those checks and prints what it would run.
// Every command goes through one run(cmd, args): argument arrays, no shell. It never tags or pushes with git.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checklistProblems, readChecklist } from "./lib/release/checklist.mjs";
import { gatherFacts, gatherState } from "./lib/release/facts.mjs";
import { lateFailureText, publishArgs } from "./lib/release/publish.mjs";
import { driftProblems, refusals, versionProblem } from "./lib/release/refuse.mjs";
import { readReport, reportProblems } from "./lib/release/report.mjs";
import { buildTarball, tarballName } from "./lib/release/tarball.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const USAGE = "usage: node scripts/release.mjs vX.Y.Z [--release]";

// inherit: the child prints to this terminal (the suite, gh); otherwise its output is captured.
const runIn =
  (root) =>
  (cmd, args, { inherit = false } = {}) =>
    spawnSync(cmd, args, { cwd: root, encoding: "utf8", stdio: inherit ? "inherit" : "pipe", maxBuffer: 64 * 1024 * 1024 });

const quoted = (args) => args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(" ");

class Refused extends Error {
  constructor(problems) {
    super(problems.join("\n"));
    this.problems = problems;
  }
}

const refuseIf = (problems) => {
  if (problems.length) throw new Refused(problems);
};

// The suite through the one entry point (NFR2.1, NFR2.2): read back from its JSON report, never its log.
function runSuite(d, work) {
  const file = path.join(work, "report.json");
  const r = d.run(process.execPath, ["scripts/check.mjs", "--report", file], { inherit: true });
  if (r.error) throw new Refused([`scripts/check.mjs could not run: ${r.error.message}`]);
  refuseIf(reportProblems({ exitCode: r.status, text: readReport(file) }));
}

function publish(d, { version, facts, work, log }) {
  let built;
  try {
    built = buildTarball({ root: d.root, version, sha: facts.head, dir: work, run: d.run });
  } catch (e) {
    throw new Refused([`the tarball could not be built: ${e.message}`]);
  }
  const { file, sha256 } = built;
  log(`tarball ${tarballName(version)} sha256 ${sha256}`);
  const args = publishArgs({ version, file, sha: facts.head, sha256, previousTag: facts.previousTag, repo: facts.repo });
  // from here the tag or the Release may exist: a failure is late (NFR3.6)
  const r = d.run("gh", args, { inherit: true });
  const failure = r.error
    ? `gh release create could not run: ${r.error.message}`
    : r.status !== 0
      ? `gh release create exited ${r.status}`
      : null;
  if (failure) {
    log(lateFailureText(version, failure, facts.repo));
    return 1;
  }
  log(`released ${version} at ${facts.head}: ${tarballName(version)} sha256 ${sha256}`);
  return 0;
}

function dryRun({ version, facts, work, log }) {
  const file = path.join(work, tarballName(version));
  const args = publishArgs({ version, file, sha: facts.head, sha256: "<sha256>", previousTag: facts.previousTag, repo: facts.repo });
  log(`dry run: every check passed. With --release it would build ${file} (git archive ${facts.head} plus the built dist/mods/) and run:`);
  log(`  gh ${quoted(args)}`);
  log("dry run: nothing was made (no tag, no Release, no tarball)");
  return 0;
}

export async function release(argv, deps = {}) {
  const root = deps.root ?? ROOT;
  const d = {
    root,
    run: runIn(root),
    log: console.log,
    mkdtemp: () => fs.mkdtempSync(path.join(os.tmpdir(), "hc-release-")),
    checklist: readChecklist,
    ...deps,
  };
  const [version, flag, ...rest] = argv;
  if (!version || version.startsWith("--") || rest.length || (flag !== undefined && flag !== "--release")) {
    d.log(USAGE);
    return 2;
  }
  const log = (l) => d.log(`release ${version}: ${l}`);
  let work = null;
  try {
    refuseIf([versionProblem(version)].filter(Boolean));
    let facts;
    try {
      facts = gatherFacts(version, d.run);
    } catch (e) {
      throw new Refused([e.message]);
    }
    refuseIf([...refusals(version, facts), ...checklistProblems(version, d.checklist(d.root, version))]);
    work = d.mkdtemp();
    runSuite(d, work);
    let now;
    try {
      now = gatherState(d.run);
    } catch (e) {
      throw new Refused([e.message]);
    }
    refuseIf(driftProblems(facts, now));
    return flag === "--release" ? publish(d, { version, facts, work, log }) : dryRun({ version, facts, work, log });
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    for (const p of e.problems) log(`refused: ${p}`);
    log("nothing was made (no tag, no Release, no tarball)");
    return 1;
  } finally {
    if (work) fs.rmSync(work, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await release(process.argv.slice(2));
  } catch (e) {
    console.error(`release: ${e.message}`);
    process.exitCode = 1;
  }
}
