import assert from "node:assert/strict";
import test from "node:test";
import { reviewUnsaved } from "../src/unsaved-review.ts";

test("unsaved buffer review is a read-only, explicitly labeled snapshot", () => {
  const saved = "const value = 1;\n";
  const current = "const value = 2;\n";
  const result = reviewUnsaved(saved, current);
  assert.equal(result.status, "ready");
  assert.match(result.patch, /last saved/);
  assert.match(result.patch, /unsaved snapshot/);
  assert.match(result.patch, /-const value = 1;/);
  assert.match(result.patch, /\+const value = 2;/);
  assert.equal(saved, "const value = 1;\n");
  assert.equal(current, "const value = 2;\n");
});
test("unchanged or excessive buffers are not sent to the patch algorithm", () => {
  assert.deepEqual(reviewUnsaved("same", "same"), { status: "unchanged" });
  assert.deepEqual(reviewUnsaved("x".repeat(128 * 1024), "y"), { status: "limit" });
  assert.deepEqual(reviewUnsaved("x\n".repeat(6000), "y"), { status: "limit" });
});
