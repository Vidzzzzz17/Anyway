const validIdentifier = /^[$_\p{ID_Start}][$\u200C\u200D\p{ID_Continue}]*$/u;
const identifiers = /[$_\p{ID_Start}][$\u200C\u200D\p{ID_Continue}]*/gu;

export function identifierAt(line: string, column: number, selection?: string) {
  if (selection) {
    const selected = selection.trim();
    return selected.length <= 100 && validIdentifier.test(selected) ? selected : null;
  }
  // Avoid scanning huge/minified lines synchronously as the user types.
  if (line.length > 16_000) return null;
  for (const match of line.matchAll(identifiers)) {
    const end = match.index + match[0].length;
    if (match.index > column) return null;
    if (end >= column && match[0].length <= 100) return match[0];
  }
  return null;
}

export function supportsSymbols(path: string) {
  return /\.(?:[cm]?[jt]s|[jt]sx)$/i.test(path) && !/\.(?:min|bundle|generated|gen)\.[cm]?[jt]sx?$/i.test(path);
}
