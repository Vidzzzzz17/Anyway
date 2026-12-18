# Optional GitHub sign-in (browser workspace)

Anyway still works as a guest. GitHub sign-in displays a public GitHub handle.
It does not connect repositories, grant private data access, unlock different
AI usage limits, or sync a workspace. Export files before leaving a session.

1. In GitHub **Settings → Developer settings → OAuth Apps**, register a new,
   dedicated application named **Anyway**. Set Homepage URL to
   https://anyway.substrate.vercel.app and Authorization callback URL to
   https://anyway.substrate.vercel.app/api/auth/github/callback.
2. Set these server-side runtime environment variables on the Anyway Vercel
   project, scoped to Production:
   - ANYWAY_AUTH_ORIGIN: https://anyway.substrate.vercel.app (no trailing slash)
   - GITHUB_OAUTH_CLIENT_ID: the client ID
   - GITHUB_OAUTH_CLIENT_SECRET: the client secret (mark Sensitive)
   - ANYWAY_AUTH_SECRET: a dedicated 32-byte key encoded as base64url or hex (mark Sensitive);
     generate one with a secure random generator, e.g. using Node:
     node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))"
3. Deploy that revision again so the variables are active. Open the canonical
   /app URL and choose **Sign in with GitHub**. Check that the consent screen
   asks for no repository, organization, or private-profile permissions.
   Confirm that the correct handle appears, refresh, then click the handle
   to sign out. Lastly, open a guest session to check the editor still works.

Use separate credentials and an exact HTTPS origin for a preview. Do not add
secrets to source, a browser-visible VITE variable, screenshots, or chat.
If settings are missing or the host differs, the sign-in button stays hidden.
Rotating the Anyway session key clears existing sessions. GitHub tokens are
not stored: their only use is a server-side call to obtain the public handle.
Sign-out removes the Anyway session; GitHub account authorization can be
removed separately in GitHub **Settings → Applications**.

## Desktop preview

Desktop Settings → General → Account uses the official GitHub OAuth device flow, only if `ANYWAY_DESKTOP_GITHUB_CLIENT_ID` is present in the app process environment. Register a dedicated OAuth app (not a GitHub App with repository permissions), enable device flow, and configure its **public** client ID; never provide a secret. Windows PowerShell: `$env:ANYWAY_DESKTOP_GITHUB_CLIENT_ID = 'your_public_client_id'`; launch Anyway.exe from that shell. Click Sign in with GitHub, explicitly open the verification page, and enter the displayed code. The profile lasts until logout or process exit; the provider token is discarded after reading the public profile. No repositories, Git credentials, cloud sync, or local-file access are granted through this flow. Guest access is unchanged. Google remains available via separately configured browser OAuth. No real provider account sign-in was demonstrated by fixture tests.
