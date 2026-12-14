// Literal search only: user text is never interpreted as a regular expression.
export function literalMatcher(query, options = {}) {
  const value = typeof query === "string" ? query.trim() : "";
  if (value.length < 2 || value.length > 256 || /[\r\n]/.test(value)) return null;
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const word = "[\\p{L}\\p{N}\\p{M}_$]";
  const pattern = options?.wholeWord === true ? `(?<!${word})${escaped}(?!${word})` : escaped;
  return new RegExp(pattern, options?.matchCase === true ? "gu" : "giu");
}

export function searchLine(line, matcher, limit = 1) {
  if (limit <= 0) return [];
  const hits = [];
  matcher.lastIndex = 0;
  for (const hit of line.matchAll(matcher)) {
    const start = Math.max(0, hit.index - 48);
    hits.push({
      column: hit.index + 1,
      match: hit[0],
      text: (start ? "…" : "") + line.slice(start, start + 160).trim(),
    });
    if (hits.length >= limit) break;
  }
  return hits;
}
