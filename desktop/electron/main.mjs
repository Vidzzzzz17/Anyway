import { app, BrowserWindow, ipcMain, Menu, dialog, shell } from "electron";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as files from "./services/files.mjs";
import { runCompilerNavigation } from "./services/compiler-navigation-job.mjs";
import { createReplaceReview } from "./services/replace-review.mjs";
import { createRenameReview } from "./services/rename-review.mjs";
import { readNavigationTarget, searchSymbols } from "./services/symbol-navigation.mjs";
import { createGitService } from "./services/git.mjs";
import * as terminal from "./services/terminal.mjs";
import { ProjectTestRunner } from "./services/project-test.mjs";
import { ProjectDebugger } from "./services/project-debugger.mjs";
import * as ai from "./services/ai.mjs";
import * as settings from "./services/settings.mjs";
import { createAccountService, verificationUrl } from "./services/account.mjs";
const account = createAccountService({clientId:process.env.ANYWAY_DESKTOP_GITHUB_CLIENT_ID??"Ov23lidDNqRiAgsqfzgz"});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isSmoke = process.env.ANYWAY_SMOKE === "1";
const devServerUrl = app.isPackaged ? undefined : process.env.VITE_DEV_SERVER_URL;
const desktopEntry = path.join(__dirname, "../dist/index.html");
const trustedPage = devServerUrl ? new URL(devServerUrl).href : pathToFileURL(desktopEntry).href;

let mainWindow = null;
const projectTests = new ProjectTestRunner(files.getRoot);
const debuggerSession = new ProjectDebugger(files.getRoot);

app.setAppUserModelId("com.anyway.editor");

if (process.env.ANYWAY_USER_DATA) app.setPath("userData", path.resolve(process.env.ANYWAY_USER_DATA));

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 980,
    minHeight: 620,
    show: false,
    frame: false,
    backgroundColor: "#f8f8f7",
    title: "Anyway",
    icon: path.join(__dirname, "../build/icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  win.on("maximize", () => win.webContents.send("window:maximized", true));
  win.on("unmaximize", () => win.webContents.send("window:maximized", false));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    const current = win.webContents.getURL();
    if (url !== current) event.preventDefault();
  });

  win.webContents.on("will-attach-webview", (event) => event.preventDefault());
  if (devServerUrl) win.loadURL(trustedPage);
  else win.loadFile(desktopEntry);

  return win;
}

function registerIpc(win) {
  const send = (channel, payload) => {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  };
  files.setChangeHandler(() => send("fs:changed"));

  const handle = (channel, fn) => ipcMain.handle(channel, async (event, ...args) => {
    if (event.sender !== win.webContents || !event.senderFrame ||
        event.senderFrame !== win.webContents.mainFrame || event.senderFrame.url !== trustedPage) {
      throw new Error("This window is not authorized to use Anyway desktop functions.");
    }
    return fn(...args, event);
  });

  handle("window:minimize", () => win.minimize());
  handle("window:toggleMaximize", () => {
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
    return win.isMaximized();
  });
  handle("window:close", () => win.close());
  handle("window:isMaximized", () => win.isMaximized());

  handle("app:info", () => ({
    version: app.getVersion(),
    platform: process.platform,
    isPackaged: app.isPackaged,
  }));

  handle("dialog:openFolder", async () => {
    if (debuggerSession.isRunning()) throw new Error("Stop debugging before opening another folder.");
    const opened = await files.chooseFolder(win);
    if (opened) settings.touchFolder(opened.root);
    return opened;
  });
  handle("dialog:openFolderAt", async (dir) => {
    if (debuggerSession.isRunning()) throw new Error("Stop debugging before opening another folder.");
    if (!dir || !fs.existsSync(dir)) throw new Error("That folder no longer exists.");
    const opened = await files.openFolderAt(dir);
    settings.touchFolder(opened.root);
    return opened;
  });
  handle("dialog:saveAs", (name, content) => files.saveAs(win, name, content));

  handle("fs:list", (dir) => files.listDir(dir));
  handle("fs:listAll", () => files.listAll());
  handle("fs:read", (filePath) => files.readFile(filePath));
  handle("fs:write", (filePath, content, savedContent) => files.writeFile(filePath, content, savedContent));
  handle("fs:applyReviewed", (changes) => files.applyReviewed(changes));
  handle("fs:create", (parent, name, type) => files.createEntry(parent, name, type));
  handle("fs:readSearchTarget", (filePath) => files.readSearchTarget(filePath));
  let searchRequest = 0;
  handle("fs:search", (query, options) => {
    const id = ++searchRequest;
    return files.search(query, {
      matchCase: options?.matchCase === true,
      wholeWord: options?.wholeWord === true,
      allMatches: true,
    }, () => id === searchRequest);
  });
  let outlineRequest = 0;
  handle("fs:outline", (extension, buffer, event) => {
    const sender = event.sender;
    if (sender !== win.webContents ||
        typeof extension !== "string" || !/^(?:[cm]?[jt]s|[jt]sx|md|markdown)$/.test(extension) ||
        typeof buffer !== "string" || buffer.length > 160 * 1024 ||
        Buffer.byteLength(buffer) > 160 * 1024) return null;
    const id = ++outlineRequest;
    return runCompilerNavigation({ mode: "outline", extension, buffer },
      () => !sender.isDestroyed() && outlineRequest === id);
  });
  let syntaxRequest = 0;
  handle("fs:syntax", (extension, buffer, event) => {
    if (event.sender !== win.webContents ||
        typeof extension !== "string" || !/^(?:[cm]?[jt]s|[jt]sx)$/.test(extension) ||
        typeof buffer !== "string" || buffer.length > 160 * 1024 ||
        Buffer.byteLength(buffer) > 160 * 1024) return null;
    const id = ++syntaxRequest;
    const sender = event.sender;
    return runCompilerNavigation({ mode: "syntax", extension, buffer },
      () => !sender.isDestroyed() && syntaxRequest === id);
  });
  let symbolRequest = 0;
  handle("fs:symbols", (request) => {
    const workspace = files.getNavigationWorkspace();
    const id = ++symbolRequest;
    return searchSymbols(workspace, request, () => files.getNavigationWorkspace() === workspace && symbolRequest === id);
  });
  const renameReview = createRenameReview(files.getNavigationWorkspace, files.applyReviewed);
  handle("fs:renamePreview", (request) => renameReview.preview(request));
  handle("fs:applyRename", (token) => renameReview.apply(token));
  const replaceReview = createReplaceReview(files.getNavigationWorkspace, files.search, files.applyReviewed);
  handle("fs:replacePreview", (request) => replaceReview.preview(request));
  handle("fs:applyReplace", (token) => replaceReview.apply(token));
  handle("fs:readSymbolTarget", async (filePath) => {
    const workspace = files.getNavigationWorkspace();
    const snapshot = await readNavigationTarget(workspace, filePath);
    if (workspace !== files.getNavigationWorkspace()) throw new Error("The workspace changed before the file opened.");
    return snapshot;
  });
  handle("fs:rank", (query, limit) => files.rankFiles(query, limit));

  const git = createGitService(files.getNavigationWorkspace);
  handle("git:status", () => git.status());
  handle("git:diff", (filePath, staged) => git.diff(filePath, staged));
  handle("git:stage", (paths) => git.stage(paths));
  handle("git:unstage", (file) => git.unstage(file));
  handle("git:commit", (message) => git.commit(message));
  handle("git:create-branch", (name) => git.createBranch(name));
  handle("git:push", (event) => {
    if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame)
      throw new Error("Open Source Control to push.");
    return git.push(async ({ branch, sha, url }) => {
      const decision = await dialog.showMessageBox(win, {
        type: "warning", title: "Push to GitHub", message: "Push committed changes to GitHub?",
        detail: "Repository: " + url + "\nBranch: " + branch + "\nCommit: " + sha +
          "\n\nGit sends the missing history reachable from this commit. Uncommitted files are not included. Configured Git hooks may run.",
        buttons: ["Cancel", "Push"], defaultId: 0, cancelId: 0, noLink: true,
      });
      return decision.response === 1 && !win.isDestroyed();
    });
  });

  handle("term:run", (command) => {
    if (debuggerSession.isRunning()) throw new Error("Stop debugging before starting a terminal command.");
    if (projectTests.isRunning()) throw new Error("Stop the project test before starting a terminal command.");
    terminal.setTerminalSender(win.webContents);
    return terminal.run(command);
  });
  handle("term:stop", () => terminal.stop());

  const testOwner = win.webContents.id;
  win.webContents.once("destroyed", () => projectTests.dispose(testOwner));
  handle("project-test:preview", (kind, event) => projectTests.preview(event.sender.id, kind));
  handle("project-test:run", (token, event) => {
    if (debuggerSession.isRunning()) throw new Error("Stop debugging before starting a project test.");
    if (terminal.isRunning()) throw new Error("Stop the running terminal command before starting project tests.");
    return projectTests.run(event.sender.id, token);
  });
  handle("project-test:cancel", (event) => projectTests.stop(event.sender.id));

  const debugOwner = testOwner;
  win.webContents.once("destroyed", () => debuggerSession.dispose(debugOwner));
  win.webContents.on("did-start-navigation", (_event, _url, inPlace, mainFrame) => {
    if (mainFrame && !inPlace) debuggerSession.dispose(debugOwner);
  });
  win.webContents.on("render-process-gone", () => debuggerSession.dispose(debugOwner));
  handle("debug:preview", (file, line, event) => debuggerSession.preview(event.sender.id, file, line));
  handle("debug:start", (token, event) => {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) throw new Error("Open the main editor to debug.");
    if (terminal.isRunning() || projectTests.isRunning()) throw new Error("Stop the running command or test before debugging.");
    return debuggerSession.start(event.sender.id, token, (state) => send("debug:state", state));
  });
  handle("debug:step", (id, action, event) => debuggerSession.step(event.sender.id, id, action));
  handle("debug:stop", (event) => debuggerSession.stop(event.sender.id));

  handle("ai:propose", (payload) => ai.propose(payload));
  handle("ai:agent", (payload, event) =>
    ai.agentPropose(payload, (step) => {
      if (!event.sender.isDestroyed()) event.sender.send("ai:progress", step);
    }),
  );
  handle("ai:test", (payload) => ai.test(payload));
  let completion = null;
  handle("ai:complete", async (payload, event) => {
    const id = payload?.requestId;
    if (typeof id !== "string" || !/^\d{1,20}-\d{1,12}$/.test(id)) return { completion: "" };
    completion?.controller.abort();
    const controller = new AbortController();
    const pending = { id, controller, sender: event.sender };
    completion = pending;
    const cancel = () => controller.abort();
    event.sender.once("destroyed", cancel);
    try {
      return await ai.complete(payload, controller.signal);
    } finally {
      if (completion === pending) completion = null;
      event.sender.off("destroyed", cancel);
    }
  });
  handle("ai:cancelCompletion", (id, event) => {
    if (completion?.id === id && completion.sender === event.sender) completion.controller.abort();
  });
  handle("ai:models", () => ai.models());
  handle("ai:installEmbedded", () => ai.installEmbedded());
  handle("ai:stopEmbedded", () => ai.stopEmbedded());
  handle("ai:removeEmbedded", () => ai.removeEmbedded());

  handle("account:start", () => account.start());
  handle("account:status", () => account.status());
  handle("account:cancel", () => account.cancel());
  handle("account:logout", () => account.logout());
  handle("account:open", () => { if(account.snapshot().code)return shell.openExternal(verificationUrl); });
  handle("settings:get", () => settings.publicSettings());
  handle("settings:setWorkspaceHistory", (enabled) => settings.setWorkspaceHistory(enabled));
  handle("settings:clearWorkspaceHistory", () => settings.clearWorkspaceHistory());
  handle("settings:setKey", (provider, key) => settings.setKey(provider, key));
  handle("settings:clearKey", (provider) => settings.clearKey(provider));
  handle("settings:setPreference", (patch) => {
    const previous = settings.publicSettings().provider;
    const next = settings.setPreference(patch);
    if (previous === "embedded" && next.provider !== "embedded") ai.stopEmbedded();
    return next;
  });

  handle("shell:openExternal", (url) => {
    if (!/^https?:\/\//.test(String(url))) throw new Error("Only http(s) links can be opened.");
    return shell.openExternal(url);
  });
  handle("shell:showItemInFolder", (target) => {
    shell.showItemInFolder(target);
    return true;
  });
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  if (isSmoke && process.env.ANYWAY_SMOKE_FOLDER) {
    settings.touchFolder(path.resolve(process.env.ANYWAY_SMOKE_FOLDER));
  }
  if (isSmoke && process.env.ANYWAY_SMOKE_MODEL) {
    settings.setPreference({ provider: "ollama", model: process.env.ANYWAY_SMOKE_MODEL });
  }
  if (isSmoke && process.env.ANYWAY_SMOKE_THEME) {
    settings.setPreference({ theme: process.env.ANYWAY_SMOKE_THEME });
  }
  mainWindow = createWindow();
  registerIpc(mainWindow);

  mainWindow.once("ready-to-show", () => {
    if (!isSmoke) mainWindow.show();
  });

  if (isSmoke) {
    const fail = (message) => {
      console.error("SMOKE FAIL: " + message);
      ai.stopEmbedded();
      app.exit(1);
    };
    const timeout = setTimeout(
      () => fail("did not finish loading in time"),
      process.env.ANYWAY_SMOKE_EMBEDDED === "1" ? 1_200_000 : process.env.ANYWAY_SMOKE_AGENT === "1" ? 300_000 : 30_000,
    );
    mainWindow.webContents.on("did-finish-load", async () => {
      try {
        await new Promise((resolve) => setTimeout(resolve, 1800));
        const probe = await mainWindow.webContents.executeJavaScript(
          `({ root: !!document.querySelector('#root'), app: !!document.querySelector('.app'), title: document.title, buttons: document.querySelectorAll('button').length, text: document.body.innerText.slice(0, 120) })`,
        );
        if (!probe.app) return fail("app shell not rendered: " + JSON.stringify(probe));
        const image = await mainWindow.webContents.capturePage();
        const outDir = path.join(process.cwd(), "artifacts");
        fs.mkdirSync(outDir, { recursive: true });
        fs.writeFileSync(path.join(outDir, "smoke.png"), image.toPNG());

        if (process.env.ANYWAY_SMOKE_ACCOUNT === "1") {
          const accountState = await mainWindow.webContents.executeJavaScript("window.anyway.account.status()");
          if (!accountState.configured || accountState.user || accountState.code) throw Error("Expected configured guest");
          await mainWindow.webContents.executeJavaScript("window.dispatchEvent(new KeyboardEvent('keydown', { key: ',', ctrlKey: true, bubbles: true }))");
          await new Promise(resolve=>setTimeout(resolve,1100));
          const body = await mainWindow.webContents.executeJavaScript("document.body.innerText");
          if (!body.includes("Local guest") || !body.includes("Sign in with GitHub")) throw Error("Guest account settings missing");
          await mainWindow.webContents.executeJavaScript("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
          await new Promise(resolve=>setTimeout(resolve,200));
          const result=await mainWindow.webContents.executeJavaScript("(async()=>{const started=await window.anyway.account.start();if(!started.code||started.user)throw Error('Real device authorization did not start');const cancelled=await window.anyway.account.cancel();if(cancelled.code||cancelled.user)throw Error('Cancel failed');return true;})()");
          if(!result)throw Error("Device code failed");
          console.log("SMOKE ACCOUNT guest verified; real GitHub device start and cancel passed");
        }
        if (process.env.ANYWAY_SMOKE_EMBEDDED === "1") {
          const result = await mainWindow.webContents.executeJavaScript(`(async () => {
            const downloaded = await window.anyway.ai.installEmbedded();
            if (!downloaded.downloaded || !downloaded.supported) throw new Error("Local download failed");
            await window.anyway.settings.setPreference({provider:"embedded", model:"qwen2.5-coder-1.5b-instruct-q4_k_m"});
            const tested = await window.anyway.ai.test({provider:"embedded"});
            if (!tested.ok) throw new Error("Local test failed");
            const response = await window.anyway.ai.propose({provider:"embedded", model:tested.model, mode:"Plan", request:"Explain how to add two numbers in JavaScript.", activeFile:"", files:[]});
            if (!response.summary || !response.plan.length || response.files.length) throw new Error("Local proposal invalid");
            await window.anyway.ai.stopEmbedded();
            return {ok:tested.ok, model:tested.model, summary:response.summary, plan:response.plan, fileWrites:response.files.length};
          })()`);
          console.log("SMOKE EMBEDDED " + JSON.stringify(result));
        }

        if (process.env.ANYWAY_SMOKE_BRANCH === "1") {
          const result = await mainWindow.webContents.executeJavaScript(`(async () => {
            const before = await window.anyway.git.status();
            if (!before.atRoot || before.branch !== "work") throw new Error("Disposable Git fixture was not opened");
            const created = await window.anyway.git.createBranch("feature/installed-editor");
            const after = await window.anyway.git.status();
            if (after.branch !== "work" || !after.branches.includes(created.name) ||
                JSON.stringify(before.files) !== JSON.stringify(after.files)) throw new Error("Branch creation changed working edits");
            return {name:created.name, sha:created.sha, currentBranch:after.branch, unchanged:true};
          })()`);
          console.log("SMOKE BRANCH " + JSON.stringify(result));
        }

        if (process.env.ANYWAY_SMOKE_EDITOR_SAVE === "1") {
          const target = path.join(path.resolve(process.env.ANYWAY_SMOKE_FOLDER), "save-fixture.txt");
          const serialized = JSON.stringify(target);
          const baseline = await mainWindow.webContents.executeJavaScript(`window.anyway.fs.read(${serialized})`);
          await mainWindow.webContents.executeJavaScript(`window.anyway.fs.write(${serialized}, "normal editor save", ${JSON.stringify(baseline.content)})`);
          if (fs.readFileSync(target, "utf8") !== "normal editor save") throw new Error("Normal save failed");
          fs.writeFileSync(target, "external edit", "utf8");
          const protectedSave = await mainWindow.webContents.executeJavaScript(`(async () => {
            try { await window.anyway.fs.write(${serialized}, "unsaved editor text", "normal editor save"); return false; }
            catch (error) { return error.message.includes("changed on disk") && error.message.includes("Save As"); }
          })()`);
          if (!protectedSave || fs.readFileSync(target, "utf8") !== "external edit") throw new Error("Stale save protection failed");
          console.log("SMOKE EDITOR SAVE " + JSON.stringify({normal:true, staleProtected:true}));
        }

        if (process.env.ANYWAY_SMOKE_UNSAVED_REVIEW === "1") {
          const target = path.join(path.resolve(process.env.ANYWAY_SMOKE_FOLDER), "sample.txt");
          const before = fs.readFileSync(target, "utf8");
          const marker = "unsaved-review-ci-marker";
          const opened = await mainWindow.webContents.executeJavaScript(`(() => {
            const row = [...document.querySelectorAll('.tree-row')].find(row => row.querySelector('.tree-label')?.textContent === "sample.txt");
            if (!row) return false;
            row.click(); return true;
          })()`);
          if (!opened) throw new Error("Unsaved review fixture not in explorer");
          await new Promise(resolve => setTimeout(resolve, 700));
          const focused = await mainWindow.webContents.executeJavaScript(`(() => {
            const editor = document.querySelector('.editor-host .cm-content');
            if (!editor) return false;
            editor.focus(); return true;
          })()`);
          if (!focused) throw new Error("Editor fixture not open");
          await mainWindow.webContents.insertText(marker);
          await new Promise(resolve => setTimeout(resolve, 400));
          await mainWindow.webContents.executeJavaScript(`[...document.querySelectorAll('.menu-trigger')].find(el => el.textContent === 'File')?.click()`);
          await new Promise(resolve => setTimeout(resolve, 100));
          const reviewed = await mainWindow.webContents.executeJavaScript(`(() => {
            const entry = [...document.querySelectorAll('.menu-item')].find(el => el.textContent === 'Review Unsaved Changes');
            if (!entry || entry.disabled) return false;
            entry.click(); return true;
          })()`);
          if (!reviewed) throw new Error("Unsaved review command unavailable");
          await new Promise(resolve => setTimeout(resolve, 500));
          const review = await mainWindow.webContents.executeJavaScript(`(() => ({
            hasSnapshot: document.querySelector('.diff-title')?.textContent.includes('Unsaved snapshot vs last saved buffer'),
            hasMarker: [...document.querySelectorAll('.diff-line.is-added')].some(el => el.textContent.includes('unsaved-review-ci-marker')),
            noStage: ![...document.querySelectorAll('.diff-actions button')].some(el => el.textContent.includes('Stage')),
          }))()`);
          if (!review.hasSnapshot || !review.hasMarker || !review.noStage || fs.readFileSync(target, "utf8") !== before) throw new Error("Unsaved review snapshot invalid or disk changed");
          await mainWindow.webContents.executeJavaScript(`[...document.querySelectorAll('.diff-actions button')].find(el => el.textContent === 'Back to editor')?.click()`);
          await new Promise(resolve => setTimeout(resolve, 300));
          const bufferRetained = await mainWindow.webContents.executeJavaScript(`document.querySelector('.editor-host .cm-content')?.textContent.includes('unsaved-review-ci-marker')`);
          if (!bufferRetained) throw new Error("Unsaved buffer lost on return");
          console.log("SMOKE UNSAVED REVIEW " + JSON.stringify({ ...review, bufferRetained:true, diskUnchanged:true }));
        }

        if (process.env.ANYWAY_SMOKE_NAVIGATION === "1") {
          const { smokeSymbols } = await import("./services/symbol-navigation-smoke.mjs");
          await smokeSymbols(mainWindow.webContents);
        }

        if (process.env.ANYWAY_SMOKE_FLOW === "1") {
          const clicked = await mainWindow.webContents.executeJavaScript(
            `(() => {
              const rows = [...document.querySelectorAll('.tree-row')].filter((row) => !row.classList.contains('is-root'));
              const target = rows.find((row) => row.textContent.includes('package.json')) || rows[0];
              if (target) target.click();
              return { rows: rows.length, clicked: target ? target.textContent : null };
            })()`,
          );
          await new Promise((resolve) => setTimeout(resolve, 900));
          await mainWindow.webContents.executeJavaScript("document.querySelector('.editor-host .cm-content')?.focus()");
          await mainWindow.webContents.executeJavaScript(
            "window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, bubbles: true }))",
          );
          await new Promise((resolve) => setTimeout(resolve, 700));
          const editorShot = await mainWindow.webContents.capturePage();
          fs.writeFileSync(path.join(outDir, "smoke-editor.png"), editorShot.toPNG());

          await mainWindow.webContents.executeJavaScript(
            "document.querySelector('.overlay')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))",
          );
          await mainWindow.webContents.executeJavaScript(
            "(document.querySelector('.sb-utility') || { click() {} }).click()",
          );
          await new Promise((resolve) => setTimeout(resolve, 500));
          const gitInfo = await mainWindow.webContents.executeJavaScript(
            `(() => {
              const rows = [...document.querySelectorAll('.git-row')];
              const name = (row) => row.querySelector('.git-name')?.textContent || '';
              const target = rows.find((row) => /\\.(tsx?|jsx?|md|json|css|html)$/.test(name(row))) || rows[0];
              if (target) target.click();
              return { rows: rows.length, first: target ? target.textContent : null };
            })()`,
          );
          await new Promise((resolve) => setTimeout(resolve, 800));
          const diffShot = await mainWindow.webContents.capturePage();
          fs.writeFileSync(path.join(outDir, "smoke-diff.png"), diffShot.toPNG());

          await mainWindow.webContents.executeJavaScript(
            "window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', ctrlKey: true, bubbles: true }))",
          );
          await new Promise((resolve) => setTimeout(resolve, 300));
          await mainWindow.webContents.executeJavaScript(
            `(() => {
              const input = document.querySelector('.terminal-input-row input');
              if (!input) return false;
              const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
              setter.call(input, 'git rev-parse --abbrev-ref HEAD');
              input.dispatchEvent(new Event('input', { bubbles: true }));
              input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
              return true;
            })()`,
          );
          await new Promise((resolve) => setTimeout(resolve, 1600));
          const termShot = await mainWindow.webContents.capturePage();
          fs.writeFileSync(path.join(outDir, "smoke-terminal.png"), termShot.toPNG());

          await mainWindow.webContents.executeJavaScript(
            "window.dispatchEvent(new KeyboardEvent('keydown', { key: ',', ctrlKey: true, bubbles: true }))",
          );
          await new Promise((resolve) => setTimeout(resolve, 700));
          const settingsShot = await mainWindow.webContents.capturePage();
          fs.writeFileSync(path.join(outDir, "smoke-settings.png"), settingsShot.toPNG());

          await mainWindow.webContents.executeJavaScript(
            "window.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', ctrlKey: true, bubbles: true }))",
          );
          await new Promise((resolve) => setTimeout(resolve, 500));
          const homeShot = await mainWindow.webContents.capturePage();
          fs.writeFileSync(path.join(outDir, "smoke-home.png"), homeShot.toPNG());

          let agent = null;
          if (process.env.ANYWAY_SMOKE_AGENT === "1") {
            const requestText = (process.env.ANYWAY_SMOKE_REQUEST || "Add a short comment above the greeting constant.").replace(/'/g, "\\'");
            const submitted = await mainWindow.webContents.executeJavaScript(
              `(() => {
                const input = document.querySelector('.composer-input');
                if (!input) return false;
                const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
                setter.call(input, '${requestText}');
                input.dispatchEvent(new Event('input', { bubbles: true }));
                return true;
              })()`,
            );
            await new Promise((resolve) => setTimeout(resolve, 400));
            await mainWindow.webContents.executeJavaScript(
              "(document.querySelector('.composer-send') || { click() {} }).click()",
            );
            const deadline = Date.now() + 240_000;
            let state = "pending";
            while (Date.now() < deadline) {
              await new Promise((resolve) => setTimeout(resolve, 1500));
              state = await mainWindow.webContents.executeJavaScript(
                `(() => {
                  if (document.querySelector('.agent-error')) return 'error';
                  if (document.querySelector('.agent-card')) return 'proposal';
                  return 'pending';
                })()`,
              );
              if (state !== "pending") break;
            }
            const agentShot = await mainWindow.webContents.capturePage();
            fs.writeFileSync(path.join(outDir, "smoke-agent.png"), agentShot.toPNG());
            const details = await mainWindow.webContents.executeJavaScript(
              `(() => ({
                error: document.querySelector('.agent-error')?.textContent ?? null,
                summary: document.querySelector('.agent-summary')?.textContent ?? null,
                plan: [...document.querySelectorAll('.agent-plan li')].map((item) => item.textContent),
              }))()`,
            );
            let accepted = false;
            if (state === "proposal") {
              const action = process.env.ANYWAY_SMOKE_ACTION === "discard" ? "Discard" : "Accept";
              accepted = await mainWindow.webContents.executeJavaScript(
                `(() => {
                  const button = [...document.querySelectorAll('.agent-card button')].find((item) => item.textContent.includes('${action}'));
                  if (button) button.click();
                  return !!button;
                })()`,
              );
              await new Promise((resolve) => setTimeout(resolve, 1200));
            }
            const acceptedShot = await mainWindow.webContents.capturePage();
            fs.writeFileSync(path.join(outDir, "smoke-agent-accepted.png"), acceptedShot.toPNG());
            let undone = false;
            if (accepted && process.env.ANYWAY_SMOKE_UNDO === "1") {
              undone = await mainWindow.webContents.executeJavaScript(
                "(() => { const button = document.querySelector('.undo-chip'); if (button) button.click(); return !!button; })()",
              );
              await new Promise((resolve) => setTimeout(resolve, 900));
              const undoneShot = await mainWindow.webContents.capturePage();
              fs.writeFileSync(path.join(outDir, "smoke-agent-undone.png"), undoneShot.toPNG());
            }
            const testFile = process.env.ANYWAY_SMOKE_FOLDER
              ? path.join(path.resolve(process.env.ANYWAY_SMOKE_FOLDER), "sample.ts")
              : null;
            agent = {
              submitted,
              state,
              accepted,
              undone,
              ...details,
              file: testFile && fs.existsSync(testFile) ? fs.readFileSync(testFile, "utf8").slice(0, 400) : null,
            };
          }

          console.log("SMOKE FLOW " + JSON.stringify({ ...clicked, git: gitInfo, agent }));
        }

        console.log("SMOKE OK " + JSON.stringify(probe));
        clearTimeout(timeout);
        setTimeout(() => app.exit(0), 300);
      } catch (error) {
        fail(error.message);
      }
    });
    mainWindow.webContents.on("console-message", (event) => {
      if (event.level === "error") console.error("RENDERER:", event.message);
    });
    mainWindow.showInactive();
  }

  if (devServerUrl && process.env.ANYWAY_DEVTOOLS === "1")
    mainWindow.webContents.openDevTools({ mode: "detach" });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow();
  });
});

app.on("window-all-closed", () => {
  terminal.dispose();
  files.stopWatch();
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  ai.stopEmbedded();
  debuggerSession.dispose();
  projectTests.dispose();
  terminal.dispose();
});

process.on("uncaughtException", (error) => {
  console.error("MAIN ERROR:", error);
  if (mainWindow && !mainWindow.isDestroyed()) {
    dialog.showErrorBox("Anyway error", String(error?.message ?? error));
  }
});
