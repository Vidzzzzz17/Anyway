import assert from "node:assert/strict";
import test from "node:test";
import { prepareAgentChanges } from "../electron/services/agent-changes.mjs";

const src = new Map([
  ["src/value.ts", { content: 'export const value = "before";\r\nexport const preserve = true;\n' }],
  ["src/label.ts", { content: 'export const label = String("before");\n' }],
]);
const exposed = new Map([...src].map(([file, snapshot]) => [file, snapshot.content]));
const proposal = (files) => ({ action: "final", summary: "Adjust both exports", plan: ["Edit both modules"], files });
const run = (request, areas = exposed, snapshots = src) => prepareAgentChanges(request, areas, (name) => name, snapshots);
const edit = (fileName, before = '"before"', after = '"after"') => ({ fileName, edits: [{ before, after }] });

test("two exact anchored edits preserve unrelated source and mixed newlines", () => {
  const output = run(proposal([edit("src/value.ts"), edit("src/label.ts")]));
  assert.equal(output.files.length, 2);
  assert.equal(output.files[0].content, 'export const value = "after";\r\nexport const preserve = true;\n');
  assert.equal(output.files[1].content, 'export const label = String("after");\n');
  assert.equal(output.files[0].before, src.get("src/value.ts"));
  assert.match(src.get("src/value.ts").content, /"before"/);
});
test("edits to clipped files preserve the unseen tail but cannot target it", () => {
  const clipped = new Map(exposed);
  clipped.set("src/value.ts", 'export const value = "before";\r\n');
  assert.match(run(proposal([edit("src/value.ts")]), clipped).files[0].content, /preserve = true/);
  assert.throws(() => run(proposal([edit("src/value.ts", "true", "false")]), clipped), /not visible/);
  assert.throws(() => run(proposal([{ fileName: "src/value.ts", content: "export const value = 1;" }]), clipped), /only saw in part/);
});
test("CRLF-aware multiline anchors are applied as an exact match", () => {
  const before = src.get("src/value.ts").content;
  const result = run(proposal([edit("src/value.ts", before.replace(/\r\n/g, "\n"), 'export const value = 1;\nexport const preserve = true;\n')]));
  assert.equal(result.files[0].content, 'export const value = 1;\r\nexport const preserve = true;\r\n');
});
test("unknown, duplicate, overlapping and ambiguous anchors fail the whole proposal", () => {
  assert.throws(() => run(proposal([edit("src/value.ts"), edit("src/no.ts")])), /new or unread/);
  assert.throws(() => run(proposal([edit("src/value.ts"), edit("src/value.ts")])), /same file twice/);
  assert.throws(() => run(proposal([{ fileName: "src/value.ts", edits: [{ before: '"before"', after: '"ok"' }, { before: 'value = "before"', after: 'value = ""' }] }])), /overlapping/);
  const duplicate = new Map([["a.ts", { content: "let a=1; let b=1;" }]]);
  assert.throws(() => run(proposal([edit("a.ts", "=1", "=2")]), new Map([["a.ts", duplicate.get("a.ts").content]]), duplicate), /more than once/);
});
test("unsaved baseline and malformed syntax never become proposals", () => {
  assert.throws(() => run(proposal([edit("src/value.ts")]), exposed, new Map()), /unsaved edits/);
  assert.throws(() => run(proposal([edit("src/value.ts", '"before"', '{') ])), /failed the syntax check/);
  assert.throws(() => run(proposal([edit("src/value.ts", '"before"', '"before"') ])), /did not propose a change/);
});
