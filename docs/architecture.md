# Architecture

Anyway has two related but distinct software surfaces:

```text
Web: routes / React → session editor → explicit import, proposal, review, export
                    ↘ optional OAuth / server functions → configured provider

Desktop: React + CodeMirror → narrow preload bridge → Electron main process
                                            ↘ selected workspace files / Git
                                            ↘ provider requests / settings
                                            ↘ local test, terminal and debugger
```

## Web boundaries

The TanStack Start application hosts product pages and the browser editor at `/app`. Imported files and editor state are session-local. Editor proposals are reviewed before application; user-triggered export transfers content back to disk. Optional identity uses separate server-side credentials and session verification; sign-in does not sync projects or grant repository access.

## Desktop boundaries

The Electron main process owns native filesystem, Git, terminal, debugger and model-provider requests. The renderer presents review-first interactions. Native services validate scoped file paths and reviewed changes; approved project commands/debugger sessions are separate operations. Keys use Electron safeStorage rather than plain browser storage.

The current default branch is not a complete OS sandbox. A selected workspace scopes file helpers, not arbitrary shell access, and the Electron sandbox setting requires hardening. See [security model](security.md).

## Development and releases

The default branch contains web and earlier desktop code, while newer Windows candidates were evaluated on separate branches. Consult [release status](releases.md). Do not infer availability or parity from another branch's code or a successful synthetic test.
