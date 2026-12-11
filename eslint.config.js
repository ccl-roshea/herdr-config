// ESLint for new code only: every ported file (upstream-manifest.json) keeps upstream's style and is ignored.
import fs from "node:fs";
import js from "@eslint/js";
import globals from "globals";

const manifest = JSON.parse(fs.readFileSync(new URL("./upstream-manifest.json", import.meta.url), "utf8"));

export const IGNORES = ["dist/**", "node_modules/**", "coverage/**", ".claude/**", "aidlc/**", ...manifest.files.map((f) => f.local)];

export default [
  { ignores: IGNORES },
  js.configs.recommended,
  {
    files: ["**/*.js", "**/*.mjs"],
    languageOptions: { ecmaVersion: "latest", sourceType: "module", globals: globals.node },
  },
];
