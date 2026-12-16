import { Link, useRouterState } from "@tanstack/react-router";
import { ArrowRight, Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
const links = [
  { to: "/product", label: "Product" },
  { to: "/features", label: "Features" },
  { to: "/learn", label: "Learn" },
  { to: "/changelog", label: "Changelog" },
] as const;
export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => setOpen(false), [path]);
  return (
    <header className="site-nav">
      <Link className="announcement" to="/product">
        Anyway · Review before you apply <ArrowRight />
      </Link>
      <div className="nav-inner">
        <Link to="/" aria-label="Anyway home">
          <BrandMark />
        </Link>
        <nav className="desktop-nav" aria-label="Main navigation">
          {links.map((l) => (
            <Link key={l.to} to={l.to} activeProps={{ "aria-current": "page" }}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="nav-actions">
          <Button asChild variant="ghost" className="desktop-only">
            <Link to="/app">Open editor</Link>
          </Button>
          <Button asChild className="site-download-button">
            <Link to="/download">Download</Link>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="site-menu-toggle"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </Button>
        </div>
      </div>
      {open && (
        <nav className="website-mobile-menu" aria-label="Mobile navigation">
          {links.map((l) => (
            <Link key={l.to} to={l.to}>
              {l.label}
            </Link>
          ))}
          <Link to="/recommend">Feature finder</Link>
          <Link to="/faq">FAQ</Link>
          <Link to="/app">Open editor</Link>
        </nav>
      )}
    </header>
  );
}
export function SiteFooter() {
  return (
    <footer className="footer">
      <div className="wrap">
        <nav className="footer-grid" aria-label="Footer">
          <div>
            <h4>Product</h4>
            <Link to="/product">Overview</Link>
            <Link to="/app">AnywayEditor</Link>
            <Link to="/download">Download</Link>
          </div>
          <div>
            <h4>Explore</h4>
            <Link to="/features">Features</Link>
            <Link to="/recommend">Feature finder</Link>
            <Link to="/teams">Teams</Link>
          </div>
          <div>
            <h4>Resources</h4>
            <Link to="/docs">Documentation</Link>
            <Link to="/download">System requirements</Link>
            <Link to="/faq">FAQ</Link>
            <Link to="/known-issues">Known issues</Link>
            <Link to="/about">About Anyway</Link>
          </div>
        </nav>
        <div className="copyright">
          <span>© 2026 Anyway · Made by Substrate</span>
          <Link to="/">
            Home <ArrowRight size={16} />
          </Link>
        </div>
        <Link className="wordmark" to="/" aria-label="Anyway home">
          <BrandMark large />
        </Link>
      </div>
    </footer>
  );
}
