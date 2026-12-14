import { useEffect, useId, useRef, useState } from "react";
import { Command, CornerDownLeft, Hash, ListTree } from "lucide-react";
import { api, type FileOutline } from "../bridge";
import { lineTarget, outlineExtension, rankCommands, type WorkspaceCommand } from "../workspace-commands";

export type PaletteMode = "commands" | "line" | "symbols";

export function WorkspacePalette({ mode, commands, documentText, filePath, onClose, onLine }: {
  mode: PaletteMode;
  commands: readonly WorkspaceCommand[];
  documentText: string;
  filePath?: string;
  onClose: () => void;
  onLine: (line: number, column: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState(0);
  const isLine = mode === "line";
  const isOutline = mode === "symbols";
  const [outlineState, setOutline] = useState<{ text: string; extension: string; value: FileOutline | null }>();
  const extension = filePath ? outlineExtension(filePath) : undefined;
  const outline = outlineState?.text === documentText && outlineState.extension === extension ? outlineState.value : undefined;
  useEffect(() => {
    if (!isOutline || !extension) return;
    let current = true;
    const resolve = (value: FileOutline | null) => { if (current) setOutline({ text: documentText, extension, value }); };
    void api.fs.outline(extension, documentText).then(resolve).catch(() => resolve(null));
    return () => { current = false; };
  }, [isOutline, extension, documentText]);
  const items = isOutline ? (outline?.symbols ?? []).map((symbol, i) => ({
    id: `symbol-${i}`, name: symbol.name, group: symbol.kind,
    shortcut: `Ln ${symbol.line}`, run: () => onLine(symbol.line, symbol.column),
  })) : commands;
  const results = isLine ? [] : rankCommands(items, query);
  const selected = Math.min(position, Math.max(0, results.length - 1));
  const target = isLine ? lineTarget(documentText, query) : null;
  const heading = isLine ? "Go to Line/Column" : isOutline ? "Go to Symbol in File" : "Command Palette";
  const searchLabel = isOutline ? "Search file symbols" : "Search commands";

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    input.current?.focus();
    return () => node?.close();
  }, []);

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [selected, query]);

  const finish = (action?: () => void) => {
    dialog.current?.close();
    onClose();
    action?.();
  };

  return (
    <dialog ref={dialog} className="quickopen workspace-palette" aria-label={heading}
      onClick={(event) => { if (event.target === dialog.current) finish(); }}
      onCancel={(event) => { event.preventDefault(); finish(); }}>
      <div className="quick-input">
        {isLine ? <Hash size={15} aria-hidden="true" /> : isOutline ? <ListTree size={15} aria-hidden="true" /> : <Command size={15} aria-hidden="true" />}
        <input ref={input} value={query} maxLength={isLine ? 17 : 120}
          aria-label={isLine ? "Line or line:column" : searchLabel}
          placeholder={isLine ? "Line or line:column (e.g. 24:8)" : searchLabel + "…"}
          role={isLine ? undefined : "combobox"}
          aria-controls={isLine ? undefined : id}
          aria-autocomplete={isLine ? undefined : "list"}
          aria-expanded={isLine ? undefined : true}
          aria-activedescendant={results[selected] ? `${id}-${results[selected].id}` : undefined}
          onChange={(event) => { setQuery(event.target.value); setPosition(0); }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter") {
              event.preventDefault();
              if (isLine && target) finish(() => onLine(target.line, target.column));
              else if (results[selected]) finish(results[selected].run);
            } else if (results.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
              event.preventDefault();
              setPosition((selected + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
            }
          }} />
        <button type="button" className="palette-dismiss" aria-label="Close palette" onClick={() => finish()}>Esc</button>
      </div>
      {isLine ? (
        <div className="palette-footer" aria-live="polite">
          <span>{target ? `Line ${target.line}, column ${target.column}` : query.trim() ? "Enter a line and column in this file." : "Jump within the current file."}</span>
          <button type="button" className="palette-jump" disabled={!target}
            onClick={() => target && finish(() => onLine(target.line, target.column))}>
            <CornerDownLeft size={12} aria-hidden="true" /> Go
          </button>
        </div>
      ) : (
        <div className="quick-list" role="listbox" aria-label={isOutline ? "Matching file symbols" : "Matching commands"} ref={list} id={id}>
          {results.map((command, index) => (
            <button type="button" role="option" key={command.id} id={`${id}-${command.id}`} tabIndex={-1}
              aria-selected={index === selected} className={`quick-row${index === selected ? " is-active" : ""}`}
              onMouseDown={(event) => event.preventDefault()} onMouseMove={() => setPosition(index)}
              onClick={() => finish(command.run)}>
              <span className="quick-dir">{command.group}</span>
              <span className="quick-name">{command.name}</span>
              {command.shortcut && <kbd>{command.shortcut}</kbd>}
            </button>
          ))}
          {isOutline && outline?.limited && <div className="quick-empty" role="status">Showing the first 250 entries in this file.</div>}
          {!results.length && <div className="quick-empty" role="status">{!isOutline ? "No matching commands."
            : outline === undefined ? "Reading the current file…"
            : !outline ? "Outline unavailable for this file."
            : query ? "No matching symbols." : "No named symbols found in this file."}</div>}
        </div>
      )}
    </dialog>
  );
}
