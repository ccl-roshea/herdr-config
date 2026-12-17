// The scratch Herdr home (BR3.1, BR3.2): the built mods and layouts `cao` and `tree` with only caoPort pointed at the
// fake server, the headless sway config, then, in the scratch core, the CAO machine and labelled stand-in terminals for
// the fixture CAO sessions, normal stand-in agents in scratch spaces (cases T1, T2, T3), (for T2) a scratch git
// repository with one linked worktree under the run's root, and (for T3) scratch folders not in git under it.
// hc flags from `hc machine add --help` (--via, --name, --session) and `hc run --help` (--bg, --no-parent, --on,
// --label); the labels are the ones the mods read (cao.session, cao.terminal_id).
// git runs with argument arrays in the scratch env only (no system or operator config), never through runIso: it never
// talks to the compositor or a core.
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

export function standInArgs(session, terminalId) {
  if (!NAME.test(session) || !NAME.test(terminalId))
    throw new Error(`stand-in: bad CAO session name or terminal id ${session} ${terminalId}`);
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
    "--",
    "sh",
    "-c",
    "sleep 3600",
  ];
}

// Normal (non-CAO) stand-in agents for case T1: each a new Herdr space whose program reports one state by OSC 7501
// (`ESC ] 7501 ; state=<word>:app=<name> BEL`, Herdr's agent report) and then sleeps. [space name, state].
export const NORMAL_STAND_INS = [
  ["tree-a", "working"],
  ["tree-b", "idle"],
];
const STATES = new Set(["working", "blocked", "idle", "done"]);
const REPORT = "printf '\\033]7501;state=%s:app=stand-in\\007' \"$1\"; exec sleep 3600";

// folder (optional, absolute): the space starts there (space.new's folder).
export function normalStandInArgs(name, state, folder) {
  if (!NAME.test(name)) throw new Error(`normal stand-in: bad space name ${name}`);
  if (!STATES.has(state)) throw new Error(`normal stand-in: bad state ${state}`);
  if (folder !== undefined && !(typeof folder === "string" && path.isAbsolute(folder)))
    throw new Error(`normal stand-in: folder ${folder} is not an absolute path`);
  const spec = { name, ...(folder ? { folder } : {}), argv: ["sh", "-c", REPORT, "stand-in", state], focus: false };
  return ["do", "space.new", JSON.stringify(spec)];
}

// T2's scratch repository: <root>/repos/r on main with one empty commit, and worktree <root>/repos/r-feat-x on feat-x.
const GIT_ID = { name: "smoke test", email: "smoke@test.invalid" };
// The smoke modules' one git spawner (allowed for this file by scripts/test/smoke-guard.test.mjs).
const runScratchGit = (args, opts) => spawnSync("git", args, { ...opts, encoding: "utf8", timeout: 30_000 });

export function makeScratchRepo(root, { runGit = runScratchGit } = {}) {
  const env = {
    ...isoEnv(root), // refuses a root that is not a short scratch root, before any git runs
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: GIT_ID.name,
    GIT_AUTHOR_EMAIL: GIT_ID.email,
    GIT_COMMITTER_NAME: GIT_ID.name,
    GIT_COMMITTER_EMAIL: GIT_ID.email,
  };
  const main = path.join(root, "repos", "r");
  const worktree = path.join(root, "repos", "r-feat-x");
  for (const [args, cwd] of [
    [["init", "-b", "main", main], root],
    [["commit", "--allow-empty", "-m", "init"], main],
    [["worktree", "add", "-b", "feat-x", worktree], main],
  ])
    must(runGit(args, { cwd, env }), `git ${args[0]}`);
  return { main, worktree };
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
export function startNormalAgents(run, { runIsoFn = runIso, list = NORMAL_STAND_INS } = {}) {
  return list.map(([name, state, folder]) => {
    const r = runIsoFn(run, "herdr-app", normalStandInArgs(name, state, folder));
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
  });
}
