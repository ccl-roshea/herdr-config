import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loadFixtures, startFakeCao } from "../smoke/fake-cao.mjs";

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
    ["DELETE", `/flows/${flow}`],
    ["POST", `/flows/${flow}/run`],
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

test("down() closes the listener: every route then refuses connections", async () => {
  const other = await startFakeCao(fx);
  assert.equal((await fetch(`${other.url}/health`)).status, 200);
  await other.down();
  await assert.rejects(fetch(`${other.url}/health`));
  await other.close();
});
