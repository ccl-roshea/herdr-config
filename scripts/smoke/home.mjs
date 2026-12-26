// The scratch Herdr home (BR3.1, BR3.2): the built mods and layouts `cao` and `tree` with only caoPort pointed at the
// fake server, the headless sway config, then, in the scratch core, the CAO machine and labelled stand-in terminals for
// the fixture CAO sessions, normal stand-in agents in scratch spaces (cases T1, T2, T3), (for T2) a scratch git
// repository with one linked worktree under the run's root, and (for T3) scratch folders not in git under it.
// hc flags from `hc machine add --help` (--via, --name, --session) and `hc run --help` (--bg, --no-parent, --on,
// --label); the labels are the ones the mods read (cao.session, cao.terminal_id).
// git runs with argument arrays in the scratch env only (no system or operator config), never through runIso: it never
// talks to the compositor or a core.
// U9 (T6): sub-agent stand-ins (`hc run --bg --parent`), a quiet starter for an orphan, and the scratch settings.json's
// layout option helpers (only under a /tmp/hs- root; never the operator's settings).
// U10 (T10): the second scratch machine m2 (add and remove forms), SCRATCH_SESSIONS (the hc sessions teardown and reap
// stop; Q141 B: defined in iso.mjs, re-exported here) and startMachineAgent (a normal stand-in on cao-local or m2 only).
// #56 (T15): makeScratchRepo's optional detached worktree, a plain shell space (startShellSpace) and the hc send that
// types `cd <folder> && exec sh -c <report>` into it (cdStandInSendArgs), only safe path characters, never a quote.
// r2 U5 (T19): a space running `cat -v` (startCatSpace), so a key that reaches the program shows on its screen.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isoEnv, runIso } from "./iso.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MACHINE = "cao-local";
const NAME = /^[A-Za-z0-9_-]+$/;

export const scratchLayout = (node, port) =>
  Array.isArray(node)
    ? node.map((n) => scratchLayout(n, port))
    : node && typeof node === "object"
      ? Object.fromEntries(Object.entries(node).map(([k, v]) => [k, k === "caoPort" ? port : scratchLayout(v, port)]))
      : node;

export function prepareHome(root, port, { repo = REPO } = {}) {
  const mods = path.join(repo, "dist", "mods");
  if (!fs.existsSync(mods)) throw new Error(`scratch home: ${mods} is missing (run the build first)`);
  const app = path.join(root, "app");
  fs.cpSync(mods, path.join(app, "mods"), { recursive: true });
  fs.mkdirSync(path.join(app, "layouts"), { recursive: true });
  for (const name of ["cao.json", "tree.json"]) {
    const layout = JSON.parse(fs.readFileSync(path.join(repo, "layouts", name), "utf8"));
    fs.writeFileSync(path.join(app, "layouts", name), `${JSON.stringify(scratchLayout(layout, port), null, 2)}\n`);
  }
  // r2 U2: this repository's key bindings, so the smoke test's key presses (T16) and `npm run window` use them
  fs.copyFileSync(path.join(repo, "config", "keys.json"), path.join(app, "keys.json"));
  // r2 U5: layout focus and its mod focus-status as they ship (from source, not built), so ctrl-shift-m and Alt +
  // backtick reach focus (T19, T20)
  fs.copyFileSync(path.join(repo, "layouts", "focus.json"), path.join(app, "layouts", "focus.json"));
  fs.mkdirSync(path.join(app, "mods", "focus-status"), { recursive: true });
  for (const f of ["main.js", "mod.json"])
    fs.copyFileSync(path.join(repo, "mods", "focus-status", f), path.join(app, "mods", "focus-status", f));
  // Herdr runs an agent's argv in the interactive shell; zsh with no .zshrc would stop at its new-user menu.
  fs.writeFileSync(path.join(root, "home", ".zshrc"), "");
}

// The headless compositor's own config (BR2.5): read by `sway -c`, never the operator's (HOME is scratch).
const SWAY_CONFIG = ["xwayland disable", "output HEADLESS-1 resolution 1600x1000", "default_border none", "focus_follows_mouse no"];

export function writeSwayConfig(root) {
  const file = path.join(root, "sway.conf");
  fs.writeFileSync(file, `${SWAY_CONFIG.join("\n")}\n`);
  return file;
}

export const machineAddArgs = () => ["machine", "add", "--via", "sh -c", "--name", MACHINE, "--session", "cao"];

// U10 (T10): a second scratch machine, m2, the prototype's `sh -c` form in its own hc session; removed by name (probe P4:
// `hc machine rm <MACHINE>`; its core keeps running, so T10 then stops session m2).
export const SECOND_MACHINE = "m2";
export const secondMachineArgs = () => ["machine", "add", "--via", "sh -c", "--name", SECOND_MACHINE, "--session", SECOND_MACHINE];
export const secondMachineRemoveArgs = () => ["machine", "rm", SECOND_MACHINE];
// The hc session of every scratch machine core the smoke starts (machineAddArgs, secondMachineArgs): the one list
// teardown and reap stop. Q141 B: it lives in iso.mjs, beside the rule that names it (mutateRefusal).
export { SCRATCH_SESSIONS } from "./iso.mjs";

// Extra labels for a CAO stand-in (U5): only cao.* keys, plain-name values, as hc label's `k=v` words.
const CAO_LABEL = /^cao\.[a-z_]+$/;
function caoLabelWords(labels) {
  const pairs = Object.entries(labels ?? {});
  const bad = pairs.find(([k, v]) => !CAO_LABEL.test(k) || typeof v !== "string" || !NAME.test(v));
  if (bad) throw new Error(`stand-in: bad label ${bad[0]}=${bad[1]}`);
  return pairs.map(([k, v]) => `${k}=${v}`);
}

// opts (U5, T5): labels (more cao.* labels); state (one of STATES, or a pair [from, to]): the stand-in reports from,
// 2 s later prints text (when given), then reports to, so a working-to-done pair is one finished turn (Herdr's turn
// goes up when the state leaves working, probe P1). No opts: the bytes T1-T4 always used.
// U8 (T9): until (a file under a /tmp/hs- scratch root) with a state pair: reports from, waits until the file exists,
// then reports to, so the case decides when the state changes (probe P5: a cao-local stand-in sees the run's root).
export function standInArgs(session, terminalId, { labels, state, text = "", until } = {}) {
  if (!NAME.test(session) || !NAME.test(terminalId))
    throw new Error(`stand-in: bad CAO session name or terminal id ${session} ${terminalId}`);
  const extra = caoLabelWords(labels).flatMap((w) => ["--label", w]);
  const pair = state === undefined ? null : [state].flat();
  if (pair && !(pair.length <= 2 && pair.every((s) => STATES.has(s)))) throw new Error(`stand-in: bad state ${state}`);
  if (until !== undefined && !(pair && typeof until === "string" && UNTIL_FILE.test(until) && !until.split("/").includes("..")))
    throw new Error(`stand-in: until ${until} is not a file under a /tmp/hs- scratch root, or there is no state pair`);
  const program =
    until !== undefined
      ? ["sh", "-c", UNTIL, "stand-in", pair[0], pair.at(-1), until]
      : pair
        ? ["sh", "-c", TURN, "stand-in", pair[0], pair.at(-1), String(text)]
        : ["sh", "-c", "sleep 3600"];
  return [
    "run",
    "--bg",
    "--no-parent",
    "--on",
    MACHINE,
    "--label",
    `cao.session=${session}`,
    "--label",
    `cao.terminal_id=${terminalId}`,
    ...extra,
    "--",
    ...program,
  ];
}

// Normal (non-CAO) stand-in agents for case T1: each a new Herdr space whose program reports one state by OSC 7501
// (`ESC ] 7501 ; state=<word>:app=<name> BEL`, Herdr's agent report) and then sleeps. [space name, state].
export const NORMAL_STAND_INS = [
  ["tree-a", "working"],
  ["tree-b", "idle"],
];
const STATES = new Set(["working", "blocked", "idle", "done"]);
const OSC_STATE = "printf '\\033]7501;state=%s:app=stand-in\\007'";
const REPORT = `${OSC_STATE} "$1"; exec sleep 3600`;
// U5: $1 from-state, $2 to-state, $3 text (empty: none), never spliced into the program.
const TURN = `${OSC_STATE} "$1"; sleep 2; [ -n "$3" ] && printf '%s\\n' "$3"; ${OSC_STATE} "$2"; exec sleep 3600`;
// U8: $1 from-state, $2 to-state, $3 the file waited for (every 0.2 s), never spliced into the program.
const UNTIL = `${OSC_STATE} "$1"; while [ ! -e "$3" ]; do sleep 0.2; done; ${OSC_STATE} "$2"; exec sleep 3600`;
const UNTIL_FILE = /^\/tmp\/hs-[^/]+(\/[A-Za-z0-9_.-]+)+$/;

// folder (optional, absolute): the space starts there (space.new's folder). machine (U5): the space lives there.
export function normalStandInArgs(name, state, folder, { machine } = {}) {
  if (!NAME.test(name)) throw new Error(`normal stand-in: bad space name ${name}`);
  if (!STATES.has(state)) throw new Error(`normal stand-in: bad state ${state}`);
  if (folder !== undefined && !(typeof folder === "string" && path.isAbsolute(folder)))
    throw new Error(`normal stand-in: folder ${folder} is not an absolute path`);
  const spec = { name, ...(folder ? { folder } : {}), argv: ["sh", "-c", REPORT, "stand-in", state], focus: false };
  return ["do", "space.new", JSON.stringify(machine ? { ...spec, machine } : spec)];
}

// T2's scratch repository: <root>/repos/r on main with one empty commit, and worktree <root>/repos/r-feat-x on feat-x.
const GIT_ID = { name: "smoke test", email: "smoke@test.invalid" };
// The smoke modules' one git spawner (allowed for this file by scripts/test/smoke-guard.test.mjs).
const runScratchGit = (args, opts) => spawnSync("git", args, { ...opts, encoding: "utf8", timeout: 30_000 });

// name (U5): T5's own repository, so T2's r is left as it is. detach (#56, T15): also a detached worktree
// <root>/repos/<detach>, returned as detached.
export function makeScratchRepo(root, { runGit = runScratchGit, name = "r", detach } = {}) {
  if (!NAME.test(name)) throw new Error(`scratch repo: bad name ${name}`);
  if (detach !== undefined && !NAME.test(detach)) throw new Error(`scratch repo: bad detach name ${detach}`);
  const env = {
    ...isoEnv(root), // refuses a root that is not a short scratch root, before any git runs
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: GIT_ID.name,
    GIT_AUTHOR_EMAIL: GIT_ID.email,
    GIT_COMMITTER_NAME: GIT_ID.name,
    GIT_COMMITTER_EMAIL: GIT_ID.email,
  };
  const main = path.join(root, "repos", name);
  const worktree = path.join(root, "repos", `${name}-feat-x`);
  const detached = detach === undefined ? null : path.join(root, "repos", detach);
  for (const [args, cwd] of [
    [["init", "-b", "main", main], root],
    [["commit", "--allow-empty", "-m", "init"], main],
    [["worktree", "add", "-b", "feat-x", worktree], main],
    ...(detached ? [[["worktree", "add", "--detach", detached], main]] : []),
  ])
    must(runGit(args, { cwd, env }), `git ${args[0]}`);
  return detached ? { main, worktree, detached } : { main, worktree };
}

// T3's scratch folders, not in git: each relative path made under <root>/folders/. Its own root check (not only
// isoEnv's), and every path checked before any folder is made; refusals are outcomes, not throws.
const SCRATCH_ROOT = /^\/tmp\/hs-[^/]+$/;
const badRel = (rel) =>
  typeof rel !== "string" || rel === "" || path.isAbsolute(rel) || rel.split(/[\\/]/).includes("..") ? `bad folder ${rel}` : null;

export function makeScratchFolders(root, rels) {
  if (typeof root !== "string" || !SCRATCH_ROOT.test(root))
    return { kind: "error", reason: `${root} is not a scratch root under /tmp/hs-` };
  if (!Array.isArray(rels)) return { kind: "error", reason: "scratch folders: no folder list" };
  const bad = rels.map(badRel).find((r) => r !== null);
  if (bad) return { kind: "error", reason: `scratch folders: ${bad}` };
  const paths = rels.map((rel) => path.join(root, "folders", rel));
  try {
    for (const p of paths) fs.mkdirSync(p, { recursive: true });
  } catch (e) {
    return { kind: "error", reason: `scratch folders: ${e.message}` };
  }
  return { kind: "folders", paths };
}

const must = (r, what) => {
  if (r.error || r.status !== 0)
    throw new Error(`${what} failed (${r.error?.message ?? `exit ${r.status}`}): ${(r.stderr || r.stdout || "").trim()}`);
};

export function setupCao(run, sessions, { runIsoFn = runIso } = {}) {
  must(runIsoFn(run, "hc", machineAddArgs()), `hc ${machineAddArgs().join(" ")}`);
  for (const t of sessions.flatMap((s) => s.terminals))
    must(runIsoFn(run, "hc", standInArgs(t.session_name, t.id)), `stand-in ${t.session_name}/${t.id}`);
}

// Starts the stand-ins in list ([name, state, folder?]; NORMAL_STAND_INS by default) in the scratch window; returns
// their terminal addresses (`herdr-app do` prints what it made).
function startSpace(run, runIsoFn, name, args) {
  const r = runIsoFn(run, "herdr-app", args);
  must(r, `stand-in ${name}`);
  let made;
  try {
    made = JSON.parse(r.stdout);
  } catch {
    made = null;
  }
  if (typeof made?.terminal !== "string")
    throw new Error(`stand-in ${name}: herdr-app printed no terminal: ${String(r.stdout).slice(0, 200)}`);
  return made.terminal;
}

export function startNormalAgents(run, { runIsoFn = runIso, list = NORMAL_STAND_INS } = {}) {
  return list.map(([name, state, folder]) => startSpace(run, runIsoFn, name, normalStandInArgs(name, state, folder)));
}

// #56 (T15): a space with Herdr's default shell (no argv) in folder; startShellSpace returns its terminal address.
export function shellSpaceArgs(name, folder) {
  if (!NAME.test(name)) throw new Error(`shell space: bad space name ${name}`);
  if (!(typeof folder === "string" && path.isAbsolute(folder))) throw new Error(`shell space: folder ${folder} is not an absolute path`);
  return ["do", "space.new", JSON.stringify({ name, folder, focus: false })];
}
export const startShellSpace = (run, name, folder, { runIsoFn = runIso } = {}) =>
  startSpace(run, runIsoFn, name, shellSpaceArgs(name, folder));

// r2 U5 (T19): a space running `cat -v` in folder, not focused: what is typed into it shows on its screen (hc read),
// an Alt + backtick that reached it as `^[``. startCatSpace returns its terminal address.
export function catSpaceArgs(name, folder) {
  const [, , spec] = shellSpaceArgs(name, folder);
  return ["do", "space.new", JSON.stringify({ ...JSON.parse(spec), argv: ["cat", "-v"] })];
}
export const startCatSpace = (run, name, folder, { runIsoFn = runIso } = {}) => startSpace(run, runIsoFn, name, catSpaceArgs(name, folder));

// #56 (T15): hc send text typed into that shell: cd to folder, then the stand-in report in place of the shell, so the
// pane's cwd (panes()) moves while terminals().cwd stays where the space started (probe of #56). The text is typed into
// a shell, so folder takes safe path characters only and state is one of STATES.
const SAFE_FOLDER = /^\/[A-Za-z0-9_./-]+$/;
export function cdStandInSendArgs(address, folder, state) {
  if (typeof address !== "string" || !ADDRESS.test(address)) throw new Error(`cd stand-in: bad address ${address}`);
  if (typeof folder !== "string" || !SAFE_FOLDER.test(folder)) throw new Error(`cd stand-in: folder ${folder} is not a safe absolute path`);
  if (!STATES.has(state)) throw new Error(`cd stand-in: bad state ${state}`);
  return ["send", address, `cd ${folder} && exec sh -c "${OSC_STATE} ${state}; exec sleep 3600"`];
}

// U9 (T6): sub-agent stand-ins. Probe P1 (hc 0.1.23 `hc run --help`): --bg, --parent, --name (1-32 of a-z 0-9 - _),
// --cwd (default: where hc runs), --no-parent; hc run prints {address, parent, ...}. A starter is a terminal address,
// bare (this computer) or machine/tN; a leading `-` would read as a flag.
const ADDRESS = /^[A-Za-z0-9_][A-Za-z0-9_.-]*(\/[A-Za-z0-9_][A-Za-z0-9_.-]*)?$/;
const HC_NAME = /^[a-z0-9_][a-z0-9_-]{0,31}$/;
const absFolder = (folder, what) => {
  if (!(typeof folder === "string" && path.isAbsolute(folder))) throw new Error(`${what}: folder ${folder} is not an absolute path`);
  return folder;
};

// A sub-agent of parent reporting state by OSC 7501 (REPORT, the state a positional argument, never spliced in).
export function subAgentArgs(parent, state, { name, folder } = {}) {
  if (typeof parent !== "string" || !ADDRESS.test(parent)) throw new Error(`sub-agent: bad starter address ${parent}`);
  if (name !== undefined && !HC_NAME.test(name)) throw new Error(`sub-agent: bad name ${name}`);
  if (!STATES.has(state)) throw new Error(`sub-agent: bad state ${state}`);
  const cwd = folder === undefined ? [] : ["--cwd", absFolder(folder, "sub-agent")];
  return ["run", "--bg", "--parent", parent, ...(name ? ["--name", name] : []), ...cwd, "--", "sh", "-c", REPORT, "stand-in", state];
}

// Probe P3: terminal.kill on a starter ends its --outlive-parent children too, so T6's orphan gets a starter that is no
// agent: a plain sh terminal with no parent that reports nothing (FR8.2 "not shown").
export const quietArgs = (folder) => [
  "run",
  "--bg",
  "--no-parent",
  "--cwd",
  absFolder(folder, "quiet terminal"),
  "--",
  "sh",
  "-c",
  "sleep 3600",
];

// Runs `hc <args>` (an hc run) in the scratch core and returns the address it prints.
export function startTerminal(run, args, { runIsoFn = runIso } = {}) {
  const r = runIsoFn(run, "hc", args);
  must(r, `hc ${args.slice(0, 1).join(" ")}`);
  let made;
  try {
    made = JSON.parse(r.stdout);
  } catch {
    made = null;
  }
  if (typeof made?.address !== "string") throw new Error(`hc ${args[0]} printed no address: ${String(r.stdout).slice(0, 200)}`);
  return made.address;
}

// U9 (T6, probe P4): the scratch Herdr's settings.json layouts.<layout>.<key> = value, which Herdr gives live to
// layoutOptions(). Only a /tmp/hs- scratch root, no symlink on the way (root, app/, settings.json), plain names that are
// no Object.prototype name; bad JSON is left as it was. Written to a temp file in app/ and renamed over settings.json,
// so Herdr never reads half a file. Outcomes, never throws.
const OPTION_NAME = /^[a-z][a-z0-9_-]*$/;
const PROTO_NAMES = new Set(Object.getOwnPropertyNames(Object.prototype));
const isLink = (p) => fs.lstatSync(p).isSymbolicLink();

export function setLayoutOption(root, layout, key, value) {
  if (typeof root !== "string" || !SCRATCH_ROOT.test(root))
    return { kind: "error", reason: `${root} is not a scratch root under /tmp/hs-` };
  const bad = [layout, key, value].find((n) => typeof n !== "string" || !OPTION_NAME.test(n) || PROTO_NAMES.has(n));
  if (bad !== undefined) return { kind: "error", reason: `layout option: bad name ${bad}` };
  const app = path.join(root, "app");
  const file = path.join(app, "settings.json");
  try {
    // lstat, not existsSync: a dangling symlink at settings.json must be refused too
    const there = fs.readdirSync(app).includes("settings.json");
    if (isLink(root) || isLink(app) || (there && isLink(file))) return { kind: "error", reason: `layout option: a symlink in ${file}` };
    const text = there ? fs.readFileSync(file, "utf8") : "{}";
    let s;
    try {
      s = JSON.parse(text);
    } catch {
      s = null;
    }
    if (!s || typeof s !== "object" || Array.isArray(s)) return { kind: "error", reason: `layout option: ${file} is not a JSON object` };
    const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
    const layouts = obj(s.layouts);
    const next = { ...s, layouts: { ...layouts, [layout]: { ...obj(layouts[layout]), [key]: value } } };
    const tmp = `${file}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`);
    fs.renameSync(tmp, file);
    return { kind: "set", file };
  } catch (e) {
    return { kind: "error", reason: `layout option: ${e.message}` };
  }
}

// U10 (T10): a normal stand-in agent in a new space on one of the smoke's machines (cao-local or m2), no labels.
// Refuses any other machine before a call. Returns its address (<machine>/tN).
export function startMachineAgent(run, { name, state, folder, machine }, { runIsoFn = runIso } = {}) {
  if (![MACHINE, SECOND_MACHINE].includes(machine)) throw new Error(`machine stand-in: ${machine} is not ${MACHINE} or ${SECOND_MACHINE}`);
  return startSpace(run, runIsoFn, name, normalStandInArgs(name, state, folder, { machine }));
}

// U5 (T5, probe P3): a CAO agent with a pane: a space on cao-local running a normal stand-in, then its cao.* labels
// by hc label. Returns its address (cao-local/tN).
export function startCaoPane(run, { name, state, folder, labels }, { runIsoFn = runIso } = {}) {
  const words = caoLabelWords(labels);
  const address = startSpace(run, runIsoFn, name, normalStandInArgs(name, state, folder, { machine: MACHINE }));
  must(runIsoFn(run, "hc", ["label", address, ...words]), `hc label ${address}`);
  return address;
}
