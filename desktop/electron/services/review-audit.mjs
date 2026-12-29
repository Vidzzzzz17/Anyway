import path from "node:path";

const TEST_FILE = /(?:^|\/)(?:__tests__|tests?)(?:\/|$)|\.(?:test|spec)\.[cm]?[jt]sx?$/i;

const RULES = [
  {
    id: "secret-pattern",
    severity: "high",
    label: "Possible hardcoded credential",
    pattern: /\b(?:sk-[A-Za-z0-9_-]{20,}|gsk_[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)\b/,
    mask: true,
    note: "Move secrets into environment variables or OS credential storage before committing.",
  },
  {
    id: "unsafe-eval",
    severity: "high",
    label: "Dynamic code execution",
    pattern: /\b(?:eval|new\s+Function)\s*\(/,
    note: "Avoid evaluating dynamic code unless strictly required and sandboxed.",
  },
  {
    id: "shell-true",
    severity: "high",
    label: "Shell interpolation enabled",
    pattern: /\bshell\s*:\s*true\b/,
    note: "Prefer execFile/spawn with shell: false and explicit argument arrays.",
  },
  {
    id: "tls-bypass",
    severity: "high",
    label: "TLS verification disabled",
    pattern: /NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*["']?0|rejectUnauthorized\s*:\s*false/,
    note: "Keep TLS certificate verification enabled.",
  },
  {
    id: "dangerous-html",
    severity: "medium",
    label: "Raw HTML injection sink",
    pattern: /dangerouslySetInnerHTML|\.innerHTML\s*=/,
    note: "Ensure content is strictly sanitized or use textContent / React nodes.",
  },
  {
    id: "debugger-leftover",
    severity: "low",
    label: "Debugger statement left behind",
    pattern: /^\s*debugger\s*;?\s*$/,
    note: "Remove temporary debugger statements before shipping.",
  },
  {
    id: "console-log",
    severity: "info",
    label: "Added console.log call",
    pattern: /\bconsole\.log\s*\(/,
    note: "Confirm this log is intentional for production.",
  },
];

function addedLines(beforeText, afterText) {
  const beforeCounts = new Map();
  for (const line of String(beforeText ?? "").replace(/\r\n/g, "\n").split("\n")) {
    beforeCounts.set(line, (beforeCounts.get(line) ?? 0) + 1);
  }
  const added = [];
  const after = String(afterText ?? "").replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < after.length; i++) {
    const line = after[i];
    const remaining = beforeCounts.get(line) ?? 0;
    if (remaining > 0) beforeCounts.set(line, remaining - 1);
    else added.push({ line: i + 1, text: line });
  }
  return added;
}

function normalizeRel(root, fileName) {
  const raw = String(fileName ?? "");
  if (!raw) return "";
  if (root && path.isAbsolute(raw)) {
    const rel = path.relative(root, raw).split(path.sep).join("/");
    if (!rel.startsWith("..")) return rel;
  }
  return raw.replace(/\\/g, "/").replace(/^\.\//, "");
}

/**
 * Performs a fast, deterministic, read-only safety & quality audit over added
 * lines in a proposed change set. Never prints raw secret values.
 */
export function auditProposedChanges(files = [], root = "") {
  const findings = [];
  let touchedTests = 0;

  for (const file of Array.isArray(files) ? files : []) {
    const relative = normalizeRel(root, file?.fileName ?? file?.path ?? "");
    const before = typeof file?.before === "string" ? file.before : String(file?.before?.content ?? "");
    const after = String(file?.content ?? file?.after ?? "");
    if (TEST_FILE.test(relative)) touchedTests++;

    const lines = addedLines(before, after);
    for (const entry of lines) {
      if (findings.length >= 60) break;
      for (const rule of RULES) {
        if (!rule.pattern.test(entry.text)) continue;
        findings.push({
          ruleId: rule.id,
          severity: rule.severity,
          label: rule.label,
          file: relative,
          line: entry.line,
          excerpt: rule.mask ? "[redacted credential-like value]" : entry.text.trim().slice(0, 140),
          note: rule.note,
        });
      }
    }
  }

  const high = findings.filter((item) => item.severity === "high").length;
  const medium = findings.filter((item) => item.severity === "medium").length;
  const low = findings.filter((item) => item.severity === "low" || item.severity === "info").length;

  return {
    passed: high === 0,
    counts: { high, medium, low, total: findings.length },
    touchedTests,
    findings,
    summary:
      high > 0
        ? `${high} high-severity issue${high === 1 ? "" : "s"} found — review before accepting.`
        : findings.length > 0
          ? `No high-severity issues (${findings.length} note${findings.length === 1 ? "" : "s"}).`
          : "No static safety issues detected in added lines.",
  };
}
