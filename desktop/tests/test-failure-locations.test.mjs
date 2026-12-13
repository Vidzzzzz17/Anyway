import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { testFailureLocations } from "../electron/services/test-failure-locations.mjs";

test("returns real workspace file locations, preserves coordinates, and de-duplicates", async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-stack-"));
  t.after(() => fs.rm(tmp, {recursive:true,force:true}));
  const root = await fs.realpath(tmp);
  const target = path.join(root, "local test.ts");
  await fs.writeFile(target, "\nconst test = true;\n");
  const location = pathToFileURL(target).href + ":2:7";
  const report = "Error: failed\n#     at Object.test (" + location + ")\n    at " + location;
  assert.deepEqual(await testFailureLocations(root,report), [
    { path: target, relative: "local test.ts", line: 2, column: 7, text: "" },
  ]);
});

test("leaves external, generated, remote and missing stack paths inert", async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-stack-"));
  t.after(() => fs.rm(tmp, {recursive:true,force:true}));
  const real = await fs.realpath(tmp);
  const root = path.join(real, "project");
  const ignored = path.join(root, "node_modules");
  const external = path.join(real, "external");
  await fs.mkdir(ignored,{recursive:true});
  await fs.mkdir(external);
  await fs.writeFile(path.join(ignored,"ignored.js"),"");
  await fs.writeFile(path.join(external,"no.js"),"");
  const alias = path.join(root,"outside");
  const linked = await fs.symlink(external,alias,"junction").then(()=>true,()=>false);
  const frames = ["node:internal/test_runner:1:1","https://test.invalid/x.js:1:1","file://server.invalid/x.js:1:1", "./missing.js:1:1", "./node_modules/ignored.js:1:1", pathToFileURL(path.join(external,"no.js")).href+":1:1"];
  if (linked) frames.push(pathToFileURL(path.join(alias,"no.js")).href+":1:1");
  assert.deepEqual(await testFailureLocations(root, frames.map(frame=>"    at "+frame).join("\n")),[]);
});

test("recognizes standard Node TAP stack entries without an at prefix", async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-tap-frames-"));
  t.after(() => fs.rm(tmp, {recursive:true,force:true}));
  const root = await fs.realpath(tmp);
  const target = path.join(root, "test.mjs");
  await fs.writeFile(target, "test('demo', () => assert.fail());\n");
  const frame = "TestContext.<anonymous> (" + pathToFileURL(target).href + ":1:20)";
  const output = ["not ok 1 - demo", "  stack: |-", "    "+frame, "    Test.run (node:internal/test_runner/test:1:1)", "  ...", "    "+frame].join("\n");
  assert.deepEqual(await testFailureLocations(root,output), [
    { path: target, relative: "test.mjs", line: 1, column: 20, text: "" },
  ]);
});
