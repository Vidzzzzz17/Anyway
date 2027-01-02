import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const MAX_ITEMS = 60;
const VALID_STATUS = new Set(["queued", "running", "review", "completed", "failed", "cancelled"]);
const clean = (value, limit = 400) => String(value ?? "").trim().slice(0, limit);

/**
 * Durable local task queue (Codex/Devin-style backlog).
 * Never executes queued tasks silently — users explicitly start or resume each item.
 */
export function createTaskQueueStore(directory) {
  const file = path.join(directory, "task-queue.json");
  let queue = Promise.resolve();

  async function readAll() {
    try {
      const parsed = JSON.parse(await fs.readFile(file, "utf8"));
      return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === "string") : [];
    } catch (error) {
      if (error?.code === "ENOENT") return [];
      throw new Error("Anyway could not read its local task queue.");
    }
  }

  function mutate(change) {
    const op = queue.then(async () => {
      const items = await readAll();
      const result = await change(items);
      await fs.mkdir(directory, { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(items.slice(0, MAX_ITEMS), null, 2), "utf8");
      await fs.rename(tmp, file);
      return result;
    });
    queue = op.catch(() => {});
    return op;
  }

  const matches = (item, project) => project === undefined ||
    (project && item.project ? path.relative(item.project, project) === "" : !project && !item.project);
  return {
    async list(project) {
      return (await readAll()).filter((item) => matches(item, project));
    },

    async add(input) {
      const prompt = clean(input?.prompt, 16_000);
      if (String(input?.prompt ?? "").trim().length > 16_000) throw new Error("Limit queued tasks to 16,000 characters.");
      if (prompt.length < 4) throw new Error("Enter a short task description before queueing it.");
      const now = new Date().toISOString();
      const item = {
        id: randomUUID(),
        project: String(input?.project ?? ""),
        title: clean(input?.title || prompt.split(/\r?\n/)[0], 100),
        prompt,
        source: clean(input?.source || "manual", 40),
        branch: input?.branch ? clean(input.branch, 80) : null,
        status: "queued",
        createdAt: now,
        updatedAt: now,
      };
      await mutate((items) => {
        if (items.length >= MAX_ITEMS) throw new Error("Queue full. Remove an old task before adding another.");
        items.push(item);
      });
      return item;
    },

    async recoverInterrupted() {
      return mutate((items) => {
        for (const item of items) {
          if (item.status === "running" || item.status === "review") {
            item.status = "queued";
            item.updatedAt = new Date().toISOString();
          }
        }
      });
    },

    async start(id, project, sessionId, prompt) {
      return mutate((items) => {
        const found = items.find((item) => item.id === id && matches(item, project));
        if (!found || !sessionId) throw new Error("This queued task is unavailable in this workspace.");
        if (found.status === "running") throw new Error("This task is already running.");
        if (prompt !== undefined && found.prompt !== prompt.trim()) throw new Error("This task changed. Reopen it in Workspace Hub.");
        found.sessionId = sessionId;
        found.status = "running";
        found.updatedAt = new Date().toISOString();
        return found;
      });
    },

    // A stale run cannot update an item that was retried in a newer session.
    async finishRun(sessionId, status, expected) {
      if (!sessionId || !VALID_STATUS.has(status)) return null;
      return mutate((items) => {
        const item = items.find((entry) => entry.sessionId === sessionId);
        if (!item || (expected && item.status !== expected)) return null;
        item.status = status;
        item.updatedAt = new Date().toISOString();
        return item;
      });
    },

    async updateStatus(id, status, project) {
      if (!VALID_STATUS.has(status)) throw new Error("Invalid task queue status.");
      return mutate((items) => {
        const found = items.find((item) => item.id === id && matches(item, project));
        if (!found) return null;
        found.status = status;
        found.updatedAt = new Date().toISOString();
        return found;
      });
    },

    async remove(id, project) {
      return mutate((items) => {
        const index = items.findIndex((item) => item.id === id && matches(item, project));
        if (index < 0) return false;
        items.splice(index, 1);
        return true;
      });
    },
  };
}
