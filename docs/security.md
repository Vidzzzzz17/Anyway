# Security and privacy model

## Assets

- User source code, unsaved editor buffers, local files, Git history and test output.
- API keys, OAuth credentials and identity/session data.
- Integrity of reviewed edits, command approval and local undo.
- Installer binaries, package lockfiles and update/release provenance.

## Trust boundaries

| Boundary | Design and limitations |
| --- | --- |
| Untrusted page/model/assistant content | Treat as data, never as a permission grant. Validate proposed diffs and disclose scope before accepting. |
| Browser → OAuth/provider | Exact origin and minimal identity scopes; no repository account grants or editor sync implied. Export session content before redirects. Hosted inference can send prompts/context externally. |
| Renderer → native main | Context isolation and no Node integration; the current desktop renderer sandbox is disabled. Validate every IPC route and arguments independently. |
| Native workspace APIs | Validate resolved roots and linked paths. Reject stale or mismatched review proposals; preserve buffers and guard undo. |
| Terminal/test/debug | User-approved commands run with local OS permissions; the workspace working directory is not a jail. Prefer disposable fixtures and separate approvals. |
| Provider secrets | Electron secure-storage availability must be checked; never include keys in logs, screenshots or committed config. |
| Distribution | Lock and review dependencies, verify hashes, signing, version, provenance and rollback. Public 0.1.2 is an unsigned prerelease. |

## Testing

Use synthetic workspaces and disposable OS profiles. Test stale edits, symlink/junction traversal, approval replay, process cancellation, OAuth state/redirect and credential handling. A successful test does not certify security. Report findings through [SECURITY.md](../SECURITY.md).
