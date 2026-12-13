import assert from "node:assert/strict";
import test from "node:test";
import { parser } from "@lezer/javascript";
import { localIdentifierTail } from "../src/local-identifier-tab.ts";

const ts = parser.configure({ dialect: "ts" });

function complete(marked, override) {
  const pos = marked.indexOf("¦");
  assert.ok(pos >= 0);
  const doc = marked.replace("¦", "");
  const lineStart = doc.lastIndexOf("\n", pos - 1) + 1;
  return localIdentifierTail(override ?? ts.parse(doc), doc.length,
    (from, to) => doc.slice(from, to), lineStart, pos);
}

test("same-document identifiers complete in initializers, assignment, and return", () => {
  assert.equal(complete("const invoiceSubtotal = 34;\nconst total = invoiceSub¦"), "total");
  assert.equal(complete("let invoiceSubtotal = 34;\nactual = invoiceSub¦"), "total");
  assert.equal(complete("export const invoiceSubtotal = 34;\nfunction get() { return invoiceSub¦; }"), "total");
  assert.equal(complete("function invoiceSubtotal() {}\nlet selected = invoiceSub¦"), "total");
  assert.equal(complete("function f() { const invoiceSubtotal = 1;\nreturn invoiceSub¦; }"), "total");
  assert.equal(complete("const invoiceSubtotal = 34;\nconst total = invoiceSubtotal¦"), "");
});

test("conservative local fallback avoids ambiguous, future and hidden-sibling declarations", () => {
  assert.equal(complete("let invoiceSubtotal = 1, invoiceSubregion = 2;\nconst total = invoiceSub¦"), null);
  assert.equal(complete("const total = invoiceSub¦;\nlet invoiceSubtotal = 1;"), null);
  assert.equal(complete("if (true) { const invoiceSubtotal = 1; }\nconst total = invoiceSub¦"), null);
  assert.equal(complete("const invoiceSubtotal = 1;\nconst total = inv¦oiceStub;"), null);
  assert.equal(complete("const invoiceSubtotal = 1;\nconst total = in¦"), null);
});

test("not a language server: only whole bare expression identifiers, not prose or properties", () => {
  for (const expression of ['// return invoiceSub¦', 'const x = "return invoiceSub¦"', 'const x = person.invoiceSub¦',
    'const x: invoiceSub¦ = 1;', 'const invoiceSub¦ = 1;', 'const x = `return invoiceSub¦`',
    'const x = other == invoiceSub¦']) {
    assert.equal(complete("const invoiceSubtotal = 1;\n" + expression), null, expression);
  }
});
test("limits run time on large or not-yet-parsed documents and long lists of declarations", () => {
  const fixture = "const invoiceSubtotal = 1;\nconst total = invoiceSub¦";
  assert.equal(complete(fixture, ts.parse("const")), null);
  assert.equal(complete(" ".repeat(100_001) + fixture), null);
  const declarations = Array.from({length: 250}, (_, i) => "const var"+i+" = 1;").join("\n");
  assert.equal(complete(declarations + "\n" + fixture), null);
});
