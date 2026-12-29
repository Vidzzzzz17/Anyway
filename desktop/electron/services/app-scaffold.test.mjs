import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { inspectWorkspace, planAppScaffold } from "./app-scaffold.mjs";

test("detects empty workspace and generates non-destructive starter blueprint", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-scaffold-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));

  const inspection = await inspectWorkspace(dir);
  assert.equal(inspection.empty, true);
  assert.equal(inspection.stack, "empty");

  const blueprint = await planAppScaffold(dir, "Build a project notes tracker");
  assert.equal(blueprint.files.length, 3);
  assert.ok(blueprint.files.every((file) => !file.conflict));
  assert.match(blueprint.safetyNote, /No files are written/);
});

test("flags conflicts without overwriting existing files", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-scaffold-existing-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.writeFile(path.join(dir, "index.html"), "<html></html>", "utf8");
  await fs.writeFile(path.join(dir, "package.json"), JSON.stringify({ scripts: { dev: "vite" }, dependencies: { react: "19", vite: "8" } }), "utf8");

  const inspection = await inspectWorkspace(dir);
  assert.equal(inspection.stack, "vite-react");
  assert.equal(inspection.hasDevScript, true);

  const blueprint = await planAppScaffold(dir, "Make a dashboard");
  const index = blueprint.files.find((f) => f.relativePath === "index.html");
  assert.equal(index.conflict, true);
});
