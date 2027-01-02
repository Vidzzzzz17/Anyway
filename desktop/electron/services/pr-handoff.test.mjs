import test from "node:test";
import assert from "node:assert/strict";
import { buildPrHandoff } from "./pr-handoff.mjs";

test("builds honest PR draft with observed verification evidence and gh command", async () => {
  const draft = await buildPrHandoff({
    workspace: "",
    baseBranch: "main",
    session: { request: "Add dark mode toggle", result: { summary: "Added persistent dark mode toggle" } },
    artifact: {
      plan: [{ title: "Add theme hook", status: "done" }, { title: "Check mobile layout", status: "pending" }],
      changes: [{ relative: "src/theme.ts", added: 18, removed: 2, status: "accepted" }],
      verifications: [{ kind: "test", status: "passed", exitCode: 0, summary: "All 12 tests passed" }],
    },
  });
  assert.equal(draft.verifiedPassed, true);
  assert.match(draft.title, /dark mode toggle/i);
  assert.match(draft.body, /\[x\] Add theme hook/);
  assert.match(draft.body, /`src\/theme\.ts` \(\+18 \/ -2, accepted\)/);
  assert.match(draft.body, /\*\*test\*\*: passed \(exit 0\)/);
  assert.match(draft.command, /^gh pr create --base main/);
});
test("a prior pass cannot hide a newer failure or a failed independent check", async () => {
  const testPass = { kind: "test", status: "passed", exitCode: 0 };
  const testFail = { kind: "test", status: "failed", exitCode: 1 };
  const lintPass = { kind: "lint", status: "passed", exitCode: 0 };
  const bad = await buildPrHandoff({ artifact: { verifications: [lintPass, testFail, testPass] } });
  assert.equal(bad.verifiedPassed, false);
  assert.doesNotMatch(bad.body, /\*\*test\*\*: passed/);
  const good = await buildPrHandoff({ artifact: { verifications: [testPass, testFail, lintPass] } });
  assert.equal(good.verifiedPassed, true);
  assert.equal((await buildPrHandoff({ artifact: { verifications: [] } })).verifiedPassed, false);
});
