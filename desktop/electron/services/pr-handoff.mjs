import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

async function runGit(args, cwd) {
  return exec("git", args, {
    cwd,
    windowsHide: true,
    maxBuffer: 10 * 1024 * 1024,
    env: { ...process.env, GIT_PAGER: "cat", NO_COLOR: "1" },
  });
}

function cleanLine(value, limit = 140) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, limit);
}

/**
 * Generates an honest, ready-to-review Pull Request handoff package from real
 * Git status, diff stats, and observed task artifacts. Never pushes or opens
 * a PR automatically.
 */
export async function buildPrHandoff({ workspace, session = null, artifact = null, baseBranch = "main" } = {}) {
  let branch = "";
  let changedFiles = [];
  let diffStat = "";
  let isRepo = false;

  if (workspace) {
    try {
      await runGit(["rev-parse", "--is-inside-work-tree"], workspace);
      isRepo = true;
      branch = (await runGit(["rev-parse", "--abbrev-ref", "HEAD"], workspace)).stdout.trim();
      const statusOut = (await runGit(["status", "--porcelain=v1"], workspace)).stdout;
      changedFiles = statusOut
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => line.slice(3).trim())
        .slice(0, 60);
      diffStat = (await runGit(["diff", "--stat", "--no-color"], workspace)).stdout.trim().slice(0, 2_000);
    } catch {
      isRepo = false;
    }
  }

  const title = cleanLine(session?.result?.summary || session?.request || `Update on ${branch || "workspace"}`, 72);
  const planLines = (artifact?.plan ?? []).map((step) => `- [${step.status === "done" ? "x" : " "}] ${cleanLine(step.title, 140)}`);
  const ledgerLines = (artifact?.changes ?? []).map((item) => `- \`${item.relative}\` (+${item.added} / -${item.removed}, ${item.status})`);
  const verifications = (artifact?.verifications ?? []).filter((item, index, all) =>
    all.findIndex((entry) => entry.kind === item.kind) === index);
  const verificationLines = verifications.length
    ? verifications.map((item) => `- **${item.kind}**: ${item.status}${item.exitCode !== null ? ` (exit ${item.exitCode})` : ""} — ${cleanLine(item.summary, 160)}`)
    : ["- Not run yet — run reviewed `test` / `typecheck` checks before merging."];

  const body = [
    "## Summary",
    cleanLine(session?.result?.summary || session?.request || "Describe the outcome and why this change is needed.", 400),
    "",
    planLines.length ? "## Plan" : "",
    planLines.join("\n"),
    planLines.length ? "" : "",
    "## Changed files",
    ledgerLines.length
      ? ledgerLines.join("\n")
      : changedFiles.length
        ? changedFiles.map((file) => `- \`${file}\``).join("\n")
        : "- No uncommitted changes detected.",
    diffStat ? `\n\`\`\`text\n${diffStat}\n\`\`\`` : "",
    "",
    "## Verification evidence",
    verificationLines.join("\n"),
    "",
    "## Safety checklist",
    "- [ ] Reviewed the full diff",
    "- [ ] Confirmed no secrets or `.env` files are staged",
    "- [ ] Confirmed tests were not weakened just to pass",
  ]
    .filter((section, index, list) => !(section === "" && list[index - 1] === ""))
    .join("\n")
    .trim();

  const safeBase = /^[a-zA-Z0-9._/\-]+$/.test(String(baseBranch)) ? String(baseBranch) : "main";
  const escapedTitle = title.replace(/"/g, "'");
  const command = branch && branch !== "HEAD"
    ? `gh pr create --base ${safeBase} --head ${branch} --title "${escapedTitle}" --body-file PR_BODY.md`
    : `gh pr create --base ${safeBase} --title "${escapedTitle}" --body-file PR_BODY.md`;

  return {
    isRepo,
    branch,
    baseBranch: safeBase,
    title,
    body,
    changedFileCount: changedFiles.length || ledgerLines.length,
    verifiedPassed: verifications.length > 0 && verifications.every((item) => item.status === "passed") &&
      !(artifact?.changes ?? []).some((item) => item.status === "proposed" || item.status === "undone"),
    command,
    safetyNote: "Draft only. Commit, push, and PR creation remain explicit user actions.",
  };
}
