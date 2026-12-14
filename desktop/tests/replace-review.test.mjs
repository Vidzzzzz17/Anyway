import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createReplaceReview } from "../electron/services/replace-review.mjs";
import { literalMatcher } from "../electron/services/search-matches.mjs";
import { applyReviewedChanges } from "../electron/services/reviewed-files.mjs";

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-replace-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const write = (name, content) => fs.writeFile(path.join(root, name), content);
  const read = (name) => fs.readFile(path.join(root, name), "utf8");
  let workspace = { root };
  const search = async (query, options) => (await Promise.all((await fs.readdir(root)).map(async name =>
    [...(await read(name)).matchAll(literalMatcher(query, options))].map(() => ({ path: path.join(root, name) }))
  ))).flat().slice(0, 150);
  const service = createReplaceReview(() => workspace, search, (changes) => applyReviewedChanges(root, changes));
  return { write, read, service, switchWorkspace: () => { workspace = { root }; } };
}

test("previews two saved files; case, whole word, CRLF and literal replacement are respected", async t => {
  const { write, read, service } = await fixture(t);
  const original = "Old Old\r\nold Older\r\n";
  await write("a.txt", original);
  await write("b.txt", "Old\n");
  const plan = await service.preview({ query: "Old", replacement: "$&", options: { wholeWord: true, matchCase: true } });
  assert.match(plan.summary, /3 matches in 2 files/);
  assert.equal(await read("a.txt"), original);
  await assert.rejects(service.apply("invalid"), /expired/);
  const applied = await service.apply(plan.replaceToken);
  assert.equal(applied.written.length, 2);
  assert.equal(await read("a.txt"), "$& $&\r\nold Older\r\n");
  assert.equal(await read("b.txt"), "$&\n");
  await assert.rejects(service.apply(plan.replaceToken), /expired/);
});

test("new matches or changed files invalidate a review without changing any file", async t => {
  const { write, read, service } = await fixture(t);
  await write("a.txt", "old");
  const plan = await service.preview({ query: "old", replacement: "new" });
  await write("b.txt", "old");
  await assert.rejects(service.apply(plan.replaceToken), /changed/);
  assert.equal(await read("a.txt"), "old");
  const plan2 = await service.preview({ query: "old", replacement: "new" });
  await write("a.txt", "old!");
  await assert.rejects(service.apply(plan2.replaceToken), /changed/);
  assert.equal(await read("b.txt"), "old");
});

test("empty replacement deletes matches, but no writes occur after a workspace switch", async t => {
  const { write, read, service, switchWorkspace } = await fixture(t);
  await write("a.txt", "old!");
  const plan = await service.preview({ query: "old", replacement: "" });
  assert.equal(plan.files[0].content, "!");
  switchWorkspace();
  await assert.rejects(service.apply(plan.replaceToken), /changed/);
  assert.equal(await read("a.txt"), "old!");
});

test("large batches fail instead of replacing only the first results", async t => {
  const { write, service } = await fixture(t);
  await write("a.txt", "old ".repeat(151));
  await assert.rejects(service.preview({ query: "old", replacement: "new" }), /150 or more/);
});
