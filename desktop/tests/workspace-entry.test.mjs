import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createWorkspaceEntry } from "../electron/services/workspace-entry.mjs";

test("exclusive create keeps existing bytes and rejects duplicate concurrent requests", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-create-"));
  t.after(() => fs.rm(root, {recursive:true,force:true}));
  const target = path.join(root, "same.txt");
  await fs.writeFile(target, "keep this");
  await assert.rejects(createWorkspaceEntry(root, root, "same.txt", "file"), /already exists/);
  assert.equal(await fs.readFile(target,"utf8"),"keep this");
  const results = await Promise.allSettled([1,2].map(() => createWorkspaceEntry(root, root, "new.txt", "file")));
  assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
  assert.match(results.find(r=>r.status==="rejected").reason.message,/already exists/);
  assert.equal(await fs.readFile(path.join(root,"new.txt"),"utf8"),"");
  const folder=await createWorkspaceEntry(root,root,"sub","dir");
  assert.equal((await fs.stat(folder.path)).isDirectory(),true);
});
test("outside linked parent, invalid names, and switched workspace are denied", async t => {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),"anyway-create-"));
  const outside=await fs.mkdtemp(path.join(os.tmpdir(),"anyway-outside-"));
  t.after(()=>Promise.all([root,outside].map(dir=>fs.rm(dir,{recursive:true,force:true}))));
  const link=path.join(root,"link");
  await fs.symlink(outside,link,process.platform==="win32"?"junction":"dir");
  await assert.rejects(createWorkspaceEntry(root,link,"leak.txt","file"),/outside/);
  await assert.rejects(fs.stat(path.join(outside,"leak.txt")),{code:"ENOENT"});
  for (const name of ["..","CON.txt","foo:bar","trailing.","a/b","x\\y"])
    await assert.rejects(createWorkspaceEntry(root,root,name,"file"),/valid Windows/);
  await assert.rejects(createWorkspaceEntry(root,root,"switched.txt","file",()=>false),/workspace changed/);
  await assert.rejects(fs.stat(path.join(root,"switched.txt")),{code:"ENOENT"});
});
