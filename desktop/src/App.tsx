import { diagnosticWindow } from "./repair-context";
import { requestPolicy } from "../electron/services/request-policy.mjs";
import type { FocusedEdit } from "./bridge";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createTwoFilesPatch } from "diff";
import {
  api,
  baseName,
  errorMessage,
  languageOf,
  type AppInfo,
  type Entry,
  type GitStatus,
  type ModelCatalog,
  type ModelInfo,
  type ReviewedChange,
  type ReviewedFile,
  type ReviewedProposal,
  type ReviewSnapshot,
  type SearchResult,
  type SearchOptions,
  type NavigationKind,
  type SymbolLocation,
  type ProjectTestLocation,
  type SymbolPosition,
  type Settings,
  type UpdateState,
  type PreviewState,
  type ChangeLedgerItem,
  type ParallelResearch,
  type PlanStep,
  type PlanStepStatus,
  type CheckKind,
  type ProjectTestResult,
  type ScaffoldBlueprint,
  type VerificationPlan,
  type VerificationRecord,
} from "./bridge";
import { ChatView } from "./components/ChatView";
import { WorkspaceHubDialog } from "./components/WorkspaceHubDialog";
import { PreviewPanel, type SelectedElement } from "./components/PreviewPanel";
import { CodeEditor } from "./components/CodeEditor";
import { SymbolNavigation, type SymbolPanel } from "./components/SymbolNavigation";
import { DiffView } from "./components/DiffView";
import { NewEntryDialog } from "./components/NewEntryDialog";
import { ProjectDebugDialog } from "./components/ProjectDebugDialog";
import { ProjectTestDialog } from "./components/ProjectTestDialog";
import { QuickOpen } from "./components/QuickOpen";
import { WorkspacePalette, type PaletteMode } from "./components/WorkspacePalette";
import { hasSearchAnchor } from "./workspace-search";
import { outlineExtension, type WorkspaceCommand } from "./workspace-commands";
import { emptyHistory, moveInHistory, recordJump, type EditorLocation, type JumpHistory, type MoveDirection } from "./navigation-history";
import { SettingsPage } from "./components/SettingsPage";
import { Sidebar, type SidebarView } from "./components/Sidebar";
import { StatusBar } from "./components/StatusBar";
import { Tabs } from "./components/Tabs";
import { TerminalPanel } from "./components/TerminalPanel";
import { TitleBar, type Menu } from "./components/TitleBar";
import type { Tab } from "./types";
import { ChevronRight, FileText, FolderOpen, Undo2 } from "lucide-react";

type Folder = { root: string; name: string };
type AgentPhase = "idle" | "thinking" | "review" | "done";
type DiffState = { kind: "proposal" | "git"; title: string; patch: string; filePath: string };
type Surface = "chat" | "editor" | "preview";
type AppliedChange = { created: boolean; path: string; before: string; after: ReviewSnapshot };

function proposalDiff(file: ReviewedFile): DiffState {
  return {
    kind: "proposal",
    title: `${baseName(file.fileName)} (Proposed)`,
    patch: createTwoFilesPatch(file.fileName, file.fileName, file.before.content, file.content, "current", "proposed", {
      context: 3,
    }),
    filePath: file.fileName,
  };
}

function resolveModel(catalog: ModelCatalog | null, settings: Settings | null): ModelInfo | null {
  if (!settings) return null;
  const models = catalog?.models ?? [];
  const stored = models.find((model) => model.id === settings.model && model.provider === settings.provider);
  if (stored) return stored;
  const sameProvider = models.find((model) => model.provider === settings.provider);
  if (sameProvider) return sameProvider;
  const readyFallback = models.find((model) => {
    if (model.provider === "groq") return settings.groqKeySet;
    if (model.provider === "gemini") return settings.geminiKeySet;
    if (model.provider === "openrouter") return settings.openrouterKeySet;
    if (model.provider === "gateway") return settings.apiKeySet;
    return !!catalog?.ollama.available;
  });
  if (readyFallback) return readyFallback;
  return {
    id: settings.model,
    name: settings.model.split("/").pop() ?? settings.model,
    provider: settings.provider,
    free: settings.provider !== "gateway",
  };
}

export default function App() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null);
  const [root, setRoot] = useState<Folder | null>(null);
  const [dirs, setDirs] = useState<Record<string, Entry[]>>({});
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [surface, setSurface] = useState<Surface>("chat");
  const [view, setView] = useState<SidebarView>("files");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [projectTestOpen, setProjectTestOpen] = useState<"test" | "typecheck" | "suite" | null>(null);
  const [debugFile, setDebugFile] = useState<string | null>(null);
  const [terminalOutput, setTerminalOutput] = useState("");
  const [terminalRunning, setTerminalRunning] = useState(false);
  const [previewState, setPreviewState] = useState<PreviewState>({ status: "stopped", url: null, port: null, root: null, output: [] });
  const [git, setGit] = useState<GitStatus | null>(null);
  const [commitMessage, setCommitMessage] = useState("");
  const [committing, setCommitting] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchOptions, setSearchOptions] = useState<SearchOptions>({ matchCase: false, wholeWord: false });
  const [searchRefresh, setSearchRefresh] = useState(0);
  const searchRevision = useRef(0);
  const [diffState, setDiffState] = useState<DiffState | null>(null);
  const [privateMode, setPrivateMode] = useState(false);
  const [sentFiles, setSentFiles] = useState<string[]>([]);
  const [agentMode, setAgentMode] = useState<"Agent" | "Plan">("Agent");
  const [agentRequest, setAgentRequest] = useState("");
  const [repairFrames, setRepairFrames] = useState<ProjectTestLocation[]>([]);
  const [extraContext, setExtraContext] = useState<string[]>([]);
  const [agentPhase, setAgentPhase] = useState<AgentPhase>("idle");
  const [proposal, setProposalState] = useState<ReviewedProposal | null>(null);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const setProposal = useCallback((value: ReviewedProposal | null) => {
    setExcluded(new Set());
    setProposalState(value);
  }, []);
  const selectedFiles = useMemo(() => proposal?.files.filter((file) =>
    proposal.renameToken || !excluded.has(file.fileName)) ?? [], [proposal, excluded]);
  const toggleFile = (name: string) => {
    if (proposal?.renameToken || proposalWriteInFlight.current) return;
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };
  const [queuedDraft, setQueuedDraft] = useState<{ id: string; prompt: string }>();
  const queueId = queuedDraft?.prompt === agentRequest.trim() ? queuedDraft.id : undefined;
  const [turns, setTurns] = useState<{ request: string; result: string; provider: string }[]>([]);
  const [includeHistory, setIncludeHistory] = useState(true);
  const [canUndoTask, setCanUndoTask] = useState(false);
  const appliedSession = useRef<string | null>(null);
  const [lastApplied, setLastApplied] = useState<AppliedChange[] | null>(null);
  const [agentPlan, setAgentPlan] = useState<string[] | null>(null);
  const [agentSummary, setAgentSummary] = useState<string | null>(null);
  const [agentResult, setAgentResult] = useState<string | null>(null);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [agentSteps, setAgentSteps] = useState<string[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [planSteps, setPlanSteps] = useState<PlanStep[]>([]);
  const [researchSummary, setResearchSummary] = useState<ParallelResearch | null>(null);
  const [changeLedger, setChangeLedger] = useState<ChangeLedgerItem[]>([]);
  const [reviewAudit, setReviewAudit] = useState<ReviewedProposal["reviewAudit"]>(null);
  const [verificationPlan, setVerificationPlan] = useState<VerificationPlan | null>(null);
  const [verifications, setVerifications] = useState<VerificationRecord[]>([]);
  const [blueprint, setBlueprint] = useState<ScaffoldBlueprint | null>(null);
  const [hubOpen, setHubOpen] = useState(false);
  const [lastRequest, setLastRequest] = useState<string | null>(null);
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const liveCursor = useRef({ path: "", line: 1, column: 1 });
  const history = useRef<JumpHistory>(emptyHistory);
  const [jumpHistory, setJumpHistory] = useState(emptyHistory);
  const movingInHistory = useRef(false);
  const [symbolPanel, setSymbolPanel] = useState<SymbolPanel | null>(null);
  const [symbolJump, setSymbolJump] = useState<(SymbolLocation & { symbol: string; id: number }) | undefined>();
  const [editorFocusRequest, setEditorFocusRequest] = useState(0);
  const symbolEpoch = useRef(0);
  const renameOrigin = useRef<(SymbolPosition & { path: string }) | null>(null);
  const [quickOpen, setQuickOpen] = useState(false);
  const [palette, setPalette] = useState<PaletteMode | null>(null);
  const [revealLine, setRevealLine] = useState<EditorLocation & { match?: string }>();
  const [wordWrap, setWordWrap] = useState(() => {
    try { return localStorage.getItem("anyway.editor.wordWrap") === "true"; }
    catch { return false; }
  });
  const [allFiles, setAllFiles] = useState<string[]>([]);
  const [projectFiles, setProjectFiles] = useState<{ root: string; paths: string[] }>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);
  const [newEntry, setNewEntry] = useState<"file" | "dir" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [maximized, setMaximized] = useState(false);

  const proposalWriteInFlight = useRef(false);
  const nextCompletionId = useRef(0);
  const agentRequestId = useRef(0);
  const starterId = useRef(0);
  const dismissStarter = useCallback(() => {
    starterId.current++;
    setBlueprint(null);
  }, []);
  const changeMode = useCallback((mode: "Plan" | "Agent") => {
    dismissStarter();
    setAgentMode(mode);
  }, [dismissStarter]);
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const activeRef = useRef(activePath);
  activeRef.current = activePath;
  const rootRef = useRef(root);
  rootRef.current = root;
  const dirsRef = useRef(dirs);
  dirsRef.current = dirs;
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const catalogRef = useRef(catalog);
  catalogRef.current = catalog;

  const active = tabs.find((tab) => tab.path === activePath) ?? null;

  const selectedModel: ModelInfo | null = useMemo(() => resolveModel(catalog, settings), [catalog, settings]);

  const providerReady = useMemo(() => {
    if (!settings || !selectedModel) return false;
    if (selectedModel.provider === "ollama") {
      return !!catalog?.ollama.available && !!catalog.models.some((model) => model.provider === "ollama" && model.id === selectedModel.id);
    }
    if (selectedModel.provider === "groq") return settings.groqKeySet;
    if (selectedModel.provider === "gemini") return settings.geminiKeySet;
    if (selectedModel.provider === "openrouter") return settings.openrouterKeySet;
    return settings.apiKeySet;
  }, [catalog, settings, selectedModel]);

  const providerNote = useMemo(() => {
    if (!selectedModel) return null;
    if (selectedModel.provider === "ollama") {
      if (!catalog?.ollama.available) return "Ollama isn't running. Start it or add a free Groq/Gemini/OpenRouter key.";
      if (!catalog.models.some((model) => model.provider === "ollama" && model.id === selectedModel.id))
        return "This Ollama model isn't installed. Pull it or choose an installed one.";
      return null;
    }
    if (selectedModel.provider === "groq") return "Add a free Groq key (no Ollama or card needed) to run ultra-fast models.";
    if (selectedModel.provider === "gemini") return "Add a free Google AI Studio key (no Ollama needed) to use Gemini.";
    if (selectedModel.provider === "openrouter") return "Add an OpenRouter key to use live :free hosted models.";
    if (selectedModel.provider === "gateway") return "Add a Vercel AI Gateway key to use this model.";
    return null;
  }, [catalog, selectedModel]);

  useEffect(() => {
    if (!settings || !catalog || !selectedModel) return;
    if (selectedModel.provider !== settings.provider || selectedModel.id === settings.model) return;
    api.settings
      .setPreference({ model: selectedModel.id, provider: selectedModel.provider })
      .then((next) => setSettings(next))
      .catch(() => {});
  }, [catalog, settings, selectedModel]);

  useEffect(() => api.ai.onProgress((step) => {
    if (step.runId === agentRequestId.current) setAgentSteps((prev) => [...prev.slice(-39), step.label]);
  }), []);

  useEffect(() => {
    const unsub = api.updates.onEvent((next) => setUpdateState(next));
    void api.updates.status().then(setUpdateState).catch(() => {});
    return unsub;
  }, []);

  useEffect(() => {
    let current = true;
    const unsubscribe = api.preview.onEvent((event) => {
      if (!current) return;
      if (event.type === "state") setPreviewState(event.state);
      else setPreviewState((previous) => ({
        ...previous,
        output: [...previous.output, { stream: event.stream, text: event.text }].slice(-180),
      }));
    });
    api.preview.status().then((state) => { if (current) setPreviewState(state); }).catch(() => {});
    return () => { current = false; unsubscribe(); };
  }, []);

  const cancelAgent = useCallback(() => {
    agentRequestId.current++;
    void api.ai.cancel();
    setAgentPhase("idle");
    setAgentError("Task cancelled. No files were changed.");
  }, []);

  const previewRun = useRef(0);
  const startPreview = useCallback(async () => {
    const id = ++previewRun.current;
    setSurface("preview");
    setPreviewState((previous) => ({ ...previous, status: "starting", error: undefined }));
    try {
      const next = await api.preview.start();
      if (previewRun.current === id) setPreviewState(next);
    } catch (error) {
      if (previewRun.current !== id) return;
      setPreviewState((previous) => ({ ...previous, status: "error", error: errorMessage(error), url: null }));
      setNotice(errorMessage(error));
    }
  }, []);

  const stopPreview = useCallback(async () => {
    const id = ++previewRun.current;
    try {
      const stopped = await api.preview.stop();
      if (previewRun.current === id) setPreviewState(stopped);
    } catch (error) {
      setNotice(errorMessage(error));
    }
  }, []);

  const startBuildWorkflow = useCallback(async () => {
    setSurface("chat");
    if (privateMode || requestPolicy(agentRequest, "Agent").readOnly || proposal || agentPhase === "thinking") return;
    changeMode("Agent");
    const token = starterId.current;
    const prompt = agentRequest.trim() || "Build a new application in this workspace.";
    if (rootRef.current?.root) {
      try {
        const inspection = await api.workspace.inspect();
        if (starterId.current !== token) return;
        if (inspection.canScaffoldStatic) {
          const plan = await api.workspace.scaffoldPlan(prompt);
          if (starterId.current !== token) return;
          setBlueprint(plan);
          return;
        }
      } catch {
        /* fall back to seeding the composer for existing apps */
      }
    }
    if (starterId.current !== token) return;
    setAgentRequest((previous) => previous.trim() ? previous : "Build a new application in this workspace. Requirements: ");
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(".composer-input")?.focus());
  }, [agentRequest, changeMode, privateMode, proposal, agentPhase]);

  const togglePlanStep = useCallback((stepId: string, next: PlanStepStatus) => {
    setPlanSteps((previous) => previous.map((step) => step.id === stepId ? { ...step, status: next } : step));
    if (activeSessionId) {
      void api.ai.artifacts.updatePlanStep(activeSessionId, stepId, next).catch(() => {});
    }
  }, [activeSessionId]);

  const recordVerificationResult = useCallback((kind: CheckKind, result: ProjectTestResult) => {
    const summary = result.status === "passed"
      ? `Passed${result.exitCode !== null ? ` (exit ${result.exitCode})` : ""}`
      : `${result.status}${result.locations.length ? ` · ${result.locations.length} location${result.locations.length === 1 ? "" : "s"}` : ""}`;
    const entry: Omit<VerificationRecord, "id" | "recordedAt"> = {
      kind,
      status: result.status,
      exitCode: result.exitCode,
      summary,
      outputTail: result.excerpt?.slice(0, 1_200) ?? "",
      locations: result.locations.slice(0, 8).map((loc) => ({ relative: loc.relative || loc.path, line: loc.line, column: loc.column })),
    };
    const optimistic: VerificationRecord = { ...entry, id: `${kind}-${Date.now()}`, recordedAt: new Date().toISOString() };
    setVerifications((previous) => [optimistic, ...previous].slice(0, 20));
    if (activeSessionId && !proposal && agentPhase === "done") {
      void api.ai.artifacts.recordVerification(activeSessionId, entry).catch(() => {});
    }
  }, [activeSessionId, proposal, agentPhase]);

  const addPreviewElementContext = useCallback((element: SelectedElement) => {
    const context = [
      "Please update the selected element in the running app.",
      "Element: " + element.tag,
      "Selector: " + element.selector,
      element.text ? "Visible text: " + element.text : "",
      "Attributes: " + JSON.stringify(element.attributes),
      "HTML excerpt: " + element.html,
    ].filter(Boolean).join("\n");
    setAgentRequest((previous) => previous.trim() ? previous.trim() + "\n\n" + context : context);
    setSurface("chat");
    setNotice("Selected element context added to your next request.");
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4200);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const theme = settings?.theme ?? "light";
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const resolved = theme === "system" ? (media.matches ? "dark" : "light") : theme;
      document.documentElement.dataset.theme = resolved;
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [settings?.theme]);

  useEffect(() => {
    document.documentElement.style.setProperty("--editor-font-size", `${settings?.fontSize ?? 13}px`);
  }, [settings?.fontSize]);

  const refreshModels = useCallback(async () => {
    try {
      setCatalog(await api.ai.models());
    } catch {
      /* ollama detection is best-effort */
    }
  }, []);

  const refreshGit = useCallback(async () => {
    try {
      setGit(await api.git.status());
    } catch {
      setGit(null);
    }
  }, []);

  const loadDir = useCallback(async (dir: string) => {
    const entries = await api.fs.list(dir);
    setDirs((prev) => ({ ...prev, [dir]: entries }));
  }, []);

  const resetAgent = useCallback(() => {
    agentRequestId.current++;
    dismissStarter();
    void api.ai.cancel().catch(() => {});
    setAgentSteps([]);
    setSentFiles([]);
    setTurns([]);
    setRepairFrames([]);
    setQueuedDraft(undefined);
    setIncludeHistory(true);
    setCanUndoTask(false);
    setPlanSteps([]);
    setResearchSummary(null);
    setActiveSessionId(null);
    setChangeLedger([]);
    setReviewAudit(null);
    setVerificationPlan(null);
    setVerifications([]);
    setProposal(null);
    setAgentPhase("idle");
    setAgentPlan(null);
    setAgentSummary(null);
    setAgentResult(null);
    setAgentError(null);
    setLastRequest(null);
  }, []);

  const newChat = useCallback(() => {
    resetAgent();
    setAgentRequest("");
    setExtraContext([]);
    setDiffState(null);
    setSurface("chat");
    setView("files");
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(".composer-input")?.focus());
  }, [resetAgent]);

  const addContext = useCallback((filePath: string) => {
    setExtraContext((prev) => (prev.includes(filePath) ? prev : [...prev, filePath].slice(0, 5)));
  }, []);

  const removeContext = useCallback((filePath: string) => {
    setRepairFrames((prev) => prev.filter((frame) => frame.path !== filePath));
    setExtraContext((prev) => prev.filter((item) => item !== filePath));
  }, []);

  const adoptFolder = useCallback(
    async (folder: Folder) => {
      ++previewRun.current;
      setPreviewState({ status: "stopped", url: null, root: null, port: null, output: [] });
      setRoot(folder);
      setLastApplied(null);
      setProjectTestOpen(null);
      setAllFiles([]);
      setHubOpen(false);
      ++symbolEpoch.current;
      setSymbolPanel(null);
      setSymbolJump(undefined);
      setRevealLine(undefined);
      setPalette(null);
      history.current = emptyHistory;
      setJumpHistory(emptyHistory);
      setDirs({});
      setExpanded(new Set([folder.root]));
      setTabs([]);
      setActivePath(null);
      setDiffState(null);
      resetAgent();
      setAgentRequest("");
      setExtraContext([]);
      setSurface("chat");
      setView("files");
      setCommitMessage("");
      setSearchQuery("");
      setSearchResults([]);
      setTerminalOutput("");
      try {
        await loadDir(folder.root);
      } catch (error) {
        setNotice(errorMessage(error));
      }
      void refreshGit();
      try {
        setSettings(await api.settings.get());
      } catch {
        /* settings are optional */
      }
    },
    [loadDir, refreshGit, resetAgent],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [appInfo, stored, models] = await Promise.all([
          api.app.info(),
          api.settings.get(),
          api.ai.models().catch(() => null),
        ]);
        if (cancelled) return;
        setInfo(appInfo);
        setSettings(stored);
        setCatalog(models);
        setAgentMode(stored.defaultMode);
        setMaximized(await api.window.isMaximized());
        if (stored.autoOpenFolder && stored.lastFolder) {
          try {
            const opened = await api.dialog.openFolderAt(stored.lastFolder);
            if (!cancelled) await adoptFolder(opened);
          } catch {
            /* the previous folder may have moved */
          }
        }
      } catch (error) {
        if (!cancelled) setNotice(errorMessage(error));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [adoptFolder]);

  useEffect(() => {
    return api.window.onMaximized(setMaximized);
  }, []);

  useEffect(() => {
    return api.fs.onChanged(() => {
      void (async () => {
        const targets = new Set([...Object.keys(dirsRef.current), ...expandedRef.current]);
        if (rootRef.current) targets.add(rootRef.current.root);
        for (const dir of targets) {
          try {
            const entries = await api.fs.list(dir);
            setDirs((prev) => ({ ...prev, [dir]: entries }));
          } catch {
            /* directory may be gone */
          }
        }
        void refreshGit();
        for (const tab of tabsRef.current) {
          if (tab.content !== tab.saved) continue;
          try {
            const file = await api.fs.read(tab.path);
            if (file.content !== tab.saved) {
              setTabs((prev) =>
                prev.map((item) =>
                  item.path === tab.path && item.content === item.saved
                    ? { ...item, content: file.content, saved: file.content, mtimeMs: file.mtimeMs }
                    : item,
                ),
              );
            }
          } catch {
            /* file may be gone */
          }
        }
      })();
    });
  }, [refreshGit]);

  useEffect(() => {
    const offData = api.terminal.onData((data) => {
      setTerminalOutput((prev) => (prev + data.text).slice(-400_000));
      setTerminalOpen(true);
    });
    const offExit = api.terminal.onExit(() => setTerminalRunning(false));
    return () => {
      offData();
      offExit();
    };
  }, []);

  useEffect(() => {
    const query = searchQuery.trim();
    if (query.length < 2 || query.length > 256 || !root || view !== "search") {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearchResults([]);
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const results = await api.fs.search(query, searchOptions);
        if (!cancelled) setSearchResults(results);
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 280);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, searchOptions, searchRefresh, root, view]);

  const chooseFolder = useCallback(async () => {
    try {
      const folder = await api.dialog.openFolder();
      if (folder) await adoptFolder(folder);
    } catch (error) {
      setNotice(errorMessage(error));
    }
  }, [adoptFolder]);

  const openRecentFolder = useCallback(
    async (dir: string) => {
      try {
        await adoptFolder(await api.dialog.openFolderAt(dir));
      } catch (error) {
        setNotice(errorMessage(error));
      }
    },
    [adoptFolder],
  );

  const toggleDir = useCallback(
    (dir: string) => {
      const isOpen = expandedRef.current.has(dir);
      setExpanded((prev) => {
        const next = new Set(prev);
        if (next.has(dir)) next.delete(dir);
        else next.add(dir);
        return next;
      });
      if (!isOpen && !dirsRef.current[dir]) {
        void loadDir(dir).catch((error) => setNotice(errorMessage(error)));
      }
    },
    [loadDir],
  );

  const refreshExplorer = useCallback(async () => {
    if (!rootRef.current) return;
    const targets = new Set([...Object.keys(dirsRef.current), ...expandedRef.current, rootRef.current.root]);
    for (const dir of targets) {
      try {
        await loadDir(dir);
      } catch {
        /* ignore vanished folders */
      }
    }
  }, [loadDir]);

  const openFile = useCallback(
    async (filePath: string, navigationTarget = false) => {
      setDiffState(null);
      setSurface("editor");
      if (!navigationTarget && tabsRef.current.some((tab) => tab.path === filePath)) {
        setActivePath(filePath);
        return true;
      }
      try {
        const workspace = rootRef.current?.root;
        const file = navigationTarget ? await api.fs.readSymbolTarget(filePath) : await api.fs.read(filePath);
        if (rootRef.current?.root !== workspace) return false;
        setTabs((prev) =>
          prev.some((tab) => tab.path === filePath)
            ? prev
            : [...prev, { path: filePath, content: file.content, saved: file.content, mtimeMs: file.mtimeMs }],
        );
        setActivePath(filePath);
        setCursor({ line: 1, column: 1 });
        return true;
      } catch (error) {
        setNotice(errorMessage(error));
        return false;
      }
    },
    [],
  );

  const dismissSymbols = useCallback(() => {
    ++symbolEpoch.current;
    setSymbolPanel(null);
    setEditorFocusRequest((id) => id + 1);
  }, []);

  const editorPoint = useCallback((): EditorLocation | undefined => {
    const path = activeRef.current;
    if (!path) return;
    return liveCursor.current.path === path ? liveCursor.current : { path, line: 1, column: 1 };
  }, []);

  const rememberJump = useCallback((from: EditorLocation | undefined, to: EditorLocation) => {
    history.current = recordJump(history.current, from, to);
    setJumpHistory(history.current);
  }, []);

  const jumpToSymbol = useCallback(async (location: SymbolLocation, symbol: string) => {
    const from = editorPoint();
    const id = ++symbolEpoch.current;
    if (await openFile(location.path, true) && id === symbolEpoch.current) {
      rememberJump(from, location);
      setSymbolPanel(null);
      setRevealLine(undefined);
      setSymbolJump({ ...location, id, symbol: location.spelling ?? symbol });
    }
  }, [editorPoint, openFile, rememberJump]);

  const openSearchHit = useCallback(async (hit: SearchResult) => {
    const workspace = rootRef.current?.root;
    if (!workspace) return;
    const from = editorPoint();
    const id = ++symbolEpoch.current;
    const revision = searchRevision.current;
    const isCurrent = () => workspace === rootRef.current?.root && id === symbolEpoch.current &&
      revision === searchRevision.current;
    try {
      const file = await api.fs.readSearchTarget(hit.path);
      if (!isCurrent()) return;
      const tab = tabsRef.current.find((item) => item.path === hit.path);
      if (!hasSearchAnchor(file.content, hit) || (tab && !hasSearchAnchor(tab.content, hit))) {
        setNotice("That match moved on disk or in an open tab. Search uses saved files.");
        setSearchRefresh((value) => value + 1);
        return;
      }
      setTabs((prev) => prev.some((item) => item.path === hit.path) ? prev :
        [...prev, { path: hit.path, content: file.content, saved: file.content, mtimeMs: file.mtimeMs }]);
      rememberJump(from, hit);
      setDiffState(null);
      setSurface("editor");
      setActivePath(hit.path);
      setSymbolPanel(null);
      setSymbolJump(undefined);
      setRevealLine({ path: hit.path, line: hit.line, column: hit.column, match: hit.match });
    } catch (error) {
      if (isCurrent()) {
        setNotice(errorMessage(error));
        setSearchRefresh((value) => value + 1);
      }
    }
  }, [editorPoint, rememberJump]);

  const replayJump = useCallback(async (direction: MoveDirection) => {
    if (movingInHistory.current || diffState) return;
    const before = history.current;
    const move = moveInHistory(before, direction, editorPoint());
    if (!move) return;
    const workspace = rootRef.current?.root;
    movingInHistory.current = true;
    try {
      if (await openFile(move.target.path) && history.current === before && workspace === rootRef.current?.root) {
        ++symbolEpoch.current;
        history.current = move.next;
        setJumpHistory(move.next);
        setSymbolPanel(null);
        setSymbolJump(undefined);
        setRevealLine(move.target);
      }
    } finally {
      movingInHistory.current = false;
    }
  }, [diffState, editorPoint, openFile]);

  const navigateSymbol = useCallback(async (kind: NavigationKind, target: SymbolPosition | null) => {
    if (!root || !target) {
      setNotice(root ? "Select an identifier or put the caret on one." : "Open a folder to search its symbols.");
      return;
    }
    const { symbol } = target;
    const id = ++symbolEpoch.current;
    setSymbolPanel({ kind, symbol, state: "loading" });
    const active = tabsRef.current.find((tab) => tab.path === activeRef.current);
    renameOrigin.current = kind === "rename" && active ? { ...target, path: active.path } : null;
    try {
      const results = await api.fs.symbols({
        ...target, kind,
        ...(active ? { activePath: active.path } : {}),
        ...(active && active.content !== active.saved && active.content.length <= 160 * 1024
          ? { buffer: active.content } : {}),
        // An oversized dirty buffer cannot safely use stale disk coordinates.
        ...(active && active.content !== active.saved && active.content.length > 160 * 1024
          ? { line: 0, column: 0 } : {}),
      });
      if (id !== symbolEpoch.current) return;
      setSymbolPanel({ kind, symbol, state: "ready", results });
      if (kind === "definition" && results.mode === "compiler" && results.definitions.length === 1 && !results.limited &&
          active?.path === activeRef.current)
        await jumpToSymbol(results.definitions[0], symbol);
    } catch (error) {
      if (id === symbolEpoch.current) setSymbolPanel({ kind, symbol, state: "error", message: errorMessage(error) });
    }
  }, [jumpToSymbol, root]);

  const reviewRename = async (newName: string) => {
    const origin = renameOrigin.current;
    const anchor = symbolPanel?.state === "ready" && symbolPanel.results.renameAnchor;
    if (!origin || !anchor) return;
    const clean = () => tabsRef.current.every((tab) => tab.content === tab.saved);
    if (!clean()) {
      setNotice("Save or discard all unsaved workspace edits before renaming.");
      return;
    }
    if (proposal || agentPhase === "thinking" || proposalWriteInFlight.current) {
      setNotice("Finish the current AI request or review before renaming.");
      return;
    }
    const id = ++symbolEpoch.current;
    const agentId = agentRequestId.current;
    const workspace = rootRef.current;
    setSymbolPanel({ kind: "rename", symbol: origin.symbol, state: "loading" });
    try {
      const { path: activePath, ...target } = origin;
      const result = await api.fs.renamePreview({ ...target, activePath, newName, anchor });
      if (symbolEpoch.current !== id || workspace !== rootRef.current) return;
      if (!clean() || agentRequestId.current !== agentId) throw new Error("The editor changed. Restart Rename.");
      setSymbolPanel(null);
      setProposal(result);
      setActiveSessionId(null);
      setChangeLedger([]);
      setPlanSteps([]);
      setAgentPlan(result.plan);
      setAgentSummary(result.summary);
      setAgentError(null);
      setAgentResult(null);
      setAgentPhase("review");
      setDiffState(proposalDiff(result.files[0]));
    } catch (error) {
      if (symbolEpoch.current === id)
        setSymbolPanel({ kind: "rename", symbol: origin.symbol, state: "error", message: errorMessage(error) });
    }
  };

  const closeTab = useCallback((filePath: string) => {
    const current = tabsRef.current;
    const index = current.findIndex((tab) => tab.path === filePath);
    if (index < 0) return;
    const next = current.filter((tab) => tab.path !== filePath);
    setTabs(next);
    if (activeRef.current === filePath) {
      const fallback = next[Math.max(0, index - 1)];
      setActivePath(fallback ? fallback.path : null);
    }
  }, []);

  const saveActive = useCallback(async () => {
    const tab = tabsRef.current.find((item) => item.path === activeRef.current);
    if (!tab) return;
    if (tab.content === tab.saved) {
      setNotice("No unsaved changes.");
      return;
    }
    const content = tab.content;
    try {
      const result = await api.fs.write(tab.path, content);
      setTabs((prev) =>
        prev.map((item) => (item.path === tab.path ? { ...item, saved: content, mtimeMs: result.mtimeMs } : item)),
      );
      setNotice(`Saved ${baseName(tab.path)}`);
      void refreshGit();
    } catch (error) {
      setNotice(errorMessage(error));
    }
  }, [refreshGit]);

  const saveAsActive = useCallback(async () => {
    const tab = tabsRef.current.find((item) => item.path === activeRef.current);
    if (!tab) return;
    try {
      const savedPath = await api.dialog.saveAs(baseName(tab.path), tab.content);
      if (savedPath) setNotice(`Saved a copy to ${savedPath}`);
    } catch (error) {
      setNotice(errorMessage(error));
    }
  }, []);

  const createEntry = useCallback(
    async (name: string) => {
      if (!rootRef.current) throw new Error("Open a folder first.");
      const created = await api.fs.create(rootRef.current.root, name, newEntry ?? "file");
      await loadDir(rootRef.current.root);
      setExpanded((prev) => new Set(prev).add(rootRef.current!.root));
      if (created.type === "file") await openFile(created.path);
    },
    [loadDir, newEntry, openFile],
  );

  const openGitDiff = useCallback(async (filePath: string, staged: boolean) => {
    try {
      const result = await api.git.diff(filePath, staged);
      setSurface("editor");
      setDiffState({
        kind: "git",
        title: `${baseName(filePath)} (${staged ? "Staged" : "Working Tree"})`,
        patch: result.diff,
        filePath,
      });
      if (result.error) setNotice(result.error);
    } catch (error) {
      setNotice(errorMessage(error));
    }
  }, []);

  const stageAll = useCallback(async () => {
    try {
      await api.git.stage();
      await refreshGit();
      setNotice("Staged all changes.");
    } catch (error) {
      setNotice(errorMessage(error));
    }
  }, [refreshGit]);

  const commit = useCallback(async () => {
    const message = commitMessage.trim();
    if (!message) return;
    setCommitting(true);
    try {
      const result = await api.git.commit(message);
      setCommitMessage("");
      await refreshGit();
      setNotice(result.output.split("\n")[0] || "Committed.");
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setCommitting(false);
    }
  }, [commitMessage, refreshGit]);

  const runCommand = useCallback(async (command: string) => {
    setTerminalRunning(true);
    setTerminalOpen(true);
    setTerminalOutput((prev) => `${prev}$ ${command}\n`);
    try {
      await api.terminal.run(command);
    } catch (error) {
      setTerminalRunning(false);
      setTerminalOutput((prev) => `${prev}${errorMessage(error)}\n`);
    }
  }, []);

  const stopCommand = useCallback(async () => {
    try {
      await api.terminal.stop();
    } catch {
      /* already stopped */
    }
    setTerminalRunning(false);
  }, []);

  const completionRoot = root?.root;
  useEffect(() => {
    if (!completionRoot) return;
    let revision = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      const current = ++revision;
      void api.fs.listAll().then((paths) => {
        if (revision !== current) return;
        const sorted = [...paths].sort();
        setProjectFiles((existing) => existing?.root === completionRoot &&
          sorted.length === existing.paths.length && sorted.every((path, index) => path === existing.paths[index])
          ? existing : { root: completionRoot, paths: sorted });
      }).catch(() => {});
    };
    refresh();
    const unsubscribe = api.fs.onChanged(() => {
      clearTimeout(timer);
      // Invalidate in-flight scans, but keep an unchanged index stable across file-content saves.
      revision++;
      timer = setTimeout(refresh, 250);
    });
    return () => {
      revision++;
      clearTimeout(timer);
      unsubscribe();
    };
  }, [completionRoot]);

  const openQuickOpen = useCallback(async () => {
    if (!rootRef.current) {
      setNotice("Open a folder first.");
      return;
    }
    try {
      const relativeFiles = await api.fs.listAll();
      const base = rootRef.current.root;
      setAllFiles(relativeFiles.map((rel) => `${base}\\${rel.replace(/\//g, "\\")}`));
      setQuickOpen(true);
    } catch (error) {
      setNotice(errorMessage(error));
    }
  }, []);

  const selectModel = useCallback(async (model: ModelInfo) => {
    try {
      const next = await api.settings.setPreference({ provider: model.provider, model: model.id });
      setSettings(next);
    } catch (error) {
      setNotice(errorMessage(error));
    }
  }, []);

  const submitAgent = useCallback(async (override?: string, focused?: FocusedEdit) => {
    if (proposalWriteInFlight.current || proposal || agentPhase === "thinking") return;
    dismissStarter();
    const request = (override ?? agentRequest).trim();
    const mode = focused ? "Agent" : agentMode;
    const policy = requestPolicy(request, mode, privateMode);
    if (focused && policy.readOnly) {
      setNotice("Focused edits need the selected file. Turn off Prompt only to edit.");
      return;
    }
    const tab = tabsRef.current.find((item) => item.path === activeRef.current) ?? null;
    const model = resolveModel(catalogRef.current, settingsRef.current);
    const provider = model?.provider ?? settingsRef.current?.provider ?? "ollama";
    const modelId = model?.id ?? settingsRef.current?.model ?? "qwen2.5-coder:7b";
    const stored = settingsRef.current;
    const ready =
      provider === "ollama"
        ? !!catalogRef.current?.ollama.available && !!catalogRef.current.models.some((item) => item.provider === "ollama" && item.id === modelId)
        : provider === "groq"
          ? !!stored?.groqKeySet
          : provider === "gemini"
            ? !!stored?.geminiKeySet
            : provider === "openrouter"
              ? !!stored?.openrouterKeySet
              : !!stored?.apiKeySet;
    if (!ready && !policy.literal) {
      setAgentError(
        provider === "ollama"
          ? catalogRef.current?.ollama.available
            ? "That Ollama model isn't installed. Pull it or choose an installed model in Settings."
            : "Ollama isn't running. Start it, or add a free Groq/Gemini/OpenRouter key in Settings."
          : provider === "groq"
            ? "Add a free Groq key in Settings (no Ollama or credit card required)."
            : provider === "gemini"
              ? "Add a free Google AI Studio key in Settings (no Ollama required)."
              : provider === "openrouter"
                ? "Add an OpenRouter key in Settings to use live :free models."
                : "Add a Vercel AI Gateway key in Settings, or switch to a free hosted model.",
      );
      return;
    }
    if (!request || request.length > 16_000) {
      setAgentError("Enter between 1 and 16,000 characters.");
      return;
    }

    if (focused && (!tab || tab.path !== focused.filePath || tab.content !== tab.saved)) {
      setAgentError("Save the focused file before asking Anyway to edit it.");
      return;
    }

    const id = ++agentRequestId.current;
    setLastRequest(request);
    setCanUndoTask(false);
    setSentFiles([]);
    setVerifications([]);
    setActiveSessionId(null);
    if (policy.readOnly) setAgentMode("Plan");
    setAgentPhase("thinking");
    setAgentError(null);
    setAgentResult(null);
    setProposal(null);
    setAgentPlan(null);
    setAgentSummary(null);
    setAgentSteps([]);
    setPlanSteps([]);
    setResearchSummary(null);
    setChangeLedger([]);
    setReviewAudit(null);
    setVerificationPlan(null);
    setDiffState(null);
    const files: { name: string; content: string; offset?: number }[] = [];
    const useWorkspace = !!rootRef.current && !focused && !policy.isolated && !policy.literal;
    const emptyWorkspace = useWorkspace && (await api.workspace.inspect().catch(() => null))?.empty === true;
    if (agentRequestId.current !== id) return;
    if (policy.isolated) setAgentSteps(["Prompt only · No project context or file tools"]);
    else if (emptyWorkspace) setAgentSteps(["Empty workspace · No project files to inspect"]);
    if (useWorkspace && !emptyWorkspace) {
      const budget = 24_000;
      let spent = 0;
      // Explicitly attached sources get space before incidental open tabs.
      const samePath = (a: string, b: string) => api.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
      const attached = [...extraContext];
      if (tab && !attached.some((name) => samePath(name, tab.path))) attached.unshift(tab.path);
      const candidates = [...attached, ...tabsRef.current.map((item) => item.path)];
      for (const name of candidates) {
        if (agentRequestId.current !== id) return;
        if (files.length >= 8 || budget - spent < 200) break;
        if (files.some((file) => samePath(file.name, name))) continue;
        const frame = repairFrames.find((item) => samePath(item.path, name));
        const room = Math.min(tab && samePath(name, tab.path) && attached.length <= 5 ? 8000 : 4000, budget - spent);
        try {
          const source = tabsRef.current.find((item) => samePath(item.path, name)) ?? await api.fs.read(name);
          const slice = frame ? diagnosticWindow(source.content, frame.line, frame.column, room)
            : { content: source.content.slice(0, room) };
          files.push({ name, ...slice });
          spent += slice.content.length;
        } catch (error) {
          if (!frame) continue;
          if (agentRequestId.current !== id) return;
          setAgentPhase("idle");
          setAgentError("Cannot use " + baseName(name) + ". " + errorMessage(error));
          return;
        }
      }
      const found = new Set(files.map((file) => file.name));
      if (agentRequestId.current !== id) return;
      const ranked = await api.fs.rank(request, 4).catch(() => []);
      for (const hit of ranked) {
        if (agentRequestId.current !== id) return;
        if (files.length >= 8 || budget - spent < 200) break;
        if (found.has(hit.path)) continue;
        const room = Math.min(3_000, budget - spent);
        try {
          const file = await api.fs.read(hit.path);
          files.push({ name: hit.path, content: file.content.slice(0, room) });
          found.add(hit.path);
          spent += Math.min(file.content.length, room);
        } catch {
          /* skip unreadable index hits */
        }
      }
    }

    try {
      if (agentRequestId.current !== id) return;
      setSentFiles(files.map((file) => file.name));
      let researchContext = "";
      let completedRoles: string[] = [];
      if (useWorkspace && !emptyWorkspace) {
        try {
          const research = await api.workspace.research({
            runId: id,
            request,
            activeFile: tab?.path ?? "",
            files: files.map((file) => ({ name: file.name })),
          });
          if (agentRequestId.current !== id) return;
          setResearchSummary(research);
          completedRoles = research.roles.filter((role) => role.status === "done").map((role) => role.role);
          researchContext = research.promptContext.slice(0, 16_000);
        } catch (error) {
          setNotice(`Project research unavailable; continuing with normal context. ${errorMessage(error)}`);
        }
      }
      if (agentRequestId.current !== id) return;
      const result = await api.ai.agent({
        runId: id,
        request,
        research: researchContext,
        history: !includeHistory || policy.isolated || policy.literal || focused ? [] :
          turns.filter((turn) => turn.provider === provider).map(({ request, result }) => ({ request, result })),
        promptOnly: policy.isolated,
        emptyWorkspace,
        queueId: focused || policy.readOnly ? undefined : queueId,
        mode: policy.readOnly ? "Plan" : "Agent",
        activeFile: files.find((file) => file.name === tab?.path)?.name ?? files[0]?.name ?? (focused ? tab?.path ?? "" : ""),
        files,
        provider,
        model: modelId,
        completedRoles,
        ...(focused ? { focused } : {}),
      });
      if (agentRequestId.current !== id) return;
      if (!focused) {
        setQueuedDraft(undefined);
        setRepairFrames([]);
      }
      if (result.sessionId) setActiveSessionId(result.sessionId);
      if (!policy.isolated && !policy.literal && !focused) {
        const summary = [result.summary, ...result.plan, result.files.length ? "Proposed for review. No files written yet." : "Read-only answer."].join("\n");
        setTurns((prev) => [...(includeHistory ? prev.slice(-3) : []),
          { request: request.slice(0, 1000), result: summary.slice(0, 1500), provider }]);
      }
      setPlanSteps(result.planSteps ?? []);
      setChangeLedger(result.changeLedger ?? []);
      setReviewAudit(result.reviewAudit ?? null);
      if (result.files.length > 0 && rootRef.current?.root && !policy.literal) {
        void api.workspace.verificationPlan(result.files.map((file) => file.fileName))
          .then((plan) => { if (agentRequestId.current === id) setVerificationPlan(plan); })
          .catch(() => {});
      } else {
        setVerificationPlan(null);
      }
      if (result.files.length === 0) {
        setProposal(null);
        setAgentPlan(result.plan);
        setAgentSummary(result.summary);
        setAgentPhase("done");
      } else if (policy.readOnly) {
        setAgentPlan(result.plan);
        setAgentSummary(result.summary);
        setAgentPhase("done");
      } else {
        setProposal(result);
        setAgentPlan(result.plan);
        setAgentSummary(result.summary);
        setAgentPhase("review");
        setDiffState(proposalDiff(result.files[0]));
      }
      setAgentRequest("");
    } catch (error) {
      if (agentRequestId.current !== id) return;
      setAgentError(errorMessage(error));
      setAgentPhase("idle");
    }
  }, [agentMode, agentRequest, extraContext, repairFrames, privateMode, proposal, agentPhase, dismissStarter, turns, includeHistory, queueId]);

  const resumeAgentTask = useCallback((request: string, mode?: "Agent" | "Plan", isolated?: boolean, taskId?: string) => {
    if (agentPhase === "thinking" || proposal) {
      setNotice("Finish the current task before loading another draft.");
      return;
    }
    newChat();
    setQueuedDraft(taskId ? { id: taskId, prompt: request.trim() } : undefined);
    changeMode(mode ?? "Agent");
    if (isolated) setPrivateMode(true);
    setAgentRequest(request.split("\n\nRead-only parallel research brief")[0]);
  }, [newChat, changeMode, agentPhase, proposal]);

  const ensureNoUnsavedEdits = (changes: ReviewedChange[]) => {
    const dirty = tabsRef.current.find((tab) =>
      tab.content !== tab.saved && changes.some((change) => api.platform === "win32" ? change.path.toLowerCase() === tab.path.toLowerCase() : change.path === tab.path),
    );
    if (dirty) throw new Error(`“${baseName(dirty.path)}” has unsaved changes. Save or discard them first.`);
  };

  const acceptProposal = useCallback(async () => {
    if (!proposal || !selectedFiles.length || proposalWriteInFlight.current) return;
    proposalWriteInFlight.current = true;
    const currentRoot = rootRef.current?.root;
    const changes = selectedFiles.map((file) => ({
      path: file.fileName,
      expected: file.before,
      content: file.content,
    }));
    try {
      ensureNoUnsavedEdits(changes);
      if (proposal.renameToken && tabsRef.current.some((tab) => tab.content !== tab.saved))
        throw new Error("Save or discard all unsaved workspace edits before applying a rename.");
      const { written, failure } = proposal.renameToken
        ? await api.fs.applyRename(proposal.renameToken)
        : await api.fs.applyReviewed(changes);
      if (rootRef.current?.root !== currentRoot) return;
      if (written.length === 0) throw new Error(failure ?? "No reviewed changes were applied.");
      setTabs((prev) => {
        let next = prev;
        for (const { path, after } of written) {
          if (!after) continue;
          const saved = { content: after.content, saved: after.content, mtimeMs: after.mtimeMs };
          next = next.some((tab) => tab.path === path)
            ? next.map((tab) => (tab.path === path ? { ...tab, ...saved } : tab))
            : [...next, { path, ...saved }];
        }
        return next;
      });
      setActivePath(written[0].path);
      appliedSession.current = proposal.sessionId ?? null;
      setVerifications([]);
      const epoch = ++agentRequestId.current;
      setVerificationPlan(null);
      if (!lastRequest || !requestPolicy(lastRequest, "Agent").literal) {
        void api.workspace.verificationPlan(written.map((entry) => entry.path))
          .then((plan) => { if (agentRequestId.current === epoch) setVerificationPlan(plan); })
          .catch(() => {});
      }
      setCanUndoTask(true);
      setLastApplied(written.flatMap(({ path, after }) => {
        const before = changes.find((change) => change.path === path)!.expected;
        return after ? [{ path, created: "missing" in before, before: before.content, after }] : [];
      }));
      void refreshExplorer();
      if (changeLedger.length) {
        const updatedLedger = changeLedger.map((item) =>
          written.some((entry) => entry.path === item.fileName) ? { ...item, status: "accepted" as const } :
            excluded.has(item.fileName) ? { ...item, status: "discarded" as const } : item,
        );
        setChangeLedger(updatedLedger);
        if (proposal.sessionId) void api.ai.artifacts.saveChanges(proposal.sessionId, updatedLedger).catch(() => {});
      }
      setDiffState(null);
      setAgentPlan(null);
      setAgentSummary(null);
      setAgentError(null);
      setProposal(null);
      setAgentPhase("done");
      setSurface("editor");
      const count = written.length;
      const skipped = proposal.files.length - selectedFiles.length;
      if (proposal.sessionId && proposal.model !== "Exact text") {
        setTurns((prev) => prev.map((turn, i) => i === prev.length - 1 && turn.request === lastRequest?.slice(0, 1000)
          ? { ...turn, result: ("Applied only " + written.map((file) => baseName(file.path)).join(", ") + ". " + proposal.summary).slice(0, 1500) }
          : turn));
      }
      setAgentResult(
        failure
          ? `Applied ${count} of ${selectedFiles.length} selected files. ${failure}`
          : `Applied ${count === 1 ? baseName(written[0].path) : `${count} files`}.${skipped ? ` Left ${skipped} unselected.` : ""}`,
      );
      if (failure) setNotice(failure);
      void refreshGit();
    } catch (error) {
      setNotice(errorMessage(error));
      setAgentError(errorMessage(error));
    } finally {
      proposalWriteInFlight.current = false;
    }
  }, [proposal, selectedFiles, excluded, lastRequest, refreshGit, changeLedger, refreshExplorer]);

  const undoAccepted = useCallback(async () => {
    if (!lastApplied || proposalWriteInFlight.current) return;
    proposalWriteInFlight.current = true;
    const currentRoot = rootRef.current?.root;
    const changes = lastApplied.map((change) => ({
      path: change.path,
      expected: change.after,
      content: change.before,
      remove: change.created,
    }));
    try {
      ensureNoUnsavedEdits(changes);
      const { written, failure } = await api.fs.applyReviewed(changes);
      if (rootRef.current?.root !== currentRoot) return;
      if (written.length === 0) throw new Error(failure ?? "No changes were undone.");
      const removed = new Set(written.filter((item) => item.removed).map((item) => item.path));
      if (removed.has(activeRef.current ?? "")) {
        setActivePath(tabsRef.current.find((tab) => !removed.has(tab.path))?.path ?? null);
        setSurface("chat");
      }
      void refreshExplorer();
      setTabs((prev) =>
        prev.filter((tab) => !removed.has(tab.path)).map((tab) => {
          const after = written.find((entry) => entry.path === tab.path)?.after;
          return after ? { ...tab, content: after.content, saved: after.content, mtimeMs: after.mtimeMs } : tab;
        }),
      );
      const remaining = lastApplied.filter((change) => !written.some((entry) => entry.path === change.path));
      setVerifications([]);
      setLastApplied(remaining.length ? remaining : null);
      setCanUndoTask(remaining.length > 0);
      setTurns([]);
      if (activeSessionId === appliedSession.current && changeLedger.length) {
        const updatedLedger = changeLedger.map((item) =>
          written.some((entry) => entry.path === item.fileName) ? { ...item, status: "undone" as const } : item,
        );
        setChangeLedger(updatedLedger);
        if (activeSessionId) void api.ai.artifacts.saveChanges(activeSessionId, updatedLedger).catch(() => {});
      }
      setAgentResult(`Undid changes to ${written.length === 1 ? baseName(written[0].path) : `${written.length} files`}.`);
      if (failure) setNotice(failure);
      void refreshGit();
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      proposalWriteInFlight.current = false;
    }
  }, [lastApplied, refreshGit, activeSessionId, changeLedger, refreshExplorer]);

  const discardProposal = useCallback(() => {
    if (proposalWriteInFlight.current) return;
    if (activeSessionId && changeLedger.length) {
      const updatedLedger = changeLedger.map((item) => ({ ...item, status: "discarded" as const }));
      setChangeLedger(updatedLedger);
      void api.ai.artifacts.saveChanges(activeSessionId, updatedLedger).catch(() => {});
    }
    setProposal(null);
    setDiffState(null);
    setAgentPlan(null);
    setAgentSummary(null);
    setAgentPhase("done");
    setTurns((prev) => prev.filter((turn, i) => i !== prev.length - 1 || turn.request !== lastRequest?.slice(0, 1000)));
    setAgentResult("Proposal discarded. Files on disk are unchanged.");
  }, [activeSessionId, changeLedger, lastRequest]);

  const openProposalDiff = useCallback(
    (target?: string) => {
      if (!proposal) return;
      const file = proposal.files.find((item) => item.fileName === target) ?? proposal.files[0];
      if (!file) return;
      setSurface("editor");
      setDiffState(proposalDiff(file));
    },
    [proposal],
  );

  const applyBlueprint = useCallback(async (plan: ScaffoldBlueprint) => {
    const folder = rootRef.current?.root;
    if (!folder || blueprint !== plan || agentMode !== "Agent" || privateMode || proposalWriteInFlight.current) return;
    const separator = api.platform === "win32" ? "\\" : "/";
    const files: ReviewedFile[] = plan.files.filter((file) => !file.conflict).map((file) => ({
      fileName: folder + separator + file.relativePath, content: file.content,
      before: { missing: true, content: "" },
    }));
    if (!files.length) return;
    dismissStarter();
    setLastRequest(plan.title);
    setChangeLedger(files.map((file) => ({
      fileName: file.fileName, relative: baseName(file.fileName), status: "proposed",
      added: file.content.split("\n").length, removed: 0,
    })));
    setAgentRequest("");
    setAgentSummary("Review the starter before creating any files.");
    setAgentPlan(files.map((file) => "Create " + baseName(file.fileName)));
    setProposal({ files, summary: plan.title, plan: [], model: "Local starter" });
    setAgentPhase("review");
    setDiffState(proposalDiff(files[0]));
  }, [agentMode, blueprint, dismissStarter, privateMode]);

  const handleEditorChange = useCallback((value: string) => {
    setTabs((prev) => prev.map((tab) => (tab.path === activeRef.current ? { ...tab, content: value } : tab)));
  }, []);


  const settingsChanged = useCallback((next: Settings) => {
    setSettings(next);
  }, []);

  const selectAllInEditor = useCallback(() => {
    const content = document.querySelector<HTMLElement>(".editor-host .cm-content");
    content?.focus();
    document.execCommand("selectAll");
  }, []);


  const openPalette = (mode: PaletteMode) => {
    if (mode === "symbols" && (!active || diffState || !outlineExtension(active.path))) return;
    setSettingsOpen(false);
    setQuickOpen(false);
    setPalette(mode);
  };

  const toggleWordWrap = () => setWordWrap((current) => !current);
  useEffect(() => {
    try { localStorage.setItem("anyway.editor.wordWrap", String(wordWrap)); }
    catch { /* The preference remains usable for this window. */ }
  }, [wordWrap]);

  const menus: Menu[] = [
    {
      label: "File",
      items: [
        { label: "New Chat", shortcut: "Ctrl+N", onSelect: newChat },
        { label: "Open Folder…", shortcut: "Ctrl+O", onSelect: () => void chooseFolder() },
        {
          label: "Reopen Last Folder",
          disabled: !settings?.lastFolder,
          onSelect: () => settings?.lastFolder && void openRecentFolder(settings.lastFolder),
        },
        { label: "", separator: true },
        { label: "New File…", disabled: !root, onSelect: () => setNewEntry("file") },
        { label: "New Folder…", disabled: !root, onSelect: () => setNewEntry("dir") },
        { label: "", separator: true },
        { label: "Save", shortcut: "Ctrl+S", disabled: !active, onSelect: () => void saveActive() },
        { label: "Save As…", disabled: !active, onSelect: () => void saveAsActive() },
        { label: "Close Editor", shortcut: "Ctrl+W", disabled: !active, onSelect: () => active && closeTab(active.path) },
        { label: "", separator: true },
        { label: "Settings…", shortcut: "Ctrl+,", onSelect: () => setSettingsOpen(true) },
        { label: "Exit", onSelect: () => void api.window.close() },
      ],
    },
    {
      label: "Edit",
      items: [
        { label: "Save", shortcut: "Ctrl+S", disabled: !active, onSelect: () => void saveActive() },
        { label: "Find in Files", shortcut: "Ctrl+Shift+F", onSelect: () => { setView("search"); setSidebarCollapsed(false); } },
        { label: "", separator: true },
        { label: "Settings…", shortcut: "Ctrl+,", onSelect: () => setSettingsOpen(true) },
      ],
    },
    {
      label: "Selection",
      items: [{ label: "Select All in Editor", disabled: !active, onSelect: selectAllInEditor }],
    },
    {
      label: "View",
      items: [
        { label: "New Chat", shortcut: "Ctrl+N", onSelect: newChat },
        { label: "Command Palette…", shortcut: "Ctrl+Shift+P", onSelect: () => openPalette("commands") },
        { label: "Toggle Word Wrap", shortcut: "Alt+Z", onSelect: toggleWordWrap },
        { label: "Toggle Sidebar", shortcut: "Ctrl+B", onSelect: () => setSidebarCollapsed((prev) => !prev) },
        { label: "Toggle Terminal", shortcut: "Ctrl+J", onSelect: () => setTerminalOpen((prev) => !prev) },
        { label: "", separator: true },
        { label: "Settings…", shortcut: "Ctrl+,", onSelect: () => setSettingsOpen(true) },
        { label: "Reload Window", onSelect: () => window.location.reload() },
      ],
    },
    {
      label: "Go",
      items: [
        { label: "Go to File…", shortcut: "Ctrl+P", disabled: !root, onSelect: () => void openQuickOpen() },
        { label: "Go to Line/Column…", shortcut: "Ctrl+G", disabled: !active || !!diffState, onSelect: () => openPalette("line") },
        { label: "Go to Symbol in File…", shortcut: "Ctrl+Shift+O", disabled: !active || !!diffState || !outlineExtension(active.path), onSelect: () => openPalette("symbols") },
        { label: "Go Back", shortcut: "Alt+Left", disabled: !jumpHistory.back.length || !!diffState, onSelect: () => void replayJump("back") },
        { label: "Go Forward", shortcut: "Alt+Right", disabled: !jumpHistory.forward.length || !!diffState, onSelect: () => void replayJump("forward") },
        { label: "Agent Chat", onSelect: () => setSurface("chat") },
        { label: "Explorer", shortcut: "Ctrl+Shift+E", onSelect: () => { setView("files"); setSidebarCollapsed(false); } },
        { label: "Search", shortcut: "Ctrl+Shift+F", onSelect: () => { setView("search"); setSidebarCollapsed(false); } },
        { label: "Source Control", shortcut: "Ctrl+Shift+G", onSelect: () => { setView("git"); setSidebarCollapsed(false); } },
      ],
    },
    {
      label: "Run",
      items: [
        {
          label: "Run Command…",
          shortcut: "Ctrl+J",
          disabled: !root,
          onSelect: () => {
            setTerminalOpen(true);
            requestAnimationFrame(() => document.querySelector<HTMLInputElement>(".terminal-input-row input")?.focus());
          },
        },
        {
          label: "Verify changes",
          disabled: !root || terminalRunning,
          onSelect: () => setProjectTestOpen("suite"),
        },
        {
          label: "Review project test…",
          disabled: !root || terminalRunning,
          onSelect: () => setProjectTestOpen("test"),
        },
        {
          label: "Review project typecheck…",
          disabled: !root || terminalRunning,
          onSelect: () => setProjectTestOpen("typecheck"),
        },
        {
          label: "Debug saved JavaScript file…",
          disabled: !root || !active || active.content !== active.saved || !/\.(?:js|mjs|cjs)$/i.test(active.path) || terminalRunning || !!debugFile,
          onSelect: () => { if (active) setDebugFile(active.path); },
        },
        {
          label: "Run Build (npm run build)",
          disabled: !root || terminalRunning,
          onSelect: () => {
            setSurface("editor");
            void runCommand("npm run build");
          },
        },
        { label: "Stop Running Command", disabled: !terminalRunning, onSelect: () => void stopCommand() },
      ],
    },
    {
      label: "Terminal",
      items: [
        {
          label: "New Terminal",
          shortcut: "Ctrl+J",
          disabled: !root,
          onSelect: () => {
            setTerminalOpen(true);
            requestAnimationFrame(() => document.querySelector<HTMLInputElement>(".terminal-input-row input")?.focus());
          },
        },
        { label: "Stop Running Command", disabled: !terminalRunning, onSelect: () => void stopCommand() },
        { label: "Clear Terminal", onSelect: () => setTerminalOutput("") },
        { label: "Close Panel", disabled: !terminalOpen, onSelect: () => setTerminalOpen(false) },
      ],
    },
    {
      label: "Help",
      items: [
        { label: "Settings…", onSelect: () => setSettingsOpen(true) },
        {
          label: "About Anyway",
          onSelect: () => setNotice(`Anyway ${info?.version ?? ""} · Electron desktop preview`),
        },
      ],
    },
  ];

  const paletteLabels: Record<string, Record<string, string>> = {
    File: { "Open Folder…": "workspace project", "Save": "write file", "Settings…": "preferences" },
    View: { "Toggle Word Wrap": "wrap lines", "Toggle Sidebar": "panel", "Toggle Terminal": "console" },
    Go: { "Go to File…": "quick open", "Go to Symbol in File…": "outline functions classes headings", "Go Back": "jump history", "Go Forward": "jump history", "Go to Line/Column…": "jump line column", "Agent Chat": "assistant", "Explorer": "files", "Search": "find in files", "Source Control": "git changes" },
    Run: { "Verify changes": "checks test typecheck lint build", "Review project test…": "npm test", "Review project typecheck…": "tsc compiler errors", "Debug saved JavaScript file…": "node breakpoint" },
    Terminal: { "Clear Terminal": "console output" },
  };
  const commands: WorkspaceCommand[] = menus.flatMap(({ label: group, items }) => items.flatMap((item) => {
    const aliases = paletteLabels[group]?.[item.label];
    if (typeof aliases !== "string" || !item.onSelect) return [];
    return [{ id: `${group}-${item.label.toLowerCase().replace(/[^a-z]+/g, "-")}`, group,
      name: item.label, shortcut: item.shortcut, disabled: item.disabled, aliases, run: item.onSelect }];
  }));

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (projectTestOpen || debugFile || newEntry || palette || event.isComposing) return;
      const key = event.key.toLowerCase();
      const mod = event.ctrlKey || event.metaKey;
      if (!event.altKey && mod && event.shiftKey && key === "p") {
        event.preventDefault();
        if (!event.repeat) openPalette("commands");
        return;
      }
      if (!event.altKey && mod && event.shiftKey && key === "o" && active && !diffState && !settingsOpen && outlineExtension(active.path)) {
        event.preventDefault();
        if (!event.repeat) openPalette("symbols");
        return;
      }
      if (!event.altKey && mod && !event.shiftKey && key === "g" && activeRef.current && !diffState && !settingsOpen) {
        event.preventDefault();
        if (!event.repeat) openPalette("line");
        return;
      }
      if (event.altKey && !mod && !event.shiftKey && key === "z" && !settingsOpen) {
        event.preventDefault();
        if (!event.repeat) toggleWordWrap();
        return;
      }
      if (event.key === "Escape" && settingsOpen) {
        setSettingsOpen(false);
        return;
      }
      if (!mod || event.altKey) return;
      const target = event.target;
      const inTextInput =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);

      if (key === "n" && !event.shiftKey) {
        event.preventDefault();
        newChat();
        return;
      }
      if (key === "s" && !event.shiftKey) {
        event.preventDefault();
        void saveActive();
        return;
      }
      if (key === "o" && !event.shiftKey) {
        event.preventDefault();
        void chooseFolder();
        return;
      }
      if (key === "p" && !event.shiftKey) {
        event.preventDefault();
        void openQuickOpen();
        return;
      }
      if (key === "j" && !event.shiftKey) {
        event.preventDefault();
        setTerminalOpen((prev) => !prev);
        return;
      }
      if (key === "b" && !event.shiftKey) {
        event.preventDefault();
        setSidebarCollapsed((prev) => !prev);
        return;
      }
      if (key === "w" && !event.shiftKey) {
        if (activeRef.current) {
          event.preventDefault();
          closeTab(activeRef.current);
        }
        return;
      }
      if (key === ",") {
        event.preventDefault();
        setSettingsOpen((prev) => !prev);
        return;
      }
      if (key === "i" && !event.shiftKey && !inTextInput) {
        event.preventDefault();
        setSettingsOpen(false);
        setSurface("chat");
        requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(".composer-input")?.focus());
        return;
      }
      if (event.shiftKey && key === "e") {
        event.preventDefault();
        setView("files");
        setSidebarCollapsed(false);
        return;
      }
      if (event.shiftKey && key === "f") {
        event.preventDefault();
        setView("search");
        setSidebarCollapsed(false);
        return;
      }
      if (event.shiftKey && key === "g") {
        event.preventDefault();
        setView("git");
        setSidebarCollapsed(false);
      }
    };
    // CodeMirror also binds Alt+Arrow for syntax motion. Take history commands
    // before it moves the cursor so the original line and column are preserved.
    const onHistoryKey = (event: KeyboardEvent) => {
      if (projectTestOpen || debugFile || newEntry || palette || quickOpen || settingsOpen || diffState ||
          event.isComposing || surface !== "editor" || !event.altKey || event.shiftKey || event.ctrlKey || event.metaKey ||
          (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("input, textarea, select")) return;
      const direction = event.key === "ArrowLeft" ? "back" : "forward";
      if (!moveInHistory(history.current, direction, editorPoint())) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) void replayJump(direction);
    };
    window.addEventListener("keydown", onHistoryKey, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onHistoryKey, true);
      window.removeEventListener("keydown", onKey);
    };
  });

  const diffActions =
    diffState?.kind === "proposal" ? (
      <>
        {proposal && proposal.files.length > 1 ? (
          <select aria-label="Review affected file" value={diffState.filePath}
            onChange={(event) => openProposalDiff(event.target.value)}>
            {proposal.files.map((file) => <option key={file.fileName} value={file.fileName}>
              {file.fileName.slice((root?.root.length ?? 0) + 1)}
            </option>)}
          </select>
        ) : null}
        {proposal && !proposal.renameToken && proposal.files.length > 1 && (
          <label className="include-file"><input type="checkbox" checked={!excluded.has(diffState.filePath)}
            onChange={() => toggleFile(diffState.filePath)} /> Include</label>
        )}
        <button type="button" className="primary-button" disabled={!selectedFiles.length} onClick={() => void acceptProposal()}>
          {proposal && proposal.files.length > 1 ? "Accept " + selectedFiles.length : "Accept"}
        </button>
        <button type="button" className="ghost-button danger" onClick={discardProposal}>
          Discard
        </button>
        <button type="button" className="ghost-button" onClick={() => setDiffState(null)}>
          Close
        </button>
      </>
    ) : diffState ? (
      <>
        <button
          type="button"
          className="ghost-button"
          onClick={() => {
            void api.git
              .stage([diffState.filePath])
              .then(() => refreshGit())
              .then(() => setNotice(`Staged ${baseName(diffState.filePath)}`))
              .catch((error) => setNotice(errorMessage(error)));
          }}
        >
          Stage file
        </button>
        <button
          type="button"
          className="ghost-button"
          onClick={() => {
            setDiffState(null);
            void openFile(diffState.filePath);
          }}
        >
          Open file
        </button>
        <button type="button" className="ghost-button" onClick={() => setDiffState(null)}>
          Close
        </button>
      </>
    ) : null;

  const breadcrumbParts = useMemo(() => {
    if (!active || !root) return [];
    const relative = active.path.startsWith(root.root)
      ? active.path.slice(root.root.length).replace(/^[\\/]/, "")
      : baseName(active.path);
    return relative.split(/[\\/]/).filter(Boolean);
  }, [active, root]);

  if (settingsOpen && settings && !debugFile) {
    return (
      <div className="app">
        <TitleBar
          title={`• ${root?.name ?? "Anyway"}`}
          maximized={maximized}
          menus={menus}
          onMinimize={() => void api.window.minimize()}
          onToggleMaximize={() => void api.window.toggleMaximize()}
          onClose={() => void api.window.close()}
        />
        <div className="settings-shell">
          <SettingsPage
            settings={settings}
            catalog={catalog}
            updateState={updateState}
            onUpdateState={setUpdateState}
            onClose={() => setSettingsOpen(false)}
            onChange={settingsChanged}
            onRefreshModels={refreshModels}
            onError={setNotice}
          />
        </div>
        {notice ? (
          <div className="toast" role="status">
            {notice}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="app">
      <TitleBar
        title={`• ${root?.name ?? "Anyway"}`}
        maximized={maximized}
        menus={menus}
        onMinimize={() => void api.window.minimize()}
        onToggleMaximize={() => void api.window.toggleMaximize()}
        onClose={() => void api.window.close()}
      />

      <div className="workbench-row">
        {sidebarCollapsed ? (
          <button
            type="button"
            className="sidebar-restore"
            title="Show sidebar (Ctrl+B)"
            onClick={() => setSidebarCollapsed(false)}
          >
            <ChevronRight size={15} />
          </button>
        ) : (
          <Sidebar
            view={view}
            chatActive={surface === "chat"}
            rootName={root?.name ?? null}
            rootPath={root?.root ?? null}
            dirs={dirs}
            expanded={expanded}
            activePath={activePath}
            modelName={selectedModel?.name ?? null}
            onToggleSidebar={() => setSidebarCollapsed(true)}
            onOpenFolder={() => void chooseFolder()}
            onNewChat={newChat}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenHub={() => setHubOpen(true)}
            onCurrentTask={() => setSurface("chat")}
            taskLabel={agentPhase === "review" ? "Review changes" : agentPhase === "thinking" ? "Working…" :
              lastRequest || blueprint ? "Current task" : null}
            onPreview={() => setSurface("preview")}
            onView={(next) => {
              setView(next);
              if (next === "search" || next === "git") setSidebarCollapsed(false);
            }}
            onToggleDir={toggleDir}
            onOpenFile={(path) => void openFile(path)}
            onNewEntry={(type) => setNewEntry(type)}
            onRefresh={() => void refreshExplorer()}
            onCollapseAll={() => setExpanded(new Set())}
            searchQuery={searchQuery}
            onSearchQuery={(value) => {
              ++searchRevision.current;
              setSearchResults([]);
              setSearchQuery(value);
            }}
            searchOptions={searchOptions}
            onSearchOptions={(options) => {
              ++searchRevision.current;
              setSearchResults([]);
              setSearchOptions(options);
            }}
            onSearchHit={(hit) => void openSearchHit(hit)}
            searchResults={searchResults}
            searching={searching}
            onClearSearch={() => {
              ++searchRevision.current;
              setSearchQuery("");
              setSearchResults([]);
            }}
            git={git}
            commitMessage={commitMessage}
            onCommitMessage={setCommitMessage}
            onCommit={() => void commit()}
            committing={committing}
            onOpenGitDiff={(path, staged) => void openGitDiff(path, staged)}
            onStageAll={() => void stageAll()}
            onRefreshGit={() => void refreshGit()}
          />
        )}

        <div className="main-column">
          {surface === "chat" ? (
            <ChatView
              key={root?.root ?? ""}
              privateMode={privateMode}
              onPrivacy={(value) => { dismissStarter(); setPrivateMode(value); }}
              rootName={root?.name ?? null}
              hasEditor={tabs.length > 0}
              mode={agentMode}
              onMode={changeMode}
              request={agentRequest}
              onRequest={(value) => { dismissStarter(); setAgentRequest(value); }}
              phase={agentPhase}
              plan={agentPlan}
              planSteps={planSteps}
              onTogglePlanStep={togglePlanStep}
              research={researchSummary}
              changeLedger={changeLedger}
              reviewAudit={reviewAudit ?? null}
              verificationPlan={verificationPlan}
              verifications={verifications}
              onRunVerification={(kind) => setProjectTestOpen(kind)}
              blueprint={blueprint}
              onApplyBlueprint={(plan) => void applyBlueprint(plan)}
              onDismissBlueprint={dismissStarter}
              summary={agentSummary}
              steps={agentSteps}
              proposalFiles={proposal?.files ?? []}
              canUndo={!!lastApplied && canUndoTask}
              selectedFiles={selectedFiles}
              onToggleFile={proposal?.renameToken ? undefined : toggleFile}
              historyTurns={turns.filter((turn) => turn.provider === selectedModel?.provider)}
              queued={!!queueId}
              onDetachQueue={() => setQueuedDraft(undefined)}
              onQueue={async () => {
                const prompt = agentRequest.trim();
                if (!root || prompt.length < 4) return;
                try {
                  const item = await api.queue.add({ prompt, source: "composer" });
                  if (rootRef.current !== root) return;
                  setQueuedDraft({ id: item.id, prompt });
                  setNotice("Queued in Workspace Hub. Send to start now or open a new chat.");
                } catch (error) { setNotice(errorMessage(error)); }
              }}
              includeHistory={includeHistory}
              onHistory={setIncludeHistory}
              onUndo={() => void undoAccepted()}
              resultText={agentResult}
              errorText={agentError}
              contextFiles={sentFiles}
              workspaceFiles={root && projectFiles?.root === root.root ? projectFiles.paths.map((p) =>
                root.root + (api.platform === "win32" ? "\\" + p.replaceAll("/", "\\") : "/" + p)) : []}
              root={root?.root ?? null}
              extraContext={extraContext}
              onAddContext={addContext}
              onRemoveContext={removeContext}
              activeFile={activePath}
              lastRequest={lastRequest}
              models={catalog?.models ?? []}
              selectedModel={selectedModel}
              ready={providerReady}
              providerNote={providerNote}
              onSelectModel={(model) => void selectModel(model)}
              onOpenSettings={() => setSettingsOpen(true)}
              onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
              onOpenFolder={() => void chooseFolder()}
              onOpenEditor={() => setSurface("editor")}
              onOpenPreview={() => setSurface("preview")}
              onOpenHub={() => setHubOpen(true)}
              onStartBuild={startBuildWorkflow}
              onSubmit={() => void submitAgent()}
              onCancel={cancelAgent}
              onResumeTask={resumeAgentTask}
              onOpenDiff={openProposalDiff}
              onAccept={() => void acceptProposal()}
              onDiscard={discardProposal}
            />
          ) : surface === "preview" ? (
            <PreviewPanel
              rootName={root?.name ?? null}
              state={previewState}
              onStart={() => void startPreview()}
              onStop={() => void stopPreview()}
              onBackChat={() => setSurface("chat")}
              onOpenEditor={() => setSurface("editor")}
              onElementSelect={addPreviewElementContext}
            />
          ) : (
            <>
              <Tabs
                tabs={tabs}
                activePath={activePath}
                onSelect={(path) => {
                  setDiffState(null);
                  setActivePath(path);
                }}
                onClose={closeTab}
              />
              {active ? (
                <div className="breadcrumbs" title={active.path}>
                  <FolderOpen size={12} />
                  <span>{root?.name ?? "workspace"}</span>
                  {breadcrumbParts.map((part, index) => (
                    <span className="breadcrumb-part" key={`${part}-${index}`}>
                      <ChevronRight size={11} />
                      {index === breadcrumbParts.length - 1 ? <FileText size={11} className="tone-blue" /> : null}
                      {part}
                    </span>
                  ))}
                  {lastApplied ? (
                    <>
                      <button type="button" className="undo-chip" onClick={() => void undoAccepted()}>
                        <Undo2 size={11} />
                        Undo last change
                      </button>
                      {lastApplied.some((file) => /\.(html?|css|[jt]sx)$/i.test(file.path)) && (
                      <button type="button" className="undo-chip" onClick={() => setSurface("preview")}>Preview changes</button>
                    )}
                    <button type="button" className="project-test-after-edit undo-chip" onClick={() => setProjectTestOpen("suite")} disabled={terminalRunning}>
                        Verify changes
                      </button>
                    </>
                  ) : null}
                </div>
              ) : null}
              <div className="editor-area">
                {diffState ? (
                  <DiffView title={diffState.title} patch={diffState.patch} actions={diffActions} />
                ) : active ? (
                  <CodeEditor
                    key={active.path}
                    filePath={active.path}
                    value={active.content}
                    projectFiles={projectFiles?.root === completionRoot ? projectFiles : undefined}
                    jump={symbolJump?.path === active.path ? symbolJump : undefined}
                    revealLine={revealLine?.path === active.path ? revealLine : undefined}
                    wordWrap={wordWrap}
                    focusRequest={editorFocusRequest}
                    onStaleSearch={() => setNotice("That search match moved. Search again after saving.")}
                    onStaleNavigation={() => setNotice("The symbol moved. Run code navigation again.")}
                    onNavigation={root ? (kind, symbol) => void navigateSymbol(kind, symbol) : undefined}
                    onChange={handleEditorChange}
                    onCursor={(line, column) => {
                      liveCursor.current = { path: active.path, line, column };
                      setCursor({ line, column });
                    }}
                    onInlineEdit={(request, selection) => {
                      setSurface("chat");
                      void submitAgent(request, selection);
                    }}
                    onComplete={async ({ prefix, suffix }, signal) => {
                      if (!providerReady || signal.aborted) return "";
                      const tab = tabsRef.current.find((item) => item.path === activeRef.current);
                      const model = resolveModel(catalogRef.current, settingsRef.current);
                      if (!tab || !model) return "";
                      const requestId = `${Date.now()}-${++nextCompletionId.current}`;
                      const cancel = () => void api.ai.cancelCompletion(requestId).catch(() => {});
                      signal.addEventListener("abort", cancel, { once: true });
                      try {
                        const result = await api.ai.complete({
                          requestId,
                          prefix,
                          suffix,
                          filePath: baseName(tab.path),
                          provider: model.provider,
                          model: model.id,
                        });
                        return signal.aborted ? "" : result.completion;
                      } catch {
                        return "";
                      } finally {
                        signal.removeEventListener("abort", cancel);
                      }
                    }}
                  />
                ) : (
                  <div className="editor-empty">
                    <img src="./icon.png" alt="" draggable={false} />
                    <h2>Open a file to start editing</h2>
                    <p>Choose a file in the sidebar, or jump with Ctrl+P. Chat with the agent using Ctrl+N.</p>
                    <button type="button" className="ghost-button" onClick={() => setSurface("chat")}>
                      Back to chat
                    </button>
                  </div>
                )}
                {!diffState && symbolPanel ? (
                  <SymbolNavigation panel={symbolPanel} onClose={dismissSymbols}
                    onRenameReview={(name) => void reviewRename(name)}
                    onChoose={(location) => void jumpToSymbol(location, symbolPanel.symbol)}
                    onSwitch={() => {
                      if (symbolPanel.state === "ready") setSymbolPanel({ ...symbolPanel,
                        kind: symbolPanel.kind === "definition" ? "reference" : "definition" });
                    }}
                  />
                ) : null}
              </div>
            </>
          )}

          {terminalOpen ? (
            <TerminalPanel
              output={terminalOutput}
              running={terminalRunning}
              folderName={root?.name ?? null}
              onRun={(command) => void runCommand(command)}
              onStop={() => void stopCommand()}
              onClear={() => setTerminalOutput("")}
              onClose={() => setTerminalOpen(false)}
            />
          ) : null}
        </div>
      </div>

      <StatusBar
        isRepo={!!git?.isRepo}
        branch={git?.branch ?? ""}
        line={cursor.line}
        column={cursor.column}
        language={active ? languageOf(active.path) : "Plain Text"}
        running={terminalRunning}
        modelName={selectedModel?.name ?? null}
        providerReady={providerReady}
        version={info?.version ?? null}
        updateVersion={updateState && (updateState.status === "available" || updateState.status === "downloaded") ? updateState.latestVersion : null}
        updateDownloaded={updateState?.status === "downloaded"}
        onOpenGit={() => {
          setView("git");
          setSidebarCollapsed(false);
        }}
        onOpenChat={() => setSurface("chat")}
        onToggleTerminal={() => setTerminalOpen((prev) => !prev)}
        onOpenSettings={() => setSettingsOpen(true)}
        onGoToLine={active && !diffState ? () => openPalette("line") : undefined}
      />

      {palette ? (
        <WorkspacePalette key={palette} mode={palette} commands={commands} documentText={active?.content ?? ""} filePath={active?.path}
          onClose={() => setPalette(null)} onLine={(line, column) => {
            if (!active || diffState) return;
            setSurface("editor");
            setSymbolJump(undefined);
            const target = { path: active.path, line, column };
            rememberJump(editorPoint(), target);
            setRevealLine(target);
          }} />
      ) : null}
      <QuickOpen
        open={quickOpen}
        files={allFiles}
        root={root?.root ?? null}
        onSelect={(path) => void openFile(path)}
        onClose={() => setQuickOpen(false)}
      />
      {projectTestOpen ? (
        <ProjectTestDialog
          kind={projectTestOpen}
          onClose={() => setProjectTestOpen(null)}
          onResult={recordVerificationResult}
          unsaved={tabs.some((tab) => tab.content !== tab.saved)}
          matchedTests={canUndoTask ? verificationPlan?.matchedTests : undefined}
          onFixFailure={proposal || agentPhase === "thinking" || privateMode ? undefined : async (kind, result) => {
            const current = rootRef.current;
            const epoch = agentRequestId.current;
            const prompt = await api.workspace.fixPrompt({ kind, result, originalRequest: lastRequest ?? "" });
            if (rootRef.current !== current || agentRequestId.current !== epoch) return;
            setProjectTestOpen(null);
            setSurface("chat");
            changeMode("Agent");
            setQueuedDraft(undefined);
            setRepairFrames(result.locations);
            setExtraContext([...new Set(result.locations.map((frame) => frame.path))].slice(0, 4));
            setAgentRequest((draft) => draft.trim() ? draft.trim() + "\n\n" + prompt : prompt);
            requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(".composer-input")?.focus());
          }}
          onOpenFrame={async (frame: ProjectTestLocation) => {
          const tab = tabsRef.current.find((item) =>
            api.platform === "win32" ? item.path.toLowerCase() === frame.path.toLowerCase() : item.path === frame.path,
          );
          if (tab && tab.content !== tab.saved) throw new Error("Save the file and rerun the check before navigating.");
          const snapshot = await api.fs.readSymbolTarget(frame.path);
          const line = snapshot.content.split(/\r?\n/)[frame.line - 1];
          if (line === undefined || frame.column > line.length + 1)
            throw new Error("The reported location no longer exists. Rerun the check to refresh it.");
          setProjectTestOpen(null);
          await jumpToSymbol({ ...frame, kind: "reference" }, line.slice(frame.column - 1, frame.column));
        }} />
      ) : null}
      {debugFile ? (
        <ProjectDebugDialog file={debugFile} onClose={() => setDebugFile(null)} onFrame={async (frame) => {
          if (!frame.path) return;
          const file = frame.path;
          const tab = tabsRef.current.find((item) => api.platform === "win32" ? item.path.toLowerCase() === file.toLowerCase() : item.path === file);
          if (tab && tab.content !== tab.saved) throw new Error("This file has unsaved edits.");
          const snapshot = await api.fs.readSymbolTarget(file);
          const line = snapshot.content.split(/\r?\n/)[frame.line - 1];
          if (line === undefined || frame.column > line.length + 1) throw new Error("The paused source location is no longer available.");
          await jumpToSymbol({ path: file, relative: baseName(file), line: frame.line, column: frame.column, text: "", kind: "reference" }, line.slice(frame.column - 1, frame.column));
        }} />
      ) : null}
      <NewEntryDialog
        open={newEntry !== null}
        type={newEntry ?? "file"}
        onClose={() => setNewEntry(null)}
        onCreate={createEntry}
      />
      <WorkspaceHubDialog
        key={root?.root ?? ""}
        open={hubOpen}
        rootName={root?.name ?? null}
        activeSessionId={activeSessionId}
        onClose={() => setHubOpen(false)}
        onResumeTask={resumeAgentTask}
        onOpenFolderAt={(dir) => void openRecentFolder(dir)}
        onOpenReplaceProposal={(next) => {
          if (proposal || agentPhase === "thinking") {
            setNotice("Finish the current task before starting a replacement.");
            return;
          }
          resetAgent();
          setProposal(next);
          setAgentPlan(next.plan);
          setAgentSummary(next.summary);
          setAgentPhase("review");
          setSurface("editor");
          setDiffState(proposalDiff(next.files[0]));
          void api.workspace.auditReview(next.files).then(setReviewAudit).catch(() => {});
        }}
        onNotice={setNotice}
      />
      {notice ? (
        <div className="toast" role="status">
          {notice}
        </div>
      ) : null}
    </div>
  );
}
