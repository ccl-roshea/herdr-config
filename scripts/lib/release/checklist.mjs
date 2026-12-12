// The form checklist record (NFR3.4, FR10.2): the operator ticks a copy of docs/release/checklist.md at
// docs/release/checklists/<version>.md. A box is a list line "- [ ]" or "- [x]" at any indent.
import fs from "node:fs";
import path from "node:path";

export const TEMPLATE_PATH = "docs/release/checklist.md";
export const RECORDS_DIR = "docs/release/checklists";
export const RECORD_NAME = /^v\d+\.\d+\.\d+\.md$/;
export const recordPath = (version) => `${RECORDS_DIR}/${version}.md`;

const BOX = /^\s*- \[([ xX])\](\s|$)/;

export function countBoxes(text) {
  const marks = text
    .split("\n")
    .map((l) => l.match(BOX)?.[1])
    .filter(Boolean);
  return { ticked: marks.filter((m) => m !== " ").length, unticked: marks.filter((m) => m === " ").length };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "es"}`;

// template: the template's text; record: the record's text or null; names: the file names in RECORDS_DIR.
export function checklistProblems(version, { template, record, names }) {
  const problems = names.filter((n) => !RECORD_NAME.test(n)).map((n) => `${RECORDS_DIR}/${n} is not named vX.Y.Z.md`);
  const want = countBoxes(template);
  const total = want.ticked + want.unticked;
  if (total === 0) problems.push(`the template ${TEMPLATE_PATH} has no boxes`);
  const file = recordPath(version);
  if (record == null) return [...problems, `no checklist record at ${file}: run the checklist and commit its ticked copy there`];
  const got = countBoxes(record);
  if (got.unticked > 0) problems.push(`${file} has ${plural(got.unticked, "unticked box")}`);
  if (got.ticked + got.unticked < total)
    problems.push(`${file} has ${got.ticked + got.unticked} boxes, fewer than the template's ${total}`);
  if (!record.includes(version)) problems.push(`${file} does not name ${version}: was it copied from another release?`);
  return problems;
}

const readOrNull = (file) => {
  try {
    return fs.readFileSync(file, "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
};

export function readChecklist(root, version) {
  const dir = path.join(root, RECORDS_DIR);
  return {
    template: fs.readFileSync(path.join(root, TEMPLATE_PATH), "utf8"),
    record: readOrNull(path.join(root, recordPath(version))),
    names: fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [],
  };
}
