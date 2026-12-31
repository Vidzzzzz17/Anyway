import { stopWindowsTree } from "./windows-stop.mjs";
import { startStaticPreview } from "./static-preview.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { spawn as nodeSpawn } from "node:child_process";
import { createServer } from "node:net";

const MAX_OUTPUT = 180;
const START_TIMEOUT_MS = 45_000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function detectPackageManager(root, packageJson) {
  const declared = String(packageJson.packageManager ?? "").split("@")[0];
  if (["npm", "pnpm", "yarn", "bun"].includes(declared)) return declared;
  for (const [file, manager] of [
    ["pnpm-lock.yaml", "pnpm"],
    ["yarn.lock", "yarn"],
    ["bun.lock", "bun"],
    ["bun.lockb", "bun"],
  ]) {
    try {
      await fs.access(path.join(root, file));
      return manager;
    } catch {}
  }
  return "npm";
}

async function availablePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise((resolve) => server.close(resolve));
  if (!port) throw new Error("Anyway could not reserve a local preview port.");
  return port;
}

export class PreviewServerManager {
  constructor({
    getRoot,
    spawn = nodeSpawn,
    fetchImpl = globalThis.fetch,
    findPort = availablePort,
    platform = process.platform,
    env = process.env,
    now = Date.now,
  }) {
    this.getRoot = getRoot;
    this.spawn = spawn;
    this.fetchImpl = fetchImpl;
    this.findPort = findPort;
    this.platform = platform;
    this.env = env;
    this.now = now;
    this.child = null;
    this.state = { status: "stopped", url: null, port: null, root: null, output: [] };
    this.listeners = new Set();
    this.startPromise = null;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  publish(event) {
    for (const listener of this.listeners) listener(event);
  }

  snapshot() {
    return { ...this.state, output: [...this.state.output] };
  }

  append(stream, chunk) {
    const text = String(chunk ?? "");
    if (!text) return;
    const lines = text.split(/\r?\n/).filter(Boolean);
    this.state.output = [...this.state.output, ...lines.map((line) => ({ stream, text: line.slice(0, 1200) }))].slice(-MAX_OUTPUT);
    this.publish({ type: "output", stream, text });
  }

  async start() {
    if (this.startPromise) return this.startPromise;
    if (this.state.status === "running") return this.snapshot();
    this.startPromise = this.startInternal();
    try {
      return await this.startPromise;
    } finally {
      this.startPromise = null;
    }
  }

  async startInternal() {
    const selectedRoot = this.getRoot();
    if (!selectedRoot) throw new Error("Open a project folder before starting its preview.");
    const root = await fs.realpath(selectedRoot);
    const packagePath = path.join(root, "package.json");
    let packageJson;
    try {
      packageJson = JSON.parse(await fs.readFile(packagePath, "utf8"));
    } catch (error) {
      if (error.code === "ENOENT") {
        const preview = await startStaticPreview(root);
        if (this.getRoot() !== selectedRoot) {
          preview.close();
          throw new Error("The workspace changed while starting preview.");
        }
        this.staticPreview = preview;
        this.state = { status: "running", url: preview.url, port: preview.port, root, output: [] };
        this.publish({ type: "state", state: this.snapshot() });
        return this.snapshot();
      }
      throw new Error("Fix the invalid package.json to start a project preview.");
    }
    if (typeof packageJson.scripts?.dev !== "string" || !packageJson.scripts.dev.trim()) {
      throw new Error("This project does not define a dev script in package.json.");
    }
    const manager = await detectPackageManager(root, packageJson);
    const port = await this.findPort();
    const command = resolvePreviewCommand(packageJson, manager, port);
    this.state = { status: "starting", url: null, port, root, output: [] };
    this.publish({ type: "state", state: this.snapshot() });

    const child = this.spawn(command.command, command.args, {
      cwd: root,
      env: {
        ...this.env,
        PORT: String(port),
        HOST: "127.0.0.1",
        HOSTNAME: "127.0.0.1",
        BROWSER: "none",
        CI: "1",
      },
      shell: this.platform === "win32",
      windowsHide: true,
      detached: this.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
    });
    this.child = child;
    let exited = false;
    let exitInfo = null;
    child.stdout?.on("data", (chunk) => this.append("out", chunk));
    child.stderr?.on("data", (chunk) => this.append("err", chunk));
    child.once("error", (error) => {
      this.append("err", error.message);
      exited = true;
      exitInfo = { code: null, signal: null, error: error.message };
    });
    child.once("exit", (code, signal) => {
      exited = true;
      exitInfo = { code, signal };
      if (this.child === child) {
        this.child = null;
        this.state = { ...this.state, status: "stopped", url: null };
        this.publish({ type: "state", state: this.snapshot() });
      }
    });

    const deadline = this.now() + START_TIMEOUT_MS;
    while (this.now() < deadline) {
      if (exited) {
        this.state = { ...this.state, status: "error", url: null };
        this.publish({ type: "state", state: this.snapshot() });
        throw new Error(exitInfo?.error || `The project dev server exited before becoming ready (code ${exitInfo?.code ?? "unknown"}).`);
      }
      try {
        const response = await this.fetchImpl(`http://127.0.0.1:${port}`, { signal: AbortSignal.timeout(1200), redirect: "manual" });
        if (response && (response.status < 500 || response.status === 503)) {
          this.state = { ...this.state, status: "running", url: `http://127.0.0.1:${port}` };
          this.publish({ type: "state", state: this.snapshot() });
          return this.snapshot();
        }
      } catch {}
      await sleep(250);
    }

    await this.stop();
    this.state = { ...this.state, status: "error", url: null };
    this.publish({ type: "state", state: this.snapshot() });
    throw new Error("The dev server did not respond on its local preview port within 45 seconds. Check the server output.");
  }

  async stop() {
    this.staticPreview?.close();
    this.staticPreview = null;
    const child = this.child;
    if (!child) {
      this.state = { ...this.state, status: "stopped", url: null };
      this.publish({ type: "state", state: this.snapshot() });
      return this.snapshot();
    }
    this.state = { ...this.state, status: "stopping", url: null };
    this.publish({ type: "state", state: this.snapshot() });
    try {
      if (this.platform === "win32" && Number.isInteger(child.pid)) {
        stopWindowsTree(child);
      } else if (Number.isInteger(child.pid)) {
        process.kill(-child.pid, "SIGTERM");
      } else {
        child.kill?.("SIGTERM");
      }
    } catch {
      try { child.kill?.("SIGTERM"); } catch {}
    }
    await Promise.race([
      new Promise((resolve) => child.once?.("exit", resolve)),
      sleep(this.platform === "win32" ? 5500 : 1800),
    ]);
    if (this.child === child) {
      try { child.kill?.("SIGKILL"); } catch {}
      this.child = null;
    }
    this.state = { ...this.state, status: "stopped", url: null };
    this.publish({ type: "state", state: this.snapshot() });
    return this.snapshot();
  }

  async dispose() {
    await this.stop();
    this.listeners.clear();
  }
}

export function resolvePreviewCommand(packageJson, manager = "npm", port = 4173) {
  if (!["npm", "pnpm", "yarn", "bun"].includes(manager)) throw new Error("Unsupported package manager.");
  const script = packageJson?.scripts?.dev;
  if (typeof script !== "string" || !script.trim()) {
    throw new Error("This project does not define a dev script in package.json.");
  }
  const hostFlag = script.match(/(?:--host|--hostname)(?:=|\s+)([^\s]+)/i);
  if (hostFlag && !["127.0.0.1", "localhost", "::1"].includes(hostFlag[1].replace(/^["']|["']$/g, ""))) {
    throw new Error("The dev script explicitly binds to a non-local host. Change it to 127.0.0.1 before starting an Anyway preview.");
  }
  const dependencies = { ...packageJson.dependencies, ...packageJson.devDependencies };
  const nextApp = Object.prototype.hasOwnProperty.call(dependencies, "next");
  const supportsHostFlags = nextApp || ["vite", "astro", "nuxt", "@sveltejs/kit", "webpack-dev-server", "parcel", "@angular/cli"].some((name) => Object.prototype.hasOwnProperty.call(dependencies, name));
  const args = ["run", "dev"];
  if (supportsHostFlags) {
    args.push("--", nextApp ? "--hostname" : "--host", "127.0.0.1", "--port", String(port));
  }
  return { command: manager, args };
}
