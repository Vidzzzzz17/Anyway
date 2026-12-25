import { useEffect, useState, type FormEvent } from "react";
import { Github } from "lucide-react";

type Session<T> = { configured: boolean; user: T | null };
type Provider = "github" | "google";
type GitHubUser = { id: number; login: string };
type GoogleUser = { id: string; name: string };

const path = (provider: Provider, action: string) => "/api/auth/" + provider + "/" + action;
const label = (provider: Provider) => (provider === "google" ? "Google" : "GitHub");

function ProviderIcon({ provider }: { provider: Provider }) {
  if (provider === "github") return <Github aria-hidden="true" size={15} />;
  return (
    <svg aria-hidden="true" width="15" height="15" viewBox="0 0 48 48">
      <path
        fill="#4285F4"
        d="M43.6 24.4c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.2h6.7c3.9-3.6 6-8.9 6-15.1z"
      />
      <path
        fill="#34A853"
        d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.7-5.2a12.3 12.3 0 0 1-18.2-6.4H5.7v5.3A20 20 0 0 0 24 44z"
      />
      <path fill="#FBBC05" d="M12.6 27.5a12 12 0 0 1 0-7v-5.3H5.7a20 20 0 0 0 0 17.6l6.9-5.3z" />
      <path
        fill="#EA4335"
        d="M24 11.9c3 0 5.6 1 7.7 3l5.8-5.8A19.4 19.4 0 0 0 24 4 20 20 0 0 0 5.7 15.2l6.9 5.3A12 12 0 0 1 24 11.9z"
      />
    </svg>
  );
}

function loadSession<T>(provider: Provider, signal: AbortSignal): Promise<Session<T> | null> {
  return fetch(path(provider, "session"), { signal })
    .then((response) => (response.ok ? (response.json() as Promise<Session<T>>) : null))
    .catch(() => null);
}

export function WorkspaceAccount({ projectOpen }: { projectOpen: boolean }) {
  const [github, setGithub] = useState<Session<GitHubUser> | null>(null);
  const [google, setGoogle] = useState<Session<GoogleUser> | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      loadSession<GitHubUser>("github", controller.signal),
      loadSession<GoogleUser>("google", controller.signal),
    ]).then(([github, google]) => {
      if (!controller.signal.aborted) {
        setGithub(github);
        setGoogle(google);
      }
    });
    const url = new URL(window.location.href);
    const error = url.searchParams.get("auth");
    if (error === "failed" || error === "google-failed") {
      setNotice(
        label(error === "google-failed" ? "google" : "github") +
          " sign-in didn’t complete. You can try again or continue as a guest.",
      );
      url.searchParams.delete("auth");
      window.history.replaceState(window.history.state, "", url);
    }
    return () => controller.abort();
  }, []);

  function signIn(event: FormEvent<HTMLFormElement>, provider: Provider) {
    if (
      projectOpen &&
      !window.confirm(
        "Signing in leaves this page. Export any work you want to keep before continuing. Continue to " +
          label(provider) +
          "?",
      )
    )
      event.preventDefault();
  }

  async function signOut(provider: Provider) {
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch(path(provider, "logout"), { method: "POST" });
      if (!response.ok) throw new Error();
      setGithub((previous) => (previous ? { ...previous, user: null } : null));
      setGoogle((previous) => (previous ? { ...previous, user: null } : null));
    } catch {
      setNotice("Couldn’t sign out. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!github?.configured && !google?.configured) return null;
  const active = google?.user
    ? { provider: "google" as const, name: google.user.name }
    : github?.user
      ? { provider: "github" as const, name: "@" + github.user.login }
      : null;
  const providers: Provider[] = ["github", "google"];

  return (
    <div className="ws-github-account ws-account-providers">
      {active ? (
        <button
          type="button"
          className="ws-github-button"
          onClick={() => void signOut(active.provider)}
          disabled={busy}
          title={"Signed in as " + active.name + " · Sign out"}
          aria-label={"Sign out of " + active.name}
        >
          <ProviderIcon provider={active.provider} />
          <span>{active.name}</span>
        </button>
      ) : (
        providers
          .filter((provider) => (provider === "github" ? github : google)?.configured)
          .map((provider) => (
            <form
              key={provider}
              action={path(provider, "start")}
              method="post"
              onSubmit={(event) => signIn(event, provider)}
            >
              <button
                type="submit"
                className={"ws-github-button ws-sign-in-" + provider}
                title={"Sign in with " + label(provider)}
                aria-label={"Sign in with " + label(provider)}
              >
                <ProviderIcon provider={provider} />
                <span>{label(provider)}</span>
              </button>
            </form>
          ))
      )}
      {notice && (
        <div className="ws-github-notice" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
