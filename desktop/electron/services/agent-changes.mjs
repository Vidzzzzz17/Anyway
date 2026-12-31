// Converts a multi-file response into review-only changes against captured disk snapshots.
import { z } from "zod";
import ts from "typescript";
import { newFilePath } from "./reviewed-files.mjs";

const anchor = z.object({
  before: z.string().min(1).max(4_000),
  after: z.string().max(4_000),
}).strict();
const result = z.object({
  action: z.literal("final"),
  summary: z.string().trim().min(1).max(400),
  plan: z.array(z.string().trim().min(1).max(180)).max(6),
  files: z.array(z.union([
    z.object({ fileName: z.string().min(1).max(400), edits: z.array(anchor).min(1).max(8) }).strict(),
    z.object({ fileName: z.string().min(1).max(400), content: z.string().min(1).max(24_000) }).strict(),
  ])).max(6),
}).strict();

const comparable = (text) => text.replace(/\r\n/g, "\n");

export function prepareAgentChanges(step, visible, resolve, baselines, root = null) {
  const parsed = result.safeParse(step);
  if (!parsed.success) throw new Error("The model returned an invalid multi-file edit. No files were changed.");
  const changes = [];
  const seen = new Set();
  for (const change of parsed.data.files) {
    const existing = resolve(change.fileName);
    const creating = !existing && root && "content" in change;
    if (!creating && (!existing || !visible.has(existing)))
      throw new Error("The proposal includes a new or unread file. Open the existing file first and regenerate the proposal.");
    const filename = creating ? newFilePath(root, change.fileName) : existing;
    const key = process.platform === "win32" ? filename.toLowerCase() : filename;
    if (seen.has(key)) throw new Error("The proposal included the same file twice.");
    seen.add(key);
    const before = creating ? { missing: true, content: "" } : baselines.get(filename);
    if (!before) throw new Error("A proposal file changed, is missing, or has unsaved edits. Save or reopen it and regenerate the proposal.");
    const visibleSource = visible.get(filename);
    let updated;
    if ("edits" in change) {
      // Track a normalized-to-original offset for every character, preserving unrelated mixed/LF/CRLF lines.
      const original = before.content;
      const source = comparable(original);
      const offsets = [0];
      for (let i = 0; i < original.length; i++) {
        if (original[i] === "\r" && original[i + 1] === "\n") i++;
        offsets.push(i + 1);
      }
      const ranges = change.edits.map((edit) => {
        const needle = comparable(edit.before);
        const pos = source.indexOf(needle);
        if (!needle.trim() || !comparable(visibleSource).includes(needle) || pos < 0 || source.indexOf(needle, pos + 1) !== -1)
          throw new Error("An edit anchor was missing, not visible, or matched more than once.");
        const start = offsets[pos];
        const end = offsets[pos + needle.length];
        const newline = original.slice(start, end).includes("\r\n") ||
          (!needle.includes("\n") && original.includes("\r\n") && !/(?<!\r)\n/.test(original)) ? "\r\n" : "\n";
        return { start, end, text: comparable(edit.after).replace(/\n/g, newline) };
      }).sort((a, b) => b.start - a.start);
      updated = original;
      let right = original.length;
      for (const range of ranges) {
        if (range.end > right) throw new Error("The proposal contains overlapping edits.");
        updated = updated.slice(0, range.start) + range.text + updated.slice(range.end);
        right = range.start;
      }
    } else {
      if (!creating && visibleSource !== before.content)
        throw new Error("The model tried to replace a file it only saw in part. Use anchored edits instead.");
      updated = change.content;
    }
    if (updated.includes("\0")) throw new Error("Only text files can be proposed.");
    if (updated === before.content) continue;
    if (/\.(?:[cm]?[jt]s|[jt]sx)$/i.test(filename) && ts.createSourceFile(filename, updated, ts.ScriptTarget.Latest).parseDiagnostics.length)
      throw new Error("An edited JavaScript or TypeScript file failed the syntax check.");
    changes.push({ fileName: filename, content: updated, before });
  }
  if (!changes.length) throw new Error("The model did not propose a change. No files were changed.");
  return { summary: parsed.data.summary, plan: parsed.data.plan, files: changes };
}
