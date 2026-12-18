import fs from "node:fs/promises";
import path from "node:path";

function inside(root, target) {
  const relative = path.relative(root, target);
  return relative === "" || (relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative));
}

// Resolve the directory before creating entries; an existing entry is never
// overwritten, even when two create requests arrive at the same time.
export async function createWorkspaceEntry(root, parent, name, type, isCurrent = () => true) {
  if (!root || typeof parent !== "string" || !path.isAbsolute(parent))
    throw new Error("Open a workspace folder first.");
  const clean = String(name ?? "").trim();
  if (!clean || clean === "." || clean === ".." || /[<>:"/\\|?*\x00-\x1f]/.test(clean) ||
      clean.endsWith(".") || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(clean))
    throw new Error("Enter a valid Windows file or folder name.");
  if (type !== "dir" && type !== "file") throw new Error("Invalid entry type.");
  if (!inside(root, parent)) throw new Error("That path is outside the open project.");
  const realRoot = await fs.realpath(root);
  const realParent = await fs.realpath(parent);
  if (!inside(realRoot, realParent)) throw new Error("That path is outside the open project.");
  if (!isCurrent()) throw new Error("The workspace changed. Try again.");
  const realTarget = path.join(realParent, clean);
  try {
    if (type === "dir") await fs.mkdir(realTarget);
    else await fs.writeFile(realTarget, "", { encoding: "utf8", flag: "wx" });
  } catch (error) {
    if (error?.code === "EEXIST") throw new Error("An entry with that name already exists.");
    throw error;
  }
  return { path: path.join(parent, clean), type };
}
