import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { captureReviewFile, applyReviewedChanges, saveEditorFile } from "../electron/services/reviewed-files.mjs";

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-reviewed-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const one = path.join(root, "open.ts");
  const two = path.join(root, "closed.ts");
  const baseline = "export const A = 'before';\n";
  await fs.writeFile(one, baseline);
  await fs.writeFile(two, baseline);
  const changes = await Promise.all([one, two].map(async (target) => ({
    path: target, expected: await captureReviewFile(root, target), content: "export const A = 'approved';\n",
  })));
  return { root, one, two, baseline, changes };
}

test("writes the approved bytes and can restore the exact previous content", async (t) => {
  const { root, one, two, baseline, changes } = await fixture(t);
  const result = await applyReviewedChanges(root, changes);
  assert.equal(result.failure, null);
  assert.equal(result.written.length, 2);
  for (const change of changes) assert.equal(await fs.readFile(change.path, "utf8"), change.content);
  const undo = await applyReviewedChanges(root, result.written.map(({ path: target, after }) => ({
    path: target, expected: after, content: baseline,
  })));
  assert.equal(undo.failure, null);
  assert.equal(await fs.readFile(one, "utf8"), baseline);
  assert.equal(await fs.readFile(two, "utf8"), baseline);
});

test("stale second file blocks the entire preflight and leaves the first unchanged", async (t) => {
  const { root, one, two, baseline, changes } = await fixture(t);
  await fs.writeFile(two, "an external edit\n");
  const result = await applyReviewedChanges(root, changes);
  assert.equal(result.written.length, 0);
  assert.match(result.failure, /changed or is missing/);
  assert.equal(await fs.readFile(one, "utf8"), baseline);
  assert.equal(await fs.readFile(two, "utf8"), "an external edit\n");
});

test("deleted paths are never recreated; unknown paths are never created", async (t) => {
  const { root, one, two, baseline, changes } = await fixture(t);
  await fs.unlink(two);
  const deleted = await applyReviewedChanges(root, changes);
  assert.equal(deleted.written.length, 0);
  await assert.rejects(fs.stat(two), { code: "ENOENT" });
  const novel = path.join(root, "new.ts");
  const added = await applyReviewedChanges(root, [{ ...changes[0], path: novel }]);
  assert.equal(added.written.length, 0);
  await assert.rejects(fs.stat(novel), { code: "ENOENT" });
  assert.equal(await fs.readFile(one, "utf8"), baseline);
});

test("undo cannot overwrite a file changed after the approved write", async (t) => {
  const { root, one, two, baseline, changes } = await fixture(t);
  const result = await applyReviewedChanges(root, changes);
  await fs.writeFile(two, "newer edit\n");
  const undo = await applyReviewedChanges(root, result.written.map(({ path: target, after }) => ({
    path: target, expected: after, content: baseline,
  })));
  assert.equal(undo.written.length, 0);
  assert.equal(await fs.readFile(one, "utf8"), changes[0].content);
  assert.equal(await fs.readFile(two, "utf8"), "newer edit\n");
});

test("an outside target or invalid UTF-8 is not eligible for review", async (t) => {
  const { root, one, changes } = await fixture(t);
  const outside = path.join(path.dirname(root), "outside-anyway-review.ts");
  const result = await applyReviewedChanges(root, [{ ...changes[0], path: outside }]);
  assert.equal(result.written.length, 0);
  await fs.writeFile(one, Buffer.from([0xc0, 0xa0]));
  await assert.rejects(captureReviewFile(root, one), /UTF-8/);
});

test("an unpaired Unicode surrogate cannot change any reviewed target", async (t) => {
  const { root, one, two, baseline, changes } = await fixture(t);
  const result = await applyReviewedChanges(root, [changes[0], { ...changes[1], content: "\uD800" }]);
  assert.equal(result.written.length, 0);
  assert.match(result.failure, /Invalid reviewed update/);
  assert.equal(await fs.readFile(one, "utf8"), baseline);
  assert.equal(await fs.readFile(two, "utf8"), baseline);
});

test("manual save compares the last saved text and preserves external edits", async t => {
  const {root, one, baseline} = await fixture(t);
  await saveEditorFile(root, one, "first save", baseline);
  assert.equal(await fs.readFile(one, "utf8"), "first save");
  await fs.writeFile(one, "external edit");
  await assert.rejects(saveEditorFile(root, one, "unsaved editor buffer", "first save"), /changed on disk/);
  assert.equal(await fs.readFile(one, "utf8"), "external edit");
  await saveEditorFile(root, one, "second save", "external edit");
  assert.equal(await fs.readFile(one, "utf8"), "second save");
  await fs.unlink(one);
  await assert.rejects(saveEditorFile(root, one, "unsaved editor buffer", "second save"), /missing/);
  await assert.rejects(fs.stat(one), {code:"ENOENT"});
});
test("manual save refuses an absent baseline or a switched workspace", async t => {
  const {root, one, baseline} = await fixture(t);
  await assert.rejects(saveEditorFile(root, one, "new edit"), /baseline/);
  await assert.rejects(saveEditorFile(root, one, "new edit", baseline, () => false), /changed on disk/);
  assert.equal(await fs.readFile(one, "utf8"), baseline);
});
test("manual save rejects a directory symlink that escapes the workspace", async t => {
  const {root} = await fixture(t);
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-external-"));
  t.after(() => fs.rm(outside, {recursive:true,force:true}));
  const linked = path.join(root, "linked");
  const target = path.join(outside, "external.txt");
  await fs.writeFile(target, "keep");
  await fs.symlink(outside, linked, process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(saveEditorFile(root, path.join(linked, "external.txt"), "replace", "keep"), /changed on disk/);
  assert.equal(await fs.readFile(target, "utf8"), "keep");
});
