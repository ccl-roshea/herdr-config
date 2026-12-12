import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeRoot, newRun, parseCoreStatus, passCoreGate, runIso } from "../smoke/iso.mjs";
import { operatorChanges, operatorHomeDir, readOperatorCore, readOperatorHome, readOperatorState } from "../smoke/operator.mjs";

const made = [];
const scratch = () => (made.push(makeRoot("/tmp/hs-test-")), made.at(-1));
after(() => made.forEach((r) => fs.rmSync(r, { recursive: true, force: true })));

// The shape hc 0.1.22 prints for `hc server status --json` (recorded on this machine, 2026-12-12).
const status = (pid, id) =>
  JSON.stringify({ core: { id, name: "rotp" }, finished: 0, holder: null, holders: [], live: 0, pid, version: "0.1.22" });

test("parseCoreStatus reads pid and core id, and refuses an answer without them", () => {
  assert.deepEqual(parseCoreStatus(status(10, "c-op")), { pid: 10, coreId: "c-op" });
  for (const bad of [
    "",
    "not json",
    JSON.stringify({ pid: 1 }),
    JSON.stringify({ core: { id: "x" } }),
    JSON.stringify({ pid: 1, id: "x" }),
  ])
    assert.throws(() => parseCoreStatus(bad), /core status/, bad);
});

test("readOperatorCore asks hc server status read-only, and a failed read throws", () => {
  const calls = [];
  const run = (cmd, args) => (calls.push([cmd, ...args]), { status: 0, stdout: status(77, "c-op") });
  assert.deepEqual(readOperatorCore({ run }), { pid: 77, coreId: "c-op" });
  assert.deepEqual(calls, [["hc", "server", "status", "--json"]]);
  assert.throws(() => readOperatorCore({ run: () => ({ status: 1, stdout: "", stderr: "no core" }) }), /no core/);
  assert.throws(() => readOperatorCore({ run: () => ({ error: new Error("spawn hc ENOENT") }) }), /ENOENT/);
});

test("the operator's Herdr home is HERDR_APP_HOME, else the config dir's herdr-app", () => {
  assert.equal(operatorHomeDir({ HERDR_APP_HOME: "/x/app" }), "/x/app");
  assert.equal(operatorHomeDir({ XDG_CONFIG_HOME: "/x/cfg" }), "/x/cfg/herdr-app");
  assert.equal(operatorHomeDir({}), path.join(os.homedir(), ".config", "herdr-app"));
});

test("readOperatorHome lists names only, at the top and in mods/ and layouts/, and fails on a missing home", () => {
  const home = path.join(scratch(), "home");
  fs.mkdirSync(path.join(home, "mods", "m1"), { recursive: true });
  fs.mkdirSync(path.join(home, "layouts"));
  fs.writeFileSync(path.join(home, "layouts", "cao.json"), "{}");
  fs.writeFileSync(path.join(home, "shared.json"), "{}");
  assert.deepEqual(readOperatorHome(home), { top: ["layouts", "mods", "shared.json"], mods: ["m1"], layouts: ["cao.json"] });
  assert.throws(() => readOperatorHome(path.join(home, "nope")), /ENOENT/);
});

test("operatorChanges is empty for the same state and lists a changed core id, pid and new home names", () => {
  const before = { pid: 1, coreId: "c-op", home: { top: ["a"], mods: ["m"], layouts: ["cao.json"] } };
  assert.deepEqual(operatorChanges(before, structuredClone(before)), []);
  const after = { pid: 2, coreId: "c-new", home: { top: ["a", "b"], mods: [], layouts: ["cao.json"] } };
  const diff = operatorChanges(before, after);
  assert.equal(diff.length, 4, diff.join("\n"));
  assert.ok(diff.some((d) => /core id/.test(d) && /c-new/.test(d)));
  assert.ok(diff.some((d) => /core pid/.test(d)));
  assert.ok(diff.some((d) => /added b/.test(d)));
  assert.ok(diff.some((d) => /mods\/.*removed m/.test(d)));
});

test("readOperatorState combines the core and the home reads", () => {
  const s = readOperatorState({ core: () => ({ pid: 5, coreId: "c" }), home: () => ({ top: [], mods: [], layouts: [] }) });
  assert.deepEqual(s, { pid: 5, coreId: "c", home: { top: [], mods: [], layouts: [] } });
});

const impl = (answers) => {
  const calls = [];
  return {
    calls,
    spawnSync: (cmd, args) => (calls.push([cmd, ...args]), answers(cmd, args)),
    spawn: (cmd, args) => (calls.push([cmd, ...args]), { pid: 9, unref() {} }),
  };
};

test("before the gate, runIso refuses every mutating hc and herdr-app call; reads and the app start pass", () => {
  const run = { ...newRun(scratch(), ":99"), operator: { pid: 1, coreId: "c-op" } };
  const fake = impl(() => ({ status: 0, stdout: "{}" }));
  for (const args of [
    ["machine", "add"],
    ["run", "--", "sh"],
    ["label", "t1", "a=b"],
    ["server", "stop"],
  ])
    assert.throws(() => runIso(run, "hc", args, { impl: fake }), /core id/, args.join(" "));
  assert.throws(() => runIso(run, "herdr-app", ["do", "layout.switch"], { impl: fake }), /core id/);
  assert.equal(fake.calls.length, 0);
  runIso(run, "hc", ["server", "status", "--json"], { impl: fake });
  runIso(run, "herdr-app", ["status"], { impl: fake });
  runIso(run, "herdr-app", [], { bg: true, impl: fake });
  assert.equal(fake.calls.length, 3);
});

test("the core gate passes only when the scratch core id differs from the operator's, then mutating calls run", () => {
  const run = { ...newRun(scratch(), ":99"), operator: { pid: 1, coreId: "c-op" } };
  const same = (r) => passCoreGate(r, { runIsoFn: () => ({ status: 0, stdout: status(1, "c-op") }) });
  assert.throws(() => same(run), /same core/);
  assert.equal(run.gatePassed, false);
  assert.throws(() => passCoreGate(run, { runIsoFn: () => ({ status: 1, stdout: "", stderr: "down" }) }), /down/);
  assert.throws(() => passCoreGate({ ...run, operator: null }, { runIsoFn: () => ({ status: 0, stdout: status(2, "c-s") }) }), /operator/);
  assert.equal(passCoreGate(run, { runIsoFn: () => ({ status: 0, stdout: status(2, "c-scratch") }) }), "c-scratch");
  assert.equal(run.gatePassed, true);
  const fake = impl(() => ({ status: 0, stdout: "" }));
  runIso(run, "hc", ["machine", "add"], { impl: fake });
  assert.equal(fake.calls.length, 1);
});
