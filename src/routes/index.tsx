import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Check,
  Clock,
  GitBranch,
  Lock,
  Menu,
  Terminal,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";

const gradientEmber = { url: "/images/gradient-ember.webp" };
const gradientCobalt = { url: "/images/gradient-cobalt.webp" };
const gradientVerdant = { url: "/images/gradient-verdant.webp" };
const gradientDusk = { url: "/images/gradient-dusk.webp" };
const gradientAurora = { url: "/images/gradient-aurora.webp" };
import {
  AppPreview,
  DownloadGuide,
  Faq,
  PathChooser,
  Recommender,
} from "@/components/site-sections";
import { BrandMark } from "@/components/brand-mark";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Anyway | Review-first AI coding workspace" },
      {
        name: "description",
        content:
          "Anyway is a browser coding workspace for AI-generated code proposals, reviewable diffs, and session-only file changes.",
      },
      { property: "og:title", content: "Anyway | Review-first AI coding workspace" },
      {
        property: "og:description",
        content: "Request AI code proposals, review diffs, and export session-only changes.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const navLinks = ["Product", "Features", "Recommend", "Download", "FAQ"];

function Logo({ large = false }: { large?: boolean }) {
  return <BrandMark large={large} />;
}

function Index() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [noteStep, setNoteStep] = useState(0);
  const [memoryStep, setMemoryStep] = useState(0);
  const [chooser, setChooser] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 48);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const noteTimer = window.setInterval(() => setNoteStep((step) => (step + 1) % 4), 1500);
    const memoryTimer = window.setInterval(() => setMemoryStep((step) => (step + 1) % 3), 2800);
    return () => {
      window.clearInterval(noteTimer);
      window.clearInterval(memoryTimer);
    };
  }, []);

  return (
    <div className="site-shell">
      <nav className={scrolled ? "site-nav is-scrolled" : "site-nav"}>
        <a className="announcement" href="#agents">
          Introducing AnywayAgents: plans before patches <ArrowRight />
        </a>
        <div className="nav-inner">
          <a href="#top" aria-label="Anyway home">
            <Logo />
          </a>
          <div className="desktop-nav">
            {navLinks.map((link) => (
              <a key={link} href={`#${link.toLowerCase()}`}>
                {link}
              </a>
            ))}
          </div>
          <div className="nav-actions">
            <a className="button button-ghost desktop-only" href="mailto:hello@substrate.dev">
              Talk to us
            </a>
            <a className="button button-dark desktop-only" href="#download">
              Download
            </a>
            <button
              className="menu-button"
              type="button"
              aria-label="Toggle menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(!menuOpen)}
            >
              {menuOpen ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </nav>

      {menuOpen && (
        <div className="mobile-menu">
          {navLinks.map((link) => (
            <a key={link} href={`#${link.toLowerCase()}`} onClick={() => setMenuOpen(false)}>
              {link}
            </a>
          ))}
          <a href="#download">Download</a>
        </div>
      )}

      <main id="top">
        <header className="hero-section">
          <div className="hero-copy">
            <a className="new-pill" href="#agents">
              <b>New</b> AnywayAgents: plans before patches <ArrowRight />
            </a>
            <h1>AI coding proposals you review before applying</h1>
            <p>
              Import source files into a browser workspace. When Vercel AI Gateway is available,
              request a focused proposal, inspect the diff, and choose whether to apply it.
            </p>
            <a className="button button-olive button-large shine" href="/app">
              Open the workspace <ArrowRight />
            </a>
            <button type="button" className="path-trigger" onClick={() => setChooser(true)}>
              Code or vibecode? Pick your path <ArrowRight />
            </button>
            <span className="availability">
              <Check /> Browser preview ready · Install on Windows with Edge
            </span>
          </div>
          <HeroVisual noteStep={noteStep} />
        </header>

        <section className="trust-strip wrap">
          <Trust
            icon={<GitBranch />}
            title="Session-first editing,"
            text="imported files stay in this browser session"
          />
          <Trust
            icon={<Lock />}
            title="Review before applying,"
            text="accept or reject each proposed change"
          />
          <Trust
            icon={<Terminal />}
            title="No shell execution,"
            text="this browser preview never runs project commands"
          />
        </section>

        <section className="builders-section" id="product">
          <div className="wrap">
            <h2>For the builders</h2>
          </div>
          <div className="builder-band">
            <span className="band-label">Integration direction · in development</span>
            <p>Built around the way builders actually work</p>
            <div>
              <span>Git</span>
              <span>Terminal</span>
              <span>Language servers</span>
              <span>Issue trackers</span>
              <span>CI</span>
              <span>Chat</span>
            </div>
          </div>
        </section>

        <section className="process-section section wrap" id="agents">
          <h2>Anyway helps you before, during and after you code.</h2>
          <p className="section-note">
            The browser workspace ships the plan-and-review flow today. Background agents, test runs
            and repo sync are the direction we’re building toward.
          </p>
          <ProcessRow
            eyebrow="Before you code"
            title="Start prepared"
            text="Open a project and Anyway briefs you: your branch, what’s failing, and what’s waiting on your review."
            image={gradientEmber.url}
            items={[
              "2 tests failing on feat/router",
              "PR #214 needs your review",
              "Resume in grid.ts, line 48",
            ]}
          />
          <ProcessRow
            reverse
            eyebrow="While you code"
            title="Give it your full attention"
            text="Write as much or as little as you like. Agents work in the background, in their own workspaces, and stay out of your way."
            image={gradientCobalt.url}
            items={[
              "Add rate limiting · Editing",
              "Fix sign-in redirect · Testing",
              "Polish usage chart · Ready",
            ]}
          />
          <ProcessRow
            eyebrow="After you code"
            title="Review, done"
            text="Diffs, test results and a drafted pull request are ready the moment an agent finishes, so you can move things forward."
            image={gradientVerdant.url}
            items={["List changes", "Write PR description", "+3 −1 in router.ts · tests passing"]}
          />
        </section>

        <AppPreview />

        <section className="memory-section">
          <div className="memory-inner">
            <div>
              <span className="mono-label">Anyway Chat</span>
              <h2>Perfect code memory</h2>
            </div>
            <div className="memory-card">
              <div className="memory-question">
                {memoryStep > 0
                  ? "What did I promise to fix in reviews this week?"
                  : "What did I promise to fix"}
                <span className="cursor" />
              </div>
              <p>
                {memoryStep > 1
                  ? "You told the team you’d fix the flaky retry test in #188 and answer the review on grid.ts by Friday."
                  : ""}
              </p>
              <div className="memory-footer">
                <span>reviews</span>
                <b>＋</b>
              </div>
            </div>
          </div>
        </section>

        <section className="principles-section">
          <div className="wrap">
            <h2>Helping busy builders through busy days</h2>
          </div>
          <div className="principles-row">
            <Principle
              number="01"
              quote="No pop-ups, no noise. The editor stays quiet until you ask."
              image={gradientCobalt.url}
              symbol="↖"
            />
            <Principle
              number="02"
              quote="Indexing runs locally, and nothing leaves your machine unless you turn it on."
              image={gradientEmber.url}
              symbol="♧"
            />
            <Principle
              number="03"
              quote="Every change arrives as a diff you can accept, reject or rework."
              image={gradientVerdant.url}
              symbol="⌁"
            />
            <Principle
              number="04"
              quote="We ship small and often, and we read every message."
              image={gradientAurora.url}
              symbol="＋"
            />
          </div>
        </section>

        <section className="features-section section wrap" id="features">
          <h2>Works everywhere you do, how you do</h2>
          <a className="button button-dark" href="#download">
            Download for free
          </a>
          <div className="feature-grid">
            <Feature
              title="Agents in the background, not in your way"
              text="Anyway works quietly while you stay focused on the code in front of you."
              image={gradientEmber.url}
            />
            <Feature
              title="Works with your tools"
              text="Git, your terminal and the language servers you already rely on."
              image={gradientCobalt.url}
            />
            <Feature
              title="Private by default, ready to share"
              text="Your work is just for you. Review it, polish it, then send it as you like."
              image={gradientVerdant.url}
            />
            <Feature
              title="Made for the terminal too"
              text="Run agents from the command line and pick the result up in the editor."
              image={gradientDusk.url}
            />
            <Feature
              wide
              title="Syncs with your repo"
              text="Branches, issues and reviews are detected automatically, so every task starts with the right context."
              image={gradientAurora.url}
            />
          </div>
        </section>

        <section className="inside-section" id="inside">
          <div className="wrap">
            <span className="mono-label">Inside Anyway</span>
            <h2>What the browser workspace actually does.</h2>
            <div className="inside-grid">
              <article>
                <small>01</small>
                <h3>Files stay in the tab</h3>
                <p>
                  Import up to eight files — 12,000 characters each, 32,000 in total. Everything
                  lives in this browser session, so export what you want to keep before you close
                  it.
                </p>
              </article>
              <article>
                <small>02</small>
                <h3>Review, then apply</h3>
                <p>
                  Every proposal returns a summary, a short plan and the complete replacement file.
                  The diff reaches your editor only when you accept it; rejecting keeps your
                  original content untouched.
                </p>
              </article>
              <article>
                <small>03</small>
                <h3>Your gateway, your model</h3>
                <p>
                  Proposals run through your Vercel project’s AI Gateway on gpt-5.3-codex. Without
                  gateway access the workspace explains exactly what is missing instead of failing
                  silently.
                </p>
              </article>
              <article>
                <small>04</small>
                <h3>Browser or desktop</h3>
                <p>
                  Install the browser workspace from Microsoft Edge, or try the unsigned Windows
                  x64 desktop preview from the download page.
                </p>
              </article>
            </div>
            <div className="inside-specs">
              <span>No shell execution</span>
              <span>Session-only storage</span>
              <span>Accept or reject every diff</span>
              <span>Windows PWA and desktop preview</span>
              <span>macOS and Linux planned</span>
            </div>
          </div>
        </section>

        <Recommender />

        <section className="context-section section wrap" id="teams">
          <h2>Use your context anywhere</h2>
          <p>
            No more copy-pasting into other tools. Connect the tools you already use and let them
            see what you’re working on.
          </p>
          <div className="context-chips">
            {[
              "Git",
              "Terminal",
              "Issue tracker",
              "Chat",
              "Docs",
              "Design files",
              "CI",
              "Deploys",
            ].map((item) => (
              <span key={item}>{item}</span>
            ))}
          </div>
        </section>

        <section className="status-section section wrap" id="status">
          <span className="mono-label">Status</span>
          <h2>What you can use today — and what’s next.</h2>
          <div className="status-grid">
            <article>
              <span className="status-badge">
                <Check aria-hidden="true" /> Available now
              </span>
              <ul>
                <li>Open, edit and export source files in the browser workspace</li>
                <li>Guided theme workflow: question, approved plan, proposed diff</li>
                <li>Accept or reject every proposal — rejection keeps the original file</li>
                <li>Install as a browser-managed app from Microsoft Edge on Windows</li>
                <li>Feature finder recommendations for your workflow</li>
              </ul>
            </article>
            <article>
              <span className="status-badge is-soon">
                <Clock aria-hidden="true" /> In development
              </span>
              <ul>
                <li>General coding agents that work across a whole project</li>
                <li>Background agents running in their own workspaces</li>
                <li>Repo sync for branches, issues and reviews</li>
                <li>Native shell, test execution and drafted pull requests</li>
                <li>Standalone installers for macOS and Linux</li>
              </ul>
            </article>
          </div>
        </section>

        <DownloadGuide />
        <Faq />

        <section className="closing-section">
          <h2>Take Anyway for a spin.</h2>
          <div>
            <a className="button button-light" href="#download">
              Download for free
            </a>
            <a className="button button-outline-light" href="mailto:hello@substrate.dev">
              Talk to us
            </a>
          </div>
          <p>Browser preview today · Windows install from Edge · macOS and Linux planned</p>
        </section>
      </main>
      <Footer />
      <PathChooser open={chooser} onClose={() => setChooser(false)} />
    </div>
  );
}

function HeroVisual({ noteStep }: { noteStep: number }) {
  const notes = [
    "Map the repository and trace the router.",
    "Draft a plan across 6 files.",
    "Run 18 checks, then attach the proof.",
  ];
  return (
    <div className="hero-visual">
      <div className="hero-art" style={{ backgroundImage: `url(${gradientCobalt.url})` }} />
      <div className="hero-slab" />
      <div className="app-window">
        <div className="window-dots">
          <i />
          <i />
          <i />
        </div>
        <h3>Router: rate limiting</h3>
        <span className="meta-pill">Today &nbsp; 3 agents</span>
        <div className="typed-notes">
          {notes.map((note, index) => (
            <p className={index === noteStep ? "is-typing" : ""} key={note}>
              {index < noteStep
                ? note
                : index === noteStep
                  ? note.slice(0, Math.max(8, note.length - 7))
                  : ""}
            </p>
          ))}
        </div>
        <div className="generate">✦ Generate review</div>
      </div>
      <div className="agent-call">
        <div style={{ backgroundImage: `url(${gradientEmber.url})` }}>
          <span>↖</span>
          <small>Agent 1 · Editing</small>
        </div>
        <div style={{ backgroundImage: `url(${gradientVerdant.url})` }}>
          <span>♧</span>
          <small>Agent 2 · Testing</small>
        </div>
        <footer>
          <i>▮▮</i>
          <i>◉</i>
          <i>✕</i>
        </footer>
      </div>
    </div>
  );
}

function Trust({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div>
      {icon}
      <p>
        <b>{title}</b> {text}
      </p>
    </div>
  );
}

function ProcessRow({
  eyebrow,
  title,
  text,
  image,
  items,
  reverse = false,
}: {
  eyebrow: string;
  title: string;
  text: string;
  image: string;
  items: string[];
  reverse?: boolean;
}) {
  return (
    <article className={reverse ? "process-row reverse" : "process-row"}>
      <div className="process-copy">
        <span>{eyebrow}</span>
        <h3>{title}</h3>
        <p>{text}</p>
      </div>
      <div className="process-visual" style={{ backgroundImage: `url(${image})` }}>
        <div className="mock-card">
          <small>{eyebrow}</small>
          {items.map((item, index) => (
            <div key={item}>
              <i className={`dot dot-${index}`} />
              {item}
            </div>
          ))}
        </div>
      </div>
    </article>
  );
}

function Principle({
  number,
  quote,
  image,
  symbol,
}: {
  number: string;
  quote: string;
  image: string;
  symbol: string;
}) {
  return (
    <article className="principle">
      <div>
        <p>“{quote}”</p>
        <small>Anyway principle {number}</small>
      </div>
      <div className="principle-art" style={{ backgroundImage: `url(${image})` }}>
        <span>{symbol}</span>
      </div>
    </article>
  );
}

function Feature({
  title,
  text,
  image,
  wide = false,
}: {
  title: string;
  text: string;
  image: string;
  wide?: boolean;
}) {
  return (
    <article
      className={`feature-card ${wide ? "wide" : ""}`}
      style={{ backgroundImage: `url(${image})` }}
    >
      <h3>{title}</h3>
      <p>{text}</p>
    </article>
  );
}

function Footer() {
  return (
    <footer className="footer">
      <div className="wrap">
        <nav className="footer-grid" aria-label="Footer">
          <div>
            <h4>Product</h4>
            <Link to="/app">AnywayEditor</Link>
            <a href="#agents">AnywayAgents</a>
            <a href="#download">Download</a>
          </div>
          <div>
            <h4>Explore</h4>
            <a href="#features">Features</a>
            <a href="#recommend">Feature finder</a>
            <a href="#teams">Teams</a>
          </div>
          <div>
            <h4>Resources</h4>
            <a href="#preview">App preview</a>
            <a href="#status">Availability</a>
            <a href="#faq">FAQ</a>
          </div>
        </nav>
        <div className="copyright">
          <span>© 2026 Anyway · Made by Substrate</span>
          <a href="#top" className="back-to-top">
            Back to top <ArrowRight aria-hidden="true" />
          </a>
        </div>
        <a className="wordmark" href="#top" aria-label="Anyway home">
          <Logo large />
        </a>
      </div>
    </footer>
  );
}
