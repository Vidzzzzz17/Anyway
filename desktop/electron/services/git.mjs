import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import { getRoot } from "./files.mjs";

const exec = promisify(execFile);

async function git(args, root = getRoot()) {
  if (!root) throw new Error("Open a folder first.");
  return exec("git", args, {
    cwd: root,
    windowsHide: true,
    maxBuffer: 20 * 1024 * 1024,
    env: { ...process.env, GIT_PAGER: "cat", NO_COLOR: "1" },
  });
}

export async function status() {
  const root = getRoot();
  if (!root) return { isRepo: false, branch: "", files: [], ahead: 0, behind: 0 };
  try {
    await git(["rev-parse", "--is-inside-work-tree"], root);
  } catch {
    return { isRepo: false, branch: "", files: [], ahead: 0, behind: 0 };
  }
  const top = (await git(["rev-parse", "--show-toplevel"], root)).stdout.trim();
  const { stdout } = await git(["status", "--porcelain=v1", "--branch", "--untracked-files=all", "--", "."], root);
  const lines = stdout.split("\n").filter(Boolean);
  let branch = "";
  let ahead = 0;
  let behind = 0;
  const files = [];
  for (const line of lines) {
    if (line.startsWith("##")) {
      const head = line.slice(2).trim();
      branch = head.split("...")[0].split(" ")[0];
      const aheadMatch = head.match(/ahead (\d+)/);
      const behindMatch = head.match(/behind (\d+)/);
      ahead = aheadMatch ? Number(aheadMatch[1]) : 0;
      behind = behindMatch ? Number(behindMatch[1]) : 0;
      continue;
    }
    const index = line[0];
    const working = line[1];
    const filePath = line.slice(3).trim();
    const absolute = path.join(top, filePath);
    files.push({
      path: absolute,
      relative: path.relative(root, absolute).split(path.sep).join("/"),
      index,
      working,
      untracked: index === "?" && working === "?",
      staged: index !== " " && index !== "?",
    });
  }
  return { isRepo: true, branch, files, ahead, behind };
}

export async function diff(filePath, staged = false) {
  const root = getRoot();
  const relative = path.relative(root, filePath).split(path.sep).join("/");
  const args = ["diff", "--no-color", "--no-ext-diff"];
  if (staged) args.push("--cached");
  args.push("--", relative);
  try {
    const { stdout } = await git(args, root);
    if (stdout.trim()) return { diff: stdout };
  } catch (error) {
    if (String(error.stderr || "").includes("not a git repository"))
      return { diff: "", error: "This folder is not a git repository." };
    throw error;
  }
  try {
    const buffer = await fs.readFile(filePath);
    if (buffer.includes(0)) return { diff: "", error: "Binary files cannot be shown as a text diff." };
    const lines = buffer.toString("utf8").split("\n").map((line) => `+${line}`);
    return {
      diff: [`--- /dev/null`, `+++ b/${relative}`, ...lines].join("\n"),
    };
  } catch {
    return { diff: "" };
  }
}

export async function stage(files = []) {
  const root = getRoot();
  if (!files.length) {
    await git(["add", "-A", "--", "."], root);
    return { ok: true };
  }
  const relatives = files.map((f) => path.relative(root, f));
  await git(["add", "--", ...relatives], root);
  return { ok: true };
}

export async function commit(message) {
  const text = String(message ?? "").trim();
  if (!text) throw new Error("Enter a commit message first.");
  const root = getRoot();
  await git(["add", "-A", "--", "."], root);
  const { stdout } = await git(["commit", "-m", text, "--", "."], root);
  return { output: stdout.trim() };
}
