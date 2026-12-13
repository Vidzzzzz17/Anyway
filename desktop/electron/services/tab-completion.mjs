export function sanitizeTabCompletion(text, suffix = "") {
  const cleaned = String(text ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/^\s*\x60{3}[a-z]*[ \t]*\n|\n?[ \t]*\x60{3}[ \t]*$/gi, "")
    .split("\n")
    .slice(0, 3)
    .join("\n")
    .slice(0, 300)
    .trimEnd();
  const next = suffix.replace(/\r\n/g, "\n");
  // The cursor is at line end. Drop a generated tail that would duplicate existing following code.
  for (let i = cleaned.indexOf("\n"); i >= 0; i = cleaned.indexOf("\n", i + 1)) {
    const tail = cleaned.slice(i);
    if (tail.trim() && next.startsWith(tail)) return cleaned.slice(0, i).trimEnd();
  }
  return cleaned;
}
