import fs from "node:fs/promises";
import path from "node:path";
import { readWorkspaceText } from "./workspace-text-read.mjs";

const samePath = (a, b) => path.relative(a, b) === "";
const outside = rel => rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel);

// File tree and agent context share the same no-link policy as workspace search.
export async function listWorkspaceEntries(workspace, target, current = () => true) {
  if (!workspace || !current()) throw new Error("The workspace changed. Try again.");
  const rel = path.relative(workspace.root, target);
  if (outside(rel)) throw new Error("That path is outside the open project.");
  const expected = path.join(workspace.realRoot, rel);
  const actual = await fs.realpath(target);
  if (!samePath(expected, actual)) throw new Error("Linked directories cannot be listed.");
  const before = await fs.lstat(actual);
  if (!before.isDirectory()) throw new Error("That is not a folder.");
  if (!current()) throw new Error("The workspace changed. Try again.");
  const entries = await fs.readdir(actual, { withFileTypes: true });
  const afterPath = await fs.realpath(target);
  const after = await fs.lstat(afterPath);
  if (!current() || !samePath(expected, afterPath) || !after.isDirectory() ||
      before.dev !== after.dev || before.ino !== after.ino) throw new Error("The directory changed. Try again.");
  return entries.filter(entry => entry.isDirectory() || entry.isFile());
}

export async function rankWorkspaceFiles(workspace, query, limit, ignored, current = () => true) {
  if (!workspace || !current()) return [];
  const terms = [...new Set(String(query ?? "").toLowerCase().match(/[a-z_][a-z0-9_-]{2,}/g) ?? [])].slice(0, 6);
  if (!terms.length) return [];
  const scored = [];
  let visited = 0;
  let readCount = 0;
  const done = () => !current() || visited >= 8000 || readCount >= 2000;
  async function walk(dir, depth) {
    if (depth > 12 || done()) return;
    const entries = await listWorkspaceEntries(workspace, dir, current).catch(() => []);
    for (const entry of entries) {
      if (done()) return;
      visited++;
      if (ignored.has(entry.name) || entry.name.startsWith(".")) continue;
      const target = path.join(dir, entry.name);
      if (entry.isDirectory()) { await walk(target, depth + 1); continue; }
      if (!entry.isFile()) continue;
      readCount++;
      const snapshot = await readWorkspaceText(workspace.root, workspace.realRoot, target, 200 * 1024).catch(() => null);
      if (!snapshot || !current() || !snapshot.content) continue;
      const content = snapshot.content.toLowerCase();
      const name = entry.name.toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (name.includes(term)) score += 8;
        let hits = 0, from = 0;
        while (hits < 8) {
          const at = content.indexOf(term, from);
          if (at < 0) break;
          hits++; from = at + term.length;
        }
        score += hits;
      }
      if (score) scored.push({ path: target, relative: path.relative(workspace.root, target).split(path.sep).join("/"), score });
    }
  }
  await walk(workspace.root, 0);
  scored.sort((a, b) => b.score - a.score);
  return current() ? scored.slice(0, Math.max(0, Math.min(20, Number.isInteger(limit) ? limit : 4))) : [];
}
