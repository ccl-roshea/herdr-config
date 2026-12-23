// U6 (NFR7.5): `cao` unchanged without the block prop treeSessions, checked on the source, since the mod imports Herdr's
// host modules and node cannot load it. mods/cao-window-side/main.js (ported) holds every U6 behaviour in new methods
// whose first statement is `if (!this.treeSessions) return ...;` (no else); each upstream method keeps its frozen
// number of calls, less its calls of a new method (init: one more, the props() of `this.treeSessions = ...`); the top
// level outside the class keeps its count; exactly two `*.timer.every` calls. Reads the file; never runs it.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as espree from "espree";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FILE = "mods/cao-window-side/main.js";

// CallExpressions per method of CAO v2.6.0's file (sha256 a39edeb9... in upstream-manifest.json), closures included,
// counted before any U6 edit; "(top level)" is the module outside the class.
const FROZEN = Object.freeze({
  init: 15,
  model: 12,
  tick: 18,
  tickAgents: 13,
  readScreen: 3,
  cfg: 0,
  fetchTerminal: 10,
  syncCache: 6,
  adoptCache: 6,
  fetchHealth: 5,
  report: 4,
  watchSeen: 15,
  selectSession: 1,
  openRow: 2,
  newSession: 3,
  clearFilter: 1,
  openFlow: 3,
  openItem: 4,
  togglePin: 5,
  isFolded: 2,
  setFold: 7,
  onKey: 11,
  headParts: 5,
  headerView: 85,
  noticeLines: 24,
  renderBody: 2,
  badgeColours: 4,
  sessionsBody: 38,
  sessionLineView: 56,
  agentsModel: 7,
  recapView: 16,
  tagged: 17,
  agentsBody: 59,
  agentRowView: 72,
  render: 29,
  "(top level)": 9,
});
// init's one allowed new call: props() in `this.treeSessions = props()?.treeSessions === true`.
const ALLOWED_EXTRA = { init: 1 };

function* nodes(node) {
  if (!node || typeof node.type !== "string") return;
  yield node;
  for (const child of Object.values(node)) {
    if (Array.isArray(child)) for (const c of child) yield* nodes(c);
    else if (child && typeof child === "object") yield* nodes(child);
  }
}
const calls = (node) => [...nodes(node)].filter((n) => n.type === "CallExpression");
const isThisCall = (n, names) =>
  n.callee.type === "MemberExpression" && n.callee.object.type === "ThisExpression" && names.has(n.callee.property.name);

// `if (!this.treeSessions) return ...;` with no else.
const isGuard = (s) =>
  s?.type === "IfStatement" &&
  s.alternate === null &&
  s.test.type === "UnaryExpression" &&
  s.test.operator === "!" &&
  s.test.argument.type === "MemberExpression" &&
  s.test.argument.object.type === "ThisExpression" &&
  s.test.argument.property.name === "treeSessions" &&
  (s.consequent.type === "ReturnStatement" || (s.consequent.type === "BlockStatement" && s.consequent.body[0]?.type === "ReturnStatement"));

function guardProblems(source, frozen = FROZEN) {
  const ast = espree.parse(source, { ecmaVersion: "latest", sourceType: "module" });
  const problems = [];
  const decls = ast.body.map((n) => (n.type === "ExportDefaultDeclaration" ? n.declaration : n));
  const cls = decls.find((d) => d.type === "ClassDeclaration");
  const methods = cls ? cls.body.body.filter((m) => m.type === "MethodDefinition") : [];
  const fresh = new Set(methods.map((m) => m.key.name).filter((n) => !Object.hasOwn(frozen, n)));
  for (const m of methods.filter((x) => fresh.has(x.key.name)))
    if (!isGuard(m.value.body.body[0])) problems.push(`${m.key.name}: new method does not open with if (!this.treeSessions) return`);
  for (const m of methods.filter((x) => !fresh.has(x.key.name))) {
    const n = calls(m.value).filter((c) => !isThisCall(c, fresh)).length;
    const want = frozen[m.key.name] + (ALLOWED_EXTRA[m.key.name] ?? 0);
    if (n !== want) problems.push(`${m.key.name}: ${n} calls besides new methods, want ${want}`);
  }
  for (const name of Object.keys(frozen))
    if (name !== "(top level)" && !methods.some((m) => m.key.name === name)) problems.push(`${name}: upstream method missing`);
  const top = decls.filter((d) => d !== cls).reduce((s, d) => s + calls(d).length, 0);
  if (top !== frozen["(top level)"]) problems.push(`top level: ${top} calls, want ${frozen["(top level)"]}`);
  const timers = calls(ast).filter(
    (c) => c.callee.type === "MemberExpression" && c.callee.property.name === "every" && c.callee.object.property?.name === "timer",
  ).length;
  if (timers !== 2) problems.push(`${timers} timer.every calls, want 2`);
  return problems;
}

test("mods/cao-window-side/main.js: new code only in guarded new methods, upstream call counts kept, two timers", () => {
  assert.deepEqual(guardProblems(fs.readFileSync(path.join(repo, FILE), "utf8")), []);
});

test("mods/cao-window-side/main.js carries the change notice on line 1", () => {
  const first = fs.readFileSync(path.join(repo, FILE), "utf8").split("\n")[0];
  assert.match(first, /^\/\/ Changed by herdr-config from CAO v2\.6\.0 examples\/herdr-app-cao-window: with block prop treeSessions/);
});

// A small stand-in for the file: two upstream methods (init 3 calls, tick 1), two top-level calls.
const SAMPLE_FROZEN = { init: 3, tick: 1, "(top level)": 2 };
const sample = ({ init = "", tick = "this.syncLayout();", extra = "" } = {}) => `const k = Object.freeze({});
export default class S {
  init(_p, cx) { this.treeSessions = props()?.treeSessions === true; ${init} if (checking()) return; cx.timer.every(1, (cx) => this.tick(cx)); }
  tick(cx) { ${tick} run("x"); }
  syncLayout() { if (!this.treeSessions) return; run("layout.show", {}); }
  treeButtons(t, plus) {
    if (!this.treeSessions) return plus;
    return h().on_click(() => { this.syncLayout(); set(); this.syncLayout(); }).child(plus);
  }
  ${extra}
}
other.timer.every(5, f);`;

test("samples: one passing; a late guard, a direct run in tick, a third timer, a second new call in init all fail", () => {
  assert.deepEqual(guardProblems(sample(), SAMPLE_FROZEN), []);
  assert.deepEqual(
    guardProblems(sample({ extra: "clickStamp() { const a = 1; if (!this.treeSessions) return {}; return {at: a}; }" }), SAMPLE_FROZEN),
    ["clickStamp: new method does not open with if (!this.treeSessions) return"],
  );
  assert.deepEqual(guardProblems(sample({ tick: 'run("layout.show", {});' }), SAMPLE_FROZEN), [
    "tick: 2 calls besides new methods, want 1",
  ]);
  assert.deepEqual(
    guardProblems(sample({ extra: "pollFlows(cx2) { if (!this.treeSessions) return; cx2.timer.every(1, f); }" }), SAMPLE_FROZEN),
    ["3 timer.every calls, want 2"],
  );
  assert.deepEqual(guardProblems(sample({ init: "this.x = Date.now();" }), SAMPLE_FROZEN), ["init: 5 calls besides new methods, want 4"]);
});

// Q113 X: openRow (upstream, frozen 2: focusTerminal and this.selectSession) reaches the peek only through the new
// guarded method peekRow; a direct terminal.peek in openRow, or peekRow with its guard second, fails.
const PEEK_FROZEN = { ...SAMPLE_FROZEN, openRow: 2 };
const OPEN_ROW = "openRow(s) { const t = s.terms[0]; if (t && !this.peekRow(t)) focusTerminal(t.address); this.selectSession(s.name); }";
const PEEK_ROW =
  'peekRow(t) { if (!this.treeSessions) return false; const a = sessionClickAction(t.address, agents(), panes()); if (a.kind !== "peek") return false; run("terminal.peek", a.args); return true; }';

test("samples (Q113 X): openRow calling a guarded peekRow passes; a direct peek in openRow, a late peekRow guard fail", () => {
  assert.deepEqual(guardProblems(sample({ extra: `${OPEN_ROW}\n${PEEK_ROW}` }), PEEK_FROZEN), []);
  const direct =
    'openRow(s) { const t = s.terms[0]; if (t) run("terminal.peek", { terminal: t.address }); else focusTerminal(t.address); this.selectSession(s.name); }';
  assert.deepEqual(guardProblems(sample({ extra: direct }), PEEK_FROZEN), ["openRow: 3 calls besides new methods, want 2"]);
  const late = PEEK_ROW.replace("if (!this.treeSessions) return false; const a", "const a").replace(
    'if (a.kind !== "peek")',
    'if (!this.treeSessions) return false; if (a.kind !== "peek")',
  );
  assert.deepEqual(guardProblems(sample({ extra: `${OPEN_ROW}\n${late}` }), PEEK_FROZEN), [
    "peekRow: new method does not open with if (!this.treeSessions) return",
  ]);
});

test("samples: a guard with an else, a removed upstream method, a new top-level call fail", () => {
  const withElse = sample({ extra: "clickStamp() { if (!this.treeSessions) return {}; else return {}; }" });
  assert.deepEqual(guardProblems(withElse, SAMPLE_FROZEN), ["clickStamp: new method does not open with if (!this.treeSessions) return"]);
  assert.deepEqual(guardProblems(sample(), { ...SAMPLE_FROZEN, gone: 0 }), ["gone: upstream method missing"]);
  assert.deepEqual(guardProblems(`${sample()}\nf();`, SAMPLE_FROZEN), ["top level: 3 calls, want 2"]);
});

// ---------- U12 (R12.3, R12.4, NFR7.2, NFR7.3, NFR5.4): CAO failure states, treeSessions only ----------

// Each U12 method, and the upstream method that calls it (a this.<name>(...) call there).
const U12_CALLERS = {
  healthMs: "tick",
  stampHealth: "report",
  unreachableHead: "headParts",
  treeNote: "noticeLines",
  unreachableDim: "sessionsBody",
};
const methodsOf = (source) => {
  const ast = espree.parse(source, { ecmaVersion: "latest", sourceType: "module" });
  const cls = ast.body.map((n) => (n.type === "ExportDefaultDeclaration" ? n.declaration : n)).find((d) => d.type === "ClassDeclaration");
  return Object.fromEntries((cls ? cls.body.body : []).filter((m) => m.type === "MethodDefinition").map((m) => [m.key.name, m.value]));
};
const thisCalls = (node, name) => calls(node).filter((c) => isThisCall(c, new Set([name])));
const isStoreSet = (c) =>
  c.callee.type === "MemberExpression" && c.callee.property.name === "set" && c.callee.object.property?.name === "store";

// The U12 methods exist, open with the guard, and are called from their upstream method.
function u12MethodProblems(source) {
  const methods = methodsOf(source);
  const problems = [];
  for (const [name, caller] of Object.entries(U12_CALLERS)) {
    if (!methods[name]) problems.push(`${name}: missing`);
    else if (!isGuard(methods[name].body.body[0])) problems.push(`${name}: does not open with if (!this.treeSessions) return`);
    if (!methods[caller] || thisCalls(methods[caller], name).length === 0) problems.push(`${caller}: does not call this.${name}()`);
  }
  return problems;
}

// tick compares with this.healthMs(); no method but healthMs names HEALTH_MS.
function periodProblems(source) {
  const methods = methodsOf(source);
  const problems = [];
  const compares = [...nodes(methods.tick ?? {})].some(
    (n) =>
      n.type === "BinaryExpression" &&
      n.operator === ">=" &&
      n.right.type === "CallExpression" &&
      isThisCall(n.right, new Set(["healthMs"])),
  );
  if (!compares) problems.push("tick: no >= this.healthMs() comparison");
  for (const [name, fn] of Object.entries(methods))
    if (name !== "healthMs" && [...nodes(fn)].some((n) => n.type === "Identifier" && n.name === "HEALTH_MS"))
      problems.push(`${name}: names HEALTH_MS`);
  return problems;
}

// stampHealth holds the U12 methods' only store.set, of KEYS.cao; report returns right after a stamp, before its own write.
function writeProblems(source) {
  const methods = methodsOf(source);
  const problems = [];
  const sets = Object.keys(U12_CALLERS).flatMap((name) =>
    methods[name]
      ? calls(methods[name])
          .filter(isStoreSet)
          .map((c) => [name, c])
      : [],
  );
  const ok =
    sets.length === 1 &&
    sets[0][0] === "stampHealth" &&
    source.slice(sets[0][1].arguments[0]?.start, sets[0][1].arguments[0]?.end) === "KEYS.cao";
  if (!ok)
    problems.push(
      `U12 store.set calls: ${sets.map(([n, c]) => `${n}(${source.slice(c.arguments[0]?.start, c.arguments[0]?.end)})`).join(", ") || "none"}, want stampHealth(KEYS.cao)`,
    );
  const body = methods.report?.body.body ?? [];
  const stamp = body.findIndex(
    (s) =>
      s.type === "IfStatement" &&
      s.test.type === "CallExpression" &&
      isThisCall(s.test, new Set(["stampHealth"])) &&
      (s.consequent.type === "ReturnStatement" || s.consequent.body?.[0]?.type === "ReturnStatement"),
  );
  const write = body.findIndex((s) => calls(s).some(isStoreSet));
  if (stamp === -1 || write === -1 || stamp > write) problems.push("report: no if (this.stampHealth(...)) return; before its write");
  return problems;
}

const sessionsBodyText = (source) =>
  [...nodes(methodsOf(source).sessionsBody ?? {})].some((n) => n.type === "Literal" && n.value === "No CAO sessions");

test("mods/cao-window-side/main.js (U12): healthMs, stampHealth, unreachableHead, treeNote, unreachableDim are guarded and called", () => {
  assert.deepEqual(u12MethodProblems(fs.readFileSync(path.join(repo, FILE), "utf8")), []);
});

test("mods/cao-window-side/main.js (U12, NFR7.2): tick checks health every this.healthMs(); only healthMs names HEALTH_MS", () => {
  assert.deepEqual(periodProblems(fs.readFileSync(path.join(repo, FILE), "utf8")), []);
});

test("mods/cao-window-side/main.js (U12, NFR7.3): stampHealth holds the only new store.set (KEYS.cao); report returns after a stamp", () => {
  assert.deepEqual(writeProblems(fs.readFileSync(path.join(repo, FILE), "utf8")), []);
});

test("mods/cao-window-side/main.js (U12, FR12.4): sessionsBody still draws No CAO sessions", () => {
  assert.ok(sessionsBodyText(fs.readFileSync(path.join(repo, FILE), "utf8")));
});

test("samples (U12): one passing; a late guard, tick on HEALTH_MS, a second write, a write after report's own, no text all fail", () => {
  const cls = (over = {}) => {
    const m = {
      tick: "tick() { if (now - this.lastHealth >= this.healthMs()) this.fetchHealth(); }",
      report: "report(o) { const next = {}; if (this.stampHealth(o, next)) return; if (x) this.store.set(KEYS.cao, next); }",
      headParts: "headParts() { return this.unreachableHead({}); }",
      noticeLines: "noticeLines() { return this.treeNote(n); }",
      sessionsBody: 'sessionsBody() { return v().when(this.unreachableDim()).child("No CAO sessions"); }',
      healthMs: "healthMs() { if (!this.treeSessions) return HEALTH_MS; return TREE_HEALTH_MS; }",
      stampHealth: "stampHealth(o, next) { if (!this.treeSessions) return false; this.store.set(KEYS.cao, next); return true; }",
      unreachableHead: "unreachableHead(h) { if (!this.treeSessions) return h; return h; }",
      treeNote: "treeNote(n) { if (!this.treeSessions) return n; return null; }",
      unreachableDim: "unreachableDim() { if (!this.treeSessions) return false; return true; }",
      ...over,
    };
    return `export default class S { ${Object.values(m).join("\n")} }`;
  };
  for (const check of [u12MethodProblems, periodProblems, writeProblems]) assert.deepEqual(check(cls()), [], check.name);
  assert.ok(sessionsBodyText(cls()));
  assert.deepEqual(u12MethodProblems(cls({ treeNote: "treeNote(n) { const a = n; if (!this.treeSessions) return n; return a; }" })), [
    "treeNote: does not open with if (!this.treeSessions) return",
  ]);
  assert.deepEqual(u12MethodProblems(cls({ unreachableDim: "", sessionsBody: "sessionsBody() {}" })), [
    "unreachableDim: missing",
    "sessionsBody: does not call this.unreachableDim()",
  ]);
  assert.deepEqual(periodProblems(cls({ tick: "tick() { if (now - this.lastHealth >= HEALTH_MS) this.fetchHealth(); }" })), [
    "tick: no >= this.healthMs() comparison",
    "tick: names HEALTH_MS",
  ]);
  assert.deepEqual(writeProblems(cls({ treeNote: "treeNote(n) { if (!this.treeSessions) return n; this.store.set(KEYS.cao, {}); }" })), [
    "U12 store.set calls: stampHealth(KEYS.cao), treeNote(KEYS.cao), want stampHealth(KEYS.cao)",
  ]);
  assert.deepEqual(
    writeProblems(
      cls({ report: "report(o) { const next = {}; if (x) this.store.set(KEYS.cao, next); if (this.stampHealth(o, next)) return; }" }),
    ),
    ["report: no if (this.stampHealth(...)) return; before its write"],
  );
  assert.equal(sessionsBodyText(cls({ sessionsBody: 'sessionsBody() { return this.unreachableDim() && "none"; }' })), false);
});
