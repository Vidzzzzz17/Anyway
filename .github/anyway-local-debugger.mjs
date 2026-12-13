import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const base = mkdtempSync(join(process.env.RUNNER_TEMP, "debug-ui-"));
const project = join(base, "fixture");
const profile = join(base, "profile");
mkdirSync(project);
mkdirSync(profile);
const marker = join(project, "ran.txt");
writeFileSync(join(project, "fixture.mjs"), [
  'import { writeFileSync } from "node:fs";',
  'function add(value) {',
  '  const next = value + 1;',
  '  return next;',
  '}',
  'const answer = add(9);',
  'writeFileSync("ran.txt", String(answer));',
  'console.log("debug fixture", answer);',
  '',
].join("\n"));
writeFileSync(join(profile, "settings.json"), JSON.stringify({ autoOpenFolder: true, lastFolder: project }));
const child = spawn(process.argv[2], ["--remote-debugging-port=9235", "--remote-debugging-address=127.0.0.1"], {
  windowsHide: true, env: { ...process.env, ANYWAY_USER_DATA: profile }, stdio: "inherit",
});
child.once("error", error => console.error(error.message));
let socket;
async function until(read, label, timeout = 15_000) {
  let last;
  for (const start = Date.now(); Date.now() - start < timeout; ) {
    try { const value = await read(); if (value) return value; }
    catch (error) { last = error.message; }
    await delay(100);
  }
  throw new Error(label + (last ? ": " + last : ""));
}
try {
  const page = await until(async () => (await (await fetch("http://127.0.0.1:9235/json/list")).json())
    .find((entry) => entry.type === "page" && entry.url.startsWith("file:")), "packaged editor did not open", 30_000);
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  const pending = new Map();
  let seq = 0;
  socket.addEventListener("message", (event) => {
    const result = JSON.parse(event.data);
    const job = pending.get(result.id);
    if (!job) return;
    pending.delete(result.id);
    clearTimeout(job.timer);
    if (result.error) job.reject(new Error(result.error.message));
    else job.resolve(result.result);
  });
  const command = (method, params) => new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error("Installed editor did not respond.")); }, 4_000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await command("Runtime.evaluate", { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };
  const click = (selector, label) => until(() => evaluate(
    "(()=>{const e=[...document.querySelectorAll(" + JSON.stringify(selector) + ")].find(x=>x.textContent.trim().includes(" + JSON.stringify(label) + ")&&!x.disabled);if(!e)return false;e.click();return true})()"),
    "control not found: " + label);
  const dialog = "dialog[aria-labelledby=project-debug-title]";
  const button = (label) => click(dialog + " button", label);
  const status = (label) => until(() => evaluate("document.querySelector(" + JSON.stringify(dialog + " [role=status]") + ")?.textContent.startsWith(" + JSON.stringify(label) + ")"), "debug status not " + label);
  const frame = (label) => until(() => evaluate("[...document.querySelectorAll(" + JSON.stringify(dialog + " .project-test-frame") + ")].some(e=>e.textContent.includes(" + JSON.stringify(label) + "))"), "no stack frame " + label);
  const open = async () => {
    await click(".menu-trigger", "Run");
    await click(".menu-item", "Debug saved JavaScript file");
  };
  const review = async () => {
    assert.equal(await evaluate(String.raw`(()=>{const e=document.querySelector('[aria-label="Breakpoint line"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,"6");
      e.dispatchEvent(new Event("input",{ bubbles:true })); return true;})()`), true);
    await button("Review launch");
    await until(() => evaluate("document.querySelector('[aria-label=\"Debugger launch details\"]')?.textContent.includes('line 6')"), "breakpoint line was not reviewed");
  };
  await click(".tree-row", "fixture.mjs");
  await until(() => evaluate("document.querySelector('.tab.is-active')?.textContent.includes('fixture.mjs')"), "saved script did not open");
  await open();
  await review();
  await button("Cancel");
  assert.equal(existsSync(marker), false);
  await open();
  await review();
  await button("Start debugging");
  await status("Paused");
  if (!await evaluate("document.querySelector(\'" + dialog + " .project-test-frame\')?.textContent.includes(\'fixture.mjs:6\')")) await button("Continue");
  await frame("fixture.mjs:6");
  await button("Step in");
  await frame("add · fixture.mjs:3");
  await click(dialog + " .project-test-frame", "add · fixture.mjs:3");
  await until(() => evaluate("document.querySelector('.cm-activeLine')?.textContent.includes('const next')"), "paused stack frame did not open exact source line");
  await button("Step over");
  await frame("add · fixture.mjs:4");
  await button("Step out");
  await until(() => evaluate("(()=>{const top=document.querySelector(\'" + dialog + " .project-test-frame\')?.textContent;return !!top && !top.includes(\'add ·\') && /fixture\\.mjs:[67]/.test(top)})()"), "step out did not return to the caller");
  await button("Continue");
  await status("Finished");
  assert.equal(existsSync(marker), true);
  await until(() => evaluate("document.querySelector(" + JSON.stringify(dialog + " .terminal-output") + ")?.textContent.includes('debug fixture 10')"), "actual Node output missing");
  await button("Close");
  await open();
  await review();
  await button("Start debugging");
  await status("Paused");
  await button("Stop");
  await status("Stopped");
  console.log("PASS installed Windows Node debugger: approval, breakpoint, step in/over/out, source stack, output, stop");
} finally {
  socket?.close();
  if (child.pid) try { execFileSync("taskkill.exe", ["/T", "/F", "/PID", String(child.pid)], { stdio:"ignore" }); } catch { child.kill(); }
}
