export type Entry = { name: string; path: string; type: "dir" | "file" };

export type GitFile = {
  path: string;
  relative: string;
  index: string;
  working: string;
  untracked: boolean;
  staged: boolean;
};

export type GitStatus = {
  isRepo: boolean;
  branch: string;
  files: GitFile[];
  ahead: number;
  behind: number;
};

export type FileRead = { content: string; mtimeMs: number };

export type ProposedFile = { fileName: string; content: string };
export type ReviewSnapshot = FileRead & { ctimeMs: number; dev: number; ino: number };
export type ReviewedFile = ProposedFile & { before: ReviewSnapshot };
export type ReviewedChange = { path: string; content: string; expected: ReviewSnapshot };

export type AgentSession = {
  id: string;
  request: string;
  mode: "Agent" | "Plan";
  project: string;
  provider: AiProvider;
  model: string;
  status: "running" | "completed" | "failed" | "cancelled";
  permissionScopes: string[];
  policy: string;
  createdAt: string;
  updatedAt: string;
  events: { at: string; kind: string; label: string }[];
  result: { summary: string; changedFiles: number; plan: string[] } | null;
  error: string | null;
};

export type Proposal = {
  summary: string;
  plan: string[];
  files: ProposedFile[];
  model: string;
  sessionId?: string;
};

export type ReviewedProposal = Omit<Proposal, "files"> & { files: ReviewedFile[]; renameToken?: string };

export type OutlineSymbol = { name: string; kind: string; line: number; column: number };
export type FileOutline = { symbols: OutlineSymbol[]; limited: boolean };
export type SyntaxProblem = { from: number; to: number; code: number; message: string };

export type SymbolLocation = {
  path: string;
  relative: string;
  line: number;
  column: number;
  text: string;
  kind: "definition" | "reference" | "rename";
  spelling?: string;
  prefix?: string;
  suffix?: string;
};
export type SymbolLookup = {
  definitions: SymbolLocation[];
  references: SymbolLocation[];
  filesScanned: number;
  limited: boolean;
  mode: "compiler" | "name";
  renameLocations: SymbolLocation[];
  renameReason: string;
  renameAnchor?: string | null;
};
export type SymbolPosition = { symbol: string; line: number; column: number };
export type NavigationKind = "definition" | "reference" | "rename";
export type SymbolRequest = { symbol: string; activePath?: string; buffer?: string;
  line?: number; column?: number; kind?: NavigationKind; };

export type SearchResult = { path: string; relative: string; line: number; column: number; match: string; text: string };
export type SearchOptions = { matchCase: boolean; wholeWord: boolean };

export type RankedFile = { path: string; relative: string; score: number };
export type SemanticSearchResult = { path: string; relative: string; score: number; line: number; excerpt: string };
export type SemanticSearchResponse = { results: SemanticSearchResult[]; stats: { indexed: number; reused: number; removed: number; limited: boolean } };
export type ProjectGraph = {
  generatedAt: string;
  limited: boolean;
  summary: { files: number; localImports: number; externalImports: number; unresolvedImports: number; packages: number; bytesRead: number };
  manifest: { name?: string | null; packageManager?: string | null; scripts?: string[]; dependencies?: string[] };
  nodes: { id: string; kind: string; hash: string; size: number }[];
  edges: { from: string; to: string; kind: string }[];
  unresolved: { from: string; specifier: string }[];
  hotspots: { path: string; incoming: number; outgoing: number }[];
  packages: string[];
};

export type FocusedEdit = { filePath: string; from: number; to: number; document: string };
export type AgentStep = { kind: "read" | "search" | "list" | "note"; label: string };

export type Theme = "light" | "dark" | "system";
export type AiProvider = "ollama" | "openrouter" | "gateway";

export type ModelInfo = {
  id: string;
  name: string;
  provider: AiProvider;
  free: boolean;
  note?: string;
};

export type ProviderInfo = {
  id: AiProvider;
  name: string;
  subtitle: string;
  requiresKey: boolean;
  docsUrl: string;
  hint: string;
};

export type ModelCatalog = {
  providers: ProviderInfo[];
  models: ModelInfo[];
  ollama: { available: boolean; models: string[] };
};

export type Settings = {
  apiKeySet: boolean;
  openrouterKeySet: boolean;
  provider: AiProvider;
  model: string;
  theme: Theme;
  ollamaUrl: string;
  fontSize: number;
  defaultMode: "Agent" | "Plan";
  autoOpenFolder: boolean;
  recentFolders: string[];
  lastFolder: string | null;
  version: string;
};

export type AppInfo = { version: string; platform: string; isPackaged: boolean };

export type TermData = { stream: "out" | "err" | "system"; text: string };
export type TermExit = { code: number | null; signal: string | null };
export type PreviewState = {
  status: "stopped" | "starting" | "running" | "stopping" | "error";
  url: string | null;
  port: number | null;
  root: string | null;
  output: { stream: "out" | "err"; text: string }[];
};
export type PreviewEvent =
  | { type: "state"; state: PreviewState }
  | { type: "output"; stream: "out" | "err"; text: string };

export type ProjectTestPreview = {
  token: string;
  workspace: string;
  script: string;
  command: string;
  timeoutMs: number;
};
export type ProjectTestLocation = Omit<SymbolLocation, "kind">;
export type ProjectTestResult = {
  status: "passed" | "failed" | "timed-out" | "cancelled" | "error";
  exitCode: number | null;
  output: string;
  truncated: boolean;
  locations: ProjectTestLocation[];
};

export type DebugAction = "continue" | "step-over" | "step-in" | "step-out";
export type DebugPreview = { token: string; file: string; workspace: string; line: number };
export type DebugFrame = { name: string; path: string | null; line: number; column: number };
export type DebugState = {
  id: string;
  status: "starting" | "running" | "paused" | "stopping" | "finished" | "stopped" | "error";
  frames: DebugFrame[];
  output: string;
  message: string | null;
};

type Unsubscribe = () => void;

export type AnywayApi = {
  platform: string;
  window: {
    minimize: () => Promise<void>;
    toggleMaximize: () => Promise<boolean>;
    close: () => Promise<void>;
    isMaximized: () => Promise<boolean>;
    onMaximized: (callback: (maximized: boolean) => void) => Unsubscribe;
  };
  app: { info: () => Promise<AppInfo> };
  dialog: {
    openFolder: () => Promise<{ root: string; name: string } | null>;
    openFolderAt: (dir: string) => Promise<{ root: string; name: string }>;
    saveAs: (name: string, content: string) => Promise<string | null>;
  };
  fs: {
    list: (dir: string) => Promise<Entry[]>;
    listAll: () => Promise<string[]>;
    read: (filePath: string) => Promise<FileRead>;
    write: (filePath: string, content: string) => Promise<{ mtimeMs: number }>;
    applyReviewed: (changes: ReviewedChange[]) => Promise<{
      written: { path: string; after: ReviewSnapshot }[];
      failure: string | null;
    }>;
    create: (parent: string, name: string, type: "file" | "dir") => Promise<{ path: string; type: string }>;
    readSearchTarget: (path: string) => Promise<{ content: string; mtimeMs: number }>;
    search: (query: string, options: SearchOptions) => Promise<SearchResult[]>;
    outline: (extension: string, buffer: string) => Promise<FileOutline | null>;
    syntax: (extension: string, buffer: string) => Promise<SyntaxProblem[] | null>;
    symbols: (request: SymbolRequest) => Promise<SymbolLookup>;
    renamePreview: (request: SymbolPosition & { newName: string; anchor: string; activePath: string }) =>
      Promise<ReviewedProposal>;
    applyRename: (token: string) => Promise<{
      written: { path: string; after: ReviewSnapshot }[];
      failure: string | null;
    }>;
    readSymbolTarget: (filePath: string) => Promise<FileRead>;
    rank: (query: string, limit?: number) => Promise<RankedFile[]>;
    semanticSearch: (query: string, limit?: number) => Promise<SemanticSearchResponse>;
    projectGraph: () => Promise<ProjectGraph>;
    onChanged: (callback: () => void) => Unsubscribe;
  };
  git: {
    status: () => Promise<GitStatus>;
    diff: (filePath: string, staged?: boolean) => Promise<{ diff: string; error?: string }>;
    stage: (paths?: string[]) => Promise<{ ok: boolean }>;
    commit: (message: string) => Promise<{ output: string }>;
  };
  terminal: {
    run: (command: string) => Promise<{ pid: number }>;
    stop: () => Promise<{ stopped: boolean }>;
    onData: (callback: (data: TermData) => void) => Unsubscribe;
    onExit: (callback: (data: TermExit) => void) => Unsubscribe;
  };
  debug: {
    preview: (file: string, line: number) => Promise<DebugPreview>;
    start: (token: string) => Promise<{ id: string }>;
    step: (id: string, action: DebugAction) => Promise<void>;
    stop: () => Promise<boolean>;
    onState: (callback: (state: DebugState) => void) => Unsubscribe;
  };
  preview: {
    start: () => Promise<PreviewState>;
    stop: () => Promise<PreviewState>;
    status: () => Promise<PreviewState>;
    onEvent: (callback: (event: PreviewEvent) => void) => Unsubscribe;
  };
  projectTest: {
    preview: (kind?: "test" | "typecheck") => Promise<ProjectTestPreview>;
    run: (approvalToken: string) => Promise<ProjectTestResult>;
    cancel: () => Promise<boolean>;
  };
  ai: {
    propose: (payload: {
      request: string;
      mode: "Agent" | "Plan";
      activeFile: string;
      files: { name: string; content: string }[];
      provider: AiProvider;
      model: string;
    }) => Promise<Proposal>;
    agent: (payload: {
      request: string;
      mode: "Agent" | "Plan";
      activeFile: string;
      files: { name: string; content: string }[];
      provider: AiProvider;
      model: string;
      focused?: FocusedEdit;
    }) => Promise<ReviewedProposal>;
    cancel: () => Promise<{ cancelled: boolean }>;
    sessions: {
      list: (limit?: number) => Promise<AgentSession[]>;
      get: (id: string) => Promise<AgentSession | null>;
    };
    onProgress: (callback: (step: AgentStep & { sessionId?: string | null }) => void) => Unsubscribe;
    complete: (payload: { requestId: string; prefix: string; suffix: string; filePath: string; provider: AiProvider; model: string }) => Promise<{ completion: string }>;
    cancelCompletion: (requestId: string) => Promise<void>;
    test: (payload: {
      provider: AiProvider;
      key?: string;
      model?: string;
      url?: string;
    }) => Promise<{ ok: boolean; model: string; models?: string[] }>;
    models: () => Promise<ModelCatalog>;
  };
  settings: {
    get: () => Promise<Settings>;
    setKey: (provider: AiProvider, key: string) => Promise<Settings>;
    clearKey: (provider: AiProvider) => Promise<Settings>;
    setPreference: (patch: Partial<Pick<Settings, "provider" | "model" | "theme" | "ollamaUrl" | "fontSize" | "defaultMode" | "autoOpenFolder">>) => Promise<Settings>;
  };
  shell: {
    openExternal: (url: string) => Promise<void>;
    showItemInFolder: (target: string) => Promise<boolean>;
  };
};

declare global {
  interface Window {
    anyway?: AnywayApi;
  }
}

export const api = window.anyway as AnywayApi;

export function errorMessage(error: unknown) {
  const raw = error instanceof Error ? error.message : String(error ?? "Something went wrong.");
  return raw.replace(/^Error invoking remote method '[^']+': Error: /, "").replace(/^Error: /, "");
}

export function baseName(filePath: string) {
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

export function dirName(filePath: string) {
  const idx = Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\"));
  return idx > 0 ? filePath.slice(0, idx) : filePath;
}

export function languageOf(filePath: string) {
  const ext = filePath.toLowerCase().split(".").pop() ?? "";
  const map: Record<string, string> = {
    ts: "TypeScript",
    tsx: "TypeScript React",
    js: "JavaScript",
    jsx: "JavaScript React",
    mjs: "JavaScript",
    cjs: "JavaScript",
    json: "JSON",
    css: "CSS",
    scss: "SCSS",
    html: "HTML",
    htm: "HTML",
    md: "Markdown",
    mdx: "MDX",
    py: "Python",
    rs: "Rust",
    go: "Go",
    yml: "YAML",
    yaml: "YAML",
    sh: "Shell",
    toml: "TOML",
    sql: "SQL",
    txt: "Plain Text",
  };
  return map[ext] ?? "Plain Text";
}
