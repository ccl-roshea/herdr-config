// lib/tree.js (contract CT2): Herdr's agents() and terminals() to agent entries, entries to the Agents section's lines,
// a line's name and mark, and what a click on a line runs. Plain arrays shaped like Herdr 0.1.21's records; no Herdr.
// Never starts Herdr or reads the operator's home.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTree, clickAction, lineName, markOf, toAgentEntries } from "../../lib/tree.js";

const agent = (address, over = {}) => ({
  address,
  status: "idle",
  since: 1797428301739,
  tab_name: "1",
  space_name: "herdr-config",
  program: { name: "Claude Code" },
  ...over,
});
const terminal = (address, over = {}) => ({ address, cwd: `/home/x/${address}`, parent: null, labels: {}, ...over });

test("toAgentEntries: one entry per agents() record, in its order, with facts from the matching terminals() record", () => {
  const entries = toAgentEntries(
    [agent("t6", { status: "working", tab_name: "fix login" }), agent("m2/t1", { space_name: "app" })],
    [terminal("m2/t1", { cwd: "/srv/app" }), terminal("t6", { parent: null }), terminal("t9", { parent: "t6" })],
  );
  assert.deepEqual(entries, [
    {
      address: "t6",
      machine: null,
      terminalId: "t6",
      folder: "/home/x/t6",
      tabName: "fix login",
      spaceName: "herdr-config",
      programName: "Claude Code",
      state: "working",
      since: 1797428301739,
      parent: null,
      hasPane: true,
    },
    {
      address: "m2/t1",
      machine: "m2",
      terminalId: "t1",
      folder: "/srv/app",
      tabName: "1",
      spaceName: "app",
      programName: "Claude Code",
      state: "idle",
      since: 1797428301739,
      parent: null,
      hasPane: true,
    },
  ]);
});

test("toAgentEntries: an agent with no terminals() record keeps null facts; lists that are not lists give no entries", () => {
  const [e] = toAgentEntries([agent("t7", { program: null, since: null })], []);
  assert.equal(e.folder, null);
  assert.equal(e.parent, null);
  assert.equal(e.programName, null);
  assert.equal(e.since, null);
  assert.equal(e.hasPane, true);
  assert.deepEqual(toAgentEntries(null, undefined), []);
  assert.deepEqual(toAgentEntries([null, { status: "idle" }], []), [], "records without an address are dropped");
});

test("lineName: a named tab, else the space name (Herdr numbers unnamed tabs), else the terminal id", () => {
  assert.equal(lineName({ tabName: "fix login", spaceName: "herdr-config", terminalId: "t6" }), "fix login");
  assert.equal(lineName({ tabName: "2", spaceName: "herdr-config", terminalId: "t6" }), "herdr-config");
  assert.equal(lineName({ tabName: null, spaceName: "", terminalId: "t6" }), "t6");
  assert.equal(lineName({}), "");
});

test("markOf: Herdr's four states give its four shapes (lib/logic.js); an unknown state gives none", () => {
  assert.deepEqual(["working", "idle", "done", "blocked"].map(markOf), ["spinner", "ring", "dot", "bang"]);
  assert.equal(markOf("later-state"), "none");
  assert.equal(markOf(undefined), "none");
});

test("buildTree: one agent line per entry, in input order, with its name, mark and target; order lists the addresses", () => {
  const agents = toAgentEntries(
    [agent("t6", { status: "blocked", tab_name: "fix login" }), agent("t7", { space_name: "notes" })],
    [terminal("t6"), terminal("t7")],
  );
  assert.deepEqual(buildTree({ agents }), {
    lines: [
      { key: "agent:t6", kind: "agent", parts: ["fix login"], depth: 0, mark: "bang", target: { address: "t6", hasPane: true } },
      { key: "agent:t7", kind: "agent", parts: ["notes"], depth: 0, mark: "ring", target: { address: "t7", hasPane: true } },
    ],
    order: ["t6", "t7"],
  });
  assert.deepEqual(buildTree({ agents: [] }), { lines: [], order: [] });
});

test("buildTree: 200 agents give 200 lines; bad input is an error outcome, not a throw", () => {
  const list = Array.from({ length: 200 }, (_, i) => agent(`t${i}`));
  const { lines, order } = buildTree({
    agents: toAgentEntries(
      list,
      list.map((a) => terminal(a.address)),
    ),
  });
  assert.equal(lines.length, 200);
  assert.equal(order.length, 200);
  assert.equal(lines[199].target.address, "t199");
  assert.equal(buildTree({}).kind, "error");
  assert.equal(buildTree(undefined).kind, "error");
});

test("clickAction: agent.focus for an agent with a pane, terminal.peek without one, an error outcome without a target", () => {
  const [line] = buildTree({ agents: toAgentEntries([agent("cao-local/t2")], []) }).lines;
  assert.deepEqual(clickAction(line), { command: "agent.focus", args: { terminal: "cao-local/t2" } });
  assert.deepEqual(clickAction({ ...line, target: { address: "t17", hasPane: false } }), {
    command: "terminal.peek",
    args: { terminal: "t17" },
  });
  assert.equal(clickAction({ kind: "heading" }).kind, "error");
  assert.equal(clickAction(null).kind, "error");
});
