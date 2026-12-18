import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";

const exec = promisify(execFile);
const empty = { isRepo: false, atRoot: false, branch: "", files: [], ahead: 0, behind: 0, branches: [] };
const conflicts = new Set(["DD", "AU", "UD", "UA", "DU", "AA", "UU"]);
const outside = (relative) => relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative);
const samePath = (a, b) => process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;

async function runGit(args, cwd, pushing = false) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (/^GIT_/i.test(key)) delete env[key];
  return exec("git", ["--literal-pathspecs", ...args], {
    cwd, windowsHide: true, maxBuffer: 8 * 1024 * 1024, timeout: pushing ? 120_000 : 20_000,
    env: { ...env, GIT_PAGER: "cat", NO_COLOR: "1", ...(pushing ? { GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "Never" } : {}) },
  });
}

export function createGitService(getWorkspace, run = runGit) {
  let pushing = false;
  const git = async (args, root, push) => (await run(args, root, push)).stdout;
  async function scope() {
    const ws = getWorkspace();
    if (!ws) throw new Error("Open a folder first.");
    const root = await fs.realpath(ws.root);
    const top = await fs.realpath((await git(["rev-parse", "--show-toplevel"], root)).trim());
    if (outside(path.relative(top, root))) throw new Error("The repository is outside the workspace.");
    if (ws !== getWorkspace()) throw new Error("The workspace changed. Try again.");
    return { ws, root, top, atRoot: samePath(top, root) };
  }
  function assertCurrent(context) {
    if (context.ws !== getWorkspace()) throw new Error("The workspace changed. Try again.");
  }
  function assertRepoRoot(context) {
    assertCurrent(context);
    if (!context.atRoot) throw new Error("Open the Git repository root for this action.");
  }
  function pathIn(context, file) {
    if (typeof file !== "string" || !path.isAbsolute(file)) throw new Error("Select a workspace file.");
    const relative = path.relative(context.root, path.resolve(file));
    if (!relative || outside(relative)) throw new Error("Select a workspace file.");
    return relative;
  }

  async function status() {
    let context;
    try { context = await scope(); } catch { return empty; }
    const { ws, top, root, atRoot } = context;
    const raw = await git(["status", "--porcelain=v1", "-z", "--branch", "--no-renames", "--untracked-files=all", "--", "."], root);
    if (ws !== getWorkspace()) return empty;
    const [header, ...entries] = raw.split("\0");
    const head = header.replace(/^## /, "").replace(/^No commits yet on /, "");
    const branch = head.startsWith("HEAD (no branch)") ? "" : head.split("...")[0].split(" ")[0];
    const ahead = Number(head.match(/ahead (\d+)/)?.[1] ?? 0);
    const behind = Number(head.match(/behind (\d+)/)?.[1] ?? 0);
    const files = [];
    for (const row of entries) {
      if (!row || row.length < 4) continue;
      const xy = row.slice(0, 2);
      const [index, working] = xy;
      const untracked = xy === "??";
      const conflicted = conflicts.has(xy);
      const absolute = path.resolve(top, row.slice(3));
      const relative = path.relative(root, absolute);
      if (!relative || outside(relative)) continue;
      files.push({ path: path.resolve(ws.root, relative), relative: relative.split(path.sep).join("/"),
        index, working, untracked, conflicted, staged: !untracked && !conflicted && index !== " " });
    }
    const branchList = atRoot ? await git(["for-each-ref", "--format=%(refname)", "--count=200", "refs/heads/"], root) : "";
    if (ws !== getWorkspace()) return empty;
    return { isRepo: true, atRoot, branch, files, ahead, behind, branches: branchList.trim().split(/\r?\n/).filter(ref => ref.startsWith("refs/heads/")).map(ref => ref.slice("refs/heads/".length)) };
  }

  async function diff(file, staged = false) {
    const context = await scope();
    const relative = pathIn({ root: context.ws.root }, file);
    const args = ["diff", "--no-color", "--no-ext-diff", "--no-textconv"];
    if (staged) args.push("--cached");
    const patch = await git([...args, "--", relative], context.root);
    if (patch || staged) return { diff: patch };
    if (!(await git(["ls-files", "--others", "--exclude-standard", "-z", "--", relative], context.root)).endsWith("\0"))
      return { diff: "" };
    const absolute = path.join(context.root, relative);
    const resolved = await fs.realpath(absolute);
    if (!samePath(resolved, absolute)) return { diff: "", error: "This linked file cannot be previewed." };
    const stat = await fs.lstat(absolute);
    if (!stat.isFile() || stat.size > 512 * 1024) return { diff: "", error: "File too large to preview." };
    assertCurrent(context);
    const buffer = await fs.readFile(absolute);
    if (buffer.includes(0)) return { diff: "", error: "Binary files cannot be shown as a text diff." };
    return { diff: ["--- /dev/null", "+++ b/" + relative.split(path.sep).join("/"),
      ...buffer.toString("utf8").split("\n").map((line) => "+" + line)].join("\n") };
  }

  async function stage(files) {
    const context = await scope();
    if (files !== undefined && (!Array.isArray(files) || !files.length || files.length > 200))
      throw new Error("Select at least one workspace file.");
    const paths = files?.map((file) => pathIn({ root: context.ws.root }, file));
    assertCurrent(context);
    await git(["add", "-A", "--", ...(paths ?? ["."])], context.root);
    return { ok: true };
  }

  async function unstage(file) {
    const context = await scope();
    const relative = pathIn({ root: context.ws.root }, file);
    let hasHead = true;
    try { await git(["rev-parse", "--verify", "HEAD"], context.root); } catch { hasHead = false; }
    assertCurrent(context);
    await git(hasHead ? ["restore", "--staged", "--", relative] : ["rm", "--cached", "--force", "--", relative], context.root);
    return { ok: true };
  }

  async function commit(message) {
    const text = typeof message === "string" ? message.trim() : "";
    if (!text || text.length > 4000) throw new Error("Enter a commit message under 4,000 characters.");
    const context = await scope();
    assertRepoRoot(context);
    const list = await git(["diff", "--cached", "--name-only", "-z", "--"], context.root);
    if (!list) throw new Error("Stage at least one change before committing.");
    assertRepoRoot(context);
    return { output: (await git(["commit", "-m", text], context.root)).trim() };
  }

  async function createBranch(name) {
    if (typeof name !== "string" || name.length > 100 || !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(name))
      throw new Error("Enter a branch name using letters, numbers, dots, underscores, hyphens or slashes.");
    const context = await scope();
    assertRepoRoot(context);
    await git(["check-ref-format", "--branch", name], context.root);
    const sha = (await git(["rev-parse", "--verify", "HEAD^{commit}"], context.root).catch(() => "")).trim();
    if (!/^[a-f0-9]{40,64}$/.test(sha)) throw new Error("Commit at least one change before creating a branch.");
    assertRepoRoot(context);
    // Explicit immutable start point. Never switch, overwrite a branch, or modify the index/worktree.
    await git(["branch", "--no-track", "--", name, sha], context.root);
    return { name, sha };
  }

  async function snapshot(context) {
    assertRepoRoot(context);
    const branch = (await git(["symbolic-ref", "--quiet", "HEAD"], context.root).catch(() => "")).trim();
    if (!branch.startsWith("refs/heads/")) throw new Error("Switch to a local branch before pushing.");
    const sha = (await git(["rev-parse", "--verify", "HEAD^{commit}"], context.root).catch(() => "")).trim();
    if (!/^[a-f0-9]{40,64}$/.test(sha)) throw new Error("Commit at least one change before pushing.");
    const urls = (await git(["remote", "get-url", "--push", "--all", "origin"], context.root).catch(() => "")).trim();
    const url = urls.match(/^https:\/\/github\.com\/[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]+$/)?.[0];
    if (!url || /\/(?:\.|\.\.)$/.test(url)) throw new Error("Push requires one HTTPS GitHub origin without embedded credentials. Use the terminal for other remotes.");
    // Git can apply url.*.insteadOf or pushInsteadOf to an explicit URL.
    const rewrites = await git(["config", "--null", "--get-regexp", "^url\\..*\\.(insteadof|pushinsteadof)$"], context.root)
      .catch((error) => { if (error.code === 1) return ""; throw error; });
    if (rewrites.split("\0").filter(Boolean).some((rule) => {
      const separator = rule.indexOf("\n");
      return separator === -1 || url.startsWith(rule.slice(separator + 1));
    })) throw new Error("Git URL rewriting is configured. Use the terminal to verify the destination.");
    assertRepoRoot(context);
    return { branch, sha, url };
  }

  async function push(confirm) {
    if (pushing) throw new Error("A push is already being reviewed or sent.");
    pushing = true;
    try {
      const context = await scope();
      const planned = await snapshot(context);
      if (!await confirm({ ...planned, branch: planned.branch.slice("refs/heads/".length) })) return { pushed: false };
      const current = await snapshot(context);
      if (Object.keys(planned).some((key) => current[key] !== planned[key]))
        throw new Error("The branch, commit or remote changed. Review the push again.");
      assertRepoRoot(context);
      try {
        await git(["-c", "http.followRedirects=false", "push", "--porcelain", "--no-follow-tags",
          "--recurse-submodules=no", "--", planned.url, planned.sha + ":" + planned.branch], context.root, true);
      } catch {
        throw new Error("Git did not confirm the push. Check GitHub before retrying. Local Git sign-in, branch protection or newer remote commits can prevent a push.");
      }
      return { pushed: true, branch: planned.branch.slice("refs/heads/".length) };
    } finally { pushing = false; }
  }

  return { status, diff, stage, unstage, commit, push, createBranch };
}
