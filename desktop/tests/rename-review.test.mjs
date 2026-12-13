import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { test } from "node:test";
import { createRenameReview } from "../electron/services/rename-review.mjs";
import { searchSymbols } from "../electron/services/symbol-navigation.mjs";
import { applyReviewedChanges } from "../electron/services/reviewed-files.mjs";

async function fixture(t) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "anyway-rename-")));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const write = (name, content) => fs.writeFile(path.join(root, name), content);
  const read = (name) => fs.readFile(path.join(root, name), "utf8");
  await write("source.ts", "export function chosen() { return 42; }\r\n");
  await write("use.ts", "import { chosen } from './source';\nchosen();\n");
  await write("other.ts", "export function chosen() { return -1; }\n");
  const workspace = { root, realRoot: root };
  const base = { kind: "rename", symbol: "chosen", line: 1, column: 17, activePath: path.join(root, "source.ts") };
  const first = await searchSymbols(workspace, base);
  const review = createRenameReview(() => workspace, (changes) => applyReviewedChanges(root, changes));
  return { root, write, read, review, request: { ...base, anchor: first.renameAnchor, newName: "renamed" } };
}

test("reviews a multi-file semantic rename, applies only that diff and undoes exact bytes", async (t) => {
  const f = await fixture(t);
  const proposal = await f.review.preview(f.request);
  assert.equal(proposal.files.length, 2);
  assert.match(await f.read("source.ts"), /chosen/);
  const result = await f.review.apply(proposal.renameToken);
  assert.equal(result.failure, null);
  assert.equal(result.written.length, 2);
  assert.match(await f.read("source.ts"), /renamed.*\r\n$/);
  assert.equal(await f.read("use.ts"), "import { renamed } from './source';\nrenamed();\n");
  assert.match(await f.read("other.ts"), /chosen/);
  const reverted = await applyReviewedChanges(f.root, result.written.map(({ path, after }) => ({
    path, expected: after, content: proposal.files.find((file) => file.fileName === path).before.content,
  })));
  assert.equal(reverted.failure, null);
  assert.equal(await f.read("source.ts"), "export function chosen() { return 42; }\r\n");
  assert.equal(await f.read("use.ts"), "import { chosen } from './source';\nchosen();\n");
});

test("refuses collisions and language keywords before offering a write", async (t) => {
  const f = await fixture(t);
  await f.write("other.ts", "export const renamed = 0;\n");
  await assert.rejects(f.review.preview(f.request), /already appears/i);
  await assert.rejects(f.review.preview({ ...f.request, newName: "class" }), /non-keyword/);
  assert.match(await f.read("use.ts"), /chosen/);
});

test("refuses incomplete scope, unsupported imports, and newly added usages", async (t) => {
  const f = await fixture(t);
  await f.write("tsconfig.json", "{}");
  await assert.rejects(f.review.preview(f.request), /complete plain/i);
  await fs.unlink(path.join(f.root, "tsconfig.json"));
  await f.write("new.ts", "import { x } from '@alias'; x;\n");
  await assert.rejects(f.review.preview(f.request), /relative imports/i);
  await fs.unlink(path.join(f.root, "new.ts"));
  const proposal = await f.review.preview(f.request);
  await f.write("new.ts", "import { chosen } from './source'; chosen();\n");
  await assert.rejects(f.review.apply(proposal.renameToken), /workspace changed/i);
  assert.match(await f.read("source.ts"), /chosen/);
});

test("refuses a changed reviewed target and consumes a plan after an apply attempt", async (t) => {
  const f = await fixture(t);
  const proposal = await f.review.preview(f.request);
  await f.write("use.ts", "// changed\nimport { chosen } from './source';\nchosen();\n");
  await assert.rejects(f.review.apply(proposal.renameToken), /workspace changed/i);
  await assert.rejects(f.review.apply(proposal.renameToken), /expired/i);
  assert.match(await f.read("source.ts"), /chosen/);
});
