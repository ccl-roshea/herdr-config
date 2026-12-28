// The `release docs` check (NFR5.1, NFR6.1, contract C7): the checklist template has boxes and fits one screen,
// every record is named vX.Y.Z.md, the README install table equals C1's v0.1.0 paths and the built dist/ file
// list, and the three files keep the word rule. Plus: nothing in the suite or the release starts `npm run window`.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildMods } from "../build.mjs";
import { CHECKS } from "../checks.mjs";
import { C1_V0_1_0, C1_V0_2_0, C1_V0_3_0, installProblems, installRows, releaseDocsProblems, wordProblems } from "../lib/release/docs.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hc-docs-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// A copy of the repository's sources and docs, built: what `npm test` sees after its build check.
function builtCopy(name) {
  const root = path.join(tmp, name);
  for (const rel of ["lib", "mods", "layouts", "config", "bin", "claude-marketplace", "docs", "scripts/bundle.sh", "README.md"])
    fs.cpSync(path.join(repo, rel), path.join(root, rel), { recursive: true });
  buildMods(root);
  return root;
}

let shared;
const copy = () => (shared ??= builtCopy("ok"));
const edit = (root, rel, f) => fs.writeFileSync(path.join(root, rel), f(fs.readFileSync(path.join(root, rel), "utf8")));

test("this repository's checklist template, records, README table and step file pass", () => {
  assert.deepEqual(releaseDocsProblems(copy()), []);
});

// #68: the layout cao and the mod cao-window-tabs are gone; cao-window-side carries their two icons.
test("C1's v0.1.0 rows are the three CAO mods and no layout, linked under ~/.config/herdr-app/", () => {
  assert.deepEqual(
    C1_V0_1_0.map((r) => r.src),
    ["dist/mods/cao-window-side/", "dist/mods/cao-window-status/", "dist/mods/cao-window-panel/"],
  );
  assert.deepEqual(
    C1_V0_1_0.map((r) => `~/.config/herdr-app/${r.target}`),
    [
      "~/.config/herdr-app/mods/cao-window-side/",
      "~/.config/herdr-app/mods/cao-window-status/",
      "~/.config/herdr-app/mods/cao-window-panel/",
    ],
  );
  assert.deepEqual(C1_V0_1_0[0].files, [
    "main.js",
    "mod.json",
    "crown.svg",
    "pin-filled.svg",
    "pin-tilted.svg",
    "flows.svg",
    "workflows.svg",
  ]);
});

test("C1's v0.2.0 rows are the moved mods, the Focus layout, the config files, the commands and the marketplace", () => {
  assert.deepEqual(
    C1_V0_2_0.map((r) => [r.src, r.target]),
    [
      ["mods/focus-status/", "mods/focus-status/"],
      ["mods/files-key/", "mods/files-key/"],
      ["mods/changes-key/", "mods/changes-key/"],
      ["mods/worktree-key/", "mods/worktree-key/"],
      ["mods/teardown-key/", "mods/teardown-key/"],
      ["layouts/focus.json", "layouts/focus.json"],
      ["config/keys.json", "keys.json"],
      ["config/programs.json", "programs.json"],
      ["config/AGENTS.local.md", "AGENTS.local.md"],
      ["bin/handoff", "/usr/bin/handoff"],
      ["bin/teardown", "/usr/bin/teardown"],
      ["bin/herdr-recover", "/usr/bin/herdr-recover"],
      ["claude-marketplace/", null],
    ],
  );
  assert.deepEqual(C1_V0_2_0.at(-1).files, [
    ".claude-plugin/marketplace.json",
    "plugins/herdr-recover/.claude-plugin/plugin.json",
    "plugins/herdr-recover/session-label",
  ]);
  assert.ok(![...C1_V0_1_0, ...C1_V0_2_0].some((r) => r.src.includes("settings.json")), "settings.json is never shipped");
});

test("C1's v0.3.0 rows are the built tree mod and layout tree (contract CT1, additive)", () => {
  assert.deepEqual(
    C1_V0_3_0.map((r) => [r.src, r.files, r.target]),
    [
      ["dist/mods/tree-side/", ["main.js", "mod.json"], "mods/tree-side/"],
      ["layouts/tree.json", ["tree.json"], "layouts/tree.json"],
    ],
  );
});

test("a README without the v0.3.0 rows fails the docs check, naming each missing path", () => {
  const root = builtCopy("no-v030");
  edit(root, "README.md", (t) => t.replace(/^\| `dist\/mods\/tree-side\/`.*\n/m, "").replace(/^\| `layouts\/tree\.json`.*\n/m, ""));
  const got = releaseDocsProblems(root);
  assert.ok(got.includes("README install table: no row for dist/mods/tree-side/"), got.join(" | "));
  assert.ok(got.includes("README install table: no row for layouts/tree.json"), got.join(" | "));
  assert.deepEqual(
    installProblems(root, fs.readFileSync(path.join(root, "README.md"), "utf8"), "v0.2.0"),
    [],
    "a v0.2.0 build never sees them",
  );
});

test("a v0.1.0 build compares only the v0.1.0 rows: the v0.2.0 rows and files never fail it", () => {
  const root = builtCopy("v010");
  fs.rmSync(path.join(root, "bin"), { recursive: true });
  edit(root, "README.md", (t) => t.replace(/^\| `config\/keys\.json`.*\n/m, ""));
  assert.deepEqual(installProblems(root, fs.readFileSync(path.join(root, "README.md"), "utf8"), "v0.1.0"), []);
  assert.ok(releaseDocsProblems(root).some((p) => /bin\/handoff is missing/.test(p)));
});

test("the README rows are read from the Install layout table, rows of a later version left out", () => {
  const readme = [
    "### Install layout",
    "",
    "| Path in the tarball | Files | Where `cfg` links it | From |",
    "|---|---|---|---|",
    "| `dist/mods/m/` | `main.js`, `mod.json` | `~/.config/herdr-app/mods/m/` | v0.1.0 |",
    "| `layouts/focus.json` | `focus.json` | `~/.config/herdr-app/layouts/focus.json` | v0.2.0 |",
  ].join("\n");
  assert.deepEqual(installRows(readme, "v0.1.0"), [
    { src: "dist/mods/m/", files: ["main.js", "mod.json"], target: "~/.config/herdr-app/mods/m/" },
  ]);
  assert.equal(installRows(readme, "v0.2.0").length, 2);
  assert.deepEqual(installRows("# no table\n", "v0.1.0"), []);
});

test("each broken part is a problem of its own", () => {
  const rows = [
    ["template without boxes", "docs/release/checklist.md", (t) => t.replaceAll("- [ ]", "-"), /has no boxes/],
    ["template too long", "docs/release/checklist.md", (t) => t + "\n".repeat(40), /lines: more than one screen \(40\)/],
    [
      "a README row missing",
      "README.md",
      (t) => t.replace(/^\| `dist\/mods\/cao-window-side\/`.*\n/m, ""),
      /README install table: no row for dist\/mods\/cao-window-side\//,
    ],
    [
      "a wrong target",
      "README.md",
      (t) => t.replace("mods/cao-window-panel/` | v0", "mods/panel/` | v0"),
      /dist\/mods\/cao-window-panel\/ links to/,
    ],
    [
      "a file not built",
      "README.md",
      (t) =>
        t.replace(
          "`main.js`, `mod.json` | `~/.config/herdr-app/mods/cao-window-status/",
          "`main.js` | `~/.config/herdr-app/mods/cao-window-status/",
        ),
      /cao-window-status\/ lists main\.js, the build makes main\.js, mod\.json/,
    ],
    [
      "a v0.2.0 row missing",
      "README.md",
      (t) => t.replace(/^\| `bin\/teardown`.*\n/m, ""),
      /README install table: no row for bin\/teardown/,
    ],
    [
      "a command linked elsewhere",
      "README.md",
      (t) => t.replace("`/usr/bin/handoff`", "`/usr/local/bin/handoff`"),
      /bin\/handoff links to/,
    ],
    [
      "a marketplace file not listed",
      "README.md",
      (t) => t.replace(", `plugins/herdr-recover/session-label`", ""),
      /README install table: claude-marketplace\/ lists .* the tree has .*session-label/,
    ],
    [
      "settings.json in the table",
      "README.md",
      (t) =>
        t.replace(
          /^(\| `config\/keys\.json`.*\n)/m,
          "$1| `config/settings.json` | `settings.json` | `~/.config/herdr-app/settings.json` | v0.2.0 |\n",
        ),
      /README install table: config\/settings\.json is not in C1/,
    ],
    [
      "a bare session in the step file",
      "docs/release/README.md",
      (t) => `${t}\nOpen a session.\n`,
      /docs\/release\/README\.md line \d+: "session" without CAO or CC/,
    ],
    [
      "flows in the checklist",
      "docs/release/checklist.md",
      (t) => `${t}\nThe flows list.\n`,
      /docs\/release\/checklist\.md line \d+: "flows": say Schedules/,
    ],
  ];
  for (const [what, rel, change, want] of rows) {
    const root = builtCopy(what.replaceAll(" ", "-"));
    edit(root, rel, change);
    const got = releaseDocsProblems(root);
    assert.ok(
      got.some((p) => want.test(p)),
      `${what}: ${got.join(" | ")}`,
    );
  }
});

test("a record not named vX.Y.Z.md is a problem; a well-named one is not", () => {
  const root = copy();
  const dir = path.join(root, "docs/release/checklists");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "v0.1.0.md"), "x");
  assert.deepEqual(releaseDocsProblems(root), []);
  fs.writeFileSync(path.join(dir, "0.1.0.md"), "x");
  assert.deepEqual(releaseDocsProblems(root), ["docs/release/checklists/0.1.0.md is not named vX.Y.Z.md"]);
  fs.rmSync(dir, { recursive: true });
});

test("the word rule: CAO session, CC session and the Session name label pass; code spans and fences are skipped", () => {
  const ok = "A CAO session, CC sessions, Session name, `session` and `/flows`, workflows.\n```\nsession flows\n```\n";
  assert.deepEqual(wordProblems(ok, "f.md"), []);
  assert.deepEqual(wordProblems("one session\nA Flow\n", "f.md"), [
    'f.md line 1: "session" without CAO or CC (GLOSSARY.md)',
    'f.md line 2: "Flow": say Schedules for CAO\'s flows',
  ]);
});

test("the registry runs release docs after layout and before lint", () => {
  const names = CHECKS.map((c) => c.name);
  assert.equal(names.indexOf("release docs"), names.indexOf("layout") + 1);
  assert.equal(CHECKS.find((c) => c.name === "release docs").needs, undefined);
});

test("nothing in the suite or the release imports or starts the checklist window", () => {
  const files = [
    "scripts/check.mjs",
    "scripts/checks.mjs",
    "scripts/release.mjs",
    ...fs.readdirSync(path.join(repo, "scripts/lib/release")).map((f) => `scripts/lib/release/${f}`),
  ];
  for (const f of files) assert.doesNotMatch(fs.readFileSync(path.join(repo, f), "utf8"), /window\.mjs|run window/, f);
  const pkg = JSON.parse(fs.readFileSync(path.join(repo, "package.json"), "utf8"));
  assert.equal(pkg.scripts.test, "node scripts/check.mjs");
  assert.equal(pkg.scripts.release, "node scripts/release.mjs");
  assert.equal(pkg.scripts.window, "node scripts/window.mjs");
});
