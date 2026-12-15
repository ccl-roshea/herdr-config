// The fake cao-server's answers in the shapes the ported forms read: for every route a line of
// docs/release/checklist.md uses, the request is built and read as the panel builds and reads it (callCao, so
// curlRequest then outcomeFrom), and the answer goes through the same library function the form or the list uses.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { callCao } from "../../lib/cao.js";
import {
  fieldsOfFlow,
  flowCreateBody,
  flowDetailsView,
  flowRoute,
  flowSaveEffects,
  flowSaveOutcome,
  flowUpdateBody,
  validateBody,
  validateResult,
} from "../../lib/flows.js";
import { buildRequest, emptyForm, launchOutcome, withKey } from "../../lib/launch.js";
import { saveRequest, submitRequest, workflowDetails } from "../../lib/workflows.js";
import {
  runSubmitEffects,
  runsOfWorkflow,
  validateReport,
  workflowDetailsView,
  workflowEditorGate,
  workflowRows,
  workflowSaveEffects,
  workflowSaveResult,
  workflowValidationKey,
} from "../../lib/workflows-view.js";
import { loadFixtures, startFakeCao } from "../smoke/fake-cao.mjs";

const fx = loadFixtures();
let fake;
before(async () => (fake = await startFakeCao(fx)));
after(() => fake.close());

// The mod's exec running curl, done with fetch: the URL is curl's last argument, -X its method, --data-binary its body.
async function curlExec(cmd, args) {
  assert.equal(cmd, "curl");
  const flag = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);
  const body = flag("--data-binary");
  const r = await fetch(args.at(-1), {
    method: flag("-X") ?? "GET",
    ...(body === undefined ? {} : { body, headers: { "content-type": "application/json" } }),
  });
  return { stdout: `${await r.text()}\n${r.status}`, stderr: "", code: 0 };
}
const cao = (spec) => callCao(curlExec, { machine: "cao-local", port: fake.port }, spec);

// ---------- New CAO session (and a refused name) ----------

const sessionForm = (sessionName) =>
  withKey({ ...emptyForm("/w"), profile: "developer", sessionName, policy: "auto" }, () => `k-${sessionName}`);

test("New CAO session: the launch answer reads as created, under the cao- name", async () => {
  const form = sessionForm("shapes");
  const r = launchOutcome(await cao(buildRequest(form)), form);
  assert.equal(r.type, "created");
  assert.equal(r.session, "cao-shapes");
});

test("New CAO session named alpha: the server's error lands under Session name", async () => {
  const form = sessionForm("alpha");
  const r = launchOutcome(await cao(buildRequest(form)), form);
  assert.deepEqual(r, { type: "field", field: "sessionName", message: "invalid session_name: alpha" });
});

// ---------- schedules: New, Edit, taken ----------

const flowFields = { name: "shapes-flow", schedule: "0 9 * * *", agent_profile: "developer", provider: "claude_code", prompt: "Go." };
const flowCheck = (fields, editing) =>
  cao({ method: "POST", path: "/flows/validate", body: validateBody(fields) }).then((o) =>
    validateResult(o, { editing, name: fields.name }),
  );

test("New schedule: validate allows Create, and Create saves and leaves the form", async () => {
  const checked = await flowCheck(flowFields);
  assert.equal(checked.status, 200);
  assert.equal(checked.checks.canCreate, true);
  assert.ok(checked.checks.nextRuns.length > 0, "the next runs the form shows");
  const saved = flowSaveOutcome(await cao({ method: "POST", path: "/flows", body: flowCreateBody(flowFields) }), { mode: "create" });
  assert.equal(flowSaveEffects(saved, { name: flowFields.name }).done, true);
  // the details the list then shows: the new schedule, disabled
  const shown = flowDetailsView({
    flow: (await cao({ method: "GET", path: flowRoute(flowFields.name) })).json,
    nextRuns: [],
    now: Date.now(),
  });
  assert.equal(shown.enabledText, "Disabled");
  assert.equal(shown.schedule.cron, flowFields.schedule);
});

test("Edit schedule: validate of the flow's own name allows Save, and Save changes saves", async () => {
  const flow = (await cao({ method: "GET", path: flowRoute(fx.flows[0].name) })).json;
  const fields = { ...fieldsOfFlow(flow), schedule: "0 * * * *" };
  assert.equal((await flowCheck(fields, flow.name)).checks.canCreate, true);
  const put = await cao({ method: "PUT", path: flowRoute(flow.name), body: flowUpdateBody(flow, fields) });
  assert.equal(flowSaveEffects(flowSaveOutcome(put, { mode: "edit" }), { name: flow.name }).done, true);
  // the details show the new times
  const shown = flowDetailsView({ flow: (await cao({ method: "GET", path: flowRoute(flow.name) })).json, nextRuns: [], now: Date.now() });
  assert.equal(shown.schedule.cron, "0 * * * *");
});

test("New schedule named taken: name taken under Name while typing, Create stays off, and a sent Create lands there too", async () => {
  const fields = { ...flowFields, name: "taken" };
  const checked = await flowCheck(fields);
  assert.deepEqual(checked.checks.byField, { name: ["name taken"] });
  assert.equal(checked.checks.canCreate, false);
  const saved = flowSaveOutcome(await cao({ method: "POST", path: "/flows", body: flowCreateBody(fields) }), { mode: "create" });
  assert.deepEqual(flowSaveEffects(saved, { name: "taken" }), { done: false, serverErrors: { name: ["name taken"] }, banner: null });
});

// ---------- workflows: Validate, Save workflow, Save changes, taken ----------

const YAML = "name: shapes-wf\ndescription: d\nsteps:\n  - id: a\n    name: one\n";
const validate = async (source, tier = "yaml") => {
  const o = await cao({ method: "POST", path: "/workflows/validate", body: { source, tier } });
  assert.equal(o.kind, "ok");
  return o.json;
};
// Save works only after a clean Validate of the exact text and tier (dlRunWorkflowValidate, workflowEditorGate).
// The editor's whole Save gate, as the form calls it, with the panel live and the source validated as it stands.
const saveOn = (tier, source, result, { mode = "new", name = "shapes-wf", expectedHash } = {}) =>
  workflowEditorGate({
    mode,
    gate: { disabled: false },
    check: { ok: true },
    name,
    tier,
    source,
    validatedKey: workflowValidationKey(tier, source),
    result,
    expectedHash,
  }).save;

test("Validate of a valid source enables Save, for a YAML spec and a Python script", async () => {
  const yaml = await validate(YAML);
  assert.equal(saveOn("yaml", YAML, yaml), true, JSON.stringify(yaml));
  assert.deepEqual(validateReport(yaml).blocking, []);
  const py = 'from cao_workflow import emit_output\nemit_output({"ok": True})\n';
  assert.equal(saveOn("python", py, await validate(py, "python")), true);
});

test("Validate of a YAML spec with no step keeps Save off and shows the server's error", async () => {
  const broken = "name: shapes-wf\ndescription: d\n";
  const result = await validate(broken);
  assert.equal(saveOn("yaml", broken, result), false);
  assert.deepEqual(validateReport(result).blocking, [{ line: null, text: "workflow must declare at least one step" }]);
});

test("New workflow then Edit: Save workflow and Save changes each save and leave the editor", async () => {
  const created = await cao(saveRequest({ mode: "new", name: "shapes-wf", tier: "yaml", source: YAML }));
  assert.deepEqual(workflowSaveEffects(workflowSaveResult(created, "POST"), { name: "shapes-wf" }), {
    done: true,
    selectName: "shapes-wf",
  });
  const doc = (await cao({ method: "GET", path: "/workflows/shapes-wf" })).json;
  // the new workflow is in the list and its details read from the saved source
  assert.ok((await cao({ method: "GET", path: "/workflows" })).json.some((w) => w.name === "shapes-wf"));
  assert.deepEqual([workflowDetails(doc).description, workflowDetails(doc).stepCount], ["d", 1]);
  const next = `${YAML}  - id: b\n    name: two\n`;
  assert.equal(saveOn("yaml", next, await validate(next), { mode: "edit", expectedHash: doc.content_hash }), true);
  const put = await cao(saveRequest({ mode: "edit", name: "shapes-wf", tier: "yaml", source: next, expectedHash: doc.content_hash }));
  assert.equal(workflowSaveEffects(workflowSaveResult(put, "PUT"), { name: "shapes-wf" }).done, true);
  // the details show the change
  assert.equal(workflowDetails((await cao({ method: "GET", path: "/workflows/shapes-wf" })).json).stepCount, 2);
});

test("New workflow named taken: Save workflow is refused, the message under Name", async () => {
  const source = YAML.replace("shapes-wf", "taken");
  assert.equal(
    saveOn("yaml", source, await validate(source), { name: "taken" }),
    true,
    "Validate passes: the name is the save's to refuse",
  );
  const saved = await cao(saveRequest({ mode: "new", name: "taken", tier: "yaml", source }));
  const fx2 = workflowSaveEffects(workflowSaveResult(saved, "POST"), { name: "taken" });
  assert.equal(fx2.done, false);
  assert.equal(fx2.nameError, "A workflow with that name exists.");
});

// ---------- the runs list: the fixture run, then a submitted one ----------

const listRuns = async () => (await cao({ method: "GET", path: "/workflows/runs", query: { limit: 20 } })).json;
const listWorkflows = async () => (await cao({ method: "GET", path: "/workflows" })).json;

test("the fixture run r1 of pr-health is listed under pr-health, in its row and its details", async () => {
  const runs = await listRuns();
  assert.deepEqual(
    runsOfWorkflow(runs, "pr-health").map((r) => r.run_id),
    ["r1"],
  );
  assert.deepEqual(
    workflowRows(await listWorkflows(), runs).find((w) => w.name === "pr-health"),
    { name: "pr-health", state: "succeeded" },
  );
  const view = workflowDetailsView({ name: "pr-health", row: null, runs, flows: [], now: Date.now() });
  assert.deepEqual(
    view.runs.map((r) => [r.id, r.stateText]),
    [["r1", "succeeded"]],
  );
  assert.equal(view.runsLine, null);
});

test("Run, Submit: the form closes and the run is listed under its workflow with its status", async () => {
  const submission = { name: "pr-health", inputs: {}, workingDirectory: "" };
  const effects = runSubmitEffects(await cao(submitRequest(submission.name, submission.inputs)), submission, { formHeld: true });
  assert.equal(effects.dropForm, true);
  assert.equal(typeof effects.started.runId, "string");
  const runs = await listRuns();
  const mine = runsOfWorkflow(runs, "pr-health");
  assert.equal(mine[0].run_id, effects.started.runId, "newest first, as CAO lists runs");
  assert.equal(mine.length, 2);
  assert.deepEqual(
    workflowRows(await listWorkflows(), runs).find((w) => w.name === "pr-health"),
    { name: "pr-health", state: "running" },
  );
  const view = workflowDetailsView({ name: "pr-health", row: null, runs, flows: [], now: Date.now() });
  assert.deepEqual(view.runs[0].stateText, "running");
  assert.equal(view.runs[0].cancel, true, "a running run offers Cancel");
});
