import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadFixtures } from "../smoke/fake-cao.mjs";
import {
  NORMAL_STAND_INS,
  SCRATCH_SESSIONS,
  catSpaceArgs,
  startCatSpace,
  cdStandInSendArgs,
  shellSpaceArgs,
  startShellSpace,
  SECOND_MACHINE,
  secondMachineArgs,
  secondMachineRemoveArgs,
  startMachineAgent,
  machineAddArgs,
  makeScratchFolders,
  makeScratchRepo,
  normalStandInArgs,
  prepareHome,
  quietArgs,
  scratchLayout,
  setLayoutOption,
  setupCao,
  standInArgs,
  startCaoPane,
  startNormalAgents,
  startTerminal,
  subAgentArgs,
  writeSwayConfig,
} from "../smoke/home.mjs";
import { isoEnv, makeRoot, newRun } from "../smoke/iso.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const made = [];
const scratch = () => (made.push(makeRoot("/tmp/hs-test-")), made.at(-1));
after(() => made.forEach((r) => fs.rmSync(r, { recursive: true, force: true })));

// Every caoPort value in a layout, wherever it sits.
const ports = (node) =>
  Array.isArray(node)
    ? node.flatMap(ports)
    : node && typeof node === "object"
      ? Object.entries(node).flatMap(([k, v]) => (k === "caoPort" ? [v] : ports(v)))
      : [];
const withoutPorts = (node) =>
  Array.isArray(node)
    ? node.map(withoutPorts)
    : node && typeof node === "object"
      ? Object.fromEntries(
          Object.entries(node)
            .filter(([k]) => k !== "caoPort")
            .map(([k, v]) => [k, withoutPorts(v)]),
        )
      : node;

test("scratchLayout changes every caoPort and nothing else, and leaves its input alone", () => {
  const original = JSON.parse(fs.readFileSync(path.join(repo, "layouts/tree.json"), "utf8"));
  const before = structuredClone(original);
  const out = scratchLayout(original, 45123);
  assert.deepEqual(original, before);
  assert.ok(ports(original).length >= 2);
  assert.ok(ports(out).every((p) => p === 45123));
  assert.equal(ports(out).length, ports(original).length);
  assert.deepEqual(withoutPorts(out), withoutPorts(original));
});

test("prepareHome copies the built mods and writes the scratch layout, never touching the repository's file", () => {
  const root = scratch();
  const layoutBefore = fs.readFileSync(path.join(repo, "layouts/tree.json"), "utf8");
  prepareHome(root, 45123, { repo });
  const app = path.join(root, "app");
  // r2 U5: and focus-status from source (shipped unbuilt), for layout focus
  assert.deepEqual(fs.readdirSync(path.join(app, "mods")).sort(), [...fs.readdirSync(path.join(repo, "dist/mods")), "focus-status"].sort());
  assert.ok(fs.existsSync(path.join(app, "mods/cao-window-side/main.js")));
  // #68: layout tree (and focus), no layout cao
  assert.deepEqual(fs.readdirSync(path.join(app, "layouts")).sort(), ["focus.json", "tree.json"]);
  const written = JSON.parse(fs.readFileSync(path.join(app, "layouts/tree.json"), "utf8"));
  assert.deepEqual(written, scratchLayout(JSON.parse(layoutBefore), 45123));
  assert.equal(fs.readFileSync(path.join(repo, "layouts/tree.json"), "utf8"), layoutBefore);
});

test("prepareHome also writes layout tree with caoPort pointed at the fake server, and an empty .zshrc in the scratch home", () => {
  const root = scratch();
  const treeBefore = fs.readFileSync(path.join(repo, "layouts/tree.json"), "utf8");
  prepareHome(root, 45123, { repo });
  const written = JSON.parse(fs.readFileSync(path.join(root, "app/layouts/tree.json"), "utf8"));
  assert.deepEqual(written, scratchLayout(JSON.parse(treeBefore), 45123));
  assert.ok(ports(written).length >= 4, "tree-side and the three CAO blocks");
  assert.ok(ports(written).every((p) => p === 45123));
  assert.equal(fs.readFileSync(path.join(root, "home/.zshrc"), "utf8"), "", "zsh's new-user menu never stops a stand-in");
  assert.equal(fs.readFileSync(path.join(repo, "layouts/tree.json"), "utf8"), treeBefore);
});

test("prepareHome (r2 U2) copies this repository's keys.json, so the window smoke test presses the real bindings", () => {
  const root = scratch();
  prepareHome(root, 45123, { repo });
  assert.equal(fs.readFileSync(path.join(root, "app/keys.json"), "utf8"), fs.readFileSync(path.join(repo, "config/keys.json"), "utf8"));
});

test("prepareHome (r2 U5) copies layout focus and its mod focus-status as they ship, so T19 and T20 reach focus", () => {
  const root = scratch();
  prepareHome(root, 45123, { repo });
  for (const [from, to] of [
    ["layouts/focus.json", "app/layouts/focus.json"],
    ["mods/focus-status/main.js", "app/mods/focus-status/main.js"],
    ["mods/focus-status/mod.json", "app/mods/focus-status/mod.json"],
  ])
    assert.equal(fs.readFileSync(path.join(root, to), "utf8"), fs.readFileSync(path.join(repo, from), "utf8"), to);
});

test("a normal stand-in agent is a new Herdr space running sh that reports its state by OSC 7501, then sleeps", () => {
  const args = normalStandInArgs("tree-a", "working");
  assert.deepEqual(args.slice(0, 2), ["do", "space.new"]);
  const spec = JSON.parse(args[2]);
  assert.deepEqual(Object.keys(spec).sort(), ["argv", "focus", "name"]);
  assert.equal(spec.name, "tree-a");
  assert.equal(spec.focus, false);
  assert.deepEqual(spec.argv.slice(0, 2), ["sh", "-c"]);
  assert.match(spec.argv[2], /printf '\\033\]7501;state=%s:app=stand-in\\007' "\$1"/);
  assert.match(spec.argv[2], /sleep 3600$/);
  assert.deepEqual(spec.argv.slice(3), ["stand-in", "working"]);
  assert.throws(() => normalStandInArgs("a b", "idle"), /name/);
  assert.throws(() => normalStandInArgs("tree-a", "idle;rm"), /state/);
  assert.equal(NORMAL_STAND_INS.length, 2);
});

test("startNormalAgents starts each stand-in in its own space and returns their terminal addresses; a failure stops it", () => {
  const run = { ...newRun(scratch()), gatePassed: true };
  const calls = [];
  const ok = (r, cmd, args) => {
    calls.push([cmd, ...args]);
    return { status: 0, stdout: JSON.stringify({ space: "s", tab: "b", terminal: `t${calls.length}` }) };
  };
  assert.deepEqual(startNormalAgents(run, { runIsoFn: ok }), ["t1", "t2"]);
  assert.deepEqual(
    calls,
    NORMAL_STAND_INS.map(([name, state]) => ["herdr-app", ...normalStandInArgs(name, state)]),
  );
  assert.throws(
    () => startNormalAgents(run, { runIsoFn: () => ({ status: 1, stdout: '{"error":"no core"}', stderr: "" }) }),
    /stand-in tree-a.*no core/,
  );
  assert.throws(() => startNormalAgents(run, { runIsoFn: () => ({ status: 0, stdout: "{}" }) }), /no terminal/);
});

test("a normal stand-in may start in a folder: space.new gets it; a relative folder is refused", () => {
  const spec = JSON.parse(normalStandInArgs("r-main", "idle", "/tmp/hs-x/repos/r")[2]);
  assert.equal(spec.folder, "/tmp/hs-x/repos/r");
  assert.deepEqual(spec.argv.slice(3), ["stand-in", "idle"]);
  assert.throws(() => normalStandInArgs("r-main", "idle", "repos/r"), /folder/);
  const run = { ...newRun(scratch()), gatePassed: true };
  const calls = [];
  const ok = (r, cmd, args) => (calls.push(args), { status: 0, stdout: JSON.stringify({ terminal: `t${calls.length}` }) });
  assert.deepEqual(startNormalAgents(run, { runIsoFn: ok, list: [["r-main", "idle", "/tmp/hs-x/repos/r"]] }), ["t1"]);
  assert.deepEqual(calls, [normalStandInArgs("r-main", "idle", "/tmp/hs-x/repos/r")]);
});

test("makeScratchRepo: repository r on branch main with one empty commit and worktree feat-x, under the root, by fixed git argument arrays", () => {
  const root = scratch();
  const calls = [];
  const out = makeScratchRepo(root, { runGit: (args, opts) => (calls.push([args, opts]), { status: 0 }) });
  const r = path.join(root, "repos", "r");
  const wt = path.join(root, "repos", "r-feat-x");
  assert.deepEqual(out, { main: r, worktree: wt });
  assert.deepEqual(
    calls.map(([args, opts]) => [args, opts.cwd]),
    [
      [["init", "-b", "main", r], root],
      [["commit", "--allow-empty", "-m", "init"], r],
      [["worktree", "add", "-b", "feat-x", wt], r],
    ],
  );
  for (const [, { env }] of calls) {
    assert.deepEqual(env, {
      ...isoEnv(root),
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "smoke test",
      GIT_AUTHOR_EMAIL: "smoke@test.invalid",
      GIT_COMMITTER_NAME: "smoke test",
      GIT_COMMITTER_EMAIL: "smoke@test.invalid",
    });
    assert.ok(env.HOME.startsWith(root), "git's HOME is the scratch home");
  }
});

test("makeScratchRepo: a failing git step stops with its reason; a root that is not a scratch root is refused before any git", () => {
  const root = scratch();
  const failing = (args) => (args[0] === "commit" ? { status: 128, stderr: "no identity" } : { status: 0 });
  assert.throws(() => makeScratchRepo(root, { runGit: failing }), /git commit.*no identity/);
  const calls = [];
  assert.throws(() => makeScratchRepo("/home/x", { runGit: (a) => (calls.push(a), { status: 0 }) }), /scratch root/);
  assert.equal(calls.length, 0);
  // the real spawner makes a working repository in the scratch root
  const real = makeScratchRepo(scratch());
  assert.ok(fs.existsSync(path.join(real.main, ".git")));
  assert.ok(fs.existsSync(path.join(real.worktree, ".git")));
});

// #56 (T15): a detached worktree beside the branch one, by one more fixed git argument array.
test("makeScratchRepo (#56): detach adds a detached worktree <root>/repos/<detach>; a bad name is refused before any git", () => {
  const root = scratch();
  const calls = [];
  const out = makeScratchRepo(root, {
    name: "r15",
    detach: "target-legal",
    runGit: (args, opts) => (calls.push([args, opts.cwd]), { status: 0 }),
  });
  const r = path.join(root, "repos", "r15");
  const wt = path.join(root, "repos", "target-legal");
  assert.deepEqual(out, { main: r, worktree: path.join(root, "repos", "r15-feat-x"), detached: wt });
  assert.deepEqual(calls.at(-1), [["worktree", "add", "--detach", wt], r]);
  assert.equal(calls.length, 4);
  const none = [];
  assert.throws(() => makeScratchRepo(root, { detach: "../x", runGit: (a) => (none.push(a), { status: 0 }) }), /detach/);
  assert.equal(none.length, 0);
  // the real spawner: git sees a detached HEAD there
  const real = makeScratchRepo(scratch(), { detach: "target-legal" });
  assert.ok(fs.existsSync(path.join(real.detached, ".git")));
});

// #56 (T15): a plain shell space (no argv), then a `cd` and a stand-in typed into it, so the pane's folder moves.
test("shellSpaceArgs and startShellSpace (#56): space.new with name, folder and no program; its terminal returned", () => {
  const args = shellSpaceArgs("where-cd", "/tmp/hs-x/folders/where/a");
  assert.deepEqual(args.slice(0, 2), ["do", "space.new"]);
  assert.deepEqual(JSON.parse(args[2]), { name: "where-cd", folder: "/tmp/hs-x/folders/where/a", focus: false });
  assert.throws(() => shellSpaceArgs("a b", "/tmp/hs-x"), /name/);
  assert.throws(() => shellSpaceArgs("ok", "folders/a"), /folder/);
  const run = { ...newRun(scratch()), gatePassed: true };
  const calls = [];
  const ok = (r, cmd, a) => (calls.push([cmd, ...a]), { status: 0, stdout: JSON.stringify({ terminal: "t7" }) });
  assert.equal(startShellSpace(run, "where-cd", "/tmp/hs-x/folders/where/a", { runIsoFn: ok }), "t7");
  assert.deepEqual(calls, [["herdr-app", ...shellSpaceArgs("where-cd", "/tmp/hs-x/folders/where/a")]]);
  assert.throws(() => startShellSpace(run, "where-cd", "/tmp/hs-x", { runIsoFn: () => ({ status: 0, stdout: "{}" }) }), /no terminal/);
});

test("catSpaceArgs and startCatSpace (r2 U5 T19): space.new running cat -v, not focused; bad names and folders refused", () => {
  const args = catSpaceArgs("lp19a", "/tmp/hs-x");
  assert.deepEqual(args.slice(0, 2), ["do", "space.new"]);
  assert.deepEqual(JSON.parse(args[2]), { name: "lp19a", folder: "/tmp/hs-x", focus: false, argv: ["cat", "-v"] });
  assert.throws(() => catSpaceArgs("a b", "/tmp/hs-x"), /name/);
  assert.throws(() => catSpaceArgs("ok", "folders/a"), /folder/);
  const run = { ...newRun(scratch()), gatePassed: true };
  const calls = [];
  const ok = (r, cmd, a) => (calls.push([cmd, ...a]), { status: 0, stdout: JSON.stringify({ terminal: "t9" }) });
  assert.equal(startCatSpace(run, "lp19a", "/tmp/hs-x", { runIsoFn: ok }), "t9");
  assert.deepEqual(calls, [["herdr-app", ...catSpaceArgs("lp19a", "/tmp/hs-x")]]);
  assert.throws(() => startCatSpace(run, "lp19a", "/tmp/hs-x", { runIsoFn: () => ({ status: 0, stdout: "{}" }) }), /no terminal/);
});

test("cdStandInSendArgs (#56): hc send of `cd <folder> && exec sh -c <report>`; an unsafe folder, address or state is refused", () => {
  const [verb, address, text] = cdStandInSendArgs("t7", "/tmp/hs-x/folders/where/b", "idle");
  assert.deepEqual([verb, address], ["send", "t7"]);
  assert.equal(text, `cd /tmp/hs-x/folders/where/b && exec sh -c "printf '\\033]7501;state=%s:app=stand-in\\007' idle; exec sleep 3600"`);
  assert.equal(cdStandInSendArgs("cao-local/t3", "/tmp/hs-x/b", "working")[1], "cao-local/t3");
  for (const folder of ["/tmp/hs x/b", "/tmp/hs-x/b;rm", "/tmp/hs-x/$(b)", "b", "/tmp/'b'"])
    assert.throws(() => cdStandInSendArgs("t7", folder, "idle"), /folder/, folder);
  assert.throws(() => cdStandInSendArgs("-t7", "/tmp/hs-x/b", "idle"), /address/);
  assert.throws(() => cdStandInSendArgs("t7", "/tmp/hs-x/b", "idle; rm"), /state/);
});

// U3 (T3): folders not in git, under the run's root only.
test("makeScratchFolders: makes each folder under <root>/folders/ and returns their absolute paths", () => {
  const root = scratch();
  const out = makeScratchFolders(root, ["notes/a", "notes/b"]);
  const want = ["a", "b"].map((n) => path.join(root, "folders", "notes", n));
  assert.deepEqual(out, { kind: "folders", paths: want });
  for (const p of want) assert.ok(fs.statSync(p).isDirectory(), p);
});

test("makeScratchFolders: a root that is not a /tmp/hs-* scratch root is refused, nothing written", () => {
  for (const root of ["/home/x", "/tmp/other", "/tmp/hs-x/deeper", "", null]) {
    const out = makeScratchFolders(root, ["notes/a"]);
    assert.equal(out.kind, "error", String(root));
    assert.match(out.reason, /scratch root/);
  }
  assert.equal(fs.existsSync("/tmp/other/folders"), false);
});

test("makeScratchFolders: an empty, absolute or .. path is refused before any folder is made", () => {
  const root = scratch();
  for (const rels of [["notes/a", ""], ["notes/a", "/etc/x"], ["notes/a", "../x"], ["notes/../../x"], "notes/a", [42]]) {
    const out = makeScratchFolders(root, rels);
    assert.equal(out.kind, "error", JSON.stringify(rels));
    assert.match(out.reason, /folder/);
  }
  assert.equal(fs.existsSync(path.join(root, "folders")), false);
});

test("prepareHome fails with a clear reason when the mods are not built", () => {
  const fakeRepo = scratch();
  fs.mkdirSync(path.join(fakeRepo, "layouts"));
  fs.writeFileSync(path.join(fakeRepo, "layouts/tree.json"), "{}");
  assert.throws(() => prepareHome(scratch(), 1, { repo: fakeRepo }), /dist\/mods.*build/);
});

test("the CAO machine is added as upstream's local topology: --via 'sh -c', name cao-local, hc session cao", () => {
  assert.deepEqual(machineAddArgs(), ["machine", "add", "--via", "sh -c", "--name", "cao-local", "--session", "cao"]);
});

test("a stand-in terminal runs only a shell on cao-local, labelled with its fixture CAO session and terminal id", () => {
  assert.deepEqual(standInArgs("cao-alpha", "a1b2c3d4"), [
    "run",
    "--bg",
    "--no-parent",
    "--on",
    "cao-local",
    "--label",
    "cao.session=cao-alpha",
    "--label",
    "cao.terminal_id=a1b2c3d4",
    "--",
    "sh",
    "-c",
    "sleep 3600",
  ]);
  assert.throws(() => standInArgs("a b", "x"), /name/);
});

// U5 (T5): a stand-in may carry more cao.* labels, and report a state or one working-to-done turn with a text line
// printed between; state and text reach the fixed sh -c program only as positional arguments.
const TURN_ARGS = (from, to, text) => ["--", "sh", "-c", standInArgs("s", "t", { state: "idle" }).at(-5), "stand-in", from, to, text];
test("standInArgs opts: extra cao.* labels after the two fixed ones; a bad label key or value is refused", () => {
  const args = standInArgs("cao-t5", "s5", { labels: { "cao.profile": "supervisor", "cao.window": "sup-t5" } });
  assert.deepEqual(args, [
    ...standInArgs("cao-t5", "s5").slice(0, 9),
    "--label",
    "cao.profile=supervisor",
    "--label",
    "cao.window=sup-t5",
    "--",
    "sh",
    "-c",
    "sleep 3600",
  ]);
  assert.throws(() => standInArgs("s", "t", { labels: { "herdr.space": "x" } }), /label/);
  assert.throws(() => standInArgs("s", "t", { labels: { "cao.profile": "a;b" } }), /label/);
});

test("standInArgs opts: a [from, to] state pair and a text run the turn program with them as positional arguments", () => {
  const args = standInArgs("cao-t5", "w6", { state: ["working", "done"], text: "37% until auto-compact" });
  const program = args.at(-5);
  assert.deepEqual(args.slice(-8), TURN_ARGS("working", "done", "37% until auto-compact"));
  assert.match(program, /^printf '\\033\]7501;state=%s:app=stand-in\\007' "\$1"; sleep 2; /);
  assert.match(program, /printf '%s\\n' "\$3"/);
  assert.match(program, /"\$2"; exec sleep 3600$/);
  assert.ok(!program.includes("37%"), "the text is never spliced into the program");
});

test("standInArgs opts: one state reports it twice with no text; a bad state is refused", () => {
  assert.deepEqual(standInArgs("s", "t", { state: "idle" }).slice(-8), TURN_ARGS("idle", "idle", ""));
  assert.throws(() => standInArgs("s", "t", { state: "busy" }), /state/);
  assert.throws(() => standInArgs("s", "t", { state: ["working", "idle;rm"] }), /state/);
});

// U8 (T9): until: the stand-in reports from, waits (every 0.2 s) until the file exists, then reports to; the file a
// positional argument under a /tmp/hs- scratch root, never spliced into the program.
test("standInArgs opts: until reports from, waits for the file under the scratch root, then reports to", () => {
  const flag = "/tmp/hs-AbC123/t9-flag";
  const args = standInArgs("cao-t9", "w9c", { state: ["working", "idle"], until: flag });
  assert.deepEqual(args.slice(0, -8), standInArgs("cao-t9", "w9c").slice(0, -4));
  const program = args.at(-5);
  assert.deepEqual(args.slice(-8), ["--", "sh", "-c", program, "stand-in", "working", "idle", flag]);
  assert.match(program, /^printf '\\033\]7501;state=%s:app=stand-in\\007' "\$1"; while \[ ! -e "\$3" \]; do sleep 0\.2; done; /);
  assert.match(program, /"\$2"; exec sleep 3600$/);
  assert.ok(!program.includes("hs-AbC123"), "the file is never spliced into the program");
});

test("standInArgs opts: until outside a /tmp/hs- scratch root, relative, with .., or with no state pair is refused", () => {
  for (const bad of ["/tmp/other/flag", "/home/x/flag", "t9-flag", "/tmp/hs-AbC123/../flag", "/tmp/hs-AbC123", "/tmp/hs-a/b c", 5])
    assert.throws(() => standInArgs("s", "t", { state: ["working", "idle"], until: bad }), /until/, String(bad));
  assert.throws(() => standInArgs("s", "t", { until: "/tmp/hs-AbC123/f" }), /until/);
});

test("startCaoPane: a space on cao-local running a normal stand-in, then hc label with its cao.* labels; returns its address", () => {
  const run = { ...newRun(scratch()), gatePassed: true };
  const calls = [];
  const ok = (r, cmd, args) => (calls.push([cmd, ...args]), { status: 0, stdout: JSON.stringify({ terminal: "cao-local/t4" }) });
  const labels = { "cao.session": "cao-t5", "cao.terminal_id": "w5" };
  const got = startCaoPane(run, { name: "w5", state: "working", folder: "/tmp/hs-x/repos/r5", labels }, { runIsoFn: ok });
  assert.equal(got, "cao-local/t4");
  const spec = JSON.parse(calls[0][3]);
  assert.deepEqual(calls[0].slice(0, 3), ["herdr-app", "do", "space.new"]);
  assert.deepEqual(spec, { ...JSON.parse(normalStandInArgs("w5", "working", "/tmp/hs-x/repos/r5")[2]), machine: "cao-local" });
  assert.deepEqual(calls[1], ["hc", "label", "cao-local/t4", "cao.session=cao-t5", "cao.terminal_id=w5"]);
  const fail = (r, cmd) => (cmd === "hc" ? { status: 1, stderr: "no such terminal" } : ok(r, cmd, []));
  assert.throws(() => startCaoPane(run, { name: "w5", state: "working", folder: "/tmp/x", labels }, { runIsoFn: fail }), /label.*no such/);
  assert.throws(() => startCaoPane(run, { name: "w5", state: "working", folder: "/tmp/x", labels: { a: "b" } }, { runIsoFn: ok }), /label/);
});

test("makeScratchRepo: a name gives repos/<name> and repos/<name>-feat-x; the default is r", () => {
  const root = scratch();
  const calls = [];
  const out = makeScratchRepo(root, { name: "r5", runGit: (args) => (calls.push(args), { status: 0 }) });
  assert.deepEqual(out, { main: path.join(root, "repos", "r5"), worktree: path.join(root, "repos", "r5-feat-x") });
  assert.throws(() => makeScratchRepo(root, { name: "../x", runGit: () => ({ status: 0 }) }), /name/);
});

test("setupCao adds the machine, then one stand-in per fixture terminal, and stops on the first failure", () => {
  const run = { ...newRun(scratch()), gatePassed: true };
  const fx = loadFixtures();
  const calls = [];
  setupCao(run, fx.sessions, { runIsoFn: (r, cmd, args) => (calls.push([cmd, ...args]), { status: 0, stdout: "" }) });
  const terms = fx.sessions.flatMap((s) => s.terminals);
  assert.equal(calls.length, 1 + terms.length);
  assert.deepEqual(calls[0], ["hc", ...machineAddArgs()]);
  for (const [i, t] of terms.entries()) assert.deepEqual(calls[i + 1], ["hc", ...standInArgs(t.session_name, t.id)]);

  const failing = (r, cmd, args) => (args[1] === "add" ? { status: 1, stdout: "", stderr: "cannot reach cao" } : { status: 0 });
  assert.throws(() => setupCao(run, fx.sessions, { runIsoFn: failing }), /machine add.*cannot reach cao/);
});

// U9 (T6, probes P1, P3)
test("subAgentArgs: hc run --bg --parent <starter>, then --name and --cwd when given, the state a positional argument", () => {
  const args = subAgentArgs("t1", "blocked", { name: "h6b", folder: "/tmp/hs-x/folders/a6" });
  assert.deepEqual(args.slice(0, 8), ["run", "--bg", "--parent", "t1", "--name", "h6b", "--cwd", "/tmp/hs-x/folders/a6"]);
  assert.deepEqual(args.slice(8, 11), ["--", "sh", "-c"]);
  assert.deepEqual(args.slice(-2), ["stand-in", "blocked"]);
  assert.match(args[11], /^printf '\\033\]7501;state=%s:app=stand-in\\007' "\$1"; exec sleep 3600$/);
  assert.deepEqual(subAgentArgs("m2/t4", "idle").slice(0, 5), ["run", "--bg", "--parent", "m2/t4", "--"]);
  assert.deepEqual(JSON.parse(normalStandInArgs("x", "idle")[2]).argv[2], args[11], "the same report program as the normal stand-ins");
});

test("subAgentArgs: a bad starter address, name, state or folder is refused before any hc call", () => {
  for (const parent of ["", "-x", "t1 t2", "t1;rm", undefined, "a/b/c"]) assert.throws(() => subAgentArgs(parent, "idle"), /starter/);
  for (const name of ["H6", "a b", "-x", "x".repeat(33)]) assert.throws(() => subAgentArgs("t1", "idle", { name }), /name/);
  assert.throws(() => subAgentArgs("t1", "busy"), /state/);
  assert.throws(() => subAgentArgs("t1", "idle", { folder: "rel/dir" }), /folder/);
});

test("quietArgs: a plain sh terminal with no parent and no status report, in the folder (P3's starter for o6)", () => {
  assert.deepEqual(quietArgs("/tmp/hs-x/folders/a6"), [
    "run",
    "--bg",
    "--no-parent",
    "--cwd",
    "/tmp/hs-x/folders/a6",
    "--",
    "sh",
    "-c",
    "sleep 3600",
  ]);
  assert.throws(() => quietArgs("a6"), /folder/);
});

test("startTerminal: runs hc with the args and returns the address hc run prints; a failure or no address stops it", () => {
  const run = { ...newRun(scratch()), gatePassed: true };
  const calls = [];
  const ok = (r, cmd, args) => (calls.push([cmd, ...args]), { status: 0, stdout: JSON.stringify({ address: "t4", parent: "t1" }) });
  assert.equal(startTerminal(run, ["run", "--bg"], { runIsoFn: ok }), "t4");
  assert.deepEqual(calls, [["hc", "run", "--bg"]]);
  assert.throws(() => startTerminal(run, ["run"], { runIsoFn: () => ({ status: 1, stderr: "no core" }) }), /hc run.*no core/);
  assert.throws(() => startTerminal(run, ["run"], { runIsoFn: () => ({ status: 0, stdout: "x" }) }), /printed no address/);
});

test("setLayoutOption: sets layouts.<layout>.<key> in the scratch settings.json, keeping every other key, by temp file and rename", () => {
  const root = scratch();
  const file = path.join(root, "app", "settings.json");
  assert.deepEqual(setLayoutOption(root, "tree", "helpers", "folded"), { kind: "set", file });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { layouts: { tree: { helpers: "folded" } } });
  fs.writeFileSync(file, JSON.stringify({ zoom: 1, layouts: { main: { helpers: "show" }, tree: { pane_gaps: "off" } } }));
  assert.equal(setLayoutOption(root, "tree", "helpers", "show").kind, "set");
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), {
    zoom: 1,
    layouts: { main: { helpers: "show" }, tree: { pane_gaps: "off", helpers: "show" } },
  });
  assert.deepEqual(
    fs.readdirSync(path.join(root, "app")).filter((f) => f.startsWith("settings")),
    ["settings.json"],
    "no temp file left",
  );
});

test("setLayoutOption: refuses a root not under /tmp/hs-, a symlink, a bad name, a prototype name or bad JSON, writing nothing", () => {
  const root = scratch();
  const file = path.join(root, "app", "settings.json");
  for (const bad of ["/tmp/x", "/tmp/hs-x/../y", "/home/x/hs-a", undefined])
    assert.match(setLayoutOption(bad, "tree", "helpers", "folded").reason, /scratch root/);
  for (const [layout, key, value] of [
    ["Tree", "helpers", "folded"],
    ["tree", "__proto__", "folded"],
    ["tree", "constructor", "folded"],
    ["tree", "helpers", "toString"],
    ["tree", "helpers", 1],
    ["../x", "helpers", "folded"],
  ])
    assert.match(setLayoutOption(root, layout, key, value).reason, /name/);
  assert.equal(fs.existsSync(file), false);
  fs.writeFileSync(file, "{bad");
  assert.match(setLayoutOption(root, "tree", "helpers", "folded").reason, /settings\.json/);
  assert.equal(fs.readFileSync(file, "utf8"), "{bad", "bad JSON left as it was");
  fs.writeFileSync(file, "[]");
  assert.match(setLayoutOption(root, "tree", "helpers", "folded").reason, /settings\.json/);
  fs.rmSync(file);
  const other = scratch();
  fs.symlinkSync(path.join(other, "app", "x.json"), file);
  assert.match(setLayoutOption(root, "tree", "helpers", "folded").reason, /symlink/);
  assert.equal(fs.existsSync(path.join(other, "app", "x.json")), false);
  const linked = scratch();
  fs.rmSync(path.join(linked, "app"), { recursive: true });
  fs.symlinkSync(path.join(other, "app"), path.join(linked, "app"));
  assert.match(setLayoutOption(linked, "tree", "helpers", "folded").reason, /symlink/);
  const linkRoot = `/tmp/hs-link-${process.pid}`;
  fs.symlinkSync(other, linkRoot);
  made.push(linkRoot);
  assert.match(setLayoutOption(linkRoot, "tree", "helpers", "folded").reason, /symlink/);
  assert.match(setLayoutOption("/tmp/hs-none-x", "tree", "helpers", "folded").reason, /hs-none-x/);
});

// U10: the second scratch machine m2 (the prototype's `sh -c` form), its remove form (probe P4: `hc machine rm
// <MACHINE>`), the hc sessions teardown and reap stop, and a normal stand-in agent on a smoke machine.
test("secondMachineArgs, secondMachineRemoveArgs: m2 by `sh -c` in its own hc session m2; removed by name", () => {
  assert.deepEqual(secondMachineArgs(), ["machine", "add", "--via", "sh -c", "--name", "m2", "--session", "m2"]);
  assert.deepEqual(secondMachineRemoveArgs(), ["machine", "rm", "m2"]);
  assert.equal(SECOND_MACHINE, "m2");
});

test("SCRATCH_SESSIONS: the --session of every scratch machine the smoke adds, cao then m2", () => {
  const sessionOf = (args) => args[args.indexOf("--session") + 1];
  assert.deepEqual(SCRATCH_SESSIONS, [sessionOf(machineAddArgs()), sessionOf(secondMachineArgs())]);
  assert.deepEqual(SCRATCH_SESSIONS, ["cao", "m2"]);
  assert.ok(Object.isFrozen(SCRATCH_SESSIONS));
});

test("startMachineAgent: one herdr-app do space.new on the machine (cao-local or m2), no hc call; returns the address", () => {
  const run = { ...newRun(scratch()), gatePassed: true };
  const calls = [];
  const ok = (r, cmd, args) => (calls.push([cmd, ...args]), { status: 0, stdout: JSON.stringify({ terminal: "m2/t1" }) });
  assert.equal(
    startMachineAgent(run, { name: "n10m", state: "idle", folder: "/tmp/hs-x/repos/r10", machine: "m2" }, { runIsoFn: ok }),
    "m2/t1",
  );
  assert.equal(calls.length, 1);
  const [cmd, ...args] = calls[0];
  assert.deepEqual([cmd, ...args.slice(0, 2)], ["herdr-app", "do", "space.new"]);
  assert.deepEqual(args.slice(2), normalStandInArgs("n10m", "idle", "/tmp/hs-x/repos/r10", { machine: "m2" }).slice(2));
  assert.equal(JSON.parse(args[2]).machine, "m2");
  startMachineAgent(run, { name: "n10c", state: "idle", folder: "/tmp/hs-x/repos/r10c", machine: "cao-local" }, { runIsoFn: ok });
  assert.equal(JSON.parse(calls[1][3]).machine, "cao-local");
});

test("startMachineAgent: a machine that is not cao-local or m2 is refused before any call; a failed or empty start throws", () => {
  const run = { ...newRun(scratch()), gatePassed: true };
  let n = 0;
  const count = () => (n++, { status: 0, stdout: "{}" });
  for (const machine of ["m3", "", "-x", null, undefined, "M2"])
    assert.throws(() => startMachineAgent(run, { name: "a", state: "idle", machine }, { runIsoFn: count }), /machine/, String(machine));
  assert.equal(n, 0);
  assert.throws(
    () => startMachineAgent(run, { name: "a", state: "idle", machine: "m2" }, { runIsoFn: () => ({ status: 1, stderr: "no machine m2" }) }),
    /stand-in a.*no machine m2/,
  );
  assert.throws(() => startMachineAgent(run, { name: "a", state: "idle", machine: "m2" }, { runIsoFn: count }), /printed no terminal/);
  assert.throws(() => startMachineAgent(run, { name: "a b", state: "idle", machine: "m2" }, { runIsoFn: count }), /bad space name/);
});

test("the sway config the run writes is headless-only: no Xwayland, one 1600x1000 output, no borders, no focus by pointer", () => {
  const root = scratch();
  const conf = writeSwayConfig(root);
  assert.equal(conf, path.join(root, "sway.conf"));
  assert.deepEqual(fs.readFileSync(conf, "utf8").trim().split("\n"), [
    "xwayland disable",
    "output HEADLESS-1 resolution 1600x1000",
    "default_border none",
    "focus_follows_mouse no",
  ]);
});
