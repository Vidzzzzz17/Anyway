# Anyway




<img width="834" height="833" alt="Screenshot 2026-12-08 030338" src="https://github.com/user-attachments/assets/3f0d89b8-c477-4b90-84ed-1bf204220626" />
<img width="1581" height="709" alt="Screenshot 2026-12-08 020551" src="https://github.com/user-attachments/assets/735a94cd-f484-4480-bb1a-20d06aaf1f2f" />


Anyway is an AI code editor developed under Substrate, an AI-focused company building tools including Folio and Kernel. The editor pairs a review-first browser workspace with a download site built around a clean, bold design direction, with an emphasis on thoughtful interaction design and technical craft.

## Repository layout

- `src/` — TanStack Start marketing site and browser workspace at `/app`
- `desktop/` — Electron desktop app (Windows-first), independent of the web build
- `public/images/` — gradient artwork and brand assets shared by both surfaces

## Web app

The marketing site and browser editor deploy through Lovable/Cloudflare. The browser editor on `/app` keeps session-only file state with explicit import and export; there is no backend.

```bash
npm install
npm run dev
npm run build
npm test
```

## Desktop app (in development)

`desktop/` is a standalone Electron + React project built around an agent-first workspace:

- chat home with a composer, model picker, Agent / Plan modes, and file context
- explorer, tabs, and a CodeMirror 6 editor with light and dark themes
- AI agent that proposes changes as a diff; files are written to disk only after **Accept**
- source control pane with git status, diffs, staging, and commit scoped to the open folder
- integrated command runner (PowerShell) and status bar

The AI agent runs from the Electron main process and supports three providers: **Ollama** (local, no key), **OpenRouter** free models (`:free` catalog, key required), and **Vercel AI Gateway**. Free local and hosted models are listed in Settings → Models. Keys are encrypted at rest with Windows DPAPI and never exposed to page content.

```bash
cd desktop
npm install
npm run dev        # Vite + Electron with hot reload
npm run typecheck
npm run build
npm run smoke      # launches Electron, captures artifacts/smoke.png
npm run package:win  # NSIS installer + portable exe in desktop/release
npm run package:mac  # DMG for x64 + arm64; must run on macOS
```

macOS DMGs cannot be cross-built from Windows. The `Desktop installers` GitHub Actions workflow builds the Windows NSIS installer and the macOS DMG (x64 + arm64) on their native runners when a `v*` tag is pushed or the workflow is run manually. Builds are unsigned until code-signing certificates are configured.

The [Windows x64 desktop preview (0.1.2)](https://github.com/vidit5791/Anyway-/releases/tag/windows-preview-0.1.2) is available as an unsigned NSIS installer. See the release for the checksum and verification details. The native desktop preview is separate from the browser workspace.
