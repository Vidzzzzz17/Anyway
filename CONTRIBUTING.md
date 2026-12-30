# Contributing to Anyway

Anyway is a review-first AI code editor by Substrate. Contributions are welcome for bug fixes, documentation, tests, accessibility, local-model quality, and safe development workflows.

## Getting started

- Review [the development guide](docs/development.md), [architecture](docs/architecture.md), and [security boundaries](docs/security.md).
- Create a focused branch from the appropriate source line. The default website/editor branch and Windows preview branches are not interchangeable; consult [release status](docs/releases.md).
- Use a small, reviewable change. Never rewrite the repository's published history or commit private workspaces, API keys, OAuth secrets, personal data or generated installers.
- Use existing components and preserve the product's visual identity. Do not change app behavior merely to reorganize the repository.

## Checks

```sh
bun install --frozen-lockfile
bun run test
bun run build
bunx tsc --noEmit
```

For Windows desktop work, from `desktop/`:

```sh
npm ci
npm run typecheck
node --experimental-strip-types --test
npm run build
```

Run the relevant Windows packaging and installed-app checks for native changes. For documentation changes run `node scripts/check-docs.mjs`. State exact platform and tests performed; never equate a mocked provider with real AI performance.

## Engineering principles

- Preview agent changes and require explicit acceptance; preserve originals on denial, stale state or invalid scope.
- Treat model output, workspace files, web content, and debugger/terminal output as untrusted data.
- Keep filesystem paths scoped to the selected root and honor unsaved buffers; use bounded scans and validate linked paths.
- Command execution, debugging, Git staging/commits, and external writes are separate from model suggestions. Require the appropriate review and authorization.
- Keep provider keys out of renderer-accessible persistent storage and logs. Do not weaken Electron, OAuth, network, or release-integrity boundaries.
- Retain and extend regression tests for fixes.

## Pull requests

Explain the problem, the proposed solution, exact tests, security/privacy impacts, and limitations. Maintain Apache-2.0 compatibility and preserve upstream notices; only contribute material you have rights to distribute. Follow [Code of Conduct](CODE_OF_CONDUCT.md) and [Security Policy](SECURITY.md). Report suspected vulnerabilities privately, not in a public issue.
