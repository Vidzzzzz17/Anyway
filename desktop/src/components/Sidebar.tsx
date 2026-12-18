import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowUp,
  Minus,
  Plus,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  GitBranch,
  MessageSquarePlus,
  RefreshCw,
  Search as SearchIcon,
  Settings,
  SlidersHorizontal,
  Undo2,
  X,
} from "lucide-react";
import type { Entry, GitStatus, SearchOptions, SearchResult } from "../bridge";

export type SidebarView = "files" | "search" | "git";

type Props = {
  view: SidebarView;
  chatActive: boolean;
  rootName: string | null;
  rootPath: string | null;
  dirs: Record<string, Entry[]>;
  expanded: Set<string>;
  activePath: string | null;
  modelName: string | null;
  onToggleSidebar: () => void;
  onOpenFolder: () => void;
  onNewChat: () => void;
  onOpenSettings: () => void;
  onAutomations: () => void;
  onView: (view: SidebarView) => void;
  onToggleDir: (path: string) => void;
  onOpenFile: (path: string) => void;
  onNewEntry: (type: "file" | "dir") => void;
  onRefresh: () => void;
  onCollapseAll: () => void;
  searchQuery: string;
  onSearchQuery: (value: string) => void;
  searchResults: SearchResult[];
  searchOptions: SearchOptions;
  onSearchOptions: (options: SearchOptions) => void;
  onSearchHit: (result: SearchResult) => void;
  searching: boolean;
  onPreviewReplace: (replacement: string) => void;
  replaceBusy: boolean;
  onClearSearch: () => void;
  git: GitStatus | null;
  commitMessage: string;
  onCommitMessage: (value: string) => void;
  onCommit: () => void;
  committing: boolean;
  onOpenGitDiff: (filePath: string, staged: boolean) => void;
  onStageAll: () => void;
  onPush: () => void;
  onCreateBranch: (name: string) => Promise<boolean>;
  gitBusy: boolean;
  onChangeStage: (path: string, unstage: boolean) => void;
  onRefreshGit: () => void;
};

function fileTone(name: string) {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (["ts", "tsx"].includes(ext)) return "tone-blue";
  if (["js", "jsx", "mjs", "cjs"].includes(ext)) return "tone-yellow";
  if (["json"].includes(ext)) return "tone-yellow";
  if (["css", "scss"].includes(ext)) return "tone-pink";
  if (["html", "htm"].includes(ext)) return "tone-orange";
  if (["md", "mdx"].includes(ext)) return "tone-sky";
  if (["py"].includes(ext)) return "tone-teal";
  return "tone-muted";
}

function TreeRows(props: {
  dirPath: string;
  depth: number;
  dirs: Record<string, Entry[]>;
  expanded: Set<string>;
  activePath: string | null;
  onToggleDir: (path: string) => void;
  onOpenFile: (path: string) => void;
}) {
  const entries = props.dirs[props.dirPath] ?? [];
  return (
    <>
      {entries.map((entry) => {
        const isOpen = props.expanded.has(entry.path);
        if (entry.type === "dir") {
          return (
            <div key={entry.path}>
              <button
                type="button"
                className="tree-row"
                style={{ paddingLeft: 12 + props.depth * 14 }}
                onClick={() => props.onToggleDir(entry.path)}
              >
                {isOpen ? <ChevronDown size={13} className="tree-chevron" /> : <ChevronRight size={13} className="tree-chevron" />}
                {isOpen ? <FolderOpen size={14} className="tone-folder" /> : <Folder size={14} className="tone-folder" />}
                <span className="tree-label">{entry.name}</span>
              </button>
              {isOpen ? (
                <TreeRows
                  dirPath={entry.path}
                  depth={props.depth + 1}
                  dirs={props.dirs}
                  expanded={props.expanded}
                  activePath={props.activePath}
                  onToggleDir={props.onToggleDir}
                  onOpenFile={props.onOpenFile}
                />
              ) : null}
            </div>
          );
        }
        return (
          <button
            type="button"
            key={entry.path}
            className={`tree-row${props.activePath === entry.path ? " is-active" : ""}`}
            style={{ paddingLeft: 12 + props.depth * 14 + 17 }}
            onClick={() => props.onOpenFile(entry.path)}
            title={entry.path}
          >
            <FileText size={14} className={fileTone(entry.name)} />
            <span className="tree-label">{entry.name}</span>
          </button>
        );
      })}
    </>
  );
}

function GitRow({ file, staged, busy, onOpen, onStage }: {
  file: GitStatus["files"][number]; staged: boolean; busy: boolean; onOpen: () => void; onStage: () => void;
}) {
  const name = file.relative.split("/").pop() ?? file.relative;
  const dir = file.relative.slice(0, Math.max(0, file.relative.length - name.length)).replace(/\/$/, "");
  const badge = file.conflicted ? "!" : file.untracked ? "U" : staged ? file.index : file.working;
  const action = (staged ? "Unstage " : "Stage ") + file.relative;
  return (
    <div className="git-file-row">
      <button type="button" className="git-row" onClick={onOpen} title={file.relative}>
        <span className="git-name">{name}</span>
        {dir ? <span className="git-dir">{dir}</span> : null}
        <span className={`git-badge${file.untracked ? " is-new" : ""}`}>{badge.trim() || "M"}</span>
      </button>
      <button type="button" className="icon-button" disabled={busy || file.conflicted}
        title={action} aria-label={action} onClick={onStage}>
        {staged ? <Minus size={14} /> : <Plus size={14} />}
      </button>
    </div>
  );
}

export function Sidebar(props: Props) {
  const [promo, setPromo] = useState(true);
  const [replacement, setReplacement] = useState("");
  const [branchName, setBranchName] = useState("");
  const changed = props.git?.files.length ?? 0;
  const staged = useMemo(() => props.git?.files.filter((file) => file.staged) ?? [], [props.git]);
  const unstaged = useMemo(() => props.git?.files.filter((file) => file.untracked || file.working !== " " || file.conflicted) ?? [], [props.git]);

  return (
    <aside className="sidebar">
      <div className="sb-top">
        <button type="button" className="icon-button" title="Toggle sidebar (Ctrl+B)" onClick={props.onToggleSidebar}>
          <SlidersHorizontal size={15} />
        </button>
        <div className="sb-top-actions">
          <button
            type="button"
            className={`icon-button${props.view === "search" ? " is-active" : ""}`}
            title="Search in files (Ctrl+Shift+F)"
            onClick={() => props.onView(props.view === "search" ? "files" : "search")}
          >
            <SearchIcon size={15} />
          </button>
          <button type="button" className="icon-button" title="Open folder (Ctrl+O)" onClick={props.onOpenFolder}>
            <FolderPlus size={15} />
          </button>
        </div>
      </div>

      {props.view === "files" ? (
        <>
          <nav className="sb-nav">
            <button type="button" className={`sb-nav-item${props.chatActive ? " is-active" : ""}`} onClick={props.onNewChat}>
              <MessageSquarePlus size={15} />
              <span>New Chat</span>
            </button>
            <button type="button" className="sb-nav-item" onClick={props.onAutomations}>
              <Box size={15} />
              <span>Automations</span>
              <span className="sb-soon">Soon</span>
            </button>
            <button type="button" className="sb-nav-item" onClick={props.onOpenSettings}>
              <SlidersHorizontal size={15} />
              <span>Customize</span>
            </button>
          </nav>

          <div className="sb-section">
            <div className="sb-section-head">
              <span>Repositories</span>
              <div className="sb-section-actions">
                {props.rootPath ? (
                  <>
                    <button type="button" className="icon-button" title="New file" onClick={() => props.onNewEntry("file")}>
                      <FilePlus size={14} />
                    </button>
                    <button type="button" className="icon-button" title="Refresh" onClick={props.onRefresh}>
                      <RefreshCw size={13} />
                    </button>
                    <button type="button" className="icon-button" title="Collapse folders" onClick={props.onCollapseAll}>
                      <ChevronsDownUp size={13} />
                    </button>
                  </>
                ) : (
                  <button type="button" className="icon-button" title="Open folder" onClick={props.onOpenFolder}>
                    <FolderPlus size={14} />
                  </button>
                )}
              </div>
            </div>

            {props.rootPath ? (
              <div className="tree">
                <button type="button" className="tree-row is-root" onClick={() => props.onToggleDir(props.rootPath!)}>
                  {props.expanded.has(props.rootPath) ? (
                    <ChevronDown size={13} className="tree-chevron" />
                  ) : (
                    <ChevronRight size={13} className="tree-chevron" />
                  )}
                  <Folder size={14} className="tone-folder" />
                  <span className="tree-label">{props.rootName}</span>
                </button>
                {props.expanded.has(props.rootPath) ? (
                  <TreeRows
                    dirPath={props.rootPath}
                    depth={1}
                    dirs={props.dirs}
                    expanded={props.expanded}
                    activePath={props.activePath}
                    onToggleDir={props.onToggleDir}
                    onOpenFile={props.onOpenFile}
                  />
                ) : null}
              </div>
            ) : (
              <div className="sidebar-empty">
                <p>No workspace open.</p>
                <button type="button" className="ghost-button" onClick={props.onOpenFolder}>
                  Open folder
                </button>
              </div>
            )}

            <button type="button" className="sb-utility" onClick={() => props.onView("git")}>
              <GitBranch size={14} />
              <span>Source Control</span>
              {changed ? <span className="sb-count">{changed}</span> : null}
            </button>
          </div>

          <div className="sb-foot">
            {promo ? (
              <div className="sb-promo">
                <div className="sb-promo-head">
                  <span>Anyway Desktop</span>
                  <button type="button" className="icon-button" title="Dismiss" onClick={() => setPromo(false)}>
                    <X size={13} />
                  </button>
                </div>
                <div className="sb-promo-art">
                  <img src="./icon.png" alt="" draggable={false} />
                </div>
                <p>Free local and hosted models are built in. Pick one in the chat composer.</p>
                <button type="button" className="sb-promo-button" onClick={props.onOpenSettings}>
                  Manage models
                </button>
              </div>
            ) : null}
            <div className="sb-user">
              <span className="sb-avatar">A</span>
              <div className="sb-user-text">
                <span>Local workspace</span>
                <span className="sb-user-sub">{props.modelName ?? "Choose a model"}</span>
              </div>
              <button type="button" className="icon-button" title="Settings (Ctrl+,)" onClick={props.onOpenSettings}>
                <Settings size={14} />
              </button>
            </div>
          </div>
        </>
      ) : null}

      {props.view === "search" ? (
        <>
          <div className="sb-section-head is-standalone">
            <button type="button" className="icon-button" title="Back to files" onClick={() => props.onView("files")}>
              <ArrowLeft size={14} />
            </button>
            <span>Search</span>
            <button type="button" className="icon-button" title="Clear" onClick={props.onClearSearch}>
              <Undo2 size={14} />
            </button>
          </div>
          <div className="search-box">
            <SearchIcon size={13} />
            <input
              autoFocus
              value={props.searchQuery}
              placeholder="Search saved files"
              aria-label="Find in Files"
              maxLength={256}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !props.searching && props.searchResults[0]) {
                  event.preventDefault();
                  props.onSearchHit(props.searchResults[0]);
                }
              }}
              onChange={(event) => props.onSearchQuery(event.target.value)}
            />
            <button type="button" className="search-option" title="Match case" aria-label="Match case"
              aria-pressed={props.searchOptions.matchCase}
              onClick={() => props.onSearchOptions({ ...props.searchOptions, matchCase: !props.searchOptions.matchCase })}>Aa</button>
            <button type="button" className="search-option is-word" title="Whole word" aria-label="Whole word"
              aria-pressed={props.searchOptions.wholeWord}
              onClick={() => props.onSearchOptions({ ...props.searchOptions, wholeWord: !props.searchOptions.wholeWord })}>ab</button>
          </div>
          <details className="replace-panel">
            <summary>Replace in saved files</summary>
            <label htmlFor="workspace-replacement">Replacement text</label>
            <input id="workspace-replacement" value={replacement} maxLength={256}
              placeholder="Leave empty to delete matches" onChange={(e) => setReplacement(e.target.value)} />
            <button type="button" className="primary-button" disabled={props.replaceBusy || props.searching ||
              props.searchResults.length === 0 || props.searchResults.length >= 150}
              onClick={() => props.onPreviewReplace(replacement)}>Preview replacements</button>
          </details>
          <div className="search-meta" role="status">
            {props.searching
              ? "Searching…"
              : props.searchQuery.trim().length < 2
                ? "Type at least 2 characters."
                : props.searchResults.length === 150 ? "Showing first 150 matches"
                  : `${props.searchResults.length} match${props.searchResults.length === 1 ? "" : "es"}`}
          </div>
          <div className="search-results">
            {props.searchResults.map((result) => (
              <button
                type="button"
                className="search-result"
                key={`${result.path}:${result.line}:${result.column}`}
                onClick={() => props.onSearchHit(result)}
                title={`${result.relative}:${result.line}:${result.column}`}
              >
                <div className="search-result-file">{result.relative}</div>
                <div className="search-result-line">{result.text.trim() || "(blank line)"}</div>
                <div className="search-result-pos">Ln {result.line}, Col {result.column}</div>
              </button>
            ))}
          </div>
        </>
      ) : null}

      {props.view === "git" ? (
        <>
          <div className="sb-section-head is-standalone">
            <button type="button" className="icon-button" title="Back to files" onClick={() => props.onView("files")}>
              <ArrowLeft size={14} />
            </button>
            <span>Source Control</span>
            <button type="button" className="icon-button" title="Refresh" onClick={props.onRefreshGit}>
              <RefreshCw size={14} />
            </button>
          </div>
          {props.git ? (
            props.git.isRepo ? (
              <>
                <div className="git-branch-row">
                  <GitBranch size={14} />
                  <span>{props.git.branch || "detached"}</span>
                  {props.git.ahead || props.git.behind ? (
                    <span className="git-sync">
                      {props.git.ahead ? `↑${props.git.ahead}` : ""} {props.git.behind ? `↓${props.git.behind}` : ""}
                    </span>
                  ) : null}
                </div>
                {props.git.atRoot ? <div className="git-commit-box">
                  <details><summary>Local branches ({props.git.branches.length})</summary>
                    <ul>{props.git.branches.map(name => <li key={name}>{name === props.git?.branch ? "• " : ""}{name}</li>)}</ul>
                  </details>
                  <input aria-label="New local branch name" value={branchName} maxLength={100} placeholder="feature/new-branch" onChange={event => setBranchName(event.target.value)} />
                  <button type="button" className="text-button git-push-button" disabled={!branchName.trim() || props.gitBusy}
                    onClick={async () => { if (await props.onCreateBranch(branchName.trim())) setBranchName(""); }}>
                    <Plus size={14} /> Create local branch
                  </button>
                  <div className="git-clean">Starts from the current commit without switching or moving edits.</div>
                </div> : null}
                <div className="git-commit-box">
                  {!props.git.atRoot ? <div className="git-clean">Open the repository root to commit or push.</div> : null}
                  <textarea
                    value={props.commitMessage}
                    placeholder="Message (Ctrl+Enter to commit)"
                    rows={3}
                    onChange={(event) => props.onCommitMessage(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                        event.preventDefault();
                        props.onCommit();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="primary-button commit-button"
                    disabled={!props.commitMessage.trim() || staged.length === 0 || !props.git.atRoot || props.gitBusy}
                    onClick={props.onCommit}
                  >
                    <Check size={14} />
                    {props.committing ? "Committing…" : "Commit staged"}
                  </button>
                  <button type="button" className="text-button git-push-button"
                    disabled={props.gitBusy || !props.git.atRoot || !props.git.branch} onClick={props.onPush}>
                    <ArrowUp size={14} /> Push to GitHub…
                  </button>
                </div>
                <div className="git-list">
                  {staged.length > 0 ? (
                    <>
                      <div className="git-section-title">
                        Staged Changes <span>{staged.length}</span>
                      </div>
                      {staged.map((file) => (
                        <GitRow key={`s-${file.path}`} file={file} staged busy={props.gitBusy} onStage={() => props.onChangeStage(file.path, true)} onOpen={() => props.onOpenGitDiff(file.path, true)} />
                      ))}
                    </>
                  ) : null}
                  {unstaged.length > 0 ? (
                    <>
                      <div className="git-section-title">
                        Changes <span>{unstaged.length}</span>
                        <button type="button" className="text-button" onClick={props.onStageAll} disabled={props.gitBusy || unstaged.some((file) => file.conflicted)} title="Stage all">
                          Stage all
                        </button>
                      </div>
                      {unstaged.map((file) => (
                        <GitRow key={`u-${file.path}`} file={file} staged={false} busy={props.gitBusy} onStage={() => props.onChangeStage(file.path, false)} onOpen={() => props.onOpenGitDiff(file.path, false)} />
                      ))}
                    </>
                  ) : null}
                  {changed === 0 ? <div className="git-clean">No changes — the working tree is clean.</div> : null}
                </div>
              </>
            ) : (
              <div className="sidebar-empty">
                <p>This folder is not a git repository.</p>
                <p className="muted">
                  Run <code>git init</code> in the terminal to start tracking it.
                </p>
              </div>
            )
          ) : (
            <div className="sidebar-empty">
              <p>Open a folder to see its changes.</p>
            </div>
          )}
        </>
      ) : null}
    </aside>
  );
}
