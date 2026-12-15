// ESLint for new code only: every ported file (upstream-manifest.json) keeps upstream's style and is ignored, and so
// does every file moved from cfg (moved-files.json).
import fs from "node:fs";
import js from "@eslint/js";
import globals from "globals";

const locals = (name) => JSON.parse(fs.readFileSync(new URL(`./${name}`, import.meta.url), "utf8")).files.map((f) => f.local);

export const IGNORES = [
  "dist/**",
  "node_modules/**",
  "coverage/**",
  ".claude/**",
  "aidlc/**",
  ...locals("upstream-manifest.json"),
  ...locals("moved-files.json"),
];

export default [
  { ignores: IGNORES },
  js.configs.recommended,
  {
    files: ["**/*.js", "**/*.mjs"],
    languageOptions: { ecmaVersion: "latest", sourceType: "module", globals: globals.node },
  },
];
