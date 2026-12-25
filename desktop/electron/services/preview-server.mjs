import fs from "node:fs/promises";
import path from "node:path";
import { spawn as nodeSpawn } from "node:child_process";
import { createServer } from "node:net";

const MAX_OUTPUT = 180;
const START_TIMEOUT_MS = 45_000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function packageCommand(packageJson, root) {
  const declared = String(packageJson.packageManager ?? "").split("@")[0];
  const manager = ["npm", "pnpm", "yarn", "bun"].includes(declared)
    ? declared
    : ["pnpm-lock.yaml", "yarn.lock", "bun.lockb", "bun.lock"].find((name) => name)
      ? null
      : "npm";
  let selected = manager;
  if (!selected) {
    const candidates = [
      ["pnpm-lock.yaml", "pnpm"],
      ["yarn.lock", "yarn"],
      ["bun.lock", "bun"],
      ["bun.lockb", "bun"],
    ];
    selected = "npm";
    for (const [file, value] of candidates) {
      try {
        // The lockfile selection is resolved by the async factory below.
        if (packageJson.__lockfiles?.includes(file)) { selected = value; break; }
      } catch {}
    }
  }
  return {
    command: selected,
    args: selected === "npm" ? ["run", "dev"] : ["run", "dev"],
    script: packageJson.scripts.dev,
    root,
  };
}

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
    } catch {
      throw new Error("Anyway needs a valid package.json to start a project preview.");
    }
    if (typeof packageJson.scripts?.dev !== "string" || !packageJson.scripts.dev.trim()) {
      throw new Error("This project does not define a dev script in package.json.");
    }
    const manager = await detectPackageManager(root, packageJson);
    const port = await this.findPort();
    const command = packageCommand({ ...packageJson, packageManager: manager }, root);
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
        const killer = this.spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
        killer.once?.("error", () => {});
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
      sleep(1800),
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

export function resolvePreviewCommand(packageJson, manager = "npm") {
  if (!["npm", "pnpm", "yarn", "bun"].includes(manager)) throw new Error("Unsupported package manager.");
  if (typeof packageJson?.scripts?.dev !== "string" || !packageJson.scripts.dev.trim()) {
    throw new Error("This project does not define a dev script in package.json.");
  }
  return { command: manager, args: ["run", "dev"] };
}
