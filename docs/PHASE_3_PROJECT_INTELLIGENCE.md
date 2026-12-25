# Phase 3 — Project intelligence

## Implemented in this branch

- Bounded, read-only project dependency graph for JavaScript/TypeScript and common component source files.
- Local import edges, external package references, unresolved relative imports, source hashes, package metadata, and dependency hotspots.
- Explicit graph scan limits for file count, total bytes, per-file bytes, directory depth, and elapsed time.
- Generated/vendor directories and symlinks are excluded; workspace source files are read as text and never executed.
- Electron IPC and typed renderer bridge for project graph generation, with active-window sender validation.
- Incremental, in-memory lexical semantic index for source files. It reuses unchanged documents based on file metadata, re-indexes changed files, removes deleted files, bounds file/byte counts, and returns ranked source paths with matching excerpts.
- Agent and Plan requests receive compact dependency context plus semantically relevant file paths and excerpts. These are navigation hints, not trusted instructions; the agent still needs to inspect source before proposing edits.
- Existing review-before-write flow remains unchanged; the index is not persisted to disk or written into the workspace.
- Dedicated tests cover graph scanning and semantic retrieval; CI runs both test suites, TypeScript typecheck, and renderer build.

## Remaining Phase 3 work

1. Persist graph snapshots only if needed, keyed by workspace identity and content hashes; retain privacy controls and incremental updates.
2. Add symbol-level call/reference edges using the existing Lezer/compiler navigation services.
3. Add an optional local embedding provider with the current lexical index as a deterministic fallback.
4. Improve multi-file inline edit/completion context.
5. Add diagnostic aggregation, test discovery, and targeted test selection.
6. Add dependency-aware refactoring previews, explicit approval, and rollback.

This branch is an incremental Phase 3 delivery, not completion of the full product roadmap. Merge only after the latest CI and the parent Phase 1/2 work are reviewed and integrated.


### Agent test discovery

The Agent and Plan context now includes a bounded, read-only test discovery pass. It uses the in-memory semantic index to surface likely test/spec files and lists root package scripts whose names indicate test, check, typecheck, lint, build, or validation work. This is discovery metadata only: the agent is instructed not to execute scripts. Running a project check still requires the existing explicit script preview and approval flow.
