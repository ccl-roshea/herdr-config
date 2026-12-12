// The release script (NFR3.1 to NFR3.9) with every command stubbed: a dry run, a green release, every refusal, a
// late failure; and a static test over its source. No test here runs git, tar, gzip or gh for real.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { release } from "../release.mjs";

const SCRIPTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHA = "a".repeat(40);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hc-release-test-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const TEMPLATE = "# Form checklist vX.Y.Z\n- [ ] a\n- [ ] b\n";
const RECORD = "# Form checklist v0.1.0\n- [x] a\n- [x] b\n";
const checkResult = (status, detail = "") => ({ name: "smoke test", status, detail });
const greenReport = { checks: [{ name: "build", status: "pass", detail: "" }, checkResult("pass")], passed: 2, failed: 0, skipped: 0 };

// A world of stubs. git: answers keyed "git a b"; afterSuite: git answers that hold once the suite ran; report: what
// check.mjs writes (null: nothing); checkExit; ghExit.
function world({ git = {}, afterSuite = {}, report = greenReport, checkExit = 0, ghExit = 0, record = RECORD } = {}) {
  let suiteRan = false;
  const calls = [];
  const lines = [];
  const temps = [];
  const root = fs.mkdtempSync(path.join(tmp, "root-"));
  fs.mkdirSync(path.join(root, "dist"));
  const gitAnswers = {
    "git rev-parse --abbrev-ref HEAD": { stdout: "main\n" },
    "git rev-parse HEAD": { stdout: `${SHA}\n` },
    "git rev-parse origin/main": { stdout: `${SHA}\n` },
    "git rev-list --left-right --count HEAD...origin/main": { stdout: "0\t0\n" },
    "git describe --tags --abbrev=0": { status: 128, stderr: "No names found" },
    "git remote get-url origin": { stdout: "https://github.com/ccl-roshea/herdr-config.git\n" },
    ...git,
  };
  const run = (cmd, args) => {
    const key = [cmd, ...args].join(" ");
    calls.push({ cmd, args });
    if (cmd === "git" && args[0] === "-C") return { status: 0, stdout: args[3] === "show" ? "1700000000\n" : "" };
    if (cmd === "git") return { status: 0, stdout: "", stderr: "", ...gitAnswers[key], ...(suiteRan ? afterSuite[key] : {}) };
    if (cmd === process.execPath) {
      suiteRan = true;
      if (report) fs.writeFileSync(args[args.indexOf("--report") + 1], JSON.stringify(report));
      return { status: checkExit };
    }
    if (cmd === "gzip") fs.writeFileSync(`${args[1]}.gz`, "tarball bytes");
    if (cmd === "gh") return { status: ghExit, stderr: ghExit ? "HTTP 502" : "" };
    return { status: 0, stdout: "" };
  };
  const deps = {
    root,
    run,
    log: (l) => lines.push(l),
    mkdtemp: () => (temps.push(fs.mkdtempSync(path.join(tmp, "work-"))), temps.at(-1)),
    checklist: () => ({ template: TEMPLATE, record, names: record ? ["v0.1.0.md"] : [] }),
  };
  const ran = (cmd, first) => calls.filter((c) => c.cmd === cmd && (first === undefined || c.args[0] === first));
  return { deps, calls, lines, temps, ran };
}

const noPushOrTag = (calls) =>
  assert.ok(
    // `git tag -l <v>` only lists; any other tag or push call would make or send one
    !calls.some((c) => c.cmd === "git" && (c.args.includes("push") || (c.args[0] === "tag" && c.args[1] !== "-l"))),
    "the script ran git tag or git push",
  );

test("without --release: every refusal check and the suite run, then it prints what it would run and makes nothing", async () => {
  const w = world();
  assert.equal(await release(["v0.1.0"], w.deps), 0);
  assert.equal(w.ran("gh").length, 0);
  assert.equal(w.ran("gzip").length, 0);
  assert.equal(w.ran(process.execPath).length, 1);
  assert.ok(!w.calls.some((c) => c.args.includes("archive")));
  const out = w.lines.join("\n");
  assert.match(out, /dry run/);
  assert.match(
    out,
    /gh release create v0\.1\.0 .*herdr-config-v0\.1\.0\.tar\.gz --target a{40} --title v0\.1\.0 --notes "sha256: <sha256>" --generate-notes --repo ccl-roshea\/herdr-config$/m,
  );
  assert.match(out, /nothing was made/);
  noPushOrTag(w.calls);
});

test("with --release on green: suite, tarball, then exactly one gh release create at HEAD with the printed sha256", async () => {
  const w = world();
  assert.equal(await release(["v0.1.0", "--release"], w.deps), 0);
  const gh = w.ran("gh");
  assert.equal(gh.length, 1);
  const args = gh[0].args;
  assert.deepEqual(args.slice(0, 3), ["release", "create", "v0.1.0"]);
  assert.equal(args[args.indexOf("--target") + 1], SHA);
  const hash = args[args.indexOf("--notes") + 1].replace("sha256: ", "");
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.ok(w.lines.some((l) => l.includes(`sha256 ${hash}`)));
  assert.ok(!args.includes("--notes-start-tag"));
  assert.equal(args[args.indexOf("--repo") + 1], "ccl-roshea/herdr-config");
  // order: facts, the suite with --report into the temp folder, the state read again, the tarball, gh
  const order = w.calls.map((c) => (c.cmd === "git" ? `git ${c.args[0] === "-C" ? c.args[2] : c.args[0]}` : path.basename(c.cmd)));
  assert.equal(order[0], "git fetch");
  assert.deepEqual(order.slice(-9), [
    path.basename(process.execPath),
    "git rev-parse",
    "git status",
    "git rev-parse",
    "git show",
    "git archive",
    "tar",
    "gzip",
    "gh",
  ]);
  const check = w.ran(process.execPath)[0].args;
  assert.deepEqual(check.slice(0, 2), ["scripts/check.mjs", "--report"]);
  // every path it writes is in its temp folder
  for (const p of [check[2], ...w.calls.filter((c) => c.args.includes("-o")).map((c) => c.args[c.args.indexOf("-o") + 1])])
    assert.ok(p.startsWith(`${w.temps[0]}${path.sep}`), p);
  assert.equal(fs.existsSync(w.temps[0]), false, "the temp folder is removed after");
  noPushOrTag(w.calls);
});

test("a later release starts its notes at the previous tag", async () => {
  const w = world({ git: { "git describe --tags --abbrev=0": { stdout: "v0.1.0\n" } } });
  const v2 = { ...w.deps, checklist: () => ({ template: TEMPLATE, record: RECORD.replace("v0.1.0", "v0.2.0"), names: ["v0.2.0.md"] }) };
  assert.equal(await release(["v0.2.0", "--release"], v2), 0);
  assert.deepEqual(w.ran("gh")[0].args.slice(-4, -2), ["--notes-start-tag", "v0.1.0"]);
});

test("after the suite: a moved branch, a dirty tree or a new HEAD refuses; no tarball, no gh, with or without --release", async () => {
  const rows = [
    [{ "git rev-parse --abbrev-ref HEAD": { stdout: "other\n" } }, /refused: after the suite: the branch is other, not main/],
    [{ "git status --porcelain": { stdout: "?? new-file\n" } }, /refused: after the suite: the working tree is not clean/],
    [{ "git rev-parse HEAD": { stdout: `${"b".repeat(40)}\n` } }, /refused: after the suite: HEAD moved from a{40} to b{40}/],
    [{ "git status --porcelain": { status: 128, stderr: "broken" } }, /refused: git status --porcelain exited 128: broken/],
  ];
  for (const [afterSuite, want] of rows)
    for (const argv of [["v0.1.0", "--release"], ["v0.1.0"]]) {
      const w = world({ afterSuite });
      assert.equal(await release(argv, w.deps), 1, `${want} ${argv}`);
      const out = w.lines.join("\n");
      assert.match(out, want);
      assert.match(out, /nothing was made/);
      assert.doesNotMatch(out, /dry run: every check passed/);
      assert.equal(w.ran(process.execPath).length, 1);
      assert.ok(!w.calls.some((c) => c.args.includes("archive")));
      assert.equal(w.ran("gh").length, 0);
      assert.equal(fs.existsSync(w.temps[0]), false);
    }
});

test("every refusal before the suite exits 1, runs no suite, builds nothing and calls no gh", async () => {
  const rows = [
    [{}, ["v0.1"], /version "v0\.1" is not vX\.Y\.Z/],
    [{ git: { "git rev-parse --abbrev-ref HEAD": { stdout: "aidlc/x\n" } } }, null, /not on main/],
    [{ git: { "git status --porcelain": { stdout: " M a\n" } } }, null, /not clean/],
    [
      {
        git: {
          "git rev-parse origin/main": { stdout: "b\n" },
          "git rev-list --left-right --count HEAD...origin/main": { stdout: "1\t0\n" },
        },
      },
      null,
      /ahead of origin\/main/,
    ],
    [
      {
        git: {
          "git rev-parse origin/main": { stdout: "b\n" },
          "git rev-list --left-right --count HEAD...origin/main": { stdout: "0\t2\n" },
        },
      },
      null,
      /behind origin\/main/,
    ],
    [
      {
        git: {
          "git rev-parse origin/main": { stdout: "b\n" },
          "git rev-list --left-right --count HEAD...origin/main": { stdout: "1\t2\n" },
        },
      },
      null,
      /diverged/,
    ],
    [{ git: { "git tag -l v0.1.0": { stdout: "v0.1.0\n" } } }, null, /tag v0\.1\.0 exists locally/],
    [{ git: { "git ls-remote --tags origin refs/tags/v0.1.0": { stdout: `${SHA}\trefs/tags/v0.1.0\n` } } }, null, /exists on origin/],
    [{ git: { "git fetch origin": { status: 128, stderr: "no network" } } }, null, /git fetch origin exited 128: no network/],
    [
      { git: { "git remote get-url origin": { stdout: "https://gitlab.com/a/b.git\n" } } },
      null,
      /origin https:\/\/gitlab\.com\/a\/b\.git is not a GitHub URL/,
    ],
    [{ record: null }, null, /no checklist record at docs\/release\/checklists\/v0\.1\.0\.md/],
    [{ record: RECORD.replace("[x] b", "[ ] b") }, null, /1 unticked box/],
    [{ record: "# Form checklist v0.1.0\n- [x] a\n" }, null, /fewer than the template's 2/],
  ];
  for (const [change, argv, want] of rows) {
    const w = world(change);
    assert.equal(await release(argv ?? ["v0.1.0", "--release"], w.deps), 1, String(want));
    const out = w.lines.join("\n");
    assert.match(out, want);
    assert.match(out, /nothing was made/, String(want));
    assert.equal(w.ran(process.execPath).length, 0, String(want));
    assert.equal(w.ran("gh").length, 0, String(want));
    assert.equal(w.ran("gzip").length, 0, String(want));
    noPushOrTag(w.calls);
  }
});

test("the suite's result refuses on a skip, a fail, a missing report or a non-zero exit; nothing is built", async () => {
  const rows = [
    [{ report: { ...greenReport, checks: [checkResult("skip", "HERDR_SMOKE_SKIP=1")] } }, /"smoke test" was skipped/],
    [{ report: { ...greenReport, checks: [checkResult("fail")] }, checkExit: 1 }, /"smoke test" failed/],
    [{ report: null }, /no report/],
    [{ checkExit: 1 }, /scripts\/check\.mjs exited 1/],
  ];
  for (const [change, want] of rows) {
    const w = world(change);
    assert.equal(await release(["v0.1.0", "--release"], w.deps), 1, String(want));
    assert.match(w.lines.join("\n"), want);
    assert.match(w.lines.join("\n"), /nothing was made/);
    assert.equal(w.ran("gh").length, 0);
    assert.equal(w.ran("gzip").length, 0);
    assert.equal(fs.existsSync(w.temps[0]), false);
  }
});

test("a tarball that cannot be built refuses before gh: nothing was made", async () => {
  const w = world();
  const run = w.deps.run;
  const deps = {
    ...w.deps,
    run: (cmd, args) => (cmd === "tar" ? (w.calls.push({ cmd, args }), { status: 2, stderr: "tar: no" }) : run(cmd, args)),
  };
  assert.equal(await release(["v0.1.0", "--release"], deps), 1);
  assert.match(w.lines.join("\n"), /refused: the tarball could not be built: tar --append .* exited 2: tar: no/);
  assert.match(w.lines.join("\n"), /nothing was made/);
  assert.equal(w.ran("gh").length, 0);
});

test("a late failure in gh exits 1 and prints the tag, the failure and the cleanup; the script runs neither cleanup", async () => {
  const w = world({ ghExit: 1 });
  assert.equal(await release(["v0.1.0", "--release"], w.deps), 1);
  const out = w.lines.join("\n");
  assert.match(out, /FAILED after gh release create started: gh release create exited 1/);
  assert.match(out, /gh release delete v0\.1\.0 --yes --repo /);
  assert.match(out, /git push --delete origin v0\.1\.0/);
  assert.equal(w.ran("gh").length, 1);
  noPushOrTag(w.calls);
});

test("a bad argument prints the usage and exits 2 before anything runs", async () => {
  for (const argv of [[], ["v0.1.0", "--force"], ["v0.1.0", "--release", "x"], ["--release"]]) {
    const w = world();
    assert.equal(await release(argv, w.deps), 2, argv.join(" "));
    assert.match(w.lines.join("\n"), /usage: node scripts\/release\.mjs vX\.Y\.Z \[--release\]/);
    assert.equal(w.calls.length, 0);
  }
});

// The static test (NFR3.1, NFR3.2, NFR3.7) over scripts/release.mjs and scripts/lib/release/.
const sources = () => [
  ["release.mjs", fs.readFileSync(path.join(SCRIPTS, "release.mjs"), "utf8")],
  ...fs
    .readdirSync(path.join(SCRIPTS, "lib", "release"))
    .sort()
    .map((f) => [`lib/release/${f}`, fs.readFileSync(path.join(SCRIPTS, "lib", "release", f), "utf8")]),
];

test("no shell, no exec, no git tag or push, no token, no secret read from the environment", () => {
  const all = sources();
  assert.ok(all.length >= 7, all.map(([f]) => f).join(", "));
  for (const [file, src] of all) {
    assert.doesNotMatch(src, /shell:\s*true/, file);
    assert.doesNotMatch(src, /\bexec(Sync)?\(/, file);
    assert.doesNotMatch(src, /git tag/, file);
    assert.doesNotMatch(src, /\[\s*["'](tag|push)["']/, file);
    assert.doesNotMatch(src, /--token/, file);
    for (const m of src.matchAll(/process\.env(?:\.(\w+)|\[\s*["'`]([^"'`]+)["'`]\s*\])/g))
      assert.doesNotMatch(m[1] ?? m[2], /TOKEN|SECRET|KEY|PASSWORD/i, `${file}: ${m[0]}`);
    assert.doesNotMatch(src, /process\.env\s*\[\s*[^"'`\s]/, `${file}: a computed environment read`);
    // "git push" appears only in the printed cleanup line, never run
    for (const line of src.split("\n").filter((l) => l.includes("git push")))
      assert.match(line, /`\s+git push --delete origin \$\{version\}`/, file);
  }
});
