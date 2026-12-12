// The scratch Herdr home (BR3.1, BR3.2): the built mods and layout `cao` with only caoPort pointed at the fake
// server, the headless sway config, then, in the scratch core, the CAO machine and labelled stand-in terminals for the fixture CAO sessions.
// hc flags from `hc machine add --help` (--via, --name, --session) and `hc run --help` (--bg, --no-parent, --on,
// --label); the labels are the ones the mods read (cao.session, cao.terminal_id).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runIso } from "./iso.mjs";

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
  const layout = JSON.parse(fs.readFileSync(path.join(repo, "layouts", "cao.json"), "utf8"));
  fs.mkdirSync(path.join(app, "layouts"), { recursive: true });
  fs.writeFileSync(path.join(app, "layouts", "cao.json"), `${JSON.stringify(scratchLayout(layout, port), null, 2)}\n`);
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

const must = (r, what) => {
  if (r.error || r.status !== 0)
    throw new Error(`${what} failed (${r.error?.message ?? `exit ${r.status}`}): ${(r.stderr || r.stdout || "").trim()}`);
};

export function setupCao(run, sessions, { runIsoFn = runIso } = {}) {
  must(runIsoFn(run, "hc", machineAddArgs()), `hc ${machineAddArgs().join(" ")}`);
  for (const t of sessions.flatMap((s) => s.terminals))
    must(runIsoFn(run, "hc", standInArgs(t.session_name, t.id)), `stand-in ${t.session_name}/${t.id}`);
}
