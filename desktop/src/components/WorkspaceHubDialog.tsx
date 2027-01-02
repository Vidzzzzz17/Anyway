import { useEffect, useState } from "react";
import { Check, Copy, GitBranch, Layers, ListTodo, Palette, Play, Plug, Plus, Replace, Rocket, Trash2, Workflow, X } from "lucide-react";
import {
  api,
  errorMessage,
  type AgentSession,
  type DeployReadiness,
  type DesignTokenScan,
  type IssueBrief,
  type McpConnector,
  type McpPreset,
  type PrHandoff,
  type ReplacePreviewResult,
  type ReviewedProposal,
  type TaskArtifact,
  type TaskQueueItem,
  type WorkflowEntry,
  type WorkspaceRules,
  type WorktreeList,
} from "../bridge";

type HubTab = "tasks" | "queue" | "workflows" | "design" | "mcp" | "worktrees" | "replace" | "ship";

type Props = {
  open: boolean;
  rootName: string | null;
  activeSessionId: string | null;
  onClose: () => void;
  onResumeTask: (request: string, mode?: "Plan" | "Agent", isolated?: boolean, queueId?: string) => void;
  onOpenFolderAt: (dir: string) => void;
  onOpenReplaceProposal: (proposal: ReviewedProposal) => void;
  onNotice: (message: string) => void;
};

export function WorkspaceHubDialog(props: Props) {
  const [tab, setTab] = useState<HubTab>("tasks");
  const [sessions, setSessions] = useState<AgentSession[]>([]);
  const [artifacts, setArtifacts] = useState<Record<string, TaskArtifact>>({});
  const [worktrees, setWorktrees] = useState<WorktreeList | null>(null);
  const [newTaskName, setNewTaskName] = useState("");
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [replacePreview, setReplacePreview] = useState<ReplacePreviewResult | null>(null);
  const [prDraft, setPrDraft] = useState<PrHandoff | null>(null);
  const [deploy, setDeploy] = useState<DeployReadiness | null>(null);
  const [rules, setRules] = useState<WorkspaceRules | null>(null);
  const [queueItems, setQueueItems] = useState<TaskQueueItem[]>([]);
  const [queueInput, setQueueInput] = useState("");
  const [issueRef, setIssueRef] = useState("");
  const [issueBrief, setIssueBrief] = useState<IssueBrief | null>(null);
  const [workflows, setWorkflows] = useState<WorkflowEntry[]>([]);
  const [designTokens, setDesignTokens] = useState<DesignTokenScan | null>(null);
  const [mcpPresets, setMcpPresets] = useState<McpPreset[]>([]);
  const [mcpConnectors, setMcpConnectors] = useState<McpConnector[]>([]);
  const [mcpName, setMcpName] = useState("");
  const [mcpTransport, setMcpTransport] = useState<"http" | "stdio">("http");
  const [mcpUrl, setMcpUrl] = useState("");
  const [mcpCommand, setMcpCommand] = useState("");
  const [mcpArgs, setMcpArgs] = useState("");
  const [mcpToken, setMcpToken] = useState("");
  const [mcpToolArgs, setMcpToolArgs] = useState("{}");
  const [mcpToolOutput, setMcpToolOutput] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!props.open) return;
    setError(null);
    if (tab === "tasks") {
      setBusy(true);
      Promise.all([api.ai.sessions.list(20), api.ai.artifacts.list(40)])
        .then(([sessionList, artifactList]) => {
          setSessions(sessionList);
          const map: Record<string, TaskArtifact> = {};
          for (const item of artifactList) map[item.sessionId] = item;
          setArtifacts(map);
        })
        .catch((err) => setError(errorMessage(err)))
        .finally(() => setBusy(false));
    } else if (tab === "worktrees") {
      setBusy(true);
      api.worktrees.list()
        .then(setWorktrees)
        .catch((err) => setError(errorMessage(err)))
        .finally(() => setBusy(false));
    } else if (tab === "queue") {
      setBusy(true);
      api.queue.list()
        .then(setQueueItems)
        .catch((err) => setError(errorMessage(err)))
        .finally(() => setBusy(false));
    } else if (tab === "workflows") {
      setBusy(true);
      api.workspace.workflows()
        .then(setWorkflows)
        .catch((err) => setError(errorMessage(err)))
        .finally(() => setBusy(false));
    } else if (tab === "design") {
      setBusy(true);
      api.workspace.designTokens()
        .then(setDesignTokens)
        .catch((err) => setError(errorMessage(err)))
        .finally(() => setBusy(false));
    } else if (tab === "mcp") {
      setBusy(true);
      Promise.all([api.mcp.presets(), api.mcp.list()])
        .then(([presets, connectors]) => {
          setMcpPresets(presets);
          setMcpConnectors(connectors);
        })
        .catch((err) => setError(errorMessage(err)))
        .finally(() => setBusy(false));
    } else if (tab === "ship") {
      setBusy(true);
      Promise.all([
        api.workspace.prHandoff({ sessionId: props.activeSessionId }),
        api.workspace.deployReadiness(),
        api.workspace.rules(),
      ])
        .then(([draft, readiness, loadedRules]) => {
          setPrDraft(draft);
          setDeploy(readiness);
          setRules(loadedRules);
        })
        .catch((err) => setError(errorMessage(err)))
        .finally(() => setBusy(false));
    }
  }, [props.open, tab, props.activeSessionId]);

  if (!props.open) return null;

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      props.onNotice(`Copied ${label}.`);
    } catch {
      props.onNotice("Could not access the clipboard.");
    }
  };

  const createWorktree = async () => {
    if (!newTaskName.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await api.worktrees.create(newTaskName.trim());
      setNewTaskName("");
      props.onNotice(`Created isolated branch ${created.branch}.`);
      setWorktrees(await api.worktrees.list());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const removeWorktree = async (worktreePath: string) => {
    setBusy(true);
    setError(null);
    try {
      await api.worktrees.remove(worktreePath, false);
      props.onNotice("Removed task worktree.");
      setWorktrees(await api.worktrees.list());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const runReplacePreview = async () => {
    if (!findText || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.workspace.replacePreview({
        query: findText,
        replacement: replaceText,
        matchCase,
        wholeWord,
      });
      setReplacePreview(result);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const importIssue = async () => {
    if (!issueRef.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const brief = await api.workspace.importIssue(issueRef.trim());
      setIssueBrief(brief);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const addQueueTask = async (prompt: string, title?: string, source = "manual", branch?: string | null) => {
    if (!prompt.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.queue.add({ prompt, title, source, branch });
      setQueueInput("");
      setQueueItems(await api.queue.list());
      props.onNotice("Added task to queue.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const applyMcpPreset = (preset: McpPreset) => {
    setMcpName(preset.name);
    setMcpTransport(preset.transport);
    setMcpUrl(preset.url);
    setMcpCommand(preset.command);
    setMcpArgs(preset.args.join(" "));
  };

  const addMcpConnector = async () => {
    if (!mcpName.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.mcp.add({
        name: mcpName.trim(),
        transport: mcpTransport,
        url: mcpTransport === "http" ? mcpUrl.trim() : undefined,
        command: mcpTransport === "stdio" ? mcpCommand.trim() : undefined,
        args: mcpTransport === "stdio" ? mcpArgs.trim() : undefined,
        token: mcpTransport === "http" && mcpToken.trim() ? mcpToken.trim() : undefined,
      });
      setMcpName("");
      setMcpUrl("");
      setMcpCommand("");
      setMcpArgs("");
      setMcpToken("");
      setMcpConnectors(await api.mcp.list());
      props.onNotice("MCP connector saved.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleMcpConnection = async (connector: McpConnector) => {
    setBusy(true);
    setError(null);
    try {
      const updated = connector.status === "connected"
        ? await api.mcp.disconnect(connector.id)
        : await api.mcp.connect(connector.id);
      setMcpConnectors(await api.mcp.list());
      if (updated?.status === "connected") props.onNotice(`Connected to ${updated.name} (${updated.tools.length} tools).`);
      if (updated?.status === "error" && updated.error) setError(updated.error);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const runMcpTool = async (connectorId: string, toolName: string) => {
    setBusy(true);
    setError(null);
    setMcpToolOutput(null);
    try {
      const parsed = mcpToolArgs.trim() ? JSON.parse(mcpToolArgs) : {};
      const result = await api.mcp.callTool(connectorId, toolName, parsed);
      setMcpToolOutput(result.output);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const reviewReplaceInEditor = () => {
    if (!replacePreview || !replacePreview.files.length) return;
    props.onOpenReplaceProposal({
      summary: `Replace "${replacePreview.query}" with "${replacePreview.replacement}" (${replacePreview.totalReplacements} matches in ${replacePreview.files.length} files)`,
      plan: [
        `Review all ${replacePreview.files.length} affected files in the diff viewer.`,
        "Accept only after verifying matches are intended.",
      ],
      files: replacePreview.files.map(({ fileName, content, before }) => ({ fileName, content, before })),
      model: "workspace-replace",
    });
    props.onClose();
  };

  return (
    <div className="overlay" onMouseDown={props.onClose}>
      <div className="hub-dialog" role="dialog" aria-label="Workspace hub" onMouseDown={(event) => event.stopPropagation()}>
        <div className="hub-head">
          <div className="hub-title">
            <Layers size={15} />
            <strong>Workspace Hub</strong>
            {props.rootName ? <span className="hub-root">{props.rootName}</span> : null}
          </div>
          <button type="button" className="icon-button" onClick={props.onClose} title="Close (Esc)">
            <X size={15} />
          </button>
        </div>

        <div className="hub-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "tasks"} className={`hub-tab${tab === "tasks" ? " is-active" : ""}`} onClick={() => setTab("tasks")}>
            <Layers size={13} /> Tasks
          </button>
          <button type="button" role="tab" aria-selected={tab === "queue"} className={`hub-tab${tab === "queue" ? " is-active" : ""}`} onClick={() => setTab("queue")}>
            <ListTodo size={13} /> Queue
          </button>
          <button type="button" role="tab" aria-selected={tab === "workflows"} className={`hub-tab${tab === "workflows" ? " is-active" : ""}`} onClick={() => setTab("workflows")}>
            <Workflow size={13} /> Workflows
          </button>
          <button type="button" role="tab" aria-selected={tab === "design"} className={`hub-tab${tab === "design" ? " is-active" : ""}`} onClick={() => setTab("design")}>
            <Palette size={13} /> Design
          </button>
          <button type="button" role="tab" aria-selected={tab === "mcp"} className={`hub-tab${tab === "mcp" ? " is-active" : ""}`} onClick={() => setTab("mcp")}>
            <Plug size={13} /> MCP
          </button>
          <button type="button" role="tab" aria-selected={tab === "worktrees"} className={`hub-tab${tab === "worktrees" ? " is-active" : ""}`} onClick={() => setTab("worktrees")}>
            <GitBranch size={13} /> Worktrees
          </button>
          <button type="button" role="tab" aria-selected={tab === "replace"} className={`hub-tab${tab === "replace" ? " is-active" : ""}`} onClick={() => setTab("replace")}>
            <Replace size={13} /> Replace
          </button>
          <button type="button" role="tab" aria-selected={tab === "ship"} className={`hub-tab${tab === "ship" ? " is-active" : ""}`} onClick={() => setTab("ship")}>
            <Rocket size={13} /> Ship & Rules
          </button>
        </div>

        <div className="hub-body">
          {error ? <div className="agent-error">{error}</div> : null}

          {tab === "tasks" ? (
            <div className="hub-section">
              <p className="hub-note">Tasks from this folder. Open a draft to review the request before running it again.</p>
              {busy ? <p className="hub-muted">Loading tasks…</p> : null}
              {!busy && sessions.length === 0 ? <p className="hub-muted">No task sessions recorded yet.</p> : null}
              {sessions.map((session) => {
                const artifact = artifacts[session.id];
                const latest = artifact?.verifications?.filter((item, index, rows) => rows.findIndex((row) => row.kind === item.kind) === index);
                const passed = latest?.filter((item) => item.status === "passed").length ?? 0;
                const failed = latest?.filter((item) => item.status !== "passed").length ?? 0;
                return (
                  <div className="hub-row" key={session.id}>
                    <div className="hub-row-main">
                      <span className="hub-row-title">{session.request.split("\n\nRead-only parallel research brief")[0]}</span>
                      {session.result?.summary && <span className="hub-row-meta">{session.result.summary}</span>}
                      <span className="hub-row-meta">
                        {artifact?.changes?.some((change) => change.status === "proposed") ? "proposed" : session.status} · {session.mode === "Agent" ? "Build" : "Plan"}{session.promptOnly ? " · Prompt only" : ""}
                        {artifact?.plan?.length ? ` · ${artifact.plan.filter((s) => s.status === "done").length}/${artifact.plan.length} steps` : ""}
                        {artifact?.changes?.length ? ` · ${artifact.changes.length} files` : ""}
                        {passed ? ` · ${passed} passed` : ""}
                        {failed ? ` · ${failed} not passed` : ""}
                      </span>
                    </div>
                    {session.status !== "running" ? (
                      <button type="button" className="chip-button" onClick={() => { props.onClose(); props.onResumeTask(session.request, session.mode, session.promptOnly); }}>
                        Open draft
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}

          {tab === "queue" ? (
            <div className="hub-section">
              <p className="hub-note">Import a public GitHub issue or save a task for this workspace.</p>
              <div className="hub-inline-form">
                <input
                  value={issueRef}
                  placeholder="GitHub issue URL or owner/repo#123"
                  onChange={(event) => setIssueRef(event.target.value)}
                  onKeyDown={(event) => { if (event.key === "Enter") void importIssue(); }}
                />
                <button type="button" className="ghost-button" disabled={busy || !issueRef.trim()} onClick={() => void importIssue()}>
                  Import issue
                </button>
              </div>
              {issueBrief ? (
                <div className="hub-block">
                  <div className="hub-block-head">
                    <strong>#{issueBrief.number} · {issueBrief.title}</strong>
                    <span className="hub-pill is-info">{issueBrief.state}</span>
                  </div>
                  <div className="hub-row-meta">Suggested branch: <code>{issueBrief.suggestedBranch}</code></div>
                  <div className="hub-block-actions">
                    <button type="button" className="primary-button" onClick={() => { props.onClose(); props.onResumeTask(issueBrief.prompt); }}>
                      <Play size={12} /> Open draft
                    </button>
                    <button type="button" className="chip-button" onClick={() => void addQueueTask(issueBrief.prompt, `#${issueBrief.number} ${issueBrief.title}`, "github-issue", issueBrief.suggestedBranch)}>
                      <Plus size={12} /> Add to queue
                    </button>
                  </div>
                </div>
              ) : null}
              <div className="hub-inline-form">
                <input
                  value={queueInput}
                  placeholder="Queue a new task…"
                  onChange={(event) => setQueueInput(event.target.value)}
                  onKeyDown={(event) => { if (event.key === "Enter") void addQueueTask(queueInput); }}
                />
                <button type="button" className="primary-button" disabled={busy || queueInput.trim().length < 4} onClick={() => void addQueueTask(queueInput)}>
                  <Plus size={13} /> Queue
                </button>
              </div>
              <p className="hub-note">Open a draft and send it to start. Only fully accepted changes count as completed. Partial edits return to the queue.</p>
              {queueItems.length === 0 ? <p className="hub-muted">Your task queue is empty.</p> : null}
              {queueItems.map((item) => (
                <div className="hub-row" key={item.id}>
                  <div className="hub-row-main">
                    <span className="hub-row-title">{item.title}</span>
                    <span className="hub-row-meta">{item.status} · {item.source}{item.branch ? ` · ${item.branch}` : ""}</span>
                  </div>
                  <button
                    type="button"
                    className="chip-button"
                    disabled={item.status === "running"}
                    onClick={() => {
                      props.onClose();
                      props.onResumeTask(item.prompt, "Agent", false, item.id);
                    }}
                  >
                    <Play size={11} /> {item.status === "queued" ? "Open draft" : "Retry draft"}
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    disabled={item.status === "running"}
                    title="Remove from queue"
                    onClick={() => void api.queue.remove(item.id).then(() => api.queue.list()).then(setQueueItems).catch(() => {})}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {tab === "workflows" ? (
            <div className="hub-section">
              <p className="hub-note">Reusable engineering playbooks. Add custom markdown files under <code>.anyway/workflows/*.md</code>.</p>
              {workflows.map((wf) => (
                <div className="hub-row" key={wf.id}>
                  <div className="hub-row-main">
                    <span className="hub-row-title"><code>{wf.command}</code> · {wf.name}</span>
                    <span className="hub-row-meta">{wf.category} · {wf.description}</span>
                  </div>
                  <button type="button" className="chip-button" onClick={() => { props.onClose(); props.onResumeTask(wf.prompt); }}>
                    Open draft
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {tab === "design" ? (
            <div className="hub-section">
              <p className="hub-note">Live CSS custom properties detected in your workspace. Passed automatically to the Designer specialist.</p>
              {designTokens ? (
                <>
                  <div className="hub-row-meta">
                    {designTokens.tokens.length} tokens in {designTokens.files.length} stylesheet{designTokens.files.length === 1 ? "" : "s"}
                    {designTokens.hasDarkTheme ? " · Dark theme detected" : ""}
                  </div>
                  <div className="token-grid">
                    {designTokens.colors.map((token) => (
                      <button
                        type="button"
                        key={token.name}
                        className="token-card"
                        title={`Copy var(${token.name}) from ${token.source}`}
                        onClick={() => void copyText(`var(${token.name})`, token.name)}
                      >
                        <span className="token-swatch" style={{ background: token.value }} />
                        <span className="token-name">{token.name}</span>
                        <span className="token-val">{token.value}</span>
                      </button>
                    ))}
                  </div>
                  {designTokens.colors.length === 0 ? <p className="hub-muted">No CSS color custom properties found yet.</p> : null}
                </>
              ) : (
                <p className="hub-muted">Scanning stylesheets…</p>
              )}
            </div>
          ) : null}

          {tab === "mcp" ? (
            <div className="hub-section">
              <p className="hub-note">Connect HTTPS remote or local stdio MCP servers. Bearer tokens are encrypted locally with Windows DPAPI and never sent to the renderer. Tools run only when you invoke them.</p>
              <div className="hub-targets">
                {mcpPresets.map((preset) => (
                  <button type="button" key={preset.id} className="chip-button" title={preset.note} onClick={() => applyMcpPreset(preset)}>
                    <Plus size={11} /> {preset.name}
                  </button>
                ))}
              </div>
              <div className="hub-form-grid">
                <input value={mcpName} placeholder="Connector name (e.g. Context7)" onChange={(event) => setMcpName(event.target.value)} />
                <select className="settings-select" value={mcpTransport} onChange={(event) => setMcpTransport(event.target.value as "http" | "stdio")}>
                  <option value="http">HTTP / HTTPS (remote or localhost)</option>
                  <option value="stdio">Stdio (local command)</option>
                </select>
              </div>
              {mcpTransport === "http" ? (
                <div className="hub-form-grid">
                  <input value={mcpUrl} placeholder="https://mcp.example.com/mcp" spellCheck={false} onChange={(event) => setMcpUrl(event.target.value)} />
                  <input type="password" value={mcpToken} placeholder="Optional bearer token (DPAPI encrypted)" autoComplete="off" onChange={(event) => setMcpToken(event.target.value)} />
                </div>
              ) : (
                <div className="hub-form-grid">
                  <input value={mcpCommand} placeholder="Command (e.g. npx)" spellCheck={false} onChange={(event) => setMcpCommand(event.target.value)} />
                  <input value={mcpArgs} placeholder="Args (e.g. -y @modelcontextprotocol/server-memory)" spellCheck={false} onChange={(event) => setMcpArgs(event.target.value)} />
                </div>
              )}
              <div className="hub-options">
                <button type="button" className="primary-button" disabled={busy || !mcpName.trim()} onClick={() => void addMcpConnector()}>
                  <Plus size={13} /> Save connector
                </button>
              </div>

              {mcpConnectors.length === 0 ? <p className="hub-muted">No MCP connectors saved yet.</p> : null}
              {mcpConnectors.map((connector) => (
                <div className="hub-block" key={connector.id}>
                  <div className="hub-block-head">
                    <strong>{connector.name}</strong>
                    <div className="hub-block-actions">
                      <span className={`hub-pill is-${connector.status === "connected" ? "pass" : connector.status === "error" ? "fail" : "info"}`}>{connector.status}</span>
                      <button type="button" className="chip-button" disabled={busy} onClick={() => void toggleMcpConnection(connector)}>
                        {connector.status === "connected" ? "Disconnect" : "Connect"}
                      </button>
                      <button type="button" className="icon-button" title="Remove connector" onClick={() => void api.mcp.remove(connector.id).then(() => api.mcp.list()).then(setMcpConnectors).catch(() => {})}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <div className="hub-row-meta">
                    {connector.transport === "http" ? connector.url : `${connector.command} ${connector.args.join(" ")}`}
                    {connector.hasToken ? " · token encrypted" : ""}
                  </div>
                  {connector.error ? <div className="audit-note">{connector.error}</div> : null}
                  {connector.tools.length > 0 ? (
                    <>
                      <div className="hub-inline-form">
                        <input value={mcpToolArgs} placeholder='Tool JSON args, e.g. {"query":"react"}' spellCheck={false} onChange={(event) => setMcpToolArgs(event.target.value)} />
                      </div>
                      <div className="hub-targets">
                        {connector.tools.map((tool) => (
                          <button type="button" key={tool.name} className="chip-button" title={tool.description || tool.name} disabled={busy} onClick={() => void runMcpTool(connector.id, tool.name)}>
                            <Play size={11} /> {tool.name}
                          </button>
                        ))}
                      </div>
                    </>
                  ) : null}
                </div>
              ))}
              {mcpToolOutput ? (
                <div className="hub-block">
                  <div className="hub-block-head">
                    <strong>Tool output</strong>
                    <button type="button" className="text-button" onClick={() => setMcpToolOutput(null)}>Clear</button>
                  </div>
                  <pre className="hub-code">{mcpToolOutput}</pre>
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === "worktrees" ? (
            <div className="hub-section">
              <p className="hub-note">Create isolated Git branches under <code>.anyway-worktrees/</code> so parallel tasks never touch your main working tree.</p>
              {worktrees?.isRepo ? (
                <>
                  <div className="hub-inline-form">
                    <input
                      value={newTaskName}
                      placeholder="Task name (e.g. add-auth-flow)"
                      onChange={(event) => setNewTaskName(event.target.value)}
                      onKeyDown={(event) => { if (event.key === "Enter") void createWorktree(); }}
                    />
                    <button type="button" className="primary-button" disabled={busy || !newTaskName.trim()} onClick={() => void createWorktree()}>
                      <Plus size={13} /> New worktree
                    </button>
                  </div>
                  {worktrees.worktrees.map((wt) => (
                    <div className="hub-row" key={wt.path}>
                      <div className="hub-row-main">
                        <span className="hub-row-title">{wt.branch || "(detached)"} {wt.isMain ? "· main" : ""}</span>
                        <span className="hub-row-meta">{wt.path} {wt.head ? `· ${wt.head}` : ""}</span>
                      </div>
                      <button type="button" className="chip-button" onClick={() => { props.onClose(); props.onOpenFolderAt(wt.path); }}>
                        Open
                      </button>
                      {wt.managed ? (
                        <button type="button" className="icon-button" title="Remove managed worktree" onClick={() => void removeWorktree(wt.path)}>
                          <Trash2 size={14} />
                        </button>
                      ) : null}
                    </div>
                  ))}
                </>
              ) : (
                <p className="hub-muted">Open a Git repository folder to manage isolated task worktrees.</p>
              )}
            </div>
          ) : null}

          {tab === "replace" ? (
            <div className="hub-section">
              <p className="hub-note">Preview literal replacements across the workspace without writing to disk. Review and accept changes through the standard diff view.</p>
              <div className="hub-form-grid">
                <input value={findText} placeholder="Find text…" onChange={(event) => setFindText(event.target.value)} />
                <input value={replaceText} placeholder="Replace with…" onChange={(event) => setReplaceText(event.target.value)} />
              </div>
              <div className="hub-options">
                <label><input type="checkbox" checked={matchCase} onChange={(event) => setMatchCase(event.target.checked)} /> Match case</label>
                <label><input type="checkbox" checked={wholeWord} onChange={(event) => setWholeWord(event.target.checked)} /> Whole word</label>
                <button type="button" className="primary-button" disabled={busy || !findText} onClick={() => void runReplacePreview()}>
                  Preview matches
                </button>
              </div>
              {replacePreview ? (
                <div className="hub-preview-box">
                  <div className="hub-preview-head">
                    <span>
                      {replacePreview.totalReplacements} replacement{replacePreview.totalReplacements === 1 ? "" : "s"} in {replacePreview.files.length} file{replacePreview.files.length === 1 ? "" : "s"}
                      {replacePreview.limited ? " (capped)" : ""}
                    </span>
                    {replacePreview.files.length > 0 ? (
                      <button type="button" className="primary-button" onClick={reviewReplaceInEditor}>
                        <Check size={13} /> Review diff
                      </button>
                    ) : null}
                  </div>
                  {replacePreview.files.map((file) => (
                    <div className="hub-row" key={file.fileName}>
                      <span className="hub-row-title">{file.relative}</span>
                      <span className="hub-row-meta">{file.replacements} match{file.replacements === 1 ? "" : "es"}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === "ship" ? (
            <div className="hub-section">
              {busy ? <p className="hub-muted">Inspecting repository, deploy readiness, and rules…</p> : null}
              {prDraft ? (
                <div className="hub-block">
                  <div className="hub-block-head">
                    <strong>Pull Request draft</strong>
                    <div className="hub-block-actions">
                      <button type="button" className="chip-button" onClick={() => void copyText(prDraft.body, "PR body")}><Copy size={12} /> Copy body</button>
                      <button type="button" className="chip-button" onClick={() => void copyText(prDraft.command, "gh command")}><Copy size={12} /> Copy CLI</button>
                    </div>
                  </div>
                  <p className="hub-muted">{prDraft.safetyNote}</p>
                  <pre className="hub-code">{prDraft.body}</pre>
                </div>
              ) : null}

              {deploy ? (
                <div className="hub-block">
                  <div className="hub-block-head">
                    <strong>Deploy readiness · {deploy.framework}</strong>
                    <span className={`hub-pill is-${deploy.ready ? "pass" : "fail"}`}>{deploy.ready ? "Ready" : "Needs attention"}</span>
                  </div>
                  {deploy.checks.map((check) => (
                    <div className="hub-row" key={check.id}>
                      <div className="hub-row-main">
                        <span className="hub-row-title">{check.label}</span>
                        <span className="hub-row-meta">{check.detail}</span>
                      </div>
                      <span className={`hub-pill is-${check.status}`}>{check.status}</span>
                    </div>
                  ))}
                  <div className="hub-targets">
                    {deploy.targets.map((target) => (
                      <button type="button" key={target.id} className="chip-button" onClick={() => void copyText(target.command, `${target.name} command`)}>
                        <Copy size={11} /> {target.name}: <code>{target.command}</code>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {rules ? (
                <div className="hub-block">
                  <div className="hub-block-head">
                    <strong>Project rules loaded into Agent</strong>
                    <span className="hub-row-meta">{rules.files.length} file{rules.files.length === 1 ? "" : "s"}</span>
                  </div>
                  {rules.files.length === 0 ? (
                    <p className="hub-muted">Add <code>AGENTS.md</code>, <code>.cursorrules</code>, or <code>.anyway/rules/*.md</code> to guide the agent.</p>
                  ) : (
                    rules.files.map((file) => (
                      <div className="hub-row" key={file.path}>
                        <span className="hub-row-title">{file.path}</span>
                        <span className="hub-row-meta">{file.size} bytes{file.truncated ? " (truncated)" : ""}</span>
                      </div>
                    ))
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
