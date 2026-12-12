import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { CASES, downProblems, readShared, runCases, sessionsProblems, statusProblems } from "../smoke/cases.mjs";
import { makeRoot, newRun } from "../smoke/iso.mjs";

const made = [];
const scratch = () => (made.push(makeRoot("/tmp/hs-test-")), made.at(-1));
after(() => made.forEach((r) => fs.rmSync(r, { recursive: true, force: true })));

// Recorded shapes: herdr-app status (the welcome overlay is in overlays, not errors) and scratch shared.json keys.
const STATUS = (layout, errors = []) => ({ layout, focus: null, overlays: ["frame-welcome"], zoom: false, errors });
const NAMES = ["cao-alpha", "cao-beta"];

test("C1 and C4: the shown layout and no errors; the welcome overlay is ignored", () => {
  assert.deepEqual(statusProblems(STATUS("cao"), "cao"), []);
  assert.match(statusProblems(STATUS("main"), "cao").join(), /layout is main/);
  assert.match(statusProblems(STATUS("cao", ["layout.error: bad"]), "cao").join(), /layout\.error/);
  assert.match(statusProblems({}, "cao").join(), /layout is undefined/);
});

test("C2: caowin.colors names every fixture CAO session and caowin.cao.unreachable is not true", () => {
  const ok = { "caowin.colors": { "cao-alpha": "ansi6", "cao-beta": "ansi3" }, "caowin.cao": { auth: false, unreachable: false } };
  assert.deepEqual(sessionsProblems(ok, NAMES), []);
  assert.match(sessionsProblems({ ...ok, "caowin.colors": { "cao-alpha": "ansi6" } }, NAMES).join(), /cao-beta/);
  assert.match(sessionsProblems({ ...ok, "caowin.cao": { unreachable: true } }, NAMES).join(), /unreachable/);
  assert.match(sessionsProblems({}, NAMES).join(), /cao-alpha/);
});

test("C3: caowin.cao.unreachable is true", () => {
  assert.deepEqual(downProblems({ "caowin.cao": { auth: false, unreachable: true } }), []);
  assert.match(downProblems({ "caowin.cao": { unreachable: false } }).join(), /unreachable/);
  assert.match(downProblems({}).join(), /unreachable/);
});

test("readShared reads the scratch shared.json and tolerates a missing or half-written file", () => {
  const root = scratch();
  assert.deepEqual(readShared(root), {});
  fs.writeFileSync(path.join(root, "app/shared.json"), "{");
  assert.deepEqual(readShared(root), {});
  fs.writeFileSync(path.join(root, "app/shared.json"), JSON.stringify({ layout: "cao" }));
  assert.deepEqual(readShared(root), { layout: "cao" });
});

test("the cases are C1 to C4, the two switches are one herdr-app do each", () => {
  assert.deepEqual(
    CASES.map((c) => c.id),
    ["C1", "C2", "C3", "C4"],
  );
  assert.deepEqual(CASES[0].command, ["do", "layout.switch", "--name", "cao"]);
  assert.deepEqual(CASES[3].command, ["do", "layout.switch", "--name", "main"]);
});

// A scratch Herdr played by stubs: herdr-app status answers the layout last switched to, shared.json is what the
// side mod would write, the fake server's down() flips unreachable.
function world({ colors = { "cao-alpha": "ansi6", "cao-beta": "ansi3" }, statusExit = 0 } = {}) {
  const root = scratch();
  const run = { ...newRun(root, ":99"), gatePassed: true };
  const calls = [];
  let layout = "main";
  const shared = { "caowin.colors": colors, "caowin.cao": { auth: false, unreachable: false } };
  const write = () => fs.writeFileSync(path.join(root, "app/shared.json"), JSON.stringify(shared));
  write();
  const runIsoFn = (r, cmd, args) => {
    calls.push([cmd, ...args]);
    if (args[0] === "do") layout = args.at(-1);
    if (args[0] === "status") return { status: statusExit, stdout: JSON.stringify(STATUS(layout)), stderr: statusExit ? "no window" : "" };
    if (args[0] === "shot") fs.writeFileSync(args[1], "png");
    return { status: 0, stdout: "{}" };
  };
  const fake = { down: async () => ((shared["caowin.cao"] = { auth: false, unreachable: true }), write()) };
  return { run, calls, runIsoFn, fake };
}

test("runCases runs C1 to C4 in order, each ok, with a screenshot per case through runIso", async () => {
  const w = world();
  const shotDir = path.join(w.run.root, "shots");
  const lines = [];
  const results = await runCases(w.run, {
    runIsoFn: w.runIsoFn,
    fake: w.fake,
    names: NAMES,
    shotDir,
    log: (l) => lines.push(l),
    sleep: async () => {},
  });
  assert.deepEqual(
    results.map((r) => [r.id, r.status]),
    [
      ["C1", "ok"],
      ["C2", "ok"],
      ["C3", "ok"],
      ["C4", "ok"],
    ],
  );
  for (const id of ["C1", "C2", "C3", "C4"]) assert.ok(fs.existsSync(path.join(shotDir, `${id}.png`)), id);
  assert.deepEqual(
    w.calls.filter((c) => c[1] === "do"),
    [
      ["herdr-app", "do", "layout.switch", "--name", "cao"],
      ["herdr-app", "do", "layout.switch", "--name", "main"],
    ],
  );
  assert.deepEqual(
    lines.filter((l) => /^(ok|FAIL) C/.test(l)),
    ["ok C1 layout cao loads", "ok C2 CAO sessions appear", "ok C3 server down shown", "ok C4 swap back to main"],
  );
});

test("a case whose state never comes is a FAIL with its reason after the poll timeout, and later cases still run", async () => {
  const w = world({ colors: { "cao-alpha": "ansi6" } });
  const lines = [];
  let now = 0;
  const results = await runCases(w.run, {
    runIsoFn: w.runIsoFn,
    fake: w.fake,
    names: NAMES,
    shotDir: path.join(w.run.root, "shots"),
    log: (l) => lines.push(l),
    sleep: async (ms) => (now += ms),
  });
  const c2 = results.find((r) => r.id === "C2");
  assert.equal(c2.status, "fail");
  assert.match(c2.problems.join(), /cao-beta/);
  assert.ok(now >= 15_000, `polled for ${now} ms`);
  assert.ok(lines.includes("FAIL C2 CAO sessions appear"));
  assert.equal(results.length, 4);
});

test("a herdr-app status that fails is a case failure, not a crash", async () => {
  const w = world({ statusExit: 1 });
  const results = await runCases(w.run, {
    runIsoFn: w.runIsoFn,
    fake: w.fake,
    names: NAMES,
    shotDir: path.join(w.run.root, "shots"),
    log: () => {},
    sleep: async () => {},
  });
  assert.equal(results[0].status, "fail");
  assert.match(results[0].problems.join(), /no window/);
});
