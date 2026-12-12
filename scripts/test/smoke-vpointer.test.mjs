// The pointer helper's seam (BR2.6): the vendored protocol file's sha256, the build command lines, and the stdin
// protocol against a stub process. No compiler, compositor or helper runs here.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { PassThrough } from "node:stream";
import { spawnSync } from "node:child_process";
import { makeRoot, newRun } from "../smoke/iso.mjs";
import { VP_BUILD, VP_SRC, XML_SHA256, buildVpointer, helperReady, pointerDriver, startPointer, verifyXml } from "../smoke/vpointer.mjs";

const made = [];
const scratch = () => (made.push(makeRoot("/tmp/hs-test-vp-")), made.at(-1));
after(() => made.forEach((r) => fs.rmSync(r, { recursive: true, force: true })));

const XML = path.join(VP_SRC, "wlr-virtual-pointer-unstable-v1.xml");

test("the vendored protocol file matches the recorded sha256, and SOURCE records the same commit and hash", () => {
  assert.equal(XML_SHA256, "3ff6d540be0bc5228195bf072bde42117ea17945a5c2061add5d3cf97d6bb524");
  assert.doesNotThrow(() => verifyXml(XML));
  const source = fs.readFileSync(path.join(VP_SRC, "SOURCE"), "utf8");
  assert.match(source, /commit: c11408942e2fb54d41dadb84cdf844331076ae11/);
  assert.match(source, new RegExp(`sha256: ${XML_SHA256}`));
  assert.match(fs.readFileSync(XML, "utf8"), /Copyright © 2019 Josef Gajdusek/);
});

test("a changed protocol file is refused, naming both hashes", () => {
  const copy = path.join(scratch(), "x.xml");
  fs.writeFileSync(copy, `${fs.readFileSync(XML, "utf8")} `);
  assert.throws(() => verifyXml(copy), new RegExp(`sha256 .* not ${XML_SHA256}`));
});

const ok = (stdout = "") => ({ status: 0, stdout, stderr: "" });

test("the build checks the XML, then runs wayland-scanner twice, pkg-config and cc, all into the build folder", () => {
  const out = path.join(scratch(), "build");
  const calls = [];
  const runTool = (cmd, args) => (calls.push([cmd, ...args]), cmd === "pkg-config" ? ok("-lwayland-client \n") : ok());
  const bin = buildVpointer({ runTool, out });
  assert.equal(bin, path.join(out, "vpointer"));
  assert.ok(fs.statSync(out).isDirectory());
  const h = path.join(out, "wlr-virtual-pointer-unstable-v1-client-protocol.h");
  const c = path.join(out, "wlr-virtual-pointer-unstable-v1-protocol.c");
  assert.deepEqual(calls, [
    ["wayland-scanner", "client-header", XML, h],
    ["wayland-scanner", "private-code", XML, c],
    ["pkg-config", "--cflags", "--libs", "wayland-client"],
    ["cc", "-O2", "-Wall", "-Wextra", "-I", out, path.join(VP_SRC, "vpointer.c"), c, "-o", bin, "-lwayland-client"],
  ]);
  assert.match(VP_BUILD, /\/build\/vpointer$/);
});

test("a failing build step stops the build with its stderr; a changed XML stops it before any tool runs", () => {
  const out = path.join(scratch(), "build");
  const calls = [];
  const failing = (cmd) => (calls.push(cmd), cmd === "pkg-config" ? { status: 1, stdout: "", stderr: "wayland-client not found" } : ok());
  assert.throws(
    () => buildVpointer({ runTool: failing, out }),
    /pkg-config --cflags --libs wayland-client exited 1: wayland-client not found/,
  );
  assert.deepEqual(calls, ["wayland-scanner", "wayland-scanner", "pkg-config"]);
  const missing = () => ({ status: null, stdout: "", stderr: "", error: new Error("spawnSync cc ENOENT") });
  assert.throws(() => buildVpointer({ runTool: missing, out }), /ENOENT/);
  const bad = path.join(scratch(), "x.xml");
  fs.writeFileSync(bad, "<x/>");
  calls.length = 0;
  assert.throws(() => buildVpointer({ runTool: failing, out, xml: bad }), /sha256/);
  assert.deepEqual(calls, []);
});

test("helperReady refuses a missing helper with how to build it, and a changed XML", () => {
  const dir = scratch();
  assert.throws(() => helperReady({ bin: path.join(dir, "vpointer") }), /missing.*node scripts\/check\.mjs/);
  fs.writeFileSync(path.join(dir, "vpointer"), "", { mode: 0o755 });
  assert.doesNotThrow(() => helperReady({ bin: path.join(dir, "vpointer") }));
  fs.writeFileSync(path.join(dir, "x.xml"), "<x/>");
  assert.throws(() => helperReady({ bin: path.join(dir, "vpointer"), xml: path.join(dir, "x.xml") }), /sha256/);
});

// A stub helper process: stdin lines are answered by `reply(line)` (a string, or null for silence).
function stubChild(reply = () => "ok") {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.lines = [];
  let buf = "";
  child.stdin.on("data", (d) => {
    buf += d;
    for (let i; (i = buf.indexOf("\n")) >= 0; buf = buf.slice(i + 1)) {
      const line = buf.slice(0, i);
      child.lines.push(line);
      const answer = reply(line);
      if (answer !== null) child.stdout.write(`${answer}\n`);
    }
  });
  child.stdin.on("finish", () => (child.ended = true));
  return child;
}

test("the driver sends move and click as one line each and resolves on each ok", async () => {
  const child = stubChild();
  const p = pointerDriver(child, { timeoutMs: 500 });
  await p.move(244, 63);
  await p.click();
  assert.deepEqual(child.lines, ["move 244 63 1600 1000", "click"]);
  p.close();
  await new Promise((r) => setImmediate(r));
  assert.equal(child.ended, true);
});

test("no answer in time, an error answer, or a helper that exited rejects with the reason", async () => {
  const silent = pointerDriver(
    stubChild(() => null),
    { timeoutMs: 20 },
  );
  await assert.rejects(silent.click(), /no answer to "click" within 20 ms/);
  const erring = pointerDriver(
    stubChild(() => "error unknown command"),
    { timeoutMs: 500 },
  );
  await assert.rejects(erring.send("wiggle"), /"wiggle" answered error unknown command/);
  const child = stubChild(() => null);
  const gone = pointerDriver(child, { timeoutMs: 5000 });
  const pending = gone.click();
  child.emit("exit", 2);
  await assert.rejects(pending, /vpointer exited 2/);
  await assert.rejects(gone.click(), /vpointer exited 2/);
});

test("a late answer is not taken for the next line's", async () => {
  let n = 0;
  const child = stubChild(() => null);
  const p = pointerDriver(child, { timeoutMs: 20 });
  await assert.rejects(p.click(), /no answer/);
  const next = p.move(1, 2);
  child.stdout.write("ok\n"); // the late answer to the click
  setTimeout(() => (n++, child.stdout.write("ok\n")), 5);
  await next;
  assert.equal(n, 1);
});

test("startPointer starts the helper through runIso with this run's runtime dir, piped, logged, its pid kept", () => {
  const run = newRun(scratch());
  const calls = [];
  const child = stubChild();
  child.pid = 31;
  const runIsoFn = (r, cmd, args, opts) => (calls.push({ cmd, args, opts }), r.pids.push(child.pid), child);
  const p = startPointer(run, { runIsoFn });
  assert.equal(typeof p.click, "function");
  assert.deepEqual(calls, [
    { cmd: "vpointer", args: [path.join(run.root, "run")], opts: { bg: true, pipe: true, logFile: path.join(run.root, "vpointer.log") } },
  ]);
  assert.deepEqual(run.pids, [31]);
  p.close();
});

// The helper's own refusal runs before any compositor connection, so it is safe to run here when it is built.
test(
  "the built helper refuses a WAYLAND_DISPLAY that is relative, outside its runtime dir, or holds ..",
  { skip: !fs.existsSync(path.join(VP_BUILD, "vpointer")) && "helper not built" },
  () => {
    const bin = path.join(VP_BUILD, "vpointer");
    for (const wd of ["wayland-1", "/tmp/hs-other/run/wayland-1", "/tmp/hs-x/run/../../run/user/1000/wayland-1"]) {
      const r = spawnSync(bin, ["/tmp/hs-x/run"], { env: { WAYLAND_DISPLAY: wd }, encoding: "utf8", input: "" });
      assert.equal(r.status, 2, wd);
      assert.match(r.stderr, /refused/);
    }
  },
);
