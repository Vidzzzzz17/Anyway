import test from "node:test";
import assert from "node:assert/strict";
import fsp from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { isDownloadHost, downloadVerified, hashFile, buildLaunchArgs, EmbeddedEngine, EMBEDDED_MODEL, ASSETS } from "../electron/services/embedded-engine.mjs";

async function fixture(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "embedded-engine-test-"));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  return dir;
}
const bytes = Buffer.from("trusted fixture bytes");
const sha = createHash("sha256").update(bytes).digest("hex");
const asset = { url: "https://huggingface.co/example/model", sha256: sha, maxSize: 1024 };
test("fixed sources accept only HTTPS official download hosts and reject credentials, ports, lookalikes, and arbitrary URLs", () => {
  for (const a of ASSETS) assert(isDownloadHost(a.url));
  assert(isDownloadHost("https://cas-bridge.xethub.hf.co/example"));
  assert(isDownloadHost("https://release-assets.githubusercontent.com/example"));
  for (const url of ["http://github.com/x","https://github.com.evil.test","https://evil.test","https://user:secret@github.com/x","https://huggingface.co:4343/x","https://evil.test/?github.com"]) assert(!isDownloadHost(url));
});
test("valid download uses bounded stream and pinned checksum; existing destination cannot be silently replaced", async t => {
  const d=await fixture(t), target=path.join(d,"model.gguf");
  const fetchImpl=async(url,options)=>{assert.equal(options.redirect,"manual");assert(!options.headers);return new Response(bytes,{headers:{"content-length":String(bytes.length)}})};
  await downloadVerified(asset,target,{fetchImpl});
  assert.equal(await hashFile(target,1024),sha);
  await assert.rejects(downloadVerified(asset,target,{fetchImpl}), /EEXIST/);
  assert.deepEqual(await fsp.readdir(d),["model.gguf"]);
});
test("wrong digest, oversized download, unapproved redirect and aborted stream leave no published artifact", async t => {
  const d=await fixture(t), target=path.join(d,"model.gguf");
  await assert.rejects(downloadVerified(asset,target,{fetchImpl:async()=>new Response("tampered")}), /SHA-256/);
  await assert.rejects(downloadVerified({...asset,maxSize:1},target,{fetchImpl:async()=>new Response(bytes)}), /size limit/);
  await assert.rejects(downloadVerified(asset,target,{fetchImpl:async()=>new Response(null,{status:302,headers:{location:"https://evil.test"}})}),/unapproved host/);
  const c=new AbortController();c.abort();
  await assert.rejects(downloadVerified(asset,target,{signal:c.signal,fetchImpl:async()=>new Response(bytes)}));
  assert.deepEqual(await fsp.readdir(d),[]);
});
test("local provider never downloads automatically or launches on unsupported platforms", async t => {
  const d=await fixture(t); let calls=0;
  const engine=new EmbeddedEngine(d,{platform:"linux",arch:"x64",fetchImpl:async()=>{calls++;throw new Error("network")}});
  const s=await engine.status();assert.equal(s.supported,false);assert.equal(s.downloaded,false);
  assert.equal(await engine.chat("s","p",{warmOnly:true}),"");
  await assert.rejects(engine.install(),/Windows x64/);
  await assert.rejects(engine.start(),/Windows x64/);
  assert.equal(calls,0);
});
test("local requests use only authenticated loopback, never redirect, and do not accept model/URL overrides", async t => {
  const d=await fixture(t);let calls=0;
  const engine=new EmbeddedEngine(d,{platform:"win32",arch:"x64",fetchImpl:async(url,options)=>{
    calls++;assert.equal(url,"http://127.0.0.1:49123/v1/chat/completions");assert.equal(options.redirect,"error");
    assert.equal(options.headers.Authorization,"Bearer key"); const body=JSON.parse(options.body);
    assert.equal(body.model,EMBEDDED_MODEL);assert.equal(body.messages[1].content,"private code");
    return new Response(JSON.stringify({choices:[{message:{content:"answer"},finish_reason:"stop"}]}));
  }});
  engine.session={origin:"http://127.0.0.1:49123",key:"key"};
  engine.process={exitCode:null,kill(){}};
  assert.equal(await engine.chat("system","private code",{model:"unexpected",url:"https://evil.test"}),"answer");assert.equal(calls,1);
  engine.stop();assert(!engine.session);
});
test("launch is CPU-only, random-key capable and localhost-only with no web UI", () => {
  const args=buildLaunchArgs("C:\\a model.gguf",53123,"random-key",4);
  assert.equal(args[args.indexOf("--host")+1],"127.0.0.1");assert.equal(args[args.indexOf("--api-key")+1],"random-key");
  assert.equal(args[args.indexOf("--n-gpu-layers")+1],"0");assert(args.includes("--no-webui"));assert(!args.includes("--agent"));assert(!args.includes("--connect"));
});
