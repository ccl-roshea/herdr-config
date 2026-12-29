// U6 (NFR7.5): `cao` unchanged without the block prop treeSessions, checked on the source, since the mod imports Herdr's
// host modules and node cannot load it. mods/cao-window-side/main.js (ported) holds every U6 behaviour in new methods
// whose first statement is `if (!this.treeSessions) return ...;` (no else); each upstream method keeps its frozen
// number of calls, less its calls of a new method (init: one more, the props() of `this.treeSessions = ...`); the top
// level outside the class keeps its count; exactly one `*.timer.every` call (#72: the Agents timer is gone). #47: also `if (!this.listPolls) return`
// (listPolls = treeSessions or section "bar"), barView behind render's section "bar" dispatch, and the run mark RUN's two
// top-level calls, each only with its exact line. Reads the file; never runs it.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as espree from "espree";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FILE = "mods/cao-window-side/main.js";

// CallExpressions per method of CAO v2.6.0's file (sha256 a39edeb9... in upstream-manifest.json), closures included,
// counted before any U6 edit; "(top level)" is the module outside the class. #72: the "agents" section is removed (no
// layout runs it since #68), so its methods are gone from the table, the methods that branched on it count less, and
// one timer.every is left.
const FROZEN = Object.freeze({
  init: 12,
  model: 12,
  tick: 18,
  cfg: 0,
  fetchTerminal: 10,
  syncCache: 6,
  fetchHealth: 5,
  report: 4,
  watchSeen: 15,
  selectSession: 1,
  openRow: 2,
  newSession: 3,
  clearFilter: 1,
  openItem: 2,
  isFolded: 2,
  setFold: 7,
  onKey: 10,
  headParts: 4,
  headerView: 83,
  noticeLines: 13,
  badgeColours: 4,
  sessionsBody: 38,
  sessionLineView: 56,
  render: 28,
  "(top level)": 7,
});
// init's one allowed new call: props() in `this.treeSessions = props()?.treeSessions === true`.
const ALLOWED_EXTRA = { init: 1 };
// r2 U5: render's one overflow_y_scrollbar() may move into the new method rootScroll only when it keeps it without
// treeSessions (exactly these lines); otherwise render keeps all its calls.
const ROOT_SCROLL =
  "  rootScroll(root) {\n    if (!this.treeSessions) return root.overflow_y_scrollbar();\n    return root.overflow_hidden();\n";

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

// `if (!this.<flag>) return ...;` with no else; flag treeSessions, or (#47) listPolls.
const isGuard = (s, flags = ["treeSessions"]) =>
  s?.type === "IfStatement" &&
  s.alternate === null &&
  s.test.type === "UnaryExpression" &&
  s.test.operator === "!" &&
  s.test.argument.type === "MemberExpression" &&
  s.test.argument.object.type === "ThisExpression" &&
  flags.includes(s.test.argument.property.name) &&
  (s.consequent.type === "ReturnStatement" || (s.consequent.type === "BlockStatement" && s.consequent.body[0]?.type === "ReturnStatement"));

// #47: listPolls is true only in layout tree (treeSessions, or the bar's section), so a listPolls guard keeps `cao` as
// it was; barView runs only from render's `if (this.section === "bar") return this.barView(t)`, a section no `cao` block
// has; RUN (the bar's run mark) adds two top-level calls. Each allowance holds only with its exact line in the source.
const LIST_POLLS = 'this.listPolls = this.treeSessions || this.section === "bar";';
const BAR_DISPATCH = 'if (this.section === "bar") return this.barView(t);';
const RUN_MARK = "const RUN = `${Date.now()}-${Math.random()}`;";

function guardProblems(source, frozen = FROZEN) {
  const ast = espree.parse(source, { ecmaVersion: "latest", sourceType: "module" });
  const problems = [];
  const decls = ast.body.map((n) => (n.type === "ExportDefaultDeclaration" ? n.declaration : n));
  const cls = decls.find((d) => d.type === "ClassDeclaration");
  const methods = cls ? cls.body.body.filter((m) => m.type === "MethodDefinition") : [];
  const fresh = new Set(methods.map((m) => m.key.name).filter((n) => !Object.hasOwn(frozen, n)));
  const listPollsOk = source.includes(LIST_POLLS);
  const flags = listPollsOk ? ["treeSessions", "listPolls"] : ["treeSessions"];
  if (!listPollsOk && methods.some((m) => fresh.has(m.key.name) && isGuard(m.value.body.body[0], ["listPolls"])))
    problems.push('listPolls: init does not set it to this.treeSessions || this.section === "bar"');
  const barOnly = (name) => name === "barView" && source.includes(BAR_DISPATCH);
  for (const m of methods.filter((x) => fresh.has(x.key.name)))
    if (!isGuard(m.value.body.body[0], flags) && !barOnly(m.key.name) && !(isGuard(m.value.body.body[0], ["listPolls"]) && !listPollsOk))
      problems.push(`${m.key.name}: new method does not open with if (!this.treeSessions) return`);
  for (const m of methods.filter((x) => !fresh.has(x.key.name))) {
    const n = calls(m.value).filter((c) => !isThisCall(c, fresh)).length;
    const moved = m.key.name === "render" && source.includes(ROOT_SCROLL) ? -1 : 0;
    const want = frozen[m.key.name] + (ALLOWED_EXTRA[m.key.name] ?? 0) + moved;
    if (n !== want) problems.push(`${m.key.name}: ${n} calls besides new methods, want ${want}`);
  }
  for (const name of Object.keys(frozen))
    if (name !== "(top level)" && !methods.some((m) => m.key.name === name)) problems.push(`${name}: upstream method missing`);
  const top = decls.filter((d) => d !== cls).reduce((s, d) => s + calls(d).length, 0);
  const wantTop = frozen["(top level)"] + (source.includes(RUN_MARK) ? 2 : 0);
  if (top !== wantTop) problems.push(`top level: ${top} calls, want ${wantTop}`);
  const timers = calls(ast).filter(
    (c) => c.callee.type === "MemberExpression" && c.callee.property.name === "every" && c.callee.object.property?.name === "timer",
  ).length;
  if (timers !== 1) problems.push(`${timers} timer.every calls, want 1`);
  return problems;
}

test("mods/cao-window-side/main.js: new code only in guarded new methods, upstream call counts kept, one timer", () => {
  assert.deepEqual(guardProblems(fs.readFileSync(path.join(repo, FILE), "utf8")), []);
});

test("r2 U5: render may move its overflow_y_scrollbar() into rootScroll only when rootScroll keeps it without treeSessions", () => {
  const real = fs.readFileSync(path.join(repo, FILE), "utf8");
  assert.ok(real.includes(ROOT_SCROLL));
  const dropped = real.replace(ROOT_SCROLL, ROOT_SCROLL.replace("root.overflow_y_scrollbar()", "root"));
  assert.deepEqual(guardProblems(dropped), ["render: 27 calls besides new methods, want 28"]);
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
other.thing(5, f);`;

test("samples: one passing; a late guard, a direct run in tick, a second timer, a second new call in init all fail", () => {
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
    ["2 timer.every calls, want 1"],
  );
  assert.deepEqual(guardProblems(sample({ init: "this.x = Date.now();" }), SAMPLE_FROZEN), ["init: 5 calls besides new methods, want 4"]);
});

// #31: openRow is upstream's again (frozen 2: focusTerminal and this.selectSession); focusTerminal (lib/ui.js) peeks a
// terminal with no pane, so the mod has no peek of its own. A direct terminal.peek in openRow fails.
const OPEN_FROZEN = { ...SAMPLE_FROZEN, openRow: 2 };
const OPEN_ROW = "openRow(s) { const t = s.talkable[0] ?? s.terms[0]; if (t) focusTerminal(t.address); this.selectSession(s.name); }";

test("samples (#31): upstream's openRow passes; a direct peek in openRow fails", () => {
  assert.deepEqual(guardProblems(sample({ extra: OPEN_ROW }), OPEN_FROZEN), []);
  const direct =
    'openRow(s) { const t = s.terms[0]; if (t) run("terminal.peek", { terminal: t.address }); else focusTerminal(t.address); this.selectSession(s.name); }';
  assert.deepEqual(guardProblems(sample({ extra: direct }), OPEN_FROZEN), ["openRow: 3 calls besides new methods, want 2"]);
});

test("samples: a guard with an else, a removed upstream method, a new top-level call fail", () => {
  const withElse = sample({ extra: "clickStamp() { if (!this.treeSessions) return {}; else return {}; }" });
  assert.deepEqual(guardProblems(withElse, SAMPLE_FROZEN), ["clickStamp: new method does not open with if (!this.treeSessions) return"]);
  assert.deepEqual(guardProblems(sample(), { ...SAMPLE_FROZEN, gone: 0 }), ["gone: upstream method missing"]);
  assert.deepEqual(guardProblems(`${sample()}\nf();`, SAMPLE_FROZEN), ["top level: 3 calls, want 2"]);
});

// #47 (section "bar", layout tree's cao-tree-bar block only): a new method may open with `if (!this.listPolls) return`
// when init sets listPolls to exactly treeSessions or section "bar" (both false in every `cao` block); barView needs no
// guard when render sends section "bar" to it and returns; the top level may add the two calls of the run mark RUN.
const BAR_INIT = 'this.listPolls = this.treeSessions || this.section === "bar";';
const BAR_RENDER = 'render(cx) { const t = 1; if (this.section === "bar") return this.barView(t); return t; }';
const RUN_LINE = "const RUN = `${Date.now()}-${Math.random()}`;";
const BAR_FROZEN = { ...SAMPLE_FROZEN, render: 0 };
const barSample = ({ init = BAR_INIT, render = BAR_RENDER, top = RUN_LINE, extra = "" } = {}) =>
  `${top}\n${sample({ init, extra: `${render}\n  barView(t) { const b = h(); return b; }\n  pollFlows() { if (!this.listPolls) return; get(); }\n  ${extra}` })}`;

test("samples (#47): a listPolls guard, barView behind render's section dispatch and RUN pass; each without its condition fails", () => {
  assert.deepEqual(guardProblems(barSample(), BAR_FROZEN), []);
  assert.deepEqual(guardProblems(barSample({ init: "this.listPolls = true;" }), BAR_FROZEN), [
    'listPolls: init does not set it to this.treeSessions || this.section === "bar"',
  ]);
  assert.deepEqual(guardProblems(barSample({ render: "render(cx) { const t = 1; return this.barView(t); }" }), BAR_FROZEN), [
    "barView: new method does not open with if (!this.treeSessions) return",
  ]);
  assert.deepEqual(guardProblems(barSample({ top: "const RUN = Date.now();" }), BAR_FROZEN), ["top level: 3 calls, want 2"]);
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

// ---------- release 1: #51 (Sessions follows focus), #48 (the bar polls the open list) ----------

const isKeysSelection = (source, c) => source.slice(c.arguments[0]?.start, c.arguments[0]?.end) === "KEYS.selection";

// #51 (FR1.1, FR1.2, FR1.5, FR1.6): sessionLineView marks the row through this.highlightedSession(...); highlightedSession
// and followFocus exist and open with the treeSessions guard (layout cao keeps the stored selection); tick calls
// this.followFocus; neither new method selects a session or writes KEYS.selection.
function focusProblems(source) {
  const methods = methodsOf(source);
  const problems = [];
  const selected = [...nodes(methods.sessionLineView ?? {})].find((n) => n.type === "VariableDeclarator" && n.id.name === "selected");
  const init = selected?.init;
  if (!(
    init?.type === "BinaryExpression" &&
    init.operator === "===" &&
    init.left.type === "CallExpression" &&
    isThisCall(init.left, new Set(["highlightedSession"]))
  ))
    problems.push("sessionLineView: selected is not this.highlightedSession(...) === s.name");
  for (const name of ["highlightedSession", "followFocus"]) {
    if (!methods[name]) {
      problems.push(`${name}: missing`);
      continue;
    }
    if (!isGuard(methods[name].body.body[0])) problems.push(`${name}: does not open with if (!this.treeSessions) return`);
    if (thisCalls(methods[name], "selectSession").length > 0) problems.push(`${name}: calls this.selectSession`);
    if (calls(methods[name]).some((c) => isStoreSet(c) && isKeysSelection(source, c))) problems.push(`${name}: writes KEYS.selection`);
  }
  if (!methods.tick || thisCalls(methods.tick, "followFocus").length === 0) problems.push("tick: does not call this.followFocus()");
  return problems;
}

test("mods/cao-window-side/main.js (#51): the Sessions highlight follows focus through guarded new methods, never the selection", () => {
  assert.deepEqual(focusProblems(fs.readFileSync(path.join(repo, FILE), "utf8")), []);
});

// #48 (FR2.3, FR2.5): init's one Sessions timer also starts for the bar (no second timer); tick opens with
// `if (this.tickBar(cx)) return;`; tickBar opens with the listPolls guard; still exactly one timer.every (#72).
const BAR_TIMER = 'if (this.section === "sessions" || this.section === "bar") cx.timer.every(TICK_MS, (cx) => this.tick(cx));';
const TICK_BAR = "if (this.tickBar(cx)) return;";
function barPollProblems(source) {
  const methods = methodsOf(source);
  const problems = [];
  const initText = methods.init ? source.slice(methods.init.start, methods.init.end) : "";
  if (!initText.includes(BAR_TIMER)) problems.push(`init: no line ${BAR_TIMER}`);
  const first = methods.tick?.body.body[0];
  if (!first || source.slice(first.start, first.end) !== TICK_BAR) problems.push(`tick: does not open with ${TICK_BAR}`);
  if (!methods.tickBar) problems.push("tickBar: missing");
  else {
    if (!isGuard(methods.tickBar.body.body[0], ["listPolls"])) problems.push("tickBar: does not open with if (!this.listPolls) return");
    // Revision 1 (FR2.1, FR2.2): tickBar polls through barPollList and the existing pollers, with its own cx
    const inBar = calls(methods.tickBar);
    if (!inBar.some((c) => c.callee.type === "Identifier" && c.callee.name === "barPollList"))
      problems.push("tickBar: does not call barPollList(");
    for (const name of ["pollFlows", "pollWorkflows"])
      if (!inBar.some((c) => isThisCall(c, new Set([name])) && c.arguments[0]?.type === "Identifier" && c.arguments[0].name === "cx"))
        problems.push(`tickBar: does not call this.${name}(cx`);
  }
  const ast = espree.parse(source, { ecmaVersion: "latest", sourceType: "module" });
  const timers = calls(ast).filter(
    (c) => c.callee.type === "MemberExpression" && c.callee.property.name === "every" && c.callee.object.property?.name === "timer",
  );
  if (timers.length !== 1) problems.push(`${timers.length} timer.every calls, want 1`);
  return problems;
}

test("mods/cao-window-side/main.js (#48): the bar ticks on the Sessions timer line, tick hands it to guarded tickBar, one timer", () => {
  assert.deepEqual(barPollProblems(fs.readFileSync(path.join(repo, FILE), "utf8")), []);
});

// Revision 1 negative control: a copy of main.js whose tickBar lost each call fails, naming it; the rest of the file
// (barView's press calls the same pollers) is left as it is, so only tickBar's calls count.
test("samples (#48, revision 1): tickBar without barPollList(, this.pollFlows(cx or this.pollWorkflows(cx fails, naming each", () => {
  const source = fs.readFileSync(path.join(repo, FILE), "utf8");
  const bar = methodsOf(source).tickBar;
  const body = source.slice(bar.start, bar.end);
  const without = (from, to) => {
    assert.ok(body.includes(from), `tickBar holds ${from}`);
    return source.slice(0, bar.start) + body.replace(from, to) + source.slice(bar.end);
  };
  assert.deepEqual(barPollProblems(without("barPollList(", "Object.freeze(")), ["tickBar: does not call barPollList("]);
  assert.deepEqual(barPollProblems(without("this.pollFlows(cx, this.model());", "void 0;")), ["tickBar: does not call this.pollFlows(cx"]);
  assert.deepEqual(barPollProblems(without("this.pollWorkflows(cx, this.model());", "void 0;")), [
    "tickBar: does not call this.pollWorkflows(cx",
  ]);
  assert.deepEqual(barPollProblems(without("this.pollFlows(cx,", "this.pollFlows(null,")), ["tickBar: does not call this.pollFlows(cx"]);
});
