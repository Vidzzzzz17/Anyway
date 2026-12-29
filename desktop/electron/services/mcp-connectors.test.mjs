import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createMcpConnectorManager, validateConnectorInput } from "./mcp-connectors.mjs";

test("validates HTTPS remote URLs and allows HTTP only on localhost", () => {
  const okRemote = validateConnectorInput({ name: "Docs", transport: "http", url: "https://mcp.example.com/mcp" });
  assert.equal(okRemote.url, "https://mcp.example.com/mcp");
  const okLocal = validateConnectorInput({ name: "Local", transport: "http", url: "http://127.0.0.1:8787/mcp" });
  assert.equal(okLocal.url, "http://127.0.0.1:8787/mcp");
  assert.throws(() => validateConnectorInput({ name: "Insecure", transport: "http", url: "http://example.com/mcp" }), /HTTPS/);
  assert.throws(() => validateConnectorInput({ name: "Bad", transport: "stdio", command: "" }), /command/);
});

test("connects HTTP MCP connector, encrypts token, lists tools, and calls a tool", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-mcp-http-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));

  const seenAuth = [];
  const manager = createMcpConnectorManager({
    directory: dir,
    encrypt: (val) => `enc:${val}`,
    decrypt: (val) => val.replace(/^enc:/, ""),
    fetchImpl: async (_url, init) => {
      seenAuth.push(init.headers.Authorization);
      const body = JSON.parse(init.body);
      if (body.method === "initialize") {
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: { serverInfo: { name: "demo-mcp" } } }), {
          status: 200,
          headers: { "mcp-session-id": "sess-1" },
        });
      }
      if (body.method === "tools/list") {
        return new Response(JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          result: { tools: [{ name: "ping", description: "Return pong", inputSchema: { type: "object" } }] },
        }), { status: 200 });
      }
      if (body.method === "tools/call") {
        return new Response(JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          result: { content: [{ type: "text", text: `pong:${body.params.arguments.msg}` }] },
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: {} }), { status: 200 });
    },
  });

  const saved = await manager.add({ name: "Demo", transport: "http", url: "https://mcp.example.com/mcp", token: "secret-123" });
  assert.equal(saved.hasToken, true);
  assert.ok(!JSON.stringify(saved).includes("secret-123"));

  const connected = await manager.connect(saved.id);
  assert.equal(connected.status, "connected");
  assert.equal(connected.tools[0].name, "ping");
  assert.equal(seenAuth[0], "Bearer secret-123");

  const output = await manager.callTool(saved.id, "ping", { msg: "hi" });
  assert.match(output.output, /pong:hi/);

  await assert.rejects(() => manager.callTool(saved.id, "unknown", {}), /not reported/);
  await manager.remove(saved.id);
});

test("connects local stdio MCP server via JSON-RPC and cleans up cleanly", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-mcp-stdio-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));

  const serverScript = path.join(dir, "mock-mcp.mjs");
  await fs.writeFile(serverScript, `
import readline from "node:readline";
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  const msg = JSON.parse(line);
  if (msg.method === "initialize") {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { serverInfo: { name: "stdio-mock" } } }) + "\\n");
  } else if (msg.method === "tools/list") {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { tools: [{ name: "echo", description: "Echo input" }] } }) + "\\n");
  } else if (msg.method === "tools/call") {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { content: [{ type: "text", text: "echo:" + msg.params.arguments.text }] } }) + "\\n");
  }
});
`, "utf8");

  const manager = createMcpConnectorManager({ directory: dir });
  const saved = await manager.add({ name: "Mock Stdio", transport: "stdio", command: process.execPath, args: [serverScript] });
  const connected = await manager.connect(saved.id);
  assert.equal(connected.status, "connected");
  assert.equal(connected.serverInfo.name, "stdio-mock");

  const result = await manager.callTool(saved.id, "echo", { text: "hello" });
  assert.match(result.output, /echo:hello/);

  manager.disposeAll();
});
