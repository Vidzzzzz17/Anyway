import { EditorView } from "codemirror";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { javascript } from "@codemirror/lang-javascript";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { python } from "@codemirror/lang-python";
import type { Extension } from "@codemirror/state";

export const editorTheme = EditorView.theme({
  "&": {
    color: "var(--cm-text)",
    backgroundColor: "var(--cm-bg)",
    height: "100%",
  },
  ".cm-scroller": {
    fontFamily: "'Cascadia Code', 'Cascadia Mono', Consolas, 'Courier New', monospace",
    fontSize: "var(--editor-font-size, 13px)",
    lineHeight: "1.65",
  },
  ".cm-content": {
    caretColor: "var(--cm-caret)",
    padding: "10px 0 120px",
  },
  ".cm-line": { padding: "0 20px 0 10px" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--cm-caret)" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": {
    backgroundColor: "var(--cm-selection)",
  },
  ".cm-selectionMatch": { backgroundColor: "var(--cm-selection-match)" },
  ".cm-gutters": {
    backgroundColor: "var(--cm-bg)",
    color: "var(--cm-gutter)",
    border: "none",
    paddingLeft: "6px",
  },
  ".cm-activeLineGutter": { backgroundColor: "var(--cm-gutter-active)", color: "var(--cm-text)" },
  ".cm-activeLine": { backgroundColor: "var(--cm-active-line)" },
  ".cm-lineNumbers .cm-gutterElement": { minWidth: "34px" },
  ".cm-foldGutter .cm-gutterElement": { padding: "0 4px" },
  ".cm-matchingBracket": {
    backgroundColor: "var(--cm-selection-match)",
    outline: "1px solid var(--cm-gutter)",
  },
  ".cm-tooltip": {
    backgroundColor: "var(--cm-tooltip-bg)",
    border: "1px solid var(--cm-tooltip-border)",
    color: "var(--cm-text)",
  },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: "var(--cm-selection)",
    color: "var(--cm-text)",
  },
  ".cm-panels": { backgroundColor: "var(--panel-soft)", color: "var(--text)" },
  ".cm-searchMatch": { backgroundColor: "var(--cm-search-bg)", outline: "1px solid var(--cm-search-border)" },
  ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "var(--cm-search-selected)" },
});

const highlight = HighlightStyle.define([
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: "var(--cm-comment)", fontStyle: "italic" },
  { tag: [tags.keyword, tags.modifier], color: "var(--cm-keyword)" },
  { tag: [tags.controlKeyword, tags.moduleKeyword], color: "var(--cm-control)" },
  { tag: [tags.operator, tags.operatorKeyword], color: "var(--cm-text)" },
  { tag: [tags.string, tags.special(tags.string)], color: "var(--cm-string)" },
  { tag: [tags.number, tags.bool, tags.null], color: "var(--cm-number)" },
  { tag: [tags.regexp], color: "var(--cm-invalid)" },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: "var(--cm-function)" },
  { tag: [tags.variableName], color: "var(--cm-variable)" },
  { tag: [tags.propertyName], color: "var(--cm-variable)" },
  { tag: [tags.typeName, tags.className, tags.namespace], color: "var(--cm-type)" },
  { tag: [tags.tagName], color: "var(--cm-keyword)" },
  { tag: [tags.attributeName], color: "var(--cm-variable)" },
  { tag: [tags.attributeValue], color: "var(--cm-string)" },
  { tag: [tags.heading], color: "var(--cm-function)", fontWeight: "600" },
  { tag: [tags.link, tags.url], color: "var(--cm-link)", textDecoration: "underline" },
  { tag: [tags.emphasis], fontStyle: "italic" },
  { tag: [tags.strong], fontWeight: "600" },
  { tag: [tags.invalid], color: "var(--cm-invalid)" },
  { tag: [tags.meta, tags.annotation], color: "var(--cm-meta)" },
  { tag: [tags.self, tags.atom], color: "var(--cm-keyword)" },
  { tag: [tags.definition(tags.variableName)], color: "var(--cm-variable)" },
  { tag: [tags.punctuation, tags.bracket], color: "var(--cm-text)" },
]);

export function highlightExtension(): Extension {
  return [editorTheme, syntaxHighlighting(highlight)];
}

export function languageFor(filePath: string): Extension {
  const ext = filePath.toLowerCase().split(".").pop() ?? "";
  switch (ext) {
    case "ts":
      return javascript({ typescript: true });
    case "tsx":
      return javascript({ typescript: true, jsx: true });
    case "js":
    case "mjs":
    case "cjs":
      return javascript();
    case "jsx":
      return javascript({ jsx: true });
    case "html":
    case "htm":
      return html();
    case "css":
    case "scss":
      return css();
    case "json":
      return json();
    case "md":
    case "mdx":
      return markdown();
    case "py":
      return python();
    default:
      return [];
  }
}
