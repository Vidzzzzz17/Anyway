import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import net from "node:net";
import { spawn } from "node:child_process";
import { randomBytes, createHash } from "node:crypto";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as delay } from "node:timers/promises";

export const EMBEDDED_MODEL = "qwen2.5-coder-1.5b-instruct-q4_k_m";
export const ASSETS = Object.freeze([
  Object.freeze({ name: "llama-b13435-bin-win-cpu-x64.zip", url: "https://github.com/ggml-org/llama.cpp/releases/download/b13435/llama-b13435-bin-win-cpu-x64.zip", sha256: "370cb8d2d0c1735a5fb83eec6d4a6916f39566b9fbb864baee9f0d409b47189c", maxSize: 512 * 1024 ** 2 }),
  Object.freeze({ name: "qwen2.5-coder-1.5b-instruct-q4_k_m.gguf", url: "https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/resolve/main/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf", sha256: "cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046", maxSize: 1_300_000_000 }),
]);

export function isDownloadHost(raw) {
  try {
    const u = new URL(raw); const host = u.hostname;
    return u.protocol === "https:" && !u.username && !u.password && (!u.port || u.port === "443") &&
      (host === "github.com" || host === "release-assets.githubusercontent.com" || host === "objects.githubusercontent.com" ||
        host === "huggingface.co" || host.endsWith(".huggingface.co") || host.endsWith(".hf.co"));
  } catch { return false; }
}
export async function hashFile(filename, maxSize, signal) {
  const stat = await fsp.lstat(filename);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > maxSize) throw new Error("Local model file is not a regular, bounded file.");
  const h = createHash("sha256");
  const stream = fs.createReadStream(filename, { signal });
  for await (const chunk of stream) h.update(chunk);
  return h.digest("hex");
}
export async function downloadVerified(asset, destination, { fetchImpl = fetch, signal } = {}) {
  if (!isDownloadHost(asset.url)) throw new Error("Unapproved model download host.");
  const tmp = destination + "." + randomBytes(8).toString("hex") + ".part";
  try {
    let url = asset.url; let result;
    for (let i = 0; i < 6; i++) {
      if (!isDownloadHost(url)) throw new Error("Model download redirected to an unapproved host.");
      result = await fetchImpl(url, { redirect: "manual", credentials: "omit", signal });
      if (result.status >= 300 && result.status < 400) {
        const location = result.headers.get("location"); await result.body?.cancel();
        if (!location) throw new Error("Model download has no redirect location.");
        url = new URL(location, url).href; result = null; continue;
      }
      break;
    }
    if (!result?.ok || !result.body) throw new Error("The model download was unavailable.");
    const expected = Number(result.headers.get("content-length") || 0);
    if (expected > asset.maxSize) throw new Error("Model download exceeded its size limit.");
    let size = 0; const hash = createHash("sha256");
    const meter = new Transform({ transform(chunk, _, cb) {
      size += chunk.length;
      if (size > asset.maxSize) return cb(new Error("Model download exceeded its size limit."));
      hash.update(chunk); cb(null, chunk);
    } });
    await pipeline(Readable.fromWeb(result.body), meter, fs.createWriteStream(tmp, { flags: "wx", mode: 0o600 }), { signal });
    if ((expected && expected !== size) || hash.digest("hex") !== asset.sha256) throw new Error("The downloaded file failed its pinned SHA-256 verification.");
    // Exclusive link prevents replacement of an existing destination or a symbolic link.
    await fsp.link(tmp, destination);
  } finally { await fsp.unlink(tmp).catch(() => {}); }
}

export function buildLaunchArgs(modelPath, port, key, threads) {
  return ["--model", modelPath, "--host", "127.0.0.1", "--port", String(port), "--api-key", key,
    "--alias", EMBEDDED_MODEL, "--ctx-size", "8192", "--parallel", "1", "--threads", String(threads),
    "--n-gpu-layers", "0", "--no-webui"];
}
function portOnLoopback() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject); s.listen(0, "127.0.0.1", () => { const port = s.address().port; s.close(e => e ? reject(e) : resolve(port)); });
  });
}
function cleanEnvironment() {
  const systemRoot = process.env.SystemRoot || "C:\\Windows";
  return { SystemRoot: systemRoot, WINDIR: systemRoot, PATH: path.join(systemRoot, "System32"), TEMP: os.tmpdir(), TMP: os.tmpdir() };
}
function runProcess(exe, args, cwd, signal) {
  return new Promise((resolve, reject) => {
    const p = spawn(exe, args, { cwd, env: cleanEnvironment(), shell: false, windowsHide: true, stdio: "ignore", signal });
    p.once("error", reject); p.once("exit", code => code === 0 ? resolve() : reject(new Error("Windows ZIP extraction failed.")));
  });
}
async function findRuntime(dir) {
  const matches = [];
  for (const entry of await fsp.readdir(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error("Unexpected runtime archive link.");
    const item = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      for (const child of await fsp.readdir(item, { withFileTypes: true })) {
        if (child.isSymbolicLink()) throw new Error("Unexpected runtime archive link.");
        if (child.isFile() && child.name.toLowerCase() === "llama-server.exe") matches.push(path.join(item, child.name));
      }
    } else if (entry.isFile() && entry.name.toLowerCase() === "llama-server.exe") matches.push(item);
  }
  if (matches.length !== 1) throw new Error("Pinned Windows runtime did not contain exactly one llama-server executable.");
  return matches[0];
}

export class EmbeddedEngine {
  constructor(base, { platform = process.platform, arch = process.arch, fetchImpl = fetch } = {}) {
    this.root = path.join(base, "anyway-embedded-v1");
    this.platform = platform; this.arch = arch; this.fetchImpl = fetchImpl;
    this.installing = null; this.starting = null; this.process = null; this.runtime = null;
    this.session = null; this.controller = null; this.generation = 0;
  }
  get supported() { return this.platform === "win32" && this.arch === "x64"; }
  assetPath(asset) { return path.join(this.root, asset.name); }
  async status() {
    const downloaded = this.supported && (await Promise.all(ASSETS.map(async a => {
      const s = await fsp.lstat(this.assetPath(a)).catch(() => null);
      return !!s?.isFile() && !s.isSymbolicLink() && s.size > 0 && s.size <= a.maxSize;
    }))).every(Boolean);
    return { supported: this.supported, downloaded, running: !!this.session && this.process?.exitCode === null, installing: !!this.installing };
  }
  async ensureCache() {
    await fsp.mkdir(this.root, { recursive: true });
    const stat = await fsp.lstat(this.root);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("The local model cache is not a normal directory.");
  }
  async install() {
    if (!this.supported) throw new Error("Built-in local models currently support Windows x64 only.");
    if (this.installing) return this.installing;
    const controller = new AbortController(); this.controller = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30 * 60_000)]);
    const work = (async () => {
      await this.ensureCache();
      for (const asset of ASSETS) {
        const file = this.assetPath(asset);
        let existing = null;
        try { existing = await hashFile(file, asset.maxSize, signal); } catch (error) { if (error.code !== "ENOENT") throw error; }
        if (existing && existing !== asset.sha256) throw new Error("An existing local download failed verification. Remove the managed download first, then retry.");
        if (!existing) await downloadVerified(asset, file, { fetchImpl: this.fetchImpl, signal });
      }
    })();
    this.installing = work;
    try { await work; } finally { if (this.installing === work) this.installing = null; if (this.controller === controller) this.controller = null; }
    return this.status();
  }
  async remove() {
    this.controller?.abort();
    await this.installing?.catch(() => {});
    this.stop();
    await this.starting?.catch(() => {});
    await this.ensureCache();
    for (const asset of ASSETS) {
      const file = this.assetPath(asset), stat = await fsp.lstat(file).catch(() => null);
      if (stat?.isFile() && !stat.isSymbolicLink()) await fsp.unlink(file);
    }
    return this.status();
  }
  stop() {
    this.generation++; this.session = null; this.controller?.abort();
    const child = this.process; this.process = null;
    if (child && child.exitCode === null) child.kill();
  }
  async start() {
    if (this.session && this.process?.exitCode === null) return this.session;
    if (this.starting) return this.starting;
    if (!this.supported) throw new Error("Built-in local models currently support Windows x64 only.");
    const generation = ++this.generation;
    const work = (async () => {
      const signal = AbortSignal.timeout(120_000);
      if (!(await this.status()).downloaded) throw new Error("Download the built-in model in Settings first.");
      await this.ensureCache();
      for (const asset of ASSETS) {
        if (await hashFile(this.assetPath(asset), asset.maxSize, signal) !== asset.sha256) throw new Error("Local model or runtime failed SHA-256 verification.");
      }
      if (generation !== this.generation) throw new Error("Local model startup cancelled.");
      const dir = await fsp.mkdtemp(path.join(this.root, "runtime-"));
      let child;
      try {
        const tar = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe");
        await runProcess(tar, ["-xf", this.assetPath(ASSETS[0]), "-C", dir], dir, signal);
        const exec = await findRuntime(dir);
        if (generation !== this.generation) throw new Error("Local model startup cancelled.");
        const port = await portOnLoopback(), key = randomBytes(32).toString("hex");
        if (generation !== this.generation) throw new Error("Local model startup cancelled.");
        const origin = "http://127.0.0.1:" + port;
        child = spawn(exec, buildLaunchArgs(this.assetPath(ASSETS[1]), port, key, Math.max(1, Math.min(os.availableParallelism() - 1, 8))), {
          cwd: path.dirname(exec), env: cleanEnvironment(), shell: false, windowsHide: true, stdio: "ignore",
        });
        this.process = child;
        let failed = false;
        child.once("error", () => { failed = true; });
        child.once("close", () => {
          failed = true; if (this.process === child) { this.session = null; this.process = null; }
          void fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
        });
        for (let i = 0; i < 240; i++) {
          if (failed || generation !== this.generation || signal.aborted) throw new Error("Local model failed to start or was stopped.");
          try {
            const auth = { Authorization: "Bearer " + key };
            const res = await this.fetchImpl(origin + "/v1/models", { headers: auth, redirect: "error", signal: AbortSignal.timeout(1500) });
            if (res.ok && (await res.json()).data?.some(m => m.id === EMBEDDED_MODEL)) {
              const denied = await this.fetchImpl(origin + "/v1/models", { redirect: "error", signal: AbortSignal.timeout(1500) });
              await denied.body?.cancel();
              if (denied.status === 401 && !failed && generation === this.generation) { this.session = { origin, key }; return this.session; }
            }
          } catch { /* Poll only loopback until child is ready. */ }
          await delay(500);
        }
        throw new Error("Local model startup timed out.");
      } catch (error) {
        if (child) child.kill();
        else await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
        throw error;
      }
    })();
    this.starting = work;
    try { return await work; } finally { if (this.starting === work) this.starting = null; }
  }
  async chat(system, prompt, { signal, json = true, maxTokens = 1024, warmOnly = false } = {}) {
    if (warmOnly && !this.session) return "";
    const session = await this.start();
    if (signal?.aborted) throw new Error("Local request cancelled.");
    // Never accept caller-supplied addresses, credentials, model identifiers or shell arguments.
    const res = await this.fetchImpl(session.origin + "/v1/chat/completions", {
      method: "POST", redirect: "error", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(120_000)]) : AbortSignal.timeout(120_000),
      headers: { Authorization: "Bearer " + session.key, "Content-Type": "application/json" },
      body: JSON.stringify({ model: EMBEDDED_MODEL, stream: false, temperature: 0.1, max_tokens: maxTokens,
        messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
        ...(json ? { response_format: { type: "json_object" } } : {}) }),
    });
    if (!res.ok) throw new Error("Local model returned HTTP " + res.status + ". It may have run out of context; select less code.");
    const choice = (await res.json())?.choices?.[0];
    if (!choice || typeof choice.message?.content !== "string") throw new Error("Local model did not return a response.");
    if (choice.finish_reason === "length" && json) throw new Error("Local model response was truncated. Select a smaller task.");
    return choice.message.content;
  }
}
