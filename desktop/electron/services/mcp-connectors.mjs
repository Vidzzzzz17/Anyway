import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const MAX_CONNECTORS = 25;
const MAX_TOOLS = 60;
const MAX_OUTPUT = 16_000;
const REQUEST_TIMEOUT_MS = 12_000;
const PROTOCOL_VERSION = "2024-11-05";

export const MCP_PRESETS = Object.freeze([
  {
    id: "context7",
    name: "Context7 Docs",
    transport: "http",
    url: "https://mcp.context7.com/mcp",
    command: "",
    args: [],
    note: "Up-to-date library documentation (remote HTTPS MCP).",
  },
  {
    id: "github",
    name: "GitHub",
    transport: "http",
    url: "https://api.githubcopilot.com/mcp/",
    command: "",
    args: [],
    note: "Issues, PRs, and repositories (requires your GitHub token).",
  },
  {
    id: "filesystem",
    name: "Filesystem (local)",
    transport: "stdio",
    url: "",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-filesystem", "."],
    note: "Local stdio MCP server scoped to the chosen folder.",
  },
  {
    id: "memory",
    name: "Knowledge Memory",
    transport: "stdio",
    url: "",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-memory"],
    note: "Local stdio knowledge-graph memory server.",
  },
]);

export function validateConnectorInput(input) {
  const name = String(input?.name ?? "").trim().slice(0, 64);
  if (!name) throw new Error("Enter a connector name.");
  const transport = input?.transport === "stdio" ? "stdio" : "http";

  if (transport === "http") {
    const rawUrl = String(input?.url ?? "").trim();
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new Error("Enter a valid MCP server URL.");
    }
    const host = parsed.hostname.toLowerCase();
    const isLoopback = host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]";
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLoopback)) {
      throw new Error("Remote MCP connectors must use HTTPS (HTTP is allowed only for localhost).");
    }
    return { name, transport, url: parsed.toString(), command: "", args: [] };
  }

  const command = String(input?.command ?? "").trim();
  if (!command || command.length > 240 || /[\r\n\0]/.test(command)) {
    throw new Error("Enter a valid executable command for the stdio MCP server.");
  }
  const rawArgs = Array.isArray(input?.args)
    ? input.args
    : String(input?.args ?? "")
        .split(/\s+/)
        .filter(Boolean);
  const args = rawArgs.slice(0, 24).map((arg) => String(arg).slice(0, 240));
  if (args.some((arg) => /[\r\n\0]/.test(arg))) {
    throw new Error("MCP server arguments cannot contain control characters.");
  }
  return { name, transport, url: "", command, args };
}

function parseSseOrJson(text) {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    return JSON.parse(trimmed);
  }
  // Support text/event-stream responses where the JSON-RPC message sits in `data: ...`
  const dataLines = trimmed
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .filter((line) => line && line !== "[DONE]");
  if (!dataLines.length) throw new Error("MCP server returned an unexpected non-JSON response.");
  return JSON.parse(dataLines[dataLines.length - 1]);
}

function sanitizeTools(rawTools) {
  return (Array.isArray(rawTools) ? rawTools : []).slice(0, MAX_TOOLS).map((tool) => ({
    name: String(tool?.name ?? "").slice(0, 120),
    description: String(tool?.description ?? "").slice(0, 400),
    inputSchema: tool?.inputSchema && typeof tool.inputSchema === "object" ? tool.inputSchema : { type: "object", properties: {} },
  })).filter((tool) => tool.name);
}

function sanitizeToolResult(result) {
  const text = typeof result === "string"
    ? result
    : JSON.stringify(result, null, 2);
  return {
    isError: Boolean(result?.isError),
    output: text.length > MAX_OUTPUT ? `${text.slice(0, MAX_OUTPUT)}\n… truncated` : text,
  };
}

function publicConnector(entry, runtime) {
  return {
    id: entry.id,
    name: entry.name,
    transport: entry.transport,
    url: entry.url,
    command: entry.command,
    args: entry.args,
    hasToken: Boolean(entry.tokenEnc),
    status: runtime?.status ?? "disconnected",
    error: runtime?.error ?? null,
    serverInfo: runtime?.serverInfo ?? null,
    tools: runtime?.tools ?? [],
    updatedAt: entry.updatedAt,
  };
}

function minimalStdioEnv() {
  const env = {};
  const allowed = [
    "PATH", "Path", "SystemRoot", "WINDIR", "ComSpec", "PATHEXT",
    "TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA",
    "XDG_CONFIG_HOME", "XDG_CACHE_HOME",
  ];
  for (const key of allowed) {
    if (process.env[key]) env[key] = process.env[key];
  }
  return env;
}

class StdioMcpClient {
  constructor(command, args, cwd) {
    this.command = command;
    this.args = args;
    this.cwd = cwd;
    this.child = null;
    this.buffer = "";
    this.nextId = 1;
    this.pending = new Map();
  }

  start() {
    this.child = spawn(this.command, this.args, {
      cwd: this.cwd || undefined,
      env: minimalStdioEnv(),
      shell: false,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.child.stdout.setEncoding("utf8");
    this.child.stdout.on("data", (chunk) => this.onData(chunk));
    this.child.once("error", (err) => this.rejectAll(err));
    this.child.once("exit", (code) => this.rejectAll(new Error(`MCP server exited (code ${code ?? "null"}).`)));
  }

  onData(chunk) {
    this.buffer += chunk;
    if (this.buffer.length > 2 * 1024 * 1024) {
      this.rejectAll(new Error("MCP server exceeded response buffer limit."));
      this.dispose();
      return;
    }
    let idx;
    while ((idx = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, idx).trim();
      this.buffer = this.buffer.slice(idx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        if (msg?.id !== undefined && this.pending.has(msg.id)) {
          const waiter = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          clearTimeout(waiter.timer);
          if (msg.error) waiter.reject(new Error(msg.error.message || "MCP error"));
          else waiter.resolve(msg.result);
        }
      } catch { /* ignore non-JSON stdout noise */ }
    }
  }

  rejectAll(error) {
    for (const waiter of this.pending.values()) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
    this.pending.clear();
  }

  request(method, params = {}) {
    if (!this.child?.stdin?.writable) throw new Error("MCP server process is not running.");
    const id = this.nextId++;
    const payload = JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n";
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`MCP request "${method}" timed out.`));
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(id, { resolve, reject, timer });
      this.child.stdin.write(payload, "utf8");
    });
  }

  notify(method, params = {}) {
    if (!this.child?.stdin?.writable) return;
    this.child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n", "utf8");
  }

  dispose() {
    this.rejectAll(new Error("MCP connector disconnected."));
    try { this.child?.kill(); } catch { /* already closed */ }
    this.child = null;
  }
}

/**
 * Manages persisted MCP connectors (HTTP/HTTPS & local stdio JSON-RPC 2.0).
 * Tokens are encrypted at rest via injected encrypt/decrypt hooks (Windows DPAPI
 * in Electron) and never returned to renderer code.
 */
export function createMcpConnectorManager({
  directory,
  getRoot = () => null,
  encrypt = null,
  decrypt = null,
  fetchImpl = fetch,
}) {
  const file = path.join(directory, "mcp-connectors.json");
  const runtime = new Map();
  let queue = Promise.resolve();

  async function readAll() {
    try {
      const parsed = JSON.parse(await fs.readFile(file, "utf8"));
      return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === "string") : [];
    } catch (error) {
      if (error?.code === "ENOENT") return [];
      throw new Error("Anyway could not read its saved MCP connectors.");
    }
  }

  function mutate(change) {
    const op = queue.then(async () => {
      const items = await readAll();
      const result = await change(items);
      await fs.mkdir(directory, { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(items.slice(0, MAX_CONNECTORS), null, 2), "utf8");
      await fs.rename(tmp, file);
      return result;
    });
    queue = op.catch(() => {});
    return op;
  }

  function getToken(entry) {
    if (!entry?.tokenEnc) return "";
    if (typeof decrypt === "function") return decrypt(entry.tokenEnc);
    return "";
  }

  async function httpRpc(entry, method, params, sessionId = null) {
    const token = getToken(entry);
    const headers = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(sessionId ? { "Mcp-Session-Id": sessionId } : {}),
    };
    const response = await fetchImpl(entry.url, {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", id: randomUUID(), method, params }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`MCP server returned HTTP ${response.status}.`);
    }
    const nextSessionId = response.headers.get("mcp-session-id") || sessionId;
    const text = await response.text();
    const parsed = parseSseOrJson(text);
    if (parsed?.error) throw new Error(parsed.error.message || "MCP JSON-RPC error.");
    return { result: parsed?.result ?? null, sessionId: nextSessionId };
  }

  return {
    presets() {
      return [...MCP_PRESETS];
    },

    async list() {
      const items = await readAll();
      return items.map((entry) => publicConnector(entry, runtime.get(entry.id)));
    },

    async add(input) {
      const valid = validateConnectorInput(input);
      const token = String(input?.token ?? "").trim();
      let tokenEnc = null;
      if (token) {
        if (typeof encrypt !== "function") {
          throw new Error("Secure token encryption is unavailable on this machine.");
        }
        tokenEnc = encrypt(token);
      }
      const now = new Date().toISOString();
      const entry = {
        id: randomUUID(),
        ...valid,
        tokenEnc,
        createdAt: now,
        updatedAt: now,
      };
      await mutate((items) => items.unshift(entry));
      return publicConnector(entry, null);
    },

    async remove(id) {
      const state = runtime.get(id);
      state?.client?.dispose?.();
      runtime.delete(id);
      return mutate((items) => {
        const index = items.findIndex((item) => item.id === id);
        if (index < 0) return false;
        items.splice(index, 1);
        return true;
      });
    },

    async connect(id) {
      const items = await readAll();
      const entry = items.find((item) => item.id === id);
      if (!entry) throw new Error("MCP connector not found.");

      const previous = runtime.get(id);
      previous?.client?.dispose?.();

      try {
        let serverInfo = null;
        let tools = [];
        let client = null;
        let sessionId = null;

        if (entry.transport === "http") {
          const init = await httpRpc(entry, "initialize", {
            protocolVersion: PROTOCOL_VERSION,
            capabilities: {},
            clientInfo: { name: "Anyway", version: "0.1.2" },
          });
          sessionId = init.sessionId;
          serverInfo = init.result?.serverInfo ?? null;
          // Best-effort initialized notification; ignore servers that don't require it.
          await httpRpc(entry, "notifications/initialized", {}, sessionId).catch(() => {});
          const toolRes = await httpRpc(entry, "tools/list", {}, sessionId);
          tools = sanitizeTools(toolRes.result?.tools);
        } else {
          client = new StdioMcpClient(entry.command, entry.args, getRoot());
          client.start();
          const init = await client.request("initialize", {
            protocolVersion: PROTOCOL_VERSION,
            capabilities: {},
            clientInfo: { name: "Anyway", version: "0.1.2" },
          });
          serverInfo = init?.serverInfo ?? null;
          client.notify("notifications/initialized", {});
          const toolRes = await client.request("tools/list", {});
          tools = sanitizeTools(toolRes?.tools);
        }

        const state = { status: "connected", error: null, serverInfo, tools, client, sessionId };
        runtime.set(id, state);
        return publicConnector(entry, state);
      } catch (error) {
        const state = {
          status: "error",
          error: String(error?.message ?? error ?? "Connection failed.").slice(0, 300),
          serverInfo: null,
          tools: [],
          client: null,
          sessionId: null,
        };
        runtime.set(id, state);
        return publicConnector(entry, state);
      }
    },

    async disconnect(id) {
      const items = await readAll();
      const entry = items.find((item) => item.id === id);
      if (!entry) return null;
      const state = runtime.get(id);
      state?.client?.dispose?.();
      runtime.delete(id);
      return publicConnector(entry, null);
    },

    async callTool(id, toolName, args = {}) {
      const items = await readAll();
      const entry = items.find((item) => item.id === id);
      const state = runtime.get(id);
      if (!entry || !state || state.status !== "connected") {
        throw new Error("Connect this MCP server before running a tool.");
      }
      const name = String(toolName ?? "").trim();
      if (!state.tools.some((tool) => tool.name === name)) {
        throw new Error(`Tool "${name}" was not reported by this MCP connector.`);
      }
      const safeArgs = args && typeof args === "object" && !Array.isArray(args) ? args : {};
      if (entry.transport === "http") {
        const res = await httpRpc(entry, "tools/call", { name, arguments: safeArgs }, state.sessionId);
        return sanitizeToolResult(res.result);
      }
      const res = await state.client.request("tools/call", { name, arguments: safeArgs });
      return sanitizeToolResult(res);
    },

    connectedToolSummary() {
      const summary = [];
      for (const [id, state] of runtime.entries()) {
        if (state.status !== "connected") continue;
        summary.push({
          id,
          server: state.serverInfo?.name ?? id,
          tools: state.tools.slice(0, 12).map((t) => ({ name: t.name, description: t.description.slice(0, 120) })),
        });
      }
      return summary;
    },

    disposeAll() {
      for (const state of runtime.values()) {
        state?.client?.dispose?.();
      }
      runtime.clear();
    },
  };
}
