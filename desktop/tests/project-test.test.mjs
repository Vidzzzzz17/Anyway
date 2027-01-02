import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import test from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { ProjectTestRunner } from "../electron/services/project-test.mjs";

async function fixture(t, { timeoutMs, testBody } = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-test-approval-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const write = async (name, content) => fs.writeFile(path.join(root, name), content);
  await write("package.json", JSON.stringify({
    name: "synthetic-test-only",
    scripts: { test: "node check.mjs", pretest: "node hook.mjs", posttest: "node hook.mjs" },
  }));
  await write("hook.mjs", "import fs from 'node:fs'; fs.writeFileSync('hook-ran.txt', 'unexpected');\n");
  await write("check.mjs", testBody ?? "import fs from 'node:fs';\nconst text=fs.readFileSync('value.ts','utf8');\nconsole.log(text.trim());\nprocess.exitCode=text.includes('true')?0:7;\n");
  await write("value.ts", "export const correct = false;\n");
  const runner = new ProjectTestRunner(() => root, { timeoutMs });
  t.after(() => runner.dispose());
  return { root, write, runner };
}

test("review is non-executing; each new approval runs the actual test, with lifecycle hooks skipped", async (t) => {
  const { root, write, runner } = await fixture(t);
  const review = await runner.preview(1);
  assert.equal(review.script, "node check.mjs");
  assert.equal(runner.isRunning(), false);
  await assert.rejects(runner.run(2, review.token), /Review the project/);
  const failure = await runner.run(1, review.token);
  assert.equal(failure.status, "failed");
  assert.equal(failure.exitCode, 7);
  assert.match(failure.output, /correct = false/);
  await assert.rejects(runner.run(1, review.token), /Review the project/);
  await write("value.ts", "export const correct = true;\n");
  const pass = await runner.run(1, (await runner.preview(1)).token);
  assert.equal(pass.status, "passed");
  assert.equal(pass.exitCode, 0);
  assert.match(pass.output, /correct = true/);
  await assert.rejects(fs.stat(path.join(root, "hook-ran.txt")), { code: "ENOENT" });
});

test("rejects a changed manifest and does not start its replacement script", async (t) => {
  const { root, write, runner } = await fixture(t);
  const review = await runner.preview(1);
  await write("package.json", JSON.stringify({ scripts: { test: "node hook.mjs" } }));
  await assert.rejects(runner.run(1, review.token), /workspace or package\.json changed/);
  await assert.rejects(fs.stat(path.join(root, "hook-ran.txt")), { code: "ENOENT" });
});

test("bounds output and separates it from the exit status", async (t) => {
  const { runner } = await fixture(t, { testBody: "console.log('x'.repeat(170_000) + 'LAST-LINE');\n" });
  const result = await runner.run(1, (await runner.preview(1)).token);
  assert.equal(result.status, "passed");
  assert.equal(result.truncated, true);
  assert.ok(result.output.length <= 64 * 1024);
  assert.match(result.output, /LAST-LINE/);
});

test("can explicitly stop an active approved test", async (t) => {
  const { root, runner } = await fixture(t, {
    testBody: "import fs from 'node:fs';fs.writeFileSync('test-started.txt','started');setInterval(()=>{}, 100);\n",
  });
  const promise = runner.run(1, (await runner.preview(1)).token);
  try {
    let running = false;
    for (let tries=0; tries<160; tries++) {
      try { await fs.stat(path.join(root, "test-started.txt"));running = true;break; } catch { await sleep(40); }
    }
    assert.equal(running, true);
    assert.equal(runner.stop(2), false);
    assert.equal(runner.stop(1), true);
    assert.equal((await promise).status, "cancelled");
  } finally {
    runner.dispose();
  }
});

test("times out without an additional user gesture", async (t) => {
  const { runner } = await fixture(t, { timeoutMs: 500, testBody: "setInterval(()=>{}, 100);\n" });
  const result = await runner.run(1, (await runner.preview(1)).token);
  assert.equal(result.status, "timed-out");
});

test("the approved npm subprocess does not inherit an app-only token", async (t) => {
  const name = "ANYWAY_TEST_FIXTURE_PROVIDER_TOKEN";
  const previous = process.env[name];
  process.env[name] = "fixture-sentinel-not-readable-by-project-test";
  t.after(() => {
    if (previous === undefined) delete process.env[name];
    else process.env[name] = previous;
  });
  const { runner } = await fixture(t, {
    testBody: "const exposed = Boolean(process.env.ANYWAY_TEST_FIXTURE_PROVIDER_TOKEN); console.log(exposed ? 'TOKEN_PRESENT' : 'TOKEN_ABSENT'); process.exitCode = exposed ? 1 : 0;\n",
  });
  const result = await runner.run(1, (await runner.preview(1)).token);
  assert.equal(result.status, "passed");
  assert.match(result.output, /TOKEN_ABSENT/);
  assert.doesNotMatch(result.output, /TOKEN_PRESENT|fixture-sentinel/);
});

test("typecheck runs only the selected, approved script and returns a source location", async (t) => {
  const { root, write, runner } = await fixture(t);
  const check = "node types.mjs";
  await write("package.json", JSON.stringify({
    scripts: { test: "node hook.mjs", typecheck: check, pretypecheck: "node hook.mjs" },
  }));
  await write("types.mjs", "console.log(\"value.ts(1,14): error TS2322: Type mismatch.\");process.exitCode=2;");
  await assert.rejects(runner.preview(1, "build"), /Unsupported/);
  const reviewed = await runner.preview(1, "typecheck");
  assert.equal(reviewed.command, "npm --ignore-scripts run typecheck");
  assert.equal(reviewed.script, check);
  const result = await runner.run(1, reviewed.token);
  assert.equal(result.status, "failed");
  assert.equal(result.exitCode, 2);
  assert.deepEqual(result.locations.map(({ relative, line, column }) => [relative, line, column]),
    [["value.ts", 1, 14]]);
  await assert.rejects(fs.stat(path.join(root, "hook-ran.txt")), { code: "ENOENT" });
});
test("suite discovers only supported checks and revokes unused approvals after failure", async (t) => {
  const { write, runner, root } = await fixture(t);
  await write("package.json", JSON.stringify({ scripts: {
    test: "node check.mjs", typecheck: "node --version", lint: "node hook.mjs",
    build: "node hook.mjs", deploy: "node hook.mjs", pretypecheck: "node hook.mjs",
  } }));
  const suite = await runner.previewSuite("window");
  assert.deepEqual(suite.map((item) => item.kind), ["typecheck", "test", "lint", "build"]);
  await assert.rejects(runner.run("another", suite[0].token), /Review/);
  assert.equal((await runner.run("window", suite[0].token)).status, "passed");
  await assert.rejects(runner.run("window", suite[0].token), /Review/);
  assert.equal((await runner.run("window", suite[1].token)).status, "failed");
  await assert.rejects(runner.run("window", suite[2].token), /Review/);
  await assert.rejects(fs.stat(path.join(root, "hook-ran.txt")), { code: "ENOENT" });
});

test("suite requires a new review when a prior step changes the manifest", async (t) => {
  const { write, runner, root } = await fixture(t);
  await write("package.json", JSON.stringify({ scripts: { typecheck: "node change.mjs", test: "node check.mjs" } }));
  await write("change.mjs", "import fs from 'node:fs'; fs.writeFileSync('package.json', JSON.stringify({scripts:{test:'node hook.mjs'}}));");
  const [first, second] = await runner.previewSuite(1);
  assert.equal((await runner.run(1, first.token)).status, "passed");
  await assert.rejects(runner.run(1, second.token), /changed/);
  await assert.rejects(fs.stat(path.join(root, "hook-ran.txt")), { code: "ENOENT" });
});

test("new review invalidates old tokens and a suite can omit unselected commands", async (t) => {
  const { write, runner, root } = await fixture(t);
  await write("package.json", JSON.stringify({ scripts: { test: "node hook.mjs", lint: "node --version" } }));
  const old = await runner.preview(1);
  const [, lint] = await runner.previewSuite(1);
  await assert.rejects(runner.run(1, old.token), /Review/);
  assert.equal((await runner.run(1, lint.token)).status, "passed");
  await assert.rejects(fs.stat(path.join(root, "hook-ran.txt")), { code: "ENOENT" });
  await write("package.json", JSON.stringify({ scripts: { deploy: "node hook.mjs" } }));
  await assert.rejects(runner.previewSuite(1), /Add a typecheck/);
});
