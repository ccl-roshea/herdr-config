// A static check over the smoke-test modules and scripts/window.mjs (BR1.6, BR1.4). It parses one module with
// espree and lists:
//  - every child_process starter named outside the one spawner and the two read-only operator reads (a name,
//    not only a call: an alias or a default parameter would carry the starter out of the allowed function);
//  - every way of ending a process by name: a "kill" program argument, a pkill or killall string, or a
//    kill(...) whose first argument is not a variable named pid;
//  - every line naming a program the smoke test never runs (FORBIDDEN).
import * as espree from "espree";

export const SPAWN_ALLOWED = ["runIso", "readOperatorCore", "readOperatorHome"];
const STARTERS = new Set(["spawn", "spawnSync", "execFile", "execFileSync", "exec", "execSync", "fork"]);
const BY_NAME = /\b(pkill|killall)\b/;

const functionName = (node, parent) => {
  if (node.type === "FunctionDeclaration") return node.id?.name;
  if (["ArrowFunctionExpression", "FunctionExpression"].includes(node.type) && parent?.type === "VariableDeclarator") return parent.id.name;
  return undefined;
};

const where = (node) => `line ${node.loc.start.line}`;

function killProblem(node) {
  const callee = node.callee;
  const name = callee.type === "MemberExpression" ? callee.property.name : callee.name;
  if (name !== "kill") return null;
  const first = node.arguments[0];
  return first?.type === "Identifier" && first.name === "pid" ? null : `${where(node)}: kill() must name a variable pid, never a name`;
}

function literalProblem(node) {
  const text = node.type === "Literal" ? node.value : node.quasis.map((q) => q.value.cooked).join("");
  if (typeof text !== "string") return null;
  if (text === "kill") return `${where(node)}: "kill" as a program argument ends a process by name`;
  return BY_NAME.test(text) ? `${where(node)}: ${text.match(BY_NAME)[1]} ends processes by name` : null;
}

// Programs the smoke test never runs (BR2.1): a name anywhere in the source, comments included, fails.
const FORBIDDEN = /\b(Hyprland|ydotool|dotool|wlrctl|Xvfb|xdotool)\b/;

const forbiddenProblems = (source, file) =>
  source.split("\n").flatMap((line, i) => {
    const m = line.match(FORBIDDEN);
    return m ? [`${file} line ${i + 1}: ${m[1]} is never run by the smoke test`] : [];
  });

// spawners: the functions allowed to start a process; scripts/window.mjs adds its own one, runWindow.
export function guardProblems(source, file, spawners = SPAWN_ALLOWED) {
  const ast = espree.parse(source, { ecmaVersion: "latest", sourceType: "module", loc: true });
  const problems = forbiddenProblems(source, file);
  const visit = (node, parent, allowed) => {
    if (!node || typeof node.type !== "string") return;
    if (node.type === "ImportDeclaration") return;
    const inside = allowed || spawners.includes(functionName(node, parent));
    if (node.type === "Identifier" && STARTERS.has(node.name) && !inside)
      problems.push(`${file} ${where(node)}: ${node.name} outside ${spawners.join(", ")}`);
    if (node.type === "CallExpression") problems.push(...[killProblem(node)].filter(Boolean).map((p) => `${file} ${p}`));
    if (node.type === "Literal" || node.type === "TemplateLiteral")
      problems.push(...[literalProblem(node)].filter(Boolean).map((p) => `${file} ${p}`));
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach((c) => visit(c, node, inside));
      else if (child && typeof child === "object") visit(child, node, inside);
    }
  };
  visit(ast, null, false);
  return problems;
}
