// The rules of the `tree` layout's Agents section (contract CT2), for the mod tree-side: Herdr's agents() and terminals()
// to agent entries, entries to the lines the mod draws, a line's name and mark, and the command a click runs.
// Why here: pure, so node tests it and the coverage floor reaches it; the mod only draws what these return.
// Never imports Herdr, reads a clock, a file or the network, mutates its arguments or throws: bad input is an outcome.
// Top-level names are unique across lib/*.js (bundle mode puts every shared module in one scope): helpers are
// prefixed `tr`.
import { statusShape } from "./logic.js";

const trText = (v) => (typeof v === "string" && v !== "" ? v : null);
// Herdr names a tab nobody named by its place: 1, 2, ...
const trNumbered = /^\d+$/;

// agentList: agents() (address, status, since, tab_name, space_name, program); terminalList: terminals() (address, cwd,
// parent). terminals() is indexed once by address. Every agents() record has a pane, so hasPane is true.
export function toAgentEntries(agentList, terminalList) {
  const terms = new Map((Array.isArray(terminalList) ? terminalList : []).map((t) => [t?.address, t]));
  return (Array.isArray(agentList) ? agentList : [])
    .filter((a) => trText(a?.address) !== null)
    .map((a) => {
      const t = terms.get(a.address);
      const slash = a.address.lastIndexOf("/");
      return {
        address: a.address,
        machine: slash === -1 ? null : a.address.slice(0, slash),
        terminalId: a.address.slice(slash + 1),
        folder: trText(t?.cwd),
        tabName: trText(a.tab_name),
        spaceName: trText(a.space_name),
        programName: trText(a.program?.name),
        state: a.status,
        since: Number.isFinite(a.since) ? a.since : null,
        parent: trText(t?.parent),
        hasPane: true,
      };
    });
}

// A named tab, else the space name, else the terminal id.
export function lineName(entry) {
  const tab = trText(entry?.tabName);
  if (tab !== null && !trNumbered.test(tab)) return tab;
  return trText(entry?.spaceName) ?? trText(entry?.terminalId) ?? "";
}

// Herdr's state word to one of its four marks (spinner, ring, dot, bang); a word Herdr adds later draws "none".
export const markOf = (state) => statusShape(state);

// input: {agents: AgentEntry[]} (later Units add fields). One agent line per entry, in input order; order is the
// selectable agents' addresses, for setAgentOrder (U4).
export function buildTree(input) {
  if (!Array.isArray(input?.agents)) return { kind: "error", reason: "buildTree: agents is not a list" };
  const lines = input.agents.map((e) => ({
    key: `agent:${e.address}`,
    kind: "agent",
    parts: [lineName(e)],
    depth: 0,
    mark: markOf(e.state),
    target: { address: e.address, hasPane: e.hasPane === true },
  }));
  return { lines, order: input.agents.filter((e) => e.hasPane === true).map((e) => e.address) };
}

// An agent with a Herdr pane is focused; one without is peeked at (Herdr's guide).
export function clickAction(line) {
  const address = trText(line?.target?.address);
  if (address === null) return { kind: "error", reason: "clickAction: the line has no target" };
  return { command: line.target.hasPane ? "agent.focus" : "terminal.peek", args: { terminal: address } };
}
