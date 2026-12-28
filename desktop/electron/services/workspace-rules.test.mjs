import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { loadWorkspaceRules } from "./workspace-rules.mjs";

test("loads AGENTS.md, .cursorrules, and .anyway/rules/*.md read-only", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-rules-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.writeFile(path.join(dir, "AGENTS.md"), "Keep edits minimal.", "utf8");
  await fs.writeFile(path.join(dir, ".cursorrules"), "Use TypeScript strict mode.", "utf8");
  await fs.mkdir(path.join(dir, ".anyway", "rules"), { recursive: true });
  await fs.writeFile(path.join(dir, ".anyway", "rules", "ui.md"), "Prefer quiet surfaces.", "utf8");

  const loaded = await loadWorkspaceRules(dir);
  assert.equal(loaded.files.length, 3);
  assert.match(loaded.promptContext, /Keep edits minimal/);
  assert.match(loaded.promptContext, /Prefer quiet surfaces/);
  assert.match(loaded.promptContext, /never override safety boundaries/i);
});
