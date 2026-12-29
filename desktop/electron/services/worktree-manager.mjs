import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";

const exec = promisify(execFile);
const WORKTREE_ROOT_DIR = ".anyway-worktrees";

async function runGit(args, cwd) {
  return exec("git", args, {
    cwd,
    windowsHide: true,
    maxBuffer: 10 * 1024 * 1024,
    env: { ...process.env, GIT_PAGER: "cat", NO_COLOR: "1" },
  });
}

function sanitizeTaskSlug(raw) {
  const slug = String(raw ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42);
  if (!slug) throw new Error("Enter a short task name using letters or numbers.");
  return slug;
}

function inside(parent, target) {
  const rel = path.relative(parent, target);
  return rel !== "" && !path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + path.sep);
}

/**
 * Lists Git worktrees for the given repository root.
 * Read-only; returns empty list with isRepo: false if not inside a Git repo.
 */
export async function listWorktrees(workspace) {
  if (!workspace || typeof workspace !== "string") return { isRepo: false, worktrees: [] };
  let top;
  try {
    top = (await runGit(["rev-parse", "--show-toplevel"], workspace)).stdout.trim();
  } catch {
    return { isRepo: false, worktrees: [] };
  }
  const { stdout } = await runGit(["worktree", "list", "--porcelain"], top);
  const worktrees = [];
  let current = null;
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      if (current) worktrees.push(current);
      current = null;
      continue;
    }
    if (line.startsWith("worktree ")) {
      const worktreePath = line.slice("worktree ".length);
      current = {
        path: worktreePath,
        branch: null,
        head: null,
        detached: false,
        managed: path.resolve(worktreePath).toLowerCase().includes(`${path.sep}${WORKTREE_ROOT_DIR}${path.sep}`.toLowerCase()),
        isMain: path.resolve(worktreePath).toLowerCase() === path.resolve(top).toLowerCase(),
      };
    } else if (current && line.startsWith("HEAD ")) {
      current.head = line.slice("HEAD ".length).slice(0, 12);
    } else if (current && line.startsWith("branch ")) {
      current.branch = line.slice("branch ".length).replace(/^refs\/heads\//, "");
    } else if (current && line === "detached") {
      current.detached = true;
    }
  }
  if (current) worktrees.push(current);
  return { isRepo: true, root: top, worktrees };
}

/**
 * Creates an isolated task branch + Git worktree under `<repo>/.anyway-worktrees/<slug>`.
 * Leaves the user's primary working tree untouched.
 */
export async function createTaskWorktree(workspace, taskName, baseRef = "HEAD") {
  if (!workspace) throw new Error("Open a local Git repository first.");
  const slug = sanitizeTaskSlug(taskName);
  const top = (await runGit(["rev-parse", "--show-toplevel"], workspace)).stdout.trim();
  const safeBase = /^[a-zA-Z0-9._/\-^~]+$/.test(String(baseRef)) ? String(baseRef) : "HEAD";
  const branch = `anyway/${slug}`;
  const container = path.join(top, WORKTREE_ROOT_DIR);
  const target = path.join(container, slug);
  if (!inside(top, target)) throw new Error("Worktree path must stay inside the repository.");

  await fs.mkdir(container, { recursive: true });
  try {
    await runGit(["rev-parse", "--verify", `refs/heads/${branch}`], top);
    // Branch already exists; refuse to overwrite it silently.
    throw new Error(`Branch "${branch}" already exists. Choose another task name.`);
  } catch (error) {
    if (String(error?.message).includes("already exists")) throw error;
  }

  await runGit(["worktree", "add", "-b", branch, target, safeBase], top);
  return { path: target, branch, baseRef: safeBase, slug };
}

/**
 * Removes a managed Anyway worktree. Refuses to delete arbitrary folders or the main checkout.
 */
export async function removeTaskWorktree(workspace, worktreePath, { force = false } = {}) {
  if (!workspace || !worktreePath) throw new Error("Specify a worktree path to remove.");
  const top = (await runGit(["rev-parse", "--show-toplevel"], workspace)).stdout.trim();
  const container = path.resolve(top, WORKTREE_ROOT_DIR);
  const resolved = path.resolve(worktreePath);
  if (!inside(container, resolved)) {
    throw new Error("Only Anyway-managed task worktrees can be removed from here.");
  }
  const args = ["worktree", "remove"];
  if (force) args.push("--force");
  args.push(resolved);
  await runGit(args, top);
  return { removed: true, path: resolved };
}
