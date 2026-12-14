import assert from "node:assert/strict";
import test from "node:test";
import { literalMatcher, searchLine } from "../electron/services/search-matches.mjs";
import { hasSearchAnchor } from "../src/workspace-search.ts";

test("literal search reports separate UTF-16 editor columns and exact source casing", () => {
  const hits = searchLine("🧪 a.b A.B aXb", literalMatcher("a.b"), 10);
  assert.deepEqual(hits.map(({ column, match }) => [column, match]), [[4, "a.b"], [8, "A.B"]]);
  assert.equal(searchLine("aXb", literalMatcher("a.b"), 10).length, 0);
  assert.equal(searchLine("a.b A.B", literalMatcher("a.b", { matchCase: true }), 10).length, 1);
});

test("whole word excludes longer identifiers, including Unicode and dollar prefixes", () => {
  const text = "rété été été2 _été $été (été) ÉTÉ";
  const hits = searchLine(text, literalMatcher("été", { wholeWord: true }), 10);
  assert.deepEqual(hits.map(({ column, match }) => [column, match]), [[6, "été"], [26, "été"], [31, "ÉTÉ"]]);
});

test("input and result bounds apply without leaking matcher position between lines", () => {
  for (const query of ["", "x", "a\nb", "x".repeat(257)]) assert.equal(literalMatcher(query), null);
  const matcher = literalMatcher("needle");
  assert.equal(searchLine("needle needle needle", matcher, 2).length, 2);
  assert.equal(searchLine("needle", matcher)[0].column, 1);
  assert.equal(searchLine("x".repeat(300) + "needle", matcher)[0].text.includes("needle"), true);
});

test("navigation anchors use exact spelling and reject moved or edited matches", () => {
  const hit = { line: 2, column: 4, match: "a.B" };
  assert.equal(hasSearchAnchor("first\r\n🧪 a.B", hit), true);
  assert.equal(hasSearchAnchor("first\r\n🧪 a.b", hit), false);
  assert.equal(hasSearchAnchor("first\n\n🧪 a.B", hit), false);
  assert.equal(hasSearchAnchor("only one line", hit), false);
  assert.equal(hasSearchAnchor("a.B", { ...hit, line: 0 }), false);
});
