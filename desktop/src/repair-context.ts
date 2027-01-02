// Keep the failing expression visible even if it is deep inside a large file.
// Offset is in UTF-16 code units, matching JS slices and editor columns.
export function diagnosticWindow(text: string, line: number, column: number, limit = 4000) {
  let lineStart = 0;
  for (let i = 1; i < line; i++) {
    const end = text.indexOf("\n", lineStart);
    if (end < 0) throw new Error("The reported line moved. Rerun the check.");
    lineStart = end + 1;
  }
  const anchor = lineStart + column - 1;
  const end = text.indexOf("\n", lineStart);
  if (anchor > (end < 0 ? text.length : end)) throw new Error("The reported column moved. Rerun the check.");
  const left = Math.max(0, Math.min(anchor - Math.floor(limit / 2), text.length - limit));
  const boundary = text.indexOf("\n", left);
  const offset = left && boundary >= left && boundary < anchor ? boundary + 1 : left;
  return { offset, content: text.slice(offset, offset + limit) };
}
