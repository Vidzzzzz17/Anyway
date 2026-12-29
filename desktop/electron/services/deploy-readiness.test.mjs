import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { checkDeployReadiness } from "./deploy-readiness.mjs";

test("flags unignored .env files without reading their contents", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-deploy-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.writeFile(path.join(dir, "package.json"), JSON.stringify({ scripts: { build: "vite build", test: "vitest" }, dependencies: { react: "19", vite: "8" } }), "utf8");
  await fs.writeFile(path.join(dir, ".env"), "SECRET_VALUE=should_never_appear", "utf8");
  await fs.writeFile(path.join(dir, "vercel.json"), "{}", "utf8");

  const audit = await checkDeployReadiness(dir);
  assert.equal(audit.framework, "Vite + React");
  assert.equal(audit.ready, false);
  const envCheck = audit.checks.find((c) => c.id === "env-safety");
  assert.equal(envCheck.status, "fail");
  assert.ok(!JSON.stringify(audit).includes("should_never_appear"));
  assert.equal(audit.targets[0].id, "vercel");
});

test("passes when .env is ignored and build script exists", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-deploy-ok-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.writeFile(path.join(dir, "package.json"), JSON.stringify({ scripts: { build: "vite build", test: "node --test" }, dependencies: { vite: "8" } }), "utf8");
  await fs.writeFile(path.join(dir, ".env"), "TOKEN=hidden", "utf8");
  await fs.writeFile(path.join(dir, ".gitignore"), "node_modules\n.env\n", "utf8");

  const audit = await checkDeployReadiness(dir);
  assert.equal(audit.ready, true);
});
