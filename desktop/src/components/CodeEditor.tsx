import { api, type FocusedEdit } from "../bridge";
import { lintGutter, lintKeymap, linter, openLintPanel } from "@codemirror/lint";
import { useEffect, useRef, useState } from "react";
import { basicSetup, EditorView } from "codemirror";
import { Compartment, EditorState, Prec, StateEffect, StateField, Transaction, type Text } from "@codemirror/state";
import { syntaxTree } from "@codemirror/language";
import { Decoration, keymap, ViewPlugin, WidgetType, type ViewUpdate } from "@codemirror/view";
import { ArrowUpRight, ListChecks, Pencil, Search, Sparkles, X } from "lucide-react";
import type { NavigationKind, SymbolPosition } from "../bridge";
import { identifierRangeAt, supportsSymbols } from "../symbol-target";
import { highlightExtension, languageFor } from "../editor-theme";
import { localIdentifierTail } from "../local-identifier-tab";
import { projectImportTail } from "../project-tab";
import { TabCompletionQueue, type TabContext } from "../tab-completion";

type ProjectFiles = { root: string; paths: readonly string[] };

type Props = {
  filePath: string;
  value: string;
  readOnly?: boolean;
  jump?: { line: number; column: number; symbol: string; id: number };
  focusRequest?: number;
  revealLine?: { line: number; column: number; match?: string };
  onStaleSearch?: () => void;
  wordWrap?: boolean;
  onStaleNavigation?: () => void;
  onNavigation?: (kind: NavigationKind, target: SymbolPosition | null) => void;
  onChange?: (value: string) => void;
  onCursor?: (line: number, column: number) => void;
  onInlineEdit?: (request: string, selection: FocusedEdit) => void;
  projectFiles?: ProjectFiles;
  onComplete?: (context: TabContext, signal: AbortSignal) => Promise<string>;
};

type Suggestion = { pos: number; text: string; source: "project" | "symbol" | "model" } | null;
type EditorSnapshot = TabContext & { doc: Text; pos: number; source: "project" | "symbol" | "model"; project?: ProjectFiles };

const setSuggestion = StateEffect.define<Suggestion>();

class GhostText extends WidgetType {
  constructor(readonly text: string, readonly source: "project" | "symbol" | "model") {
    super();
  }
  eq(other: GhostText) {
    return other.text === this.text && other.source === this.source;
  }
  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-ghost";
    span.textContent = this.text;
    span.dataset.source = this.source;
    if (this.source === "project") span.title = "Workspace file suggestion (local)";
    if (this.source === "symbol") span.title = "Identifier from this file (local)";
    return span;
  }
}

const suggestionField = StateField.define<Suggestion>({
  create: () => null,
  update(value, tr) {
    if (tr.docChanged || tr.selection) return null;
    for (const effect of tr.effects) if (effect.is(setSuggestion)) return effect.value;
    return value;
  },
  provide: (field) =>
    EditorView.decorations.from(field, (value) =>
      value
        ? Decoration.set([Decoration.widget({ widget: new GhostText(value.text, value.source), side: 1 }).range(value.pos)])
        : Decoration.none,
    ),
});

function currentIdentifier(view: EditorView) {
  const range = view.state.selection.main;
  if (range.to - range.from > 120) return null;
  const line = view.state.doc.lineAt(range.from);
  if (range.to > line.to) return null;
  const match = identifierRangeAt(line.text, range.from - line.from,
    range.empty ? undefined : view.state.sliceDoc(range.from, range.to));
  return match ? { symbol: match.symbol, line: line.number, column: match.column + 1 } : null;
}

export function CodeEditor({ filePath, value, readOnly = false, jump, focusRequest, revealLine, wordWrap = false, onStaleSearch, onNavigation, onStaleNavigation, onChange, onCursor, onInlineEdit, onComplete, projectFiles }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const wrapConfig = useRef(new Compartment()).current;
  const initialWrap = useRef(wordWrap);
  initialWrap.current = wordWrap;
  const valueRef = useRef(value);
  const projectFilesRef = useRef(projectFiles);
  projectFilesRef.current = projectFiles;
  const callbacks = useRef({ onChange, onCursor, onInlineEdit, onComplete, onNavigation, onStaleNavigation, onStaleSearch });
  callbacks.current = { onChange, onCursor, onInlineEdit, onComplete, onNavigation, onStaleNavigation, onStaleSearch };
  valueRef.current = value;
  const [prompt, setPrompt] = useState<string | null>(null);
  const selectionRef = useRef<FocusedEdit | null>(null);
  const promptInput = useRef<HTMLInputElement>(null);
  const canNavigate = !readOnly && !!onNavigation && supportsSymbols(filePath);
  const syntaxExtension = filePath.split(/[\\/]/).at(-1)?.match(/\.([cm]?[jt]s|[jt]sx)$/i)?.[1].toLowerCase();
  const canCheckSyntax = !readOnly && !!syntaxExtension;

  function lookup(view: EditorView, kind: NavigationKind) {
    if (readOnly || !callbacks.current.onNavigation || !supportsSymbols(filePath)) return false;
    callbacks.current.onNavigation(kind, currentIdentifier(view));
    return true;
  }

  useEffect(() => {
    if (prompt !== null) requestAnimationFrame(() => promptInput.current?.focus());
  }, [prompt]);

  useEffect(() => {
    if (!host.current) return;
    const language = new Compartment();
    const completionPlugin = ViewPlugin.fromClass(
      class {
        private readonly queue: TabCompletionQueue<EditorSnapshot>;

        constructor(readonly view: EditorView) {
          this.queue = new TabCompletionQueue<EditorSnapshot>(
            (context, signal) => callbacks.current.onComplete?.(context, signal) ?? Promise.resolve(""),
            (context, text) => {
              const selection = view.state.selection.main;
              if (!view.hasFocus || view.state.doc !== context.doc || !selection.empty || selection.head !== context.pos ||
                  (context.project && context.project !== projectFilesRef.current)) return;
              view.dispatch({ effects: setSuggestion.of({ pos: context.pos, text, source: context.source }) });
            },
          );
        }

        update(update: ViewUpdate) {
          if (update.focusChanged && !this.view.hasFocus) {
            this.queue.cancel();
            if (this.view.state.field(suggestionField, false)) {
              queueMicrotask(() => {
                if (this.view.dom.isConnected && !this.view.hasFocus) this.dismiss();
              });
            }
            return;
          }
          if (update.docChanged || update.selectionSet) this.schedule();
        }

        destroy() {
          this.queue.cancel();
        }

        dismiss() {
          this.queue.cancel();
          if (!this.view.state.field(suggestionField, false)) return false;
          this.view.dispatch({ effects: setSuggestion.of(null) });
          return true;
        }

        schedule() {
          const { state } = this.view;
          const selection = state.selection.main;
          const pos = selection.head;
          if (!this.view.hasFocus || !selection.empty) {
            this.queue.cancel();
            return;
          }
          const line = state.doc.lineAt(pos);
          const project = projectFilesRef.current;
          if (project && pos - line.from < 500) {
            const before = state.sliceDoc(line.from, pos);
            const after = state.sliceDoc(pos, Math.min(line.to, pos + 1));
            const closedImport = before.match(/^(.*)(['"])[; ]*$/);
            const tail = closedImport
              ? (projectImportTail(project.root, filePath, project.paths, closedImport[1], closedImport[2]) === "" ? "" : null)
              : projectImportTail(project.root, filePath, project.paths, before, after);
            if (tail !== null) {
              const tree = syntaxTree(state);
              let token = tree.resolveInner(line.from + before.search(/\S/), 1);
              let suitable = tree.length >= pos;
              while (token) {
                if (/Comment|TemplateString|String/.test(token.name)) suitable = false;
                if (!token.parent) break;
                token = token.parent;
              }
              if (suitable) {
                this.queue.schedule({ doc: state.doc, pos, prefix: "", suffix: "", source: "project", project }, tail);
                return;
              }
            }
          }
          if (supportsSymbols(filePath)) {
            const tail = localIdentifierTail(syntaxTree(state), state.doc.length,
              (from, to) => state.sliceDoc(from, to), line.from, pos);
            if (tail !== null) {
              this.queue.schedule({ doc: state.doc, pos, prefix: "", suffix: "", source: "symbol" }, tail);
              return;
            }
          }
          if (pos !== line.to) {
            this.queue.cancel();
            return;
          }
          const prefix = state.sliceDoc(Math.max(0, pos - 1_200), pos);
          if (!prefix.trim()) {
            this.queue.cancel();
            return;
          }
          const suffix = state.sliceDoc(pos, Math.min(state.doc.length, pos + 400));
          this.queue.schedule({ doc: state.doc, pos, prefix, suffix, source: "model" });
        }
      },
    );
    const state = EditorState.create({
      doc: valueRef.current,
      extensions: [
        basicSetup,
        wrapConfig.of(initialWrap.current ? EditorView.lineWrapping : []),
        highlightExtension(),
        language.of(languageFor(filePath)),
        ...(canCheckSyntax && syntaxExtension ? [
          lintGutter(),
          keymap.of(lintKeymap),
          linter(async (view) => {
            const doc = view.state.doc;
            if (doc.length > 160 * 1024) return [];
            try {
              const problems = await api.fs.syntax(syntaxExtension, doc.toString());
              return (problems ?? []).map(({ from, to, message, code }) => ({
                from, to, severity: "error" as const, message, source: `Syntax TS${code}`,
              }));
            } catch {
              return [];
            }
          }, { delay: 650 }),
        ] : []),
        EditorState.readOnly.of(readOnly),
        Prec.highest(
          keymap.of([
            { key: "F12", run: (view) => lookup(view, "definition") },
            { key: "Shift-F12", run: (view) => lookup(view, "reference") },
            { key: "F2", run: (view) => lookup(view, "rename") },
            {
              key: "Mod-k",
              run: (view) => {
                const range = view.state.selection.main;
                if (view.state.selection.ranges.length !== 1) return false;
                selectionRef.current = { filePath, from: range.from, to: range.to, document: view.state.doc.toString() };
                setPrompt("");
                return true;
              },
            },
            {
              key: "Escape",
              run: (view) => view.plugin(completionPlugin)?.dismiss() ?? false,
            },
            {
              key: "Tab",
              run: (view) => {
                const suggestion = view.state.field(suggestionField, false);
                if (!suggestion) return false;
                view.dispatch({
                  changes: { from: suggestion.pos, insert: suggestion.text },
                  selection: { anchor: suggestion.pos + suggestion.text.length },
                  effects: setSuggestion.of(null),
                });
                return true;
              },
            },
          ]),
        ),
        suggestionField,
        ...(readOnly ? [] : [completionPlugin]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !update.transactions.some((transaction) => transaction.annotation(Transaction.userEvent) === "anyway.sync")) {
            const next = update.state.doc.toString();
            valueRef.current = next;
            callbacks.current.onChange?.(next);
          }
          if (update.selectionSet || update.docChanged) {
            const pos = update.state.selection.main.head;
            const line = update.state.doc.lineAt(pos);
            callbacks.current.onCursor?.(line.number, pos - line.from + 1);
          }
        }),
      ],
    });
    const view = new EditorView({ state, parent: host.current });
    viewRef.current = view;
    callbacks.current.onCursor?.(1, 1);
    view.focus();
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // The parent remounts this component per file (key={path}), so the view is created once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filePath, readOnly]);

  useEffect(() => {
    const view = viewRef.current;
    if (view?.state.field(suggestionField, false)?.source === "project") {
      view.dispatch({ effects: setSuggestion.of(null) });
    }
  }, [projectFiles]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    const next = view.state.toText(value);
    if (next.toString() === current) return;
    view.dispatch({
      changes: { from: 0, to: current.length, insert: next },
      selection: { anchor: Math.min(view.state.selection.main.head, next.length) },
      annotations: Transaction.userEvent.of("anyway.sync"),
    });
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !jump) return;
    const line = view.state.doc.line(Math.max(1, Math.min(jump.line, view.state.doc.lines)));
    const from = Math.min(line.to, line.from + Math.max(0, jump.column - 1));
    const to = from + jump.symbol.length;
    view.focus();
    if (to > line.to || view.state.sliceDoc(from, to) !== jump.symbol) {
      callbacks.current.onStaleNavigation?.();
      return;
    }
    view.dispatch({
      selection: { anchor: from, head: to },
      effects: EditorView.scrollIntoView(from, { y: "center" }),
    });
  }, [jump]);

  useEffect(() => {
    if (focusRequest) viewRef.current?.focus();
  }, [focusRequest]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: wrapConfig.reconfigure(wordWrap ? EditorView.lineWrapping : []) });
  }, [wordWrap, wrapConfig]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !revealLine) return;
    const line = view.state.doc.line(Math.min(revealLine.line, view.state.doc.lines));
    const offset = Math.min(line.to, line.from + revealLine.column - 1);
    view.focus();
    const end = offset + (revealLine.match?.length ?? 0);
    if (revealLine.match && (revealLine.line > view.state.doc.lines || end > line.to ||
        view.state.sliceDoc(offset, end) !== revealLine.match)) {
      callbacks.current.onStaleSearch?.();
      return;
    }
    view.dispatch({ selection: { anchor: end, head: offset }, effects: EditorView.scrollIntoView(offset, { y: "center" }) });
  }, [revealLine]);

  const submitInline = () => {
    if (prompt === null) return;
    const text = prompt.trim();
    if (!text) return;
    if (selectionRef.current) callbacks.current.onInlineEdit?.(text, selectionRef.current);
    setPrompt(null);
  };

  return (
    <div className="editor-host" ref={host}>
      {canNavigate ? (
        <div className="symbol-toolbar" aria-label="Code navigation">
          {canCheckSyntax ? (
            <button type="button" className="icon-button" title="Current file syntax problems (F8: next problem)"
              aria-label="Show syntax problems" onClick={() => viewRef.current && openLintPanel(viewRef.current)}>
              <ListChecks size={14} aria-hidden="true" />
            </button>
          ) : null}
          <button type="button" className="icon-button" title="Go to definition (F12)"
            aria-label="Go to definition" onClick={() => viewRef.current && lookup(viewRef.current, "definition")}>
            <ArrowUpRight size={14} aria-hidden="true" />
          </button>
          <button type="button" className="icon-button" title="Search references (Shift+F12)"
            aria-label="Search references" onClick={() => viewRef.current && lookup(viewRef.current, "reference")}>
            <Search size={14} aria-hidden="true" />
          </button>
          <button type="button" className="icon-button" title="Preview rename (F2)"
            aria-label="Preview rename" onClick={() => viewRef.current && lookup(viewRef.current, "rename")}>
            <Pencil size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}
      {prompt !== null ? (
        <div className="inline-edit">
          <Sparkles size={14} />
          <input
            ref={promptInput}
            value={prompt}
            placeholder={selectionRef.current && selectionRef.current.from !== selectionRef.current.to ? "Edit selected code only…" : "Edit this file only…"}
            onChange={(event) => setPrompt(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") submitInline();
              if (event.key === "Escape") setPrompt(null);
            }}
          />
          <button type="button" className="inline-edit-run" onClick={submitInline} disabled={!prompt.trim()}>
            Generate
          </button>
          <button type="button" className="inline-edit-close" title="Close" onClick={() => setPrompt(null)}>
            <X size={13} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
