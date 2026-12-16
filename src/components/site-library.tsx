import { Link } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { PageIntro, pageHead } from "@/components/website-pages";
import { sitePages } from "@/lib/site-library";

type Page = (typeof sitePages)[number];
type Slug = Page["slug"];
const groups = ["Product", "Learn", "Release"] as const;
const toPage = (slug: Slug): `/${Slug}` => `/${slug}`;
const bySlug = (slug: Slug) => sitePages.find((page) => page.slug === slug)!;
const release = "https://github.com/vidit5791/Anyway-/releases/tag/windows-preview-0.1.2";
const repo = "https://github.com/vidit5791/Anyway-";
const shortcuts = [
  ["Ctrl+J", "Open terminal", "Windows preview"],
  ["Tab", "Accept visible completion", "Windows preview"],
  ["Ctrl+K", "Request a focused edit", "Private test build"],
  ["F12", "Jump to a possible definition", "Private test build"],
  ["F2", "Preview a supported rename", "Private test build"],
  ["Ctrl+Shift+P", "Open command palette", "Private test build"],
  ["Ctrl+Shift+O", "Open current-file outline", "Private test build"],
  ["Ctrl+Shift+F", "Search project files", "Private test build"],
  ["Ctrl+G", "Go to a line", "Private test build"],
  ["Alt+Z", "Toggle word wrap", "Private test build"],
  ["Alt+Left / Alt+Right", "Navigate jump history", "Private test build"],
] as const;

export function detailHead(slug: Slug) {
  const page = bySlug(slug);
  return pageHead(page.title, page.intro);
}

function ShortcutReference() {
  const [query, setQuery] = useState("");
  const results = shortcuts.filter((row) =>
    row.join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <section aria-labelledby="key-title" className="library-extra">
      <h2 id="key-title">Windows shortcut reference</h2>
      <label htmlFor="key-filter">Find a shortcut</label>
      <input
        type="search"
        id="key-filter"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Try search or Ctrl+K"
      />
      <p className="library-result" role="status">
        {results.length} shortcuts
      </p>
      <ul className="key-list">
        {results.map(([keys, action, build]) => (
          <li key={keys}>
            <kbd>{keys}</kbd>
            <span>{action}</span>
            <small>{build}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function LibraryIndex({ learn = false }: { learn?: boolean }) {
  const [query, setQuery] = useState("");
  const visibleGroups = learn ? (["Learn"] as const) : groups;
  const filtered = sitePages.filter(
    (page) =>
      (!learn || page.group === "Learn") &&
      [page.title, page.intro, ...page.body]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <PageIntro
        label={learn ? "Anyway guides" : "Explore Anyway"}
        title={learn ? "Learn Anyway" : "Features and guides"}
        text={
          learn
            ? "Start with an edit, learn the shortcuts, and take your project from local files to the web."
            : "Explore the editor, learn a workflow, or see exactly what’s available in each build."
        }
      />
      <div className="wrap library-index">
        <label htmlFor="library-filter">Find a page</label>
        <input
          type="search"
          id="library-filter"
          placeholder="Try debugging, Git, or offline"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <p className="library-result" role="status">
          {filtered.length} {filtered.length === 1 ? "page" : "pages"}
        </p>
        {visibleGroups.map((group) => {
          const pages = filtered.filter((page) => page.group === group);
          return (
            pages.length > 0 && (
              <section key={group} aria-label={group}>
                <h2>{group === "Release" ? "Releases and project" : group}</h2>
                <ul className="library-grid">
                  {pages.map((page) => (
                    <li key={page.slug}>
                      <Link to={toPage(page.slug)}>
                        <span>
                          <strong>{page.title}</strong>
                          <small>{page.intro}</small>
                        </span>
                        <ArrowUpRight aria-hidden="true" size={17} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )
          );
        })}
        {learn && (
          <Link to="/features" className="library-back">
            Browse all pages <ArrowRight size={16} />
          </Link>
        )}
      </div>
    </>
  );
}

export function DetailPage({ slug }: { slug: Slug }) {
  const page = bySlug(slug);
  return (
    <>
      <SiteHeader />
      <main className="website-page">
        <PageIntro
          label={page.group === "Release" ? "Releases and project" : page.group}
          title={page.title}
          text={page.intro}
        />
        <div className="wrap library-detail">
          <article className="library-article">
            {page.body.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
            {slug === "shortcuts" && <ShortcutReference />}
            {(slug === "changelog" || slug === "trust") && (
              <a className="library-back" href={release}>
                Public Windows release notes <ArrowUpRight size={16} />
              </a>
            )}
            {(slug === "about" || slug === "known-issues") && (
              <a className="library-back" href={repo}>
                Source on GitHub <ArrowUpRight size={16} />
              </a>
            )}
            {(slug === "editor" ||
              slug === "agent" ||
              slug === "quickstart" ||
              slug === "examples") && (
              <Link className="button button-dark" to="/app">
                Open the editor <ArrowRight size={16} />
              </Link>
            )}
            {slug === "compare" && (
              <Link className="button button-dark" to="/download">
                See Windows download <ArrowRight size={16} />
              </Link>
            )}
          </article>
          <aside className="library-related" aria-label="Related pages">
            <h2>Keep exploring</h2>
            <ul>
              {page.related.map((item) => (
                <li key={item}>
                  <Link to={toPage(item)}>
                    {bySlug(item).title}
                    <ArrowRight size={15} />
                  </Link>
                </li>
              ))}
            </ul>
            <Link className="library-back" to="/features">
              All pages
            </Link>
          </aside>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
