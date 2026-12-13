import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Code2, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import { recommendFeatures, type Recommendation } from "@/lib/recommend.functions";
import { Button } from "@/components/ui/button";
import { InstallAppButton } from "@/components/pwa-install";

/* ---------- AI recommender ---------- */
const examples = [
  "I maintain a large TypeScript monorepo and spend hours reviewing PRs.",
  "Solo founder, I describe features in plain English and want working code.",
  "I live in the terminal and hate leaving it for an editor.",
];

export function Recommender() {
  const run = useServerFn(recommendFeatures);
  const [workflow, setWorkflow] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [recs, setRecs] = useState<Recommendation[]>([]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError("");
    setRecs([]);
    try {
      const res = await run({ data: { workflow } });
      setRecs(res.recommendations);
      if (res.error) setError(res.error);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="recommend-section section wrap" id="recommend">
      <span className="mono-label eyebrow">Find your fit</span>
      <h2>Tell us how you work. We’ll point you to the right parts of Anyway.</h2>
      <form className="recommend-card" onSubmit={submit}>
        <textarea
          value={workflow}
          onChange={(e) => setWorkflow(e.target.value)}
          maxLength={1200}
          placeholder="Describe your stack, your team and the part of your day you’d hand off…"
          aria-label="Describe your workflow"
        />
        <div className="recommend-examples">
          {examples.map((x) => (
            <button type="button" key={x} onClick={() => setWorkflow(x)}>
              {x}
            </button>
          ))}
        </div>
        <div className="recommend-bar">
          <small>{workflow.length}/1200</small>
          <button className="button button-dark" disabled={loading || workflow.trim().length < 10}>
            {loading ? "Thinking…" : "Recommend features"} <Sparkles />
          </button>
        </div>
      </form>
      {error && (
        <p className="recommend-error" role="alert">
          {error}
        </p>
      )}
      {loading && (
        <div className="recommend-grid">
          {[0, 1, 2].map((i) => (
            <div key={i} className="rec-card skeleton" />
          ))}
        </div>
      )}
      {recs.length > 0 && (
        <div className="recommend-grid">
          {recs.map((r, i) => (
            <article className="rec-card" key={r.id} style={{ animationDelay: `${i * 90}ms` }}>
              <small>0{i + 1}</small>
              <h3>{r.name}</h3>
              <p>{r.reason}</p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

/* ---------- App preview ---------- */
export function AppPreview() {
  return (
    <section className="preview-section section wrap" id="preview">
      <span className="mono-label eyebrow">The app</span>
      <h2>An editor, a plan and an agent, side by side.</h2>
      <Link className="button button-olive" to="/app">
        Open AnywayEditor <ArrowRight />
      </Link>
      <iframe
        className="workspace-preview"
        src="/app"
        title="AnywayEditor interactive workspace"
        loading="lazy"
      />
    </section>
  );
}

/* ---------- Gradient callout ---------- */
export function GradientCallout({
  label,
  title,
  text,
}: {
  label: string;
  title: string;
  text: string;
}) {
  return (
    <section className="gradient-callout">
      <span className="mono-label">{label}</span>
      <h2>{title}</h2>
      <p>{text}</p>
      <div className="page-actions">
        <Button asChild size="lg">
          <Link to="/app">
            Open AnywayEditor <ArrowRight />
          </Link>
        </Button>
      </div>
    </section>
  );
}

/* ---------- Download guide ---------- */
export function DownloadGuide({ page = false }: { page?: boolean } = {}) {
  return (
    <section
      className={`download-section section wrap${page ? " download-page" : ""}`}
      id="download"
    >
      <span className="mono-label eyebrow">Windows install</span>
      {page ? (
        <h1 className="download-page-title">Install Anyway on Windows</h1>
      ) : (
        <h2>Install Anyway on Windows</h2>
      )}
      <div className="download-grid install-grid">
        <div className="dl-card dl-main">
          <small>Microsoft Edge · Browser app</small>
          <h3>Anyway workspace</h3>
          <p className="download-copy">
            Install Anyway from Microsoft Edge as a browser-managed app. It opens directly into
            the workspace.
          </p>
          <InstallAppButton />
          <p className="placeholder-note">
            This is a PWA install, not a standalone .exe. AI proposals require a Vercel project with
            AI Gateway access.
          </p>
        </div>
        <div className="dl-card">
          <small>Windows x64 · Unsigned preview 0.1.1</small>
          <h3>Anyway desktop</h3>
          <p className="download-copy">
            Open a local project folder in the native editor. AI features need a locally
            installed Ollama model or a supported provider key.
          </p>
          <Button asChild>
            <a href="https://github.com/vidit5791/Anyway-/releases/download/windows-preview-0.1.1/Anyway-Setup-0.1.1-x64.exe">
              Download Windows installer
            </a>
          </Button>
          <p className="placeholder-note">
            Windows may show a publisher or SmartScreen warning. Check the{" "}
            <a href="https://github.com/vidit5791/Anyway-/releases/tag/windows-preview-0.1.1">
              release notes and SHA-256 checksum
            </a>{" "}
            before installing.
          </p>
        </div>
      </div>
    </section>
  );
}

/* ---------- FAQ ---------- */
const faqs = [
  [
    "What does Anyway actually do?",
    "Anyway is a browser coding workspace. Import source files, request an AI proposal when Vercel AI Gateway is available, review the diff, and export changes.",
  ],
  [
    "Does my code leave my machine?",
    "Imported files stay in browser-session memory. When you request an AI proposal, the open file and nearby context are sent to Vercel AI Gateway for processing; nothing is written back unless you accept the diff.",
  ],
  [
    "Which platforms are supported?",
    "On Windows, choose the unsigned x64 desktop preview or install the browser-managed app from Microsoft Edge. The browser workspace can also run without installation.",
  ],
  [
    "Is there a desktop app?",
    "Yes. The Windows x64 desktop editor is available as an unsigned preview. The separate browser workspace remains available without an installer.",
  ],
  [
    "Does it work with my existing tools?",
    "The browser workspace supports importing and exporting source files. Local terminals and language servers are not part of this version.",
  ],
  [
    "Can I use it from the terminal only?",
    "No. Anyway is a browser workspace and does not execute terminal commands.",
  ],
  [
    "Do I need an account to install?",
    "No account is needed to install the browser-managed app. AI proposals require a Vercel project with AI Gateway access.",
  ],
  [
    "Will changes be applied without my approval?",
    "No. Every change arrives as a diff you can accept, reject or rework.",
  ],
  [
    "Where are my files stored?",
    "Imported files live in this browser session only. You can hold up to eight files of 12,000 characters each, with 32,000 characters of total context. Nothing is uploaded to a project store, so export anything you want to keep before closing or refreshing the tab.",
  ],
  [
    "What is sent when I request a proposal?",
    "Your request, the open file and the imported files — capped at 32,000 characters — are sent through your Vercel project’s AI Gateway to the model. The response is a proposal you review locally; nothing is written back unless you accept the diff.",
  ],
  [
    "Does Anyway run my code or tests?",
    "No. This preview never executes shell commands, installs packages or runs tests. Proposals are text you inspect first, and the interface never claims a build or test result that did not happen.",
  ],
  [
    "Which model powers proposals?",
    "Proposals use gpt-5.3-codex through Vercel AI Gateway. Model access comes from your own gateway credentials, so you control the account and usage.",
  ],
  [
    "Can I use Anyway offline?",
    "The app shell can be opened offline to show a recovery notice, but AI proposals need a network connection and AI Gateway access. Editing and exporting your session files does not require the model.",
  ],
  ["How do I get help?", "Email hello@substrate.dev — we read every message."],
];

export function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <section className="faq-section section wrap" id="faq">
      <h2>Questions, answered</h2>
      <div className="faq-list">
        {faqs.map(([q, a], i) => (
          <div className={open === i ? "faq-item open" : "faq-item"} key={q}>
            <button aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>
              {q}
              <span>+</span>
            </button>
            <div className="faq-answer">
              <p>{a}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ---------- Code / Vibecode chooser ---------- */
export function PathChooser({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="chooser-backdrop" onClick={onClose}>
      <div
        className="chooser"
        role="dialog"
        aria-modal="true"
        aria-labelledby="chooser-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button className="chooser-close" aria-label="Close" onClick={onClose}>
          <X />
        </button>
        <span className="mono-label">Pick your path</span>
        <h3 id="chooser-title">How do you build?</h3>
        <div className="chooser-grid">
          <Link to="/app" onClick={onClose} className="path-card">
            <Code2 />
            <h4>Code</h4>
            <p>Open your files, edit code and export your changes in AnywayEditor.</p>
            <span>
              Open the editor <ArrowRight />
            </span>
          </Link>
          <Link to="/app" onClick={onClose} className="path-card dark">
            <Sparkles />
            <h4>Vibecode</h4>
            <p>
              Try the theme workflow: answer a question, approve a plan and review the diff. General
              agents are in development.
            </p>
            <span>
              Try the workspace <ArrowRight />
            </span>
          </Link>
        </div>
        <a className="chooser-dl" href="#download" onClick={onClose}>
          Or skip ahead to the download guide
        </a>
      </div>
    </div>
  );
}
