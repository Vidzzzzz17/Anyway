import fs from "node:fs/promises";
import path from "node:path";

export const BUILTIN_WORKFLOWS = Object.freeze([
  {
    id: "build-feature",
    command: "/build-feature",
    name: "Build feature",
    category: "Devin",
    description: "Plan, implement minimally, and prepare verification steps.",
    prompt: "Plan and implement this feature using existing project conventions. Keep edits minimal and list verification checks to run after review: ",
    source: "built-in",
  },
  {
    id: "fix-failing-test",
    command: "/fix-test",
    name: "Fix failing test",
    category: "Devin",
    description: "Diagnose root cause without weakening tests.",
    prompt: "Diagnose the failing test root cause and fix the production code without editing or weakening test assertions: ",
    source: "built-in",
  },
  {
    id: "security-audit",
    command: "/audit",
    name: "Security & safety audit",
    category: "Cursor",
    description: "Check active files for injection, auth, secret, and error-handling issues.",
    prompt: "Review the active workspace files for security, credential leaks, injection risks, unhandled errors, and edge cases. Return concrete fixes.",
    source: "built-in",
  },
  {
    id: "write-tests",
    command: "/tests",
    name: "Add unit tests",
    category: "Codex",
    description: "Add focused tests matching existing test runner conventions.",
    prompt: "Inspect the active file and add focused unit tests covering happy path, edge cases, and error handling using the repo's existing test runner.",
    source: "built-in",
  },
  {
    id: "ui-polish",
    command: "/polish-ui",
    name: "Polish UI & responsive layout",
    category: "Lovable",
    description: "Refine spacing, contrast, accessibility, and mobile/desktop breakpoints.",
    prompt: "Polish the UI using existing CSS design tokens. Ensure clean hierarchy, keyboard focus states, empty/error states, and light/dark contrast.",
    source: "built-in",
  },
  {
    id: "refactor-module",
    command: "/refactor",
    name: "Refactor cleanly",
    category: "Cursor",
    description: "Simplify complex code while preserving exact behavior.",
    prompt: "Refactor the active file to improve clarity and reduce duplication while preserving all external behavior and existing tests.",
    source: "built-in",
  },
  {
    id: "prepare-pr",
    command: "/pr-ready",
    name: "Prepare PR summary",
    category: "Antigravity",
    description: "Review changes, risk areas, and verification checklist.",
    prompt: "Summarize the current changes, list any risky edge cases or missing tests, and outline a concise PR checklist.",
    source: "built-in",
  },
]);

function parseFrontmatter(raw) {
  const match = String(raw).match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) return { description: "", body: String(raw).trim() };
  const descMatch = match[1].match(/^description\s*:\s*(.+)$/m);
  return {
    description: descMatch ? descMatch[1].trim().replace(/^["']|["']$/g, "") : "",
    body: match[2].trim(),
  };
}

/**
 * Returns built-in workflows plus custom markdown workflows discovered under
 * `.anyway/workflows/*.md` and `.agents/workflows/*.md` (read-only).
 */
export async function listWorkflows(workspace) {
  const workflows = [...BUILTIN_WORKFLOWS];
  if (!workspace || typeof workspace !== "string" || !path.isAbsolute(workspace)) return workflows;

  const root = await fs.realpath(workspace).catch(() => null);
  if (!root) return workflows;

  for (const relDir of [path.join(".anyway", "workflows"), path.join(".agents", "workflows")]) {
    const dir = path.join(root, relDir);
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries.slice(0, 20)) {
      if (!entry.isFile() || entry.isSymbolicLink() || !/\.md$/i.test(entry.name)) continue;
      const full = path.join(dir, entry.name);
      const raw = await fs.readFile(full, "utf8").catch(() => "");
      if (!raw || raw.length > 16 * 1024) continue;
      const slug = entry.name.replace(/\.md$/i, "");
      const { description, body } = parseFrontmatter(raw);
      workflows.push({
        id: `custom-${slug}`,
        command: `/${slug}`,
        name: slug.replace(/[-_]+/g, " "),
        category: "Custom",
        description: description || `Loaded from ${relDir.replace(/\\/g, "/")}/${entry.name}`,
        prompt: body.slice(0, 2_000),
        source: `${relDir.replace(/\\/g, "/")}/${entry.name}`,
      });
    }
  }
  return workflows;
}
