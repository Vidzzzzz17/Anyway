import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createAgentSessionStore } from "./agent-sessions.mjs";

test("persists task lifecycle and checkpoints across store instances", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "anyway-agent-sessions-"));
  try {
    const store = createAgentSessionStore(directory);
    const created = await store.create({
      request: "Implement a reliable settings migration",
      mode: "Agent",
      project: "/workspace/example",
      provider: "ollama",
      model: "qwen2.5-coder:7b",
    });
    await store.checkpoint(created.id, { kind: "read", label: "Reading settings.mjs" });
    await store.finish(created.id, {
      summary: "Prepared a migration proposal",
      plan: ["Inspect settings", "Add migration", "Verify behavior"],
      files: [{ fileName: "settings.mjs" }],
    });

    const reopened = createAgentSessionStore(directory);
    const session = await reopened.get(created.id);
    assert.equal(session.status, "completed");
    assert.equal(session.result.changedFiles, 1);
    assert.equal(session.events.some((event) => event.label === "Reading settings.mjs"), true);
    assert.equal((await reopened.list())[0].id, created.id);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("records failures and user cancellation as distinct terminal states", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "anyway-agent-sessions-"));
  try {
    const store = createAgentSessionStore(directory);
    const failed = await store.create({ request: "Fix the failing build command" });
    const cancelled = await store.create({ request: "Investigate the slow test suite" });
    await store.fail(failed.id, "Provider unavailable");
    await store.fail(cancelled.id, "Task cancelled by the user.", true);
    assert.equal((await store.get(failed.id)).status, "failed");
    assert.equal((await store.get(cancelled.id)).status, "cancelled");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("bounds persisted history and event logs", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "anyway-agent-sessions-"));
  try {
    const store = createAgentSessionStore(directory);
    const session = await store.create({ request: "Inspect a project" });
    for (let index = 0; index < 100; index++) {
      await store.checkpoint(session.id, { kind: "search", label: `Search ${index}` });
    }
    const saved = await store.get(session.id);
    assert.equal(saved.events.length, 80);
    assert.equal((await store.list(1)).length, 1);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("marks in-flight tasks as interrupted after an application restart", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "anyway-agent-sessions-"));
  try {
    const firstRun = createAgentSessionStore(directory);
    const running = await firstRun.create({ request: "Refactor the workspace index" });
    const secondRun = createAgentSessionStore(directory);
    assert.equal(await secondRun.recoverInterrupted(), 1);
    const recovered = await secondRun.get(running.id);
    assert.equal(recovered.status, "failed");
    assert.match(recovered.error, /closed before this task completed/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
