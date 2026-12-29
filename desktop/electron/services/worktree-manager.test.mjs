import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createTaskWorktree, listWorktrees, removeTaskWorktree } from "./worktree-manager.mjs";

const exec = promisify(execFile);

test("handles non-git folder gracefully", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-wt-nongit-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const listed = await listWorktrees(dir);
  assert.equal(listed.isRepo, false);
  assert.deepEqual(listed.worktrees, []);
});

test("creates, lists, and removes an isolated managed worktree", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-wt-repo-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));

  await exec("git", ["init"], { cwd: dir });
  await exec("git", ["config", "user.email", "test@example.com"], { cwd: dir });
  await exec("git", ["config", "user.name", "Test"], { cwd: dir });
  await fs.writeFile(path.join(dir, "README.md"), "hello\n", "utf8");
  await exec("git", ["add", "README.md"], { cwd: dir });
  await exec("git", ["commit", "-m", "init"], { cwd: dir });

  const created = await createTaskWorktree(dir, "Add Auth Flow");
  assert.equal(created.branch, "anyway/add-auth-flow");
  assert.ok(created.path.includes(".anyway-worktrees"));

  const listed = await listWorktrees(dir);
  assert.equal(listed.isRepo, true);
  assert.equal(listed.worktrees.length, 2);
  const managed = listed.worktrees.find((item) => item.managed);
  assert.ok(managed);
  assert.equal(managed.branch, "anyway/add-auth-flow");

  await assert.rejects(() => removeTaskWorktree(dir, dir), /Anyway-managed/);
  const removed = await removeTaskWorktree(dir, created.path);
  assert.equal(removed.removed, true);
});
