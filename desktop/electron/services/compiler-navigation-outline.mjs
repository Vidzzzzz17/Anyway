import ts from "typescript";

const scriptKinds = new Map([
  ["js", ts.ScriptKind.JS], ["mjs", ts.ScriptKind.JS], ["cjs", ts.ScriptKind.JS],
  ["jsx", ts.ScriptKind.JSX], ["ts", ts.ScriptKind.TS], ["mts", ts.ScriptKind.TS],
  ["cts", ts.ScriptKind.TS], ["tsx", ts.ScriptKind.TSX],
]);
const maxBytes = 160 * 1024;
const maxSymbols = 250;

export function analyzeOutline(extension, buffer) {
  if ((!scriptKinds.has(extension) && extension !== "md" && extension !== "markdown") ||
      typeof buffer !== "string" || buffer.length > maxBytes || Buffer.byteLength(buffer) > maxBytes) return null;

  const symbols = [];
  let limited = false;
  function add(name, kind, line, column) {
    if (!name) return;
    if (symbols.length >= maxSymbols) { limited = true; return; }
    symbols.push({ name: name.slice(0, 100), kind, line, column });
  }
  if (!scriptKinds.has(extension)) {
    let fence = null;
    const rows = buffer.split(/\r\n|[\r\n]/);
    for (let index = 0; index < rows.length && !limited; index++) {
      const row = rows[index];
      const marker = /^( {0,3})(`{3,}|~{3,})(.*)$/.exec(row);
      if (marker) {
        if (!fence) fence = marker[2];
        else if (marker[2][0] === fence[0] && marker[2].length >= fence.length && !marker[3].trim()) fence = null;
        continue;
      }
      if (fence) continue;
      const heading = /^( {0,3}#{1,6}[ \t]+)(\S.*)$/.exec(row);
      if (heading) add(heading[2].replace(/[ \t]+#+[ \t]*$/, "").trim(), "Heading", index + 1, heading[1].length + 1);
    }
    return { symbols, limited };
  }
  const source = ts.createSourceFile("editor." + extension, buffer, ts.ScriptTarget.Latest, false, scriptKinds.get(extension));
  function named(node, kind, parent = "") {
    const name = node.name;
    if (!name || (!ts.isIdentifier(name) && !ts.isPrivateIdentifier(name) &&
        !ts.isStringLiteral(name) && !ts.isNumericLiteral(name))) return "";
    const spelling = name.text;
    if (!spelling || /[\r\n]/.test(spelling)) return "";
    const point = source.getLineAndCharacterOfPosition(name.getStart(source));
    const qualified = parent ? parent + "." + spelling : spelling;
    add(qualified, kind, point.line + 1, point.character + 1);
    return qualified;
  }
  for (const node of source.statements) {
    if (limited) break;
    if (ts.isFunctionDeclaration(node)) named(node, "Function");
    else if (ts.isTypeAliasDeclaration(node)) named(node, "Type");
    else if (ts.isEnumDeclaration(node)) named(node, "Enum");
    else if (ts.isModuleDeclaration(node)) named(node, "Namespace");
    else if (ts.isVariableStatement(node)) {
      for (const declaration of node.declarationList.declarations) {
        if (limited) break;
        const init = declaration.initializer;
        named(declaration, init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) ? "Function" : "Variable");
      }
    } else if (ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node)) {
      const parent = named(node, ts.isClassDeclaration(node) ? "Class" : "Interface");
      if (parent) for (const member of node.members) {
        if (limited) break;
        if (ts.isMethodDeclaration(member) || ts.isMethodSignature(member)) named(member, "Method", parent);
        else if (ts.isPropertyDeclaration(member) || ts.isPropertySignature(member) ||
                 ts.isGetAccessorDeclaration(member) || ts.isSetAccessorDeclaration(member)) named(member, "Property", parent);
      }
    }
  }
  return { symbols, limited };
}
