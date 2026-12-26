// The `moved files` check (FR11.1, gate R-03): every file moved from `cfg` is listed in moved-files.json with its
// `cfg` source and sha256; an unchanged one still has that sha256, a changed one names its reason (and, where the
// file takes comments, carries a notice line); no listed file is missing and no file under a moved path is unlisted.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MOVED_MODS, checkMoved, loadMoved, movedNotice } from "../lib/moved-check.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "moved-check-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const sha = (text) => createHash("sha256").update(text).digest("hex");
const COMMIT = "abc1234";
const SOURCE = { repository: "https://example.invalid/cfg", commit: COMMIT, path: "components/herdr" };

// A fixture repository: bin/tool unchanged, config/a.json changed (no comment), config/n.md changed with its notice.
function fixture(name) {
  const root = path.join(tmp, name);
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
  write("bin/tool", "#!/bin/bash\necho tool\n");
  write("config/a.json", '{"a": 2}\n');
  write("config/n.md", `<!-- ${movedNotice(COMMIT)}: reworded. -->\n# n\n`);
  write("other/free.txt", "not under a moved path\n");
  const manifest = {
    source: SOURCE,
    roots: ["bin/", "config/"],
    files: [
      { local: "bin/tool", cfg: "components/herdr/root/usr/bin/tool", sha256: sha("#!/bin/bash\necho tool\n") },
      { local: "config/a.json", cfg: "components/herdr/a.json", sha256: sha('{"a": 1}\n'), changed: "adds a key" },
      { local: "config/n.md", cfg: "components/herdr/n.md", sha256: sha("# n\n"), changed: "reworded" },
    ],
  };
  return { root, manifest, write };
}

test("a manifest that matches its files has no problems", () => {
  const { root, manifest } = fixture("ok");
  assert.deepEqual(checkMoved(root, manifest), []);
});

test("an unchanged file whose bytes differ from its cfg sha256 is a problem", () => {
  const { root, manifest, write } = fixture("drift");
  write("bin/tool", "#!/bin/bash\necho edited\n");
  assert.deepEqual(checkMoved(root, manifest), [
    "bin/tool: differs from cfg's components/herdr/root/usr/bin/tool at abc1234 and is not marked changed",
  ]);
});

test("a changed file with no reason is a problem", () => {
  const { root, manifest } = fixture("noreason");
  manifest.files[1].changed = " ";
  assert.deepEqual(checkMoved(root, manifest), ["config/a.json: marked changed with no reason"]);
});

test("a file marked changed that still equals its cfg source is a problem", () => {
  const { root, manifest } = fixture("notchanged");
  manifest.files[1].sha256 = sha(fs.readFileSync(path.join(root, manifest.files[1].local), "utf8"));
  assert.deepEqual(checkMoved(root, manifest), [
    `${manifest.files[1].local}: marked changed but equals cfg's ${manifest.files[1].cfg} at ${COMMIT}`,
  ]);
});

test("a changed file that takes comments needs the notice in its first lines; JSON takes none", () => {
  const { root, manifest, write } = fixture("nonotice");
  write("config/n.md", "# n\nreworded\n");
  assert.deepEqual(checkMoved(root, manifest), [`config/n.md: changed from cfg but has no notice "${movedNotice(COMMIT)}"`]);
});

test("a listed file that is missing is a problem", () => {
  const { root, manifest } = fixture("missing");
  fs.rmSync(path.join(root, "bin/tool"));
  assert.deepEqual(checkMoved(root, manifest), ["bin/tool: listed in moved-files.json but missing"]);
});

test("a file under a moved path that is not listed is a problem; Herdr's type files are not", () => {
  const { root, manifest, write } = fixture("unlisted");
  write("bin/extra", "x\n");
  write("config/sub/deep.json", "{}\n");
  write("config/jsconfig.json", "{}\n");
  write("config/gpui-kit.d.ts", "// types\n");
  assert.deepEqual(checkMoved(root, manifest), [
    "bin/extra: under a moved path but not in moved-files.json",
    "config/sub/deep.json: under a moved path but not in moved-files.json",
  ]);
});

test("a manifest of the wrong shape is refused with its file named", () => {
  const file = path.join(tmp, "bad.json");
  for (const bad of ["not json", "{}", JSON.stringify({ source: SOURCE, roots: [], files: [{ local: "x", sha256: "z" }] })]) {
    fs.writeFileSync(file, bad);
    assert.throws(() => loadMoved(file), new RegExp(`${file.replaceAll("/", "\\/")}: `));
  }
});

test("this repository's moved-files.json passes and lists the move: five mods, the layout, config, commands, plugin, tests", () => {
  const manifest = loadMoved(path.join(repo, "moved-files.json"));
  assert.deepEqual(checkMoved(repo, manifest), []);
  assert.equal(manifest.source.commit, "f402c08");
  const locals = manifest.files.map((f) => f.local);
  for (const m of MOVED_MODS) for (const f of ["main.js", "mod.json"]) assert.ok(locals.includes(`mods/${m}/${f}`), `mods/${m}/${f}`);
  for (const f of [
    "layouts/focus.json",
    "config/keys.json",
    "config/programs.json",
    "config/AGENTS.local.md",
    "bin/handoff",
    "bin/teardown",
    "bin/herdr-recover",
    "claude-marketplace/.claude-plugin/marketplace.json",
    "claude-marketplace/plugins/herdr-recover/.claude-plugin/plugin.json",
    "claude-marketplace/plugins/herdr-recover/session-label",
    "test/cfg/handoff",
    "test/cfg/teardown",
    "test/cfg/recover",
    "test/cfg/record",
    "test/cfg/hc.stub",
  ])
    assert.ok(locals.includes(f), f);
  assert.ok(!locals.some((f) => f.endsWith("settings.json")), "settings.json stays in cfg");
  assert.deepEqual(
    manifest.files
      .filter((f) => f.changed)
      .map((f) => f.local)
      .sort(),
    [
      "claude-marketplace/.claude-plugin/marketplace.json",
      "config/AGENTS.local.md",
      "config/keys.json",
      "mods/focus-status/main.js",
      "test/cfg/record",
    ],
  );
});

test("keys.json is cfg's plus the ctrl-shift-a swap main -> tree -> main (r2 U2 D10); ctrl-shift-m main -> focus unchanged", () => {
  const keys = JSON.parse(fs.readFileSync(path.join(repo, "config/keys.json"), "utf8"));
  assert.equal(keys["layout:main"]["ctrl-shift-a"], "layout.switch:tree");
  assert.equal(keys["layout:tree"]["ctrl-shift-a"], "layout.switch:main");
  assert.equal(keys["layout:cao"]["ctrl-shift-a"], "layout.switch:main");
  assert.equal(keys["layout:main"]["ctrl-shift-m"], "layout.switch:focus");
  assert.deepEqual(Object.keys(keys), ["global", "terminal", "layout:focus", "layout:main", "layout:cao", "layout:tree"]);
});

test("keys.json (r2 U5, #61, #62): ctrl-shift-m tree -> focus and back, Alt + backtick last pane in tree, focus and cao", () => {
  const keys = JSON.parse(fs.readFileSync(path.join(repo, "config/keys.json"), "utf8"));
  // the spelling a real key press proved (2026-12-26): alt-backquote and alt-grave reach the terminal as text
  const LAST = "alt-`";
  assert.deepEqual(keys["layout:focus"], { "ctrl-shift-m": "focus-status.back", [LAST]: "focus-status.last-pane" });
  assert.equal(keys["layout:tree"]["ctrl-shift-m"], "cao-window-status.to-focus");
  assert.equal(keys["layout:tree"][LAST], "cao-window-status.last-pane");
  assert.equal(keys["layout:cao"][LAST], "cao-window-status.last-pane");
  for (const s of ["global", "terminal", "layout:main"]) assert.equal(keys[s][LAST], undefined, `${LAST} unbound in ${s}`);
  for (const bad of ["alt-backquote", "alt-grave"])
    for (const s of Object.keys(keys)) assert.equal(keys[s][bad], undefined, `${bad} in ${s}`);
});

test("keys.json (r2 U2 D1, D2, D9; r2 U5 FR4.1): S/H/U in tree and cao, alt-n/alt-p over top-level agents in tree, alt-shift-n/p gone", () => {
  const keys = JSON.parse(fs.readFileSync(path.join(repo, "config/keys.json"), "utf8"));
  assert.deepEqual(keys["layout:tree"], {
    "ctrl-shift-a": "layout.switch:main",
    "ctrl-shift-s": "cao-window-side.new",
    "ctrl-shift-h": "cao-window-side.schedules",
    "ctrl-shift-u": "cao-window-side.workflows",
    "alt-n": "cao-window-side.next-top",
    "alt-p": "cao-window-side.prev-top",
    "ctrl-shift-m": "cao-window-status.to-focus",
    "alt-`": "cao-window-status.last-pane",
  });
  assert.deepEqual(keys["layout:cao"], {
    "ctrl-shift-a": "layout.switch:main",
    "ctrl-shift-s": "cao-window-tabs.new",
    "ctrl-shift-h": "cao-window-tabs.schedules",
    "ctrl-shift-u": "cao-window-tabs.workflows",
    "alt-`": "cao-window-status.last-pane",
  });
  assert.equal(keys.global["alt-n"], "agent.next");
  assert.equal(keys.global["alt-p"], "agent.prev");
  for (const k of ["ctrl-shift-s", "ctrl-shift-h", "ctrl-shift-u", "alt-shift-n", "alt-shift-p"])
    for (const s of ["global", "terminal", "layout:main", "layout:focus"]) assert.equal(keys[s][k], undefined, `${k} unbound in ${s}`);
  for (const s of Object.keys(keys)) assert.equal(keys[s]["ctrl-shift-y"], undefined, `no ctrl-shift-y in ${s}`);
});
