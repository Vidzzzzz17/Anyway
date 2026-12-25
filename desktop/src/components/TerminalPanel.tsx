import { useEffect, useRef, useState } from "react";
import { Play, Square, Terminal as TerminalIcon, Trash2, X } from "lucide-react";

type Props = {
  output: string;
  running: boolean;
  folderName: string | null;
  onRun: (command: string) => void;
  onStop: () => void;
  onClear: () => void;
  onClose: () => void;
};

const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007]*\u0007/g;

export function TerminalPanel({ output, running, folderName, onRun, onStop, onClear, onClose }: Props) {
  const [command, setCommand] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const scroller = useRef<HTMLDivElement>(null);
  const view = output.replace(ANSI, "").replace(/\r(?!\n)/g, "\n");

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [view, running]);

  const submit = () => {
    const next = command.trim();
    if (!next || running) return;
    setHistory((prev) => [...prev, next].slice(-50));
    setHistoryIndex(-1);
    setCommand("");
    onRun(next);
  };

  return (
    <section className="terminal">
      <div className="terminal-header">
        <div className="terminal-tabs">
          <span className="terminal-tab is-active">
            <TerminalIcon size={13} />
            Terminal
          </span>
        </div>
        <div className="terminal-actions">
          <button type="button" className="icon-button" title="Clear" onClick={onClear}>
            <Trash2 size={13} />
          </button>
          <button type="button" className="icon-button" title="Stop command" onClick={onStop} disabled={!running}>
            <Square size={12} />
          </button>
          <button type="button" className="icon-button" title="Close panel (Ctrl+J)" onClick={onClose}>
            <X size={14} />
          </button>
        </div>
      </div>
      <div className="terminal-body" ref={scroller}>
        <pre className="terminal-output">
          {view || "Runs commands in PowerShell inside the open folder. Output is captured, not an interactive shell.\n"}
        </pre>
      </div>
      <div className="terminal-input-row">
        <span className="terminal-prompt">PS {folderName ? `${folderName}>` : ">"}</span>
        <input
          value={command}
          spellCheck={false}
          placeholder={running ? "Command running — press stop to cancel" : "npm run dev"}
          disabled={running}
          onChange={(event) => setCommand(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              submit();
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              if (!history.length) return;
              const next = historyIndex < 0 ? history.length - 1 : Math.max(0, historyIndex - 1);
              setHistoryIndex(next);
              setCommand(history[next]);
            }
            if (event.key === "ArrowDown") {
              event.preventDefault();
              if (historyIndex < 0) return;
              const next = historyIndex + 1;
              if (next >= history.length) {
                setHistoryIndex(-1);
                setCommand("");
              } else {
                setHistoryIndex(next);
                setCommand(history[next]);
              }
            }
          }}
        />
        <button type="button" className="terminal-run" disabled={running || !command.trim()} onClick={submit} title="Run">
          {running ? <Square size={12} /> : <Play size={13} />}
        </button>
      </div>
    </section>
  );
}
