# Security Policy

## Scope and supported versions

Anyway includes a publicly hosted browser workspace with optional identity routes and an experimental Electron desktop editor. The public Windows downloads are prereleases (latest published 0.1.2). More recent owner-only candidates exist separately. Security reports are welcome for the default branch and current candidates. No formal LTS, SLA, or bounty is promised. See [release status](docs/releases.md).

## Reporting a vulnerability

**Do not expose credentials, security findings, exploit steps, or private user files in public issues.**

Private vulnerability reporting is enabled. Use [GitHub Security](https://github.com/Vidzzzzz17/Anyway/security) → **Report a vulnerability** as a community reporter. If it is unavailable, contact the repository owner through a verified private channel to arrange a safe reporting route. Include the affected version or commit, platform, minimal sanitized reproduction, expected/observed behavior, and potential impact. Use disposable workspaces/accounts. Maintainers will assess reports as practical and coordinate disclosure.

## Security boundaries and invariants

| Surface | Required property |
| --- | --- |
| Browser workspace and server functions | File imports, exports and proposals stay scoped; untrusted code must not execute as trusted application script. No silent external transmission or persistence. |
| Optional OAuth | Validate exact callback origin, state, token identity/issuer/audience and session expiry; fail closed when unconfigured. No secret values in browser code or logs. |
| Electron renderer and IPC | Keep Node integration off and context isolation enabled; validate sender, origin, action parameters and trusted workspace state. Sandbox remains a hardening gap on the current default branch. |
| File reads and writes | Scope to selected roots, reject traversal/link escapes, validate size and encoding. Reviewed edits must bind to exact before-content and refuse stale or ambiguous writes; preserve unsaved user work. |
| Agent and model output | Treat generated paths, commands and code as untrusted. Require review/acceptance before applying AI proposals or running actions; verify outcomes. |
| Terminal, project test, debugger | Separate command authorization from file approval. Bound sessions and clean up child processes. A working directory is not an OS sandbox. |
| Git operations | Display exact changes and require independent authorization for consequential writes or remote publication; never send credentials or unintended files. |
| Provider credentials and requests | Use OS-backed safeStorage where available; reject unavailable encryption rather than storing plaintext. Keep configured provider requests transparent and bounded. |
| Build and release | Validate lockfiles, exact source and artifacts, signing status, dependency advisories and digest. Never claim unsigned test installers are stable. |

## Reportable findings

Report authorization bypass, IPC origin/argument failures, unexpected file modification or loss, workspace boundary escape, command injection, secret exposure, cross-session access, OAuth replay/redirect flaws, unsafe external navigation, provider data leakage, and compromised dependencies/releases. Evaluate realistic reachability, data exposure, privileges and consequences. Tests and security settings are evidence, not proof that a boundary cannot fail.

## Repository security controls

Private vulnerability reporting, dependency graph, Dependabot alerts, secret scanning, push protection and default CodeQL scanning are enabled. Automated findings require review and are not an independent security assessment.

## Known limitations

- The default branch uses an Electron renderer with context isolation and Node integration disabled, but its sandbox is disabled. This is a release-hardening concern, not an accepted exclusion.
- Desktop terminal/debugger execution runs with the user's OS permissions; selecting a workspace is not containment.
- Hosted provider prompts can leave the device. Browser workspace content is session-local by design, but optional sign-in and selected server requests have separate data flows.
- Windows previews are unsigned; signing, physical-device upgrade/rollback, independent dependency/security review and live provider/OAuth acceptance remain public-stable release gates.

See [security model](docs/security.md) and [support](SUPPORT.md). These limitations do not excuse unexpected boundary failures.
