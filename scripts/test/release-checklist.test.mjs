// The checklist record refusals (NFR3.4, FR10.2): missing, fewer boxes, any unticked, a wrong path or version.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checklistProblems, countBoxes, readChecklist, recordPath } from "../lib/release/checklist.mjs";

const TEMPLATE = "# Form checklist vX.Y.Z\n\n- [ ] one\n- [ ] two\n  - [ ] three\n";
const ticked = (v) => `# Form checklist ${v}\n\n- [x] one\n- [X] two\n  - [x] three\n`;

test("boxes are counted ticked and unticked, at any indent; other brackets are not boxes", () => {
  assert.deepEqual(countBoxes(TEMPLATE), { ticked: 0, unticked: 3 });
  assert.deepEqual(countBoxes(ticked("v0.1.0")), { ticked: 3, unticked: 0 });
  assert.deepEqual(countBoxes("- [-] no\n* [x] no\ntext - [ ] no\n- [ ]no\n"), { ticked: 0, unticked: 0 });
  assert.deepEqual(countBoxes("- [ ]\n"), { ticked: 0, unticked: 1 });
});

test("the record path is docs/release/checklists/<version>.md", () => {
  assert.equal(recordPath("v0.1.0"), "docs/release/checklists/v0.1.0.md");
});

test("a fully ticked record for this version refuses nothing", () => {
  assert.deepEqual(checklistProblems("v0.1.0", { template: TEMPLATE, record: ticked("v0.1.0"), names: ["v0.1.0.md"] }), []);
});

test("each problem refuses with its own line", () => {
  const rows = [
    [{ record: null, names: [] }, /^no checklist record at docs\/release\/checklists\/v0\.1\.0\.md/],
    [{ record: ticked("v0.1.0").replace("[X] two", "[ ] two") }, /^docs\/release\/checklists\/v0\.1\.0\.md has 1 unticked box$/],
    [{ record: "# Form checklist v0.1.0\n- [x] one\n- [x] two\n" }, /has 2 boxes, fewer than the template's 3/],
    [{ record: ticked("v0.0.9") }, /does not name v0\.1\.0/],
    [{ names: ["v0.1.0.md", "0.1.0.md"] }, /^docs\/release\/checklists\/0\.1\.0\.md is not named vX\.Y\.Z\.md$/],
    [{ template: "# no boxes\n" }, /^the template docs\/release\/checklist\.md has no boxes$/],
  ];
  for (const [change, want] of rows) {
    const got = checklistProblems("v0.1.0", { template: TEMPLATE, record: ticked("v0.1.0"), names: ["v0.1.0.md"], ...change });
    assert.equal(got.length, 1, `${JSON.stringify(change)}: ${got.join(" | ")}`);
    assert.match(got[0], want);
  }
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hc-checklist-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test("readChecklist reads the template, the record and the record names from a repository; a missing record or folder is null and []", () => {
  fs.mkdirSync(path.join(tmp, "docs/release"), { recursive: true });
  fs.writeFileSync(path.join(tmp, "docs/release/checklist.md"), TEMPLATE);
  assert.deepEqual(readChecklist(tmp, "v0.1.0"), { template: TEMPLATE, record: null, names: [] });
  fs.mkdirSync(path.join(tmp, "docs/release/checklists"));
  fs.writeFileSync(path.join(tmp, "docs/release/checklists/v0.1.0.md"), ticked("v0.1.0"));
  assert.deepEqual(readChecklist(tmp, "v0.1.0"), { template: TEMPLATE, record: ticked("v0.1.0"), names: ["v0.1.0.md"] });
});
