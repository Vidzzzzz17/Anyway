import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { listWorkflows } from "./workflows.mjs";

test("returns built-in and workspace markdown workflows", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-wf-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.mkdir(path.join(dir, ".anyway", "workflows"), { recursive: true });
  await fs.writeFile(
    path.join(dir, ".anyway", "workflows", "ship-notes.md"),
    "---\ndescription: Write crisp release notes\n---\nSummarize user-facing changes.",
    "utf8",
  );
  const list = await listWorkflows(dir);
  assert.ok(list.some((item) => item.id === "fix-failing-test"));
  const custom = list.find((item) => item.id === "custom-ship-notes");
  assert.ok(custom);
  assert.equal(custom.description, "Write crisp release notes");
  assert.equal(custom.prompt, "Summarize user-facing changes.");
});
