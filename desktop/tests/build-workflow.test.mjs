import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { registerHooks } from "node:module";
import { createAgentSessionStore } from "../electron/services/agent-sessions.mjs";
import { runParallelResearch } from "../electron/services/agent-orchestrator.mjs";
import { inspectWorkspace, planAppScaffold } from "../electron/services/app-scaffold.mjs";
import { newFilePath, checkNewFile } from "../electron/services/reviewed-files.mjs";
import { requestPolicy } from "../electron/services/request-policy.mjs";
import { PreviewServerManager } from "../electron/services/preview-server.mjs";

// Exercise the actual agent loop in Node without window APIs or live credentials.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "electron") return { shortCircuit: true, url: "data:text/javascript,export const dialog = {}" };
    if (specifier === "./settings.mjs") return { shortCircuit: true,
      url: "data:text/javascript,export const getProviderKey=()=> 'fixture',getApiKey=()=>'',publicSettings=()=>({})" };
    return next(specifier, context);
  },
});
const files = await import("../electron/services/files.mjs");
const { agentPropose } = await import("../electron/services/ai.mjs");
hooks.deregister();

async function workspace(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-build-"));
  await files.openFolderAt(root);
  t.after(async () => { files.stopWatch(); await fs.rm(root, { recursive: true, force: true }); });
  return root;
}
const payload = (request) => ({ request, mode: "Agent", provider: "gemini", model: "fixture", activeFile: "", files: [] });
const change = (file) => ({ path: file.fileName, expected: file.before, content: file.content });
const answer = (step) => Response.json({ choices: [{ message: { content: JSON.stringify(step) } }] });

test("exact text is local, reviewable, exclusive, and reversible", async (t) => {
  const root = await workspace(t);
  const network = t.mock.method(globalThis, "fetch", () => { throw Error("unexpected network"); });
  const input = payload("Create test.txt containing hello");
  const result = await agentPropose(input);
  assert.equal(network.mock.callCount(), 0);
  assert.deepEqual(await fs.readdir(root), []);
  const target = path.join(root, "test.txt");
  assert.equal(result.files[0].fileName, target);
  const changes = result.files.map(change);
  const applied = await files.applyReviewed(changes);
  assert.equal(applied.failure, null);
  assert.equal(await fs.readFile(target, "utf8"), "hello");
  assert.match((await files.applyReviewed(changes)).failure, /already exists/);
  await assert.rejects(agentPropose(input), /already exists/);
  const undo = { path: target, expected: applied.written[0].after, remove: true, content: "" };
  assert.equal((await files.applyReviewed([undo])).failure, null);
  assert.deepEqual(await fs.readdir(root), []);
  const another = await files.applyReviewed(changes);
  await fs.writeFile(target, "external change");
  assert.match((await files.applyReviewed([{ ...undo, expected: another.written[0].after }])).failure, /changed/);
  assert.equal(await fs.readFile(target, "utf8"), "external change");
});

test("empty folder supports model-authored multi-file proposals and preflight rejects races", async (t) => {
  const root = await workspace(t);
  t.mock.method(globalThis, "fetch", async (_, init) => {
    assert.match(JSON.parse(init.body).messages[0].content, /For new files/);
    return answer({ action: "final", summary: "Build a page", plan: ["Create the page"], files: [
      { fileName: "index.html", content: "<h1>Welcome</h1>" }, { fileName: "app.js", content: "console.log(1)" },
    ] });
  });
  const result = await agentPropose({ ...payload("Build a welcome page"), emptyWorkspace: true });
  assert.deepEqual(await fs.readdir(root), []);
  await fs.writeFile(path.join(root, "app.js"), "existing");
  const applied = await files.applyReviewed(result.files.map(change));
  assert.equal(applied.written.length, 0);
  assert.match(applied.failure, /already exists/);
  assert.deepEqual(await fs.readdir(root), ["app.js"]);
});

test("new file review rejects traversal, special names, and linked parents", async (t) => {
  const root = await workspace(t);
  for (const name of ["../outside", "/root", "C:/file", "a:b", "NUL.txt", ".git/config", "a/../b", "aux"]) {
    assert.throws(() => newFilePath(root, name));
  }
  await fs.mkdir(path.join(root, "sub"));
  await fs.symlink(path.join(root, "sub"), path.join(root, "linked"), process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(checkNewFile(root, path.join(root, "linked", "file.txt")), /linked/);
});

test("prompt only strips project data before inference and refuses tool use", async (t) => {
  const root = await workspace(t);
  const name = path.join(root, "private.txt");
  await fs.writeFile(name, "PRIVATE DATA");
  const input = { ...payload("Do not read files. What is 2+2?"), activeFile: name,
    files: [{ name, content: "PRIVATE DATA" }], research: "PRIVATE DATA", history: [{ request: "PRIVATE DATA", result: "private.txt" }] };
  for (const text of ["do not read files", "Don’t inspect my workspace", "without reading any project files", "no file access"]) {
    assert.equal(requestPolicy(text, "Agent").isolated, true);
  }
  const mock = t.mock.method(globalThis, "fetch", async (_, init) => {
    assert.doesNotMatch(init.body, /PRIVATE DATA|private\.txt/);
    return answer({ action: "read", path: "private.txt" });
  });
  await assert.rejects(agentPropose(input), /no files were shared/);
  assert.equal(mock.mock.callCount(), 1);
  mock.mock.mockImplementation(async () => answer({ action: "final", summary: "4", plan: [],
    files: [{ fileName: "bad.txt", content: "unsafe" }] }));
  assert.deepEqual(await agentPropose(input), { summary: "4", plan: [], files: [] });
  assert.equal((await agentPropose({ ...payload("2+2"), mode: "Plan" })).files.length, 0);
  assert.equal((await agentPropose(payload("Explain. Do not change any files."))).files.length, 0);
});

test("a Gemini 503 produces an actionable message with no response dump", async (t) => {
  await workspace(t);
  t.mock.method(globalThis, "fetch", async () => Response.json([{ error: { status: "UNAVAILABLE", message: "high demand" } }], { status: 503 }));
  await assert.rejects(agentPropose({ ...payload("2+2"), mode: "Plan" }), (error) => {
    assert.match(error.message, /Google Gemini is temporarily unavailable.*Retry/);
    assert.doesNotMatch(error.message, /503|UNAVAILABLE|[{}]/);
    return true;
  });
});

test("research skips empty workspaces and skips even inspection for prompt-only requests", async (t) => {
  const root = await workspace(t);
  const inspect = t.mock.fn(inspectWorkspace);
  const scan = t.mock.fn();
  for (const request of ["Plan a store", "Do not read files"]) {
    const result = await runParallelResearch({ request }, { getRoot: () => root, inspectWorkspace: inspect,
      buildProjectGraph: scan, semanticSearch: scan, loadWorkspaceRules: scan });
    assert.deepEqual(result.roles, []);
    assert.equal(result.promptContext, "");
  }
  assert.equal(inspect.mock.callCount(), 1);
  assert.equal(scan.mock.callCount(), 0);
});

test("session filtering precedes the limit and protects same-named workspaces", async (t) => {
  const root = await workspace(t);
  const store = createAgentSessionStore(root);
  const first = await store.create({ project: path.join(root, "a", "test"), request: "first", promptOnly: true });
  const second = await store.create({ project: path.join(root, "b", "test"), request: "second" });
  assert.deepEqual((await store.list(1, first.project)).map((s) => s.id), [first.id]);
  assert.deepEqual(first.permissionScopes, []);
  assert.equal(await store.get(second.id, first.project), null);
  assert.deepEqual(await store.list(20, ""), []);
});

test("reviewed starter runs in a loopback preview without npm or access to unrelated files", async (t) => {
  const root = await workspace(t);
  const manager = new PreviewServerManager({ getRoot: () => root });
  t.after(() => manager.dispose());
  await assert.rejects(manager.start(), /index.html/);
  const plan = await planAppScaffold(root, "Build a notes app");
  const result = await files.applyReviewed(plan.files.map((file) => ({
    path: path.join(root, file.relativePath), content: file.content, expected: { missing: true, content: "" },
  })));
  assert.equal(result.written.length, 3);
  const { url } = await manager.start();
  assert.match(await (await fetch(url)).text(), /notes app/i);
  for (const asset of ["styles.css", "app.js"]) assert.equal((await fetch(url + asset)).status, 200);
  await fs.writeFile(path.join(root, "secret.txt"), "never");
  for (const asset of ["secret.txt", ".env", "../index.html", "a%2fb.js"]) assert.equal((await fetch(url + asset)).status, 404);
  await manager.stop();
  await assert.rejects(fetch(url));
});
test("empty Build repairs malformed JSON once and preserves markdown inside a file", async (t) => {
  const root = await workspace(t);
  const content = "Example\n```js\nconsole.log(1)\n```";
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_, init) => {
    const turn = JSON.parse(JSON.parse(init.body).messages[1].content);
    assert.equal(turn.previousTurns[0].result, "Use markdown.");
    if (++calls === 1) return Response.json({ choices: [{ message: { content: "{" } }] });
    return answer({ action: "final", summary: "Example", plan: ["Write it"], files: [{ fileName: "sample.md", content }] });
  });
  const result = await agentPropose({ ...payload("Build an example"), emptyWorkspace: true,
    history: [{ request: "Which format?", result: "Use markdown." }] });
  assert.equal(calls, 2);
  assert.equal(result.files[0].content, content);
  assert.deepEqual(await fs.readdir(root), []);
});

test("two empty Build proposals stop without writes", async (t) => {
  const root = await workspace(t);
  const mock = t.mock.method(globalThis, "fetch", async () =>
    answer({ action: "final", summary: "Nothing", plan: ["Try"], files: [] }));
  await assert.rejects(agentPropose({ ...payload("Build a welcome page"), emptyWorkspace: true }), /propose|change/i);
  assert.equal(mock.mock.callCount(), 2);
  assert.deepEqual(await fs.readdir(root), []);
});

test("static preview uses nested assets with no dev script and blocks private directories", async (t) => {
  const root = await workspace(t);
  await fs.writeFile(path.join(root, "index.html"), "ok");
  await fs.writeFile(path.join(root, "package.json"), "{}");
  for (const dir of ["web assets", ".private", "node_modules"]) {
    await fs.mkdir(path.join(root, dir));
    await fs.writeFile(path.join(root, dir, "app.css"), "body{}");
  }
  const manager = new PreviewServerManager({ getRoot: () => root });
  try {
    const { url } = await manager.start();
    assert.equal(await (await fetch(url + "web%20assets/app.css?v=1")).text(), "body{}");
    for (const suffix of [".private/app.css", "node_modules/app.css", "..%2fapp.css", "package.json"]) {
      assert.equal((await fetch(url + suffix)).status, 404);
    }
  } finally { await manager.dispose(); }
});
test("repair uses an anchored source window and refuses stale offsets or full rewrites", async (t) => {
  const root = await workspace(t);
  const name = path.join(root, "counter.js");
  const prefix = "// preserved\r\n".repeat(1200);
  const original = "export const next = n => n - 1;\r\n";
  await fs.writeFile(name, prefix + original);
  let calls = 0;
  const request = { ...payload("Repair the counter"), activeFile: name,
    files: [{ name, content: original, offset: prefix.length }] };
  let replaceAll = false;
  t.mock.method(globalThis, "fetch", async (_, init) => {
    calls++;
    const shown = JSON.parse(JSON.parse(init.body).messages[1].content).files[0];
    assert.equal(shown.content, original);
    assert.equal(shown.truncated, true);
    return answer({ action: "final", summary: "Fix increment", plan: ["Increment"],
      files: [replaceAll ? { fileName: "counter.js", content: "export const next = 0;" } :
        { fileName: "counter.js", edits: [{ before: "n - 1", after: "n + 1" }] }] });
  });
  const proposed = await agentPropose(request);
  assert.equal(proposed.files[0].content, prefix + original.replace("n - 1", "n + 1"));
  replaceAll = true;
  await assert.rejects(agentPropose(request), /only saw in part/);
  replaceAll = false;
  const beforeStale = calls;
  await assert.rejects(agentPropose({ ...request, files: [{ name, content: original, offset: 2 }] }), /changed/);
  assert.equal(calls, beforeStale);
  assert.equal(await fs.readFile(name, "utf8"), prefix + original);
});
