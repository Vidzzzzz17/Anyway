type SearchAnchor = { line: number; column: number; match: string };

export function hasSearchAnchor(content: string, anchor: SearchAnchor): boolean {
  if (!Number.isInteger(anchor.line) || anchor.line < 1 || !Number.isInteger(anchor.column) ||
      anchor.column < 1 || !anchor.match) return false;
  const line = content.split(/\r\n?|\n/)[anchor.line - 1];
  return line?.slice(anchor.column - 1, anchor.column - 1 + anchor.match.length) === anchor.match;
}
