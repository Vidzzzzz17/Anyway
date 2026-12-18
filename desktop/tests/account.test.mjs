import {test} from "node:test";import assert from "node:assert/strict";
import {createAccountService,verificationUrl} from "../electron/services/account.mjs";
const initial={verification_uri:verificationUrl,device_code:"private-device",user_code:"ABCD-1234",interval:5,expires_in:900};
const response=body=>({ok:true,json:async()=>body});
test("guest makes no network calls",async()=>{const a=createAccountService({request:()=>{throw Error("network")}});assert.equal((await a.start()).configured,false);assert.equal((await a.status()).user,null)});
test("fixed endpoints, timed polling and no token in snapshot",async()=>{
 let tick=0,calls=[],queue=[initial,{error:"authorization_pending"},{error:"slow_down"},{access_token:"secret-token",scope:"",token_type:"bearer"},{login:"test-user",id:7}];
 const a=createAccountService({clientId:"test_client",now:()=>tick,request:async(url,opt)=>{calls.push([url,opt]);return response(queue.shift())}});
 assert.equal((await a.start()).code,"ABCD-1234");assert.equal(calls.length,1);
 assert.equal(calls[0][1].body.get("scope"),"");assert.equal(calls[0][1].redirect,"error");
 tick=4999;await a.status();assert.equal(calls.length,1);
 tick=5000;await a.status();assert.equal(calls.length,2);
 tick=10000;await a.status();assert.equal(calls.length,3);
 tick=15000;await a.status();assert.equal(calls.length,3);
 tick=20000;const s=await a.status();assert.equal(s.user.login,"test-user");assert.equal(calls[4][0],"https://api.github.com/user");assert.equal(calls[4][1].headers.Authorization,"Bearer secret-token");assert.doesNotMatch(JSON.stringify(s),/secret-token|private-device/);assert.equal(a.logout().user,null);
});
test("reject overbroad token and untrusted verification target",async()=>{
 let tick=0,queue=[{...initial,verification_uri:"https://evil.test"},initial,{access_token:"secret",scope:"repo",token_type:"bearer"}];
 const a=createAccountService({clientId:"test_client",now:()=>tick,request:async()=>response(queue.shift())});
 assert.equal((await a.start()).code,null);assert.equal((await a.start()).code,"ABCD-1234");tick=5000;assert.equal((await a.status()).user,null);assert.equal(a.snapshot().code,null);
});
test("cancel invalidates in-flight provider reply",async()=>{let deliver;const a=createAccountService({clientId:"test_client",request:()=>new Promise(r=>{deliver=r})});const promise=a.start();a.cancel();deliver(response(initial));assert.equal((await promise).code,null);});
