import { useEffect, useMemo, useRef, useState } from "react";
import { FileText, Search } from "lucide-react";

type Props = {
  open: boolean;
  files: string[];
  root: string | null;
  onSelect: (path: string) => void;
  onClose: () => void;
};

export function QuickOpen({ open, files, root, onSelect, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const relative = (filePath: string) => (root && filePath.startsWith(root) ? filePath.slice(root.length + 1) : filePath);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const candidates = needle
      ? files.filter((file) => relative(file).toLowerCase().includes(needle))
      : files;
    return candidates.slice(0, 100);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files, query, root]);

  useEffect(() => {
    setIndex(0);
  }, [query]);

  useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>(".quick-row.is-active");
    active?.scrollIntoView({ block: "nearest" });
  }, [index]);

  if (!open) return null;

  const pick = (filePath: string) => {
    onSelect(filePath);
    onClose();
  };

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="quickopen" onMouseDown={(event) => event.stopPropagation()}>
        <div className="quick-input">
          <Search size={15} />
          <input
            ref={inputRef}
            value={query}
            placeholder="Search files by name"
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") onClose();
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setIndex((prev) => Math.min(prev + 1, matches.length - 1));
              }
              if (event.key === "ArrowUp") {
                event.preventDefault();
                setIndex((prev) => Math.max(prev - 1, 0));
              }
              if (event.key === "Enter" && matches[index]) pick(matches[index]);
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="quick-list" ref={listRef}>
          {matches.length === 0 ? (
            <div className="quick-empty">{files.length === 0 ? "Open a folder to search its files." : "No matching files."}</div>
          ) : (
            matches.map((file, row) => {
              const rel = relative(file);
              const name = rel.split(/[\\/]/).pop() ?? rel;
              const dir = rel.slice(0, Math.max(0, rel.length - name.length)).replace(/[\\/]$/, "");
              return (
                <button
                  type="button"
                  key={file}
                  className={`quick-row${row === index ? " is-active" : ""}`}
                  onMouseMove={() => setIndex(row)}
                  onClick={() => pick(file)}
                >
                  <FileText size={14} />
                  <span className="quick-name">{name}</span>
                  {dir ? <span className="quick-dir">{dir}</span> : null}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
