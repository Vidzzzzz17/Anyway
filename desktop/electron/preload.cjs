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
    write: (filePath, content, savedContent) => invoke("fs:write", filePath, content, savedContent),
    applyReviewed: (changes) => invoke("fs:applyReviewed", changes),
    create: (parent, name, type) => invoke("fs:create", parent, name, type),
    readSearchTarget: (filePath) => invoke("fs:readSearchTarget", filePath),
    search: (query, options) => invoke("fs:search", query, options),
    outline: (extension, buffer) => invoke("fs:outline", extension, buffer),
    syntax: (extension, buffer) => invoke("fs:syntax", extension, buffer),
    symbols: (request) => invoke("fs:symbols", request),
    renamePreview: (request) => invoke("fs:renamePreview", request),
    replacePreview: (request) => invoke("fs:replacePreview", request),
    applyReplace: (token) => invoke("fs:applyReplace", token),
    applyRename: (token) => invoke("fs:applyRename", token),
    readSymbolTarget: (filePath) => invoke("fs:readSymbolTarget", filePath),
    rank: (query, limit) => invoke("fs:rank", query, limit),
    onChanged: (callback) => listen("fs:changed", callback),
  },
  git: {
    status: () => invoke("git:status"),
    diff: (filePath, staged) => invoke("git:diff", filePath, staged),
    stage: (paths) => invoke("git:stage", paths),
    unstage: (file) => invoke("git:unstage", file),
    commit: (message) => invoke("git:commit", message),
    createBranch: (name) => invoke("git:create-branch", name),
    push: () => invoke("git:push"),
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
  projectTest: {
    preview: (kind = "test") => invoke("project-test:preview", kind),
    run: (approvalToken) => invoke("project-test:run", approvalToken),
    cancel: () => invoke("project-test:cancel"),
  },
  ai: {
    propose: (payload) => invoke("ai:propose", payload),
    agent: (payload) => invoke("ai:agent", payload),
    test: (payload) => invoke("ai:test", payload),
    complete: (payload) => invoke("ai:complete", payload),
    cancelCompletion: (requestId) => invoke("ai:cancelCompletion", requestId),
    models: () => invoke("ai:models"),
    installEmbedded: () => invoke("ai:installEmbedded"),
    stopEmbedded: () => invoke("ai:stopEmbedded"),
    removeEmbedded: () => invoke("ai:removeEmbedded"),
    onProgress: (callback) => listen("ai:progress", callback),
  },
  account: {
    start: () => invoke('account:start'), status: () => invoke('account:status'), cancel: () => invoke('account:cancel'), logout: () => invoke('account:logout'), open: () => invoke('account:open'),
  },
  settings: {
    get: () => invoke("settings:get"),
    setWorkspaceHistory: (enabled) => invoke("settings:setWorkspaceHistory", enabled),
    clearWorkspaceHistory: () => invoke("settings:clearWorkspaceHistory"),
    setKey: (provider, key) => invoke("settings:setKey", provider, key),
    clearKey: (provider) => invoke("settings:clearKey", provider),
    setPreference: (patch) => invoke("settings:setPreference", patch),
  },
  shell: {
    openExternal: (url) => invoke("shell:openExternal", url),
    showItemInFolder: (target) => invoke("shell:showItemInFolder", target),
  },
});
