// Bundle check: a bundled mod file parses as an ES module, holds no relative import, and never runs the `cao`
// command (every CAO call goes through callCao's curl). Display text naming `cao` is not a call and passes.
import * as espree from "espree";

const isRelative = (node) => typeof node?.value === "string" && node.value.startsWith(".");
const isCao = (node) => node?.type === "Literal" && node.value === "cao";
const isExec = (callee) =>
  (callee.type === "Identifier" && callee.name === "exec") ||
  (callee.type === "MemberExpression" && !callee.computed && callee.property.name === "exec");

function walk(node, visit) {
  if (!node || typeof node.type !== "string") return;
  visit(node);
  for (const [key, value] of Object.entries(node)) {
    if (key === "parent") continue;
    if (Array.isArray(value)) for (const child of value) walk(child, visit);
    else if (value && typeof value === "object") walk(value, visit);
  }
}

// Returns one problem line per finding; an empty list is a pass. name is the path shown in each line.
export function checkBundle(source, name) {
  let ast;
  try {
    ast = espree.parse(source, { ecmaVersion: "latest", sourceType: "module", loc: true });
  } catch (e) {
    return [`${name}: does not parse as a module: ${e.message}`];
  }
  const problems = [];
  walk(ast, (node) => {
    if (/^(Import|ExportNamed|ExportAll)Declaration$|^ImportExpression$/.test(node.type) && isRelative(node.source)) {
      problems.push(`${name}:${node.loc.start.line}: relative import "${node.source.value}"`);
    }
    if (node.type === "CallExpression" && isExec(node.callee)) {
      const [first] = node.arguments;
      if (isCao(first) || node.arguments.some((a) => a.type === "ArrayExpression" && isCao(a.elements[0]))) {
        problems.push(`${name}:${node.loc.start.line}: runs the cao command (use callCao)`);
      }
    }
  });
  return problems;
}
