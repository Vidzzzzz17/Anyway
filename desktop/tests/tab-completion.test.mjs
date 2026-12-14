import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { TabCompletionQueue } from "../src/tab-completion.ts";
import { sanitizeTabCompletion } from "../electron/services/tab-completion.mjs";

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

test("superseded request is cancelled and cannot paint after the new one", async () => {
  const started = new Map([["old", deferred()], ["new", deferred()]]);
  const reply = new Map([["old", deferred()], ["new", deferred()]]);
  const painted = deferred();
  const results = [];
  const queue = new TabCompletionQueue((context, signal) => {
    started.get(context.prefix).resolve(signal);
    return reply.get(context.prefix).promise;
  }, (context, text) => {
    results.push([context.prefix, text]);
    painted.resolve();
  }, 0);
  queue.schedule({ prefix: "old", suffix: "" });
  const oldSignal = await started.get("old").promise;
  queue.schedule({ prefix: "new", suffix: "\nfollowing()" });
  assert.equal(oldSignal.aborted, true);
  await started.get("new").promise;
  reply.get("new").resolve("new answer");
  await painted.promise;
  reply.get("old").resolve("old answer");
  await Promise.resolve();
  assert.deepEqual(results, [["new", "new answer"]]);
});

test("discard cancels pending debounce and ignores a late answer", async () => {
  const calls = [];
  let displayed = false;
  const started = deferred();
  const reply = deferred();
  const queue = new TabCompletionQueue((context, signal) => {
    calls.push(context.prefix);
    started.resolve(signal);
    return reply.promise;
  }, () => { displayed = true; }, 0);
  queue.schedule({ prefix: "discarded before dispatch", suffix: "" });
  queue.schedule({ prefix: "only request", suffix: "" });
  const signal = await started.promise;
  queue.cancel();
  assert.equal(signal.aborted, true);
  reply.resolve("ignore");
  await delay(0);
  assert.equal(displayed, false);
  assert.deepEqual(calls, ["only request"]);
});

test("completion keeps leading indentation and trims duplicated following lines", () => {
  assert.equal(sanitizeTabCompletion(" 44;\nexport const following = true;", "\r\nexport const following = true;\r\n"), " 44;");
  assert.equal(sanitizeTabCompletion(" 44;\nnewLine()", "\nexistingLine()"), " 44;\nnewLine()");
  assert.equal(sanitizeTabCompletion("\nexistingLine()", "\nexistingLine()\n"), "");
});

test("completion strips a code fence and remains bounded to three lines", () => {
  const ticks = "\x60".repeat(3);
  assert.equal(sanitizeTabCompletion(ticks + "ts\n  one\ntwo\nthree\nfour\n" + ticks), "  one\ntwo\nthree");
  assert.equal(sanitizeTabCompletion("x".repeat(500)).length, 300);
});

test("a project suggestion bypasses debounce and provider, and still cancels with the snapshot", async () => {
  let modelCalls = 0;
  const painted = [];
  const queue = new TabCompletionQueue(async () => { modelCalls++; return "cloud"; }, (_ctx, text) => painted.push(text), 20);
  queue.schedule({ prefix: "cancelled", suffix: "" }, "old");
  queue.cancel();
  queue.schedule({ prefix: "locally matched", suffix: "" }, "odule");
  assert.equal(painted.length, 0);
  await Promise.resolve(); // Only one microtask, versus the normal model idle timer.
  assert.deepEqual(painted, ["odule"]);
  queue.schedule({ prefix: "exactly matched", suffix: "" }, "");
  await delay(35);
  assert.equal(modelCalls, 0);
  assert.deepEqual(painted, ["odule"]);
});

test("project import tails use only unique sibling paths from the current workspace", async () => {
  const { projectImportTail } = await import("../src/project-tab.ts");
  const root = "C:\\Work\\Repo";
  const file = "c:\\Work\\Repo\\src\\pages\\consumer.ts";
  const paths = ["src/pages/consumer.ts", "src/helpers.ts", "src/pages/local.ts", "src/pages/known.tsx", "outside/local.ts"];
  const suggest = (line, after = "", entries = paths) => projectImportTail(root, file, entries, line, after);
  assert.equal(suggest("import { help } from '../hel"), "pers");
  assert.equal(suggest('export { known } from "./kno', '"'), "wn");
  assert.equal(suggest("import './lo"), "cal");
  assert.equal(suggest("import './local"), "");
  assert.equal(suggest("import './local.t"), "s");
  assert.equal(suggest("import './lo", "", [...paths, "src/pages/local.jsx"]), null);
  assert.equal(suggest("import '../../../hel"), null);
  assert.equal(suggest("import 'not-a-relative-specifier"), null);
  assert.equal(suggest("const s = \"import './lo"), null);
  assert.equal(suggest("import './lo", "'"), "cal");
  assert.equal(suggest("import './lo", '"'), null);
  assert.equal(projectImportTail("D:/Other", file, paths, "import './lo", ""), null);
});
