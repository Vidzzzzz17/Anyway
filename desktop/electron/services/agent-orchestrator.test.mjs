import test from "node:test";
import assert from "node:assert/strict";
import { buildStructuredPlan, runParallelResearch } from "./agent-orchestrator.mjs";

test("runs read-only specialists in parallel and detects UI/stack context", async () => {
  const steps = [];
  const result = await runParallelResearch(
    { request: "Update the dashboard button theme and add tests", activeFile: "src/App.tsx", files: [] },
    {
      getRoot: () => "/workspace/demo",
      buildProjectGraph: async () => ({
        manifest: { name: "demo-app", packageManager: "npm", scripts: ["dev", "test", "typecheck", "lint"], dependencies: ["react", "vite"] },
        packages: ["react", "vite"],
        summary: { files: 12, localImports: 14, externalImports: 6, unresolvedImports: 0, packages: 2, bytesRead: 5000 },
        hotspots: [{ path: "src/App.tsx", incoming: 3, outgoing: 4 }],
        edges: [{ from: "src/App.tsx", to: "src/Button.tsx", kind: "imports" }],
        unresolved: [],
        limited: false,
      }),
      semanticSearch: async (query) => {
        if (query.includes("styles css")) {
          return { results: [{ path: "/workspace/demo/src/styles.css", relative: "src/styles.css", line: 4, score: 3, excerpt: ":root { --accent: blue; }" }], stats: { limited: false } };
        }
        if (query.includes("test spec")) {
          return { results: [{ path: "/workspace/demo/src/App.test.tsx", relative: "src/App.test.tsx", line: 1, score: 2, excerpt: "test('renders')" }], stats: { limited: false } };
        }
        return { results: [{ path: "/workspace/demo/src/Button.tsx", relative: "src/Button.tsx", line: 10, score: 4, excerpt: "export function Button()" }], stats: { limited: false } };
      },
    },
    { onStep: (step) => steps.push(step) },
  );

  assert.equal(result.roles.length, 4);
  assert.deepEqual(result.roles.map((r) => r.role).sort(), ["architect", "designer", "explorer", "verifier"]);
  assert.ok(result.stack.includes("React"));
  assert.ok(result.stack.includes("Vite"));
  assert.deepEqual(result.availableChecks, ["test", "typecheck", "lint"]);
  assert.equal(result.candidateTests[0].path, "src/App.test.tsx");
  assert.equal(result.uiFiles[0].path, "src/styles.css");
  assert.match(result.promptContext, /untrusted navigation hints/i);
  assert.equal(steps.length, 4);
});

test("degrades gracefully when one specialist fails", async () => {
  const result = await runParallelResearch(
    { request: "Refactor database retry helper", activeFile: "src/db.ts", files: [] },
    {
      getRoot: () => "/workspace/demo",
      buildProjectGraph: async () => { throw new Error("graph unavailable"); },
      semanticSearch: async () => ({ results: [], stats: { limited: false } }),
    },
  );
  const arch = result.roles.find((r) => r.role === "architect");
  assert.equal(arch.status, "unavailable");
  assert.match(arch.error, /graph unavailable/);
});

test("builds structured plan with inferred roles", () => {
  const plan = buildStructuredPlan(
    ["Inspect the auth middleware", "Update button CSS theme", "Run unit tests to verify"],
    ["src/auth.ts"],
  );
  assert.equal(plan.length, 3);
  assert.equal(plan[0].role, "explorer");
  assert.equal(plan[1].role, "designer");
  assert.equal(plan[2].role, "verifier");
  assert.deepEqual(plan[0].files, ["src/auth.ts"]);
});
