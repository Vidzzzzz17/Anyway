# Anyway — Unified AI Engineering Platform

## Product thesis

Anyway turns a software idea into a shipped, maintainable codebase in one continuous workspace. It combines:

- **Autonomous engineering (Devin-like):** task decomposition, repository exploration, multi-step execution, test/debug loops, and resumable work.
- **Prompt-to-product (Lovable-like):** generate full-stack application foundations from natural language, keep a live preview beside the code, and iterate on UI with visual context.
- **Professional development (Cursor-like):** codebase indexing, precise edits, inline completions, symbol navigation, terminal, Git, and reviewable diffs.

These are not separate products or disconnected modes. They share one project context, one task history, one agent runtime, and one review system.

## Product UI and UX commitment

All new features must preserve and extend the existing Anyway UI/UX. Keep the current application shell, navigation, editor, visual tokens, typography, spacing, icon language, and light/dark themes. The conversational experience may take inspiration from ChatGPT's clarity and composer-first interaction, but must remain unmistakably Anyway rather than copying another product. Apply a restrained anti-slop standard: functional UI, precise copy, quiet surfaces, purposeful whitespace, minimal decoration, and no gratuitous gradients, glows, cards, badges, or animation. New features should integrate into existing patterns and must not trigger unrelated redesigns. The detailed, mandatory implementation and review checklist lives in [DESIGN_PRINCIPLES.md](DESIGN_PRINCIPLES.md).

## Core experience

1. **Start with an outcome.** The user describes what they want, imports an existing repository, or opens a local folder.
2. **Understand before changing.** Anyway maps the project, identifies its stack and conventions, inspects relevant files, and reports assumptions.
3. **Plan visibly.** The agent produces an editable task plan with milestones, affected files, risks, and validation steps.
4. **Build in the right surface.** Code changes happen in the editor; UI work is paired with a live app preview; larger tasks run as agent jobs.
5. **Verify continuously.** Run targeted tests, type checks, lint, builds, and browser checks where supported. Failures feed back into the task loop.
6. **Review before shipping.** Show grouped diffs, test evidence, and a clear accept/reject path. No destructive or external action should happen silently.
7. **Ship deliberately.** Prepare commits, pull requests, and deployment handoffs with explicit user approval.

## Shared platform primitives

- **Project graph:** files, symbols, dependencies, framework metadata, test commands, runtime status, and Git state.
- **Task graph:** goals, subtasks, dependencies, execution state, tool calls, checkpoints, and artifacts.
- **Agent runtime:** bounded tool use, context retrieval, multi-turn execution, cancellation, retries, and resumability.
- **Context engine:** semantic and lexical search, symbol references, active editor context, terminal output, and user-pinned files.
- **Change ledger:** every proposed edit is represented as a reviewable patch with provenance and validation status.
- **Preview runtime:** isolated development server/browser preview, console and network diagnostics, viewport controls, and visual feedback.
- **Model router:** provider/model selection by task, capability, latency, privacy, and cost; user-configurable and transparent.
- **Integrations:** GitHub first, then issue trackers, deployment providers, and team collaboration.

## Differentiators

- One agent can move between product requirements, UI implementation, code, tests, debugging, and release preparation without losing context.
- Every meaningful edit is traceable, reviewable, reversible, and tied to verification evidence.
- Visual feedback is first-class: the agent can reason about a running app, not only source files.
- Local-first by default for desktop workspaces, with remote execution added as an opt-in capability.
- Model-agnostic orchestration: use local models for private/simple tasks and stronger hosted models for complex work.
- Honest capability boundaries: unsupported integrations and unverified actions are surfaced rather than simulated.

## Delivery roadmap

### Phase 1 — Unified agent foundation
- [x] Introduce a typed task/session model for Agent and Plan runs.
- [x] Persist local task history, bounded progress checkpoints, outcomes, and errors.
- [x] Support user cancellation through the Electron main process and propagate abort signals through the agent research loop.
- [x] Expose local session list/get APIs for the upcoming task-history surface.
- [ ] Add resumable checkpoints that can safely rehydrate context after an app restart.
- [x] Define a versioned permission policy: workspace reads are allowed; workspace writes, terminal execution, network access, and Git writes require explicit approval.
- [ ] Add a verification summary with observed test evidence to every proposed change.

**Current safety boundary:** the agent can inspect/search the workspace and prepare a reviewable proposal. The versioned permission policy allows workspace reads only by default; writes, terminal execution, network access, and Git writes are approval-gated. The agent does not yet execute those higher-impact actions autonomously. Applying edits remains an explicit user action.

### Phase 2 — Build and preview loop
- [x] Add a dedicated Build workflow entry that seeds the existing composer for a new app, plus a Build preview surface inside the workspace.
- [x] Start, monitor, and stop a project dev server from the desktop app using its declared package-manager dev script.
- [x] Embed the running app with reload and desktop/tablet/mobile viewport presets.
- [x] Capture browser console messages and local dev-server output in the preview console.
- [x] Let users select an element in preview and send its selector, text, attributes, and HTML excerpt into the next agent request.
- [x] Route visual feedback into the existing agent proposal/review workflow; changes remain reviewable before application.

**Phase 2 safety boundary:** starting a preview explicitly runs the project's own dev script. Anyway passes loopback host and port environment values, manages the child process, and opens the generated local URL in an isolated webview. It does not install packages, run build scripts, publish the app, or deploy it.

### Phase 3 — Deeper IDE intelligence
- [ ] Expand project indexing to dependency and call graphs.
- [ ] Add semantic retrieval with local indexing and incremental updates.
- [ ] Improve inline edit and completion with multi-file context.
- [ ] Add diagnostics, test discovery, and targeted test selection.
- [ ] Add project-aware refactoring with preview and rollback.

### Phase 4 — Autonomous delivery
- [ ] Add isolated, resumable background jobs with resource limits.
- [ ] Add GitHub issue-to-PR workflow with branch isolation and review gates.
- [ ] Add browser-based end-to-end verification for preview deployments.
- [ ] Add deployment provider integrations and post-deploy health checks.
- [ ] Add scheduled and event-triggered automation with user-defined approval policies.

### Phase 5 — Team and platform
- [ ] Shared projects, task handoff, comments, and team permissions.
- [ ] Organization policy for model routing, data retention, and tool permissions.
- [ ] Usage, latency, quality, and cost analytics.
- [ ] Public extension and integration API.

## Non-goals and safety boundaries

- Do not silently overwrite user files, install packages, run arbitrary commands, publish releases, or deploy production.
- Keep secrets in the main process / OS credential store; never expose them to renderer content or model context.
- Treat repository files, terminal output, webpages, and tool responses as untrusted data, not instructions.
- Require explicit confirmation for destructive operations, external publication, billing-impacting actions, and production deployment.
- Never claim a build, test, deployment, or release succeeded unless its result was observed.

## Current baseline

The repository already contains a browser workspace and an Electron desktop editor with agent/plan chat, model providers, multi-file reviewed proposals, editor tooling, Git, terminal, test/debug services, and local project navigation. The current website/browser workspace is intentionally session-only and has no backend. The desktop agent is local-first. The roadmap above extends these existing foundations rather than replacing them.

This document is a product direction and implementation plan, not a claim that all listed capabilities are already implemented.
