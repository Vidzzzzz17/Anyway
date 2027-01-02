import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createTaskArtifactStore } from "./task-artifacts.mjs";

test("persists plan, research, changes, verifications, and checkpoints", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-artifacts-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const store = createTaskArtifactStore(dir);

  await store.savePlan("s1", [
    { id: "step-1", title: "Inspect module", role: "explorer", status: "pending", files: ["src/a.ts"] },
  ]);
  await store.updatePlanStep("s1", "step-1", "done");
  await store.saveResearch("s1", { totalMs: 42, stack: ["React"], roles: [{ role: "architect", label: "Mapped", status: "done", durationMs: 20 }] });
  await store.saveChanges("s1", [{ fileName: "/repo/src/a.ts", relative: "src/a.ts", added: 3, removed: 1, status: "proposed" }]);
  await store.recordVerification("s1", { kind: "test", status: "passed", exitCode: 0, summary: "All passed" });
  await store.saveCheckpoint("s1", { phase: "review", request: "Fix bug", mode: "Agent", activeFile: "src/a.ts", completedRoles: ["architect"] });

  const loaded = await store.get("s1");
  assert.equal(loaded.plan[0].status, "done");
  assert.equal(loaded.research.stack[0], "React");
  assert.equal(loaded.changes[0].added, 3);
  assert.equal(loaded.verifications[0].status, "passed");
  assert.equal(loaded.checkpoint.phase, "review");
});
test("accepting or undoing edits invalidates older verification evidence", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-evidence-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const store = createTaskArtifactStore(dir);
  for (const status of ["accepted", "undone"]) {
    const item = await store.recordVerification("task", { kind: "lint", status: "passed", exitCode: 0 });
    assert.equal(item.verifications[0].kind, "lint");
    const updated = await store.saveChanges("task", [{ fileName: "sample.ts", status }]);
    assert.deepEqual(updated.verifications, []);
  }
});
