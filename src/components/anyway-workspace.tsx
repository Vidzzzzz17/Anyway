import { WorkspaceAccount } from "./github-account";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import * as Dialog from "@radix-ui/react-dialog";
import { diffLines } from "diff";
import {
  ArrowLeft,
  ArrowUp,
  AtSign,
  Bell,
  Bot,
  Settings,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  FileCode2,
  Files,
  FolderOpen,
  GitBranch,
  Import,
  Infinity as InfinityIcon,
  MessageSquare,
  PanelLeft,
  PanelRight,
  Plus,
  Search,
  Terminal,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { sampleFiles, themeProposal, type WorkspaceFile } from "@/lib/workspace-files";
import { decodeWorkspaceBackup, encodeWorkspaceBackup, exportWorkspaceZip, MAX_BACKUP_BYTES } from "@/lib/workspace-transfer";
import { generateCodeProposal } from "@/lib/code-proposal.functions";
import "./workspace.css";

function IconButton({
  label,
  children,
  onClick,
}: {
  label: string;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="ws-icon"
      title={label}
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AnywayWorkspace() {
  const [project, setProject] = useState("");
  const [files, setFiles] = useState<WorkspaceFile[]>(sampleFiles);
  const [tabs, setTabs] = useState<string[]>([]);
  const [active, setActive] = useState("");
  const [sidebar, setSidebar] = useState(true);
  const [agent, setAgent] = useState(true);
  const [view, setView] = useState("files");
  const [search, setSearch] = useState("");
  const [quickOpen, setQuickOpen] = useState(false);
  const [terminal, setTerminal] = useState(false);
  const [output, setOutput] = useState("Browser workspace — no local shell connected.\n");
  const [command, setCommand] = useState("");
  const [notice, setNotice] = useState("");
  const [prompt, setPrompt] = useState("");
  const [request, setRequest] = useState("");
  const [mode, setMode] = useState<"Agent" | "Plan">("Agent");
  const [phase, setPhase] = useState<"idle" | "generating" | "review" | "done" | "error">("idle");
  const [planText, setPlanText] = useState("");
  const [editSummary, setEditSummary] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [proposal, setProposal] = useState<{ name: string; before: string; after: string } | null>(
    null,
  );
  const [history, setHistory] = useState<string[]>([]);
  const [result, setResult] = useState("");
  const upload = useRef<HTMLInputElement>(null);
  const backupUpload = useRef<HTMLInputElement>(null);
  const [pendingBackup, setPendingBackup] = useState<WorkspaceFile[] | null>(null);
  const [demoOpen, setDemoOpen] = useState(false);
  const activeRequest = useRef(0);
  const gutter = useRef<HTMLDivElement>(null);
  const current = files.find((f) => f.name === active);
  const changed = files.filter((f) => f.content !== f.saved);
  const reviewing = proposal?.name === active;

  function openFile(name: string) {
    setActive(name);
    setTabs((t) => (t.includes(name) ? t : [...t, name]));
    setQuickOpen(false);
  }
  function enter() {
    setProject("anyway-demo");
    setTabs(["index.html"]);
    setActive("index.html");
  }
  function resetProposal() {
    activeRequest.current++;
    setMode("Agent");
    setPrompt("");
    setRequest("");
    setPhase("idle");
    setPlanText("");
    setEditSummary("");
    setErrorMessage("");
    setProposal(null);
    setResult("");
  }
  function newAgent() {
    if (!project) enter();
    setAgent(true);
    resetProposal();
  }
  function closeProject() {
    resetProposal();
    setProject("");
  }
  function exportFile() {
    if (!current) {
      setNotice("Open a file to export.");
      return;
    }
    downloadBlob(new Blob([current.content], { type: "text/plain" }), current.name);
  }
  function exportWorkspace(kind: "backup" | "source") {
    if (!project) {
      setNotice("Open a project to export it.");
      return;
    }
    try {
      if (kind === "backup") {
        downloadBlob(new Blob([encodeWorkspaceBackup(files)], { type: "application/json" }), "anyway-workspace.json");
      } else {
        downloadBlob(new Blob([exportWorkspaceZip(files)], { type: "application/zip" }), "anyway-source.zip");
      }
      setNotice(kind === "backup" ? "Workspace backup downloaded." : "Source ZIP downloaded.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Export could not be created.");
    }
  }
  async function selectBackup(file: File | undefined) {
    if (!file) return;
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error("A backup must be under 8 MB.");
      setPendingBackup(decodeWorkspaceBackup(await file.text()));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Backup could not be opened.");
    }
  }
  function restoreWorkspace() {
    const first = pendingBackup?.[0];
    if (!pendingBackup || !first) return;
    resetProposal();
    setHistory([]);
    setFiles(pendingBackup);
    setTabs([first.name]);
    setActive(first.name);
    setProject("local-workspace");
    setAgent(false);
    setSidebar(true);
    setView("files");
    setPendingBackup(null);
    setNotice("Workspace backup restored in this tab.");
  }
  function startDemo() {
    const original = sampleFiles.find((file) => file.name === "styles.css");
    const css = files.find((file) => file.name === original?.name);
    if (!css || css.content !== original?.content || (project && project !== "anyway-demo") ||
        changed.some((file) => file.name === "styles.css")) {
      setNotice("The guided demo needs the unchanged sample stylesheet. It won't replace your edits.");
      return;
    }
    setDemoOpen(true);
  }
  function makeDemoProposal(system: boolean) {
    const original = sampleFiles.find((file) => file.name === "styles.css");
    const target = files.find((file) => file.name === original?.name);
    if (!target || target.content !== original?.content || (project && project !== "anyway-demo")) return;
    resetProposal();
    setDemoOpen(false);
    setProject("anyway-demo");
    openFile(target.name);
    setAgent(true);
    setSidebar(false);
    setRequest("Guided demo · dark theme");
    setPlanText(system ? "Use the system color preference.\nReview the stylesheet diff before applying."
      : "Use the sample page's theme button.\nReview the stylesheet diff before applying.");
    setEditSummary("Built-in demo. No model was called and no files were uploaded.");
    setProposal({ name: target.name, before: target.content, after: themeProposal(target.content, system) });
    setPhase("review");
  }

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key.toLowerCase() === "p") {
        e.preventDefault();
        if (project) {
          setSearch("");
          setQuickOpen(true);
        }
      }
      if (e.key.toLowerCase() === "j") {
        e.preventDefault();
        setTerminal((t) => !t);
      }
      if (e.shiftKey && e.key.toLowerCase() === "l") {
        e.preventDefault();
        newAgent();
      }
      if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        exportFile();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  async function submit() {
    const requestText = prompt.trim();
    if (requestText.length < 8 || proposal || phase === "generating") return;
    if (!current) {
      setNotice("Open a file before asking for a code change.");
      return;
    }
    if (current.content.length > 12000) {
      setNotice(
        "The active file is too large for a proposal. Choose a file under 12,000 characters.",
      );
      return;
    }

    const contextFiles = [
      current,
      ...files.filter((file) => file.name !== current.name).slice(0, 5),
    ];
    const modelFiles = contextFiles.map((file) => ({
      name: file.name,
      content: file.name === current.name ? file.content : file.content.slice(0, 4000),
    }));
    const requestId = ++activeRequest.current;
    setRequest(requestText);
    setHistory((h) => [requestText, ...h]);
    setPrompt("");
    setPlanText("");
    setEditSummary("");
    setErrorMessage("");
    setResult("");
    setPhase("generating");

    try {
      const generated = await generateCodeProposal({
        data: { request: requestText, mode, activeFile: current.name, files: modelFiles },
      });
      if (requestId !== activeRequest.current) return;
      setPlanText(generated.plan.join("\n"));
      setEditSummary(generated.summary);
      if (mode === "Plan") {
        setResult("Plan ready. No files were changed.");
        setPhase("done");
        return;
      }
      setProposal({ name: current.name, before: current.content, after: generated.content });
      setSidebar(false);
      setPhase("review");
    } catch (error) {
      if (requestId !== activeRequest.current) return;
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "The AI Gateway could not be reached in this preview. Your files are unchanged.",
      );
      setPhase("error");
    }
  }
  function resolve(accept: boolean) {
    if (!proposal) return;
    if (accept && files.find((file) => file.name === proposal.name)?.content !== proposal.before) {
      setProposal(null);
      setPhase("error");
      setErrorMessage("The source changed after this proposal. Nothing was applied.");
      return;
    }
    if (accept)
      setFiles((fs) =>
        fs.map((f) => (f.name === proposal.name ? { ...f, content: proposal.after } : f)),
      );
    setResult(
      accept
        ? `Changes accepted. Export ${proposal.name} to keep your work.`
        : "Changes rejected. Your original file is unchanged.",
    );
    setProposal(null);
    setPhase("done");
    if (window.matchMedia?.("(max-width: 700px)").matches) setAgent(false);
  }
  const menuActions: Record<string, { label: string; action: () => void }[]> = {
    File: [
      { label: "Open sample project", action: enter },
      { label: "Import files…", action: () => upload.current?.click() },
      { label: "Export current file", action: exportFile },
      { label: "Download source ZIP", action: () => exportWorkspace("source") },
      { label: "Download workspace backup", action: () => exportWorkspace("backup") },
      { label: "Restore workspace backup…", action: () => backupUpload.current?.click() },
      { label: "Try guided demo", action: startDemo },
      { label: "Close project", action: closeProject },
    ],
    View: [
      { label: "Toggle sidebar", action: () => setSidebar((s) => !s) },
      { label: "Toggle terminal", action: () => setTerminal((s) => !s) },
      { label: "Toggle agent panel", action: () => setAgent((s) => !s) },
    ],
    Go: [
      {
        label: "Go to file…",
        action: () => {
          setSearch("");
          setQuickOpen(true);
        },
      },
    ],
    Terminal: [{ label: "Open browser console", action: () => setTerminal(true) }],
    Help: [
      {
        label: "About Anyway",
        action: () => setNotice("Anyway · made by Substrate · browser workspace in development"),
      },
    ],
  };
  return (
    <div className="workspace">
      <input
        hidden
        ref={upload}
        type="file"
        multiple
        accept=".js,.ts,.tsx,.jsx,.html,.css,.json,.md,.txt,.py,.rs,.go,.yml,.yaml"
        onChange={async (e) => {
          const selected = Array.from(e.target.files ?? []);
          if (!selected.length) return;
          if (selected.some((f) => f.size > 1024 * 1024)) {
            setNotice("Choose text files smaller than 1 MB each.");
            return;
          }
          const imported = await Promise.all(
            selected.map(async (f) => {
              const content = await f.text();
              return { name: f.name, content, saved: content };
            }),
          );
          setFiles((fs) => [
            ...fs.filter((f) => !imported.some((i) => i.name === f.name)),
            ...imported,
          ]);
          setProject("local-workspace");
          openFile(imported[0]?.name ?? "");
          e.target.value = "";
        }}
      />
      <input
        hidden ref={backupUpload} type="file" accept=".json,application/json" aria-label="Workspace backup file"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          void selectBackup(file);
        }}
      />
      <header className="ws-top">
        <Link to="/" title="Back to website" aria-label="Anyway home" className="ws-logo">
          <img src="/images/anyway-mark.png" alt="" width={20} height={20} />
        </Link>
        {Object.entries(menuActions).map(([name, actions]) => (
          <Dropdown.Root key={name}>
            <Dropdown.Trigger asChild>
              <Button
                variant="ghost"
                className={`ws-menu-trigger ${["Go", "Terminal", "Help"].includes(name) ? "ws-desktop-menu" : ""}`}
              >
                {name}
              </Button>
            </Dropdown.Trigger>
            <Dropdown.Portal>
              <Dropdown.Content className="ws-menu" align="start" sideOffset={4}>
                {actions.map((a) => (
                  <Dropdown.Item key={a.label} className="ws-menu-item" onSelect={a.action}>
                    {a.label}
                  </Dropdown.Item>
                ))}
              </Dropdown.Content>
            </Dropdown.Portal>
          </Dropdown.Root>
        ))}
        <IconButton label="Toggle sidebar" onClick={() => setSidebar((s) => !s)}>
          <PanelLeft />
        </IconButton>
        <button
          type="button"
          className="ws-top-title ws-command"
          disabled={!project}
          onClick={() => {
            setSearch("");
            setQuickOpen(true);
          }}
        >
          <Search aria-hidden="true" />
          <span>{project ? project : "Anyway"}</span>
          {project && <kbd>Ctrl P</kbd>}
        </button>
        <small>Preview</small>
        <WorkspaceAccount projectOpen={Boolean(project)} />
        <IconButton label="New agent" onClick={newAgent}>
          <Plus />
        </IconButton>
        <IconButton label="Toggle agent panel" onClick={() => setAgent((a) => !a)}>
          <PanelRight />
        </IconButton>
        <IconButton label="Close project" onClick={closeProject}>
          <X />
        </IconButton>
      </header>
      {!project ? (
        <main className="ws-welcome">
          <div className="ws-welcome-inner">
            <img
              className="ws-welcome-logo"
              src="/images/anyway-mark.png"
              alt=""
              width={56}
              height={56}
            />
            <h1 className="ws-welcome-title">What should we build?</h1>
            <form
              className="ws-composer ws-home-composer"
              onSubmit={(e) => {
                e.preventDefault();
                if (!prompt.trim()) return;
                enter();
                setAgent(true);
                setNotice("Prompt ready in the agent panel. Press Enter to run it.");
              }}
            >
              <textarea
                aria-label="Describe a task"
                placeholder="Describe a task, e.g. add a dark theme toggle"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    e.keyCode !== 229
                  ) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              <div className="ws-composer-bottom">
                <span className="ws-pill">
                  <FolderOpen aria-hidden="true" /> anyway-demo
                </span>
                <span className="ws-pill">
                  <GitBranch aria-hidden="true" /> main
                </span>
                <Button
                  className="ws-send"
                  type="submit"
                  title="Start task"
                  aria-label="Start task"
                  disabled={!prompt.trim()}
                >
                  <ArrowUp />
                </Button>
              </div>
            </form>
            <div className="ws-start-grid">
              <Button variant="ghost" onClick={() => upload.current?.click()}>
                <FolderOpen />
                Open project files
              </Button>
              <Button variant="ghost" onClick={enter}>
                <Import />
                Open sample project
              </Button>
              <Button
                variant="ghost"
                onClick={() => backupUpload.current?.click()}
              >
                <Import />
                Restore workspace backup
              </Button>
              <Button variant="ghost" className="ws-dark" onClick={startDemo}>
                <Bot />
                Try guided demo
              </Button>
            </div>
            <div className="ws-recent">
              <div className="ws-recent-tabs" role="presentation">
                <span className="on">Tasks</span>
                <span>Archive</span>
              </div>
              <Button variant="ghost" onClick={enter}>
                <span className="ws-task-title">
                  <span className="ws-task-dot" aria-hidden="true" />
                  Open the theme toggle sample
                </span>
                <span>anyway-demo · 5 files</span>
              </Button>
              {history.map((h, i) => (
                <Button
                  key={i}
                  variant="ghost"
                  onClick={() => {
                    enter();
                    setPrompt(h);
                  }}
                >
                  <span className="ws-task-title">{h.slice(0, 60)}</span>
                  <span>anyway-demo</span>
                </Button>
              ))}
            </div>
            <Link className="ws-welcome-bottom" to="/">
              Back to Anyway <ArrowLeft className="inline" />
            </Link>
          </div>
        </main>
      ) : (
        <main className={reviewing ? "ws-ide ws-reviewing" : "ws-ide"}>
          <nav className="ws-activities" aria-label="Activity bar">
            {[
              ["files", Files, "Explorer"],
              ["search", Search, "Search"],
              ["changes", GitBranch, "Source control"],
            ].map(([name, Icon, label]) => {
              const key = String(name);
              const Symbol = Icon as typeof Files;
              return (
                <Button
                  key={key}
                  variant="ghost"
                  size="icon"
                  className={`ws-icon ${sidebar && view === key ? "ws-active" : ""}`}
                  title={String(label)}
                  aria-label={String(label)}
                  aria-pressed={sidebar && view === key}
                  onClick={() => {
                    if (sidebar && view === key) setSidebar(false);
                    else {
                      setView(key);
                      setSidebar(true);
                    }
                  }}
                >
                  <Symbol />
                </Button>
              );
            })}
            <Button
              variant="ghost"
              size="icon"
              className={`ws-icon ${agent ? "ws-active" : ""}`}
              title="Agent"
              aria-label="Toggle agent panel"
              aria-pressed={agent}
              onClick={() => setAgent((a) => !a)}
            >
              <Bot />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="ws-icon ws-rail-bottom"
              title="Settings"
              aria-label="Settings"
              onClick={() => setNotice("Settings are in development.")}
            >
              <Settings />
            </Button>
          </nav>
          {sidebar && (
            <aside className="ws-sidebar">
              <div className="ws-files">
                <div className="ws-heading">
                  <ChevronDown />
                  {view === "files"
                    ? project
                    : view === "changes"
                      ? "Source control"
                      : "Search files"}
                </div>
                {view === "search" && (
                  <input
                    className="ws-input"
                    aria-label="Search files"
                    placeholder="Search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                )}
                {view === "files" && (
                  <>
                    <div className="ws-folder">
                      <ChevronRight />
                      .github
                    </div>
                    <div className="ws-folder">
                      <ChevronRight />
                      assets
                    </div>
                  </>
                )}
                {(view === "changes"
                  ? changed
                  : files.filter(
                      (f) =>
                        view !== "search" || f.name.toLowerCase().includes(search.toLowerCase()),
                    )
                ).map((f) => (
                  <Button
                    variant="ghost"
                    className={`ws-file ${active === f.name ? "ws-active" : ""}`}
                    key={f.name}
                    onClick={() => openFile(f.name)}
                  >
                    <FileCode2 />
                    {f.name}
                    {f.content !== f.saved ? " •" : ""}
                  </Button>
                ))}
                {view === "changes" && !changed.length && <p className="ws-note">No changes.</p>}
              </div>
              <details className="ws-detail">
                <summary>Outline</summary>
                <p>
                  {current?.content.match(/(?:function|class)\s+\w+/g)?.join(", ") ||
                    "No symbols in the open file."}
                </p>
              </details>
              <details className="ws-detail">
                <summary>Timeline</summary>
                <p>{result || "No changes reviewed yet."}</p>
              </details>
            </aside>
          )}
          <section className="ws-editor">
            <div className="ws-tabs">
              {tabs.map((name) => (
                <div key={name} className={`ws-tab ${active === name ? "on" : ""}`}>
                  <Button variant="ghost" onClick={() => openFile(name)}>
                    {name}
                    {files.find((f) => f.name === name)?.content !==
                    files.find((f) => f.name === name)?.saved
                      ? " •"
                      : ""}
                  </Button>
                  <Button
                    variant="ghost"
                    className="ws-close"
                    aria-label={`Close ${name}`}
                    onClick={() => {
                      const next = tabs.filter((t) => t !== name);
                      setTabs(next);
                      if (active === name) setActive(next.at(-1) ?? "");
                    }}
                  >
                    <X />
                  </Button>
                </div>
              ))}
            </div>
            {current ? (
              <>
                {reviewing && proposal ? (
                  <>
                    <div className="ws-review-bar">
                      <span>Proposed changes · {current.name}</span>
                      <Button variant="outline" onClick={() => resolve(false)}>
                        Reject
                      </Button>
                      <Button onClick={() => resolve(true)}>Accept</Button>
                    </div>
                    <div className="ws-diff" aria-label="Proposed file changes">
                      {diffLines(proposal.before, proposal.after).flatMap((part, i) =>
                        part.value
                          .replace(/\n$/, "")
                          .split("\n")
                          .map((line, j) => (
                            <div
                              key={`${i}-${j}`}
                              className={`ws-diff-line ${part.added ? "added" : part.removed ? "removed" : ""}`}
                            >
                              <span>{j + 1}</span>
                              <i>{part.added ? "+" : part.removed ? "−" : " "}</i>
                              {line || " "}
                            </div>
                          )),
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="ws-edit-bar">
                      <span>
                        {current.name} ·{" "}
                        {current.content !== current.saved ? "Modified" : "Unchanged"}
                      </span>
                      <Button
                        variant="ghost"
                        onClick={() =>
                          setFiles((fs) =>
                            fs.map((f) => (f.name === active ? { ...f, content: f.saved } : f)),
                          )
                        }
                      >
                        Revert
                      </Button>
                      <Button variant="ghost" onClick={exportFile}>
                        <Download />
                        Export
                      </Button>
                    </div>
                    <div className="ws-code-wrap">
                      <div className="ws-line-numbers" ref={gutter}>
                        {current.content.split("\n").map((_, i) => (
                          <div key={i}>{i + 1}</div>
                        ))}
                      </div>
                      <textarea
                        spellCheck={false}
                        className="ws-code-input"
                        aria-label={`Edit ${current.name}`}
                        value={current.content}
                        onScroll={(e) => {
                          if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
                        }}
                        onChange={(e) => {
                          const content = e.target.value;
                          setFiles((fs) =>
                            fs.map((f) => (f.name === active ? { ...f, content } : f)),
                          );
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Tab") {
                            e.preventDefault();
                            const el = e.currentTarget,
                              start = el.selectionStart,
                              end = el.selectionEnd;
                            setFiles((fs) =>
                              fs.map((f) =>
                                f.name === active
                                  ? {
                                      ...f,
                                      content:
                                        f.content.slice(0, start) + "  " + f.content.slice(end),
                                    }
                                  : f,
                              ),
                            );
                            requestAnimationFrame(() => el.setSelectionRange(start + 2, start + 2));
                          }
                        }}
                      />
                    </div>
                  </>
                )}
              </>
            ) : (
              <div className="ws-empty">
                <img
                  className="ws-empty-mark"
                  src="/images/anyway-mark.png"
                  alt=""
                  width={96}
                  height={96}
                />
                <div className="ws-empty-actions">
                  <Button variant="ghost" onClick={newAgent}>
                    New Agent <kbd>Ctrl Shift L</kbd>
                  </Button>
                  <Button variant="ghost" onClick={() => setTerminal((t) => !t)}>
                    Show Terminal <kbd>Ctrl J</kbd>
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setSearch("");
                      setQuickOpen(true);
                    }}
                  >
                    Search Files <kbd>Ctrl P</kbd>
                  </Button>
                  <Button variant="ghost" onClick={() => upload.current?.click()}>
                    Import Files <Plus />
                  </Button>
                </div>
              </div>
            )}
            {terminal && (
              <section className="ws-terminal">
                <header>
                  Browser console{" "}
                  <IconButton label="Close terminal" onClick={() => setTerminal(false)}>
                    <X />
                  </IconButton>
                </header>
                <pre>{output}</pre>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const response =
                      command === "ls"
                        ? files.map((f) => f.name).join("\n")
                        : command === "pwd"
                          ? `/${project}`
                          : command === "help"
                            ? "Available commands: ls, pwd, clear, help"
                            : "Shell execution is in development.";
                    setOutput((o) =>
                      command === "clear" ? "" : o + "$ " + command + "\n" + response + "\n",
                    );
                    setCommand("");
                  }}
                >
                  ${" "}
                  <input
                    aria-label="Terminal command"
                    value={command}
                    onChange={(e) => setCommand(e.target.value)}
                  />
                </form>
              </section>
            )}
          </section>
          {agent && (
            <aside className="ws-agent">
              <header className="ws-agent-header">
                <span className="ws-agent-tab">
                  <MessageSquare aria-hidden="true" />
                  <span>{request ? request.slice(0, 28) : "New Chat"}</span>
                </span>
                <IconButton label="Reset agent" onClick={newAgent}>
                  <Plus />
                </IconButton>
                <Dropdown.Root>
                  <Dropdown.Trigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="ws-icon"
                      title="History"
                      aria-label="History"
                    >
                      <Clock />
                    </Button>
                  </Dropdown.Trigger>
                  <Dropdown.Portal>
                    <Dropdown.Content className="ws-menu" align="end">
                      {history.length ? (
                        history.map((h, i) => (
                          <Dropdown.Item
                            key={i}
                            className="ws-menu-item"
                            onSelect={() => setPrompt(h)}
                          >
                            {h.slice(0, 50)}
                          </Dropdown.Item>
                        ))
                      ) : (
                        <div className="ws-menu-item">No conversations yet.</div>
                      )}
                    </Dropdown.Content>
                  </Dropdown.Portal>
                </Dropdown.Root>
                <IconButton label="Close agent panel" onClick={() => setAgent(false)}>
                  <X />
                </IconButton>
              </header>
              <div className="ws-messages">
                {!request && (
                  <div className="ws-agent-intro">
                    <h2>What should change?</h2>
                    <p>
                      Your prompt, the open file (up to 12,000 characters), and up to five nearby
                      files (up to 4,000 characters each) are sent to Vercel AI Gateway. Changes
                      stay review-only until you accept them.
                    </p>
                    <Button
                      variant="ghost"
                      onClick={startDemo}
                    >
                      Try the built-in theme demo <ArrowUp />
                    </Button>
                  </div>
                )}
                {request && <div className="ws-user-message">{request}</div>}
                {phase === "generating" && (
                  <div className="ws-agent-progress" role="status" aria-live="polite">
                    <span className="ws-spinner" aria-hidden="true" />
                    Preparing a plan and file proposal…
                  </div>
                )}
                {(phase === "review" || phase === "done") && (
                  <div>
                    <span className="ws-agent-label">
                      {phase === "review"
                        ? "Proposed edit · review before applying"
                        : "Implementation plan"}
                    </span>
                    <div className="ws-plan">
                      <h3>{mode === "Plan" ? "Plan · no files changed" : "Plan · active file"}</h3>
                      <p>{editSummary}</p>
                      {planText
                        .split("\n")
                        .filter(Boolean)
                        .map((step, i) => (
                          <div key={i} className="ws-plan-step">
                            <span>{i + 1}</span>
                            {step}
                          </div>
                        ))}
                    </div>
                    {phase === "review" && (
                      <div className="ws-plan">
                        <h3>Review the diff</h3>
                        <p>
                          The active file is shown in the editor. Tests and shell commands are not
                          run by this browser workspace.
                        </p>
                      </div>
                    )}
                    {phase === "done" && (
                      <div className="ws-plan">
                        <CheckCircle2 />
                        <p role="status">{result}</p>
                      </div>
                    )}
                  </div>
                )}
                {phase === "error" && (
                  <p className="ws-agent-error" role="alert">
                    {errorMessage}
                  </p>
                )}
              </div>
              <form
                className="ws-composer"
                onSubmit={(e) => {
                  e.preventDefault();
                  submit();
                }}
              >
                <div className="ws-context">
                  <button
                    type="button"
                    className="ws-chip ws-chip-icon"
                    title="Add context"
                    aria-label="Add context file"
                    onClick={() => {
                      setSearch("");
                      setQuickOpen(true);
                    }}
                  >
                    <AtSign aria-hidden="true" />
                  </button>
                  {current && (
                    <span className="ws-chip">
                      <FileCode2 aria-hidden="true" />
                      {current.name}
                    </span>
                  )}
                </div>
                <textarea
                  aria-label="Agent request"
                  placeholder="Plan, search, build anything"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing &&
                      e.keyCode !== 229
                    ) {
                      e.preventDefault();
                      submit();
                    }
                  }}
                />
                <div className="ws-composer-bottom">
                  <label className="ws-pill ws-mode">
                    <InfinityIcon aria-hidden="true" />
                    <select
                      aria-label="Agent mode"
                      value={mode}
                      onChange={(e) => setMode(e.target.value as "Agent" | "Plan")}
                    >
                      <option>Agent</option>
                      <option>Plan</option>
                    </select>
                  </label>
                  <span className="ws-model">Auto</span>
                  <Button
                    className="ws-send"
                    type="submit"
                    title="Send"
                    aria-label="Send"
                    disabled={!prompt.trim() || !!proposal || phase === "generating"}
                  >
                    <ArrowUp />
                  </Button>
                </div>
              </form>
            </aside>
          )}
        </main>
      )}
      <footer className="ws-status">
        <div>
          <GitBranch />
          {project ? "main" : "Anyway"}
          <span>{project}</span>
          <span>{changed.length} modified</span>
        </div>
        <div className="ws-status-right">
          <span>Browser session only</span>
          <span>UTF-8</span>
          <span>Anyway Tab · In development</span>
          <Bell />
        </div>
      </footer>
      <Dialog.Root open={pendingBackup !== null} onOpenChange={(open) => { if (!open) setPendingBackup(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="ws-overlay" />
          <Dialog.Content className="ws-dialog">
            <Dialog.Title>Restore workspace backup?</Dialog.Title>
            <Dialog.Description>
              {pendingBackup?.length} files will replace the current workspace in this tab.
              Download a backup first if you want to keep your current edits.
            </Dialog.Description>
            <div className="ws-transfer-actions">
              <Dialog.Close asChild><Button variant="outline">Cancel</Button></Dialog.Close>
              <Button onClick={restoreWorkspace}>Restore backup</Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <Dialog.Root open={demoOpen} onOpenChange={setDemoOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="ws-overlay" />
          <Dialog.Content className="ws-dialog">
            <Dialog.Title>Try a guided theme change</Dialog.Title>
            <Dialog.Description>
              Choose a theme behavior, then inspect the proposed edit. This built-in example does not use AI.
            </Dialog.Description>
            <div className="ws-transfer-actions">
              <Button variant="outline" onClick={() => makeDemoProposal(false)}>Use theme button</Button>
              <Button onClick={() => makeDemoProposal(true)}>Follow system theme</Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <Dialog.Root open={quickOpen} onOpenChange={setQuickOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="ws-overlay" />
          <Dialog.Content className="ws-dialog">
            <Dialog.Title>Go to file</Dialog.Title>
            <Dialog.Description className="sr-only">
              Find and open a project file.
            </Dialog.Description>
            <input
              placeholder="Search files by name"
              aria-label="Quick file search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  const f = files.find((f) => f.name.toLowerCase().includes(search.toLowerCase()));
                  if (f) openFile(f.name);
                }
              }}
            />
            {files
              .filter((f) => f.name.toLowerCase().includes(search.toLowerCase()))
              .map((f) => (
                <Button variant="ghost" key={f.name} onClick={() => openFile(f.name)}>
                  <FileCode2 />
                  {f.name}
                </Button>
              ))}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {notice && (
        <div role="status" className="ws-notice">
          {notice}
        </div>
      )}
    </div>
  );
}
