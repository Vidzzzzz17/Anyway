import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createTaskQueueStore } from "../electron/services/task-queue.mjs";
import { scopeRequest } from "../electron/services/request-policy.mjs";

test("queue scopes retries by folder, original prompt and session", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "anyway-queue-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const queue = createTaskQueueStore(root);
  const { id, prompt } = await queue.add({ project: root, prompt: "Build a form" });
  const other = path.join(root, "other");
  assert.deepEqual(await queue.list(other), []);
  await assert.rejects(queue.start(id, other, "s0", prompt), /unavailable/);
  await assert.rejects(queue.start(id, root, "s0", "another task"), /changed/);
  await queue.start(id, root, "s1", prompt);
  await assert.rejects(queue.start(id, root, "s2", prompt), /already running/);
  await queue.finishRun("s1", "review");
  const reopened = createTaskQueueStore(root);
  await reopened.recoverInterrupted();
  assert.equal((await reopened.list(root))[0].status, "queued");
  await reopened.start(id, root, "s2", prompt);
  assert.equal(await reopened.finishRun("s1", "completed"), null);
  await reopened.finishRun("s2", "review");
  await reopened.finishRun("s2", "completed");
  assert.equal(await reopened.finishRun("s2", "queued", "review"), null);
  assert.equal((await reopened.list(root))[0].status, "completed");
});

test("plan and prompt-only cannot complete a queued build", () => {
  const task = { request: "Build a form", mode: "Agent", queueId: "task" };
  assert.equal(scopeRequest(task).queueId, "task");
  assert.equal(scopeRequest({ ...task, mode: "Plan" }).queueId, undefined);
  assert.equal(scopeRequest({ ...task, promptOnly: true }).queueId, undefined);
});
