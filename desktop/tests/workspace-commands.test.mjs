import assert from "node:assert/strict";
import test from "node:test";
import { lineTarget, rankCommands } from "../src/workspace-commands.ts";

const run = () => { throw new Error("ranking must not execute any command"); };
const commands = [
  { id: "a", name: "Review project typecheck…", group: "Run", aliases: "compiler errors", run },
  { id: "b", name: "Toggle Word Wrap", group: "View", shortcut: "Alt+Z", run },
  { id: "c", name: "Debug saved JavaScript file…", group: "Run", disabled: true, run },
  { id: "d", name: "Word Wrap", group: "View", run },
];

test("search only ranks enabled commands and prioritizes exact names", () => {
  assert.deepEqual(rankCommands(commands, "  > Word Wrap ").map(x => x.id), ["d", "b"]);
  assert.deepEqual(rankCommands(commands, "RUN compiler").map(x => x.id), ["a"]);
  assert.deepEqual(rankCommands(commands, "alt+z").map(x => x.id), ["b"]);
  assert.deepEqual(rankCommands(commands, "debug"), []);
  assert.deepEqual(rankCommands(commands, "").map(x => x.id), ["a", "b", "d"]);
});

test("Go to accepts a 1-based line and optional column without guessing", () => {
  const text = "abc\r\nx\r\n";
  assert.deepEqual(lineTarget(text, " 2:2 "), { line: 2, column: 2 });
  assert.deepEqual(lineTarget(text, "3"), { line: 3, column: 1 });
  for (const bad of ["0", "2:0", "4", "2:3", "1:", "1.5", "+1", "2:2:2", "123456789"]) {
    assert.equal(lineTarget(text, bad), null, bad);
  }
});
