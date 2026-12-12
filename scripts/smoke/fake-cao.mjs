// The fake cao-server (BR2.1, BR2.2): a node http server on 127.0.0.1, on a port of its own (bound before any
// caller learns it), answering every route upstream's lib/*.js calls (contract C2) and /health from the fixtures
// in test/smoke/fixtures/. Anything else is a 404 with a JSON error. down() closes the listener.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../test/smoke/fixtures");
const KINDS = ["sessions", "profiles", "providers", "flows", "workflows", "runs"];

export const loadFixtures = (dir = FIXTURES) =>
  Object.fromEntries(KINDS.map((k) => [k, JSON.parse(fs.readFileSync(path.join(dir, `${k}.json`), "utf8"))]));

const SEG = "([A-Za-z0-9_-]+)";
const byName = (list, name, key = "name") => list.find((x) => x[key] === name);
const terminals = (fx) => fx.sessions.flatMap((s) => s.terminals);

// [method, path pattern, answer(fx, ...match) -> [status, body] or undefined for a 404]. First match wins, so
// the /workflows/runs routes come before /workflows/{name}.
const ROUTES = [
  ["GET", "/health", () => [200, { status: "ok" }]],
  ["GET", "/sessions", (fx) => [200, fx.sessions.map(({ id, name, status }) => ({ id, name, status }))]],
  ["POST", "/sessions", () => [201, { session_name: "cao-new" }]],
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
  ["POST", "/flows", (fx, body) => [201, { ...body, enabled: false }]],
  ["POST", "/flows/validate", () => [200, { valid: true, errors: [], next_runs: ["2026-11-19T09:00:00"] }]],
  ["GET", `/flows/${SEG}`, (fx, n) => byName(fx.flows, n) && [200, byName(fx.flows, n)]],
  ["PUT", `/flows/${SEG}`, (fx, n) => byName(fx.flows, n) && [200, byName(fx.flows, n)]],
  ["DELETE", `/flows/${SEG}`, (fx, n) => byName(fx.flows, n) && [200, { success: true }]],
  ["POST", `/flows/${SEG}/(enable|disable|run)`, (fx, n) => byName(fx.flows, n) && [200, { success: true }]],
  ["GET", "/workflows", (fx) => [200, fx.workflows]],
  ["POST", "/workflows", (fx, body) => [201, body]],
  ["POST", "/workflows/validate", () => [200, { valid: true, errors: [] }]],
  ["GET", "/workflows/runs", (fx) => [200, fx.runs]],
  ["POST", "/workflows/runs:submit", () => [202, { run_id: "r-new" }]],
  ["POST", `/workflows/runs/${SEG}/${SEG}`, (fx, id) => byName(fx.runs, id, "run_id") && [200, { success: true }]],
  ["GET", `/workflows/${SEG}`, (fx, n) => byName(fx.workflows, n) && [200, byName(fx.workflows, n)]],
  ["PUT", `/workflows/${SEG}`, (fx, n) => byName(fx.workflows, n) && [200, byName(fx.workflows, n)]],
  ["DELETE", `/workflows/${SEG}`, (fx, n) => byName(fx.workflows, n) && [200, { success: true }]],
].map(([method, pattern, answer]) => ({ method, re: new RegExp(`^${pattern}$`), answer }));

export function answer(fx, method, pathname, body) {
  for (const r of ROUTES) {
    const m = r.method === method && pathname.match(r.re);
    if (!m) continue;
    // POST/PUT bodies go to the answer in place of a path match on routes without one.
    const args = m.length > 1 ? m.slice(1) : [body];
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

export async function startFakeCao(fx = loadFixtures()) {
  const server = http.createServer(async (req, res) => {
    const [status, json] = answer(fx, req.method, new URL(req.url, "http://x").pathname, await readBody(req));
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
  return { port, url: `http://127.0.0.1:${port}`, down: stop, close: stop };
}
