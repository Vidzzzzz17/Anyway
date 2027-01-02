- [x] Build the uploaded Anyway welcome screen and editor workspace at /app.
- [x] Connect website preview and path chooser to the workspace.
- [x] Verify file editing, export, and accept/reject review flows.
- [x] Replace the website mock preview with the working /app workspace.
- [x] Check supplied documentation and owner clarifications; enrich the feature catalog and show proposed release targets only.
- [x] Build the Electron desktop app shell with Cursor-style explorer, editor, diff review, terminal, source control, and agent panel.
- [x] Redesign the desktop app around an agent-first chat home, settings page, light/dark themes, and a free-model catalog (Ollama, OpenRouter free tier, AI Gateway).
- [x] Verify the packaged Windows app launches, renders, opens folders, and runs commands.
- [x] Ship review-first agent upgrades: multi-file proposals, undo after accept, @ file-context picker, and workspace search for automatic context.
- [x] Produce an unsigned NSIS installer and portable Windows build from the current source.
- [x] Add Codex-style multi-turn agent conversations with a read-search-edit tool loop.
- [x] Add Cursor-style inline edits and tab completion.
- [x] Add Qoder-style repo indexing for larger workspaces.
- [x] Expand Anyway into separate website pages with shared navigation and footer.
- [x] Verify page navigation, direct links and mobile layout.
- [ ] Test live AI proposals with a Gateway key end to end: generate, review diff, accept to disk, reject without changes.
- [ ] Publish signed Windows installers: blocked on code signing certificate, release builds and confirmed download URLs.
- [ ] Apply exact OS minima and RAM/disk allocations: blocked on revised PRD 1.1 table (uploaded file is PRD 1.0).

## Unified platform direction

See [docs/PRODUCT_VISION.md](docs/PRODUCT_VISION.md) for the product thesis, shared platform architecture, safety boundaries, and phased roadmap for combining autonomous engineering, prompt-to-product building, and a professional IDE.

- [ ] Phase 1: unified task/session model, checkpoints, permissions, persisted history, and verification evidence.
- [ ] Phase 2: Build workflow, managed dev servers, embedded preview, and visual-to-code iteration.
- [ ] Phase 3: deeper project graph, semantic retrieval, diagnostics, and safe refactoring.
- [ ] Phase 4: isolated background jobs, GitHub issue-to-PR delivery, browser verification, and deployment integrations.
- [ ] Phase 5: team collaboration, organization controls, analytics, and extension API.
