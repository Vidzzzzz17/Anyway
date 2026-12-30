# Release status and distribution

## Status (2026-12-31)

- Latest published Windows preview: [0.1.2](https://github.com/Vidzzzzz17/Anyway/releases/tag/windows-preview-0.1.2), unsigned prerelease, installer and SHA-256 manifest available.
- Default branch: `v0/codex-cursor-redesign` contains the website and older desktop source; desktop manifest version 0.1.2 at the reviewed commit `6f226f280cd8`.
- Separate owner-only Windows candidates (including 0.1.18) are drafts, not public stable distributions. Do not use their existence as evidence that the current default branch contains every candidate feature.
- Website metadata: https://anyway.substrate.vercel.app/. Hosted OAuth requires the relevant configuration and its own verification.

## Prepare a build

The Desktop installers workflow prepares Windows x64 NSIS and macOS DMG artifacts on native runners. It does not automatically publish to Releases. Record the exact source commit, build checks, platform, checksums, signing state and limitations. Validate the installed application in an isolated profile, not just the package output.

```powershell
Get-FileHash .\Anyway-Setup-0.1.2-x64.exe -Algorithm SHA256
```

Compare the digest to the matching release manifest. Do not disable Windows security protections to install unsigned software.

## Stable public gates

- [ ] Reviewed security boundaries, Electron hardening and dependency advisories.
- [ ] Trusted signing; exact installer digest and provenance.
- [ ] Physical installation, upgrade, rollback and uninstallation.
- [ ] Representative real-model edit/review/test and cancellation checks.
- [ ] Optional live authentication and hosted provider data/cost verification.
- [ ] Complete third-party notices and distribution rights review.
- [ ] Accurate public download links and explicit publication approval.

Please verify [GitHub Releases](https://github.com/Vidzzzzz17/Anyway/releases) before distributing. Earlier runner-only or deterministic-model evidence is not real-world model quality.
