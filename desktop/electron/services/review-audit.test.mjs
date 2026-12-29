import test from "node:test";
import assert from "node:assert/strict";
import { auditProposedChanges } from "./review-audit.mjs";

test("redacts credential-like values and flags high-severity patterns in added lines only", () => {
  const fakeKey = "sk-" + "a".repeat(28);
  const audit = auditProposedChanges([
    {
      fileName: "/repo/src/helper.ts",
      before: { content: "export const ok = true;\n" },
      content: `export const ok = true;\nconst token = "${fakeKey}";\neval("x");\n`,
    },
    {
      fileName: "/repo/src/helper.test.ts",
      before: { content: "test('a', () => {});\n" },
      content: "test('a', () => {});\ntest('b', () => {});\n",
    },
  ], "/repo");

  assert.equal(audit.passed, false);
  assert.equal(audit.counts.high, 2);
  assert.equal(audit.touchedTests, 1);
  assert.ok(!JSON.stringify(audit).includes(fakeKey));
  assert.ok(audit.findings.some((f) => f.excerpt === "[redacted credential-like value]"));
});

test("passes cleanly when no risky patterns are added", () => {
  const audit = auditProposedChanges([
    {
      fileName: "/repo/src/math.ts",
      before: { content: "export const add = (a: number, b: number) => a + b;\n" },
      content: "export const add = (a: number, b: number) => a + b;\nexport const sub = (a: number, b: number) => a - b;\n",
    },
  ], "/repo");
  assert.equal(audit.passed, true);
  assert.equal(audit.counts.total, 0);
});
