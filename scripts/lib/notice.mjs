// Notice check: every ported file is either byte-identical to upstream or carries the change notice
// (Apache-2.0 section 4(b)). JSON has no comments, so a changed JSON file carries it in a sibling <file>.notice.
import fs from "node:fs";
import path from "node:path";
import { hashFile } from "./manifest.mjs";

export const NOTICE_PREFIX = "Changed by herdr-config from CAO v2.6.0";
const NOTICE_LINES = 5;

const hasNotice = (file) =>
  fs.existsSync(file) &&
  fs
    .readFileSync(file, "utf8")
    .split("\n", NOTICE_LINES)
    .some((l) => l.includes(NOTICE_PREFIX));

// Returns one problem line per failing file; an empty list is a pass.
export function checkNotices(root, manifest) {
  const problems = [];
  for (const { local, sha256 } of manifest.files) {
    const file = path.join(root, local);
    if (!fs.existsSync(file)) {
      problems.push(`${local}: missing (a ported file was renamed or deleted)`);
      continue;
    }
    if (hashFile(file) === sha256) continue;
    const where = local.endsWith(".json") ? `${file}.notice` : file;
    if (!hasNotice(where)) {
      problems.push(`${local}: changed from upstream but has no notice "${NOTICE_PREFIX}" in ${path.relative(root, where)}`);
    }
  }
  return problems;
}
