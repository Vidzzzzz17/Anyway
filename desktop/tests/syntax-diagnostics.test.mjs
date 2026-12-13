import assert from "node:assert/strict";
import test from "node:test";
import { runCompilerNavigation } from "../electron/services/compiler-navigation-job.mjs";
import { analyzeSyntax } from "../electron/services/compiler-navigation-syntax.mjs";

test("the compiler worker finds current-buffer syntax errors and clears them after correction", async () => {
  const broken = "export const line = 1;\nexport const value: number = ;";
  const diagnostics = await runCompilerNavigation({ mode: "syntax", extension: "ts", buffer: broken });
  assert.deepEqual(diagnostics?.map(({ from, to, code }) => [from, to, code]),
    [[broken.lastIndexOf(";"), broken.length, 1109]]);
  assert.deepEqual(await runCompilerNavigation({
    mode: "syntax", extension: "ts", buffer: broken.replace("= ;", "= 2;"),
  }), []);
});

test("supports JSX dialects and does not resolve imports or claim type checking", () => {
  assert.deepEqual(analyzeSyntax("tsx", 'const el = <div id="t" />'), []);
  assert.deepEqual(analyzeSyntax("ts", 'import "./absent"; const value: number = "not a number";'), []);
  assert.equal(analyzeSyntax("json", "{}"), null);
  assert.equal(analyzeSyntax("ts", "x".repeat(160 * 1024 + 1)), null);
  assert.equal(analyzeSyntax("ts", "雪".repeat(55_000)), null);
});

test("returns at most forty errors with in-bounds positions", () => {
  const buffer = "let a = ;\n".repeat(60);
  const diagnostics = analyzeSyntax("js", buffer);
  assert.equal(diagnostics.length, 40);
  assert(diagnostics.every((row) => row.from >= 0 && row.to >= row.from && row.to <= buffer.length));
});
