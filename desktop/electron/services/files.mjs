import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import { dialog } from "electron";
import { literalMatcher, searchLine } from "./search-matches.mjs";
import { readWorkspaceText } from "./workspace-text-read.mjs";
import { captureReviewFile, sameReviewFile, applyReviewedChanges } from "./reviewed-files.mjs";
import { SemanticProjectIndex } from "./semantic-index.mjs";

const IGNORED = new Set([
  "node_modules",
  ".git",
  "dist",
  "dist-ssr",
  "build",
  "release",
  "release-build",
  "out",
  ".output",
  ".wrangler",
  ".tanstack",
  ".next",
  ".turbo",
  ".cache",
  "coverage",
  ".venv",
  "__pycache__",
]);

const MAX_READ = 2 * 1024 * 1024;
const MAX_SEARCH_FILE = 300 * 1024;

let activeRoot = null;
let navigationWorkspace = null;
let watcher = null;
let changeHandler = null;
let semanticIndex = null;

export function setChangeHandler(fn) {
  changeHandler = fn;
}

export function getRoot() {
  return activeRoot;
}

export function getNavigationWorkspace() {
  return navigationWorkspace;
}

function assertInside(target) {
  if (!activeRoot) throw new Error("Open a folder first.");
  const resolved = path.resolve(target);
  const rel = path.relative(activeRoot, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel))
    throw new Error("That path is outside the open project.");
  return resolved;
}

function startWatch() {
  watcher?.close();
  watcher = null;
  try {
    let timer = null;
    watcher = fsSync.watch(activeRoot, { recursive: true }, () => {
      clearTimeout(timer);
      timer = setTimeout(() => changeHandler?.(), 350);
    });
  } catch {
    watcher = null;
  }
}

export function stopWatch() {
  watcher?.close();
  watcher = null;
}

export async function chooseFolder(win) {
  const result = await dialog.showOpenDialog(win, {
    title: "Open folder",
    properties: ["openDirectory"],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  return openFolderAt(result.filePaths[0]);
}

export async function openFolderAt(dir) {
  const root = path.resolve(dir);
  const stat = await fs.stat(root);
  if (!stat.isDirectory()) throw new Error("That is not a folder.");
  const realRoot = await fs.realpath(root);
  activeRoot = root;
  semanticIndex = new SemanticProjectIndex(root);
  navigationWorkspace = { root, realRoot };
  startWatch();
  return { root, name: path.basename(root) };
}

export async function listDir(dir) {
  const target = assertInside(dir);
  const entries = await fs.readdir(target, { withFileTypes: true });
  return entries
    .filter((entry) => !IGNORED.has(entry.name) && !entry.name.startsWith(".DS_Store"))
    .map((entry) => ({
      name: entry.name,
      path: path.join(target, entry.name),
      type: entry.isDirectory() ? "dir" : "file",
    }))
    .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "dir" ? -1 : 1));
}

export async function listAll() {
  const files = [];
  async function walk(dir, depth) {
    if (depth > 10 || files.length >= 4000) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (IGNORED.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full, depth + 1);
      else if (entry.isFile()) files.push(path.relative(activeRoot, full).split(path.sep).join("/"));
      if (files.length >= 4000) return;
    }
  }
  await walk(activeRoot, 0);
  return files;
}

export async function readFile(filePath) {
  const target = assertInside(filePath);
  const stat = await fs.stat(target);
  if (!stat.isFile()) throw new Error("That is not a file.");
  if (stat.size > MAX_READ) throw new Error("File is larger than 2 MB and cannot be opened.");
  const buffer = await fs.readFile(target);
  if (buffer.includes(0)) throw new Error("Binary files cannot be opened in the editor.");
  return { content: buffer.toString("utf8"), mtimeMs: stat.mtimeMs };
}

export const reviewSnapshot = (filePath) => captureReviewFile(activeRoot, filePath);
export const applyReviewed = (changes) => applyReviewedChanges(activeRoot, changes);
export { sameReviewFile };

export async function writeFile(filePath, content) {
  const target = assertInside(filePath);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, String(content), "utf8");
  return { mtimeMs: Date.now() };
}

export async function createEntry(parent, name, type) {
  const clean = String(name ?? "").trim();
  if (!clean || clean.includes("/") || clean.includes("\\") || clean === "." || clean === "..")
    throw new Error("Enter a valid name without slashes.");
  const target = assertInside(path.join(parent, clean));
  if (fsSync.existsSync(target)) throw new Error("An entry with that name already exists.");
  if (type === "dir") await fs.mkdir(target);
  else await fs.writeFile(target, "", "utf8");
  return { path: target, type };
}

export async function saveAs(win, suggestedName, content) {
  const result = await dialog.showSaveDialog(win, {
    title: "Save file",
    defaultPath: suggestedName,
  });
  if (result.canceled || !result.filePath) return null;
  await fs.writeFile(result.filePath, String(content), "utf8");
  return result.filePath;
}

export async function search(query, options, isCurrent = () => true) {
  const workspace = navigationWorkspace;
  const matcher = literalMatcher(query, options);
  if (!workspace || !matcher) return [];
  const { root, realRoot } = workspace;
  const results = [];
  let visited = 0;
  const done = () => results.length >= 150 || visited > 8000 || workspace !== navigationWorkspace || !isCurrent();
  // Reject directory links and file links, including a path changed while walking.
  async function isInside(target) {
    const resolved = await fs.realpath(target).catch(() => null);
    if (!resolved) return false;
    const expected = path.join(realRoot, path.relative(root, target));
    return path.relative(expected, resolved) === "";
  }
  async function walk(dir, depth) {
    if (depth > 10 || done() || !(await isInside(dir)) || done()) return;
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (done()) return;
      visited++;
      if (IGNORED.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full, depth + 1);
        continue;
      }
      if (!entry.isFile()) continue;
      const snapshot = await readWorkspaceText(root, realRoot, full, MAX_SEARCH_FILE).catch(() => null);
      if (!snapshot || done()) continue;
      const lines = snapshot.content.split(/\r\n?|\n/);
      const relative = path.relative(root, full).split(path.sep).join("/");
      for (let i = 0; i < lines.length && results.length < 150; i++) {
        const limit = options?.allMatches === true ? 150 - results.length : 1;
        for (const hit of searchLine(lines[i], matcher, limit)) {
          results.push({ path: full, relative, line: i + 1, ...hit });
        }
      }
    }
  }
  await walk(root, 0);
  return workspace === navigationWorkspace && isCurrent() ? results : [];
}

export async function readSearchTarget(filePath) {
  const workspace = navigationWorkspace;
  if (!workspace || typeof filePath !== "string" || !path.isAbsolute(filePath))
    throw new Error("Open a workspace first.");
  const snapshot = await readWorkspaceText(workspace.root, workspace.realRoot, filePath, MAX_SEARCH_FILE);
  if (!snapshot || workspace !== navigationWorkspace)
    throw new Error("That search result changed or is no longer available.");
  return snapshot;
}

const AGENT_READ_CAP = 20_000;
const INDEX_FILE_CAP = 200 * 1024;
const INDEX_FILE_LIMIT = 2_000;

export async function readForAgent(filePath) {
  const target = assertInside(path.isAbsolute(filePath) ? filePath : path.join(activeRoot, String(filePath ?? "")));
  const stat = await fs.stat(target).catch(() => null);
  if (!stat?.isFile()) throw new Error(`No file at ${filePath}. Try list or search first.`);
  if (stat.size > MAX_SEARCH_FILE)
    throw new Error(`${filePath} is ${Math.round(stat.size / 1024)} KB, too large to inspect.`);
  const snapshot = await reviewSnapshot(target);
  return {
    name: target,
    relative: path.relative(activeRoot, target).split(path.sep).join("/"),
    content: snapshot.content.slice(0, AGENT_READ_CAP),
    snapshot,
  };
}

export async function listForAgent(dirPath) {
  const target = assertInside(path.isAbsolute(dirPath) ? dirPath : path.join(activeRoot, String(dirPath ?? "")));
  const entries = await fs.readdir(target, { withFileTypes: true });
  return entries
    .filter((entry) => !IGNORED.has(entry.name))
    .slice(0, 200)
    .map((entry) => (entry.isDirectory() ? `${entry.name}/` : entry.name));
}

export async function semanticSearch(query, limit = 8) {
  if (!activeRoot) return { results: [], stats: { indexed: 0, reused: 0, removed: 0, limited: false } };
  if (!semanticIndex || semanticIndex.root !== path.resolve(activeRoot)) semanticIndex = new SemanticProjectIndex(activeRoot);
  return semanticIndex.search(query, limit);
}

export async function rankFiles(query, limit = 4) {
  if (!activeRoot) return [];
  const terms = [...new Set(String(query ?? "").toLowerCase().match(/[a-z_][a-z0-9_-]{2,}/g) ?? [])].slice(0, 6);
  if (!terms.length) return [];
  const scored = [];
  let visited = 0;
  async function walk(dir, depth) {
    if (depth > 12 || visited >= INDEX_FILE_LIMIT) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (IGNORED.has(entry.name) || entry.name.startsWith(".")) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full, depth + 1);
        continue;
      }
      if (!entry.isFile() || visited >= INDEX_FILE_LIMIT) continue;
      visited++;
      let stat;
      try {
        stat = await fs.stat(full);
      } catch {
        continue;
      }
      if (stat.size === 0 || stat.size > INDEX_FILE_CAP) continue;
      let text;
      try {
        const buffer = await fs.readFile(full);
        if (buffer.includes(0)) continue;
        text = buffer.toString("utf8").toLowerCase();
      } catch {
        continue;
      }
      const name = entry.name.toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (name.includes(term)) score += 8;
        let hits = 0;
        let from = 0;
        while (hits < 8) {
          const at = text.indexOf(term, from);
          if (at < 0) break;
          hits++;
          from = at + term.length;
        }
        score += hits;
      }
      if (score > 0)
        scored.push({ path: full, relative: path.relative(activeRoot, full).split(path.sep).join("/"), score });
    }
  }
  await walk(activeRoot, 0);
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}
