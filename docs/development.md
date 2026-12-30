# Development guide

## Source layout

- `src/routes/`, `src/components/`: product pages and browser editor.
- `src/auth/`: optional server-side identity and session flows.
- `src/lib/`: browser editor helpers, server functions and release configuration.
- `public/`: public site assets.
- `desktop/electron/`: Electron main/preload and native services.
- `desktop/src/`: desktop editor and React renderer.
- `desktop/tests/`, `src/test/`: native and web regression tests.
- `desktop/scripts/`, `.github/workflows/`: desktop build, installer and CI.
- `docs/`: architecture, threat boundaries, model and release information.

Keep browser and desktop dependency sets separate. Never move source or generated route files merely for cosmetic organization. Keep platform behavior behind native interfaces.

## Web

Use Node.js 24 and Bun. Run from repository root:

```sh
bun install --frozen-lockfile
bun run dev
bun run test
bun run build
bunx tsc --noEmit
```

The web workspace is `/app`; export work before leaving the session. The build regenerates typed TanStack routes. See [optional OAuth setup](GITHUB-OAUTH.md) only if configuring sign-in. Credentials belong in server-side environment settings.

## Desktop

Windows x64 is the primary verified preview target. From `desktop/`:

```sh
npm ci
npm run dev
npm run typecheck
node --experimental-strip-types --test
npm run build
```

Package using the existing scripts and the native [release checks](releases.md). Native macOS packaging must run on compatible macOS infrastructure; packaging does not establish feature parity. Use a disposable workspace and safe fixture. Avoid running untrusted scripts on your everyday machine.

## Documentation

Run `node scripts/check-docs.mjs` from root. The repository uses a separate documentation index rather than changing the existing README.
