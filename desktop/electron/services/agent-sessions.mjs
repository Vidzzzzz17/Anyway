import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DEFAULT_AGENT_GRANTS } from "./agent-permissions.mjs";

const MAX_SESSIONS = 100;
const MAX_EVENTS = 80;
const cleanText = (value, limit = 500) => String(value ?? "").slice(0, limit);

function inProject(session, project) {
  if (project === undefined) return true;
  if (!project || !session.project) return !project && !session.project;
  return path.relative(session.project, project) === "";
}

export function createAgentSessionStore(directory) {
  const file = path.join(directory, "agent-sessions.json");
  let queue = Promise.resolve();

  async function readAll() {
    try {
      const parsed = JSON.parse(await fs.readFile(file, "utf8"));
      return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === "string") : [];
    } catch (error) {
      if (error?.code === "ENOENT") return [];
      throw new Error("Anyway could not read its local agent task history.");
    }
  }

  function mutate(change) {
    const operation = queue.then(async () => {
      const sessions = await readAll();
      const result = await change(sessions);
      await fs.mkdir(directory, { recursive: true });
      const temporary = `${file}.${process.pid}.tmp`;
      await fs.writeFile(temporary, JSON.stringify(sessions.slice(0, MAX_SESSIONS), null, 2), "utf8");
      await fs.rename(temporary, file);
      return result;
    });
    queue = operation.catch(() => {});
    return operation;
  }

  return {
    async create(input) {
      const now = new Date().toISOString();
      const session = {
        id: randomUUID(),
        request: cleanText(input.request, 16_000),
        queueId: input.queueId ? cleanText(input.queueId, 80) : null,
        mode: input.mode === "Plan" ? "Plan" : "Agent",
        project: cleanText(input.project, 500),
        provider: cleanText(input.provider, 40),
        model: cleanText(input.model, 256),
        status: "running",
        permissionScopes: input.promptOnly ? [] : [...DEFAULT_AGENT_GRANTS],
        promptOnly: !!input.promptOnly,
        policy: "review-first-v1",
        createdAt: now,
        updatedAt: now,
        events: [{ at: now, kind: "started", label: "Task started" }],
        result: null,
        error: null,
      };
      await mutate((sessions) => sessions.unshift(session));
      return session;
    },

    async checkpoint(id, event) {
      return mutate((sessions) => {
        const session = sessions.find((item) => item.id === id);
        if (!session || session.status !== "running") return null;
        const at = new Date().toISOString();
        session.events.push({
          at,
          kind: cleanText(event.kind, 32) || "progress",
          label: cleanText(event.label, 240) || "Working",
        });
        session.events = session.events.slice(-MAX_EVENTS);
        session.updatedAt = at;
        return session;
      });
    },

    async finish(id, result) {
      return mutate((sessions) => {
        const session = sessions.find((item) => item.id === id);
        if (!session) return null;
        const at = new Date().toISOString();
        session.status = "completed";
        session.updatedAt = at;
        session.result = {
          summary: cleanText(result?.summary, 400),
          changedFiles: Array.isArray(result?.files) ? result.files.length : 0,
          plan: Array.isArray(result?.plan) ? result.plan.slice(0, 6).map((step) => cleanText(step, 180)) : [],
        };
        session.events.push({ at, kind: "completed", label: session.result.changedFiles ? "Task proposal ready for review" : "Answer ready" });
        session.events = session.events.slice(-MAX_EVENTS);
        return session;
      });
    },

    async fail(id, error, cancelled = false) {
      return mutate((sessions) => {
        const session = sessions.find((item) => item.id === id);
        if (!session) return null;
        const at = new Date().toISOString();
        session.status = cancelled ? "cancelled" : "failed";
        session.updatedAt = at;
        session.error = cleanText(error, 500);
        session.events.push({
          at,
          kind: cancelled ? "cancelled" : "failed",
          label: cancelled ? "Task cancelled" : "Task stopped with an error",
        });
        session.events = session.events.slice(-MAX_EVENTS);
        return session;
      });
    },

    async recoverInterrupted() {
      return mutate((sessions) => {
        const at = new Date().toISOString();
        let recovered = 0;
        for (const session of sessions) {
          if (session.status !== "running") continue;
          session.status = "failed";
          session.updatedAt = at;
          session.error = "Anyway closed before this task completed. Run it again to continue.";
          session.events.push({ at, kind: "interrupted", label: "Task interrupted when Anyway closed" });
          session.events = session.events.slice(-MAX_EVENTS);
          recovered++;
        }
        return recovered;
      });
    },

    async list(limit = 30, project) {
      return (await readAll()).filter((item) => inProject(item, project)).slice(0, Math.max(1, Math.min(50, Number(limit) || 30))).map((item) => ({
        id: item.id,
        request: item.request,
        mode: item.mode,
        project: item.project,
        promptOnly: !!item.promptOnly,
        provider: item.provider,
        model: item.model,
        status: item.status,
        permissionScopes: item.permissionScopes ?? [...DEFAULT_AGENT_GRANTS],
        policy: item.policy ?? "review-first-v1",
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        result: item.result,
        error: item.error,
        events: item.events,
      }));
    },

    async get(id, project) {
      return (await readAll()).find((item) => item.id === id && inProject(item, project)) ?? null;
    },
  };
}
