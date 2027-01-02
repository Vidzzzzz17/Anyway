const { contextBridge, ipcRenderer } = require("electron");

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);
const listen = (channel, callback) => {
  const handler = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld("anyway", {
  platform: process.platform,
  window: {
    minimize: () => invoke("window:minimize"),
    toggleMaximize: () => invoke("window:toggleMaximize"),
    close: () => invoke("window:close"),
    isMaximized: () => invoke("window:isMaximized"),
    onMaximized: (callback) => listen("window:maximized", callback),
  },
  app: {
    info: () => invoke("app:info"),
  },
  dialog: {
    openFolder: () => invoke("dialog:openFolder"),
    openFolderAt: (dir) => invoke("dialog:openFolderAt", dir),
    saveAs: (name, content) => invoke("dialog:saveAs", name, content),
  },
  fs: {
    list: (dir) => invoke("fs:list", dir),
    listAll: () => invoke("fs:listAll"),
    read: (filePath) => invoke("fs:read", filePath),
    write: (filePath, content) => invoke("fs:write", filePath, content),
    applyReviewed: (changes) => invoke("fs:applyReviewed", changes),
    create: (parent, name, type) => invoke("fs:create", parent, name, type),
    readSearchTarget: (filePath) => invoke("fs:readSearchTarget", filePath),
    search: (query, options) => invoke("fs:search", query, options),
    outline: (extension, buffer) => invoke("fs:outline", extension, buffer),
    syntax: (extension, buffer) => invoke("fs:syntax", extension, buffer),
    symbols: (request) => invoke("fs:symbols", request),
    renamePreview: (request) => invoke("fs:renamePreview", request),
    applyRename: (token) => invoke("fs:applyRename", token),
    readSymbolTarget: (filePath) => invoke("fs:readSymbolTarget", filePath),
    rank: (query, limit) => invoke("fs:rank", query, limit),
    semanticSearch: (query, limit) => invoke("fs:semanticSearch", query, limit),
    projectGraph: () => invoke("fs:projectGraph"),
    onChanged: (callback) => listen("fs:changed", callback),
  },
  workspace: {
    inspect: () => invoke("workspace:inspect"),
    scaffoldPlan: (prompt) => invoke("workspace:scaffoldPlan", prompt),
    research: (payload) => invoke("workspace:research", payload),
    verificationPlan: (changedFiles) => invoke("workspace:verificationPlan", changedFiles),
    fixPrompt: (payload) => invoke("workspace:fixPrompt", payload),
    rules: () => invoke("workspace:rules"),
    replacePreview: (payload) => invoke("workspace:replacePreview", payload),
    deployReadiness: () => invoke("workspace:deployReadiness"),
    prHandoff: (payload) => invoke("workspace:prHandoff", payload),
    designTokens: () => invoke("workspace:designTokens"),
    workflows: () => invoke("workspace:workflows"),
    importIssue: (reference) => invoke("issue:import", reference),
    auditReview: (files) => invoke("review:audit", files),
  },
  queue: {
    list: () => invoke("queue:list"),
    add: (input) => invoke("queue:add", input),
    updateStatus: (id, status) => invoke("queue:updateStatus", id, status),
    remove: (id) => invoke("queue:remove", id),
  },
  worktrees: {
    list: () => invoke("worktrees:list"),
    create: (taskName, baseRef) => invoke("worktrees:create", taskName, baseRef),
    remove: (worktreePath, force) => invoke("worktrees:remove", worktreePath, force),
  },
  git: {
    status: () => invoke("git:status"),
    diff: (filePath, staged) => invoke("git:diff", filePath, staged),
    stage: (paths) => invoke("git:stage", paths),
    commit: (message) => invoke("git:commit", message),
  },
  terminal: {
    run: (command) => invoke("term:run", command),
    stop: () => invoke("term:stop"),
    onData: (callback) => listen("term:data", callback),
    onExit: (callback) => listen("term:exit", callback),
  },
  debug: {
    preview: (file, line) => invoke("debug:preview", file, line),
    start: (token) => invoke("debug:start", token),
    step: (id, action) => invoke("debug:step", id, action),
    stop: () => invoke("debug:stop"),
    onState: (callback) => listen("debug:state", callback),
  },
  preview: {
    start: () => invoke("preview:start"),
    stop: () => invoke("preview:stop"),
    status: () => invoke("preview:status"),
    onEvent: (callback) => listen("preview:event", callback),
  },
  projectTest: {
    suite: () => invoke("project-test:suite"),
    preview: (kind = "test") => invoke("project-test:preview", kind),
    run: (approvalToken) => invoke("project-test:run", approvalToken),
    cancel: () => invoke("project-test:cancel"),
  },
  ai: {
    propose: (payload) => invoke("ai:propose", payload),
    agent: (payload) => invoke("ai:agent", payload),
    cancel: () => invoke("ai:cancel"),
    sessions: {
      list: (limit = 30) => invoke("ai:sessions:list", limit),
      get: (id) => invoke("ai:sessions:get", id),
    },
    artifacts: {
      get: (sessionId) => invoke("ai:artifacts:get", sessionId),
      list: (limit = 30) => invoke("ai:artifacts:list", limit),
      updatePlanStep: (sessionId, stepId, status) => invoke("ai:artifacts:updatePlanStep", sessionId, stepId, status),
      saveChanges: (sessionId, changes) => invoke("ai:artifacts:saveChanges", sessionId, changes),
      recordVerification: (sessionId, entry) => invoke("ai:artifacts:recordVerification", sessionId, entry),
    },
    test: (payload) => invoke("ai:test", payload),
    complete: (payload) => invoke("ai:complete", payload),
    cancelCompletion: (requestId) => invoke("ai:cancelCompletion", requestId),
    models: () => invoke("ai:models"),
    onProgress: (callback) => listen("ai:progress", callback),
  },
  settings: {
    get: () => invoke("settings:get"),
    setKey: (provider, key) => invoke("settings:setKey", provider, key),
    clearKey: (provider) => invoke("settings:clearKey", provider),
    setPreference: (patch) => invoke("settings:setPreference", patch),
  },
  shell: {
    openExternal: (url) => invoke("shell:openExternal", url),
    showItemInFolder: (target) => invoke("shell:showItemInFolder", target),
  },
  updates: {
    status: () => invoke("update:status"),
    check: (includePrerelease = false) => invoke("update:check", includePrerelease),
    download: () => invoke("update:download"),
    install: () => invoke("update:install"),
    openRelease: () => invoke("update:openRelease"),
    onEvent: (callback) => listen("update:event", callback),
  },
  mcp: {
    presets: () => invoke("mcp:presets"),
    list: () => invoke("mcp:list"),
    add: (input) => invoke("mcp:add", input),
    remove: (id) => invoke("mcp:remove", id),
    connect: (id) => invoke("mcp:connect", id),
    disconnect: (id) => invoke("mcp:disconnect", id),
    callTool: (id, toolName, args) => invoke("mcp:callTool", id, toolName, args),
    toolSummary: () => invoke("mcp:toolSummary"),
  },
});
