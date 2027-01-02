import { registerHooks, createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import os from 'node:os';
import assert from 'node:assert/strict';
// Run from desktop with Node 24, Playwright and Google Chrome installed.
// The production UI uses real file and agent services behind a test IPC bridge.
// No provider requests leave the process. Native window behavior needs npm run smoke.
const { chromium } = createRequire(import.meta.url)(process.env.PLAY || 'playwright');
const hooks = registerHooks({ resolve(s, c, n) {
        if (s === 'electron')
            return { shortCircuit: true, url: "data:text/javascript,export const dialog = {}" };
        if (s === './settings.mjs')
            return { shortCircuit: true, url: "data:text/javascript,export const getProviderKey=()=> 'fixture',getApiKey=()=>'',publicSettings=()=>({})" };
        return n(s, c);
    } });
const load = (p) => import(pathToFileURL(path.resolve('electron/services/' + p + '.mjs')));
const files = await load('files'), ai = await load('ai'), app = await load('app-scaffold');
hooks.deregister();
let root;
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true, args: ['--allow-file-access-from-files'] });
let page;
try {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'anyway-ui-'));
    page = await browser.newPage({ viewport: { width: 1280, height: 780 } });
    page.setDefaultTimeout(10000);
    page.on('pageerror', e => console.log("ERROR", e.message.slice(0, 260)));
    page.on('console', c => { if (c.type() === 'error')
        console.log('Console', c.text().slice(0, 250)); });
    const settings = { theme: 'light', autoOpenFolder: true, lastFolder: root, model: 'gemini-3.5-flash-lite', provider: 'gemini', geminiKeySet: true, defaultMode: 'Agent', fontSize: 13, recentFolders: [] };
    const calls = [];
    const providerRequests = [];
    let submitted;
    let queued;
    globalThis.fetch = async (_, init) => {
        let request = JSON.parse(JSON.parse(init.body).messages[1].content);
        providerRequests.push(request);
        if (request.request.includes("busy"))
            return Response.json([{ error: { status: "UNAVAILABLE" } }], { status: 503 });
        return Response.json({ choices: [{ message: { content: JSON.stringify({ action: "final", summary: "4", plan: ["Check the sum."], files: [] }) } }] });
    };
    await page.exposeFunction('invokeDesktop', async (s, ...args) => {
        calls.push(s);
        switch (s) {
            case 'settings.get': return settings;
            case 'app.info': return { version: '0.2.2' };
            case 'ai.models': return { models: [{ id: settings.model, provider: 'gemini', name: 'Gemini 3.5 Flash-Lite', free: true }], ollama: { available: false }, providers: [] };
            case 'dialog.openFolderAt': return { ...await files.openFolderAt(root), name: 'Studio' };
            case 'git.status': return { isRepo: false, files: [], branch: '' };
            case 'updates.status': return { status: 'idle' };
            case 'preview.status': return { status: 'stopped', output: [] };
            case 'fs.create': return files.createEntry(...args);
            case 'fs.write': return files.writeFile(...args);
            case 'fs.read': return files.readFile(...args);
            case 'fs.search': return files.search(...args);
            case 'settings.setPreference': return Object.assign(settings, args[0]);
            case 'fs.list': return files.listDir(root);
            case 'fs.listAll': return files.listAll();
            case 'fs.applyReviewed': return files.applyReviewed(args[0]);
            case 'workspace.inspect': return app.inspectWorkspace(root);
            case 'workspace.scaffoldPlan': return app.planAppScaffold(root, args[0]);
            case 'workspace.verificationPlan': return { checks: [] };
            case 'queue.add':
                queued = { ...args[0], id: "queued-ui" };
                return queued;
            case 'ai.agent':
                submitted = args[0];
                return ai.agentPropose(args[0]);
            case 'ai.cancel':
            case 'window.isMaximized': return false;
            default: return null;
        }
    });
    await page.addInitScript(() => {
        window.anyway = new Proxy({ platform: 'win32' }, { get: (o, k) => o[k] ?? new Proxy({}, { get: (_, m) => m.startsWith('on') ? () => () => { } : (...a) => window.invokeDesktop(k + '.' + m, ...a) }) });
    });
    await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);
    const click = t => page.getByRole('button', { name: t, exact: true }).first().click();
    const type = async (t) => { await page.locator('.composer-input').fill(t); await page.locator('.composer-input').press('Enter'); };
    const wait = t => page.getByText(t, { exact: false }).first().waitFor();
    await wait('Build an app');
    await click("Build an app");
    await wait('Starter blueprint');
    await click("Plan");
    assert.equal(await page.getByText('Starter blueprint', { exact: false }).count(), 0);
    calls.length = 0;
    await type('Do not read files. What is 2+2?');
    await wait('Check the sum.');
    assert(!calls.some(k => /inspect|research|fs\.rank|fs\.read/.test(k)), JSON.stringify(calls));
    await type('2+2');
    await wait('Use plan in Build');
    await click('Use plan in Build');
    assert.match(await page.locator('.composer-input').inputValue(), /Implement this plan/);
    await click('Plan');
    await type('busy');
    await wait('temporarily unavailable');
    assert.deepEqual(providerRequests.at(-1).previousTurns.map(turn => turn.request), ["2+2"]);
    await type("Do not read files. What is 2+2?");
    await wait('Check the sum.');
    assert(!providerRequests.at(-1).previousTurns?.length);
    await click('Build');
    const exact = "Create test.txt containing hello";
    await page.locator(".composer-input").fill(exact);
    await click("Add to queue");
    await wait("Queued task");
    assert.equal(queued.prompt, exact);
    assert.deepEqual(await fs.readdir(root), []);
    await page.locator(".composer-input").press("Enter");
    await wait('Proposed changes');
    assert.equal(submitted.queueId, queued.id);
    assert.deepEqual(await fs.readdir(root), []);
    await click("Review diff");
    await wait('hello');
    await click("Accept");
    await wait("Undo last change");
    assert.equal(await fs.readFile(path.join(root, 'test.txt'), 'utf8'), 'hello');
    await click('Undo last change');
    await wait('Undid changes');
    assert.deepEqual(await fs.readdir(root), []);
    await page.setViewportSize({ width: 980, height: 620 });
    await page.keyboard.press('Control+n');
    await wait('Build an app');
    await click('Build an app');
    await wait('Starter blueprint');
    await click('Review 3 files');
    await wait('Proposed changes');
    await click("Preview layout");
    const frame = page.frameLocator('iframe[title="Proposed layout"]');
    await frame.locator("h1").waitFor();
    assert.equal(await frame.locator("script").count(), 0);
    await click("Phone");
    assert.equal(await page.locator('iframe[title="Proposed layout"]').evaluate(el => el.clientWidth), 390);
    await click("Close layout");
    await page.getByRole("checkbox", { name: "Include app.js" }).first().uncheck();
    await click("Accept selected (2)");
    await wait("Undo last change");
    const created = await fs.readdir(root);
    assert.equal(created.length, 2);
    assert(!created.includes("app.js"));
    console.log("PASS phone preview and partial acceptance");
    await page.locator('[title="New file"]').click();
    await page.locator('#new-entry-name').fill('manual.txt');
    await page.locator('#new-entry-name').press('Enter');
    await page.locator('.cm-content').click();
    await page.keyboard.type('editor-save-probe');
    await page.keyboard.press('Control+s');
    await assert.doesNotReject(async () => {
        for (let attempt = 0; attempt < 60; attempt++) {
            if ((await fs.readFile(path.join(root, 'manual.txt'), 'utf8')) === 'editor-save-probe')
                return;
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        throw new Error('File did not save in time');
    });
    assert.equal(await fs.readFile(path.join(root, 'manual.txt'), 'utf8'), 'editor-save-probe');
    await page.keyboard.press('Control+w');
    await page.locator('.tree-row').filter({ hasText: 'manual.txt' }).click();
    await page.locator('.cm-content').getByText('editor-save-probe').first().waitFor();
    await page.keyboard.press('Control+Shift+f');
    await page.getByPlaceholder('Search saved files').fill('editor-save-probe');
    await page.locator('.search-result-line').filter({ hasText: 'editor-save-probe' }).waitFor();
    await page.keyboard.press("Control+,");
    await click('Appearance');
    await click('Dark');
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await click('Light');
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    console.log('PASS light/dark toggle');
    console.log("PASS editor create/save/reopen/search");
    console.log("PASS UI Build/Plan/no-read/503/create/review/accept/undo/starter");
}
catch (e) {
    console.log(e.message, await page?.locator('body').innerText().then(x => x.slice(0, 650)));
    process.exitCode = 1;
}
finally {
    files.stopWatch();
    await browser.close();
    if (root)
        await fs.rm(root, { recursive: true, force: true });
}
