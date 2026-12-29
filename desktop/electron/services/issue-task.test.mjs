import test from "node:test";
import assert from "node:assert/strict";
import { importGitHubIssue, parseIssueReference } from "./issue-task.mjs";

test("parses GitHub issue URLs and shorthand references", () => {
  assert.deepEqual(parseIssueReference("https://github.com/Vidzzzzz17/Anyway/issues/42"), {
    owner: "Vidzzzzz17",
    repo: "Anyway",
    number: 42,
  });
  assert.deepEqual(parseIssueReference("Vidzzzzz17/Anyway#7"), {
    owner: "Vidzzzzz17",
    repo: "Anyway",
    number: 7,
  });
  assert.throws(() => parseIssueReference("not-an-issue"), /Enter a GitHub issue URL/);
});

test("imports public GitHub issue into structured task brief and branch name", async () => {
  const brief = await importGitHubIssue("Vidzzzzz17/Anyway#12", {
    fetchImpl: async () => new Response(JSON.stringify({
      title: "Add keyboard shortcut for preview",
      body: "Support Ctrl+Shift+P.\n- [ ] Opens preview pane\n- [ ] Updates tooltip",
      state: "open",
      html_url: "https://github.com/Vidzzzzz17/Anyway/issues/12",
      labels: [{ name: "enhancement" }],
    }), { status: 200 }),
  });
  assert.equal(brief.suggestedBranch, "anyway/issue-12-add-keyboard-shortcut-for-previe");
  assert.deepEqual(brief.acceptanceCriteria, ["Opens preview pane", "Updates tooltip"]);
  assert.match(brief.prompt, /enhancement/);
});
