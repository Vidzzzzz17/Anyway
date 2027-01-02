import test from "node:test";
import assert from "node:assert/strict";
import { buildChangeLedger, buildFailureFixRequest, buildVerificationPlan, computeLineDelta } from "./verification-plan.mjs";

test("computes accurate line deltas", () => {
  const delta = computeLineDelta("a\nb\nc\n", "a\nx\ny\nc\n");
  assert.deepEqual(delta, { added: 2, removed: 1 });
  assert.deepEqual(computeLineDelta("same", "same"), { added: 0, removed: 0 });
});

test("builds change ledger relative to workspace root", () => {
  const ledger = buildChangeLedger(
    [{ fileName: "/repo/src/utils.ts", before: { content: "export const a = 1;\n" }, content: "export const a = 2;\nexport const b = 3;\n" }],
    "/repo",
    "proposed",
  );
  assert.equal(ledger[0].relative, "src/utils.ts");
  assert.deepEqual({ added: ledger[0].added, removed: ledger[0].removed, status: ledger[0].status }, { added: 2, removed: 1, status: "proposed" });
});

test("selects impacted tests, typecheck, and preview check from graph", () => {
  const plan = buildVerificationPlan({
    changedFiles: ["src/Button.tsx"],
    root: "/repo",
    graph: {
      manifest: { scripts: ["test", "typecheck", "dev"] },
      nodes: [{ id: "src/Button.tsx" }, { id: "src/Card.tsx" }, { id: "src/Card.test.tsx" }],
      edges: [
        { from: "src/Card.tsx", to: "src/Button.tsx", kind: "imports" },
        { from: "src/Card.test.tsx", to: "src/Card.tsx", kind: "imports" },
      ],
    },
  });
  assert.deepEqual(plan.matchedTests, ["src/Card.test.tsx"]);
  assert.equal(plan.requiresPreview, true);
  assert.deepEqual(plan.checks.map((c) => c.id), ["test", "typecheck", "preview"]);
});

test("generates grounded fix request from observed failure", () => {
  const request = buildFailureFixRequest({
    kind: "typecheck",
    originalRequest: "Rename handler prop",
    result: {
      status: "failed",
      exitCode: 2,
      output: "src/App.tsx(12,5): error TS2322",
      locations: [{ relative: "src/App.tsx", line: 12, column: 5 }],
    },
  });
  assert.match(request, /failing typecheck check/);
  assert.match(request, /src\/App\.tsx:12:5/);
  assert.match(request, /Do not edit or weaken tests/);
});
test("repair drafts retain the first error and omit credential-like output", () => {
  const result = { status: "failed", output: [
    "AssertionError: wrong count", "API_KEY=private-fixture", "Authorization: Bearer not-a-real-key",
    "https://user:private@example.com", "sk-abcdefghijklmnop", "x".repeat(8000), "end of test"
  ].join("\n") };
  const prompt = buildFailureFixRequest({ kind: "test", result });
  assert.match(prompt, /AssertionError: wrong count/);
  assert.match(prompt, /end of test/);
  assert.match(prompt, /untrusted/);
  assert.doesNotMatch(prompt, /private-fixture|not-a-real-key|user:private|abcdefghijklmnop/);
  assert.ok(prompt.length <= 3600);
});
