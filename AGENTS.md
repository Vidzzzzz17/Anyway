<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep marketing content static and component-driven because Anyway v1 has no backend.
- Keep the browser editor on /app with session-only file state and explicit file import/export; desktop shell and general coding-agent execution remain labeled in development.
- Use the diff library for review comparisons and apply proposals only after explicit acceptance, preserving original content on rejection.
- Embed /app in the marketing preview so welcome, editing and review interactions share the actual workspace rather than a separate mock.
- Keep proposed release details in one release configuration, and disable installer actions until actual published build URLs are supplied.
