import { useEffect, useState, type FormEvent } from "react";
import { Github } from "lucide-react";

type Session = { configured: boolean; user: { id: number; login: string } | null };
const auth = "/api/auth/github";

export function GitHubAccount({ projectOpen }: { projectOpen: boolean }) {
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(auth + "/session", { signal: controller.signal })
      .then((response) => (response.ok ? (response.json() as Promise<Session>) : null))
      .then((next) => {
        if (!controller.signal.aborted) setSession(next);
      })
      .catch(() => {});
    if (new URLSearchParams(window.location.search).get("auth") === "failed") {
      setNotice("GitHub sign-in didn’t complete. You can try again or continue as a guest.");
      const url = new URL(window.location.href);
      url.searchParams.delete("auth");
      window.history.replaceState(window.history.state, "", url);
    }
    return () => controller.abort();
  }, []);

  function signIn(event: FormEvent<HTMLFormElement>) {
    if (
      projectOpen &&
      !window.confirm(
        "Signing in leaves this page. Export any work you want to keep before continuing. Continue to GitHub?",
      )
    ) {
      event.preventDefault();
    }
  }

  async function signOut() {
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch(auth + "/logout", { method: "POST" });
      if (!response.ok) throw new Error();
      setSession({ configured: true, user: null });
    } catch {
      setNotice("Couldn’t sign out. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!session?.configured) return null;

  return (
    <div className="ws-github-account">
      {session.user ? (
        <button
          type="button"
          className="ws-github-button"
          onClick={signOut}
          disabled={busy}
          title={"Signed in as @" + session.user.login + " · Sign out"}
          aria-label={"Sign out of @" + session.user.login}
        >
          <Github aria-hidden="true" size={15} />
          <span>{"@" + session.user.login}</span>
        </button>
      ) : (
        <form action={auth + "/start"} method="post" onSubmit={signIn}>
          <button
            type="submit"
            className="ws-github-button"
            title="Sign in with GitHub"
            aria-label="Sign in with GitHub"
          >
            <Github aria-hidden="true" size={15} />
            <span>Sign in</span>
          </button>
        </form>
      )}
      {notice && (
        <div className="ws-github-notice" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
