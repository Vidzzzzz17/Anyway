import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const windows = process.platform === "win32";
const allowedFile = /\.(?:js|mjs|cjs)$/i;
const inspectorBanner = /^(?:Debugger (?:listening on |ending on |attached\.)|For help, see: )/;
const inspectorEndpoint = /ws:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/[a-f0-9-]{36}/gi;
const visibleOutput = (text) => text.replace(inspectorEndpoint, "[local debugger endpoint]");
const same = (a, b) => windows ? a.toLowerCase() === b.toLowerCase() : a === b;
function within(root, target) {
  const relative = path.relative(root, target);
  return relative !== "" && !path.isAbsolute(relative) && relative.split(path.sep).every((part) =>
    part && !part.startsWith(".") && part.toLowerCase() !== "node_modules");
}
async function snapshot(workspace, file) {
  if (!workspace || typeof file !== "string" || !path.isAbsolute(file) || !allowedFile.test(file))
    throw new Error("Select a saved JavaScript file in your open workspace.");
  const root = await fs.realpath(workspace);
  const candidate = path.resolve(file);
  if (windows && (root.startsWith("\\\\") || candidate.startsWith("\\\\")))
    throw new Error("Choose a local drive rather than a network folder.");
  if (!within(root, candidate) || !same(await fs.realpath(candidate), candidate))
    throw new Error("Choose a regular file inside the workspace, not a symlink.");
  const stat = await fs.stat(candidate);
  if (!stat.isFile() || stat.size > 512 * 1024) throw new Error("This script cannot be reviewed.");
  const bytes = await fs.readFile(candidate);
  if (bytes.length > 512 * 1024) throw new Error("This script is too large.");
  return { root, file: candidate, digest: createHash("sha256").update(bytes).digest("hex"), lines: bytes.toString().split(/\r?\n/).length };
}

async function runtime(root) {
  const dirs = [];
  for (const raw of (process.env.PATH ?? "").split(path.delimiter)) {
    const dir = raw.trim().replace(/^"|"$/g, "");
    if (!path.isAbsolute(dir) || (windows && dir.startsWith("\\\\"))) continue;
    try {
      const real = await fs.realpath(dir);
      const rel = path.relative(root, real);
      if (!rel || (!path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + path.sep))) continue;
      if (!dirs.includes(real)) dirs.push(real);
    } catch { /* ignore unavailable PATH entries */ }
  }
  for (const dir of dirs) {
    try {
      const node = await fs.realpath(path.join(dir, windows ? "node.exe" : "node"));
      const rel = path.relative(root, node);
      if (!rel || (!path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + path.sep))) continue;
      if ((await fs.stat(node)).isFile()) return { node, dirs };
    } catch { /* check next directory */ }
  }
  throw new Error("Install Node.js and add it to PATH, then reopen Anyway.");
}
function boundMessage(message) {
  return String(message ?? "").slice(0, 240);
}
const control = new Map([
  ["continue", "Debugger.resume"], ["step-over", "Debugger.stepOver"],
  ["step-in", "Debugger.stepInto"], ["step-out", "Debugger.stepOut"],
]);

export class ProjectDebugger {
  constructor(workspace, timeoutMs = 180_000) {
    this.workspace = workspace;
    this.timeoutMs = timeoutMs;
    this.approvals = new Map();
    this.active = null;
  }

  isRunning() { return this.active !== null; }

  async preview(owner, file, line) {
    this.approvals.delete(owner);
    const entry = await snapshot(this.workspace(), file);
    if (!Number.isInteger(line) || line < 1 || line > entry.lines)
      throw new Error("Select a line that exists in the saved script.");
    const token = randomUUID();
    this.approvals.set(owner, { ...entry, line, token, expiresAt: Date.now() + 90_000 });
    return { token, file: entry.file, workspace: entry.root, line };
  }

  async start(owner, token, emit) {
    if (this.active) throw new Error("A debug session is already running.");
    const approved = this.approvals.get(owner);
    if (!approved || approved.token !== token || approved.expiresAt <= Date.now())
      throw new Error("Review this debug launch before running it.");
    this.approvals.delete(owner);
    const state = {
      owner, emit, root: approved.root, id: randomUUID(), pending: new Map(),
      scripts: new Map(), seq: 0, output: "", paused: false, frames: [],
      status: "starting", stopping: false,
    };
    this.active = state;
    this.report(state);
    try {
      const { node, dirs } = await runtime(approved.root);
      const entry = await snapshot(this.workspace(), approved.file);
      if (!same(entry.root, approved.root) || entry.digest !== approved.digest)
        throw new Error("The saved script or workspace changed. Review the launch again.");
      if (this.active !== state || state.stopping) throw new Error("Debug launch was cancelled.");
      this.launch(state, node, dirs, approved);
      return { id: state.id };
    } catch (error) {
      this.finish(state, "error", boundMessage(error.message));
      throw error;
    }
  }

  report(state, message = null) {
    state.emit({
      id: state.id, status: state.status, frames: state.frames,
      output: state.output, message,
    });
  }

  launch(state, node, dirs, approved) {
    const env = { PATH: dirs.join(path.delimiter), NO_COLOR: "1" };
    for (const key of ["SystemRoot", "SYSTEMDRIVE", "WINDIR", "TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA"]) {
      if (process.env[key]) env[key] = process.env[key];
    }
    const child = spawn(node, ["--inspect-brk=127.0.0.1:0", "--inspect-publish-uid=stderr", "--", approved.file], {
      cwd: approved.root, env, shell: false, windowsHide: true, detached: !windows,
      stdio: ["ignore", "pipe", "pipe"],
    });
    state.child = child;
    state.watchdog = setTimeout(() => this.stop(state.owner, "Debug session timed out."), this.timeoutMs);
    state.connectTimer = setTimeout(() => {
      if (!state.connected) this.stop(state.owner, "Node debugger did not start.");
    }, 12_000);
    let startup = "";
    const append = (chunk) => {
      state.output = visibleOutput(state.output + String(chunk)).slice(-16_384);
      if (!state.reportTimer) state.reportTimer = setTimeout(() => {
        state.reportTimer = null;
        if (this.active === state && !state.stopping) this.report(state);
      }, 50);
    };
    child.stdout.setEncoding("utf8").on("data", append);
    let stderr = "";
    child.stderr.setEncoding("utf8").on("data", (chunk) => {
      if (state.stopping || this.active !== state) return;
      stderr = (stderr + chunk).slice(-65_536);
      const lines = stderr.split(/\r?\n/);
      stderr = lines.pop() ?? "";
      for (const line of lines) {
        if (!state.socket) {
          startup += line + "\n";
          if (startup.length > 2_000) return this.stop(state.owner, "Unexpected debugger startup output.");
          const url = /^Debugger listening on (ws:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/[a-f0-9-]{36})$/i.exec(line)?.[1];
          if (url) this.connect(state, url, approved);
        } else if (line === "Waiting for the debugger to disconnect...") {
          state.expectedClose = true;
          state.socket.close();
        } else if (!inspectorBanner.test(line)) {
          append(line + "\n");
        }
      }
    });
    child.once("error", (error) => this.finish(state, "error", boundMessage(error.message)));
    child.once("close", (code) => {
      clearTimeout(state.reportTimer);
      // The final diagnostic can arrive without a newline; apply the same filtering.
      if (state.socket && !inspectorBanner.test(stderr)) state.output = visibleOutput(state.output + stderr).slice(-16_384);
      this.finish(state, state.reason ? "stopped" : code === 0 ? "finished" : "error",
        state.reason ?? (code === 0 ? null : "Node exited with code " + code + "."));
    });
  }

  connect(state, url, approved) {
    let socket;
    try { socket = state.socket = new WebSocket(url); }
    catch { return this.stop(state.owner, "Couldn’t connect to the local debugger."); }
    socket.addEventListener("open", async () => {
      if (this.active !== state || state.stopping) return socket.close();
      state.connected = true;
      clearTimeout(state.connectTimer);
      try {
        await this.command(state, "Debugger.enable");
        await this.command(state, "Debugger.setBlackboxPatterns", { patterns: ["^node:", "[/\\\\]node_modules[/\\\\]"] });
        await this.command(state, "Debugger.setBreakpointByUrl", { lineNumber: approved.line - 1, url: pathToFileURL(approved.file).href });
        state.status = "running";
        this.report(state);
        await this.command(state, "Runtime.runIfWaitingForDebugger");
      } catch { this.stop(state.owner, "Couldn’t initialize the debugger."); }
    });
    socket.addEventListener("message", (event) => {
      if (this.active !== state || state.stopping || typeof event.data !== "string") return;
      let data;
      try { data = JSON.parse(event.data); } catch { return; }
      const pending = state.pending.get(data.id);
      if (pending) {
        state.pending.delete(data.id);
        clearTimeout(pending.timer);
        if (data.error) pending.reject(new Error("The debugger command did not complete."));
        else pending.resolve(data.result);
        return;
      }
      if (data.method === "Debugger.scriptParsed" && state.scripts.size < 4_000) {
        const { scriptId, url: source } = data.params;
        if (typeof source === "string" && source.startsWith("file:") && source.length < 4_096) {
          try {
            const file = fileURLToPath(source);
            if (within(state.root, file) && allowedFile.test(file)) state.scripts.set(scriptId, file);
          } catch { /* ignore internal/invalid locations */ }
        }
      }
      if (data.method === "Debugger.paused") {
        state.paused = true;
        state.status = "paused";
        state.frames = (data.params?.callFrames ?? []).slice(0, 20).map((frame) => ({
          name: boundMessage(frame.functionName || "(anonymous)"),
          path: state.scripts.get(frame.location.scriptId) ?? null,
          line: frame.location.lineNumber + 1,
          column: (frame.location.columnNumber ?? 0) + 1,
        }));
        this.report(state);
      }
      if (data.method === "Debugger.resumed") {
        state.paused = false;
        state.status = "running";
        state.frames = [];
        this.report(state);
      }
    });
    socket.addEventListener("error", () => this.stop(state.owner, "The local debugger disconnected."));
    socket.addEventListener("close", () => {
      if (!state.expectedClose && !state.stopping && this.active === state)
        this.stop(state.owner, "The local debugger disconnected.");
    });
  }

  command(state, method, params) {
    return new Promise((resolve, reject) => {
      if (this.active !== state || state.stopping || state.socket?.readyState !== WebSocket.OPEN)
        return reject(new Error("The debug session is no longer active."));
      const id = ++state.seq;
      const timer = setTimeout(() => {
        state.pending.delete(id);
        reject(new Error("The debugger command timed out."));
      }, 4_000);
      state.pending.set(id, { timer, resolve, reject });
      try { state.socket.send(JSON.stringify({ id, method, params })); }
      catch (error) {
        state.pending.delete(id);
        clearTimeout(timer);
        reject(error);
      }
    });
  }

  async step(owner, id, action) {
    const state = this.active;
    const method = control.get(action);
    if (!state || state.owner !== owner || state.id !== id || !state.paused || state.busy || !method)
      throw new Error("There is no paused debug session for that action.");
    state.busy = true;
    try { await this.command(state, method); }
    finally { state.busy = false; }
  }

  stop(owner, reason = "Stopped.") {
    const state = this.active;
    if (!state || state.owner !== owner || state.stopping) return false;
    state.stopping = true;
    state.reason = reason;
    state.status = "stopping";
    state.frames = [];
    this.report(state);
    if (!state.child?.pid) {
      this.finish(state, "stopped", reason);
      return true;
    }
    if (windows) {
      const winRoot = process.env.SystemRoot ?? process.env.WINDIR ?? "C:\\Windows";
      const killer = spawn(path.join(winRoot, "System32", "taskkill.exe"), ["/PID", String(state.child.pid), "/T", "/F"], {
        shell: false, windowsHide: true, stdio: "ignore",
      });
      killer.once("error", () => state.child.kill());
      killer.once("exit", (code) => { if (code !== 0) state.child.kill(); });
    } else {
      try { process.kill(-state.child.pid, "SIGKILL"); } catch { state.child.kill(); }
    }
    state.killTimer = setTimeout(() => {
      state.child.kill();
      state.child.stdout.destroy();
      state.child.stderr.destroy();
      this.finish(state, "stopped", reason);
    }, 4_000);
    return true;
  }

  finish(state, status, message) {
    if (this.active !== state) return;
    this.active = null;
    for (const timer of [state.watchdog, state.connectTimer, state.reportTimer, state.killTimer]) clearTimeout(timer);
    for (const pending of state.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error("The debug session ended."));
    }
    state.pending.clear();
    try { state.socket?.close(); } catch { /* already closing */ }
    state.status = status;
    state.frames = [];
    this.report(state, message);
  }

  dispose(owner = this.active?.owner) {
    if (owner !== undefined) {
      this.approvals.delete(owner);
      this.stop(owner);
    }
  }
}
