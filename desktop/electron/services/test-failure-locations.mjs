import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ignored = /(^|[\\/])(?:\.[^\\/]+|node_modules|vendor|dist|build|coverage|generated)(?:[\\/]|$)/i;
const source = /\.[cm]?[jt]sx?$/i;
const ansi = /\u001b\[[0-?]*[ -/]*[@-~]/g;

function relativeAllowed(root, target) {
  const rel = path.relative(root, target);
  if (!rel || path.isAbsolute(rel) || rel === ".." || rel.startsWith(".." + path.sep) || ignored.test(rel) || !source.test(rel))
    return null;
  return rel;
}

export async function testFailureLocations(root, output) {
  const result = [];
  const seen = new Set();
  for (const row of output.slice(-65536).split(/\r?\n/)) {
    const entry = row.replace(ansi, "").match(/^\s*(?:#\s*)?at[ \t]+(.{1,2048})$/)?.[1];
    if (!entry) continue;
    const inner = entry.endsWith(")") ? entry.slice(entry.indexOf(" (") + 2, -1) : entry;
    const match = inner.match(/^(.+):([1-9]\d{0,6}):([1-9]\d{0,6})$/);
    if (!match) continue;
    const [, address, line, column] = match;
    let candidate;
    try {
      if (address.startsWith("file:")) {
        const url = new URL(address);
        if (url.hostname || url.search || url.hash) continue;
        candidate = fileURLToPath(url);
      } else {
        if (!path.isAbsolute(address) && !address.startsWith("./") && !address.startsWith(".\\")) continue;
        candidate = path.resolve(root, address);
      }
      const relative = relativeAllowed(root, candidate);
      if (!relative || seen.size >= 24) continue;
      const key = JSON.stringify([candidate, line, column]);
      if (seen.has(key)) continue;
      seen.add(key);
      const real = await fs.realpath(candidate);
      if (path.relative(candidate, real) || !relativeAllowed(root, real) || !(await fs.stat(real)).isFile()) continue;
      result.push({ path: real, relative, line: Number(line), column: Number(column), text: "" });
      if (result.length === 8) break;
    } catch { /* Test output is untrusted; an unresolved location is plain text. */ }
  }
  return result;
}
