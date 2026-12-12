// The pointer helper (BR2.6): tools/vpointer/vpointer.c, built from the vendored protocol file (its sha256 checked
// first) with wayland-scanner, pkg-config and cc into the git-ignored build/vpointer/, then started once per run
// through runIso and driven line by line: `move x y w h` and `click`, each answered `ok`.
// This module starts no process itself: the build's tool runner is handed in by the check run (scripts/checks.mjs),
// and the helper starts through runIso.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { VPOINTER, runIso } from "./iso.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const VP_SRC = path.join(REPO, "tools", "vpointer");
export const VP_BUILD = path.dirname(VPOINTER);
const PROTOCOL = "wlr-virtual-pointer-unstable-v1";
const XML = path.join(VP_SRC, `${PROTOCOL}.xml`);
// wlr-protocols commit c11408942e2fb54d41dadb84cdf844331076ae11 (tools/vpointer/SOURCE).
export const XML_SHA256 = "3ff6d540be0bc5228195bf072bde42117ea17945a5c2061add5d3cf97d6bb524";
// The headless output's size (the sway config the run writes): the helper's moves are absolute on it.
export const OUTPUT = { width: 1600, height: 1000 };

export function verifyXml(xml = XML) {
  const got = crypto.createHash("sha256").update(fs.readFileSync(xml)).digest("hex");
  if (got !== XML_SHA256) throw new Error(`vpointer: ${xml} has sha256 ${got}, not ${XML_SHA256} (tools/vpointer/SOURCE)`);
}

// runTool(cmd, args) -> {status, stdout, stderr, error}. Returns the built binary's path.
export function buildVpointer({ runTool, out = VP_BUILD, xml = XML }) {
  verifyXml(xml);
  fs.mkdirSync(out, { recursive: true });
  const step = (cmd, args) => {
    const r = runTool(cmd, args);
    if (r.error || r.status !== 0)
      throw new Error(
        `vpointer build: ${cmd} ${args.join(" ")} exited ${r.error?.message ?? r.status}: ${(r.stderr || r.stdout || "").trim()}`,
      );
    return r.stdout ?? "";
  };
  const header = path.join(out, `${PROTOCOL}-client-protocol.h`);
  const code = path.join(out, `${PROTOCOL}-protocol.c`);
  const bin = path.join(out, "vpointer");
  step("wayland-scanner", ["client-header", xml, header]);
  step("wayland-scanner", ["private-code", xml, code]);
  const flags = step("pkg-config", ["--cflags", "--libs", "wayland-client"]).split(/\s+/).filter(Boolean);
  step("cc", ["-O2", "-Wall", "-Wextra", "-I", out, path.join(VP_SRC, "vpointer.c"), code, "-o", bin, ...flags]);
  return bin;
}

// Before a run: the helper is built and its protocol file is the recorded one.
// shortcut: a direct `node scripts/smoke/run.mjs` does not build the helper (only the check run may start cc);
// a stale binary from older sources is used as is. Upgrade when the C file changes often.
export function helperReady({ bin = VPOINTER, xml = XML } = {}) {
  verifyXml(xml);
  if (!fs.existsSync(bin)) throw new Error(`vpointer: ${bin} is missing; node scripts/check.mjs builds it`);
}

// The line protocol over a started helper: each line waits for its one answer, in order.
export function pointerDriver(child, { timeoutMs = 3000 } = {}) {
  const waiting = [];
  let ended = null;
  let buf = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (d) => {
    buf += d;
    for (let i; (i = buf.indexOf("\n")) >= 0; buf = buf.slice(i + 1)) waiting.shift()?.(buf.slice(0, i));
  });
  child.on("exit", (code) => {
    ended = `vpointer exited ${code}`;
    while (waiting.length) waiting.shift()(null);
  });
  const send = (line) =>
    new Promise((resolve, reject) => {
      if (ended) return reject(new Error(`vpointer: "${line}" not sent: ${ended}`));
      let done = false;
      const timer = setTimeout(() => {
        done = true; // its late answer is still taken off the queue, so it is not read as the next line's
        reject(new Error(`vpointer: no answer to "${line}" within ${timeoutMs} ms`));
      }, timeoutMs);
      waiting.push((answer) => {
        if (done) return;
        clearTimeout(timer);
        if (answer === "ok") resolve();
        else reject(new Error(`vpointer: "${line}" answered ${answer ?? ended}`));
      });
      child.stdin.write(`${line}\n`);
    });
  return {
    send,
    move: (x, y) => send(`move ${x} ${y} ${OUTPUT.width} ${OUTPUT.height}`),
    click: () => send("click"),
    close: () => child.stdin.end(),
  };
}

// Starts the helper on this run's own compositor (runIso checks the sockets first) and keeps its pid for teardown.
export function startPointer(run, { runIsoFn = runIso, timeoutMs } = {}) {
  const child = runIsoFn(run, "vpointer", [path.join(run.root, "run")], {
    bg: true,
    pipe: true,
    logFile: path.join(run.root, "vpointer.log"),
  });
  return pointerDriver(child, { timeoutMs });
}
