import assert from "node:assert/strict";
import test from "node:test";
import { analyzeOutline } from "../electron/services/compiler-navigation-outline.mjs";
import { runCompilerNavigation } from "../electron/services/compiler-navigation-job.mjs";
import { emptyHistory, moveInHistory, recordJump } from "../src/navigation-history.ts";

test("worker indexes declaration names and class members with exact locations in unsaved text", async () => {
  const buffer = "// function fake() {}\r\nexport class Builder {\r\n  run() {}\r\n}\r\nconst finish = () => 1;";
  const outline = await runCompilerNavigation({ mode: "outline", extension: "ts", buffer });
  assert.deepEqual(outline, { limited: false, symbols: [
    { name: "Builder", kind: "Class", line: 2, column: 14 },
    { name: "Builder.run", kind: "Method", line: 3, column: 3 },
    { name: "finish", kind: "Function", line: 5, column: 7 },
  ] });
});

test("outline skips fenced Markdown code, other file types and oversized inputs", () => {
  const output = analyzeOutline("md", "# Start\n~~~ts\n## Not a heading\n~~~\n  ### End ###\n");
  assert.deepEqual(output.symbols, [
    { name: "Start", kind: "Heading", line: 1, column: 3 },
    { name: "End", kind: "Heading", line: 5, column: 7 },
  ]);
  assert.equal(analyzeOutline("md", "x".repeat(164_000)), null);
  assert.equal(analyzeOutline("txt", "# Start"), null);
  const many = analyzeOutline("md", "# Item\n".repeat(300));
  assert.equal(many.limited, true);
  assert.equal(many.symbols.length, 250);
});

test("editor history navigates in both directions, drops the forward branch and stays bounded", () => {
  const a = { path: "/a", line: 2, column: 1 };
  const b = { path: "/b", line: 5, column: 7 };
  const c = { path: "/b", line: 8, column: 1 };
  const entered = recordJump(emptyHistory, a, b);
  assert.equal(recordJump(entered, a, a), entered);
  const back = moveInHistory(entered, "back", b);
  assert.deepEqual(back.target, a);
  assert.deepEqual(moveInHistory(back.next, "forward", a).target, b);
  assert.equal(moveInHistory(recordJump(back.next, a, c), "forward", c), undefined);
  assert.equal(moveInHistory(entered, "back", a), undefined);
  let history = emptyHistory;
  for (let line = 1; line < 100; line++) history = recordJump(history, { ...a, line }, b);
  assert.equal(history.back.length, 60);
});
