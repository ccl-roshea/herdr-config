import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { outcomeFrom } from "../../lib/cao.js";
import { flowCreateBody, flowDetailsView, flowRows, flowSaveOutcome, flowUpdateBody, validateResult } from "../../lib/flows.js";
import { launchOutcome } from "../../lib/launch.js";
import { workflowDetails } from "../../lib/workflows.js";
import { editFromDocument, workflowSaveEffects, workflowSaveResult } from "../../lib/workflows-view.js";
import { REFUSED_NAMES, loadFixtures, startFakeCao } from "../smoke/fake-cao.mjs";

const fx = loadFixtures();
let fake;
before(async () => (fake = await startFakeCao(fx)));
after(() => fake.close());

const call = async (method, path, body) => {
  const r = await fetch(`${fake.url}${path}`, {
    method,
    ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}),
  });
  return { status: r.status, json: await r.json() };
};

test("the fixtures hold sessions with terminals, profiles, providers, flows, workflows and runs", () => {
  for (const k of ["sessions", "profiles", "providers", "flows", "workflows", "runs"])
    assert.ok(Array.isArray(fx[k]) && fx[k].length > 0, k);
  for (const s of fx.sessions) {
    assert.match(s.name, /^[A-Za-z0-9_-]+$/);
    for (const t of s.terminals) assert.equal(t.session_name, s.name);
  }
});

test("it listens on 127.0.0.1 on a port of its own and reports it", () => {
  assert.ok(fake.port > 0);
  assert.equal(fake.url, `http://127.0.0.1:${fake.port}`);
});

test("every C2 route and /health answers JSON from the fixtures", async () => {
  const s = fx.sessions[0];
  const t = s.terminals[0];
  const flow = fx.flows[0].name;
  const wf = fx.workflows[0].name;
  const run = fx.runs[0].run_id;
  const routes = [
    ["GET", "/health"],
    ["GET", "/sessions"],
    ["POST", "/sessions", { agent_profile: "developer" }],
    ["GET", `/sessions/${s.name}`],
    ["DELETE", `/sessions/${s.name}`],
    ["GET", `/terminals/${t.id}`],
    ["GET", `/terminals/${t.id}/output?mode=last`],
    ["GET", "/agents/profiles"],
    ["GET", `/agents/profiles/${fx.profiles[0].name}`],
    ["GET", "/agents/providers"],
    ["GET", "/flows"],
    ["POST", "/flows", { name: "n" }],
    ["POST", "/flows/validate", { name: "n" }],
    ["GET", `/flows/${flow}`],
    ["PUT", `/flows/${flow}`, { schedule: "0 9 * * *" }],
    ["POST", `/flows/${flow}/run`],
    ["DELETE", `/flows/${flow}`],
    ["GET", "/workflows"],
    ["POST", "/workflows", { name: "n" }],
    ["POST", "/workflows/validate", { source: "x" }],
    ["GET", "/workflows/runs?limit=20"],
    ["POST", "/workflows/runs:submit", { workflow: wf }],
    ["POST", `/workflows/runs/${run}/cancel`],
    ["GET", `/workflows/${wf}`],
    ["PUT", `/workflows/${wf}`, { source: "x" }],
    ["DELETE", `/workflows/${wf}`],
  ];
  for (const [method, path, body] of routes) {
    const r = await call(method, path, body);
    assert.ok(r.status >= 200 && r.status < 300, `${method} ${path}: ${r.status}`);
    assert.equal(typeof r.json, "object", `${method} ${path}`);
  }
  assert.deepEqual(
    (await call("GET", "/sessions")).json.map((x) => x.name).slice(0, fx.sessions.length),
    fx.sessions.map((x) => x.name),
  );
  assert.deepEqual((await call("GET", `/sessions/${s.name}`)).json.terminals, s.terminals);
  assert.deepEqual((await call("GET", "/health")).json, { status: "ok" });
});

test("unknown routes, unknown names and other methods answer 404 with a JSON error", async () => {
  for (const [method, path] of [
    ["GET", "/nope"],
    ["GET", "/sessions/no-such"],
    ["GET", "/terminals/zzzz"],
    ["PATCH", "/health"],
    ["GET", "/flows/a.b"],
  ]) {
    const r = await call(method, path);
    assert.equal(r.status, 404, `${method} ${path}`);
    assert.equal(typeof r.json.error, "string");
  }
});

// A server of the test's own, closed when the test ends however it ends.
const fresh = async (t) => {
  const f = await startFakeCao(fx);
  t.after(() => f.close());
  return f;
};

test("every request is logged with its method, path, query and body", async (t) => {
  const other = await fresh(t);
  await fetch(`${other.url}/health`);
  await fetch(`${other.url}/workflows/runs?limit=20`);
  await fetch(`${other.url}/flows`, { method: "POST", body: JSON.stringify({ name: "n" }) });
  await fetch(`${other.url}/nope`);
  assert.deepEqual(other.requests, [
    { method: "GET", path: "/health", query: {}, body: {} },
    { method: "GET", path: "/workflows/runs", query: { limit: "20" }, body: {} },
    { method: "POST", path: "/flows", query: {}, body: { name: "n" } },
    { method: "GET", path: "/nope", query: {}, body: {} },
  ]);
  await other.close();
});

test("POST /sessions adds that CAO session, with one terminal, to the /sessions answer, as cao- plus the name", async (t) => {
  const other = await fresh(t);
  const q = "agent_profile=developer&provider=claude_code&session_name=c7-smoke";
  const r = await fetch(`${other.url}/sessions?${q}`, { method: "POST", body: JSON.stringify({ message: "hi" }) });
  assert.equal(r.status, 201);
  const terminal = await r.json();
  assert.equal(terminal.session_name, "cao-c7-smoke");
  assert.equal(terminal.agent_profile, "developer");
  assert.equal(terminal.provider, "claude_code");
  assert.match(terminal.id, /^[a-f0-9]{8}$/);
  const list = await (await fetch(`${other.url}/sessions`)).json();
  assert.deepEqual(list.at(-1), { id: "cao-c7-smoke", name: "cao-c7-smoke", status: "active" });
  assert.equal(list.length, fx.sessions.length + 1);
  const one = await (await fetch(`${other.url}/sessions/cao-c7-smoke`)).json();
  assert.deepEqual(one.terminals, [terminal]);
  assert.deepEqual(other.requests[0], {
    method: "POST",
    path: "/sessions",
    query: { agent_profile: "developer", provider: "claude_code", session_name: "c7-smoke" },
    body: { message: "hi" },
  });
  // a name that already starts with cao- is kept; the fixtures given in are not changed
  const kept = await (await fetch(`${other.url}/sessions?session_name=cao-kept`, { method: "POST" })).json();
  assert.equal(kept.session_name, "cao-kept");
  // each launch is recorded so the run can start its labelled terminal, as CAO would
  assert.deepEqual(other.launched, [
    { session: "cao-c7-smoke", terminal: terminal.id },
    { session: "cao-kept", terminal: kept.id },
  ]);
  assert.equal(loadFixtures().sessions.length, fx.sessions.length);
  assert.equal(fx.sessions.length, 2);
  await other.close();
});

test("POST /sessions refuses a bad or taken name with a 400 the form maps to its field, and adds nothing", async (t) => {
  const other = await fresh(t);
  for (const name of ["a b", "../x", fx.sessions[0].name]) {
    const r = await fetch(`${other.url}/sessions?session_name=${encodeURIComponent(name)}`, { method: "POST" });
    assert.equal(r.status, 400, name);
    assert.match((await r.json()).detail, /^invalid session_name/, name);
  }
  assert.equal((await (await fetch(`${other.url}/sessions`)).json()).length, fx.sessions.length);
  await other.close();
});

// The fake's answer as the window reads it: curl's body and status line through upstream's outcomeFrom.
const outcome = async (url, method, body) => {
  const r = await fetch(url, { method, ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) });
  return outcomeFrom({ stdout: `${await r.text()}\n${r.status}`, stderr: "", code: 0 });
};

test("the names the checklist window refuses on purpose: alpha and beta for New CAO session, at Session name", async (t) => {
  const other = await fresh(t);
  assert.deepEqual(REFUSED_NAMES, { session: ["alpha", "beta"], schedule: "taken", workflow: "taken" });
  for (const name of REFUSED_NAMES.session) {
    const o = await outcome(`${other.url}/sessions?session_name=${name}`, "POST");
    assert.equal(o.status, 400, name);
    assert.deepEqual(launchOutcome(o, {}), { type: "field", field: "sessionName", message: `invalid session_name: ${name}` });
  }
});

test("a schedule named taken: validate puts the error under Name, and Create's 422 maps to Name", async (t) => {
  const other = await fresh(t);
  const checked = await outcome(`${other.url}/flows/validate`, "POST", { name: "taken", schedule: "0 9 * * *" });
  assert.equal(checked.status, 200);
  assert.deepEqual(validateResult(checked).checks.byField, { name: ["name taken"] });
  assert.equal(validateResult(checked).checks.canCreate, false);
  const saved = await outcome(`${other.url}/flows`, "POST", { name: "taken" });
  assert.equal(saved.status, 422);
  assert.deepEqual(flowSaveOutcome(saved, { mode: "create" }), { type: "fields", errors: { name: ["name taken"] }, general: [] });
  // another name is still accepted
  assert.equal((await outcome(`${other.url}/flows/validate`, "POST", { name: "fine" })).json.valid, true);
  assert.equal((await outcome(`${other.url}/flows`, "POST", { name: "fine" })).status, 201);
});

test("a workflow named taken: Save is refused as a name that exists, shown at Name", async (t) => {
  const other = await fresh(t);
  const saved = await outcome(`${other.url}/workflows`, "POST", { name: "taken", source: "x", tier: "yaml" });
  assert.equal(saved.status, 409);
  const effects = workflowSaveEffects(workflowSaveResult(saved, "POST"), { name: "taken" });
  assert.equal(effects.done, false);
  assert.equal(effects.nameError, "A workflow with that name exists.");
  assert.equal((await outcome(`${other.url}/workflows`, "POST", { name: "fine", source: "x" })).status, 201);
});

// The checklist's New and Edit schedule lines: what the panel reads back after each save, through upstream's own code.
test("a new schedule joins /flows disabled; Edit replaces its fields; enable, disable and DELETE change the list", async (t) => {
  const other = await fresh(t);
  const fields = { name: "nightly", schedule: "0 9 * * *", agent_profile: "developer", provider: "claude_code", prompt: "Go." };
  const created = await outcome(`${other.url}/flows`, "POST", flowCreateBody(fields));
  assert.equal(created.status, 201);
  assert.deepEqual(flowSaveOutcome(created, { mode: "create" }), { type: "saved", name: "nightly", armed: false });
  assert.deepEqual(flowRows((await outcome(`${other.url}/flows`, "GET")).json).at(-1), {
    name: "nightly",
    schedule: "0 9 * * *",
    enabled: false,
    next_run: "2026-11-19T09:00:00",
  });
  const before = (await outcome(`${other.url}/flows/nightly`, "GET")).json;
  assert.equal(flowDetailsView({ flow: before, nextRuns: [], validateStatus: 200 }).enabledText, "Disabled");
  // a second POST of that name is CAO's 409, shown at Name
  const again = await outcome(`${other.url}/flows`, "POST", flowCreateBody(fields));
  assert.equal(flowSaveOutcome(again, { mode: "create" }).type, "conflict");

  const edited = await outcome(`${other.url}/flows/nightly`, "PUT", flowUpdateBody(before, { ...fields, schedule: "0 * * * *" }));
  assert.equal(flowSaveOutcome(edited, { mode: "edit" }).type, "saved");
  const after = (await outcome(`${other.url}/flows/nightly`, "GET")).json;
  assert.deepEqual(after, { ...before, schedule: "0 * * * *" });
  assert.equal(flowDetailsView({ flow: after, nextRuns: [], validateStatus: 200 }).schedule.cron, "0 * * * *");

  await outcome(`${other.url}/flows/nightly/enable`, "POST");
  assert.equal((await outcome(`${other.url}/flows/nightly`, "GET")).json.enabled, true);
  await outcome(`${other.url}/flows/nightly/disable`, "POST");
  assert.equal((await outcome(`${other.url}/flows/nightly`, "GET")).json.enabled, false);
  assert.equal((await outcome(`${other.url}/flows/nightly`, "DELETE")).status, 200);
  assert.equal((await outcome(`${other.url}/flows/nightly`, "GET")).status, 404);
  assert.deepEqual(
    (await outcome(`${other.url}/flows`, "GET")).json.map((f) => f.name),
    fx.flows.map((f) => f.name),
  );
  // Create and enable arms it, as CAO does
  const armed = await outcome(`${other.url}/flows`, "POST", flowCreateBody({ ...fields, name: "armed" }, { enable: true }));
  assert.equal((await outcome(`${other.url}/flows/armed`, "GET")).json.enabled, true);
  assert.equal(flowSaveOutcome(armed, { mode: "create", enable: true }).armed, false);
  assert.deepEqual(loadFixtures().flows, fx.flows, "the fixtures given in are not changed");
  assert.equal(fx.flows.length, 1);
});

// The checklist's New and Edit workflow lines: the list row, the details, Edit's document and a stale hash.
test("a new workflow joins /workflows; Edit with its hash updates it; a stale hash is refused; DELETE removes it", async (t) => {
  const other = await fresh(t);
  const source = "name: wf2\ndescription: first\nsteps:\n  - id: a\n    name: one\n";
  const created = await outcome(`${other.url}/workflows`, "POST", { name: "wf2", source, tier: "yaml" });
  assert.equal(created.status, 201);
  assert.deepEqual(workflowSaveEffects(workflowSaveResult(created, "POST"), { name: "wf2" }), { done: true, selectName: "wf2" });
  const row = (await outcome(`${other.url}/workflows`, "GET")).json.find((w) => w.name === "wf2");
  assert.equal(workflowDetails(row).description, "first");
  assert.equal(workflowDetails(row).stepCount, 1);
  const doc = editFromDocument((await outcome(`${other.url}/workflows/wf2`, "GET")).json, "wf2");
  assert.deepEqual({ ok: doc.ok, tier: doc.tier, source: doc.source }, { ok: true, tier: "yaml", source });

  const next = "name: wf2\ndescription: second\nsteps:\n  - id: a\n    name: one\n  - id: b\n    name: two\n";
  const put = await outcome(`${other.url}/workflows/wf2`, "PUT", { source: next, expected_hash: doc.hash, tier: "yaml" });
  assert.equal(workflowSaveResult(put, "PUT").type, "saved");
  const changed = (await outcome(`${other.url}/workflows`, "GET")).json.find((w) => w.name === "wf2");
  assert.deepEqual([workflowDetails(changed).description, workflowDetails(changed).stepCount], ["second", 2]);
  assert.equal(editFromDocument((await outcome(`${other.url}/workflows/wf2`, "GET")).json).source, next);

  const stale = await outcome(`${other.url}/workflows/wf2`, "PUT", { source: "x", expected_hash: doc.hash, tier: "yaml" });
  assert.equal(stale.status, 409);
  assert.equal(workflowSaveResult(stale, "PUT").type, "stale");
  const again = await outcome(`${other.url}/workflows`, "POST", { name: "wf2", source, tier: "yaml" });
  assert.equal(workflowSaveResult(again, "POST").type, "exists");

  assert.equal((await outcome(`${other.url}/workflows/wf2`, "DELETE")).status, 200);
  assert.equal((await outcome(`${other.url}/workflows/wf2`, "GET")).status, 404);
  // the fixture workflow can be opened in Edit too; the fixtures given in are not changed
  const fixture = fx.workflows[0];
  assert.equal(editFromDocument((await outcome(`${other.url}/workflows/${fixture.name}`, "GET")).json).ok, true);
  assert.deepEqual(loadFixtures().workflows, fx.workflows);
});

test("a submitted run joins the runs list with its status", async (t) => {
  const other = await fresh(t);
  const r = await outcome(`${other.url}/workflows/runs:submit`, "POST", { name_or_path: "pr-health", inputs: {} });
  assert.equal(r.status, 202);
  const runs = (await outcome(`${other.url}/workflows/runs?limit=20`, "GET")).json;
  assert.deepEqual(runs[0], {
    run_id: r.json.run_id,
    workflow_name: "pr-health",
    state: "running",
    tier: "yaml",
    started_at: runs[0].started_at,
    finished_at: null,
    current_step_id: null,
  });
  assert.match(runs[0].started_at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  assert.equal(runs.length, fx.runs.length + 1);
});

test("down() closes the listener: every route then refuses connections", async () => {
  const other = await startFakeCao(fx);
  assert.equal((await fetch(`${other.url}/health`)).status, 200);
  await other.down();
  await assert.rejects(fetch(`${other.url}/health`));
  await other.close();
});
