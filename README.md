<div align="center">

# Anyway

**An AI code editor that keeps you in control.**

Review the change. Understand the code. Ship with confidence.

[Website](https://anyway.substrate.vercel.app/) · [Open workspace](https://anyway.substrate.vercel.app/app) · [Download preview](https://github.com/Vidzzzzz17/Anyway/releases/tag/windows-preview-0.1.2) · [Documentation](docs/index.md)

[![Apache 2.0](https://img.shields.io/badge/license-Apache%202.0-171717?style=flat-square)](LICENSE)
[![Repository checks](https://github.com/Vidzzzzz17/Anyway/actions/workflows/repository-checks.yml/badge.svg?branch=v0%2Fcodex-cursor-redesign)](https://github.com/Vidzzzzz17/Anyway/actions)
[![Windows preview](https://img.shields.io/badge/Windows-preview%200.1.2-2563eb?style=flat-square)](https://github.com/Vidzzzzz17/Anyway/releases/tag/windows-preview-0.1.2)

<img width="1581" height="709" alt="Anyway product interface" src="https://github.com/user-attachments/assets/735a94cd-f484-4480-bb1a-20d06aaf1f2f" />

</div>

## Editor, meet agent.

Anyway is an open-source AI coding workspace developed under **Substrate**. It pairs a familiar editor with model-assisted coding, reviewable changes, local tooling and a deliberate user-first workflow. Use the browser workspace for lightweight editing or the Windows desktop preview to work with a local project.

> **Release status:** The public Windows x64 download is **0.1.2**, an unsigned prerelease. Newer features described in this repository or in separate owner-only builds may not be present in that installer. See [release status](docs/releases.md) for the exact distinction.

## What you can do

| Workflow | Experience |
| --- | --- |
| **Code and navigate** | CodeMirror 6, tabs, explorer, syntax checks, workspace search, and bounded JS/TS symbol navigation. |
| **Work with AI** | Ask questions with file context, plan tasks, request inline suggestions, and review proposed multi-file changes. |
| **Review before writing** | Inspect a diff, accept or reject the proposal, and use guarded undo when supported. |
| **Understand a project** | Find local definitions, references and rename previews with explicit acceptance for supported scopes. |
| **Test and debug** | Run separately reviewed project commands, inspect failures, and evaluate supported local Node debugging workflows. |
| **Use Git** | View status and diffs, stage changes, and commit from the desktop workspace. |
| **Choose a model** | Configure supported local or hosted providers, including Ollama, OpenRouter and Vercel AI Gateway. Availability and costs vary. |

The table describes the current development direction and implemented source workflows, not feature parity with Cursor or a guarantee that every workflow ships in the older public installer. Read the [parity tracker](docs/CURSOR-PARITY.md) and [acceptance criteria](docs/DESKTOP-REPLACEMENT-CRITERIA.md).

## Get started

### Windows preview

Visit the [verified public release](https://github.com/Vidzzzzz17/Anyway/releases/tag/windows-preview-0.1.2) for the x64 NSIS installer, SHA-256 manifest and build provenance.

1. Download the installer and matching `SHA256SUMS.txt` from that release.
2. Compare its digest before installation:

```powershell
Get-FileHash .\Anyway-Setup-0.1.2-x64.exe -Algorithm SHA256
```

3. Open a disposable project and review proposed changes before accepting them.

This preview is unsigned. Do not disable Windows security protections to install it; use a trusted signed release when required. [Read the release gates](docs/releases.md).

### Browser workspace

[Open Anyway in your browser](https://anyway.substrate.vercel.app/app). Import files, inspect proposals and export your work explicitly. Session-local editor data is not cloud sync; export before navigating away or signing in. Optional GitHub and Google identity have separate setup and do not grant repo access.

## Build from source

Requirements: Git, Node.js 24 and Bun. Native Windows workflows require an appropriate Windows x64 environment.

```bash
git clone https://github.com/Vidzzzzz17/Anyway.git
cd Anyway
bun install --frozen-lockfile
bun run dev
```

Open the development URL shown by Vite, with `/app` for the browser workspace.

For the desktop editor:

```bash
cd desktop
npm ci
npm run dev
npm run typecheck
node --experimental-strip-types --test
npm run build
```

Use `npm run package:win` on Windows or `npm run package:mac` on a compatible macOS runner for evaluation builds. Packaging does not publish a release. See [development and distribution](docs/development.md).

### Repository structure

```text
Anyway/
├── src/                # Website and browser editor
├── desktop/            # Electron main process, renderer, native tools
│   ├── electron/
│   ├── src/
│   └── tests/
├── public/             # Brand assets and web resources
├── docs/               # Architecture, security and development guides
├── scripts/            # Repository validation
└── .github/            # Workflows and community templates
```

### Verification

```bash
bun run test
bun run build
bunx tsc --noEmit
node scripts/check-docs.mjs
```

Repository CI covers web and desktop tests, TypeScript checks, builds and documentation. The [repository governance verification](https://github.com/Vidzzzzz17/Anyway/actions/runs/52864090545) passed **19 web tests and 66 desktop tests**. Test fixtures are not real-world model-quality benchmarks.

## Security and privacy

Anyway is review-first, not a permissionless autonomous editor. Native file helpers enforce workspace scope, but a selected folder does not sandbox arbitrary terminal commands. Hosted model providers may receive prompts and selected code; never submit secrets inadvertently. The current desktop sandbox, code signing, dependency review, and physical-device acceptance are documented release-hardening areas.

[Security model](docs/security.md) · [Report a vulnerability](SECURITY.md) · [Troubleshooting](docs/troubleshooting.md)

## Explore the project

| Documentation | Community |
| --- | --- |
| [Architecture](docs/architecture.md) | [Contributing](CONTRIBUTING.md) |
| [Development](docs/development.md) | [Code of conduct](CODE_OF_CONDUCT.md) |
| [Roadmap](roadmap.md) | [Governance](GOVERNANCE.md) |
| [Changelog](CHANGELOG.md) | [Support](SUPPORT.md) |

## License

Anyway's project-owned source is available under the [Apache License, Version 2.0](LICENSE). See [NOTICE](NOTICE) and the [licensing guide](docs/licensing.md) for third-party terms and attribution.

<div align="center">

**Built by Substrate · Maintained by [Vidit Sharma](https://github.com/Vidzzzzz17)**

</div>
