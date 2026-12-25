import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";

const IGNORED = new Set([
  ".git", ".next", ".nuxt", ".output", ".turbo", ".vercel", "node_modules",
  "bower_components", "vendor", "dist", "dist-ssr", "build", "release",
  "coverage", "out", "generated", "__generated__",
]);
const SOURCE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro)$/i;
const IMPORTS = [
  /\b(?:import|export)\s+(?:[^'";]*?\s+from\s*)?["']([^"'\n]+)["']/g,
  /\bimport\s*\(\s*["']([^"'\n]+)["']\s*\)/g,
  /\brequire\s*\(\s*["']([^"'\n]+)["']\s*\)/g,
];
const EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs", ".vue", ".svelte", ".astro", ".json"];

function inside(root, target) {
  const relative = path.relative(root, target);
  return relative !== "" && !path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep);
}
function digest(value) {
  return createHash("sha256").update(value).digest("hex");
}
function packageName(specifier) {
  if (specifier.startsWith("@")) return specifier.split("/").slice(0, 2).join("/");
  return specifier.split("/")[0];
}
function importSpecifiers(source) {
  const found = new Set();
  for (const pattern of IMPORTS) {
    pattern.lastIndex = 0;
    for (const match of source.matchAll(pattern)) found.add(match[1]);
  }
  return [...found];
}

async function resolveLocal(root, from, specifier, known) {
  if (!specifier.startsWith(".")) return null;
  const base = path.resolve(path.dirname(from), specifier);
  if (!inside(root, base) && base !== root) return null;
  const candidates = [base, ...EXTENSIONS.map((extension) => base + extension),
    ...EXTENSIONS.map((extension) => path.join(base, "index" + extension))];
  for (const candidate of candidates) {
    const relative = path.relative(root, candidate).split(path.sep).join("/");
    if (known.has(relative)) return relative;
  }
  return null;
}

/**
 * Build a bounded, read-only project dependency graph.
 * Only source files inside the selected workspace are read; symlinks and generated
 * directories are skipped. No code is executed and no files are modified.
 */
export async function buildProjectGraph(workspace, options = {}) {
  if (typeof workspace !== "string" || !path.isAbsolute(workspace))
    throw new Error("Open a local workspace before building its project graph.");
  const limits = {
    files: 2_000, bytes: 24 * 1024 * 1024, perFile: 512 * 1024,
    depth: 18, durationMs: 4_000, ...options,
  };
  const root = await fs.realpath(workspace);
  const started = performance.now();
  const files = [];
  const queue = [{ directory: root, depth: 0 }];
  let bytesRead = 0;
  let limited = false;

  while (queue.length) {
    if (performance.now() - started > limits.durationMs || files.length >= limits.files ||
        bytesRead >= limits.bytes) { limited = true; break; }
    const current = queue.shift();
    let entries;
    try { entries = await fs.readdir(current.directory, { withFileTypes: true }); }
    catch { continue; }
    for (const entry of entries) {
      if (performance.now() - started > limits.durationMs || files.length >= limits.files ||
          bytesRead >= limits.bytes) { limited = true; break; }
      if (entry.name.startsWith(".") || IGNORED.has(entry.name.toLowerCase()) || entry.isSymbolicLink()) continue;
      const absolute = path.join(current.directory, entry.name);
      if (entry.isDirectory()) {
        if (current.depth < limits.depth) queue.push({ directory: absolute, depth: current.depth + 1 });
        else limited = true;
        continue;
      }
      if (!entry.isFile() || !SOURCE.test(entry.name)) continue;
      try {
        const real = await fs.realpath(absolute);
        if (!inside(root, real)) continue;
        const stat = await fs.stat(real);
        if (stat.size > limits.perFile || bytesRead + stat.size > limits.bytes) { limited = true; continue; }
        const content = await fs.readFile(real, "utf8");
        bytesRead += Buffer.byteLength(content);
        const relative = path.relative(root, real).split(path.sep).join("/");
        files.push({ path: relative, hash: digest(content), size: Buffer.byteLength(content), source: content });
      } catch { /* unreadable or changing files are omitted */ }
    }
  }

  const known = new Set(files.map((file) => file.path));
  const nodes = files.map(({ path: filePath, hash, size }) => ({ id: filePath, kind: "file", hash, size }));
  const edges = [];
  const unresolved = [];
  const externalPackages = new Set();
  for (const file of files) {
    for (const specifier of importSpecifiers(file.source)) {
      const local = await resolveLocal(root, path.join(root, file.path), specifier, known);
      if (local) edges.push({ from: file.path, to: local, kind: "imports" });
      else if (!specifier.startsWith(".")) {
        const name = packageName(specifier);
        if (name) externalPackages.add(name);
        edges.push({ from: file.path, to: name, kind: "external" });
      } else unresolved.push({ from: file.path, specifier });
    }
  }
  edges.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  let manifest = {};
  try {
    const raw = await fs.readFile(path.join(root, "package.json"), "utf8");
    if (Buffer.byteLength(raw) <= limits.perFile) {
      const parsed = JSON.parse(raw);
      manifest = {
        name: typeof parsed.name === "string" ? parsed.name : null,
        packageManager: typeof parsed.packageManager === "string" ? parsed.packageManager : null,
        scripts: Object.keys(parsed.scripts ?? {}).sort(),
        dependencies: Object.keys({ ...parsed.dependencies, ...parsed.devDependencies }).sort(),
      };
    }
  } catch { /* package.json is optional */ }

  const filesByIncoming = new Map();
  const filesByOutgoing = new Map();
  for (const edge of edges) {
    if (edge.kind !== "imports") continue;
    filesByOutgoing.set(edge.from, (filesByOutgoing.get(edge.from) ?? 0) + 1);
    filesByIncoming.set(edge.to, (filesByIncoming.get(edge.to) ?? 0) + 1);
  }
  return {
    root,
    generatedAt: new Date().toISOString(),
    limited,
    summary: {
      files: nodes.length, localImports: edges.filter((edge) => edge.kind === "imports").length,
      externalImports: edges.filter((edge) => edge.kind === "external").length,
      unresolvedImports: unresolved.length, packages: externalPackages.size, bytesRead,
    },
    manifest,
    nodes,
    edges,
    unresolved,
    hotspots: nodes.map((node) => ({
      path: node.id, incoming: filesByIncoming.get(node.id) ?? 0,
      outgoing: filesByOutgoing.get(node.id) ?? 0,
    })).sort((a, b) => b.incoming - a.incoming || b.outgoing - a.outgoing).slice(0, 20),
    packages: [...externalPackages].sort(),
  };
}
