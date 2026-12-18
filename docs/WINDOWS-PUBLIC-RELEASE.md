# Anyway Windows public release

This is a release checklist, not a publishing job. Keep the existing preview online until a tested release is approved.

1. Build the exact candidate commit from the committed lockfile. Review both the shipped runtime dependency audit and the separate installer-tooling audit. A clean runtime audit does not clear build-tool advisories.
2. Require a Windows x64 clean install and verify the editor, reviewed changes, undo, privacy settings, and encrypted settings migration. Test an upgrade from the public preview with a disposable copy of a profile. Check a real new-user flow with Ollama and, if advertised, a hosted provider. Fixture-only tests do not verify a live model or OAuth login.
3. For a direct download, sign the app and installer with the approved publisher identity and a trusted timestamp. Run a new clean-install check on the final signed artifact; signing changes the installer digest. Use `desktop/scripts/verify-public-windows.ps1` with the final tested installer, the resulting installed Anyway.exe, the tested SHA-256, and the expected publisher certificate subject. The tool rejects unsigned artifacts. Do not substitute a self-signed certificate for a trusted publisher.
4. A Microsoft Store MSIX is a separate distribution path. The Store can re-sign an approved MSIX; it does not sign the current standalone EXE for you. Reserve the app name and obtain the real identity from Partner Center before configuring this path.
5. Write accurate release notes, known limitations, privacy/support links and download provenance. Verify the anonymous download and offer rollback to the last known-good package. Confirm which features are live before using the launch film.

A passing unsigned candidate is for testing, not evidence that the final public installer is signed or ready. Do not publish automatically from CI.
