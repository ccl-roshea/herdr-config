// Herdr's own mod check, `herdr-app check <dist/mods/<mod>>`, run in a scratch home so it never reads or writes
// the operator's Herdr home. The scratch folder is made for the run and removed after it.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const herdrCheckCall = (modDir, scratch, env = process.env) => ({
  cmd: "herdr-app",
  args: ["check", modDir],
  env: { ...env, HOME: scratch, XDG_CONFIG_HOME: scratch },
});

const spawnRun = (cmd, args, opts) => spawnSync(cmd, args, { ...opts, encoding: "utf8", timeout: 120_000 });

// from: "dist/mods" (a built mod, checked where it is: dist/ is build output) or "mods" (a moved mod shipped from
// source, checked on a copy in the scratch folder, so the type files herdr-app check writes never land in the tree).
export async function runHerdrCheck(root, mod, { run = spawnRun, env = process.env, from = "dist/mods" } = {}) {
  let base, modDir;
  try {
    base = fs.realpathSync(path.join(root, from));
    modDir = fs.realpathSync(path.join(base, mod));
  } catch {
    return { status: "fail", detail: `${mod}: ${from}/${mod} is missing${from === "dist/mods" ? " (run the build first)" : ""}` };
  }
  if (path.dirname(modDir) !== base) return { status: "fail", detail: `${mod}: refused, ${modDir} is not a folder in ${base}` };
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "herdr-config-check-"));
  try {
    if (from !== "dist/mods") {
      const copy = path.join(scratch, "mod-copy", mod);
      fs.cpSync(modDir, copy, { recursive: true });
      modDir = copy;
    }
    const call = herdrCheckCall(modDir, scratch, env);
    const r = run(call.cmd, call.args, { env: call.env });
    if (r.error) return { status: "fail", detail: `${mod}: herdr-app could not run: ${r.error.message}` };
    if (r.status !== 0)
      return { status: "fail", detail: `${mod}: herdr-app check exited ${r.status}: ${(r.stderr || r.stdout || "").trim()}` };
    return { status: "pass", detail: mod };
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}
