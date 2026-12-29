import fs from "node:fs/promises";
import path from "node:path";

const IGNORED = new Set([".git", "node_modules", "dist", "build", "release", ".next", ".nuxt", "coverage", ".anyway-worktrees"]);
const CSS_EXT = /\.(?:css|scss|sass)$/i;
const TOKEN_LINE = /^\s*(--[a-zA-Z0-9_-]+)\s*:\s*([^;{}]+);/;
const COLOR_VALUE = /^(?:#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\)|oklch\([^)]+\))$/;

function inside(root, target) {
  const rel = path.relative(root, target);
  return rel !== "" && !path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + path.sep);
}

/**
 * Scans workspace CSS files read-only to extract real CSS custom property tokens
 * (colors, fonts, radii, spacing) for Lovable-style design consistency.
 */
export async function extractDesignTokens(workspace, { maxFiles = 20, maxTokens = 80 } = {}) {
  if (!workspace || typeof workspace !== "string" || !path.isAbsolute(workspace)) {
    return { files: [], tokens: [], colors: [], hasDarkTheme: false, promptContext: "" };
  }
  const root = await fs.realpath(workspace).catch(() => null);
  if (!root) return { files: [], tokens: [], colors: [], hasDarkTheme: false, promptContext: "" };

  const queue = [{ dir: root, depth: 0 }];
  const scannedFiles = [];
  const tokens = [];
  const seen = new Set();
  let hasDarkTheme = false;

  while (queue.length && scannedFiles.length < maxFiles) {
    const current = queue.shift();
    if (current.depth > 6) continue;
    const entries = await fs.readdir(current.dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (entry.name.startsWith(".") || IGNORED.has(entry.name.toLowerCase()) || entry.isSymbolicLink()) continue;
      const absolute = path.join(current.dir, entry.name);
      if (entry.isDirectory()) {
        queue.push({ dir: absolute, depth: current.depth + 1 });
        continue;
      }
      if (!entry.isFile() || !CSS_EXT.test(entry.name) || scannedFiles.length >= maxFiles) continue;
      const real = await fs.realpath(absolute).catch(() => null);
      if (!real || !inside(root, real)) continue;
      const stat = await fs.stat(real).catch(() => null);
      if (!stat?.isFile() || stat.size > 256 * 1024) continue;
      const content = await fs.readFile(real, "utf8").catch(() => "");
      if (!content) continue;
      if (/prefers-color-scheme\s*:\s*dark|\[data-theme=["']dark["']\]|\.dark\s*\{/i.test(content)) {
        hasDarkTheme = true;
      }
      const relative = path.relative(root, real).split(path.sep).join("/");
      let foundInFile = 0;
      for (const line of content.split(/\r?\n/)) {
        if (tokens.length >= maxTokens) break;
        const match = line.match(TOKEN_LINE);
        if (!match) continue;
        const name = match[1];
        const value = match[2].trim().slice(0, 80);
        if (seen.has(name)) continue;
        seen.add(name);
        tokens.push({
          name,
          value,
          isColor: COLOR_VALUE.test(value),
          source: relative,
        });
        foundInFile++;
      }
      if (foundInFile > 0) scannedFiles.push(relative);
    }
  }

  const colors = tokens.filter((item) => item.isColor).slice(0, 32);
  const promptContext = tokens.length
    ? `\n\nDesign tokens detected in workspace (${scannedFiles.slice(0, 4).join(", ")}${hasDarkTheme ? ", supports dark theme" : ""}): ` +
      tokens.slice(0, 24).map((t) => `${t.name}: ${t.value}`).join("; ")
    : "";

  return { files: scannedFiles, tokens, colors, hasDarkTheme, promptContext };
}
