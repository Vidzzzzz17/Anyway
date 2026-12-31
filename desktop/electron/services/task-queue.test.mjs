import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createTaskQueueStore } from "./task-queue.mjs";

test("persists task queue add, status update, and remove", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-queue-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const store = createTaskQueueStore(dir);

  const item = await store.add({ title: "Fix nav bug", prompt: "Fix mobile nav overflow", source: "issue", branch: "anyway/issue-9" });
  assert.equal(item.status, "queued");
  await store.updateStatus(item.id, "running");
  let list = await store.list();
  assert.equal(list[0].status, "running");
  await store.remove(item.id);
  list = await store.list();
  assert.equal(list.length, 0);
});
test("queue reads and edits stay in the current project", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-queue-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const store = createTaskQueueStore(dir);
  const a = path.join(dir, "a");
  const b = path.join(dir, "b");
  const item = await store.add({ prompt: "Fix preview", project: a });
  assert.deepEqual(await store.list(b), []);
  assert.equal(await store.updateStatus(item.id, "running", b), null);
  assert.equal(await store.remove(item.id, b), false);
  assert.equal((await store.list(a))[0].status, "queued");
});
