// r2 U5 part 2 (FR2, FR3, NFR3): a source scan of the two mods that take the new keys, since they import Herdr's host
// modules and node cannot load them. mods/cao-window-status (source and built) takes last-pane and to-focus from
// nextCommand(); mods/focus-status takes last-pane and back, and reads and clears shared focus.from in init. Both record
// the focus from render (recordFocus), with no new timer: the status mod keeps its one `*.timer.every`, focus-status has
// none. Reads source files; never runs them.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as espree from "espree";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => {
  const file = path.join(repo, rel);
  assert.ok(fs.existsSync(file), `${rel} is missing (run node scripts/build.mjs)`);
  return fs.readFileSync(file, "utf8");
};

function* nodes(node) {
  if (!node || typeof node.type !== "string") return;
  yield node;
  for (const child of Object.values(node)) {
    if (Array.isArray(child)) for (const c of child) yield* nodes(c);
    else if (child && typeof child === "object") yield* nodes(child);
  }
}

const isMember = (n, prop) => n?.type === "MemberExpression" && n.property?.name === prop;
const method = (ast, name) =>
  [...nodes(ast)].find((n) => n.type === "MethodDefinition" && n.key?.name === name && n.value?.type === "FunctionExpression");

// What the scan sees in one mod's source: the string literals, the timer.every and nextCommand() calls, and whether
// render calls this.recordFocus().
export function keyFacts(source) {
  const ast = espree.parse(source, { ecmaVersion: "latest", sourceType: "module" });
  const all = [...nodes(ast)];
  const calls = all.filter((n) => n.type === "CallExpression");
  const render = method(ast, "render");
  return {
    literals: new Set(all.filter((n) => n.type === "Literal" && typeof n.value === "string").map((n) => n.value)),
    timers: calls.filter((n) => isMember(n.callee, "every") && isMember(n.callee.object, "timer")).length,
    nextCommand: calls.some((n) => n.callee.type === "Identifier" && n.callee.name === "nextCommand"),
    recordsInRender:
      render !== undefined &&
      [...nodes(render)].some(
        (n) => n.type === "CallExpression" && isMember(n.callee, "recordFocus") && n.callee.object.type === "ThisExpression",
      ),
  };
}

test("keyFacts sees the commands, the timers and the render's record; a comment naming them counts for nothing", () => {
  const f = keyFacts(
    'class A { init(_p, cx) { cx.timer.every(1, f); cx.spawn(async () => { const c = await nextCommand(); if (c === "x") g(); }); } render() { this.recordFocus(); } }',
  );
  assert.deepEqual([f.literals.has("x"), f.timers, f.nextCommand, f.recordsInRender], [true, 1, true, true]);
  const none = keyFacts('// nextCommand() "x" cx.timer.every this.recordFocus()\nclass A { render() { other.recordFocus(); } }');
  assert.deepEqual([none.literals.has("x"), none.timers, none.nextCommand, none.recordsInRender], [false, 0, false, false]);
});

for (const rel of ["mods/cao-window-status/main.js", "dist/mods/cao-window-status/main.js"])
  test(`${rel} takes last-pane and to-focus, records the focus from render, and keeps its one timer`, () => {
    const f = keyFacts(read(rel));
    assert.ok(f.nextCommand, "reads nextCommand()");
    // the list's key is lib/tree.js LASTPANE_KEY (in the built file through the bundle)
    for (const c of ["last-pane", "to-focus", "focus.from", "pane.focus", "layout.switch", "focus"]) assert.ok(f.literals.has(c), c);
    assert.ok(f.recordsInRender, "render calls this.recordFocus()");
    assert.equal(f.timers, 1, "no new timer (NFR3)");
  });

test("mods/focus-status/main.js takes last-pane and back, reads and clears focus.from, records from render, no timer", () => {
  const source = read("mods/focus-status/main.js");
  const f = keyFacts(source);
  assert.ok(f.nextCommand, "reads nextCommand()");
  for (const c of ["last-pane", "back", "lastpane.list", "focus.from", "pane.focus", "layout.switch", "main"])
    assert.ok(f.literals.has(c), c);
  assert.ok(f.recordsInRender, "render calls this.recordFocus()");
  assert.equal(f.timers, 0, "no timer (NFR3)");
  assert.match(source, /setShared\("focus\.from", null\)/, "clears the record at once (FR2.3)");
});
