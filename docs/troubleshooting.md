# Troubleshooting

| Problem | Check |
| --- | --- |
| Browser editor not visible | Open the website's `/app` route. |
| Files lost after leaving browser session | Use explicit export before navigating or signing in. Browser state is not cloud sync. |
| Model returns an error | Check provider availability, key, selected model, and tool support; never share keys. |
| Proposal rejected | Review the source match and current buffer. Do not bypass stale-write safeguards. |
| Rename unavailable | The initial semantic engine is bounded to supported JS/TS workspaces; consult [rename limitations](WINDOWS-SEMANTIC-RENAME.md). |
| Terminal or test problems | Review executable/working directory and approval. A workspace is not an OS security sandbox. |
| Preview installer rejected | Verify its digest and signing state; wait for a trusted signed build when required. |
| OAuth button missing | Refer to [GitHub](GITHUB-OAUTH.md) or [Google](GOOGLE-OAUTH.md) setup; guest mode remains supported. |

See [Support](../SUPPORT.md) and [Security](../SECURITY.md) for reports.
