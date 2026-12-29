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
