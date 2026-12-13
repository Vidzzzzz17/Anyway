import { useEffect, useRef } from "react";
import { ArrowUpRight, Search, X } from "lucide-react";
import type { NavigationKind, SymbolLocation, SymbolLookup } from "../bridge";

export type SymbolPanel =
  | { kind: NavigationKind; symbol: string; state: "loading" }
  | { kind: NavigationKind; symbol: string; state: "error"; message: string }
  | { kind: NavigationKind; symbol: string; state: "ready"; results: SymbolLookup };

export function SymbolNavigation({
  panel,
  onClose,
  onChoose,
  onSwitch,
}: {
  panel: SymbolPanel;
  onClose: () => void;
  onChoose: (location: SymbolLocation) => void;
  onSwitch: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [panel.symbol]);
  const definitions = panel.kind === "definition";
  const results = panel.state === "ready" ? panel.results : null;
  const matches = results ? (definitions ? results.definitions : results.references) : [];

  return (
    <section className="symbol-navigation" aria-labelledby="symbol-navigation-title" onKeyDown={(event) => {
      if (event.key === "Escape") { event.stopPropagation(); onClose(); }
    }}>
      <header className="symbol-navigation-header">
        <Search size={15} aria-hidden="true" />
        <h2 id="symbol-navigation-title" tabIndex={-1} ref={heading}>
          {definitions ? "Possible definitions" : "Search references"}
        </h2>
        <button type="button" className="icon-button" aria-label="Close code navigation" onClick={onClose}>
          <X size={15} />
        </button>
      </header>
      <p className="symbol-navigation-summary">
        <strong>{panel.symbol}</strong>
        {results ? <span>{results.filesScanned} files scanned{results.limited ? " · Partial results" : ""}</span> : null}
      </p>
      <p className="symbol-navigation-note">Matches by name in JavaScript and TypeScript, not by resolved symbol.</p>
      {panel.state === "loading" ? <p role="status">Searching the open project…</p> : null}
      {panel.state === "error" ? <p role="status">{panel.message}</p> : null}
      {results && !matches.length ? (
        <p role="status">{definitions ? "No possible definitions found." : "No reference matches found."}</p>
      ) : null}
      {matches.length ? (
        <ul className="symbol-navigation-results" aria-label={definitions ? "Possible definitions" : "Reference matches"}>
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
      {results ? (
        <button className="ghost-button" type="button" onClick={onSwitch}>
          {definitions ? "Show reference matches" : "Show possible definitions"}
        </button>
      ) : null}
    </section>
  );
}
