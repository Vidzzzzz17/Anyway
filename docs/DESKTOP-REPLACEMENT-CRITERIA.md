# Anyway Windows: replacement criteria

Anyway is a review-first coding editor and does not claim feature parity with Cursor. Validate a workflow on the exact Windows package before calling it ready. Report the build, model and fixture separately; CI with a deterministic model is not evidence about real-model quality.

## Verified baseline

- Public 0.1.2: cancellable inline suggestions, workspace browsing, file editing, reviewable diffs, guarded Accept/Undo, Git status and manual PowerShell.
- Private 0.1.3 candidate: approved npm test runs, local JS/TS symbol navigation, and one-request Ctrl+K edits. Windows package checks covered an approved edit and separately approved test rerun. A separate offline model test used one synthetic TypeScript project; it does not establish larger-repository reliability.
- Compiler navigation on main: local JavaScript/TypeScript symbols and relative imports, with a read-only rename preview. Configured aliases and external package resolution are not supported by this pass.

## Acceptance checks before recommending a switch

| Workflow | Evidence needed |
| --- | --- |
| Semantic project navigation | Jump from a usage to the right symbol across files, including same-name symbols. Disclose unsupported module resolution. |
| Rename and refactor | Detect collisions and incomplete workspace coverage, show all affected files, require approval, refuse stale writes and support guarded undo. A list of possible changes is not Rename. |
| Tab completion | Measure time to visible result and correctness on imports, ordinary code and cross-file tasks. Report cancellations, empty results and model timeouts separately. |
| Fix and verify | On several representative repositories, reproduce a failing test, review the whole change, run only approved project commands, and verify tests pass without changing the tests. |
| Debugging | Demonstrate local breakpoints, step controls, call stack and clean shutdown on a repeatable fixture. A link from test output is not a debugger. |
| Everyday editor compatibility | Verify diagnostics, formatting, keyboard workflows, project configuration, and any language-server or extension support before advertising it. |
| Release quality | Clean install and upgrade, trusted signing, documented rollback, and public download digest matching the tested binary. |
| Hosted workflows | Verify authentication, model access, spending limits and data handling separately. Don't assume a Windows result applies to the web app. |

For comparison, see [Cursor's feature help](https://cursor.com/help) and [Cursor's product overview](https://cursor.com/product). These are reference workflows, not implementation or branding requirements.

## Windows preview workflows

- **Agent:** multi-file changes must quote uniquely matching source from files supplied to the model. A bad match in any file rejects the whole proposal. A separate click still approves project test execution. A packaged fixture with a deterministic provider is only a workflow check; track real-model success separately.
- **Tab:** try a matching local identifier or relative import before calling the configured provider. Fast local hits don't establish generation speed or multi-file completion.
- **F2:** review the exact files and proposed diff before changing supported local JS/TS symbols. Renames that can't prove bounded workspace coverage are refused. Preview remains useful even when applying is unavailable.
- **Diagnostics:** JS/TS syntax checks read only the active buffer. A separate Run menu option reviews and runs an existing root `scripts.typecheck` command, with compiler output links. This is not full-time project-wide language-server diagnostics.
- **Debugging:** the local Node debugger runs a reviewed, saved workspace script using the installed Node runtime. It supports an entry pause, a selected-line breakpoint, stepping, and source links for local stack frames. It is not a full VS Code extension or debug-adapter host.
