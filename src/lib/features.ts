export const anywayFeatures = [
  { id: "plan-mode", name: "Plan mode", text: "Drafts a plan and asks clarifying questions before touching files. For workflows that need an agreed approach before cross-file edits, rather than immediate unreviewed changes." },
  { id: "background-agents", name: "Background agents", text: "Agents work in the background in their own workspaces while you keep coding. The editor stays quiet until you ask. Relevant when delegated work should not interrupt focused editing." },
  { id: "review", name: "Review-ready diffs", text: "Every change arrives as a diff you can accept, reject or rework. Diffs, test results and a drafted pull request are ready when an agent finishes. Relevant to reviewing proposed changes and their evidence." },
  { id: "memory", name: "Code memory", text: "Ask Anyway Chat about past reviews, branches and decisions." },
  { id: "cli", name: "Terminal & CLI", text: "Run agents from the command line and pick results up in the editor." },
  { id: "repo-sync", name: "Repo sync", text: "Branches, issues and reviews are detected automatically so tasks start with context. Opening a project briefs you on your branch, what is failing and what is waiting for review." },
  { id: "local-index", name: "Local indexing", text: "Indexing runs on your machine; nothing leaves unless you turn it on." },
  { id: "tool-context", name: "Tool context", text: "Connect Git, CI, issue trackers and chat so agents see what you see." },
  { id: "tab-completion", name: "Tab completion", text: "Inline suggestions in the editor with the keybindings you know." },
] as const;

export type FeatureId = (typeof anywayFeatures)[number]["id"];
