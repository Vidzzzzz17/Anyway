const validIdentifier = /^[$_\p{ID_Start}][$\u200C\u200D\p{ID_Continue}]*$/u;
const identifiers = /[$_\p{ID_Start}][$\u200C\u200D\p{ID_Continue}]*/gu;

export function identifierRangeAt(line: string, column: number, selection?: string) {
  if (selection) {
    const selected = selection.trim();
    return selected.length <= 100 && validIdentifier.test(selected)
      ? { symbol: selected, column: column + selection.indexOf(selected) }
      : null;
  }
  // Avoid scanning huge/minified lines synchronously as the user types.
  if (line.length > 16_000) return null;
  for (const match of line.matchAll(identifiers)) {
    const end = match.index + match[0].length;
    if (match.index > column) return null;
    if (end >= column && match[0].length <= 100) return { symbol: match[0], column: match.index };
  }
  return null;
}

export function identifierAt(line: string, column: number, selection?: string) {
  return identifierRangeAt(line, column, selection)?.symbol ?? null;
}

const reserved = new Set(("await break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof let new null return super switch this throw true try typeof var void while with yield").split(" "));
export function isIdentifier(text: string) {
  return text.length <= 100 && validIdentifier.test(text) && !reserved.has(text);
}

export function supportsSymbols(path: string) {
  return /\.(?:[cm]?[jt]s|[jt]sx)$/i.test(path) && !/\.(?:min|bundle|generated|gen)\.[cm]?[jt]sx?$/i.test(path);
}
