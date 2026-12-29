import { AlertTriangle, GitBranch, Loader2, Settings, Sparkles, TerminalSquare, XCircle } from "lucide-react";

type Props = {
  isRepo: boolean;
  branch: string;
  line: number;
  column: number;
  language: string;
  running: boolean;
  modelName: string | null;
  providerReady: boolean;
  version: string | null;
  updateVersion?: string | null;
  updateDownloaded?: boolean;
  onGoToLine?: () => void;
  onOpenGit: () => void;
  onOpenChat: () => void;
  onToggleTerminal: () => void;
  onOpenSettings: () => void;
};

export function StatusBar(props: Props) {
  return (
    <footer className="statusbar">
      <div className="status-left">
        <button type="button" className="status-item status-git" title="Source control" onClick={props.onOpenGit}>
          <GitBranch size={12} />
          <span>{props.isRepo ? props.branch || "detached" : "no git"}</span>
        </button>
        <span className="status-item" title="No problems detected">
          <XCircle size={12} />
          <span>0</span>
          <AlertTriangle size={12} />
          <span>0</span>
        </span>
        {props.running ? (
          <span className="status-item status-running">
            <Loader2 size={12} className="spin" />
            <span>Command running</span>
          </span>
        ) : null}
      </div>
      <div className="status-right">
        <button type="button" className="status-item status-ai" title="Open agent chat" onClick={props.onOpenChat}>
          <Sparkles size={12} />
          <span>{props.providerReady ? props.modelName ?? "Agent ready" : "Add a model key"}</span>
        </button>
        <button type="button" className="status-item" title="Toggle terminal (Ctrl+J)" onClick={props.onToggleTerminal}>
          <TerminalSquare size={12} />
        </button>
        {props.onGoToLine ? (
          <button type="button" className="status-item" title="Go to Line/Column (Ctrl+G)"
            aria-label={`Go to line or column, currently line ${props.line}, column ${props.column}`} onClick={props.onGoToLine}>
            Ln {props.line}, Col {props.column}
          </button>
        ) : <span className="status-item">Ln {props.line}, Col {props.column}</span>}
        <span className="status-item">Spaces: 2</span>
        <span className="status-item">UTF-8</span>
        <span className="status-item">LF</span>
        <span className="status-item">{props.language}</span>
        <button type="button" className="status-item" title="Settings (Ctrl+,)" onClick={props.onOpenSettings}>
          <Settings size={12} />
        </button>
        {props.updateVersion ? (
          <button
            type="button"
            className="status-item status-running"
            title={props.updateDownloaded ? "Update verified and ready — open Settings → About to install & restart" : "Update available — open Settings → About"}
            onClick={props.onOpenSettings}
          >
            <span>{props.updateDownloaded ? `Install v${props.updateVersion}` : `Update v${props.updateVersion}`}</span>
          </button>
        ) : null}
        <span className="status-item status-version">{props.version ? `v${props.version}` : ""}</span>
      </div>
    </footer>
  );
}
