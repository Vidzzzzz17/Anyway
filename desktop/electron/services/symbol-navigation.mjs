import fs from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { parser } from "@lezer/javascript";
import { runCompilerNavigation } from "./compiler-navigation-job.mjs";

const parsers = {
  js: parser.configure({ dialect: "jsx" }),
  ts: parser.configure({ dialect: "ts" }),
  tsx: parser.configure({ dialect: "ts jsx" }),
};

const ignored = new Set(["node_modules", "bower_components", "vendor", "dist", "dist-ssr", "build",
  "release", "release-build", "out", "coverage", "generated", "__generated__"]);
const definition = new Set(["VariableDefinition", "TypeDefinition", "PropertyDefinition", "Label"]);
const reference = new Set(["VariableName", "TypeName", "PropertyName", "JSXIdentifier", "LabelName"]);
const identifier = /^[$_\p{ID_Start}][$\u200C\u200D\p{ID_Continue}]*$/u;

function flavor(filePath) {
  if (/\.(?:min|bundle|generated|gen)\.[cm]?[jt]sx?$/i.test(filePath)) return null;
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".tsx") return "tsx";
  if ([".ts", ".cts", ".mts"].includes(ext)) return "ts";
  if ([".js", ".jsx", ".cjs", ".mjs"].includes(ext)) return "js";
  return null;
}

function relativeInside(root, target) {
  const rel = path.relative(root, target);
  if (!rel || rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel))
    throw new Error("The navigation target is outside the open workspace.");
  return rel;
}

function allowed(relative) {
  const parts = relative.split(path.sep);
  return parts.every((part) => !part.startsWith(".") && !ignored.has(part.toLowerCase())) && !!flavor(relative);
}

function samePath(left, right) {
  if (process.platform === "win32") return left.toLowerCase() === right.toLowerCase();
  return left === right;
}

function locate(start, lineStarts) {
  let low = 0, high = lineStarts.length;
  while (high - low > 1) {
    const mid = (low + high) >>> 1;
    if (lineStarts[mid] <= start) low = mid;
    else high = mid;
  }
  return { line: low + 1, column: start - lineStarts[low] + 1 };
}

export function findSymbolLocations(content, filePath, symbol, limit = 100) {
  const lang = flavor(filePath);
  if (!lang || !content.includes(symbol)) return [];
  const starts = [0];
  for (const match of content.matchAll(/\r\n|\n|\r/g)) starts.push(match.index + match[0].length);
  const tree = parsers[lang].parse(content);
  const results = [];
  tree.iterate({
    enter(node) {
      if (results.length >= limit) return false;
      if (!definition.has(node.name) && !reference.has(node.name)) return;
      if (node.to - node.from !== symbol.length || content.slice(node.from, node.to) !== symbol) return;
      const syntax = node.node;
      const parent = syntax.parent;
      let kind = definition.has(node.name) ? "definition" : "reference";
      if (parent?.name === "Property" && parent.from === node.from && parent.to === node.to)
        kind = "reference"; // Shorthand object property reads the variable.
      if (kind === "definition") {
        for (let p = parent; p; p = p.parent) {
          if (p.name === "ImportDeclaration") {
            kind = "reference";
            break;
          }
        }
      }
      const { line, column } = locate(node.from, starts);
      const snippetFrom = Math.max(starts[line - 1], node.from - 56);
      const snippetTo = Math.min(starts[line] ?? content.length, node.to + 94);
      const text = content.slice(snippetFrom, snippetTo).trim();
      results.push({ kind, line, column, text });
    },
  });
  return results;
}

async function checkedRead(root, realRoot, target, max) {
  const rel = relativeInside(root, target);
  if (!allowed(rel)) throw new Error("That file is not eligible for symbol navigation.");
  const expected = path.join(realRoot, rel);
  const real = await fs.realpath(target);
  if (!samePath(real, expected)) throw new Error("Navigation skips symlinks and junctions.");
  const guardedFlags = process.platform === "win32" ? 0 : (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const handle = await fs.open(real, constants.O_RDONLY | guardedFlags);
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.size > max) return null;
    const current = await fs.realpath(target);
    const atPath = await fs.lstat(current);
    if (!samePath(current, real) || !atPath.isFile() || atPath.dev !== before.dev || atPath.ino !== before.ino)
      throw new Error("The navigation target changed.");
    const buffer = Buffer.allocUnsafe(before.size + 1);
    let count = 0;
    while (count < buffer.length) {
      const { bytesRead } = await handle.read(buffer, count, buffer.length - count, count);
      if (!bytesRead) break;
      count += bytesRead;
    }
    const after = await handle.stat();
    if (count !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs ||
        after.ctimeMs !== before.ctimeMs || buffer.subarray(0, count).includes(0)) return null;
    const content = buffer.subarray(0, count).toString("utf8");
    if (!Buffer.from(content).equals(buffer.subarray(0, count))) return null;
    return { content, mtimeMs: after.mtimeMs };
  } finally {
    await handle.close();
  }
}

export async function readNavigationTarget(workspace, filePath) {
  const { root, realRoot } = workspace ?? {};
  if (!root || typeof filePath !== "string" || !path.isAbsolute(filePath)) throw new Error("Open a workspace first.");
  const snapshot = await checkedRead(root, realRoot, filePath, 2 * 1024 * 1024);
  if (!snapshot) throw new Error("The navigation target changed or is no longer supported.");
  return snapshot;
}

const defaults = { entries: 4500, files: 350, bytes: 8 * 1024 * 1024, perFile: 160 * 1024, duration: 1800,
  depth: 14, matches: 100 };

export async function searchSymbols(workspace, request, isCurrent = () => true, options = {}) {
  const { root, realRoot } = workspace ?? {};
  const limits = { ...defaults, ...options };
  if (!root) throw new Error("Open a workspace folder to search symbols.");
  const { symbol, activePath, buffer, line, column, kind } = request ?? {};
  const wantsRename = kind === "rename";
  const useCompiler = Number.isSafeInteger(line) && line > 0 && Number.isSafeInteger(column) && column > 0;
  const compilerFiles = new Map();
  let lexicalLimited = false;
  if (typeof symbol !== "string" || symbol.length > 100 || !identifier.test(symbol))
    throw new Error("Select an identifier or put the caret on one.");
  const result = {
    definitions: [], references: [], filesScanned: 0, limited: false,
    mode: "name", renameLocations: [], renameReason: "",
  };
  if (!samePath(await fs.realpath(root), realRoot)) throw new Error("The workspace path changed. Reopen the folder.");
  const start = performance.now();
  let entries = 0, totalBytes = 0;
  const work = [{ dir: root, depth: 0 }];
  const stopped = () => {
    if (!isCurrent()) throw new Error("Symbol search was superseded.");
    if (entries >= limits.entries || result.filesScanned >= limits.files ||
        totalBytes >= limits.bytes || performance.now() - start > limits.duration ||
        (!useCompiler && result.definitions.length >= limits.matches && result.references.length >= limits.matches)) {
      result.limited = true;
      return true;
    }
    return false;
  };

  async function scan(target, text) {
    const rel = relativeInside(root, target);
    if (!allowed(rel)) return;
    let content = text;
    if (typeof content !== "string") {
      try {
        content = (await checkedRead(root, realRoot, target, limits.perFile))?.content;
      } catch {
        if (useCompiler) result.limited = true;
        return;
      }
    }
    if (typeof content !== "string") {
      if (useCompiler) result.limited = true;
      return;
    }
    const size = Buffer.byteLength(content);
    if (size > limits.perFile || totalBytes + size > limits.bytes) {
      result.limited = true;
      return;
    }
    totalBytes += size;
    result.filesScanned++;
    const relative = rel.split(path.sep).join("/");
    if (useCompiler) compilerFiles.set(relative, { path: target, relative, content });
    if (wantsRename || !content.includes(symbol)) return;
    const found = findSymbolLocations(content, rel, symbol, limits.matches * 2);
    if (found.length >= limits.matches * 2) lexicalLimited = true;
    for (const match of found) {
      const bucket = match.kind === "definition" ? result.definitions : result.references;
      if (bucket.length >= limits.matches) {
        lexicalLimited = true;
        continue;
      }
      bucket.push({ path: target, relative: rel.split(path.sep).join("/"), ...match });
    }
  }

  let overlay;
  if (typeof activePath === "string" && path.isAbsolute(activePath)) {
    try {
      const rel = relativeInside(root, activePath);
      const expected = path.join(realRoot, rel);
      if (allowed(rel) && samePath(await fs.realpath(activePath), expected) &&
          (await fs.lstat(activePath)).isFile()) overlay = activePath;
    } catch { /* A departed editor buffer must not redirect the scan. */ }
  }
  if (overlay && !stopped()) {
    if (typeof buffer === "string" && buffer.length > limits.perFile) result.limited = true;
    else await scan(overlay, buffer);
  }
  while (work.length && !stopped()) {
    const { dir, depth } = work.shift();
    let handle;
    try {
      const rel = path.relative(root, dir);
      if (!samePath(await fs.realpath(dir), path.join(realRoot, rel))) continue;
      handle = await fs.opendir(dir);
    } catch { continue; }
    for await (const entry of handle) {
      if (stopped()) break;
      entries++;
      if (entry.name.startsWith(".") || ignored.has(entry.name.toLowerCase()) || entry.isSymbolicLink()) continue;
      const target = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < limits.depth) work.push({ dir: target, depth: depth + 1 });
        else result.limited = true;
      } else if (entry.isFile() && !samePath(target, overlay ?? "") && flavor(target)) {
        await scan(target);
      }
    }
  }
  if (!isCurrent()) throw new Error("Symbol search was superseded.");
  if (useCompiler && overlay && compilerFiles.size) {
    const active = relativeInside(root, overlay).split(path.sep).join("/");
    const compiler = await runCompilerNavigation({
      files: [...compilerFiles.values()].map(({ relative, content }) => ({ relative, content })),
      active, symbol, line, column, rename: wantsRename, cap: limits.matches,
    }, isCurrent);
    if (!isCurrent()) throw new Error("Symbol search was superseded.");
    if (compiler) {
      const withPaths = (locations) => locations.flatMap((location) => {
        const file = compilerFiles.get(location.relative);
        return file ? [{ ...location, path: file.path }] : [];
      });
      return {
        ...result, mode: "compiler", limited: result.limited || compiler.limited,
        definitions: withPaths(compiler.definitions), references: withPaths(compiler.references),
        renameLocations: withPaths(compiler.renameLocations), renameReason: compiler.renameReason,
      };
    }
  }
  if (wantsRename) result.renameReason = "No local TypeScript binding found. Rename preview never uses name-only matches.";
  result.limited ||= lexicalLimited;
  return result;
}
