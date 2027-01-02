import { diagnosticExcerpt } from "./diagnostics.mjs";
import { stopWindowsTree } from "./windows-stop.mjs";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { testFailureLocations } from "./test-failure-locations.mjs";

const APPROVAL_MS = 90_000;
const TEST_TIMEOUT_MS = 60_000;
const OUTPUT_LIMIT = 64 * 1024;
const MANIFEST_LIMIT = 512 * 1024;
const SCRIPT_LIMIT = 4_000;

const isWindows = process.platform === "win32";
function within(root, target) {
  const rel = path.relative(root, target);
  return rel === "" || (!path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + path.sep));
}

async function getManifest(workspace) {
  if (!workspace) throw new Error("Open an existing project folder first.");
  const root = await fs.realpath(workspace);
  let manifest;
  try {
    manifest = await fs.realpath(path.join(root, "package.json"));
  } catch {
    throw new Error("This project has no root package.json.");
  }
  if (path.dirname(manifest) !== root) throw new Error("The test manifest must be inside the open project.");
  const stat = await fs.stat(manifest);
  if (!stat.isFile() || stat.size > MANIFEST_LIMIT) throw new Error("The root package.json could not be reviewed.");
  const bytes = await fs.readFile(manifest);
  if (bytes.length > MANIFEST_LIMIT) throw new Error("The root package.json is too large to review.");
  let parsed;
  try { parsed = JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, "")); }
  catch { throw new Error("The root package.json is not valid JSON."); }
  return { root, scripts: parsed?.scripts ?? {}, digest: createHash("sha256").update(bytes).digest("hex") };
}

function reviewScript(manifest, kind, timeoutMs) {
  const script = manifest.scripts[kind];
  if (typeof script !== "string" || !script.trim()) throw new Error(`This project does not declare scripts.${kind} in its root package.json.`);
  if (script.length > SCRIPT_LIMIT) throw new Error("The test script is too long to display for approval.");
  return { token: randomUUID(), kind, script, workspace: manifest.root, timeoutMs, command: "npm --ignore-scripts run " + kind };
}

async function outsideFile(root, candidate) {
  try {
    const real = await fs.realpath(candidate);
    if (within(root, real) || !(await fs.stat(real)).isFile()) return null;
    return real;
  } catch {
    return null;
  }
}

async function findRuntime(root) {
  // Avoid searching the project or implicit current directory when resolving Node/npm.
  const dirs = [];
  for (const entry of (process.env.PATH ?? "").split(path.delimiter)) {
    const value = entry.trim().replace(/^"|"$/g, "");
    if (!path.isAbsolute(value) || within(root, value) || (isWindows && value.startsWith("\\\\"))) continue;
    try {
      const real = await fs.realpath(value);
      if (!within(root, real) && !dirs.includes(real)) dirs.push(real);
    } catch { /* ignore old PATH entries */ }
  }
  for (const dir of dirs) {
    const node = await outsideFile(root, path.join(dir, isWindows ? "node.exe" : "node"));
    if (!node) continue;
    const candidates = [
      path.join(dir, "node_modules", "npm", "bin", "npm-cli.js"),
      path.join(path.dirname(node), "node_modules", "npm", "bin", "npm-cli.js"),
      path.join(dir, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"),
      path.join(dir, "..", "share", "nodejs", "npm", "bin", "npm-cli.js"),
      ...(!isWindows ? [path.join(dir, "npm")] : []),
    ];
    for (const candidate of candidates) {
      const npm = await outsideFile(root, candidate);
      if (npm && /npm-cli\.js$/i.test(npm)) return { node, npm, path: dirs.join(path.delimiter) };
    }
  }
  throw new Error("Install Node.js with npm and add it to PATH, then reopen Anyway.");
}

export class ProjectTestRunner {
  constructor(workspace, { timeoutMs = TEST_TIMEOUT_MS } = {}) {
    this.workspace = workspace;
    this.timeoutMs = timeoutMs;
    this.approvals = new Map();
    this.active = null;
  }

  isRunning() {
    return this.active !== null;
  }

  async preview(owner, kind = "test") {
    this.approvals.delete(owner);
    if (kind !== "test" && kind !== "typecheck") throw new Error("Unsupported project check.");
    return (await this.#review(owner, [kind]))[0];
  }

  async previewSuite(owner) {
    return this.#review(owner);
  }

  async #review(owner, requested) {
    if (this.active) throw new Error("A project check is already running.");
    const batch = { remaining: new Map() };
    this.approvals.set(owner, batch);
    const workspace = this.workspace();
    const manifest = await getManifest(workspace);
    if (workspace !== this.workspace() || this.approvals.get(owner) !== batch)
      throw new Error("Workspace or approval changed. Review the checks again.");
    const kinds = requested ?? ["typecheck", "test", "lint", "build"].filter((kind) =>
      typeof manifest.scripts[kind] === "string" && manifest.scripts[kind].trim());
    if (!kinds.length) throw new Error("Add a typecheck, test, lint or build script to the root package.json first.");
    const checks = kinds.map((kind) => reviewScript(manifest, kind, this.timeoutMs));
    batch.expiresAt = Date.now() + APPROVAL_MS;
    for (const { token, kind } of checks) {
      batch.remaining.set(token, { root: manifest.root, digest: manifest.digest, kind });
    }
    return checks;
  }

  async run(owner, token) {
    if (this.active) throw new Error("Project tests are already running.");
    const batch = this.approvals.get(owner);
    const approval = batch?.remaining.get(token);
    if (!approval || typeof token !== "string")
      throw new Error("Review the project's test script before running it.");
    this.approvals.delete(owner);
    batch.remaining.delete(token);
    if (batch.expiresAt <= Date.now()) throw new Error("That approval expired. Review the test again.");
    const checked = async () => {
      let current;
      try { current = await getManifest(this.workspace()); } catch { /* fail closed */ }
      if (!current || current.root !== approval.root || current.digest !== approval.digest)
        throw new Error("The workspace or package.json changed. Review the test again.");
    };
    const state = { owner, child: null, reason: null, force: null };
    this.active = state;
    try {
      await checked();
      const runtime = await findRuntime(approval.root);
      await checked();
      if (state.reason) return { status: state.reason, exitCode: null, output: "", truncated: false, locations: [] };
      const result = await this.execute(state, approval.root, runtime, approval.kind);
      const locations = result.status === "failed" ? await testFailureLocations(approval.root, result.output) : [];
      // Only a successful run can unlock the next reviewed command. Each
      // command rechecks the original manifest immediately before spawning.
      if (result.status === "passed" && !state.reason && batch.remaining.size && !state.disposed) {
        batch.expiresAt = Date.now() + APPROVAL_MS;
        this.approvals.set(owner, batch);
      }
      return { ...result, locations, excerpt: diagnosticExcerpt(result.output) };
    } finally {
      if (this.active === state) this.active = null;
    }
  }

  execute(state, root, runtime, kind) {
    return new Promise((resolve) => {
      let output = "";
      let truncated = false;
      let settled = false;
      let watchdog;
      const onOutput = (text) => {
        output += String(text);
        if (output.length > OUTPUT_LIMIT) {
          output = output.slice(-OUTPUT_LIMIT);
          truncated = true;
        }
      };
      const finish = (status, exitCode) => {
        if (settled) return;
        settled = true;
        clearTimeout(watchdog);
        clearTimeout(state.force);
        resolve({ status, exitCode, output, truncated });
      };
      const winRoot = process.env.SystemRoot ?? process.env.WINDIR ?? "C:\\Windows";
      const scriptShell = isWindows ? path.join(winRoot, "System32", "cmd.exe") : "/bin/sh";
      const env = { PATH: runtime.path, FORCE_COLOR: "0", NO_COLOR: "1", TERM: "dumb", npm_config_offline: "true" };
      const allowed = [
        "SystemRoot", "SYSTEMDRIVE", "WINDIR", "ComSpec", "PATHEXT", "TEMP", "TMP", "TMPDIR",
        "HOME", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "APPDATA", "LOCALAPPDATA", "XDG_CONFIG_HOME", "XDG_CACHE_HOME",
      ];
      // New processes receive only basic OS/runtime settings, not keys held by the app or parent process.
      for (const key of allowed) {
        const value = process.env[key];
        if (value) env[key] = value;
      }
      const child = spawn(runtime.node, [runtime.npm, "--ignore-scripts", "--prefix", root, "--script-shell", scriptShell, "run", kind], {
        cwd: root,
        env,
        shell: false,
        windowsHide: true,
        detached: !isWindows,
        stdio: ["ignore", "pipe", "pipe"],
      });
      state.child = child;
      for (const stream of [child.stdout, child.stderr]) {
        stream.setEncoding("utf8");
        stream.on("data", onOutput);
      }
      state.afterStop = () => {
        state.force = setTimeout(() => {
          child.stdout.destroy();
          child.stderr.destroy();
          finish(state.reason, null);
        }, isWindows ? 5500 : 3000);
      };
      child.once("error", (error) => { onOutput(error.message); finish(state.reason ?? "error", null); });
      child.once("close", (code) => finish(state.reason ?? (code === 0 ? "passed" : "failed"), code));
      watchdog = setTimeout(() => this.stop(state.owner, "timed-out"), this.timeoutMs);
    });
  }

  stop(owner, reason = "cancelled") {
    const state = this.active;
    if (!state || state.owner !== owner || state.reason) return false;
    state.reason = reason;
    const child = state.child;
    if (!child?.pid) return true;
    if (isWindows) {
      stopWindowsTree(child);
    } else {
      try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill(); }
    }
    state.afterStop?.();
    return true;
  }

  dispose(owner = this.active?.owner) {
    if (owner !== undefined) {
      this.approvals.delete(owner);
      if (this.active?.owner === owner) this.active.disposed = true;
      this.stop(owner);
    }
  }
}
