# Anyway integrated Windows test candidate (2026-12-18)

The 0.1.13 **test-only** candidate integrates the five stacked desktop pull requests (#29 through #33) with the latest main website revision. It is intentionally isolated from the public installer and does not deploy the website, release a new installer, or submit anything to Microsoft Store.

- Source control (stage/unstage, index-only commits, separately reviewed exact GitHub branch push), reviewed workspace Replace/Undo, protected workspace history, privacy controls, and Store MSIX preparation are carried over together.
- All 83 substantive desktop regressions, typecheck, and renderer build passed locally; the combined web revision also passed 27 tests and its production build (npm-resolved dependencies; the repository lockfile was left unchanged). The runtime-only npm audit reported zero known vulnerabilities at this check. Installer-tooling advisories remain separate.
- CI runs the complete desktop suite and installed Windows editor regressions and checks that the unsigned test installer is rejected by the public-release verification script. If these succeed, it uploads a test-only 0.1.13 artifact, SHA-256, and provenance for seven days. The artifact is not a signed public installer.
- The existing website and public Windows preview 0.1.2 are not changed by this candidate. Prior pull requests remain available; do not merge the individual stack again after integrating this branch.

## What remains before a full public release

1. Await a successful Windows candidate clean-install run, then verify an actual upgrade from 0.1.2 with a disposable copy of the user's profile and rollback.
2. Check live model responses and task performance in a real project, and repeat the OAuth sign-in flows with the owner's consent. Fixture tests do not prove hosted inference or a third-party consent flow.
3. Fix or assess the remaining installer-tooling dependency advisories; for a direct website installer, obtain trusted publisher signing and verify the exact signed installer with the public release gate. Without signing, label any voluntary preview explicitly as unsigned.
4. The free Microsoft Store route remains deferred by the owner. If revived, use the real Partner Center package identity and publisher, not the CI fixture identity.
5. Only after the checks and a release decision, update the existing download link, the release notes and rollback documentation. Do not claim complete Cursor feature parity or silent public deployment.

See [Windows public release checklist](WINDOWS-PUBLIC-RELEASE.md), [desktop security](DESKTOP-SECURITY.md), [Microsoft Store preparation](MICROSOFT-STORE-MSIX.md) and [Cursor parity tracker](CURSOR-PARITY.md).
