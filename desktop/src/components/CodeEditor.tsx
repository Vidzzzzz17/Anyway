import type { FocusedEdit } from "../bridge";
import { useEffect, useRef, useState } from "react";
import { basicSetup, EditorView } from "codemirror";
import { Compartment, EditorState, Prec, StateEffect, StateField, Transaction, type Text } from "@codemirror/state";
import { Decoration, keymap, ViewPlugin, WidgetType, type ViewUpdate } from "@codemirror/view";
import { Sparkles, X } from "lucide-react";
import { highlightExtension, languageFor } from "../editor-theme";
import { TabCompletionQueue, type TabContext } from "../tab-completion";

type Props = {
  filePath: string;
  value: string;
  readOnly?: boolean;
  onChange?: (value: string) => void;
  onCursor?: (line: number, column: number) => void;
  onInlineEdit?: (request: string, selection: FocusedEdit) => void;
  onComplete?: (context: TabContext, signal: AbortSignal) => Promise<string>;
};

type Suggestion = { pos: number; text: string } | null;
type EditorSnapshot = TabContext & { doc: Text; pos: number };

const setSuggestion = StateEffect.define<Suggestion>();

class GhostText extends WidgetType {
  constructor(readonly text: string) {
    super();
  }
  eq(other: GhostText) {
    return other.text === this.text;
  }
  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-ghost";
    span.textContent = this.text;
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
        ? Decoration.set([Decoration.widget({ widget: new GhostText(value.text), side: 1 }).range(value.pos)])
        : Decoration.none,
    ),
});

export function CodeEditor({ filePath, value, readOnly = false, onChange, onCursor, onInlineEdit, onComplete }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const valueRef = useRef(value);
  const callbacks = useRef({ onChange, onCursor, onInlineEdit, onComplete });
  callbacks.current = { onChange, onCursor, onInlineEdit, onComplete };
  valueRef.current = value;
  const [prompt, setPrompt] = useState<string | null>(null);
  const selectionRef = useRef<FocusedEdit | null>(null);
  const promptInput = useRef<HTMLInputElement>(null);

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
              if (!view.hasFocus || view.state.doc !== context.doc || !selection.empty || selection.head !== context.pos) return;
              view.dispatch({ effects: setSuggestion.of({ pos: context.pos, text }) });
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
          if (!this.view.hasFocus || !selection.empty || pos !== state.doc.lineAt(pos).to) {
            this.queue.cancel();
            return;
          }
          const prefix = state.sliceDoc(Math.max(0, pos - 1_200), pos);
          if (!prefix.trim()) {
            this.queue.cancel();
            return;
          }
          const suffix = state.sliceDoc(pos, Math.min(state.doc.length, pos + 400));
          this.queue.schedule({ doc: state.doc, pos, prefix, suffix });
        }
      },
    );
    const state = EditorState.create({
      doc: valueRef.current,
      extensions: [
        basicSetup,
        highlightExtension(),
        language.of(languageFor(filePath)),
        EditorState.readOnly.of(readOnly),
        Prec.highest(
          keymap.of([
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

  const submitInline = () => {
    if (prompt === null) return;
    const text = prompt.trim();
    if (!text) return;
    if (selectionRef.current) callbacks.current.onInlineEdit?.(text, selectionRef.current);
    setPrompt(null);
  };

  return (
    <div className="editor-host" ref={host}>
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
