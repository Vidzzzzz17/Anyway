import { useEffect, useState } from "react";
import { Check, Copy, GitBranch, Layers, Plus, Replace, Rocket, Trash2, X } from "lucide-react";
import {
  api,
  errorMessage,
  type AgentSession,
  type DeployReadiness,
  type PrHandoff,
  type ReplacePreviewResult,
  type ReviewedProposal,
  type TaskArtifact,
  type WorkspaceRules,
  type WorktreeList,
} from "../bridge";

type HubTab = "tasks" | "worktrees" | "replace" | "ship";

type Props = {
  open: boolean;
  rootName: string | null;
  activeSessionId: string | null;
  onClose: () => void;
  onResumeTask: (request: string) => void;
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
              <p className="hub-note">Local task sessions with persisted plan steps, change ledgers, and observed verification evidence.</p>
              {busy ? <p className="hub-muted">Loading tasks…</p> : null}
              {!busy && sessions.length === 0 ? <p className="hub-muted">No task sessions recorded yet.</p> : null}
              {sessions.map((session) => {
                const artifact = artifacts[session.id];
                const passed = artifact?.verifications?.filter((item) => item.status === "passed").length ?? 0;
                const failed = artifact?.verifications?.filter((item) => item.status === "failed").length ?? 0;
                return (
                  <div className="hub-row" key={session.id}>
                    <div className="hub-row-main">
                      <span className="hub-row-title">{session.request}</span>
                      <span className="hub-row-meta">
                        {session.status} · {session.mode}
                        {artifact?.plan?.length ? ` · ${artifact.plan.filter((s) => s.status === "done").length}/${artifact.plan.length} steps` : ""}
                        {artifact?.changes?.length ? ` · ${artifact.changes.length} files` : ""}
                        {passed ? ` · ${passed} passed` : ""}
                        {failed ? ` · ${failed} failed` : ""}
                      </span>
                    </div>
                    {session.status !== "running" ? (
                      <button type="button" className="chip-button" onClick={() => { props.onClose(); props.onResumeTask(session.request); }}>
                        Resume
                      </button>
                    ) : null}
                  </div>
                );
              })}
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
