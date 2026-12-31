import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildProjectGraph } from "./project-graph.mjs";

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-project-graph-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, "src", "components"), { recursive: true });
  await fs.writeFile(path.join(root, "package.json"), JSON.stringify({
    name: "fixture-app", packageManager: "npm@10.0.0",
    scripts: { dev: "vite", test: "vitest" }, dependencies: { react: "^19.0.0" },
  }));
  await fs.writeFile(path.join(root, "src", "main.ts"), [
    'import { Button } from "./components/Button";',
    'import React from "react";',
    'export const start = () => Button();',
  ].join("\n"));
  await fs.writeFile(path.join(root, "src", "components", "Button.tsx"), "export function Button() { return null; }");
  await fs.mkdir(path.join(root, "node_modules", "ignored"), { recursive: true });
  await fs.writeFile(path.join(root, "node_modules", "ignored", "bad.js"), 'import "should-not-appear";');
  return root;
}

test("builds bounded local and external dependency edges without executing project code", async (t) => {
  const root = await fixture(t);
  const graph = await buildProjectGraph(root);
  assert.equal(graph.manifest.name, "fixture-app");
  assert.equal(graph.summary.files, 2);
  assert.equal(graph.summary.localImports, 1);
  assert.equal(graph.summary.externalImports, 1);
  assert.deepEqual(graph.packages, ["react"]);
  assert.ok(graph.edges.some((edge) => edge.from === "src/main.ts" && edge.to === "src/components/Button.tsx"));
  assert.ok(!graph.nodes.some((node) => node.id.includes("node_modules")));
  assert.equal(graph.limited, false);
});

test("reports unresolved relative imports and tolerates a missing package manifest", async (t) => {
  const root = await fixture(t);
  await fs.writeFile(path.join(root, "src", "main.ts"), 'import "./missing";');
  const graph = await buildProjectGraph(root);
  assert.deepEqual(graph.unresolved, [{ from: "src/main.ts", specifier: "./missing" }]);
});

test("enforces file-count bounds and rejects non-absolute workspaces", async (t) => {
  const root = await fixture(t);
  const graph = await buildProjectGraph(root, { files: 1 });
  assert.equal(graph.summary.files, 1);
  assert.equal(graph.limited, true);
  await assert.rejects(() => buildProjectGraph("relative/path"), /local workspace/);
});

test("does not follow workspace symlinks", async (t) => {
  const root = await fixture(t);
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-outside-"));
  t.after(() => fs.rm(outside, { recursive: true, force: true }));
  await fs.writeFile(path.join(outside, "secret.ts"), "export const secret = true;");
  await fs.symlink(outside, path.join(root, "linked"), process.platform === "win32" ? "junction" : "dir");
  const graph = await buildProjectGraph(root);
  assert.ok(!graph.nodes.some((node) => node.id.includes("secret")));
});
