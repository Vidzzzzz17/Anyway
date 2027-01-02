import fs from "node:fs/promises";
import path from "node:path";

const MAX_RECORDS = 100;
const MAX_VERIFICATIONS = 20;
const MAX_PLAN_STEPS = 12;
const MAX_CHANGES = 40;
const clean = (value, limit = 400) => String(value ?? "").slice(0, limit);

function emptyArtifact(sessionId) {
  return {
    sessionId: clean(sessionId, 128),
    updatedAt: new Date().toISOString(),
    plan: [],
    research: null,
    changes: [],
    verifications: [],
    checkpoint: null,
  };
}

/**
 * Durable store for structured task artifacts (plan, research brief, change ledger,
 * observed verification evidence, and resumable checkpoints) keyed by session ID.
 * Atomic temp-file writes prevent partial corruption on crash.
 */
export function createTaskArtifactStore(directory) {
  const file = path.join(directory, "agent-artifacts.json");
  let queue = Promise.resolve();

  async function readAll() {
    try {
      const parsed = JSON.parse(await fs.readFile(file, "utf8"));
      return Array.isArray(parsed)
        ? parsed.filter((item) => item && typeof item.sessionId === "string")
        : [];
    } catch (error) {
      if (error?.code === "ENOENT") return [];
      throw new Error("Anyway could not read its local task artifacts.");
    }
  }

  function mutate(change) {
    const op = queue.then(async () => {
      const records = await readAll();
      const result = await change(records);
      await fs.mkdir(directory, { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(records.slice(0, MAX_RECORDS), null, 2), "utf8");
      await fs.rename(tmp, file);
      return result;
    });
    queue = op.catch(() => {});
    return op;
  }

  function upsert(records, sessionId) {
    const id = clean(sessionId, 128);
    const index = records.findIndex((item) => item.sessionId === id);
    if (index >= 0) {
      const [found] = records.splice(index, 1);
      records.unshift(found);
      return found;
    }
    const created = emptyArtifact(id);
    records.unshift(created);
    return created;
  }

  return {
    async get(sessionId) {
      const id = clean(sessionId, 128);
      return (await readAll()).find((item) => item.sessionId === id) ?? null;
    },

    async list(limit = 30) {
      return (await readAll()).slice(0, Math.max(1, Math.min(MAX_RECORDS, Number(limit) || 30)));
    },

    async saveResearch(sessionId, research) {
      if (!sessionId) return null;
      return mutate((records) => {
        const record = upsert(records, sessionId);
        record.research = {
          totalMs: Number(research?.totalMs) || 0,
          stack: Array.isArray(research?.stack) ? research.stack.slice(0, 10).map((s) => clean(s, 40)) : [],
          summary: research?.summary ?? { files: 0, localImports: 0, unresolvedImports: 0, packages: 0 },
          roles: Array.isArray(research?.roles)
            ? research.roles.slice(0, 6).map((r) => ({
                role: clean(r.role, 24),
                label: clean(r.label, 120),
                status: clean(r.status, 24),
                durationMs: Number(r.durationMs) || 0,
                error: r.error ? clean(r.error, 200) : null,
              }))
            : [],
          candidateTests: Array.isArray(research?.candidateTests)
            ? research.candidateTests.slice(0, 8).map((t) => clean(t.path ?? t, 240))
            : [],
          availableChecks: Array.isArray(research?.availableChecks)
            ? research.availableChecks.slice(0, 16).map((c) => clean(c, 64))
            : [],
          limited: !!research?.limited,
        };
        record.updatedAt = new Date().toISOString();
        return record;
      });
    },

    async savePlan(sessionId, plan) {
      if (!sessionId) return null;
      return mutate((records) => {
        const record = upsert(records, sessionId);
        const allowed = new Set(["pending", "in_progress", "done", "blocked", "skipped"]);
        record.plan = (Array.isArray(plan) ? plan : []).slice(0, MAX_PLAN_STEPS).map((step, index) => ({
          id: clean(step?.id || `step-${index + 1}`, 48),
          title: clean(typeof step === "string" ? step : step?.title, 180),
          role: clean(step?.role || "builder", 24),
          status: allowed.has(step?.status) ? step.status : "pending",
          files: Array.isArray(step?.files) ? step.files.slice(0, 8).map((f) => clean(f, 240)) : [],
        }));
        record.updatedAt = new Date().toISOString();
        return record;
      });
    },

    async updatePlanStep(sessionId, stepId, status) {
      const allowed = new Set(["pending", "in_progress", "done", "blocked", "skipped"]);
      if (!sessionId || !allowed.has(status)) return null;
      return mutate((records) => {
        const record = records.find((item) => item.sessionId === clean(sessionId, 128));
        if (!record) return null;
        const step = record.plan.find((item) => item.id === clean(stepId, 48));
        if (!step) return null;
        step.status = status;
        record.updatedAt = new Date().toISOString();
        return record;
      });
    },

    async saveChanges(sessionId, changes) {
      if (!sessionId) return null;
      return mutate((records) => {
        const record = upsert(records, sessionId);
        const allowed = new Set(["proposed", "accepted", "discarded", "undone"]);
        // A run against the previous state cannot validate newly applied or undone edits.
        record.verifications = [];
        record.changes = (Array.isArray(changes) ? changes : []).slice(0, MAX_CHANGES).map((item) => ({
          fileName: clean(item?.fileName, 400),
          relative: clean(item?.relative || item?.fileName, 400),
          added: Math.max(0, Number(item?.added) || 0),
          removed: Math.max(0, Number(item?.removed) || 0),
          status: allowed.has(item?.status) ? item.status : "proposed",
        }));
        record.updatedAt = new Date().toISOString();
        return record;
      });
    },

    async recordVerification(sessionId, entry) {
      if (!sessionId) return null;
      return mutate((records) => {
        const record = upsert(records, sessionId);
        const allowedKind = new Set(["test", "typecheck", "lint", "build", "preview"]);
        const allowedStatus = new Set(["passed", "failed", "timed-out", "cancelled", "error"]);
        const observed = {
          id: `${Date.now()}-${record.verifications.length + 1}`,
          kind: allowedKind.has(entry?.kind) ? entry.kind : "test",
          status: allowedStatus.has(entry?.status) ? entry.status : "error",
          exitCode: typeof entry?.exitCode === "number" ? entry.exitCode : null,
          summary: clean(entry?.summary, 280),
          outputTail: clean(entry?.outputTail, 1_600),
          locations: Array.isArray(entry?.locations)
            ? entry.locations.slice(0, 8).map((loc) => ({
                relative: clean(loc?.relative || loc?.path, 240),
                line: Math.max(1, Number(loc?.line) || 1),
                column: Math.max(1, Number(loc?.column) || 1),
              }))
            : [],
          recordedAt: new Date().toISOString(),
        };
        record.verifications.unshift(observed);
        record.verifications = record.verifications.slice(0, MAX_VERIFICATIONS);
        record.updatedAt = observed.recordedAt;
        return record;
      });
    },

    async saveCheckpoint(sessionId, checkpoint) {
      if (!sessionId) return null;
      return mutate((records) => {
        const record = upsert(records, sessionId);
        record.checkpoint = {
          phase: clean(checkpoint?.phase || "idle", 32),
          request: clean(checkpoint?.request, 1_200),
          mode: checkpoint?.mode === "Plan" ? "Plan" : "Agent",
          activeFile: clean(checkpoint?.activeFile, 400),
          contextFiles: Array.isArray(checkpoint?.contextFiles)
            ? checkpoint.contextFiles.slice(0, 12).map((f) => clean(f, 400))
            : [],
          completedRoles: Array.isArray(checkpoint?.completedRoles)
            ? checkpoint.completedRoles.slice(0, 8).map((r) => clean(r, 24))
            : [],
          updatedAt: new Date().toISOString(),
        };
        record.updatedAt = record.checkpoint.updatedAt;
        return record;
      });
    },
  };
}
