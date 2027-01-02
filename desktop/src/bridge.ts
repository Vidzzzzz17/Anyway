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
export type Baseline = ReviewSnapshot | { missing: true; content: "" };
export type ReviewedFile = ProposedFile & { before: Baseline };
export type ReviewedChange = { path: string; content: string; expected: Baseline; remove?: boolean };

export type AgentSession = {
  promptOnly?: boolean;
  id: string;
  request: string;
  mode: "Agent" | "Plan";
  project: string;
  provider: AiProvider | "local";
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

export type PlanStepStatus = "pending" | "in_progress" | "done" | "blocked" | "skipped";
export type PlanStep = {
  id: string;
  title: string;
  role: string;
  status: PlanStepStatus;
  files: string[];
};
export type ResearchRole = {
  role: string;
  label: string;
  status: string;
  durationMs: number;
  error: string | null;
};
export type ParallelResearch = {
  roles: ResearchRole[];
  totalMs: number;
  stack: string[];
  summary: { files: number; localImports: number; unresolvedImports: number; packages: number; bytesRead?: number };
  hotspots: { path: string; incoming: number; outgoing: number }[];
  relevantFiles: { path: string; line: number; score: number; excerpt: string }[];
  candidateTests: { path: string; line: number; excerpt: string }[];
  availableChecks: string[];
  uiFiles: { path: string; line: number; excerpt: string }[];
  promptContext: string;
  limited: boolean;
};
export type ChangeLedgerItem = {
  fileName: string;
  relative: string;
  added: number;
  removed: number;
  status: "proposed" | "accepted" | "discarded" | "undone";
};
export type CheckKind = "typecheck" | "test" | "lint" | "build";
export type VerificationCheck = {
  id: string;
  kind: CheckKind | "preview";
  label: string;
  reason: string;
  requiresApproval: boolean;
};
export type VerificationPlan = {
  changedFiles: string[];
  matchedTests: string[];
  checks: VerificationCheck[];
  availableScripts: string[];
  requiresPreview: boolean;
};
export type VerificationRecord = {
  id: string;
  kind: CheckKind | "preview";
  status: "passed" | "failed" | "timed-out" | "cancelled" | "error";
  exitCode: number | null;
  summary: string;
  outputTail: string;
  locations: { relative: string; line: number; column: number }[];
  recordedAt: string;
};
export type TaskArtifact = {
  sessionId: string;
  updatedAt: string;
  plan: PlanStep[];
  research: {
    totalMs: number;
    stack: string[];
    summary: { files: number; localImports: number; unresolvedImports: number; packages: number };
    roles: ResearchRole[];
    candidateTests: string[];
    availableChecks: string[];
    limited: boolean;
  } | null;
  changes: ChangeLedgerItem[];
  verifications: VerificationRecord[];
  checkpoint: {
    phase: string;
    request: string;
    mode: "Agent" | "Plan";
    activeFile: string;
    contextFiles: string[];
    completedRoles: string[];
    updatedAt: string;
  } | null;
};
export type WorkspaceInspection = {
  root: string;
  empty: boolean;
  stack: string;
  hasDevScript: boolean;
  packageManager: string | null;
  entryFiles: string[];
  canScaffoldStatic: boolean;
};
export type ScaffoldBlueprint = {
  title: string;
  stack: string;
  emptyWorkspace: boolean;
  hasDevScript: boolean;
  files: { relativePath: string; content: string; reason: string; conflict: boolean }[];
  previewHint: string;
  safetyNote: string;
};
export type WorkspaceRuleFile = {
  path: string;
  size: number;
  truncated: boolean;
  content: string;
};
export type WorkspaceRules = {
  files: WorkspaceRuleFile[];
  totalBytes: number;
  limited: boolean;
  promptContext: string;
};
export type ReplacePreviewFile = ReviewedFile & { relative: string; replacements: number };
export type ReplacePreviewResult = {
  query: string;
  replacement: string;
  files: ReplacePreviewFile[];
  totalReplacements: number;
  scanned: number;
  limited: boolean;
};
export type WorktreeEntry = {
  path: string;
  branch: string | null;
  head: string | null;
  detached: boolean;
  managed: boolean;
  isMain: boolean;
};
export type WorktreeList = {
  isRepo: boolean;
  root?: string;
  worktrees: WorktreeEntry[];
};
export type PrHandoff = {
  isRepo: boolean;
  branch: string;
  baseBranch: string;
  title: string;
  body: string;
  changedFileCount: number;
  verifiedPassed: boolean;
  command: string;
  safetyNote: string;
};
export type DeployReadiness = {
  framework: string;
  hasBuildScript: boolean;
  ready: boolean;
  checks: { id: string; label: string; status: "pass" | "warn" | "fail" | "info"; detail: string }[];
  targets: { id: string; name: string; config: string; command: string }[];
  safetyNote: string;
};

export type ReviewAuditFinding = {
  ruleId: string;
  severity: "high" | "medium" | "low" | "info";
  label: string;
  file: string;
  line: number;
  excerpt: string;
  note: string;
};
export type ReviewAudit = {
  passed: boolean;
  counts: { high: number; medium: number; low: number; total: number };
  touchedTests: number;
  findings: ReviewAuditFinding[];
  summary: string;
};
export type IssueBrief = {
  owner: string;
  repo: string;
  number: number;
  title: string;
  url: string;
  state: string;
  labels: string[];
  acceptanceCriteria: string[];
  suggestedBranch: string;
  prompt: string;
};
export type DesignToken = {
  name: string;
  value: string;
  isColor: boolean;
  source: string;
};
export type DesignTokenScan = {
  files: string[];
  tokens: DesignToken[];
  colors: DesignToken[];
  hasDarkTheme: boolean;
  promptContext: string;
};
export type WorkflowEntry = {
  id: string;
  command: string;
  name: string;
  category: string;
  description: string;
  prompt: string;
  source: string;
};
export type TaskQueueItem = {
  id: string;
  title: string;
  prompt: string;
  source: string;
  branch: string | null;
  status: "queued" | "running" | "review" | "completed" | "failed" | "cancelled";
  createdAt: string;
  updatedAt: string;
};

export type Proposal = {
  summary: string;
  plan: string[];
  files: ProposedFile[];
  model: string;
  sessionId?: string;
  planSteps?: PlanStep[];
  changeLedger?: ChangeLedgerItem[];
  reviewAudit?: ReviewAudit | null;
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
export type AgentStep = { runId?: number; kind: "read" | "search" | "list" | "note"; label: string };

export type Theme = "light" | "dark" | "system";
export type AiProvider = "ollama" | "openrouter" | "groq" | "gemini" | "gateway";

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
  groqKeySet: boolean;
  geminiKeySet: boolean;
  provider: AiProvider;
  model: string;
  theme: Theme;
  ollamaUrl: string;
  fontSize: number;
  defaultMode: "Agent" | "Plan";
  autoOpenFolder: boolean;
  autoDownloadUpdates: boolean;
  recentFolders: string[];
  lastFolder: string | null;
  version: string;
};

export type AppInfo = { version: string; platform: string; isPackaged: boolean };

export type UpdateState = {
  status: "idle" | "checking" | "up-to-date" | "available" | "downloading" | "downloaded" | "error";
  currentVersion: string;
  latestVersion: string | null;
  releaseName: string | null;
  releaseUrl: string | null;
  notes: string;
  assetName: string | null;
  assetUrl: string | null;
  assetSize: number | null;
  expectedSha256: string | null;
  verifiedSha256: string | null;
  downloadedPath: string | null;
  progress: number;
  checkedAt: string | null;
  message: string | null;
};
export type McpPreset = {
  id: string;
  name: string;
  transport: "http" | "stdio";
  url: string;
  command: string;
  args: string[];
  note: string;
};
export type McpTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};
export type McpConnector = {
  id: string;
  name: string;
  transport: "http" | "stdio";
  url: string;
  command: string;
  args: string[];
  hasToken: boolean;
  status: "disconnected" | "connected" | "error";
  error: string | null;
  serverInfo: { name?: string; version?: string } | null;
  tools: McpTool[];
  updatedAt: string;
};
export type McpToolResult = {
  isError: boolean;
  output: string;
};

export type TermData = { stream: "out" | "err" | "system"; text: string };
export type TermExit = { code: number | null; signal: string | null };
export type PreviewState = {
  error?: string;
  kind?: "static";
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
  kind: CheckKind;
  token: string;
  workspace: string;
  script: string;
  command: string;
  timeoutMs: number;
};
export type ProjectTestLocation = Omit<SymbolLocation, "kind">;
export type ProjectTestResult = {
  excerpt?: string;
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
      written: ({ path: string; after: ReviewSnapshot; removed?: false } | { path: string; removed: true; after?: never })[];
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
  workspace: {
    inspect: () => Promise<WorkspaceInspection>;
    scaffoldPlan: (prompt: string) => Promise<ScaffoldBlueprint>;
    research: (payload: { runId?: number; request: string; activeFile?: string; files?: { name: string }[]; sessionId?: string }) => Promise<ParallelResearch>;
    verificationPlan: (changedFiles: (string | { fileName: string })[]) => Promise<VerificationPlan>;
    fixPrompt: (payload: { kind: CheckKind; result: ProjectTestResult; originalRequest?: string }) => Promise<string>;
    rules: () => Promise<WorkspaceRules>;
    replacePreview: (payload: { query: string; replacement: string; matchCase?: boolean; wholeWord?: boolean }) => Promise<ReplacePreviewResult>;
    deployReadiness: () => Promise<DeployReadiness>;
    prHandoff: (payload?: { sessionId?: string | null; baseBranch?: string }) => Promise<PrHandoff>;
    designTokens: () => Promise<DesignTokenScan>;
    workflows: () => Promise<WorkflowEntry[]>;
    importIssue: (reference: string) => Promise<IssueBrief>;
    auditReview: (files: { fileName: string; before: { content: string }; content: string }[]) => Promise<ReviewAudit>;
  };
  queue: {
    list: () => Promise<TaskQueueItem[]>;
    add: (input: { title?: string; prompt: string; source?: string; branch?: string | null }) => Promise<TaskQueueItem>;
    updateStatus: (id: string, status: TaskQueueItem["status"]) => Promise<TaskQueueItem | null>;
    remove: (id: string) => Promise<boolean>;
  };
  worktrees: {
    list: () => Promise<WorktreeList>;
    create: (taskName: string, baseRef?: string) => Promise<{ path: string; branch: string; baseRef: string; slug: string }>;
    remove: (worktreePath: string, force?: boolean) => Promise<{ removed: boolean; path: string }>;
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
    suite: () => Promise<ProjectTestPreview[]>;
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
      runId?: number;
      promptOnly?: boolean;
      emptyWorkspace?: boolean;
      queueId?: string;
      history?: { request: string; result: string }[];
      research?: string;
      request: string;
      mode: "Agent" | "Plan";
      activeFile: string;
      files: { name: string; content: string; offset?: number }[];
      provider: AiProvider;
      model: string;
      focused?: FocusedEdit;
      completedRoles?: string[];
    }) => Promise<ReviewedProposal>;
    cancel: () => Promise<{ cancelled: boolean }>;
    sessions: {
      list: (limit?: number) => Promise<AgentSession[]>;
      get: (id: string) => Promise<AgentSession | null>;
    };
    artifacts: {
      get: (sessionId: string) => Promise<TaskArtifact | null>;
      list: (limit?: number) => Promise<TaskArtifact[]>;
      updatePlanStep: (sessionId: string, stepId: string, status: PlanStepStatus) => Promise<TaskArtifact | null>;
      saveChanges: (sessionId: string, changes: ChangeLedgerItem[]) => Promise<TaskArtifact | null>;
      recordVerification: (sessionId: string, entry: Omit<VerificationRecord, "id" | "recordedAt">) => Promise<TaskArtifact | null>;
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
    setPreference: (patch: Partial<Pick<Settings, "provider" | "model" | "theme" | "ollamaUrl" | "fontSize" | "defaultMode" | "autoOpenFolder" | "autoDownloadUpdates">>) => Promise<Settings>;
  };
  shell: {
    openExternal: (url: string) => Promise<void>;
    showItemInFolder: (target: string) => Promise<boolean>;
  };
  updates: {
    status: () => Promise<UpdateState>;
    check: (includePrerelease?: boolean) => Promise<UpdateState>;
    download: () => Promise<UpdateState>;
    install: () => Promise<{ launched: boolean; path: string }>;
    openRelease: () => Promise<void>;
    onEvent: (callback: (state: UpdateState) => void) => Unsubscribe;
  };
  mcp: {
    presets: () => Promise<McpPreset[]>;
    list: () => Promise<McpConnector[]>;
    add: (input: { name: string; transport: "http" | "stdio"; url?: string; command?: string; args?: string[] | string; token?: string }) => Promise<McpConnector>;
    remove: (id: string) => Promise<boolean>;
    connect: (id: string) => Promise<McpConnector>;
    disconnect: (id: string) => Promise<McpConnector | null>;
    callTool: (id: string, toolName: string, args?: Record<string, unknown>) => Promise<McpToolResult>;
    toolSummary: () => Promise<{ id: string; server: string; tools: { name: string; description: string }[] }[]>;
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
