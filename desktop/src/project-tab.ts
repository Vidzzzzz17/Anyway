const SOURCE = /\.(?:jsx?|tsx?|[cm][jt]s)$/i;

// Use the current, indexed workspace's file names only. No content, provider, or filesystem calls.
export function projectImportTail(root: string, file: string, paths: readonly string[], before: string, after: string): string | null {
  const base = root.replace(/\\/g, "/").replace(/\/+$/, "") + "/";
  const active = file.replace(/\\/g, "/");
  const fold = /^[a-z]:\/|^\/\//i.test(base) ? (text: string) => text.toLowerCase() : (text: string) => text;
  if (base === "/" || !fold(active).startsWith(fold(base)) || !SOURCE.test(active)) return null;

  // Static imports / export-from only. A user-entered closing quote may already be at the caret.
  const match = before.match(/^\s*(?:import\s+(?:(?:[^'"\x60;]+?)\s+from\s*)?|export\s+[^'"\x60;]+?\s+from\s*)(['"])((?:\.\.?\/)[\w./$-]+)$/);
  if (!match || (after && after[0] !== match[1])) return null;
  const chunks = match[2].split("/");
  const partial = chunks.pop()!;
  if (partial.length < 2 || !/^[\w$-][\w.$-]+$/.test(partial)) return null;
  const targetDirectory = active.slice(base.length).split("/").slice(0, -1);
  if (targetDirectory.some((part) => !part || part === "." || part === "..")) return null;
  for (const part of chunks) {
    if (part === ".") continue;
    if (part === "..") {
      if (!targetDirectory.length) return null;
      targetDirectory.pop();
    } else if (/^[\w$-][\w.$-]*$/.test(part)) targetDirectory.push(part);
    else return null;
  }
  const dir = targetDirectory.length ? targetDirectory.join("/") + "/" : "";
  let recognized: string | null = null;
  for (const indexed of paths) {
    const relative = indexed.replace(/\\/g, "/");
    if (!relative.startsWith(dir) || fold(base + relative) === fold(active)) continue;
    const name = relative.slice(dir.length);
    if (!/^[\w$-][\w.$-]*$/.test(name) || !SOURCE.test(name) || /\.d\.[cm]?ts$/i.test(name)) continue;
    const bare = name.replace(SOURCE, "");
    const candidate = partial.includes(".") && !bare.startsWith(partial) ? name : bare;
    if (!candidate.startsWith(partial)) continue;
    if (recognized !== null) return null; // Ambiguous, even if two files share a stem.
    recognized = candidate.slice(partial.length);
  }
  return recognized;
}
