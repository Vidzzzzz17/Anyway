import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { PreviewServerManager, resolvePreviewCommand } from "./preview-server.mjs";

test("uses only a package manager dev script and fixed arguments", () => {
  const pkg = { scripts: { dev: "vite" }, devDependencies: { vite: "^8.0.0" } };
  assert.deepEqual(resolvePreviewCommand(pkg, "npm", 43123), { command: "npm", args: ["run", "dev", "--", "--host", "127.0.0.1", "--port", "43123"] });
  assert.deepEqual(resolvePreviewCommand(pkg, "pnpm", 43123), { command: "pnpm", args: ["run", "dev", "--", "--host", "127.0.0.1", "--port", "43123"] });
  assert.deepEqual(resolvePreviewCommand({ scripts: { dev: "next dev" }, dependencies: { next: "15.0.0" } }, "npm", 43123).args, ["run", "dev", "--", "--hostname", "127.0.0.1", "--port", "43123"]);
  assert.throws(() => resolvePreviewCommand({ scripts: { dev: "vite --host 0.0.0.0" }, devDependencies: { vite: "8" } }), /non-local host/);
  assert.throws(() => resolvePreviewCommand({ scripts: {} }), /does not define a dev script/);
  assert.throws(() => resolvePreviewCommand(pkg, "custom"), /Unsupported package manager/);
});

test("starts a local dev server with loopback-only host and bounded output", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "anyway-preview-"));
  let options;
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.pid = 999999;
  child.kill = () => child.emit("exit", 0, "SIGTERM");
  try {
    await writeFile(path.join(root, "package.json"), JSON.stringify({ scripts: { dev: "vite" }, devDependencies: { vite: "8.0.0" } }));
    const manager = new PreviewServerManager({
      getRoot: () => root,
      spawn: (command, args, nextOptions) => { options = { command, args, ...nextOptions }; return child; },
      findPort: async () => 43123,
      fetchImpl: async () => ({ status: 200 }),
      platform: "linux",
      now: (() => { let value = 0; return () => value += 10; })(),
    });
    const state = await manager.start();
    assert.equal(state.status, "running");
    assert.equal(state.url, "http://127.0.0.1:43123");
    assert.equal(options.command, "npm");
    assert.deepEqual(options.args, ["run", "dev", "--", "--host", "127.0.0.1", "--port", "43123"]);
    assert.equal(options.env.HOST, "127.0.0.1");
    assert.equal(options.env.HOSTNAME, "127.0.0.1");
    assert.equal(options.shell, false);
    child.stdout.write("ready\n");
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(manager.snapshot().output.at(-1).text, "ready");
    await manager.stop();
    assert.equal(manager.snapshot().status, "stopped");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects a project without package.json or a dev script before spawning", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "anyway-preview-"));
  let spawned = false;
  try {
    await writeFile(path.join(root, "package.json"), JSON.stringify({ scripts: { build: "vite build" } }));
    const manager = new PreviewServerManager({
      getRoot: () => root,
      spawn: () => { spawned = true; throw new Error("must not spawn"); },
      findPort: async () => 43123,
    });
    await assert.rejects(manager.start(), /does not define a dev script/);
    assert.equal(spawned, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("launches and stops a real local HTTP dev server", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "anyway-preview-integration-"));
  const manager = new PreviewServerManager({ getRoot: () => root });
  try {
    await writeFile(path.join(root, "package.json"), JSON.stringify({ scripts: { dev: "node server.mjs" } }));
    await writeFile(path.join(root, "server.mjs"), [
      'import http from "node:http";',
      'const server = http.createServer((_request, response) => { response.end("preview-ok"); });',
      'server.listen(Number(process.env.PORT), process.env.HOST);',
    ].join("\n"));
    const state = await manager.start();
    assert.equal(state.status, "running");
    const response = await fetch(state.url);
    assert.equal(await response.text(), "preview-ok");
    await manager.stop();
    assert.equal(manager.snapshot().status, "stopped");
    await assert.rejects(fetch(state.url));
  } finally {
    await manager.dispose();
    await rm(root, { recursive: true, force: true });
  }
});
async function devProject(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), "anyway-dev-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, "package.json"), JSON.stringify({ scripts: { dev: "node server.mjs" } }));
  return root;
}

test("preview waits through 503 and 404 until a usable response", async (t) => {
  const root = await devProject(t);
  const child = new EventEmitter();
  child.kill = () => child.emit("exit", 0);
  const responses = [503, 404, 200];
  const manager = new PreviewServerManager({
    getRoot: () => root, spawn: () => child, platform: "linux", findPort: async () => 43123,
    fetchImpl: async () => new Response("ready?", { status: responses.shift() }),
  });
  try {
    assert.equal((await manager.start()).status, "running");
    assert.equal(responses.length, 0);
  } finally { await manager.dispose(); }
});

test("stop while reserving a port prevents a late server start", async (t) => {
  const root = await devProject(t);
  const port = Promise.withResolvers();
  const entered = Promise.withResolvers();
  const spawn = t.mock.fn();
  const manager = new PreviewServerManager({
    getRoot: () => root, spawn, findPort: () => { entered.resolve(); return port.promise; },
  });
  const starting = manager.start();
  await entered.promise;
  await manager.stop();
  port.resolve(43123);
  await assert.rejects(starting, /cancelled/);
  assert.equal(spawn.mock.callCount(), 0);
  assert.equal(manager.snapshot().status, "stopped");
});
