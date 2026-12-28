import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { previewWorkspaceReplace } from "./workspace-replace.mjs";

test("computes non-destructive reviewed replace preview with whole-word and case options", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-replace-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.writeFile(path.join(dir, "a.ts"), "export const foo = 1;\nexport const fooBar = 2;\n", "utf8");
  await fs.writeFile(path.join(dir, "b.ts"), "import { foo } from './a';\nconsole.log(foo);\n", "utf8");

  const preview = await previewWorkspaceReplace(dir, { query: "foo", replacement: "baz", matchCase: true, wholeWord: true });
  assert.equal(preview.files.length, 2);
  assert.equal(preview.totalReplacements, 3);
  const a = preview.files.find((f) => f.relative === "a.ts");
  assert.match(a.content, /export const baz = 1/);
  assert.match(a.content, /export const fooBar = 2/);
  // Disk file must remain untouched!
  assert.equal(await fs.readFile(path.join(dir, "a.ts"), "utf8"), "export const foo = 1;\nexport const fooBar = 2;\n");
});
