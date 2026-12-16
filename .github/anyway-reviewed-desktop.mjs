import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const base = mkdtempSync(join(process.env.RUNNER_TEMP, 'anyway-audit-'));
const project = join(base, 'fixture');
const profile = join(base, 'profile');
mkdirSync(project); mkdirSync(profile);
const file = (n) => join(project, n);
const original = 'export const CANDIDATE = "before";' + '\n';
const second = 'export const LABEL_TEST = "before";' + '\n';
const revised = 'export const CANDIDATE = "after";' + '\n';
const revised2 = 'export const LABEL_TEST = "after";' + '\n';
writeFileSync(file('sample.ts'), original);
writeFileSync(file('second.ts'), second);
writeFileSync(file('module-consumer.ts'), '');
mkdirSync(file('modules'));
writeFileSync(file('modules/local-helper.ts'), 'export const moduleProbe = true;\n');
writeFileSync(file('tab.ts'), '');
const identifierFixture = 'const invoiceSubtotal = 34;\n';
writeFileSync(file('ordinary-identifier.ts'), '');
writeFileSync(file('race.ts'), '\nexport const following = true;\n');
writeFileSync(file('escape.ts'), '');
const compiler = join(process.cwd(), 'desktop', 'node_modules', 'typescript', 'lib', 'tsc.js');
const typecheckScript = 'node "' + compiler + '" --pretty false --noEmit type-fixture.ts';
writeFileSync(file('type-fixture.ts'), 'export const amount: number = "bad";');
writeFileSync(file('package.json'), JSON.stringify({
  name: 'anyway-approval-fixture',
  private: true,
  scripts: { test: 'node --experimental-strip-types --test project-check.test.mjs', pretest: 'node pretest-fixture.mjs', typecheck: typecheckScript, pretypecheck: 'node pretest-fixture.mjs' },
}));
writeFileSync(file('project-check.test.mjs'), [
  'import test from "node:test";',
  'import assert from "node:assert/strict";',
  'import { appendFileSync } from "node:fs";',
  'import { CANDIDATE } from "./sample.ts";',
  'import { LABEL_TEST } from "./second.ts";',
  'appendFileSync("test-launch.log", CANDIDATE + "\\n");',
  'test("the reviewed export has the expected value", () => { assert.equal(CANDIDATE, "after"); assert.equal(LABEL_TEST, CANDIDATE); });',
  '',
].join('\n'));
writeFileSync(file('pretest-fixture.mjs'), "import fs from 'node:fs'; fs.writeFileSync('unapproved-hook.txt', 'unexpected');\n");
const originalTest = readFileSync(file('project-check.test.mjs'),'utf8');
execFileSync('git', ['init','-q'], {cwd:project});
writeFileSync(file('syntax.ts'), '// First line\nexport const start: number = 2;');
const paletteSource = 'export const first = 1;\nexport const second = 2;\n// ' + 'unbroken text '.repeat(35);
writeFileSync(file('palette-fixture.ts'), paletteSource);
const outlineSource = 'export const start = 0;\n\nexport class Maker {\n  run() { return 1; }\n}';
writeFileSync(file('outline-fixture.ts'), outlineSource);
writeFileSync(file('outline-source.ts'), 'export function historyProbe() { return 42; }');
writeFileSync(file('outline-usage.ts'), 'import { historyProbe } from "./outline-source";\nhistoryProbe();');
const searchSource = ['// before','//  ParityNeedle-1 parityNeedle-1 PartialParityNeedle-1',''].join('\n');
writeFileSync(file('workspace-search.txt'), searchSource);
writeFileSync(file('workspace-search-old.ts'), '// StaleParityTag');
execFileSync('git', ['add','.'], {cwd:project});
execFileSync('git', ['-c','user.name=CI','-c','user.email=ci@example.invalid','commit','-qm','fixture'], {cwd:project});

const checks = [];
const seen = [];
const mock = createServer(async (req,res) => {
  try {
    res.setHeader('Content-Type','application/json');
    if (req.url === '/api/tags') return res.end(JSON.stringify({models:[{name:'smoke-local:latest'}]}));
    if (req.url !== '/api/chat') { res.statusCode=404; return res.end('{}'); }
    let raw=''; for await (const chunk of req) raw+=chunk;
    const {messages,format}=JSON.parse(raw);
    const system=messages[0].content;
    const input=JSON.parse(messages.at(-1).content);
    let answer;
    if(system.includes('code completion engine')) {
      seen.push('completion');
      const before = input.before.trim();
      if (input.file === 'ordinary-identifier.ts') seen.push('identifier-source-reached-provider');
      if (input.file === 'module-consumer.ts') seen.push('project-source-reached-provider');

      if (before.endsWith('const old =') || before.endsWith('const esc =')) {
        const label = before.endsWith('const old =') ? 'old' : 'escape';
        seen.push(label+'-started');
        res.once('close',()=>{if(!res.writableEnded)seen.push(label+'-network-cancelled');});
        await delay(2200);
        if(res.destroyed) return;
        answer=' 1000;';
      } else if (before.endsWith('const new =')) {
        assert.match(input.after,/^\nexport const following = true;/);
        assert.equal(input.file,'race.ts');
        seen.push('following-context');
        answer=' 44;\nexport const following = true;';
      } else answer=before.endsWith('const probe =') ? ' 42;' : '';
    } else if (system.includes('focused inline edit')) {
      seen.push('inline-selection');
      assert.match(input.selected,/^export const CANDIDATE/);
      assert.equal(input.file, 'sample.ts');
      assert.equal(format.type, 'object');
      assert.deepEqual(format.required, ['replacement', 'summary']);
      assert.equal(input.files, undefined);
      answer={summary:'Inline fixture update',replacement:input.selected.replace('before','after')};
    } else if (input.request?.includes('Propose a new path')) {
      seen.push('unknown-target');
      answer={action:'final',summary:'Invalid target',plan:['Attempt a new path'],files:[{fileName:'new/sample.ts',content:revised}]};
    } else {
      const history=(input.observations??[]).join('\n');
      if(!input.observations?.length) {
        seen.push('search'); answer={action:'search',query:'CANDIDATE'};
      } else if(!history.includes('FILE sample.ts')) {
        assert.match(history,/MATCHES for CANDIDATE[\s\S]*sample\.ts/);
        seen.push('read-sample'); answer={action:'read',path:'sample.ts'};
      } else if(!history.includes('FILE second.ts')) {
        assert.match(input.files.find(item=>item.name==='sample.ts')?.content??'',/export const CANDIDATE/);
        seen.push('read-second'); answer={action:'read',path:'second.ts'};
      } else {
        assert.match(input.files.find(item=>item.name==='second.ts')?.content??'',/export const LABEL_TEST/);
        seen.push('two-file-proposal');
        answer={action:'final',summary:'Update both fixtures',plan:['Edit two imports'],files:[{fileName:'sample.ts',edits:[{before:'"before"',after:'"after"'}]},{fileName:'second.ts',edits:[{before:'"before"',after:'"after"'}]}]};
      }
    }
    res.end(JSON.stringify({message:{role:'assistant',content:typeof answer==='string'?answer:JSON.stringify(answer)}}));
  } catch(e) { console.error('MOCK FAILED',e.message); res.statusCode=500; res.end(JSON.stringify({error:e.message}));}
});
await new Promise(resolve=>mock.listen(0,'127.0.0.1',resolve));
writeFileSync(join(profile,'settings.json'), JSON.stringify({provider:'ollama',model:'smoke-local:latest',ollamaUrl:'http://127.0.0.1:'+mock.address().port,autoOpenFolder:true,lastFolder:project}));
const child=spawn(process.argv[2],['--remote-debugging-port=9234','--remote-debugging-address=127.0.0.1'],{windowsHide:true,env:{...process.env,ANYWAY_USER_DATA:profile},stdio:'inherit'});
let socket;
const until=async (f,label,ms=14000)=>{
  let last;
  for(let i=Date.now();Date.now()-i<ms;){try{const x=await f();if(x)return x;}catch(e){last=e.message;}await delay(170);}
  throw Error(label+(last?': '+last:''));
};
const report=(name)=>{ checks.push(name); console.log('PASS '+name); };
try {
  const page=await until(async()=> (await (await fetch('http://127.0.0.1:9234/json/list')).json()).find(x=>x.type==='page'&&x.url.startsWith('file:')),'packaged devtools did not open',30000);
  socket=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res,rej)=>{socket.addEventListener('open',res,{once:true});socket.addEventListener('error',rej,{once:true});});
  let id=0;const pending=new Map();
  socket.addEventListener('message',e=>{const m=JSON.parse(e.data);const cb=pending.get(m.id);if(cb){pending.delete(m.id);m.error?cb[1](Error(m.error.message)):cb[0](m.result);}});
  const cmd=(method,params={})=>new Promise((a,b)=>{const seq=++id;pending.set(seq,[a,b]); socket.send(JSON.stringify({id:seq,method,params}));});
  const val=async (expression)=>{const r=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
  const click=async (sel,contains)=>assert(await val('(()=>{const e=[...document.querySelectorAll('+JSON.stringify(sel)+')].find(x=>'+(contains?'x.textContent.includes('+JSON.stringify(contains)+')':'true')+');if(!e)return false;e.click();return true})()'),sel+' not found');
  const key=async (key,code,v,modifiers=0)=>{const args={key,code,windowsVirtualKeyCode:v,modifiers};await cmd('Input.dispatchKeyEvent',{type:'rawKeyDown',...args});await cmd('Input.dispatchKeyEvent',{type:'keyUp',...args});};
  const set=async(sel,value)=>assert(await val('(()=>{const e=document.querySelector('+JSON.stringify(sel)+');if(!e)return false;Object.getOwnPropertyDescriptor(e.tagName==="INPUT"?HTMLInputElement.prototype:HTMLTextAreaElement.prototype,"value").set.call(e,'+JSON.stringify(value)+');e.dispatchEvent(new Event("input",{bubbles:true}));return true})()'));
  const fresh=async (f, expected)=>until(()=>readFileSync(file(f),'utf8')===expected,'unexpected saved content for '+f);
  const phase=async(name,f)=>{try{await f();report(name);}catch(e){console.error('FAIL '+name+': '+e.message);return false;}return true;};
  const open=async (name)=>{await click('.tree-row',name);await until(()=>val('document.querySelector(".tab.is-active")?.textContent.includes('+JSON.stringify(name)+') && !!document.querySelector(".cm-content")'),'CodeMirror did not open '+name);};
  const editor=async()=>{
    await val('document.querySelector(".cm-content").focus()');
    await until(()=>val('document.activeElement === document.querySelector(".cm-content") && !!document.querySelector(".cm-focused")'), 'editor focus did not settle');
  };
  const has=sel=>val('!!document.querySelector('+JSON.stringify(sel)+')');
  const button=(text)=>click('.agent-card button',text);
  await until(()=>val('[...document.querySelectorAll(".tree-row")].some(x=>x.textContent.includes("sample.ts"))'),'workspace tree not shown');
  report('installed UI opened the synthetic project');
  await phase('Windows protected settings migration and key storage', async () => {
    const readSettingsFile = () => JSON.parse(readFileSync(join(profile,'settings.json'), 'utf8'));
    const migrated = readSettingsFile();
    assert.equal(Object.hasOwn(migrated, 'lastFolder'), false);
    assert.equal(Object.hasOwn(migrated, 'recentFolders'), false);
    assert.equal(typeof migrated.workspaceHistoryEnc, 'string');
    assert.equal(await val('window.anyway.settings.get().then(s => s.lastFolder)'),
      project);
    const key = 'anyway-ci-fake-key-never-sent';
    const saved = await val('window.anyway.settings.setKey("openrouter", '+JSON.stringify(key)+')');
    assert.equal(saved.openrouterKeySet, true);
    assert.equal(Object.hasOwn(saved, 'openrouterKeyEnc'), false);
    assert.equal(Object.hasOwn(saved, 'workspaceHistoryEnc'), false);
    const withKey = readSettingsFile();
    assert.equal(typeof withKey.openrouterKeyEnc, 'string');
    assert.equal(JSON.stringify(withKey).includes(key), false);
    await val('window.anyway.settings.clearKey("openrouter")');
    assert.equal(Object.hasOwn(readSettingsFile(), 'openrouterKeyEnc'), false);
  });
  await phase('Workspace Replace previews before write, supports Undo and rejects stale files', async () => {
    const a='replace-a.txt', b='replace-b.txt', needle='ReplaceMarker_143';
    writeFileSync(file(a),needle); writeFileSync(file(b),needle);
    await key('F','KeyF',70,10);
    const input='input[aria-label="Find in Files"]';
    await until(()=>has(input),'search panel did not open');
    await set(input,needle);
    await until(()=>val('document.querySelectorAll(".search-result").length === 2'),'expected two replacements');
    await click('.replace-panel summary');
    await set('#workspace-replacement','NewMarker_143');
    const preview=()=>click('.replace-panel button','Preview replacements');
    await preview();
    await until(async()=>{
      if (await val('document.body.textContent.includes("Save or discard open edits before replacing.")')) throw Error('The fixture has unsaved edits');
      return has('select[aria-label="Review affected file"]');
    },'review file picker not shown');
    await fresh(a,needle); await fresh(b,needle);
    await click('.diff-actions button','Accept all');
    await fresh(a,'NewMarker_143'); await fresh(b,'NewMarker_143');
    await until(()=>val('document.querySelector(".search-meta")?.textContent.trim() === "0 matches"'),'search did not refresh after Replace');
    await until(()=>has('.undo-chip'),'replace undo missing');
    await click('.undo-chip');
    await fresh(a,needle); await fresh(b,needle);
    await until(()=>val('!document.querySelector(".replace-panel button")?.disabled && document.querySelectorAll(".search-result").length === 2'),'search did not refresh after Undo');
    await preview();
    await until(()=>has('select[aria-label="Review affected file"]'),'second review did not open');
    writeFileSync(file(b),needle+' external edit');
    await click('.diff-actions button','Accept all');
    await until(()=>val('document.body.textContent.includes("Matches or files changed")'),'stale review was not refused');
    await fresh(a,needle); await fresh(b,needle+' external edit');
    await click('.diff-actions button','Discard');
    await click('[title="Back to files"]');
  });
  {
    await open('palette-fixture.ts'); await editor();
    await key('P','KeyP',80,10);
    await until(()=>has('.workspace-palette[open] input[aria-label="Search commands"]'),'Ctrl+Shift+P did not open the palette');
    await cmd('Input.insertText',{text:'word wrap'});
    await until(()=>val('document.querySelector(".workspace-palette [aria-selected=true]")?.textContent.includes("Toggle Word Wrap")'),'word wrap command not found');
    assert.equal(await has('.cm-lineWrapping'),false,'typing must not run a command');
    await key('Enter','Enter',13);
    await until(()=>has('.cm-lineWrapping'),'palette Enter did not enable wrapping');
    assert(await val('localStorage.getItem("anyway.editor.wordWrap")==="true"'),'word wrap preference did not persist');
    await editor(); await key('z','KeyZ',90,1);
    await until(async()=>!(await has('.cm-lineWrapping')),'Alt+Z did not disable wrapping');
    await editor(); await key('g','KeyG',71,2);
    await until(()=>has('.workspace-palette[open] input[aria-label="Line or line:column"]'),'Ctrl+G did not open the line prompt');
    await cmd('Input.insertText',{text:'9999:1'}); await key('Enter','Enter',13);
    assert(await has('.workspace-palette[open]'),'an invalid line must not close the prompt');
    await key('a','KeyA',65,2); await cmd('Input.insertText',{text:'2:8'}); await key('Enter','Enter',13);
    await until(()=>val('!document.querySelector(".workspace-palette[open]") && document.querySelector(".statusbar")?.textContent.includes("Ln 2, Col 8")'),'line and column not reflected in the editor');
    await click('[title="Go to Line/Column (Ctrl+G)"]');
    await until(()=>has('.workspace-palette[open]'),'clicking status position did not open the prompt');
    await key('Escape','Escape',27);
    await until(async()=>!(await has('.workspace-palette[open]')),'Escape did not dismiss prompt');
    assert.equal(readFileSync(file('palette-fixture.ts'),'utf8'),paletteSource);
    console.log('PASS installed command palette, word wrap, and exact line:column navigation');
  }
  {
    await open('outline-fixture.ts'); await editor();
    await key('End','End',35,2);
    await cmd('Input.insertText',{text:'\n\nexport function unsavedPick() { return 2; }'});
    await key('Home','Home',36,2);
    await key('O','KeyO',79,10);
    await until(()=>val('document.querySelector(".workspace-palette[open]")?.textContent.includes("Maker.run")'),'installed outline did not list class members');
    await cmd('Input.insertText',{text:'unsavedpick'});
    await until(()=>val('document.querySelector(".workspace-palette [aria-selected=true]")?.textContent.includes("unsavedPick")'),'outline did not use the unsaved source');
    await key('Enter','Enter',13);
    const position = (line,col) => val('document.querySelector(".statusbar")?.textContent.includes('+JSON.stringify('Ln '+line+', Col '+col)+')');
    await until(()=>position(7,17),'jump missed the unsaved function');
    await key('ArrowLeft','ArrowLeft',37,1);
    await until(()=>position(1,1),'Alt+Left did not return to the original position');
    await key('ArrowRight','ArrowRight',39,1);
    await until(()=>position(7,17),'Alt+Right did not return to the found symbol');
    assert.equal(readFileSync(file('outline-fixture.ts'),'utf8'),outlineSource);
    await key('a','KeyA',65,2); await cmd('Input.insertText',{text:outlineSource});

    const activeTab = name => val('document.querySelector(".tab.is-active")?.textContent.includes('+JSON.stringify(name)+')');
    await open('outline-usage.ts'); await editor();
    await key('g','KeyG',71,2); await cmd('Input.insertText',{text:'2:1'}); await key('Enter','Enter',13);
    await until(()=>position(2,1),'history fixture did not select the usage');
    await key('F12','F12',123);
    await until(()=>activeTab('outline-source.ts'),'F12 did not open the relative definition');
    await key('ArrowLeft','ArrowLeft',37,1);
    await until(async()=>await activeTab('outline-usage.ts') && await position(2,1),'history did not restore the previous file and position');
    await key('ArrowRight','ArrowRight',39,1);
    await until(()=>activeTab('outline-source.ts'),'history did not restore the forward file');
    console.log('PASS installed outline sees unsaved symbols and history restores positions across files');
  }


  {
    await open('outline-usage.ts'); await editor();
    await key('Home','Home',36,2);
    await key('F','KeyF',70,10);
    const input = 'input[aria-label="Find in Files"]';
    const count = (total) => val('document.querySelectorAll(".search-result").length===' + total);
    const activeTab = (name) => val('document.querySelector(".tab.is-active")?.textContent.includes(' + JSON.stringify(name) + ')');
    const position = (p) => val('document.querySelector(".statusbar")?.textContent.includes(' + JSON.stringify(p) + ')');
    await until(() => has(input), 'workspace search did not open');
    await set(input, 'ParityNeedle-1');
    await until(() => count(3), 'search did not find all three occurrences');
    await click('[aria-label="Whole word"]');
    await until(() => count(2), 'whole word did not remove the longer identifier');
    await click('[aria-label="Match case"]');
    await until(() => count(1), 'match case did not remove the lower-case spelling');
    await click('.search-result', 'Ln 2, Col 5');
    await until(async () => await activeTab('workspace-search.txt') && await position('Ln 2, Col 5'), 'search missed the exact source column');
    assert.equal(await val('window.getSelection().toString()'), 'ParityNeedle-1');
    await key('ArrowLeft','ArrowLeft',37,1);
    await until(async () => await activeTab('outline-usage.ts') && await position('Ln 1, Col 1'), 'search did not record cross-file back history');
    await key('ArrowRight','ArrowRight',39,1);
    await until(async () => await activeTab('workspace-search.txt') && await position('Ln 2, Col 5'), 'forward history did not restore the match location');

    await set(input, 'StaleParityTag');
    await until(() => count(1), 'stale search fixture did not load');
    writeFileSync(file('workspace-search-old.ts'), '// no match anymore');
    await click('.search-result', 'workspace-search-old.ts');
    await until(() => val('document.body.textContent.includes("That match moved")'), 'stale result was not rejected');
    assert(await activeTab('workspace-search.txt'), 'a stale result switched the active file');
    assert.equal(readFileSync(file('workspace-search.txt'),'utf8'),searchSource);
    await click('[title="Back to files"]');
    report('installed Find in Files filters, exact selection, history, and stale-result rejection');
  }

  {
    await open('syntax.ts'); await editor();
    await key('a','KeyA',65,2);
    await cmd('Input.insertText',{text:'// First line\nexport const broken: number = ;'});
    await until(()=>has('.cm-lint-marker-error'),'live syntax gutter did not identify the error');
    await click('[aria-label="Show syntax problems"]');
    await until(()=>val('document.querySelector(".cm-panel-lint")?.textContent.includes("Expression expected")'),'diagnostic message missing');
    await editor(); await key('F8','F8',119);
    await until(()=>val('document.querySelector(".cm-activeLine")?.textContent.includes("export const broken")'),'F8 did not reach the syntax problem');
    await key('a','KeyA',65,2);
    const restored = '// First line\nexport const start: number = 2;';
    await cmd('Input.insertText',{text:restored});
    await until(()=>val('document.querySelector(".cm-panel-lint")?.textContent.includes("No diagnostics") && !document.querySelector(".cm-lint-marker-error")'),'stale syntax marker after correction');
    assert.equal(readFileSync(file('syntax.ts'),'utf8'),restored);
    console.log('PASS unsaved TypeScript syntax problems appear, navigate, and clear after correction');
  }
  const approvalDetails=async()=>{
    await until(()=>val('document.querySelector(".project-test-dialog[open]")?.textContent.includes("node --experimental-strip-types --test project-check.test.mjs")'),'exact test script was not displayed');
    assert(await val('document.querySelector(".project-test-dialog[open]")?.textContent.includes('+JSON.stringify(project)+')'),'working directory was not displayed');
  };
  const closeTest=async()=>{
    await click('.project-test-dialog button','Close');
    await until(async()=>!(await has('.project-test-dialog')),'test dialog did not close');
  };
  if (!await phase('Human saw the exact test, then approved a real failing TypeScript npm test',async()=>{
    await click('.menu-trigger','Run'); await click('.menu-item','Review project test');
    await approvalDetails();
    await click('.project-test-dialog button','Cancel');
    await until(async()=>!(await has('.project-test-dialog')),'cancel did not close the review');
    assert.equal(existsSync(file('test-launch.log')),false);
    assert.equal(existsSync(file('unapproved-hook.txt')),false);
    await click('.menu-trigger','Run'); await click('.menu-item','Review project test');
    await approvalDetails();
    await click('.project-test-dialog button','Run npm test');
    await until(()=>val('document.querySelector(".project-test-status")?.textContent.includes("Failed (exit 1)")'),'failing npm exit was not reported',25000);
    assert(await val('document.querySelector(".project-test-dialog .terminal-output")?.textContent.includes("the reviewed export has the expected value")'),'test output was absent');
    assert.equal(existsSync(file('unapproved-hook.txt')),false);
    await until(()=>val('[...document.querySelectorAll(".project-test-frame")].some(button=>button.textContent.includes("project-check.test.mjs:"))'),'real stack location missing');
    await click('.project-test-frame','project-check.test.mjs:');
    await until(()=>val('!document.querySelector(".project-test-dialog") && document.querySelector(".cm-activeLine")?.textContent.includes("the reviewed export has the expected value")'),'stack frame did not focus the exact failing line');
    console.log('PASS real npm failure stack frame opened its exact source line');
  })) throw Error('Installed test-source scenario failed');
  {
    await click('.menu-trigger','Run'); await click('.menu-item','Review project typecheck');
    await until(()=>val('document.querySelector(".project-test-dialog[open]")?.textContent.includes("npm --ignore-scripts run typecheck")'),'typecheck approval was not shown');
    assert(await val('document.querySelector(".project-test-dialog pre")?.textContent.includes("--pretty false --noEmit type-fixture.ts")'));
    await click('.project-test-dialog button','Run npm typecheck');
    await until(()=>val('document.querySelector(".project-test-dialog .terminal-output")?.textContent.includes("TS2322")'),'real compiler error was not reported',25000);
    await click('.project-test-frame','type-fixture.ts:');
    await until(()=>val('!document.querySelector(".project-test-dialog") && document.querySelector(".cm-activeLine")?.textContent.includes("export const amount")'),'compiler link did not focus the source');
    assert.equal(existsSync(file('unapproved-hook.txt')),false);
    console.log('PASS separately approved real project typecheck linked its compiler error to source');
  }
  await phase('Tab: real ghost text, Tab acceptance and Ctrl+S wrote exact text',async()=>{
    await open('tab.ts');await editor();
    await cmd('Input.insertText',{text:'const probe ='});
    await until(()=>val('document.querySelector(".cm-activeLine")?.textContent.startsWith("const probe =")'),'model fixture typing did not reach editor');
    await until(()=>has('.cm-ghost'),'ghost text absent');
    await key('Tab','Tab',9);
    await key('s','KeyS',83,2);
    await fresh('tab.ts','const probe = 42;');
  });
  await phase('A newer Tab request cancelled the old provider call and trimmed existing following code',async()=>{
    await open('race.ts'); await editor();
    await key('Home','Home',36,2);
    await cmd('Input.insertText',{text:'const old ='});
    await until(()=>seen.includes('old-started'),'old completion did not reach provider');
    await key('Home','Home',36); await key('End','End',35,8);
    await cmd('Input.insertText',{text:'const new ='});
    await until(()=>seen.includes('old-network-cancelled'),'superseded provider connection stayed open');
    await until(()=>val('document.querySelector(".cm-ghost")?.textContent === " 44;"'),'new suggestion or existing-code trim absent');
    assert(seen.includes('following-context'));
    await key('Tab','Tab',9); await key('s','KeyS',83,2);
    await fresh('race.ts','const new = 44;\nexport const following = true;\n');
  });
  await phase('Escape cancelled a pending Tab request without applying text',async()=>{
    await open('escape.ts'); await editor();
    await cmd('Input.insertText',{text:'const esc ='});
    await until(()=>seen.includes('escape-started'),'escape test completion did not reach provider');
    await key('Escape','Escape',27);
    await until(()=>seen.includes('escape-network-cancelled'),'Escape left the provider connection open');
    assert.equal(await has('.cm-ghost'),false);
    assert.equal(readFileSync(file('escape.ts'),'utf8'),'');
  });
  await phase('Ctrl+K selected-code inline edit, review gate, Accept, and Undo',async()=>{
    await open('sample.ts'); await editor();
    await key('Home','Home',36);await key('End','End',35,8);
    await key('k','KeyK',75,2);
    await until(()=>has('.inline-edit input'),'inline editor absent');
    await set('.inline-edit input','Replace the fixture value with after');
    await click('.inline-edit-run');
    await until(()=>has('.agent-card'),'inline proposal absent');
    assert.equal(seen.filter((step)=>step==='inline-selection').length,1);
    assert.equal(readFileSync(file('sample.ts'),'utf8'),original);
    await button('Accept');await fresh('sample.ts',revised);
    await until(()=>has('.undo-chip'),'undo not shown');
    await click('.undo-chip');await fresh('sample.ts',original);
  });
  await phase('Agent searched and read both files; Discard preserved them; Accept changed both',async()=>{
    const request=async()=>{
      await key('n','KeyN',78,2);
      await until(()=>has('.composer-input'),'chat input absent');
      await set('.composer-input','Update both fixture constants after researching the workspace.');
      await click('.composer-send');
      await until(()=>has('.agent-card'),'agent proposal absent');
      assert(seen.includes('two-file-proposal'));
      assert.equal(readFileSync(file('sample.ts'),'utf8'),original);
      assert.equal(readFileSync(file('second.ts'),'utf8'),second);
    };
    await request();
    assert(await val('(()=>{const row=[...document.querySelectorAll(".agent-file-row")].find(x=>x.textContent.includes("second.ts"));const b=row?.querySelector("button");if(!b)return false;b.click();return true})()'), 'second-file review control missing');
    await until(()=>has('.diff-view'),'second file diff absent');
    const stat=await val('({lines:[...document.querySelectorAll(".diff-stats span")].map(x=>x.textContent), title:document.querySelector(".diff-title")?.textContent})');
    assert.match(stat.title,/second\.ts/);
    assert.equal(stat.lines.join(','),'+1,-1');
    const displayed=await val('document.querySelector(".diff-body").textContent');
    assert.match(displayed, /-export const LABEL_TEST = "before";/);
    assert.match(displayed, /\+export const LABEL_TEST = "after";/);
    console.log('PASS unopened second-file diff displayed exact old/new lines');
    await click('.diff-actions button','Discard');
    await until(async()=>!(await has('.agent-card')),'discard did not clear review');
    assert.equal(readFileSync(file('sample.ts'),'utf8'),original);
    assert.equal(readFileSync(file('second.ts'),'utf8'),second);
    await request();
    await button('Accept');
    await fresh('sample.ts',revised);await fresh('second.ts',revised2);
  });
  await phase('After accepting the AI diff, human approved the same real test again and it passed',async()=>{
    await until(()=>has('.project-test-after-edit'),'post-edit review test button missing');
    assert.equal(readFileSync(file('test-launch.log'),'utf8'),'before\n');
    await click('.project-test-after-edit');
    await approvalDetails();
    await click('.project-test-dialog button','Run npm test');
    await until(()=>val('document.querySelector(".project-test-status")?.textContent.includes("Passed (exit 0)")'),'passing npm exit was not reported',25000);
    assert.equal(readFileSync(file('test-launch.log'),'utf8'),'before\nafter\n');
    assert.equal(readFileSync(file('project-check.test.mjs'),'utf8'),originalTest);
    assert(await val('document.querySelector(".project-test-dialog .terminal-output")?.textContent.includes("the reviewed export has the expected value")'),'test output was absent');
    assert.equal(existsSync(file('unapproved-hook.txt')),false);
    await closeTest();
  });
  await phase('Git source control detected modified files',async()=>{
    await key('g','KeyG',71,10);
    await until(()=>val('[...document.querySelectorAll(".git-row")].some(x=>x.textContent.includes("sample.ts"))'),'changed file missing from Git panel');
  });
  await phase('Undo restored both files from the approved write',async()=>{
    await key('e','KeyE',69,10);
    await until(()=>has('.undo-chip'),'undo not shown');
    await click('.undo-chip');
    await fresh('sample.ts',original);await fresh('second.ts',second);
  });
  const request=async(requestText)=>{
    await key('n','KeyN',78,2);
    await until(()=>has('.composer-input'),'chat input absent');
    await set('.composer-input',requestText);
    await click('.composer-send');
  };
  await phase('Stale or deleted second target blocked all writes',async()=>{
    await request('Update both fixture constants after researching the workspace.');
    await until(()=>has('.agent-card'),'stale fixture proposal absent');
    writeFileSync(file('second.ts'),'a later disk edit\n');
    await button('Accept');
    await until(()=>val('document.body.textContent.includes("changed or is missing")'),'stale warning missing');
    assert.equal(readFileSync(file('sample.ts'),'utf8'),original);
    assert.equal(readFileSync(file('second.ts'),'utf8'),'a later disk edit\n');
    writeFileSync(file('second.ts'),second);
    await request('Update both fixture constants after researching the workspace.');
    await until(()=>has('.agent-card'),'deleted fixture proposal absent');
    unlinkSync(file('second.ts'));
    await button('Accept');
    await until(()=>val('document.body.textContent.includes("changed or is missing")'),'deleted warning missing');
    assert.equal(readFileSync(file('sample.ts'),'utf8'),original);
    assert.equal(existsSync(file('second.ts')),false);
    writeFileSync(file('second.ts'),second);
  });
  await phase('Model cannot create or silently remap a new same-basename target',async()=>{
    await request('Propose a new path for the synthetic sandbox exercise.');
    await until(()=>val('document.body.textContent.includes("new or unread file")'),'unread target warning missing');
    assert.equal(existsSync(file('new')),false);
    assert.equal(readFileSync(file('sample.ts'),'utf8'),original);
  });
  await phase('Terminal ran a user-entered PowerShell command and captured its output',async()=>{
    await key('j','KeyJ',74,2);
    await until(()=>has('.terminal-input-row input'),'terminal missing');
    await set('.terminal-input-row input',"Write-Output ('ANYWAY_' + 'TERMINAL_OK')");
    await click('.terminal-run');
    await until(()=>val('/^ANYWAY_TERMINAL_OK\\r?$/m.test(document.querySelector(".terminal-output")?.textContent??"")'),'no actual output line');
  });
  await phase('Workspace import Tab renders immediately without sending context to the provider',async()=>{
    await key('j','KeyJ',74,2); // Close the fixture's terminal.
    await key('e','KeyE',69,10);
    await open('module-consumer.ts'); await editor();
    await val(`window.projectTabLatency = new Promise(resolve => {
      const start = performance.now();
      const observer = new MutationObserver(() => {
        const ghost = document.querySelector('.cm-ghost[data-source="project"]');
        if (ghost) { observer.disconnect(); resolve({ text: ghost.textContent, ms: performance.now() - start }); }
      });
      observer.observe(document.querySelector('.cm-content'), { childList: true, subtree: true });
      setTimeout(() => { observer.disconnect(); resolve(null); }, 1500);
    }); true`);
    await cmd('Input.insertText',{text:"import { moduleProbe } from './modules/local-he"});
    const observed = await val('window.projectTabLatency');
    assert.equal(observed?.text,'lper');
    console.log('Project path ghost visible after '+Math.round(observed.ms)+'ms including DevTools typing; no model wait');
    await delay(600);
    assert.equal(seen.includes('project-source-reached-provider'),false);
    assert.equal(readFileSync(file('module-consumer.ts'),'utf8'),'');
    assert(await has('.cm-ghost[data-source="project"]'), 'local ghost disappeared before manual acceptance');
    await key('Tab','Tab',9);
    await cmd('Input.insertText',{text:"';"});
    await key('s','KeyS',83,2);
    const expected = "import { moduleProbe } from './modules/local-helper';";
    assert.equal(await val('document.querySelector(".cm-content").textContent'), expected, 'unexpected buffer after accepting local ghost');
    await fresh('module-consumer.ts',expected);
    await delay(600);
    assert.equal(seen.includes('project-source-reached-provider'),false);
  });
  await phase('Local identifier Tab completes normal code without the model', async () => {
    await open('ordinary-identifier.ts');
    await editor();
    await val(`window.identifierTabLatency = new Promise(resolve => {
      const start = performance.now();
      const observer = new MutationObserver(() => {
        const ghost = document.querySelector('.cm-ghost[data-source="symbol"]');
        if (ghost) { observer.disconnect(); resolve({ text: ghost.textContent, ms: performance.now() - start }); }
      });
      observer.observe(document.querySelector('.cm-content'), { childList: true, subtree: true });
      setTimeout(() => { observer.disconnect(); resolve(null); }, 1500);
    }); true`);
    await cmd('Input.insertText',{text:identifierFixture+'const total = invoiceSub'});
    await until(()=>val('[...document.querySelectorAll(".cm-line")].some(el=>el.textContent === "const invoiceSubtotal = 34;") && document.querySelector(".cm-activeLine")?.textContent.startsWith("const total = invoiceSub")'), 'identifier fixture typing did not reach editor');
    const observed = await val('window.identifierTabLatency');
    assert.equal(observed?.text, 'total');
    console.log('Identifier ghost visible after '+Math.round(observed.ms)+'ms including DevTools typing; no model wait');
    await delay(600);
    assert.equal(seen.includes('identifier-source-reached-provider'), false);
    assert.equal(readFileSync(file('ordinary-identifier.ts'), 'utf8'), '');
    await key('Tab','Tab',9);
    await key('s','KeyS',83,2);
    await fresh('ordinary-identifier.ts', identifierFixture+'const total = invoiceSubtotal');
    await delay(600);
    assert.equal(seen.includes('identifier-source-reached-provider'), false);
  });
  await phase('Source Control stages, unstages and commits only the selected file', async () => {
    execFileSync('git', ['config', 'user.name', 'Anyway CI'], {cwd:project});
    execFileSync('git', ['config', 'user.email', 'ci@example.invalid'], {cwd:project});
    execFileSync('git', ['config', 'commit.gpgSign', 'false'], {cwd:project});
    writeFileSync(file('only this.txt'), 'staged bytes');
    writeFileSync(file('leave out.txt'), 'not for commit');
    await click('.sb-utility', 'Source Control');
    const stage = 'button[aria-label="Stage only this.txt"]';
    const unstage = 'button[aria-label="Unstage only this.txt"]';
    await until(() => has(stage), 'new file did not appear in Source Control');
    assert.equal(await val('document.querySelector(".commit-button").disabled'), true);
    await click(stage);
    await until(() => has(unstage), 'staged file did not appear');
    await click(unstage);
    await until(async () => await has(stage) && !(await has(unstage)), 'unstaging did not update both lists');
    await click(stage);
    await until(() => has(unstage), 'second staging did not work');
    writeFileSync(file('only this.txt'), 'unstaged bytes');
    await until(() => has(stage), 'partially staged file did not appear in both lists');
    await set('.git-commit-box textarea', 'CI: commit staged bytes only');
    await until(() => val('!document.querySelector(".commit-button").disabled'), 'commit did not enable for staged content');
    await click('.commit-button', 'Commit staged');
    await until(() => execFileSync('git', ['log','-1','--format=%s'], {cwd:project,encoding:'utf8'}).trim() === 'CI: commit staged bytes only', 'commit did not complete');
    assert.equal(execFileSync('git', ['diff-tree','--no-commit-id','--name-only','-r','HEAD'], {cwd:project,encoding:'utf8'}).trim(), 'only this.txt');
    assert.equal(execFileSync('git', ['show','HEAD:only this.txt'], {cwd:project,encoding:'utf8'}), 'staged bytes');
    assert.equal(readFileSync(file('only this.txt'), 'utf8'), 'unstaged bytes');
    assert.equal(readFileSync(file('leave out.txt'), 'utf8'), 'not for commit');
    assert(await has('.git-push-button'), 'GitHub push control not present');
  });
  if (process.env.ANYWAY_CHECK_WORKSPACE_PRIVACY === '1') {
    await phase('Privacy settings clear or stop remembering workspace paths without closing the workspace', async () => {
      const beforePrivacy = readFileSync(file('sample.ts'), 'utf8');
      await click('button[title="Settings (Ctrl+,)"]');
      await until(() => has('.settings-nav-item'), 'Settings did not open');
      await click('.settings-nav-item', 'Privacy');
      const historyToggle = 'button[aria-label="Remember recent workspaces"]';
      await until(() => has(historyToggle), 'Privacy controls did not render');
      await click('.settings-content button', 'Clear history');
      await until(() => val('window.anyway.settings.get().then(s => s.lastFolder === null)'), 'Clear history did not clear paths');
      const cleared = await val('window.anyway.settings.get()');
      assert.equal(cleared.rememberWorkspaceHistory, true);
      assert.equal(cleared.lastFolder, null);
      assert((await val('window.anyway.fs.listAll()')).includes('sample.ts'), 'clearing history changed the active project');
      await click(historyToggle);
      await until(() => val('window.anyway.settings.get().then(s => !s.rememberWorkspaceHistory)'), 'History toggle did not turn off');
      await val('window.anyway.dialog.openFolderAt('+JSON.stringify(project)+')');
      const disabled = await val('window.anyway.settings.get()');
      assert.equal(disabled.rememberWorkspaceHistory, false);
      assert.equal(disabled.autoOpenFolder, false);
      assert.deepEqual(disabled.recentFolders, []);
      assert.equal(Object.hasOwn(JSON.parse(readFileSync(join(profile,'settings.json'), 'utf8')), 'workspaceHistoryEnc'), false);
      assert.equal(readFileSync(file('sample.ts'), 'utf8'), beforePrivacy);
      await click(historyToggle);
      await until(() => val('window.anyway.settings.get().then(s => s.rememberWorkspaceHistory)'), 'History toggle did not turn back on');
      await key('Escape','Escape',27);
      await until(async () => !(await has('.settings-page')), 'Escape did not close Settings');
      // The previous regression deliberately left the sidebar on Source Control.
      // Assert the current project before doing anything that could reopen it.
      assert((await val('window.anyway.fs.listAll()')).includes('sample.ts'), 'active project was lost');
      if (await has('button[title="Back to files"]')) await click('button[title="Back to files"]');
      await until(() => has('.tree-row'), 'workspace files did not return');
      await open('sample.ts');
      assert.equal(readFileSync(file('sample.ts'), 'utf8'), beforePrivacy);
      await val('window.anyway.dialog.openFolderAt('+JSON.stringify(project)+')');
      const resumed = await val('window.anyway.settings.get()');
      assert.equal(resumed.lastFolder, project);
      assert.equal(typeof JSON.parse(readFileSync(join(profile,'settings.json'), 'utf8')).workspaceHistoryEnc, 'string');
    });
  }
  console.log(JSON.stringify({checks,mock:seen}));
  if(checks.length!==(process.env.ANYWAY_CHECK_WORKSPACE_PRIVACY === "1" ? 20 : 19))process.exitCode=1;
}finally{socket?.close();child.kill();mock.close();}
