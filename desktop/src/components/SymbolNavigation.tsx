import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Search, X } from "lucide-react";
import type { NavigationKind, SymbolLocation, SymbolLookup } from "../bridge";
import { isIdentifier } from "../symbol-target";

export type SymbolPanel =
  | { kind: NavigationKind; symbol: string; state: "loading" }
  | { kind: NavigationKind; symbol: string; state: "error"; message: string }
  | { kind: NavigationKind; symbol: string; state: "ready"; results: SymbolLookup };

function RenamePreview({ symbol, results, onChoose, onReview }: {
  symbol: string; results: SymbolLookup; onChoose: (location: SymbolLocation) => void;
  onReview: (name: string) => void;
}) {
  const [value, setValue] = useState("");
  const locations = results.renameLocations;
  const newName = value.trim();
  const canPreview = isIdentifier(newName) && newName !== symbol;
  if (!locations.length) return <p role="status">{results.renameReason}</p>;
  return (
    <>
      <label className="symbol-rename-field">
        New identifier to preview
        <input type="text" placeholder={symbol} maxLength={100} spellCheck={false}
          value={value} onChange={(event) => setValue(event.target.value)} />
      </label>
      {newName && !canPreview ? <p role="status">Enter a different identifier.</p> : null}
      <p className="symbol-navigation-note">{locations.length} locations in {new Set(locations.map((location) => location.relative)).size} files in this preview.</p>
      <button type="button" className="ghost-button" disabled={!canPreview || results.limited || !results.renameAnchor}
        onClick={() => onReview(newName)}>Review rename</button>
      {results.limited ? <p role="status">Partial coverage. No rename can be applied.</p> : null}
      <ul className="symbol-navigation-results" aria-label="Rename preview locations">
        {locations.map((location) => (
          <li key={location.path + ":" + location.line + ":" + location.column}>
            <button type="button" onClick={() => onChoose(location)}>
              <span className="symbol-navigation-result-file">
                <span>{location.relative}:{location.line}:{location.column}</span>
                <ArrowUpRight size={13} aria-hidden="true" />
              </span>
              <code>{location.text}</code>
              {canPreview ? <code className="symbol-rename-change">
                {location.spelling} → {(location.prefix ?? "") + newName + (location.suffix ?? "")}
              </code> : null}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

export function SymbolNavigation({
  panel, onClose, onChoose, onSwitch, onRenameReview,
}: {
  panel: SymbolPanel;
  onClose: () => void;
  onChoose: (location: SymbolLocation) => void;
  onSwitch: () => void;
  onRenameReview: (name: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [panel.kind, panel.symbol]);
  const definitions = panel.kind === "definition";
  const rename = panel.kind === "rename";
  const results = panel.state === "ready" ? panel.results : null;
  const compiler = results?.mode === "compiler";
  const matches = !rename && results ? (definitions ? results.definitions : results.references) : [];
  const title = rename ? "Rename preview" : definitions
    ? compiler ? "Definitions" : "Possible definitions"
    : compiler ? "References" : "Search references";

  return (
    <section className="symbol-navigation" aria-labelledby="symbol-navigation-title" onKeyDown={(event) => {
      if (event.key === "Escape") { event.stopPropagation(); onClose(); }
    }}>
      <header className="symbol-navigation-header">
        <Search size={15} aria-hidden="true" />
        <h2 id="symbol-navigation-title" tabIndex={-1} ref={heading}>{title}</h2>
        <button type="button" className="icon-button" aria-label="Close code navigation" onClick={onClose}>
          <X size={15} />
        </button>
      </header>
      <p className="symbol-navigation-summary">
        <strong>{panel.symbol}</strong>
        {results ? <span>{results.filesScanned} files scanned{results.limited ? " · Partial results" : ""}</span> : null}
      </p>
      {rename ? <p className="symbol-navigation-note">Workspace only. Files change only after diff review and Accept.</p> : results ? (
        <p className="symbol-navigation-note">{compiler
          ? "TypeScript binding in local workspace files. Packages and configured aliases aren’t loaded."
          : "No local binding found. These are name matches, not resolved references."}</p>
      ) : null}
      {panel.state === "loading" ? <p role="status">Reading the open project…</p> : null}
      {panel.state === "error" ? <p role="status">{panel.message}</p> : null}
      {rename && results ? <RenamePreview key={panel.symbol} symbol={panel.symbol} results={results} onChoose={onChoose} onReview={onRenameReview} /> : null}
      {results && !rename && !matches.length ? (
        <p role="status">{definitions ? "No definitions found." : "No references found."}</p>
      ) : null}
      {matches.length ? (
        <ul className="symbol-navigation-results" aria-label={title}>
          {matches.map((match) => (
            <li key={match.path + ":" + match.line + ":" + match.column}>
              <button type="button" onClick={() => onChoose(match)}>
                <span className="symbol-navigation-result-file">
                  <span>{match.relative}:{match.line}:{match.column}</span>
                  <ArrowUpRight size={13} aria-hidden="true" />
                </span>
                <code>{match.text}</code>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {results && !rename ? (
        <button className="ghost-button" type="button" onClick={onSwitch}>
          {definitions ? compiler ? "Show references" : "Show reference matches"
            : compiler ? "Show definitions" : "Show possible definitions"}
        </button>
      ) : null}
    </section>
  );
}
