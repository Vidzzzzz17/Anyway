import { app, BrowserWindow, ipcMain, Menu, dialog, shell, safeStorage } from "electron";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import * as files from "./services/files.mjs";
import { runCompilerNavigation } from "./services/compiler-navigation-job.mjs";
import { createRenameReview } from "./services/rename-review.mjs";
import { readNavigationTarget, searchSymbols } from "./services/symbol-navigation.mjs";
import * as git from "./services/git.mjs";
import * as terminal from "./services/terminal.mjs";
import { ProjectTestRunner } from "./services/project-test.mjs";
import { ProjectDebugger } from "./services/project-debugger.mjs";
import * as ai from "./services/ai.mjs";
import * as settings from "./services/settings.mjs";
import { scopeRequest, literalFile } from "./services/request-policy.mjs";
import { createAgentSessionStore } from "./services/agent-sessions.mjs";
import { createTaskArtifactStore } from "./services/task-artifacts.mjs";
import { buildStructuredPlan, runParallelResearch } from "./services/agent-orchestrator.mjs";
import { buildChangeLedger, buildFailureFixRequest, buildVerificationPlan } from "./services/verification-plan.mjs";
import { inspectWorkspace, planAppScaffold } from "./services/app-scaffold.mjs";
import { createTaskWorktree, listWorktrees, removeTaskWorktree } from "./services/worktree-manager.mjs";
import { loadWorkspaceRules } from "./services/workspace-rules.mjs";
import { previewWorkspaceReplace } from "./services/workspace-replace.mjs";
import { buildPrHandoff } from "./services/pr-handoff.mjs";
import { checkDeployReadiness } from "./services/deploy-readiness.mjs";
import { AutoUpdater } from "./services/auto-updater.mjs";
import { importGitHubIssue } from "./services/issue-task.mjs";
import { auditProposedChanges } from "./services/review-audit.mjs";
import { extractDesignTokens } from "./services/ui-tokens.mjs";
import { listWorkflows } from "./services/workflows.mjs";
import { createTaskQueueStore } from "./services/task-queue.mjs";
import { createMcpConnectorManager } from "./services/mcp-connectors.mjs";
import { PreviewServerManager } from "./services/preview-server.mjs";
import { buildProjectGraph } from "./services/project-graph.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isSmoke = process.env.ANYWAY_SMOKE === "1";
const devServerUrl = process.env.VITE_DEV_SERVER_URL;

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
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false,
      webviewTag: true,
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

  if (devServerUrl) win.loadURL(devServerUrl);
  else win.loadFile(path.join(__dirname, "../dist/index.html"));

  return win;
}

function registerIpc(win, agentSessions, taskArtifacts, updater, taskQueue, mcp) {
  const activeAgents = new Map();
  const pendingReviews = new Map();
  const previewServer = new PreviewServerManager({ getRoot: files.getRoot });
  previewServer.subscribe((event) => {
    if (!win.isDestroyed()) win.webContents.send("preview:event", event);
  });
  win.webContents.once("destroyed", () => void previewServer.dispose());
  win.once("closed", () => void previewServer.dispose());
  const send = (channel, payload) => {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  };
  files.setChangeHandler(() => send("fs:changed"));

  const handle = (channel, fn) => ipcMain.handle(channel, async (event, ...args) => fn(...args, event));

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
    await previewServer.stop();
    const opened = await files.chooseFolder(win);
    if (opened) settings.touchFolder(opened.root);
    return opened;
  });
  handle("dialog:openFolderAt", async (dir) => {
    if (debuggerSession.isRunning()) throw new Error("Stop debugging before opening another folder.");
    await previewServer.stop();
    if (!dir || !fs.existsSync(dir)) throw new Error("That folder no longer exists.");
    const opened = await files.openFolderAt(dir);
    settings.touchFolder(opened.root);
    return opened;
  });
  handle("dialog:saveAs", (name, content) => files.saveAs(win, name, content));

  handle("fs:list", (dir) => files.listDir(dir));
  handle("fs:listAll", () => files.listAll());
  handle("fs:read", (filePath) => files.readFile(filePath));
  handle("fs:write", (filePath, content) => files.writeFile(filePath, content));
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
  handle("fs:readSymbolTarget", async (filePath) => {
    const workspace = files.getNavigationWorkspace();
    const snapshot = await readNavigationTarget(workspace, filePath);
    if (workspace !== files.getNavigationWorkspace()) throw new Error("The workspace changed before the file opened.");
    return snapshot;
  });
  handle("fs:rank", (query, limit) => files.rankFiles(query, limit));
  handle("fs:semanticSearch", (query, limit) => files.semanticSearch(query, limit));
  handle("fs:projectGraph", async (event) => {
    if (event.sender !== win.webContents) throw new Error("Project analysis must come from the active Anyway window.");
    const workspace = files.getRoot();
    if (!workspace) throw new Error("Open a workspace before analyzing its project structure.");
    return buildProjectGraph(workspace);
  });
  handle("workspace:inspect", async (event) => {
    if (event.sender !== win.webContents) throw new Error("Workspace inspection must come from the active Anyway window.");
    const workspace = files.getRoot();
    if (!workspace) throw new Error("Open a workspace before inspecting it.");
    return inspectWorkspace(workspace);
  });
  handle("workspace:scaffoldPlan", async (prompt, event) => {
    if (event.sender !== win.webContents) throw new Error("App scaffolding must come from the active Anyway window.");
    const workspace = files.getRoot();
    if (!workspace) throw new Error("Open an empty or existing workspace folder first.");
    return planAppScaffold(workspace, prompt);
  });
  handle("workspace:research", async (payload, event) => {
    if (event.sender !== win.webContents) throw new Error("Parallel research must come from the active Anyway window.");
    const workspace = files.getRoot();
    if (!workspace) throw new Error("Open a workspace before running project research.");
    return runParallelResearch(payload, {
      getRoot: files.getRoot,
      inspectWorkspace,
      buildProjectGraph,
      semanticSearch: (query, limit) => files.semanticSearch(query, limit),
      loadWorkspaceRules,
      extractDesignTokens,
    }, {
      onStep: (step) => send("ai:progress", { ...step, runId: payload?.runId, sessionId: payload?.sessionId ?? null }),
    });
  });
  handle("workspace:verificationPlan", async (changedFiles, event) => {
    if (event.sender !== win.webContents) throw new Error("Verification planning must come from the active Anyway window.");
    const workspace = files.getRoot();
    const graph = workspace ? await buildProjectGraph(workspace).catch(() => null) : null;
    return buildVerificationPlan({ changedFiles, graph, root: workspace ?? "" });
  });
  handle("workspace:fixPrompt", (payload, event) => {
    if (event.sender !== win.webContents) throw new Error("Fix prompt generation must come from the active Anyway window.");
    return buildFailureFixRequest(payload ?? {});
  });
  handle("workspace:rules", async (event) => {
    if (event.sender !== win.webContents) throw new Error("Workspace rules are only available to the active Anyway window.");
    const workspace = files.getRoot();
    if (!workspace) return { files: [], totalBytes: 0, limited: false, promptContext: "" };
    return loadWorkspaceRules(workspace);
  });
  handle("workspace:replacePreview", async (payload, event) => {
    if (event.sender !== win.webContents) throw new Error("Replace preview must come from the active Anyway window.");
    const workspace = files.getRoot();
    if (!workspace) throw new Error("Open a workspace before previewing replacements.");
    return previewWorkspaceReplace(workspace, payload ?? {});
  });
  handle("workspace:deployReadiness", async (event) => {
    if (event.sender !== win.webContents) throw new Error("Deploy audit must come from the active Anyway window.");
    const workspace = files.getRoot();
    if (!workspace) throw new Error("Open a workspace before checking deploy readiness.");
    return checkDeployReadiness(workspace);
  });
  handle("workspace:prHandoff", async (payload, event) => {
    if (event.sender !== win.webContents) throw new Error("PR handoff must come from the active Anyway window.");
    const workspace = files.getRoot();
    const session = payload?.sessionId ? await agentSessions.get(String(payload.sessionId), workspace) : null;
    const artifact = session ? await taskArtifacts.get(String(payload.sessionId)) : null;
    return buildPrHandoff({ workspace, session, artifact, baseBranch: payload?.baseBranch || "main" });
  });
  handle("worktrees:list", async (event) => {
    if (event.sender !== win.webContents) throw new Error("Worktree status is only available to the active Anyway window.");
    return listWorktrees(files.getRoot());
  });
  handle("worktrees:create", async (taskName, baseRef, event) => {
    if (event.sender !== win.webContents) throw new Error("Worktree creation must come from the active Anyway window.");
    return createTaskWorktree(files.getRoot(), taskName, baseRef || "HEAD");
  });
  handle("worktrees:remove", async (worktreePath, force, event) => {
    if (event.sender !== win.webContents) throw new Error("Worktree removal must come from the active Anyway window.");
    return removeTaskWorktree(files.getRoot(), worktreePath, { force: force === true });
  });
  handle("issue:import", async (reference, event) => {
    if (event.sender !== win.webContents) throw new Error("Issue import must come from the active Anyway window.");
    return importGitHubIssue(reference);
  });
  handle("review:audit", (proposedFiles, event) => {
    if (event.sender !== win.webContents) throw new Error("Review audit must come from the active Anyway window.");
    return auditProposedChanges(proposedFiles, files.getRoot() ?? "");
  });
  handle("workspace:designTokens", async (event) => {
    if (event.sender !== win.webContents) throw new Error("Design tokens are only available to the active Anyway window.");
    const workspace = files.getRoot();
    if (!workspace) return { files: [], tokens: [], colors: [], hasDarkTheme: false, promptContext: "" };
    return extractDesignTokens(workspace);
  });
  handle("workspace:workflows", async (event) => {
    if (event.sender !== win.webContents) throw new Error("Workflows are only available to the active Anyway window.");
    return listWorkflows(files.getRoot());
  });
  handle("queue:list", (event) => {
    if (event.sender !== win.webContents) throw new Error("Task queue is only available to the active Anyway window.");
    return taskQueue.list(files.getRoot() ?? "");
  });
  handle("queue:add", (input, event) => {
    if (event.sender !== win.webContents) throw new Error("Task queue edits must come from the active Anyway window.");
    return taskQueue.add({ ...input, project: files.getRoot() ?? "" });
  });
  handle("queue:updateStatus", (id, status, event) => {
    if (event.sender !== win.webContents) throw new Error("Task queue edits must come from the active Anyway window.");
    return taskQueue.updateStatus(String(id ?? ""), String(status ?? ""), files.getRoot() ?? "");
  });
  handle("queue:remove", (id, event) => {
    if (event.sender !== win.webContents) throw new Error("Task queue edits must come from the active Anyway window.");
    return taskQueue.remove(String(id ?? ""), files.getRoot() ?? "");
  });
  handle("ai:artifacts:get", (sessionId, event) => {
    if (event.sender !== win.webContents) throw new Error("Task artifacts are only available to the active Anyway window.");
    return agentSessions.get(sessionId, files.getRoot() ?? "").then((session) => session ? taskArtifacts.get(sessionId) : null);
  });
  handle("ai:artifacts:list", (limit, event) => {
    if (event.sender !== win.webContents) throw new Error("Task artifacts are only available to the active Anyway window.");
    return agentSessions.list(limit, files.getRoot() ?? "").then(async (sessions) => {
      const ids = new Set(sessions.map((session) => session.id));
      return (await taskArtifacts.list(100)).filter((item) => ids.has(item.sessionId));
    });
  });
  handle("ai:artifacts:updatePlanStep", (sessionId, stepId, status, event) => {
    if (event.sender !== win.webContents) throw new Error("Task artifacts are only available to the active Anyway window.");
    return agentSessions.get(sessionId, files.getRoot() ?? "").then((session) => {
      if (!session) throw new Error("This task belongs to a different workspace.");
      return taskArtifacts.updatePlanStep(sessionId, stepId, status);
    });
  });
  handle("ai:artifacts:saveChanges", (sessionId, changes, event) => {
    if (event.sender !== win.webContents) throw new Error("Task artifacts are only available to the active Anyway window.");
    return agentSessions.get(sessionId, files.getRoot() ?? "").then((session) => {
      if (!session) throw new Error("This task belongs to a different workspace.");
      return taskArtifacts.saveChanges(sessionId, changes).then(async (record) => {
        if (session.queueId && record?.changes.length) {
          const status = record.changes.every((item) => item.status === "accepted") ? "completed" :
            record.changes.every((item) => item.status === "discarded") ? "cancelled" : "queued";
          await taskQueue.finishRun(session.id, status);
          if (pendingReviews.get(event.sender.id) === session.id) pendingReviews.delete(event.sender.id);
        }
        return record;
      });
    });
  });
  handle("ai:artifacts:recordVerification", (sessionId, entry, event) => {
    if (event.sender !== win.webContents) throw new Error("Task artifacts are only available to the active Anyway window.");
    return agentSessions.get(sessionId, files.getRoot() ?? "").then((session) => {
      if (!session) throw new Error("This task belongs to a different workspace.");
      return taskArtifacts.recordVerification(sessionId, entry);
    });
  });

  handle("git:status", () => git.status());
  handle("git:diff", (filePath, staged) => git.diff(filePath, staged));
  handle("git:stage", (paths) => git.stage(paths));
  handle("git:commit", (message) => git.commit(message));

  handle("term:run", (command) => {
    if (debuggerSession.isRunning()) throw new Error("Stop debugging before starting a terminal command.");
    if (projectTests.isRunning()) throw new Error("Stop the project test before starting a terminal command.");
    terminal.setTerminalSender(win.webContents);
    return terminal.run(command);
  });
  handle("term:stop", () => terminal.stop());

  const testOwner = win.webContents.id;
  win.webContents.once("destroyed", () => projectTests.dispose(testOwner));
  handle("project-test:suite", (event) => projectTests.previewSuite(event.sender.id));
  handle("project-test:preview", (kind, event) => projectTests.preview(event.sender.id, kind));
  handle("project-test:run", (token, event) => {
    if (debuggerSession.isRunning()) throw new Error("Stop debugging before starting a project test.");
    if (terminal.isRunning()) throw new Error("Stop the running terminal command before starting project tests.");
    return projectTests.run(event.sender.id, token);
  });
  handle("project-test:cancel", (event) => projectTests.stop(event.sender.id));

  handle("preview:start", async (event) => {
    if (event.sender !== win.webContents) throw new Error("Preview requests must come from the active Anyway window.");
    if (debuggerSession.isRunning()) throw new Error("Stop debugging before starting the app preview.");
    if (projectTests.isRunning()) throw new Error("Wait for the project test to finish before starting the app preview.");
    if (terminal.isRunning()) throw new Error("Stop the running terminal command before starting the app preview.");
    return previewServer.start();
  });
  handle("preview:stop", (event) => {
    if (event.sender !== win.webContents) throw new Error("Preview requests must come from the active Anyway window.");
    return previewServer.stop();
  });
  handle("preview:status", (event) => {
    if (event.sender !== win.webContents) throw new Error("Preview status is only available to the active Anyway window.");
    return previewServer.snapshot();
  });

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
  handle("ai:agent", async (payload, event) => {
    payload = scopeRequest(payload);
    const workspace = files.getNavigationWorkspace();
    const owner = event.sender.id;
    if (activeAgents.has(owner)) throw new Error("Anyway is already working on a task in this window.");
    const controller = new AbortController();
    const cancel = () => controller.abort();
    activeAgents.set(owner, controller);
    event.sender.once("destroyed", cancel);
    let session = null;
    try {
      if (payload?.focused === undefined) {
        session = await agentSessions.create({
          request: payload?.request,
          mode: payload?.mode,
          project: files.getRoot() ?? "",
          provider: payload.mode === "Agent" && literalFile(payload.request) ? "local" : payload.provider,
          model: payload.mode === "Agent" && literalFile(payload.request) ? "Exact text" : payload.model,
          promptOnly: payload.promptOnly,
          queueId: payload.queueId,
        });
        if (session.queueId) await taskQueue.start(session.queueId, session.project, session.id, payload.request);
        event.sender.send("ai:progress", { kind: "note", label: "Task session created", runId: payload.runId, sessionId: session.id });
      }
      if (workspace !== files.getNavigationWorkspace()) throw new Error("Workspace changed. Start the request again.");
      const result = await ai.agentPropose(payload, async (step) => {
        if (session) await agentSessions.checkpoint(session.id, step);
        if (!event.sender.isDestroyed()) event.sender.send("ai:progress", { ...step, runId: payload.runId, sessionId: session?.id ?? null });
      }, controller.signal);
      controller.signal.throwIfAborted();
      if (workspace !== files.getNavigationWorkspace()) throw new Error("Workspace changed. Start the request again.");
      if (session) {
        const root = files.getRoot() ?? "";
        const structuredPlan = buildStructuredPlan(result.plan, (result.files ?? []).map((f) => f.fileName));
        const changeLedger = buildChangeLedger(result.files ?? [], root, result.files?.length ? "proposed" : "accepted");
        const reviewAudit = result.files?.length ? auditProposedChanges(result.files, root) : null;
        await taskArtifacts.savePlan(session.id, structuredPlan);
        await taskArtifacts.saveChanges(session.id, changeLedger);
        await taskArtifacts.saveCheckpoint(session.id, {
          phase: result.files?.length ? "review" : "done",
          request: payload?.request,
          mode: payload?.mode,
          activeFile: payload?.activeFile ?? "",
          contextFiles: (payload?.files ?? []).map((f) => f.name),
          completedRoles: payload?.completedRoles ?? [],
        });
        controller.signal.throwIfAborted();
        if (session.queueId) {
          await taskQueue.finishRun(session.id, result.files.length ? "review" : "queued");
          if (result.files.length) pendingReviews.set(owner, session.id);
          controller.signal.throwIfAborted();
        }
        await agentSessions.finish(session.id, result);
        controller.signal.throwIfAborted();
        result.sessionId = session.id;
        result.planSteps = structuredPlan;
        result.changeLedger = changeLedger;
        result.reviewAudit = reviewAudit;
      }
      return result;
    } catch (error) {
      if (session) {
        await taskArtifacts.saveCheckpoint(session.id, {
          phase: controller.signal.aborted ? "cancelled" : "failed",
          request: payload?.request,
          mode: payload?.mode,
          activeFile: payload?.activeFile ?? "",
          contextFiles: (payload?.files ?? []).map((f) => f.name),
          completedRoles: payload?.completedRoles ?? [],
        }).catch(() => {});
        if (session.queueId) await taskQueue.finishRun(session.id, controller.signal.aborted ? "cancelled" : "failed").catch(() => {});
        await agentSessions.fail(session.id, controller.signal.aborted ? "Task cancelled by the user." : error?.message, controller.signal.aborted);
      }
      throw error;
    } finally {
      event.sender.off("destroyed", cancel);
      if (activeAgents.get(owner) === controller) activeAgents.delete(owner);
    }
  });
  handle("ai:cancel", async (event) => {
    const owner = event.sender.id;
    const controller = activeAgents.get(owner);
    const review = pendingReviews.get(owner);
    if (review && !controller) {
      pendingReviews.delete(owner);
      await taskQueue.finishRun(review, "queued", "review");
    }
    if (!controller) return { cancelled: false };
    controller.abort();
    return { cancelled: true };
  });
  handle("ai:sessions:list", (limit) => agentSessions.list(limit, files.getRoot() ?? ""));
  handle("ai:sessions:get", (id) => agentSessions.get(String(id ?? ""), files.getRoot() ?? ""));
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

  handle("settings:get", () => settings.publicSettings());
  handle("settings:setKey", (provider, key) => settings.setKey(provider, key));
  handle("settings:clearKey", (provider) => settings.clearKey(provider));
  handle("settings:setPreference", (patch) => settings.setPreference(patch));

  handle("shell:openExternal", (url) => {
    if (!/^https?:\/\//.test(String(url))) throw new Error("Only http(s) links can be opened.");
    return shell.openExternal(url);
  });
  handle("shell:showItemInFolder", (target) => {
    shell.showItemInFolder(target);
    return true;
  });

  const unsubscribeUpdates = updater.subscribe((state) => {
    send("update:event", state);
  });
  win.once("closed", () => unsubscribeUpdates());
  handle("update:status", (event) => {
    if (event.sender !== win.webContents) throw new Error("Update status is only available to the active Anyway window.");
    return updater.snapshot();
  });
  handle("update:check", (includePrerelease, event) => {
    if (event.sender !== win.webContents) throw new Error("Update checks must come from the active Anyway window.");
    return updater.check({ includePrerelease: includePrerelease === true });
  });
  handle("update:download", (event) => {
    if (event.sender !== win.webContents) throw new Error("Update downloads must come from the active Anyway window.");
    return updater.download();
  });
  handle("update:install", async (event) => {
    if (event.sender !== win.webContents) throw new Error("Update installation must come from the active Anyway window.");
    return updater.install();
  });
  handle("update:openRelease", (event) => {
    if (event.sender !== win.webContents) throw new Error("Release links must come from the active Anyway window.");
    const url = updater.snapshot().releaseUrl;
    if (!url || !/^https:\/\/github\.com\//.test(url)) throw new Error("No GitHub release URL is available.");
    return shell.openExternal(url);
  });

  handle("mcp:presets", (event) => {
    if (event.sender !== win.webContents) throw new Error("MCP presets are only available to the active Anyway window.");
    return mcp.presets();
  });
  handle("mcp:list", (event) => {
    if (event.sender !== win.webContents) throw new Error("MCP connectors are only available to the active Anyway window.");
    return mcp.list();
  });
  handle("mcp:add", (input, event) => {
    if (event.sender !== win.webContents) throw new Error("MCP connector edits must come from the active Anyway window.");
    return mcp.add(input);
  });
  handle("mcp:remove", (id, event) => {
    if (event.sender !== win.webContents) throw new Error("MCP connector edits must come from the active Anyway window.");
    return mcp.remove(String(id ?? ""));
  });
  handle("mcp:connect", (id, event) => {
    if (event.sender !== win.webContents) throw new Error("MCP connections must come from the active Anyway window.");
    return mcp.connect(String(id ?? ""));
  });
  handle("mcp:disconnect", (id, event) => {
    if (event.sender !== win.webContents) throw new Error("MCP connections must come from the active Anyway window.");
    return mcp.disconnect(String(id ?? ""));
  });
  handle("mcp:callTool", (id, toolName, args, event) => {
    if (event.sender !== win.webContents) throw new Error("MCP tool calls must come from the active Anyway window.");
    return mcp.callTool(String(id ?? ""), String(toolName ?? ""), args);
  });
  handle("mcp:toolSummary", (event) => {
    if (event.sender !== win.webContents) throw new Error("MCP status is only available to the active Anyway window.");
    return mcp.connectedToolSummary();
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
  const agentSessions = createAgentSessionStore(app.getPath("userData"));
  const taskArtifacts = createTaskArtifactStore(app.getPath("userData"));
  const taskQueue = createTaskQueueStore(app.getPath("userData"));
  const mcp = createMcpConnectorManager({
    directory: app.getPath("userData"),
    getRoot: files.getRoot,
    encrypt: (secret) => {
      if (!safeStorage.isEncryptionAvailable()) {
        throw new Error("Windows credential encryption is unavailable on this machine.");
      }
      return safeStorage.encryptString(secret).toString("base64");
    },
    decrypt: (encoded) => {
      try {
        return safeStorage.decryptString(Buffer.from(encoded, "base64"));
      } catch {
        return "";
      }
    },
  });
  app.on("before-quit", () => mcp.disposeAll());
  const updater = new AutoUpdater({
    currentVersion: app.getVersion(),
    downloadDir: path.join(app.getPath("userData"), "updates"),
    launchInstaller: async (filePath, platform) => {
      const error = await shell.openPath(filePath);
      if (error) throw new Error(`Could not launch the installer: ${error}`);
      if (platform === "win32") setTimeout(() => app.quit(), 400);
    },
  });
  await agentSessions.recoverInterrupted();
  await taskQueue.recoverInterrupted();
  mainWindow = createWindow();
  registerIpc(mainWindow, agentSessions, taskArtifacts, updater, taskQueue, mcp);
  if (app.isPackaged && !isSmoke) {
    setTimeout(async () => {
      const checked = await updater.check({ includePrerelease: false });
      if (checked.status === "available" && checked.assetUrl && settings.publicSettings().autoDownloadUpdates !== false) {
        await updater.download();
      }
    }, 8_000).unref?.();
  }

  mainWindow.once("ready-to-show", () => {
    if (!isSmoke) mainWindow.show();
  });

  if (isSmoke) {
    const fail = (message) => {
      console.error("SMOKE FAIL: " + message);
      app.exit(1);
    };
    const timeout = setTimeout(
      () => fail("did not finish loading in time"),
      process.env.ANYWAY_SMOKE_AGENT === "1" ? 300_000 : 30_000,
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
