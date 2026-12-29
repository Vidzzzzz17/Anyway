import fs from "node:fs/promises";
import path from "node:path";
import { captureReviewFile } from "./reviewed-files.mjs";
import { literalMatcher, searchLine } from "./search-matches.mjs";

const IGNORED = new Set([".git", ".next", ".nuxt", ".output", ".turbo", ".vercel", "node_modules", "vendor", "dist", "build", "release", "coverage", "out", ".anyway-worktrees"]);
const MAX_FILES_SCANNED = 1_500;
const MAX_MATCHED_FILES = 25;
const MAX_FILE_BYTES = 256 * 1024;
const TEXT_EXT = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|py|rs|go|java|kt|css|scss|html?|md|mdx|json|ya?ml|toml|sql|txt)$/i;

function replaceLiteral(content, query, replacement, options) {
  const matcher = literalMatcher(query, options);
  if (!matcher) return { content, count: 0 };
  const lines = content.split(/(\r\n|\n|\r)/);
  let count = 0;
  for (let i = 0; i < lines.length; i += 2) {
    const line = lines[i];
    const hits = searchLine(line, matcher, 100);
    if (!hits.length) continue;
    let rebuilt = "";
    let cursor = 0;
    for (const hit of hits) {
      const start = hit.column - 1;
      rebuilt += line.slice(cursor, start) + replacement;
      cursor = start + hit.match.length;
      count++;
    }
    rebuilt += line.slice(cursor);
    lines[i] = rebuilt;
  }
  return { content: lines.join(""), count };
}

/**
 * Computes a bounded, review-first multi-file search-and-replace preview.
 * Returns ReviewedFile snapshots ready for Anyway's existing diff review and
 * guarded applyReviewed flow. Never writes to disk.
 */
export async function previewWorkspaceReplace(workspace, { query, replacement = "", matchCase = false, wholeWord = false } = {}) {
  const needle = String(query ?? "");
  if (!workspace || typeof workspace !== "string" || !path.isAbsolute(workspace)) {
    throw new Error("Open a local workspace folder first.");
  }
  if (needle.trim().length < 2) throw new Error("Enter at least 2 characters to find before previewing replacements.");
  if (needle.length > 200 || String(replacement).length > 400) {
    throw new Error("Keep find and replace text short.");
  }

  const root = await fs.realpath(workspace);
  const queue = [{ dir: root, depth: 0 }];
  let scanned = 0;
  let limited = false;
  let totalReplacements = 0;
  const files = [];

  while (queue.length && !limited) {
    const current = queue.shift();
    if (current.depth > 14) {
      limited = true;
      continue;
    }
    const entries = await fs.readdir(current.dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (entry.name.startsWith(".") || IGNORED.has(entry.name.toLowerCase()) || entry.isSymbolicLink()) continue;
      const absolute = path.join(current.dir, entry.name);
      if (entry.isDirectory()) {
        queue.push({ dir: absolute, depth: current.depth + 1 });
        continue;
      }
      if (!entry.isFile() || !TEXT_EXT.test(entry.name)) continue;
      if (scanned >= MAX_FILES_SCANNED) {
        limited = true;
        break;
      }
      scanned++;
      const stat = await fs.stat(absolute).catch(() => null);
      if (!stat?.isFile() || stat.size > MAX_FILE_BYTES) continue;
      const buffer = await fs.readFile(absolute).catch(() => null);
      if (!buffer || buffer.includes(0)) continue;
      const original = buffer.toString("utf8");
      const { content: updated, count } = replaceLiteral(original, needle, String(replacement), { matchCase, wholeWord });
      if (count === 0 || updated === original) continue;
      if (files.length >= MAX_MATCHED_FILES) {
        limited = true;
        break;
      }
      const before = await captureReviewFile(root, absolute);
      if (before.content !== original) continue;
      files.push({
        fileName: absolute,
        relative: path.relative(root, absolute).split(path.sep).join("/"),
        content: updated,
        before,
        replacements: count,
      });
      totalReplacements += count;
    }
  }

  return {
    query: needle,
    replacement: String(replacement),
    files,
    totalReplacements,
    scanned,
    limited,
  };
}
