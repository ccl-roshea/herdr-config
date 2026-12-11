// The status mod never sets the window title (FR5.7, AC1.2.2): the main window's title stays the operator's.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as espree from "espree";
import { NOTICE_PREFIX } from "../lib/notice.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SOURCE = "mods/cao-window-status/main.js";
const BUILT = "dist/mods/cao-window-status/main.js";

function walk(node, visit) {
  if (!node || typeof node.type !== "string") return;
  visit(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) for (const child of value) walk(child, visit);
    else if (value && typeof value === "object") walk(value, visit);
  }
}

// One line per import of setWindowTitle or WINDOW_TITLE and per call of setWindowTitle.
function titleUses(source) {
  const found = [];
  walk(espree.parse(source, { ecmaVersion: "latest", sourceType: "module", loc: true }), (node) => {
    if (node.type === "ImportSpecifier" && ["setWindowTitle", "WINDOW_TITLE"].includes(node.imported.name)) {
      found.push(`${node.loc.start.line}: imports ${node.imported.name}`);
    }
    if (node.type === "CallExpression" && node.callee.type === "Identifier" && node.callee.name === "setWindowTitle") {
      found.push(`${node.loc.start.line}: calls setWindowTitle`);
    }
  });
  return found;
}

const read = (rel) => {
  const file = path.join(repo, rel);
  assert.ok(fs.existsSync(file), `${rel} is missing (run node scripts/build.mjs)`);
  return fs.readFileSync(file, "utf8");
};

test("the finder sees upstream's title import and call, and not a comment naming them", () => {
  const upstream = 'import { setWindowTitle } from "herdr";\nimport { WINDOW_TITLE } from "./shell.js";\nsetWindowTitle(WINDOW_TITLE);\n';
  assert.deepEqual(titleUses(upstream), ["1: imports setWindowTitle", "2: imports WINDOW_TITLE", "3: calls setWindowTitle"]);
  assert.deepEqual(titleUses("// no setWindowTitle(WINDOW_TITLE) here\nconst t = 1;\n"), []);
});

test("the status mod's source neither imports nor calls the window title", () => {
  assert.deepEqual(titleUses(read(SOURCE)), []);
});

test("the built status mod neither imports nor calls the window title", () => {
  assert.deepEqual(titleUses(read(BUILT)), []);
});

test("the changed status mod carries the change notice on its first line", () => {
  assert.ok(read(SOURCE).split("\n", 1)[0].includes(NOTICE_PREFIX), `line 1 of ${SOURCE} holds "${NOTICE_PREFIX}"`);
});
