// U6 (NFR7.1): a source scan, since the mods import Herdr's host modules and node cannot load them. The eight U6
// functions in lib/tree.js (sessionClickAction for Q113 X), and U7's added or changed ones (compression), are pure and synchronous (not async, no await, no cx, exec, hc, run or fetch), lib/tree.js
// imports nothing of Herdr, and mods/tree-side/main.js keeps exactly one timer (`*.timer.every`) and two starters
// (`*.spawn`), counted by callee shape whatever the object is named. It has exactly one `*.timer.after` site: the
// one-shot redraw after a reveal's scroll step, since cx.notify() throws during render [Q111 A]. Reads two source
// files; never runs them.
// U8 (NFR7.1, NFR7.2): the time functions are pure and synchronous too; they and buildTree read no clock (no `Date`,
// `performance` or `now(`; a plain `now` parameter is fine). The one timer.every sits in tree-side's setTick, after a
// `.cancel()` of the held task, so the period switch never leaves two timers running.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as espree from "espree";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => fs.readFileSync(path.join(repo, rel), "utf8");
const parse = (source) => espree.parse(source, { ecmaVersion: "latest", sourceType: "module" });

const U6_FUNCTIONS = [
  "revealStep",
  "revealTick",
  "revealKeys",
  "unfoldKeys",
  "teamRange",
  "revealScrollStep",
  "sessionsButtons",
  "sessionClickAction",
];
// U7 (NFR7.1): the functions U7 adds or changes, as top-level function declarations.
const U7_FUNCTIONS = ["compressLines", "lineHas", "trMergedHeading", "trMergedAgent", "buildTree", "trFold", "clickAction"];
// U8 (NFR7.1): time in state.
const U8_FUNCTIONS = ["formatAge", "seenStep", "trTimes", "hasSeconds", "tickPeriod"];
const IMPURE = new Set(["cx", "exec", "hc", "run", "fetch"]);

// Every node under node, depth first.
function* nodes(node) {
  if (!node || typeof node.type !== "string") return;
  yield node;
  for (const child of Object.values(node)) {
    if (Array.isArray(child)) for (const c of child) yield* nodes(c);
    else if (child && typeof child === "object") yield* nodes(child);
  }
}

// Problems of the named top-level functions (exported or not) and of the module's imports.
function purityProblems(source, names) {
  const ast = parse(source);
  const problems = [];
  for (const n of ast.body)
    if (n.type === "ImportDeclaration" && /herdr|gpui/.test(n.source.value)) problems.push(`imports ${n.source.value}`);
  const decls = ast.body
    .map((n) => (n.type === "ExportNamedDeclaration" ? n.declaration : n))
    .filter((n) => n?.type === "FunctionDeclaration");
  for (const name of names) {
    const fn = decls.find((d) => d.id?.name === name);
    if (!fn) {
      problems.push(`${name}: not found`);
      continue;
    }
    if (fn.async) problems.push(`${name}: async`);
    for (const n of nodes(fn.body)) {
      if (n.type === "AwaitExpression") problems.push(`${name}: await`);
      if (n.type === "Identifier" && IMPURE.has(n.name)) problems.push(`${name}: names ${n.name}`);
    }
  }
  return problems;
}

// Calls whose callee is a member chain ending in the given property names, e.g. ["timer", "every"].
function calleeCount(source, tail) {
  let count = 0;
  for (const n of nodes(parse(source))) {
    if (n.type !== "CallExpression") continue;
    let c = n.callee;
    let ok = true;
    for (const prop of [...tail].reverse()) {
      if (c?.type !== "MemberExpression" || c.property?.name !== prop) {
        ok = false;
        break;
      }
      c = c.object;
    }
    if (ok) count++;
  }
  return count;
}
const starterProblems = (source) => {
  const timers = calleeCount(source, ["timer", "every"]);
  const spawns = calleeCount(source, ["spawn"]);
  const afters = calleeCount(source, ["timer", "after"]);
  return [
    ...(timers === 1 ? [] : [`${timers} timer.every calls, want 1`]),
    ...(spawns === 2 ? [] : [`${spawns} spawn calls, want 2`]),
    ...(afters === 1 ? [] : [`${afters} timer.after calls, want 1`]),
  ];
};

// U8: the top-level function declarations named, exported or not.
const declsOf = (source) =>
  parse(source)
    .body.map((n) => (n.type === "ExportNamedDeclaration" ? n.declaration : n))
    .filter((n) => n?.type === "FunctionDeclaration");

// U8 (NFR7.1): a clock read in a named function: `Date`, `performance`, or a call to `now(...)` / `x.now(...)`.
function clockProblems(source, names) {
  const decls = declsOf(source);
  const problems = [];
  for (const name of names) {
    const fn = decls.find((d) => d.id?.name === name);
    if (!fn) {
      problems.push(`${name}: not found`);
      continue;
    }
    for (const n of nodes(fn.body)) {
      if (n.type === "Identifier" && (n.name === "Date" || n.name === "performance")) problems.push(`${name}: names ${n.name}`);
      const callee = n.type === "CallExpression" ? n.callee : null;
      if (callee?.type === "Identifier" && callee.name === "now") problems.push(`${name}: calls now()`);
      if (callee?.type === "MemberExpression" && callee.property?.name === "now") problems.push(`${name}: calls .now()`);
    }
  }
  return problems;
}

// U8 (NFR7.2): exactly one `*.timer.every` call, inside the method setTick, after a `.cancel()` call there.
const isTimerEvery = (n) =>
  n.type === "CallExpression" &&
  n.callee?.type === "MemberExpression" &&
  n.callee.property?.name === "every" &&
  n.callee.object?.type === "MemberExpression" &&
  n.callee.object.property?.name === "timer";
function setTickProblems(source) {
  const all = [...nodes(parse(source))];
  const everys = all.filter(isTimerEvery);
  if (everys.length !== 1) return [`${everys.length} timer.every calls, want 1`];
  const [every] = everys;
  const setTick = all.find((n) => (n.type === "MethodDefinition" || n.type === "Property") && n.key?.name === "setTick");
  if (!setTick) return ["no setTick method"];
  if (every.start < setTick.start || every.end > setTick.end) return ["timer.every is outside setTick"];
  const cancels = [...nodes(setTick)].filter(
    (n) => n.type === "CallExpression" && n.callee?.type === "MemberExpression" && n.callee.property?.name === "cancel",
  );
  return cancels.some((c) => c.start < every.start) ? [] : ["no .cancel() before timer.every in setTick"];
}

test("lib/tree.js: the U6, U7 and U8 functions are pure and synchronous; no Herdr import", () => {
  assert.deepEqual(purityProblems(read("lib/tree.js"), [...U6_FUNCTIONS, ...U7_FUNCTIONS, ...U8_FUNCTIONS]), []);
});

test("lib/tree.js: the U8 functions and buildTree read no clock", () => {
  assert.deepEqual(clockProblems(read("lib/tree.js"), [...U8_FUNCTIONS, "buildTree"]), []);
});

test("mods/tree-side/main.js: its one timer.every is in setTick, after a .cancel() of the held task", () => {
  assert.deepEqual(setTickProblems(read("mods/tree-side/main.js")), []);
});

test("failing samples (U8): Date, performance.now(), now(); timer.every before cancel, in init, with no cancel", () => {
  assert.deepEqual(clockProblems("function f(){ return Date.now() }", ["f"]), ["f: calls .now()", "f: names Date"]);
  assert.deepEqual(clockProblems("function f(){ return performance.now() }", ["f"]), ["f: calls .now()", "f: names performance"]);
  assert.deepEqual(clockProblems("function f(now){ return now() }", ["f"]), ["f: calls now()"]);
  assert.deepEqual(clockProblems("export function f(now){ return now + 1 }", ["f"]), []);
  assert.deepEqual(clockProblems("const x = 1;", ["f"]), ["f: not found"]);
  const ok = "class A { setTick(ms, cx) { if (ms === this.ms) return; this.tick?.cancel(); this.tick = cx.timer.every(ms, f); } }";
  assert.deepEqual(setTickProblems(ok), []);
  assert.deepEqual(setTickProblems("class A { setTick(ms, cx) { this.tick = cx.timer.every(ms, f); this.tick?.cancel(); } }"), [
    "no .cancel() before timer.every in setTick",
  ]);
  assert.deepEqual(setTickProblems("class A { init(p, cx) { cx.timer.every(1, f); } setTick() { this.tick?.cancel(); } }"), [
    "timer.every is outside setTick",
  ]);
  assert.deepEqual(setTickProblems("class A { setTick(ms, cx) { this.tick = cx.timer.every(ms, f); } }"), [
    "no .cancel() before timer.every in setTick",
  ]);
  assert.deepEqual(setTickProblems("class A { init(p, cx) { cx.timer.every(1, f); } }"), ["no setTick method"]);
  assert.deepEqual(setTickProblems(`${ok} cx.timer.every(2, g);`), ["2 timer.every calls, want 1"]);
});

test("mods/tree-side/main.js keeps one timer.every and two spawn calls, and has one timer.after", () => {
  assert.deepEqual(starterProblems(read("mods/tree-side/main.js")), []);
});

test("failing samples: async, await, cx, a Herdr import, a missing function; a third starter cx2.spawn, a second timer, a second or no timer.after", () => {
  assert.deepEqual(purityProblems("export async function revealStep() {}", ["revealStep"]), ["revealStep: async"]);
  assert.deepEqual(purityProblems("export function revealTick(p) { return p.then(async () => await p); }", ["revealTick"]), [
    "revealTick: await",
  ]);
  assert.deepEqual(purityProblems("export function teamRange(lines) { return cx.notify(lines); }", ["teamRange"]), ["teamRange: names cx"]);
  assert.deepEqual(purityProblems('import { run } from "herdr";\nfunction unfoldKeys() { fetch("x"); }', ["unfoldKeys"]), [
    "imports herdr",
    "unfoldKeys: names fetch",
  ]);
  assert.deepEqual(purityProblems("const x = 1;", ["revealKeys"]), ["revealKeys: not found"]);
  const mod = "cx.timer.every(1, f); cx.spawn(a); cx.spawn(b); cx.timer.after(0, (cx) => cx.notify());";
  assert.deepEqual(starterProblems(mod), []);
  assert.deepEqual(starterProblems(`${mod} cx2.spawn(c);`), ["3 spawn calls, want 2"]);
  assert.deepEqual(starterProblems(`${mod} other.timer.every(2, g);`), ["2 timer.every calls, want 1"]);
  assert.deepEqual(starterProblems(`${mod} cx2.timer.after(5, g);`), ["2 timer.after calls, want 1"]);
  assert.deepEqual(starterProblems("cx.timer.every(1, f); cx.spawn(a); cx.spawn(b);"), ["0 timer.after calls, want 1"]);
});
