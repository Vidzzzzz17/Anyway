import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { focusedEdit } from "../electron/services/focused-edit.mjs";
import { captureReviewFile, sameReviewFile, applyReviewedChanges } from "../electron/services/reviewed-files.mjs";

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-focus-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const filePath = path.join(root, "slug.ts");
  const other = path.join(root, "unrelated.ts");
  const original = 'export const sentinel = "keep";\r\n' +
    'export function slugifyTitle(title: string) {\r\n  return title.toLowerCase().replace(/ /g, "-");\r\n}\n';
  const selected = '  return title.toLowerCase().replace(/ /g, "-");';
  const replacement = '  return title.trim().toLowerCase()\n    .replace(/\\s+/g, "-");';
  const document = original.replace(/\r\n/g, "\n");
  const from = document.indexOf(selected);
  const focused = { filePath, from, to: from + selected.length, document };
  const payload = { request: "Fix repeated whitespace", model: "qwen2.5:7b", focused };
  const setup = { snapshot: (target) => captureReviewFile(root, target), sameFile: sameReviewFile };
  await fs.writeFile(filePath, original);
  await fs.writeFile(other, "must stay unchanged");
  const modelReply = JSON.stringify({ summary: "Handles repeated whitespace.", replacement });
  return { root, other, filePath, original, selected, replacement, focused, payload, setup, modelReply };
}

test("one model request proposes a scoped mixed-line-ending diff and never writes before review", async (t) => {
  const data = await fixture(t);
  let calls = 0;
  const result = await focusedEdit(data.payload, {
    ...data.setup,
    complete: async (system, prompt) => {
      calls++;
      const input = JSON.parse(prompt);
      assert.match(system, /focused inline edit/);
      assert.equal(input.selected, data.selected);
      assert.match(input.before, /const sentinel/);
      assert.equal(input.file, "slug.ts");
      assert.equal(input.files, undefined);
      return data.modelReply;
    },
  });
  assert.equal(calls, 1);
  assert.equal(result.files.length, 1);
  const [file] = result.files;
  assert.equal(file.fileName, data.filePath);
  assert.equal(file.before.content, data.original);
  const revised = data.original.replace(data.selected, data.replacement.replace(/\n/g, "\r\n"));
  assert.equal(file.content, revised);
  assert.equal(await fs.readFile(data.filePath, "utf8"), data.original);

  const applied = await applyReviewedChanges(data.root, [{ path: file.fileName, content: file.content, expected: file.before }]);
  assert.equal(applied.failure, null);
  assert.equal(await fs.readFile(data.filePath, "utf8"), revised);
  assert.equal(await fs.readFile(data.other, "utf8"), "must stay unchanged");
  const { after } = applied.written[0];
  const undone = await applyReviewedChanges(data.root, [{ path: file.fileName, content: data.original, expected: after }]);
  assert.equal(undone.failure, null);
  assert.equal(await fs.readFile(data.filePath, "utf8"), data.original);
});

test("stale, partial, oversized, or invalid input uses no model calls", async (t) => {
  const data = await fixture(t);
  const setup = { ...data.setup, complete: () => assert.fail("unexpected model request") };
  for (const focused of [
    { ...data.focused, document: data.focused.document + "unsaved" },
    { ...data.focused, document: data.focused.document.slice(0, -1), from: 0, to: 20 },
    { ...data.focused, document: "X".repeat(4_001), from: 0, to: 4_001 },
    { ...data.focused, from: -1 },
    { ...data.focused, from: 1.5 },
  ]) {
    await assert.rejects(focusedEdit({ ...data.payload, focused }, setup));
  }
  assert.equal(await fs.readFile(data.filePath, "utf8"), data.original);
});

test("rejects unexpected file proposals, incomplete JSON, and mutations during inference", async (t) => {
  const data = await fixture(t);
  for (const reply of [
    '{"summary":"cut off","replacement":"',
    '{"summary":"wrong","replacement":"content","fileName":"other.ts"}',
    '{"summary":"wrong","files":[{"fileName":"other.ts","content":"content"}]}',
  ]) {
    await assert.rejects(
      focusedEdit(data.payload, { ...data.setup, complete: async () => reply }),
      /focused edit|single-selection edit/,
    );
  }
  await assert.rejects(focusedEdit(data.payload, {
    ...data.setup,
    complete: async () => {
      await fs.writeFile(data.filePath, "concurrent editor update");
      return data.modelReply;
    },
  }), /changed while the model/);
  assert.equal(await fs.readFile(data.filePath, "utf8"), "concurrent editor update");
  assert.equal(await fs.readFile(data.other, "utf8"), "must stay unchanged");
});

test("no selection means only this whole small file, and no change returns no diff", async (t) => {
  const data = await fixture(t);
  const result = await focusedEdit({ ...data.payload, focused: { ...data.focused, from: 2, to: 2 } }, {
    ...data.setup,
    complete: async (_system, prompt) => {
      const { before, selected, after } = JSON.parse(prompt);
      assert.equal(before, "");
      assert.equal(after, "");
      assert.equal(selected, data.focused.document);
      return JSON.stringify({ summary: "No edit needed.", replacement: selected });
    },
  });
  assert.deepEqual(result.files, []);
  assert.match(result.summary, /^No change proposed/);
});

test("a syntactically invalid focused TypeScript replacement never reaches review", async (t) => {
  const data = await fixture(t);
  let calls = 0;
  await assert.rejects(focusedEdit(data.payload, {
    ...data.setup,
    complete: async () => {
      calls++;
      return JSON.stringify({ summary: "This is an incomplete statement", replacement: "  return title.trim(" });
    },
  }), /does not parse/);
  assert.equal(calls, 1);
  assert.equal(await fs.readFile(data.filePath, "utf8"), data.original);
});
