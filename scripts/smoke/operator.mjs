// The operator's state, read before and after a smoke run (BR1.3): their core's identity (pid, core id) and the
// names in their Herdr home. Both reads only read; they are the only calls made with the operator's environment.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseCoreStatus } from "./iso.mjs";

export function readOperatorCore({ run = spawnSync } = {}) {
  const r = run("hc", ["server", "status", "--json"], { encoding: "utf8", timeout: 10_000 });
  if (r.error) throw new Error(`operator core: hc could not run: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`operator core: hc server status exited ${r.status}: ${(r.stderr || r.stdout || "").trim()}`);
  return parseCoreStatus(r.stdout);
}

export const operatorHomeDir = (env = process.env) =>
  env.HERDR_APP_HOME || path.join(env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "herdr-app");

const names = (dir) => {
  try {
    return fs.readdirSync(dir).sort();
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw e;
  }
};

// Names only (no sizes, no times): the operator's running Herdr rewrites its own files during a run.
export function readOperatorHome(dir = operatorHomeDir()) {
  return { top: fs.readdirSync(dir).sort(), mods: names(path.join(dir, "mods")), layouts: names(path.join(dir, "layouts")) };
}

export const readOperatorState = ({ core = readOperatorCore, home = readOperatorHome } = {}) => ({ ...core(), home: home() });

// The differences between two operator states, one line each; empty when nothing changed.
export function operatorChanges(before, after) {
  const out = [];
  if (before.coreId !== after.coreId) out.push(`core id changed: ${before.coreId} to ${after.coreId}`);
  if (before.pid !== after.pid) out.push(`core pid changed: ${before.pid} to ${after.pid}`);
  for (const [part, label] of [
    ["top", "Herdr home"],
    ["mods", "Herdr home mods/"],
    ["layouts", "Herdr home layouts/"],
  ]) {
    const a = new Set(before.home[part]);
    const b = new Set(after.home[part]);
    const added = [...b].filter((n) => !a.has(n));
    const removed = [...a].filter((n) => !b.has(n));
    if (added.length) out.push(`${label}: added ${added.join(", ")}`);
    if (removed.length) out.push(`${label}: removed ${removed.join(", ")}`);
  }
  return out;
}
