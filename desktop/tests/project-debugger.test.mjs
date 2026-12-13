import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { ProjectDebugger } from "../electron/services/project-debugger.mjs";

const source = [
  'function increment(value) {',
  '  const next = value + 1;',
  '  return next;',
  '}',
  'const initial = 4;',
  'const answer = increment(initial);',
  'console.log("ordinary debug fixture", answer, process.env.ANYWAY_FAKE_SECRET ?? "filtered");',
  'process.stderr.write("Debugger ending ");',
  'setTimeout(() => process.stderr.write("on ws://127.0.0.1:38471/01234567-89ab-4cde-8fab-0123456789ab\\n"), 40);',
  '',
].join('\n');

async function fixture(t) {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "anyway debug "));
  const root = await fs.realpath(tmp);
  const file = path.join(root, "simple example.mjs");
  await fs.writeFile(file, source);
  const runner = new ProjectDebugger(() => root, 22_000);
  t.after(async () => { runner.dispose(); await fs.rm(root, { recursive: true, force: true }); });
  return { runner, file, root };
}

async function until(read, message) {
  for (const deadline = Date.now() + 10_000; Date.now() < deadline; ) {
    const result = read();
    if (result) return result;
    await delay(30);
  }
  throw new Error(typeof message === "function" ? message() : message);
}

test("real Node launch pauses at entry and breakpoint, steps, filters env and exits", async (t) => {
  const { runner, file } = await fixture(t);
  const events = [];
  const saved = process.env.ANYWAY_FAKE_SECRET;
  process.env.ANYWAY_FAKE_SECRET = "not-for-child";
  t.after(() => { if (saved === undefined) delete process.env.ANYWAY_FAKE_SECRET; else process.env.ANYWAY_FAKE_SECRET = saved; });
  const approved = await runner.preview(1, file, 6);
  assert.equal(runner.isRunning(), false);
  await assert.rejects(runner.start(2, approved.token, () => {}), /Review/);
  const { id } = await runner.start(1, approved.token, (event) => events.push(event));
  const pause = (line) => until(() => events.at(-1)?.status === "paused" && events.at(-1).frames[0]?.line === line && events.at(-1), () => "did not pause at line " + line + ": " + JSON.stringify(events.at(-1)));
  const entry = await until(() => events.at(-1)?.status === "paused" && events.at(-1), "did not pause at entry");
  assert.equal(entry.frames[0].path, file);
  assert.ok([1, 5].includes(entry.frames[0].line), "entry must be distinct from the line-6 breakpoint");
  await assert.rejects(runner.step(2, id, "continue"), /no paused/);
  await assert.rejects(runner.step(1, id, "Runtime.evaluate"), /no paused/);
  await runner.step(1, id, "continue");
  const breakpoint = await pause(6);
  assert.equal(breakpoint.frames[0].path, file);
  await runner.step(1, id, "step-in");
  const inside = await pause(2);
  assert.equal(inside.frames[0].name, "increment");
  await runner.step(1, id, "step-over");
  await pause(3);
  await runner.step(1, id, "step-out");
  await until(() => events.at(-1)?.status === "paused" && [6, 7].includes(events.at(-1)?.frames[0]?.line) && events.at(-1)?.frames[0]?.name !== "increment", "step out did not return to caller");
  await runner.step(1, id, "continue");
  await until(() => events.at(-1)?.status === "finished", "debug session did not finish");
  assert.match(events.at(-1).output, /ordinary debug fixture 5 filtered/);
  assert.doesNotMatch(events.at(-1).output, /ws:\/\/|not-for-child/);
  assert.equal(runner.isRunning(), false);
  await assert.rejects(runner.start(1, approved.token, () => {}), /Review/);
});

test("stale approval refuses launch and a separately approved paused process stops", async (t) => {
  const { runner, file } = await fixture(t);
  const events = [];
  await assert.rejects(runner.preview(1, file, 99), /exists/);
  const approval = await runner.preview(1, file, 6);
  await fs.appendFile(file, "// edited after review\n");
  await assert.rejects(runner.start(1, approval.token, (event) => events.push(event)), /changed/);
  assert.equal(runner.isRunning(), false);
  const second = await runner.preview(1, file, 6);
  await runner.start(1, second.token, (event) => events.push(event));
  await until(() => events.at(-1)?.status === "paused", "debug session did not pause");
  assert.equal(runner.stop(2), false);
  assert.equal(runner.stop(1), true);
  await until(() => events.at(-1)?.status === "stopped", "debug session did not stop");
  assert.equal(runner.isRunning(), false);
  assert.doesNotMatch(events.at(-1).output, /ordinary debug fixture/);
});
