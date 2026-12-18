import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { listWorkspaceEntries, rankWorkspaceFiles } from "../electron/services/workspace-context.mjs";
async function fixture(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-context-"));
  t.after(() => fs.rm(base, {recursive:true,force:true}));
  const root = path.join(base,"project"), outside = path.join(base,"outside");
  await fs.mkdir(root); await fs.mkdir(outside);
  const workspace = {root,realRoot:await fs.realpath(root)};
  await fs.writeFile(path.join(root,"query.txt"),"example query query");
  await fs.writeFile(path.join(outside,"private-query.txt"),"example query query query query");
  await fs.symlink(outside,path.join(root,"linked"),process.platform==="win32"?"junction":"dir");
  return {root,outside,workspace};
}
test("file tree and agent context skip linked entries and outside paths",async t=>{
  const {root,outside,workspace}=await fixture(t);
  const entries=await listWorkspaceEntries(workspace,root);
  assert.deepEqual(entries.map(e=>e.name),["query.txt"]);
  await assert.rejects(listWorkspaceEntries(workspace,path.join(root,"linked")),/linked/i);
  await assert.rejects(listWorkspaceEntries(workspace,outside),/outside/i);
  assert.deepEqual((await rankWorkspaceFiles(workspace,"query",4,new Set())).map(x=>x.relative),["query.txt"]);
});
test("discard context after workspace switch; ignore oversized and non-UTF-8 content",async t=>{
  const {root,workspace}=await fixture(t);
  await fs.writeFile(path.join(root,"query-binary.txt"),Buffer.from([255,255,255]));
  await fs.writeFile(path.join(root,"query-large.txt"),"query".repeat(50000));
  assert.deepEqual((await rankWorkspaceFiles(workspace,"query",4,new Set())).map(x=>x.relative),["query.txt"]);
  let calls=0;
  assert.deepEqual(await rankWorkspaceFiles(workspace,"query",4,new Set(),()=>++calls<6),[]);
  await assert.rejects(listWorkspaceEntries(workspace,root,()=>false),/workspace changed/i);
});
