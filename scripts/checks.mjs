// The check registry (contract C6): one ordered list of {name, needs?, run}. run() resolves to
// {status: "pass" | "fail" | "skip", detail}. Later Units append their checks here.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BUILD_MODS, buildMods } from "./build.mjs";
import { checkBundle } from "./lib/bundle-check.mjs";
import { runHerdrCheck } from "./lib/herdr-check.mjs";
import { checkLayouts } from "./lib/layout-check.mjs";
import { loadManifest, portedPaths } from "./lib/manifest.mjs";
import { MOVED_MODS, checkMoved, loadMoved } from "./lib/moved-check.mjs";
import { runCfgTests } from "./lib/moved-tests.mjs";
import { checkNotices } from "./lib/notice.mjs";
import { releaseDocsProblems } from "./lib/release/docs.mjs";
import { buildVpointer } from "./smoke/vpointer.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ported = () => portedPaths(loadManifest(path.join(ROOT, "upstream-manifest.json")));
const result = (problems, ok = "") => (problems.length ? { status: "fail", detail: problems.join("\n") } : { status: "pass", detail: ok });
// Several sub-results (one per file or tool) as one: a fail when any failed, carrying their details.
const merge = (results, ok) =>
  result(
    results.filter((r) => r.status === "fail").map((r) => r.detail),
    ok,
  );

// New, non-ported code: every .js/.mjs under scripts/ and every lib/*.js not in the manifest. withTests=false leaves
// out scripts/test/.
export function newCodeFiles(root, portedList, { withTests = true } = {}) {
  const scripts = fs
    .readdirSync(path.join(root, "scripts"), { recursive: true })
    .map((f) => `scripts/${f.split(path.sep).join("/")}`)
    .filter((f) => /\.m?js$/.test(f) && (withTests || !f.startsWith("scripts/test/")));
  const lib = fs
    .readdirSync(path.join(root, "lib"))
    .filter((f) => f.endsWith(".js"))
    .map((f) => `lib/${f}`);
  return [...scripts, ...lib].filter((f) => !portedList.includes(f)).sort();
}

// The new-code test files, listed one by one: Node 24 takes a directory argument to `node --test` as a file.
export function testFiles(root) {
  return fs
    .readdirSync(path.join(root, "scripts", "test"))
    .filter((f) => f.endsWith(".test.mjs"))
    .sort()
    .map((f) => `scripts/test/${f}`);
}

// Runs node with args from the repository root; a non-zero exit is a fail carrying the last lines of output.
function node(args, label) {
  const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.error) return { status: "fail", detail: `${label}: ${r.error.message}` };
  if (r.status === 0) return { status: "pass", detail: label };
  const out = `${r.stdout}${r.stderr}`.trim().split("\n").slice(-40).join("\n");
  return { status: "fail", detail: `${label} exited ${r.status}\n${out}` };
}

const bin = (pkg, file) => path.join(ROOT, "node_modules", pkg, file);

// The mod check's folders: the built CAO mods, then the mods moved from cfg, which ship from source.
export const MOD_CHECK_TARGETS = [
  ...BUILD_MODS.map((mod) => ({ mod, from: "dist/mods" })),
  ...MOVED_MODS.map((mod) => ({ mod, from: "mods" })),
];

export const CHECKS = [
  {
    name: "build",
    run: async () => (buildMods(ROOT), { status: "pass", detail: BUILD_MODS.join(", ") }),
  },
  {
    name: "ported tests",
    run: async () => {
      const files = fs
        .readdirSync(path.join(ROOT, "lib"))
        .filter((f) => f.endsWith(".test.mjs"))
        .sort();
      return merge(
        files.map((f) => node([`lib/${f}`], `lib/${f}`)),
        `${files.length} files`,
      );
    },
  },
  {
    name: "notice",
    run: async () => result(checkNotices(ROOT, loadManifest(path.join(ROOT, "upstream-manifest.json")))),
  },
  {
    name: "moved files",
    run: async () => result(checkMoved(ROOT, loadMoved(path.join(ROOT, "moved-files.json")))),
  },
  {
    name: "bundle",
    run: async () =>
      result(
        BUILD_MODS.flatMap((m) => {
          const rel = `dist/mods/${m}/main.js`;
          return checkBundle(fs.readFileSync(path.join(ROOT, rel), "utf8"), rel);
        }),
      ),
  },
  {
    name: "layout",
    run: async () => result(checkLayouts(ROOT, ported())),
  },
  {
    name: "release docs",
    run: async () => result(releaseDocsProblems(ROOT)),
  },
  {
    name: "lint",
    run: async () => {
      const files = ["eslint.config.js", ...newCodeFiles(ROOT, ported())];
      const prettier = node([bin("prettier", "bin/prettier.cjs"), "--check", ...files], "prettier");
      const eslint = node([bin("eslint", "bin/eslint.js"), "--max-warnings=0", ...files], "eslint");
      return merge([prettier, eslint], `${files.length} files`);
    },
  },
  {
    name: "unit tests and coverage",
    run: async () =>
      node(
        [
          "--test",
          "--experimental-test-coverage",
          ...newCodeFiles(ROOT, ported(), { withTests: false }).map((f) => `--test-coverage-include=${f}`),
          "--test-coverage-lines=80",
          ...testFiles(ROOT),
        ],
        "node --test",
      ),
  },
  {
    name: "cfg command tests",
    needs: ["bash", "git", "jq"],
    run: async () => runCfgTests(ROOT),
  },
  {
    name: "mod check",
    needs: ["herdr-app"],
    run: async () => {
      const results = [];
      for (const { mod, from } of MOD_CHECK_TARGETS) results.push(await runHerdrCheck(ROOT, mod, { from }));
      return merge(results, MOD_CHECK_TARGETS.map((t) => t.mod).join(", "));
    },
  },
  {
    // The window smoke test (scripts/smoke/run.mjs): a second, isolated Herdr on a hidden headless sway. The check
    // run first builds the pointer helper (scripts/smoke/vpointer.mjs) with an env of PATH alone (the operator's
    // PATH, so cc and wayland-scanner are found; no display or session variables). Its case
    // lines and the screenshot folder print as it runs. HERDR_SMOKE_SKIP=1 skips it with a printed line.
    name: "smoke test",
    needs: ["herdr-app", "hc", "sway", "swaymsg", "wtype", "cc", "wayland-scanner", "pkg-config", "curl"],
    run: async () => {
      if (process.env.HERDR_SMOKE_SKIP === "1") return { status: "skip", detail: "HERDR_SMOKE_SKIP=1" };
      buildVpointer({ runTool: (cmd, args) => spawnSync(cmd, args, { cwd: ROOT, encoding: "utf8", env: { PATH: process.env.PATH } }) });
      const r = spawnSync(process.execPath, ["scripts/smoke/run.mjs"], { cwd: ROOT, stdio: "inherit" });
      if (r.error) return { status: "fail", detail: `smoke test: ${r.error.message}` };
      return r.status === 0 ? { status: "pass", detail: "smoke test" } : { status: "fail", detail: `smoke test exited ${r.status}` };
    },
  },
];
