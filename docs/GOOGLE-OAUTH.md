# Optional Google sign-in

Use a Google OAuth client of type **Web application** with the exact authorized
redirect URL https://anyway.substrate.vercel.app/api/auth/google/callback.
This server-side code flow does not need an Authorized JavaScript origin.

Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in Vercel Production
for Anyway. Mark the secret Sensitive. Reuse the existing ANYWAY_AUTH_ORIGIN
and ANYWAY_AUTH_SECRET. Redeploy to apply new settings. Never add secrets to
source, client-visible VITE variables, screenshots, or chat.

The app requests only openid and profile, and uses Google's signed ID token to
show an optional display name. It doesn't request email, access Google Drive
or Gmail, sync the editor, or link accounts across providers. Guest mode and
GitHub identity work independently. When Google is unconfigured, no Google
button is shown. Workspaces are still session-only: export your work before
redirecting to a sign-in provider.
