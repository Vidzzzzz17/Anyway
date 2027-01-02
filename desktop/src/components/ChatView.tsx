import { DraftPreview } from "./DraftPreview";
import { requestPolicy } from "../../electron/services/request-policy.mjs";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronDown,
  FileDiff,
  FileText,
  Folder,
  History,
  Layers,
  Loader2,
  LockKeyhole,
  ListChecks,
  PanelsTopLeft,
  Bug,
  RotateCcw,
  Hammer,
  Monitor,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  api,
  type AgentSession,
  type ChangeLedgerItem,
  type ModelInfo,
  type ParallelResearch,
  type PlanStep,
  type PlanStepStatus,
  type ReviewedFile,
  type ReviewAudit,
  type ScaffoldBlueprint,
  type VerificationPlan,
  type VerificationRecord,
} from "../bridge";

type Phase = "idle" | "thinking" | "review" | "done";

type Props = {
  rootName: string | null;
  hasEditor: boolean;
  mode: "Agent" | "Plan";
  onMode: (mode: "Agent" | "Plan") => void;
  request: string;
  onRequest: (value: string) => void;
  phase: Phase;
  plan: string[] | null;
  planSteps: PlanStep[];
  onTogglePlanStep: (stepId: string, next: PlanStepStatus) => void;
  research: ParallelResearch | null;
  changeLedger: ChangeLedgerItem[];
  reviewAudit: ReviewAudit | null;
  verificationPlan: VerificationPlan | null;
  verifications: VerificationRecord[];
  onRunVerification: (kind: "suite") => void;
  blueprint: ScaffoldBlueprint | null;
  onApplyBlueprint: (blueprint: ScaffoldBlueprint) => void;
  onDismissBlueprint: () => void;
  summary: string | null;
  steps: string[];
  proposalFiles: ReviewedFile[];
  selectedFiles: ReviewedFile[];
  onToggleFile?: (path: string) => void;
  historyTurns: { request: string; result: string }[];
  queued: boolean;
  onQueue: () => Promise<void>;
  onDetachQueue: () => void;
  includeHistory: boolean;
  onHistory: (enabled: boolean) => void;
  privateMode: boolean;
  onPrivacy: (value: boolean) => void;
  canUndo: boolean;
  onUndo: () => void;
  resultText: string | null;
  errorText: string | null;
  contextFiles: string[];
  workspaceFiles: string[];
  root: string | null;
  extraContext: string[];
  onAddContext: (path: string) => void;
  onRemoveContext: (path: string) => void;
  activeFile: string | null;
  lastRequest: string | null;
  models: ModelInfo[];
  selectedModel: ModelInfo | null;
  ready: boolean;
  providerNote: string | null;
  onSelectModel: (model: ModelInfo) => void;
  onOpenSettings: () => void;
  onToggleSidebar: () => void;
  onOpenFolder: () => void;
  onOpenEditor: () => void;
  onOpenPreview: () => void;
  onOpenHub: () => void;
  onStartBuild: () => void;
  onSubmit: () => void;
  onCancel: () => void;
  onResumeTask: (request: string, mode?: "Plan" | "Agent", isolated?: boolean) => void;
  onOpenDiff: (fileName?: string) => void;
  onAccept: () => void;
  onDiscard: () => void;
};

function providerLabel(provider: string) {
  if (provider === "groq") return "Groq · Free";
  if (provider === "gemini") return "Google Gemini · Free";
  if (provider === "openrouter") return "OpenRouter · Free";
  if (provider === "gateway") return "Vercel AI Gateway";
  return "Ollama · local";
}

export function ChatView(props: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [adding, setAdding] = useState(false);
  const [modelMenu, setModelMenu] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historySessions, setHistorySessions] = useState<AgentSession[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const pickerInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!historyOpen) return;
    let current = true;
    setHistoryLoading(true);
    api.ai.sessions.list(20)
      .then((items) => { if (current) setHistorySessions(items); })
      .catch(() => { if (current) setHistorySessions([]); })
      .finally(() => { if (current) setHistoryLoading(false); });
    return () => { current = false; };
  }, [historyOpen]);

  useEffect(() => {
    if (!pickerOpen) return;
    setPickerQuery("");
    requestAnimationFrame(() => pickerInput.current?.focus());
  }, [pickerOpen]);

  const relative = (filePath: string) =>
    props.root && filePath.startsWith(props.root) ? filePath.slice(props.root.length + 1) : filePath;

  const pickerMatches = useMemo(() => {
    const needle = pickerQuery.trim().toLowerCase();
    const files = needle ? props.workspaceFiles.filter((file) => relative(file).toLowerCase().includes(needle)) : props.workspaceFiles;
    return files.slice(0, 80);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.workspaceFiles, props.root, pickerQuery]);

  const addContext = (filePath: string) => {
    props.onAddContext(filePath);
    setPickerOpen(false);
  };

  const busy = props.phase === "thinking";
  const policy = requestPolicy(props.request, props.mode, props.privateMode);
  const locked = busy || props.phase === "review";
  const local = !!policy.literal && !!props.root;
  const canSubmit = !!props.request.trim() && !adding && !locked && (props.ready || local);
  const draft = (mode: "Agent" | "Plan", text: string) => {
    props.onMode(mode);
    props.onRequest(text);
    requestAnimationFrame(() => inputRef.current?.focus());
  };
  const empty =
    props.phase === "idle" && !props.blueprint && !props.lastRequest && !props.resultText && !props.errorText && !props.plan;

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [props.phase, props.plan, props.resultText, props.errorText, props.lastRequest]);

  useEffect(() => {
    if (!props.activeFile || empty) return;
    inputRef.current?.focus();
  }, [props.activeFile, empty]);

  const groups = useMemo(() => {
    const byProvider = new Map<string, ModelInfo[]>();
    for (const model of props.models) {
      const list = byProvider.get(model.provider) ?? [];
      list.push(model);
      byProvider.set(model.provider, list);
    }
    return [...byProvider.entries()];
  }, [props.models]);

  const planIdea = () => {
    props.onMode("Plan");
    inputRef.current?.focus();
  };

  return (
    <div className={`chat-view${empty ? " is-home" : ""}`}>
      <div className="chat-topbar">
        <div className="chat-topbar-title">
          <Sparkles size={14} />
          <span>{props.phase === "review" ? "Review changes" : props.lastRequest ? "Task" : "New chat"}</span>
        </div>
        <div className="chat-top-actions">
          <div className="task-history-anchor">
            <button type="button" className="icon-button" title="Task history" onClick={() => setHistoryOpen((open) => !open)}>
              <History size={15} />
            </button>
            {historyOpen ? (
              <>
                <div className="menu-scrim" onClick={() => setHistoryOpen(false)} />
                <div className="model-menu task-history-menu" role="menu" aria-label="Recent tasks">
                  <div className="task-history-heading">This workspace</div>
                  {historyLoading ? <div className="task-history-empty">Loading task history…</div> : null}
                  {!historyLoading && historySessions.length === 0 ? <div className="task-history-empty">Your tasks will appear here.</div> : null}
                  {historySessions.map((session) => (
                    <div className="task-history-row" key={session.id}>
                      <div className="task-history-copy">
                        <span className="task-history-request" title={session.request}>{session.request}</span>
                        <span className="task-history-meta">{session.status} · {new Date(session.updatedAt).toLocaleString()}</span>
                      </div>
                      {session.status !== "running" ? (
                        <button type="button" className="text-button" onClick={() => { setHistoryOpen(false); props.onResumeTask(session.request, session.mode, session.promptOnly); }}>Open draft</button>
                      ) : null}
                    </div>
                  ))}
                </div>
              </>
            ) : null}
          </div>
          {props.rootName ? (
            <>
              <button type="button" className="chip-button" onClick={props.onOpenHub} title="Tasks, worktrees, replace preview, PR & deploy">
                <Layers size={12} /> Hub
              </button>
              <button type="button" className="chip-button" onClick={props.onOpenPreview}>
                <Monitor size={12} /> Preview
              </button>
            </>
          ) : null}
          {props.hasEditor ? (
            <button type="button" className="chip-button" onClick={props.onOpenEditor}>
              Editor <ArrowUpRight size={13} />
            </button>
          ) : null}
          <button type="button" className="icon-button" title="Settings (Ctrl+,)" onClick={props.onOpenSettings}>
            <Settings size={15} />
          </button>
          <button type="button" className="icon-button" title="Toggle sidebar (Ctrl+B)" onClick={props.onToggleSidebar}>
            <PanelLeft size={15} />
          </button>
        </div>
      </div>

      <div className="chat-scroll" ref={scroller}>
        {empty ? (
          <div className="chat-hero">
            <img src="./icon.png" alt="" className="chat-hero-logo" draggable={false} />
            <h1>{props.mode === "Plan" ? "What should we plan?" : "What are we building?"}</h1>
            <p>{props.rootName ? "Work in " : "Open a folder to build, or ask a question here."}
              {props.rootName && <strong title={props.root ?? ""}>{props.rootName}</strong>}
            </p>
          </div>
        ) : (
          <div className="chat-thread">
            {props.lastRequest ? (
              <div className="chat-msg is-user">
                <div className="chat-bubble">{props.lastRequest}</div>
                {props.contextFiles.length ? (
                  <div className="context-chips">
                    {props.contextFiles.map((file) => (
                      <span className="context-chip" key={file} title={file}>
                        {file.split(/[\\/]/).pop()}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {busy ? (
              <>
                <div className="chat-working">
                  <Loader2 size={15} className="spin" />
                  <span>{local ? "Preparing local changes…" :
                    (props.mode === "Plan" ? "Planning with " : "Working with ") + (props.selectedModel?.name ?? "the model")}</span>
                  <button type="button" className="text-button" onClick={props.onCancel}>Stop</button>
                </div>
                {props.steps.length ? (
                  <ul className="agent-steps">
                    {props.steps.map((step, index) => (
                      <li key={`${index}-${step}`}>{step}</li>
                    ))}
                  </ul>
                ) : null}
              </>
            ) : null}

            {props.errorText && (
              <div className="agent-error" role="alert">
                <span>{props.errorText}</span>
                {props.lastRequest && props.lastRequest !== props.request && !locked && <button type="button" className="chip-button"
                  onClick={() => props.onRequest(props.lastRequest!)} title="Restore the original request">Restore prompt</button>}
                {canSubmit && props.lastRequest === props.request && <button type="button" className="chip-button" onClick={props.onSubmit}>
                  <RotateCcw size={12} /> Retry
                </button>}
              </div>
            )}
            {!busy && props.steps.length > 0 && (
              <details className="task-trace" key={props.lastRequest}>
                <summary>Activity · {props.steps.length} events</summary>
                <ul className="agent-steps">{props.steps.map((step, i) => <li key={i}>{step}</li>)}</ul>
                {props.research && <div className="research-detail">
                  <strong>Project context</strong>
                  <span>{props.research.summary.files} indexed files · {props.research.summary.localImports} imports</span>
                  {props.research.relevantFiles.map((item, i) =>
                    <code key={i}>{item.path}:{item.line}</code>)}
                  {props.research.availableChecks.length > 0 &&
                    <span>Available checks · {props.research.availableChecks.join(", ")}</span>}
                  {props.research.limited && <span>Only part of the project was indexed.</span>}
                </div>}
              </details>
            )}

            {props.research && props.research.roles.length > 0 ? (
              <div className="research-strip" aria-label="Parallel research summary">
                <span className="research-strip-label">
                  {props.research.roles.filter((r) => r.status === "done").length}/{props.research.roles.length} checks · {props.research.totalMs}ms
                </span>
                {props.research.stack.length ? (
                  <span className="research-strip-meta">{props.research.stack.join(", ")}</span>
                ) : null}
                <span className="research-strip-roles">
                  {props.research.roles.map((role) => (
                    <span key={role.role} className={`research-role is-${role.status}`} title={role.error || `${role.label} (${role.durationMs}ms)`}>
                      {role.role}
                    </span>
                  ))}
                </span>
              </div>
            ) : null}

            {props.blueprint && props.mode === "Agent" && !policy.readOnly && !busy ? (
              <div className="agent-card">
                <div className="agent-card-head">
                  <Sparkles size={15} />
                  <span>Starter blueprint: {props.blueprint.title}</span>
                  <span className="agent-file-pill">{props.blueprint.stack}</span>
                </div>
                <p className="agent-summary">{props.blueprint.safetyNote}</p>
                <div className="agent-file-list">
                  {props.blueprint.files.map((file) => (
                    <div className="agent-file-row" key={file.relativePath}>
                      <FileText size={14} />
                      <span className="agent-file-name">{file.relativePath}</span>
                      <span className="agent-file-dir">{file.conflict ? "Exists — skipped" : file.reason}</span>
                    </div>
                  ))}
                </div>
                <div className="agent-card-actions">
                  <button
                    type="button"
                    className="primary-button"
                    disabled={props.blueprint.files.every((file) => file.conflict)}
                    onClick={() => props.onApplyBlueprint(props.blueprint!)}
                  >
                    <Check size={14} />
                    Review {props.blueprint.files.filter((file) => !file.conflict).length} file{props.blueprint.files.filter((file) => !file.conflict).length === 1 ? "" : "s"}
                  </button>
                  <button type="button" className="ghost-button" onClick={props.onDismissBlueprint}>Dismiss</button>
                </div>
              </div>
            ) : null}

            {props.phase === "review" && props.plan ? (
              <div className="agent-card">
                <div className="agent-card-head">
                  <FileDiff size={15} />
                  <span>Proposed changes</span>
                  {props.proposalFiles.length ? (
                    <span className="agent-file-pill">
                      {props.proposalFiles.length} file{props.proposalFiles.length === 1 ? "" : "s"}
                    </span>
                  ) : null}
                </div>
                {props.summary ? <p className="agent-summary">{props.summary}</p> : null}
                {props.proposalFiles.length ? (
                  <div className="agent-file-list">
                    {props.proposalFiles.map((file) => {
                      const rel = relative(file.fileName);
                      const name = rel.split(/[\\/]/).pop() ?? rel;
                      const dir = rel.slice(0, Math.max(0, rel.length - name.length)).replace(/[\\/]$/, "");
                      const ledger = props.changeLedger.find((item) => item.fileName === file.fileName);
                      return (
                        <div className="review-file" key={file.fileName}>
                        <div className="agent-file-row">
                          {props.onToggleFile && props.proposalFiles.length > 1 ? (
                            <input type="checkbox" aria-label={"Include " + rel}
                              checked={props.selectedFiles.includes(file)} onChange={() => props.onToggleFile?.(file.fileName)} />
                          ) : <FileText size={14} />}
                          <span className="agent-file-name">{name}</span>
                          {"missing" in file.before && <span className="new-file-tag">New</span>}
                          <span className="agent-file-dir">{dir}</span>
                          {ledger ? (
                            <span className="ledger-delta" aria-label={`${ledger.added} added, ${ledger.removed} removed`}>
                              <span className="delta-add">+{ledger.added}</span>
                              <span className="delta-del">-{ledger.removed}</span>
                            </span>
                          ) : null}
                          <button type="button" className="text-button" onClick={() => props.onOpenDiff(file.fileName)}>
                            Review
                          </button>
                        </div>
                        {"missing" in file.before && (
                          <pre className="new-file-sample">{file.content.slice(0, 420).split("\n").slice(0, 5).join("\n")}</pre>
                        )}
                        </div>
                      );
                    })}
                  </div>
                ) : null}
                <DraftPreview files={props.selectedFiles} />
                {props.selectedFiles.length < props.proposalFiles.length && (
                  <div className="selection-note">Only selected files will be applied. Unselected changes will be discarded. Check dependencies before accepting.</div>
                )}
                <ol className="agent-plan">
                  {(props.planSteps.length ? props.planSteps : props.plan.map((title, index) => ({ id: `step-${index + 1}`, title, role: "builder", status: "pending" as PlanStepStatus, files: [] }))).map((step, index) => {
                    const nextStatus: PlanStepStatus = step.status === "done" ? "pending" : step.status === "in_progress" ? "done" : "in_progress";
                    return (
                      <li key={step.id} className={`plan-step-row is-${step.status}`}>
                        <button
                          type="button"
                          className="plan-step-toggle"
                          onClick={() => props.onTogglePlanStep(step.id, nextStatus)}
                          title={`Mark step ${nextStatus}`}
                        >
                          {step.status === "done" ? <Check size={11} /> : index + 1}
                        </button>
                        <span className="plan-step-title">{step.title}</span>
                        <span className="plan-step-role">{step.role}</span>
                      </li>
                    );
                  })}
                </ol>
                {props.reviewAudit ? (
                  <div className={`audit-strip is-${props.reviewAudit.passed ? "pass" : "fail"}`} aria-label="Static safety audit">
                    <div className="audit-strip-head">
                      <strong>Static safety audit</strong>
                      <span>{props.reviewAudit.summary}</span>
                    </div>
                    {props.reviewAudit.touchedTests > 0 ? (
                      <div className="audit-note">Touches {props.reviewAudit.touchedTests} test file{props.reviewAudit.touchedTests === 1 ? "" : "s"} — confirm assertions are not weakened.</div>
                    ) : null}
                    {props.reviewAudit.findings.slice(0, 5).map((finding, index) => (
                      <div className="audit-finding" key={`${finding.ruleId}-${index}`}>
                        <span className={`hub-pill is-${finding.severity === "high" ? "fail" : finding.severity === "medium" ? "warn" : "info"}`}>{finding.severity}</span>
                        <span>{finding.label}</span>
                        <span className="audit-loc">{finding.file}:{finding.line}</span>
                      </div>
                    ))}
                  </div>
                ) : null}
                {props.verificationPlan && props.verificationPlan.checks.length > 0 ? (
                  <div className="verify-strip">
                    <span className="verify-strip-label">Suggested checks</span>
                    <div className="verify-strip-actions" title="Available after you accept changes">
                      {props.verificationPlan.checks.map((check) => <span className="composer-chip" key={check.id}>{check.label}</span>)}
                    </div>
                  </div>
                ) : null}
                <div className="agent-card-actions">
                  <button type="button" className="primary-button" disabled={!props.selectedFiles.length} onClick={props.onAccept}>
                    <Check size={14} />
                    {props.selectedFiles.length !== props.proposalFiles.length ? `Accept selected (${props.selectedFiles.length})` :
                      props.proposalFiles.length > 1 ? `Accept all (${props.proposalFiles.length})` : "Accept"}
                  </button>
                  <button type="button" className="ghost-button" onClick={() => props.onOpenDiff(props.proposalFiles[0]?.fileName)}>
                    Review diff
                  </button>
                  <button type="button" className="ghost-button danger" onClick={props.onDiscard}>
                    <Trash2 size={14} />
                    Discard
                  </button>
                </div>
              </div>
            ) : null}

            {props.verifications.length > 0 ? (
              <div className="verify-evidence" aria-label="Observed verification evidence">
                <div className="verify-evidence-head">Observed verification</div>
                {props.verifications.filter((item, index, rows) => rows.findIndex((row) => row.kind === item.kind) === index).map((record) => (
                  <div key={record.id} className={`verify-evidence-row is-${record.status}`}>
                    <span className="verify-kind">{record.kind}</span>
                    <span className="verify-status">{record.status}{record.exitCode !== null ? ` (${record.exitCode})` : ""}</span>
                    <span className="verify-summary" title={record.outputTail}>{record.outputTail?.split("\n").filter(Boolean).at(-1) || record.summary}</span>
                  </div>
                ))}
              </div>
            ) : null}

            {props.phase === "done" && props.resultText ? (
              <div className="agent-result">
                <Check size={15} />
                <span>{props.resultText}</span>
                {props.canUndo && props.changeLedger.some((item) => item.status === "accepted" && /\.html?$|\.[jt]sx$|\.css$/i.test(item.fileName)) &&
                  <button type="button" className="chip-button" onClick={props.onOpenPreview}><Monitor size={12} /> Preview</button>}
                {props.canUndo && props.verificationPlan?.checks.some((check) => check.kind !== "preview") && (
                  <button type="button" className="chip-button" onClick={() => props.onRunVerification("suite")}>
                    <ListChecks size={12} /> Verify changes
                  </button>
                )}
                {props.canUndo ? (
                  <button type="button" className="text-button agent-undo" onClick={props.onUndo}>
                    Undo
                  </button>
                ) : null}
              </div>
            ) : null}

            {props.phase === "done" && !props.resultText && props.plan ? (
              <div className="agent-card">
                <div className="agent-card-head">
                  <FileDiff size={15} />
                  <span>{props.plan.length ? "Plan" : "Answer"}</span>
                </div>
                {props.summary ? <p className="agent-summary">{props.summary}</p> : null}
                <ol className="agent-plan">
                  {props.plan.map((step, index) => (
                    <li key={index}>
                      <span className="step-index">{index + 1}</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
                {props.root && props.plan.length > 0 && !props.privateMode && props.lastRequest &&
                  !requestPolicy(props.lastRequest, "Agent").readOnly && (
                  <div className="agent-card-actions">
                    <button type="button" className="primary-button" onClick={() =>
                      draft("Agent", "Implement this plan for review.\n" + props.lastRequest + "\n\n" +
                        props.plan!.map((step, i) => (i + 1) + ". " + step).join("\n"))}>
                      <Hammer size={14} /> Use plan in Build
                    </button>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        )}
      </div>

      <div className="composer-area">
        {!locked && props.root && (props.queued || (!policy.readOnly && props.request.trim().length >= 4)) && (
          <div className="turn-memory">
            {props.queued ? <>
              <span>{policy.readOnly ? "Plan leaves this task queued" : "Queued task · Send to start"}</span>
              <button type="button" className="text-button" onClick={props.onDetachQueue}>Detach draft</button>
            </> : (
              <button type="button" className="text-button" disabled={adding}
                onClick={async () => { setAdding(true); try { await props.onQueue(); } finally { setAdding(false); } }}>
                <ListChecks size={12} /> {adding ? "Adding…" : "Add to queue"}
              </button>
            )}
          </div>
        )}
        {!locked && !policy.isolated && !local && props.historyTurns.length > 0 && (
          <div className="turn-memory">
            <label><input type="checkbox" checked={props.includeHistory} onChange={(e) => props.onHistory(e.target.checked)} />
              Include {props.historyTurns.length === 1 ? "last turn" : props.historyTurns.length + " turns"} in follow-up
            </label>
            <details><summary>View context</summary>
              <div>{props.historyTurns.map((turn, i) => <section key={i}><strong>{turn.request}</strong><p>{turn.result}</p></section>)}</div>
            </details>
          </div>
        )}
        {props.rootName && !policy.isolated && !local && (props.activeFile || props.extraContext.length > 0) ? (
          <div className="composer-context">
            <span className="composer-chip">
              <Folder size={12} />
              {props.rootName}
            </span>
            {props.activeFile ? (
              <span className="composer-chip" title={props.activeFile}>
                <FileDiff size={12} />
                {props.activeFile.split(/[\\/]/).pop()}
              </span>
            ) : null}
            {props.extraContext.map((file) => (
              <span className="composer-chip" key={file} title={file}>
                <FileText size={12} />
                {file.split(/[\\/]/).pop()}
                <button type="button" className="composer-chip-remove" onClick={() => props.onRemoveContext(file)} title="Remove from context">
                  <X size={10} />
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <div className="composer-card">
          <textarea
            ref={inputRef}
            className="composer-input"
            rows={empty ? 3 : 2}
            readOnly={busy}
            value={props.request}
            aria-label="Task instructions"
            maxLength={16000}
            placeholder={policy.isolated ? "Ask without sharing workspace files…" : props.mode === "Plan" ? "Ask a question or outline an implementation…" : "Describe a change or use @ to attach a file…"}
            onChange={(event) => props.onRequest(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "@" && !policy.isolated && props.workspaceFiles.length) {
                event.preventDefault();
                setPickerOpen(true);
                return;
              }
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                if (canSubmit) props.onSubmit();
              }
              if (event.key === "Tab" && event.shiftKey && empty && !locked) {
                event.preventDefault();
                planIdea();
              }
            }}
          />
          <div className="composer-footer">
            <button
              type="button"
              className="composer-plus"
              title="Add file context (@)"
              onClick={() => setPickerOpen(true)}
              disabled={!props.workspaceFiles.length || policy.isolated}
            >
              <Plus size={15} />
            </button>
            <div className="mode-switch" role="group" aria-label="Task mode">
              {(["Agent", "Plan"] as const).map((mode) => (
                <button type="button" key={mode} disabled={locked || (mode === "Agent" && policy.isolated)}
                  aria-pressed={mode === (policy.readOnly ? "Plan" : "Agent")}
                  onClick={() => props.onMode(mode)}>
                  {mode === "Agent" ? <Hammer size={13} /> : <ListChecks size={13} />}
                  {mode === "Agent" ? "Build" : "Plan"}
                </button>
              ))}
            </div>
            {props.root && <button type="button" className="privacy-toggle" aria-pressed={policy.isolated}
              title={policy.isolated ? "Only your prompt goes to the model. File tools are disabled." : "Exclude all workspace context and file tools"}
              disabled={locked || (policy.isolated && !props.privateMode)}
              onClick={() => props.onPrivacy(!props.privateMode)}>
              <LockKeyhole size={13} /><span>{policy.isolated ? "Prompt only" : "Workspace"}</span>
            </button>}
            <div className="composer-selects">
              {local ? <span className="local-label">Local · No model</span> : <div className="model-select">
                <button
                  type="button"
                  className={`model-pill${modelMenu ? " is-open" : ""}`}
                  disabled={busy}
                  onClick={() => setModelMenu((open) => !open)}
                >
                  <span className="model-dot" data-provider={props.selectedModel?.provider ?? "ollama"} />
                  <span className="model-name">{props.selectedModel?.name ?? "Choose model"}</span>
                  {props.selectedModel?.free ? <span className="free-badge">Free</span> : null}
                  <ChevronDown size={13} />
                </button>
                {modelMenu ? (
                  <>
                    <div className="menu-scrim" onClick={() => setModelMenu(false)} />
                    <div className="model-menu" role="menu">
                      {groups.map(([provider, models]) => (
                        <div className="model-group" key={provider}>
                          <div className="model-group-title">{providerLabel(provider)}</div>
                          {models.map((model) => (
                            <button
                              type="button"
                              key={model.id}
                              className={`model-row${model.id === props.selectedModel?.id ? " is-active" : ""}`}
                              onClick={() => {
                                props.onSelectModel(model);
                                setModelMenu(false);
                              }}
                            >
                              <span className="model-dot" data-provider={model.provider} />
                              <span className="model-row-main">
                                <span className="model-row-name">{model.name}</span>
                                <span className="model-row-note">{model.note}</span>
                              </span>
                              {model.free ? <span className="free-badge">Free</span> : null}
                              {model.id === props.selectedModel?.id ? <Check size={13} /> : null}
                            </button>
                          ))}
                        </div>
                      ))}
                      <button
                        type="button"
                        className="model-manage"
                        onClick={() => {
                          setModelMenu(false);
                          props.onOpenSettings();
                        }}
                      >
                        Manage models & keys…
                      </button>
                    </div>
                  </>
                ) : null}
              </div>}
            </div>
            <button
              type="button"
              className="composer-send"
              disabled={!canSubmit}
              onClick={props.onSubmit}
              title={canSubmit ? "Send (Enter)" : locked ? "Finish the current task first" : "Enter a request and select an available model"}
            >
              {busy ? <Loader2 size={15} className="spin" /> : <ArrowUp size={15} />}
            </button>
          </div>
        </div>

        {empty ? (
          <div className="composer-below">
            {props.rootName && !policy.isolated && !props.request.trim() && (
              <button type="button" className="plan-chip" onClick={props.onStartBuild}>
                <PanelsTopLeft size={14} /> Build an app
              </button>
            )}
            <button type="button" className="plan-chip" onClick={planIdea}>
              <ListChecks size={14} /> Plan an idea <kbd>Shift+Tab</kbd>
            </button>
            {props.rootName && !policy.isolated && !props.request.trim() && (
              <button type="button" className="plan-chip" onClick={() => draft("Plan",
                "Trace this bug to its cause. Identify affected files and suggest a regression test.\n\nObserved behavior: ")}>
                <Bug size={14} /> Trace a bug
              </button>
            )}
            {!props.rootName ? (
              <button type="button" className="context-pick" onClick={props.onOpenFolder}>
                <Monitor size={12} />
                This PC
              </button>
            ) : null}
          </div>
        ) : null}

        {!props.ready && !local && props.providerNote ? (
          <button type="button" className="composer-warning" onClick={props.onOpenSettings}>
            {props.providerNote} <span>Open settings</span>
          </button>
        ) : null}

      </div>

      {pickerOpen ? (
        <div className="overlay" onMouseDown={() => setPickerOpen(false)}>
          <div className="quickopen" onMouseDown={(event) => event.stopPropagation()}>
            <div className="quick-input">
              <Search size={15} />
              <input
                ref={pickerInput}
                value={pickerQuery}
                placeholder="Add a file to the agent context"
                spellCheck={false}
                onChange={(event) => setPickerQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setPickerOpen(false);
                  if (event.key === "Enter" && pickerMatches[0]) addContext(pickerMatches[0]);
                }}
              />
              <kbd>Esc</kbd>
            </div>
            <div className="quick-list">
              {pickerMatches.length === 0 ? (
                <div className="quick-empty">No matching files.</div>
              ) : (
                pickerMatches.map((file) => {
                  const rel = relative(file);
                  const name = rel.split(/[\\/]/).pop() ?? rel;
                  const dir = rel.slice(0, Math.max(0, rel.length - name.length)).replace(/[\\/]$/, "");
                  return (
                    <button type="button" key={file} className="quick-row" onClick={() => addContext(file)}>
                      <FileText size={14} />
                      <span className="quick-name">{name}</span>
                      {dir ? <span className="quick-dir">{dir}</span> : null}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : null}

      <div className="chat-footnote">
        {policy.isolated ? "Prompt only · No workspace files or file tools" :
          local ? "Prepared locally · Nothing is written until you accept" :
          policy.readOnly ? "Plan can inspect workspace files. It cannot propose writes." :
          "Build can inspect workspace files. You review every change before it’s written."}
      </div>
    </div>
  );
}
