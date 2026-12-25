# Phase 3 — Project intelligence

## Implemented foundation in this branch

- A bounded, read-only project graph scanner for JavaScript/TypeScript and common component source files.
- Local import edges, external package references, unresolved relative imports, source hashes, and dependency hotspots.
- Explicit scan limits for file count, total bytes, per-file bytes, directory depth, and elapsed time.
- Generated/vendor directories and symlinks are excluded; source files are read as text and never executed.
- Focused tests for dependency resolution, ignored directories, scan bounds, unresolved imports, and symlink handling.

## Remaining Phase 3 work

1. Expose graph generation through the Electron main/preload bridge with request cancellation and stale-result protection.
2. Persist graph snapshots keyed by workspace identity and source hashes; update only changed files.
3. Add symbol-level call/reference edges using the existing Lezer/compiler navigation services.
4. Add semantic retrieval with a local embedding/index provider and lexical fallback.
5. Connect graph and retrieval context to agent planning with transparent source citations.
6. Improve multi-file inline edit/completion context.
7. Add diagnostic aggregation, test discovery, and targeted test selection.
8. Add refactoring previews with dependency-aware impact analysis and rollback.

This branch is an initial Phase 3 implementation, not completion of all Phase 3 acceptance criteria. The workflow must pass before the feature is considered validated.
