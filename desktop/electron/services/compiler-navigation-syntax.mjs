import ts from "typescript";

const scriptKinds = new Map([
  ["js", ts.ScriptKind.JS], ["mjs", ts.ScriptKind.JS], ["cjs", ts.ScriptKind.JS],
  ["jsx", ts.ScriptKind.JSX], ["ts", ts.ScriptKind.TS], ["mts", ts.ScriptKind.TS],
  ["cts", ts.ScriptKind.TS], ["tsx", ts.ScriptKind.TSX],
]);
const maxBuffer = 160 * 1024;

export function validSyntaxRequest(extension, buffer) {
  return scriptKinds.has(extension) && typeof buffer === "string" &&
    buffer.length <= maxBuffer && Buffer.byteLength(buffer) <= maxBuffer;
}

export function analyzeSyntax(extension, buffer) {
  if (!validSyntaxRequest(extension, buffer)) return null;
  // Parse only the supplied text. No disk, packages, config, model, or project code execution.
  const source = ts.createSourceFile("editor." + extension, buffer,
    ts.ScriptTarget.Latest, false, scriptKinds.get(extension));
  return source.parseDiagnostics.slice(0, 40).map(({ start = 0, length = 0, code, messageText }) => ({
    from: Math.min(buffer.length, start),
    to: Math.min(buffer.length, start + length),
    code,
    message: ts.flattenDiagnosticMessageText(messageText, "\n").slice(0, 480),
  }));
}
