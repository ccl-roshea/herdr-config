// The fake cao-server (BR2.1, BR2.2): a node http server on 127.0.0.1, on a port of its own (bound before any
// caller learns it), answering every route upstream's lib/*.js calls (contract C2) and /health from the fixtures
// in test/smoke/fixtures/. Anything else is a 404 with a JSON error. down() closes the listener; up() listens again on the same port.
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../test/smoke/fixtures");
const KINDS = ["sessions", "profiles", "providers", "flows", "workflows", "runs"];

export const loadFixtures = (dir = FIXTURES) =>
  Object.fromEntries(KINDS.map((k) => [k, JSON.parse(fs.readFileSync(path.join(dir, `${k}.json`), "utf8"))]));

const SEG = "([A-Za-z0-9_-]+)";
const NAME = /^[A-Za-z0-9_-]+$/;
const byName = (list, name, key = "name") => list.find((x) => x[key] === name);
const terminals = (fx) => fx.sessions.flatMap((s) => s.terminals);

// POST /sessions (C7): the server stores "cao-" plus the name unless it starts with it (lib/launch.js), and the
// new CAO session, with one terminal, joins the /sessions answer. A bad or taken name is a 400 the form maps.
function launch(fx, query, launched) {
  const asked = query.session_name ?? `new-${crypto.randomBytes(2).toString("hex")}`;
  const name = asked.startsWith("cao-") ? asked : `cao-${asked}`;
  if (!NAME.test(asked) || byName(fx.sessions, name)) return [400, { detail: `invalid session_name: ${asked}` }];
  const id = crypto.randomBytes(4).toString("hex");
  const profile = query.agent_profile ?? "developer";
  const terminal = {
    id,
    name: `${profile}-${id.slice(0, 4)}`,
    session_name: name,
    provider: query.provider ?? "claude_code",
    agent_profile: profile,
    status: "idle",
  };
  fx.sessions.push({ id: name, name, status: "active", terminals: [terminal] });
  launched?.push({ session: name, terminal: id });
  return [201, terminal];
}

// Names refused on purpose, so the checklist window (npm run window) shows each form's error under its field:
// a CAO session that exists (cao-alpha, cao-beta in the fixtures), and `taken` for a schedule or a workflow, in the
// shapes upstream's forms read (flowChecksFromValidate, fieldErrorsFrom422, workflowSaveResult).
export const REFUSED_NAMES = { session: ["alpha", "beta"], schedule: "taken", workflow: "taken" };
const NAME_TAKEN = [{ field: "name", message: "name taken" }];
const takenFlow = (body) => body?.name === REFUSED_NAMES.schedule;

// POST /workflows/runs:submit: the run joins the runs list first (CAO lists the newest first), running, in the row
// shape upstream's lib/workflows-view.test.mjs reads (runsOfWorkflow filters on workflow_name).
function submitRun(fx, body) {
  const name = body?.name_or_path;
  const run = {
    run_id: `r-new-${fx.runs.length}`,
    workflow_name: name,
    state: "running",
    tier: byName(fx.workflows, name)?.tier ?? "yaml",
    started_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    finished_at: null,
    current_step_id: null,
  };
  fx.runs.unshift(run);
  return [202, { run_id: run.run_id }];
}

// POST /workflows/validate in upstream's shape ({status, errors, findings}, lib/workflows.test.mjs): a YAML spec with
// no step fails with the server's own message (lib/workflows-view.test.mjs); anything else passes.
const validateWorkflow = (body) =>
  body?.tier !== "python" && !/^\s*- id:/m.test(String(body?.source ?? ""))
    ? [200, { status: "fail", errors: ["workflow must declare at least one step"], findings: [] }]
    : [200, { status: "pass", errors: [], findings: [] }];

// Schedules and workflows are kept as CAO keeps them, so the panel reads back what a form saved. The next run is
// a fixed fixture value: the fake runs no scheduler.
const NEXT_RUN = "2026-11-19T09:00:00";
const BAD_NAME = [{ field: "name", message: "invalid name" }];
const remove = (list, name) => {
  const i = list.findIndex((x) => x.name === name);
  return i >= 0 && (list.splice(i, 1), [200, { success: true }]);
};

// POST /flows: the flow is stored disabled unless the body asks for enabled; CAO answers 409 for a name it holds.
function addFlow(fx, body) {
  if (takenFlow(body)) return [422, { detail: { errors: NAME_TAKEN } }];
  if (!NAME.test(String(body?.name ?? ""))) return [422, { detail: { errors: BAD_NAME } }];
  if (byName(fx.flows, body.name)) return [409, { detail: `Flow '${body.name}' already exists` }];
  const flow = { next_run: NEXT_RUN, ...body, enabled: body.enabled === true };
  fx.flows.push(flow);
  return [201, flow];
}

// PUT /flows/{name}: the body's fields replace the stored ones; never the name or the enabled flag.
function updateFlow(fx, name, body) {
  const flow = byName(fx.flows, name);
  return flow && [200, Object.assign(flow, body, { name: flow.name, enabled: flow.enabled })];
}

function flowAction(fx, name, action) {
  const flow = byName(fx.flows, name);
  if (!flow) return undefined;
  if (action !== "run") flow.enabled = action === "enable";
  return [200, { success: true }];
}

// A workflow as CAO lists and reads it: the path whose extension names the tier, the content hash a PUT sends back,
// and for a YAML spec the list row's description and step count read from its source (a Python one keeps its own).
function storedWorkflow(w) {
  const source = typeof w.source === "string" ? w.source : "";
  const yaml = w.tier !== "python";
  return {
    ...w,
    source,
    path: `${w.name}.${yaml ? "yaml" : "py"}`,
    content_hash: crypto.createHash("sha256").update(source).digest("hex"),
    ...(yaml
      ? { description: source.match(/^description:[ \t]*(.*)$/m)?.[1] ?? "", step_count: (source.match(/^\s*- id:/gm) ?? []).length }
      : {}),
  };
}

function addWorkflow(fx, body) {
  if (!NAME.test(String(body?.name ?? ""))) return [422, { detail: "invalid workflow name" }];
  if (body.name === REFUSED_NAMES.workflow || byName(fx.workflows, body.name))
    return [409, { detail: `Workflow '${body.name}' already exists` }];
  const workflow = storedWorkflow({ name: body.name, tier: body.tier ?? "yaml", source: body.source });
  fx.workflows.push(workflow);
  return [201, workflow];
}

// PUT /workflows/{name}: refused as CAO refuses it when expected_hash is not the stored content's hash.
function updateWorkflow(fx, name, body) {
  const i = fx.workflows.findIndex((w) => w.name === name);
  if (i < 0) return undefined;
  const w = fx.workflows[i];
  if (body?.expected_hash !== undefined && body.expected_hash !== w.content_hash)
    return [409, { detail: `Workflow '${name}' changed on disk since it was read` }];
  fx.workflows[i] = storedWorkflow({ ...w, source: body?.source ?? w.source, tier: body?.tier ?? w.tier });
  return [200, fx.workflows[i]];
}

// [method, path pattern, answer(fx, ...match, body) -> [status, body] or undefined for a 404]. First match wins, so
// the /workflows/runs routes come before /workflows/{name}.
const ROUTES = [
  ["GET", "/health", () => [200, { status: "ok" }]],
  ["GET", "/sessions", (fx) => [200, fx.sessions.map(({ id, name, status }) => ({ id, name, status }))]],
  ["POST", "/sessions", (fx, body, query, launched) => launch(fx, query, launched)],
  [
    "GET",
    `/sessions/${SEG}`,
    (fx, n) => byName(fx.sessions, n) && [200, { session: byName(fx.sessions, n), terminals: byName(fx.sessions, n).terminals }],
  ],
  ["DELETE", `/sessions/${SEG}`, (fx, n) => byName(fx.sessions, n) && [200, { success: true }]],
  ["GET", `/terminals/${SEG}/output`, (fx, id) => byName(terminals(fx), id, "id") && [200, { output: "", mode: "last" }]],
  ["GET", `/terminals/${SEG}`, (fx, id) => byName(terminals(fx), id, "id") && [200, byName(terminals(fx), id, "id")]],
  ["GET", "/agents/profiles", (fx) => [200, fx.profiles]],
  ["GET", `/agents/profiles/${SEG}`, (fx, n) => byName(fx.profiles, n) && [200, byName(fx.profiles, n)]],
  ["GET", "/agents/providers", (fx) => [200, fx.providers]],
  ["GET", "/flows", (fx) => [200, fx.flows]],
  ["POST", "/flows", (fx, body) => addFlow(fx, body)],
  [
    "POST",
    "/flows/validate",
    (fx, body) =>
      takenFlow(body)
        ? [200, { valid: false, errors: NAME_TAKEN, next_runs: [] }]
        : [200, { valid: true, errors: [], next_runs: ["2026-11-19T09:00:00"] }],
  ],
  ["GET", `/flows/${SEG}`, (fx, n) => byName(fx.flows, n) && [200, byName(fx.flows, n)]],
  ["PUT", `/flows/${SEG}`, (fx, n, body) => updateFlow(fx, n, body)],
  ["DELETE", `/flows/${SEG}`, (fx, n) => remove(fx.flows, n)],
  ["POST", `/flows/${SEG}/(enable|disable|run)`, (fx, n, action) => flowAction(fx, n, action)],
  ["GET", "/workflows", (fx) => [200, fx.workflows]],
  ["POST", "/workflows", (fx, body) => addWorkflow(fx, body)],
  ["POST", "/workflows/validate", (fx, body) => validateWorkflow(body)],
  ["GET", "/workflows/runs", (fx) => [200, fx.runs]],
  ["POST", "/workflows/runs:submit", (fx, body) => submitRun(fx, body)],
  ["POST", `/workflows/runs/${SEG}/${SEG}`, (fx, id) => byName(fx.runs, id, "run_id") && [200, { success: true }]],
  ["GET", `/workflows/${SEG}`, (fx, n) => byName(fx.workflows, n) && [200, byName(fx.workflows, n)]],
  ["PUT", `/workflows/${SEG}`, (fx, n, body) => updateWorkflow(fx, n, body)],
  ["DELETE", `/workflows/${SEG}`, (fx, n) => remove(fx.workflows, n)],
].map(([method, pattern, answer]) => ({ method, re: new RegExp(`^${pattern}$`), answer }));

export function answer(fx, method, pathname, body, query = {}, launched = undefined) {
  for (const r of ROUTES) {
    const m = r.method === method && pathname.match(r.re);
    if (!m) continue;
    // The path's names, then the body; routes without a name get the body, the query and the launched list.
    const args = m.length > 1 ? [...m.slice(1), body] : [body, query, launched];
    return r.answer(fx, ...args) || [404, { error: `not found: ${pathname}` }];
  }
  return [404, { error: `no route: ${method} ${pathname}` }];
}

const readBody = (req) =>
  new Promise((resolve) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
  });

// requests: every request, in order, as {method, path, query, body}. The fixtures given in are copied, not changed.
export async function startFakeCao(fixtures = loadFixtures()) {
  const fx = structuredClone(fixtures);
  fx.workflows = fx.workflows.map(storedWorkflow);
  const requests = [];
  // launched: the CAO sessions a POST /sessions created, as {session, terminal}; the runner starts their terminals
  const launched = [];
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const request = { method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), body: await readBody(req) };
    requests.push(request);
    const [status, json] = answer(fx, request.method, request.path, request.body, request.query, launched);
    res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(json));
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const stop = () =>
    new Promise((resolve) => {
      if (!server.listening) return resolve();
      server.close(() => resolve());
      server.closeAllConnections();
    });
  // up() (#48 revision 1): listens again on the same port after down(), with the same fixtures and request log
  const up = () =>
    new Promise((resolve, reject) => {
      if (server.listening) return resolve();
      server.once("error", reject).listen(port, "127.0.0.1", () => (server.off("error", reject), resolve()));
    });
  return { port, url: `http://127.0.0.1:${port}`, requests, launched, down: stop, up, close: stop };
}
