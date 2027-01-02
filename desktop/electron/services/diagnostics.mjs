// Keep full terminal text local to the open dialog. Use a bounded, best-effort
// redacted excerpt for the optional repair draft and persisted task evidence.
export function diagnosticExcerpt(value) {
  const text = String(value ?? "").slice(-65536)
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/g, "[redacted key]")
    .replace(/(https?:\/\/)[^/\s@]+@/gi, "$1[redacted]@")
    .replace(/\b(?:sk-[\w-]{12,}|gh[pousr]_[\w-]{12,}|github_pat_[\w-]+|AIza[\w-]{20,})\b/g, "[redacted]")
    .replace(/\b(Bearer|Basic)\s+\S+/gi, "$1 [redacted]")
    .replace(/(["']?[\w.-]{0,80}(?:token|secret|password|api[_-]?key|authorization|cookie)["']?\s*[:=]\s*)[^\n]+/gi, "$1[redacted]")
    .trim();
  if (text.length <= 2400) return text;
  const first = text.search(/^.*(?:error TS\d+|AssertionError|not ok |FAIL\b|TypeError:|SyntaxError:|ReferenceError:)/im);
  const offset = first < 0 ? 0 : first;
  if (offset >= text.length - 2200) return text.slice(-2400);
  return text.slice(offset, offset + 1300) + "\n…\n" + text.slice(-1050);
}
