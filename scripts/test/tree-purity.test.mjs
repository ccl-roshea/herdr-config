// U6 (NFR7.1): a source scan, since the mods import Herdr's host modules and node cannot load them. The eight U6
// functions in lib/tree.js (sessionClickAction for Q113 X), and U7's added or changed ones (compression), are pure and synchronous (not async, no await, no cx, exec, hc, run or fetch), lib/tree.js
// imports nothing of Herdr, and mods/tree-side/main.js keeps exactly one timer (`*.timer.every`) and two starters
// (`*.spawn`), counted by callee shape whatever the object is named. It has exactly one `*.timer.after` site: the
// one-shot redraw after a reveal's scroll step, since cx.notify() throws during render [Q111 A]. Reads two source
// files; never runs them.
// U8 (NFR7.1, NFR7.2): the time functions are pure and synchronous too; they and buildTree read no clock (no `Date`,
// `performance` or `now(`; a plain `now` parameter is fine). The one timer.every sits in tree-side's setTick, after a
// `.cancel()` of the held task, so the period switch never leaves two timers running.
// U10 (NFR7.1-NFR7.3): the machine functions are pure and read no clock; the home read is a third `*.spawn`, and every
// spawn sits in lookups, homeReads or contextReads, each called only under `if (!checking())` (spawnGuardProblems).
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
// U10 (NFR7.3): machines.
const U10_FUNCTIONS = ["toMachineList", "homeStep", "dueHomes", "readHome", "trMachineSection"];
// U12 (NFR7.1): CAO failure states; the 30 s rule takes now as a parameter.
const U12_FUNCTIONS = ["caoFreshness", "healthStamp", "treeSessionsHead", "treeSessionsNote", "trIsCaoLine"];
// r2 U3 (D7, D8): the Sessions scroll decision and the tree row's slots; now is a parameter.
const R2U3_FUNCTIONS = ["sessionsScroll", "rowSlots"];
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
    ...(spawns === 3 ? [] : [`${spawns} spawn calls, want 3`]),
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

test("lib/tree.js: the U6, U7, U8 and U10 functions are pure and synchronous; no Herdr import", () => {
  assert.deepEqual(purityProblems(read("lib/tree.js"), [...U6_FUNCTIONS, ...U7_FUNCTIONS, ...U8_FUNCTIONS, ...U10_FUNCTIONS]), []);
});

test("lib/tree.js: the U8 and U10 functions and buildTree read no clock", () => {
  assert.deepEqual(clockProblems(read("lib/tree.js"), [...U8_FUNCTIONS, ...U10_FUNCTIONS, "buildTree"]), []);
});

test("lib/tree.js (U12, NFR7.1): the five U12 functions are pure, synchronous top-level declarations and read no clock", () => {
  assert.deepEqual(purityProblems(read("lib/tree.js"), U12_FUNCTIONS), []);
  assert.deepEqual(clockProblems(read("lib/tree.js"), U12_FUNCTIONS), []);
});

test("lib/tree.js (r2 U3): sessionsScroll and rowSlots are pure, synchronous top-level declarations and read no clock", () => {
  assert.deepEqual(purityProblems(read("lib/tree.js"), R2U3_FUNCTIONS), []);
  assert.deepEqual(clockProblems(read("lib/tree.js"), R2U3_FUNCTIONS), []);
});

// U10 (NFR7.1, spawn guard): every `*.spawn` sits in a method lookups, homeReads or contextReads, and each of those
// methods is called (this.<name>(...)) only inside the consequent of an `if (!checking())`.
const GUARDED = ["lookups", "homeReads", "contextReads"];
const isNotChecking = (t) =>
  t?.type === "UnaryExpression" && t.operator === "!" && t.argument?.type === "CallExpression" && t.argument.callee?.name === "checking";
function spawnGuardProblems(source) {
  const all = [...nodes(parse(source))];
  const within = (n, outer) => n.start >= outer.start && n.end <= outer.end;
  const methods = all.filter((n) => n.type === "MethodDefinition" && GUARDED.includes(n.key?.name));
  const guards = all.filter((n) => n.type === "IfStatement" && isNotChecking(n.test)).map((n) => n.consequent);
  const problems = [];
  for (const n of all.filter(
    (c) => c.type === "CallExpression" && c.callee?.type === "MemberExpression" && c.callee.property?.name === "spawn",
  ))
    if (!methods.some((m) => within(n, m))) problems.push(`spawn outside ${GUARDED.join(", ")}`);
  for (const name of GUARDED) {
    const calls = all.filter(
      (n) =>
        n.type === "CallExpression" &&
        n.callee?.type === "MemberExpression" &&
        n.callee.object?.type === "ThisExpression" &&
        n.callee.property?.name === name,
    );
    if (!calls.length && methods.some((m) => m.key.name === name)) problems.push(`this.${name} never called`);
    for (const c of calls) if (!guards.some((g) => within(c, g))) problems.push(`this.${name} outside if (!checking())`);
  }
  return problems;
}

test("mods/tree-side/main.js: each spawn sits in lookups, homeReads or contextReads, each called only under if (!checking())", () => {
  assert.deepEqual(spawnGuardProblems(read("mods/tree-side/main.js")), []);
});

test("failing samples (U10 spawn guard): a call outside the guard or under if (checking()); a stray spawn; a method never called", () => {
  const cls = (body) => `class A { ${body} }`;
  assert.deepEqual(
    spawnGuardProblems(cls("render(l, cx){ if (!checking()) { this.homeReads(l, cx) } } homeReads(l, cx){ cx.spawn(f) }")),
    [],
  );
  assert.deepEqual(spawnGuardProblems(cls("render(l, cx){ this.homeReads(l, cx) }")), ["this.homeReads outside if (!checking())"]);
  assert.deepEqual(spawnGuardProblems(cls("render(l, cx){ if (checking()) this.homeReads(l, cx) }")), [
    "this.homeReads outside if (!checking())",
  ]);
  assert.deepEqual(spawnGuardProblems(cls("render(l, cx){ if (!checking()) {} else this.homeReads(l, cx) }")), [
    "this.homeReads outside if (!checking())",
  ]);
  assert.deepEqual(spawnGuardProblems(cls("render(f, cx){ cx.spawn(f) }")), ["spawn outside lookups, homeReads, contextReads"]);
  assert.deepEqual(spawnGuardProblems(cls("homeReads(l, cx){ cx.spawn(f) }")), ["this.homeReads never called"]);
});

// #53 (FR1.1): onTick's seenStep call is a top-level statement of the method body (a plain call or an assignment of
// it), never under an if, ?: or && on window().visible, since a compositor-hidden window need not say visible false.
const isSeenStep = (n) => n?.type === "CallExpression" && n.callee?.type === "Identifier" && n.callee.name === "seenStep";
function onTickProblems(source) {
  const onTick = [...nodes(parse(source))].find((n) => n.type === "MethodDefinition" && n.key?.name === "onTick");
  if (!onTick) return ["no onTick method"];
  const top = onTick.value.body.body.filter((s) => [...nodes(s)].some(isSeenStep));
  if (top.length !== 1) return [`${top.length} statements call seenStep in onTick, want 1`];
  const e = top[0].type === "ExpressionStatement" ? top[0].expression : null;
  const call = e?.type === "AssignmentExpression" ? e.right : e;
  return isSeenStep(call) ? [] : ["seenStep in onTick is not a top-level statement"];
}

test("mods/tree-side/main.js (#53): onTick stamps on every tick", () => {
  assert.deepEqual(onTickProblems(read("mods/tree-side/main.js")), []);
});

test("failing samples (#53): seenStep under if, ?: or &&; none; two; no onTick", () => {
  const cls = (body) => `class A { onTick(cx) { ${body} } }`;
  assert.deepEqual(onTickProblems(cls("this.seen = seenStep(this.seen, r, Date.now()); cx.notify();")), []);
  assert.deepEqual(onTickProblems(cls("seenStep(s, r, 1);")), []);
  const notTop = ["seenStep in onTick is not a top-level statement"];
  assert.deepEqual(onTickProblems(cls("if (visible === false) this.seen = seenStep(this.seen, r, 1);")), notTop);
  assert.deepEqual(onTickProblems(cls("this.seen = visible ? this.seen : seenStep(this.seen, r, 1);")), notTop);
  assert.deepEqual(onTickProblems(cls("visible === false && (this.seen = seenStep(this.seen, r, 1));")), notTop);
  assert.deepEqual(onTickProblems(cls("cx.notify();")), ["0 statements call seenStep in onTick, want 1"]);
  assert.deepEqual(onTickProblems(cls("seenStep(s, r, 1); seenStep(s, r, 2);")), ["2 statements call seenStep in onTick, want 1"]);
  assert.deepEqual(onTickProblems("class A { render() { seenStep(s, r, 1); } }"), ["no onTick method"]);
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

// U12 (W3, NFR5.4): render calls caoFreshness with shared("caowin.cao"), the options literal takes cao from its result's
// state, and this.sawCheck is set only from its result's sawCheck (and false in init).
const isCall = (n, name) => n?.type === "CallExpression" && n.callee?.type === "Identifier" && n.callee.name === name;
const propOf = (obj, name) => (obj?.type === "ObjectExpression" ? obj.properties.find((p) => p.key?.name === name) : undefined);
const isMember = (n, object, property) =>
  n?.type === "MemberExpression" &&
  (object === "this" ? n.object?.type === "ThisExpression" : n.object?.name === object) &&
  n.property?.name === property;
function freshnessProblems(source) {
  const all = [...nodes(parse(source))];
  const method = (name) => all.find((n) => n.type === "MethodDefinition" && n.key?.name === name);
  const render = method("render");
  if (!render) return ["no render method"];
  const inRender = [...nodes(render)];
  const call = inRender.find(
    (n) =>
      n.type === "VariableDeclarator" &&
      isCall(n.init, "caoFreshness") &&
      isCall(propOf(n.init.arguments[0], "cao")?.value, "shared") &&
      propOf(n.init.arguments[0], "cao").value.arguments[0]?.value === "caowin.cao",
  );
  if (!call) return ['render does not call caoFreshness with cao: shared("caowin.cao")'];
  const name = call.id.name;
  const problems = [];
  if (!inRender.some((n) => n.type === "Property" && n.key?.name === "options" && isMember(propOf(n.value, "cao")?.value, name, "state")))
    problems.push(`options.cao is not ${name}.state`);
  const sets = all.filter((n) => n.type === "AssignmentExpression" && isMember(n.left, "this", "sawCheck"));
  const init = method("init");
  for (const s of sets) {
    const fromResult = isMember(s.right, name, "sawCheck") && inRender.includes(s);
    const reset = init && s.start >= init.start && s.end <= init.end && s.right.type === "Literal" && s.right.value === false;
    if (!fromResult && !reset) problems.push(`this.sawCheck = ${source.slice(s.right.start, s.right.end)}`);
  }
  if (!sets.some((s) => isMember(s.right, name, "sawCheck"))) problems.push(`this.sawCheck is never set from ${name}.sawCheck`);
  return problems;
}

// U12 (NFR5.4, R12.2): every setShared(...) call writes LINES_KEY, TICK_KEY or SCROLL_KEY, each a top-level constant
// holding a `tree-side.` string, so no caowin.* key (or a constant such as SELECTION_KEY) can be written.
const WRITE_KEYS = ["LINES_KEY", "TICK_KEY", "SCROLL_KEY"];
function writeProblems(source) {
  const ast = parse(source);
  const problems = [];
  for (const n of nodes(ast))
    if (isCall(n, "setShared") && !(n.arguments[0]?.type === "Identifier" && WRITE_KEYS.includes(n.arguments[0].name)))
      problems.push(`setShared(${n.arguments[0] ? source.slice(n.arguments[0].start, n.arguments[0].end) : ""}) writes another key`);
  const consts = ast.body.filter((n) => n.type === "VariableDeclaration").flatMap((n) => n.declarations);
  for (const k of WRITE_KEYS) {
    const v = consts.find((d) => d.id?.name === k)?.init?.value;
    if (!(typeof v === "string" && v.startsWith("tree-side."))) problems.push(`${k} is not a tree-side. string`);
  }
  return problems;
}

test("mods/tree-side/main.js (U12): render calls caoFreshness with shared caowin.cao; options.cao and this.sawCheck from its result", () => {
  assert.deepEqual(freshnessProblems(read("mods/tree-side/main.js")), []);
});

test("mods/tree-side/main.js (U12): setShared writes only LINES_KEY, TICK_KEY, SCROLL_KEY, each a tree-side. string", () => {
  assert.deepEqual(writeProblems(read("mods/tree-side/main.js")), []);
});

test("failing samples (U12): no caoFreshness, another key, cao not from state, sawCheck set elsewhere; a caowin write", () => {
  const ok = (render, init = "this.sawCheck = false;") => `class A { init() { ${init} } render() { const n = Date.now(); ${render} } }`;
  const wire =
    'const c = caoFreshness({ cao: shared("caowin.cao"), now: n, sawCheck: this.sawCheck }); this.sawCheck = c.sawCheck; const input = { options: { cao: c.state } };';
  assert.deepEqual(freshnessProblems(ok(wire)), []);
  assert.deepEqual(freshnessProblems("class A {}"), ["no render method"]);
  assert.deepEqual(freshnessProblems(ok(wire.replace('"caowin.cao"', '"caowin.cache"'))), [
    'render does not call caoFreshness with cao: shared("caowin.cao")',
  ]);
  assert.deepEqual(freshnessProblems(ok(wire.replace("cao: c.state", 'cao: "ok"'))), ["options.cao is not c.state"]);
  assert.deepEqual(freshnessProblems(ok(wire.replace("this.sawCheck = c.sawCheck;", ""))), ["this.sawCheck is never set from c.sawCheck"]);
  assert.deepEqual(freshnessProblems(ok(wire, "this.sawCheck = true;")), ["this.sawCheck = true"]);
  const keys = 'const LINES_KEY = "tree-side.lines"; const TICK_KEY = "tree-side.tick"; const SCROLL_KEY = "tree-side.scroll";';
  assert.deepEqual(writeProblems(`${keys} setShared(LINES_KEY, 1); setShared(TICK_KEY, 2); setShared(SCROLL_KEY, 3);`), []);
  assert.deepEqual(writeProblems(`${keys} setShared("caowin.cao", {}); setShared(SELECTION_KEY, 1);`), [
    'setShared("caowin.cao") writes another key',
    "setShared(SELECTION_KEY) writes another key",
  ]);
  assert.deepEqual(writeProblems(keys.replace('"tree-side.tick"', '"caowin.tick"')), ["TICK_KEY is not a tree-side. string"]);
});

test("mods/tree-side/main.js keeps one timer.every and three spawn calls (U10: the home read), and has one timer.after", () => {
  assert.deepEqual(starterProblems(read("mods/tree-side/main.js")), []);
});

test("failing samples: async, await, cx, a Herdr import, a missing function; a fourth starter cx2.spawn, a second timer, a second or no timer.after", () => {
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
  const mod = "cx.timer.every(1, f); cx.spawn(a); cx.spawn(b); cx.spawn(h); cx.timer.after(0, (cx) => cx.notify());";
  assert.deepEqual(starterProblems(mod), []);
  assert.deepEqual(starterProblems(`${mod} cx2.spawn(c);`), ["4 spawn calls, want 3"]);
  assert.deepEqual(starterProblems(`${mod} other.timer.every(2, g);`), ["2 timer.every calls, want 1"]);
  assert.deepEqual(starterProblems(`${mod} cx2.timer.after(5, g);`), ["2 timer.after calls, want 1"]);
  assert.deepEqual(starterProblems("cx.timer.every(1, f); cx.spawn(a); cx.spawn(b); cx.spawn(h);"), ["0 timer.after calls, want 1"]);
});
