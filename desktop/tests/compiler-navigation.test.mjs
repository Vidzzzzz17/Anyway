import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeCompilerSymbols } from "../electron/services/compiler-navigation.mjs";
import { runCompilerNavigation } from "../electron/services/compiler-navigation-job.mjs";

const files = [
  { relative: "src/entry.ts", content: "import { calculate as run } from './calc.js';\nrun();\nfunction shadow() { const run = 1; return run; }\n" },
  { relative: "src/calc.ts", content: "export function calculate() { return 1; }\n" },
  { relative: "src/unrelated.ts", content: "export function calculate() { return 2; }\nexport const run = 0;\n" },
  { relative: "other.ts", content: "import { calculate } from './src/calc';\ncalculate();\n" },
];

test("resolves a relative aliased import to the actual definition, not a matching name", () => {
  const result = analyzeCompilerSymbols({ files, active: "src/entry.ts", symbol: "run", line: 2, column: 1, cap: 100 });
  assert.deepEqual(result?.definitions.map(({ relative, spelling }) => [relative, spelling]), [["src/calc.ts", "calculate"]]);
  assert.ok(result.references.every((r) => r.relative !== "src/unrelated.ts" && !(r.relative === "src/entry.ts" && r.line === 3)));
  assert.ok(result.references.some((r) => r.relative === "other.ts" && r.line === 2));
});

test("keeps two declarations with the same name separated by lexical scope", () => {
  const result = analyzeCompilerSymbols({ files, active: "src/entry.ts", symbol: "run", line: 3, column: 43, cap: 100 });
  assert.equal(result?.definitions.length, 1);
  assert.deepEqual(result.definitions.map(({ relative, line }) => [relative, line]), [["src/entry.ts", 3]]);
  assert.ok(result.references.every((r) => r.line === 3 && r.relative === "src/entry.ts"));
});

test("previews imported aliases without changing the source definition or other name matches", () => {
  const result = analyzeCompilerSymbols({ files, active: "src/entry.ts", symbol: "run", line: 2, column: 1, rename: true, cap: 100 });
  assert.deepEqual(result?.renameLocations.map(({ relative, line, spelling }) => [relative, line, spelling]),
    [["src/entry.ts", 1, "run"], ["src/entry.ts", 2, "run"]]);
  assert.ok(files[0].content.includes("run();"));
});

test("guards unsupported imports, stale positions, and capped result sets", () => {
  const inaccessible = [
    { relative: "main.ts", content: "import { foo } from '../outside';\nfoo();" },
    { relative: "../outside.ts", content: "export const foo = 1;" },
  ];
  assert.equal(analyzeCompilerSymbols({ files: inaccessible, active: "main.ts", symbol: "foo", line: 2, column: 1, cap: 100 }), null);
  assert.equal(analyzeCompilerSymbols({ files, active: "src/entry.ts", symbol: "run", line: 2, column: 2, cap: 100 }), null);
  const capped = analyzeCompilerSymbols({ files, active: "src/entry.ts", symbol: "run", line: 2, column: 1, rename: true, cap: 1 });
  assert.equal(capped.renameLocations.length, 1);
  assert.equal(capped.limited, true);
});

test("works in the bounded worker and terminates on timeout", async () => {
  const request = { files, active: "src/entry.ts", symbol: "run", line: 2, column: 1, cap: 100 };
  assert.equal((await runCompilerNavigation(request)).definitions[0].relative, "src/calc.ts");
  assert.equal(await runCompilerNavigation(request, () => true, 0), null);
});
