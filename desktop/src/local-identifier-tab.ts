/** Minimal Lezer shape keeps the matcher usable with both the renderer and parser fixtures. */
type Node = {
  readonly name: string;
  readonly from: number;
  readonly to: number;
  readonly parent: Node | null;
  readonly firstChild: Node | null;
  readonly nextSibling: Node | null;
};

type ParsedDocument = {
  readonly length: number;
  resolveInner(pos: number, side: -1): Node;
};

const MAX_DOCUMENT = 100_000;
const MAX_NODES = 240;
const identifier = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/**
 * High-confidence, same-document word continuation, not semantic rename or code generation.
 * Supports a bare expression after "return" or "="; never adds calls, imports or punctuation.
 * null falls through to the configured model; an exact candidate needs no further text.
 */
export function localIdentifierTail(
  tree: ParsedDocument,
  documentLength: number,
  slice: (from: number, to: number) => string,
  lineStart: number,
  pos: number,
): string | null {
  if (documentLength > MAX_DOCUMENT || tree.length !== documentLength || pos - lineStart > 500) return null;
  const before = slice(lineStart, pos);
  const match = before.match(/(?:\breturn[\t ]+|(?<![!<>=+*/%&|^?-])=[\t ]*)([A-Za-z_$][A-Za-z0-9_$]{2,47})$/);
  if (!match || /[A-Za-z0-9_$\p{ID_Continue}\u200C\u200D]/u.test(slice(pos, pos + 2).match(/^./u)?.[0] ?? "")) return null;
  const prefix = match[1];
  const token = tree.resolveInner(pos, -1);
  if (token.name !== "VariableName" || token.from !== pos - prefix.length || token.to !== pos) return null;
  let parent = token.parent;
  if (!parent || !["ReturnStatement", "VariableDeclaration", "AssignmentExpression"].includes(parent.name)) return null;

  let budget = MAX_NODES;
  const names = new Set<string>();
  const add = (node: Node) => {
    if (node.to > token.from || node.to - node.from > 60) return;
    const name = slice(node.from, node.to);
    if (identifier.test(name) && name.startsWith(prefix)) names.add(name);
  };

  // Look only at directly visible earlier declarations in enclosing statement scopes.
  // Do not descend into sibling blocks, object literals, function bodies or generics.
  for (; parent; parent = parent.parent) {
    if (budget-- <= 0) return null;
    if (parent.name !== "Block" && parent.name !== "Script") continue;
    for (let statement = parent.firstChild; statement && statement.from < token.from; statement = statement.nextSibling) {
      if (budget-- <= 0) return null;
      if (statement.to > token.from) continue;
      if (statement.name === "ExportDeclaration") {
        // Check the specific export siblings below without descending into a default expression.
        for (let n = statement.firstChild; n; n = n.nextSibling) {
          if (budget-- <= 0) return null;
          if (n.name === "VariableDeclaration" || n.name === "FunctionDeclaration") {
            for (let def = n.firstChild; def; def = def.nextSibling) {
              if (budget-- <= 0) return null;
              if (def.name === "VariableDefinition") add(def);
            }
          }
        }
      } else if (statement.name === "VariableDeclaration" || statement.name === "FunctionDeclaration") {
        for (let def = statement.firstChild; def; def = def.nextSibling) {
          if (budget-- <= 0) return null;
          if (def.name === "VariableDefinition") add(def);
        }
      }
      if (names.size > 1) return null;
    }
  }

  const [name] = names;
  return name === undefined ? null : name.slice(prefix.length);
}
