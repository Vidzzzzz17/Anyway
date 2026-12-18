# Anyway parity tracker

Goal: replace the Windows workflows for which developers use Cursor, while keeping Anyway's identity, local-first option, and review before file writes or project execution. This is a workflow comparison, not a promise to ship Cursor's proprietary models, extensions, cloud, or subscription. The public Windows download is 0.1.2; changes in source or a private candidate are not public releases.

Reference scope (reviewed December 14, 2026): [Cursor Help](https://cursor.com/help), [current releases](https://cursor.com/changelog), and [plugin architecture](https://cursor.com/blog/marketplace). For evidence rules see [replacement criteria](DESKTOP-REPLACEMENT-CRITERIA.md).

| Workflow | Anyway desktop baseline | What counts as parity |
| --- | --- | --- |
| Inline completion | Cancellable model suggestions; fast local JS/TS identifiers and relative paths | Measure correct multi-line and cross-file edits, next-edit jumps, deletes and imports; report acceptance, warm/cold timings and cancellation separately. |
| Focused editing | Ctrl+K proposes and checks a single scoped replacement; inspect diff and undo | Verify insertion, selected and multiple cursors, and successive revisions on supported languages. |
| Chat, planning and context | Agent/Plan, selected files and active-file context; provider choice | Separate read-only context Q&A from write-capable work; interactive plans, cited context, directory/symbol/git references, searchable and resumable session history, side chats and context limits. |
| Agent edits and verification | Reviewable multi-file proposals; guarded writes and undo; independent approval for project tests | Repeat without seeded path hints or cached output on several actual repositories; complete safe, bounded multi-step development work and verify with unchanged tests. Include cancellation and recovery. |
| Editor and search | File picker; file outline; exact line navigation; jump history; workspace text search; manual stale-save guard with Save As recovery; core editor shortcuts | Search across an indexed workspace, project symbols, include/exclude, replace preview and undo, splits, workspaces, settings/keybindings and importable preferences. Show search limits and verify unsaved-buffer behavior. |
| Language tooling | Live JS/TS-family syntax, bounded definition/references and F2 rename; approved compiler checks | Resolve project configs, dependencies and aliases; language servers, semantic diagnostics, fixes, rename, format and cross-file refactors. |
| Debugger and terminal | Local saved-JS debugging, manual PowerShell, approved project test/typecheck actions | TypeScript maps, breakpoints across files, locals/watches, more runtimes and isolated launches; preserve explicit command approval. |
| Git and code review | Local status, diffs, staging, commits, local branch listing and creation from the current commit without checkout; reviewed Agent patches | Branch/worktree controls, selected hunks, conflict resolution, PR integration and opt-in review comments. Keep any external write separate and authorized. |
| Customization and ecosystem | Basic appearance/model settings and curated command palette | Project instructions, ignore policy, vetted plugins/skills, scoped connectors, hooks, language extensions and SDK/CLI with explicit grants and logs. Do not promise existing marketplace compatibility without licensing and install tests. |
| Visual and browser workflow | No verified desktop equivalent | User-selected screenshots and browser context for ordinary UI development; local preview and inspected diffs. |
| Parallel and background work | No shipped worker/session infrastructure | Separate isolated workspaces, task ownership, limits, recovery and resumable progress. A successful local worktree flow is not cloud parity. |
| Hosted/remote use | Browser editor and optional sign-in; hosted inference is not verified | Verified hosted model access, private account isolation, reproducible runners, self-hosted option, approvals and cost caps. |
| Team and portability | Windows preview; no verified mobile agent/team offering | Cross-platform and mobile clients, shared sessions/voice, project/team access, audit controls and enterprise identity. Team/cloud features need their own reliability and cost proof. |

## Sequencing

1. **Windows daily-driver:** source navigation, diagnostics, search and conflict-safe review. No new subscription.
2. **Real local AI reliability:** test exact stock builds with Ollama; cold/warm runs, progress/timeouts, two-file and larger repository tasks. Use untouched tests and record whether a user approved each write or execution.
3. **Interoperability:** prove one supported language-server/extension route before expanding; prove connector permissions and abuse resistance with a disposable project.
4. **Distribution and hosted workflows:** check an exact installer (clean, upgrade and rollback); separately verify sign-in, hosted inference, shared accounts and costs. No assumed approval to publish or start a paid service.
