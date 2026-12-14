import { useEffect, useRef, useState } from "react";
import { api, errorMessage, type DebugAction, type DebugFrame, type DebugPreview, type DebugState } from "../bridge";

const labels: Record<DebugState["status"], string> = {
  starting: "Starting", running: "Running", paused: "Paused", stopping: "Stopping",
  finished: "Finished", stopped: "Stopped", error: "Debug session failed",
};

export function ProjectDebugDialog({ file, onClose, onFrame }: {
  file: string; onClose: () => void; onFrame: (frame: DebugFrame) => Promise<void>;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [line, setLine] = useState("1");
  const [preview, setPreview] = useState<DebugPreview | null>(null);
  const [state, setState] = useState<DebugState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const live = busy || !!state && ["starting", "paused", "running", "stopping"].includes(state.status);

  useEffect(() => api.debug.onState(setState), []);
  const hasState = state !== null;
  useEffect(() => {
    const node = modal.current;
    if (!node) return;
    if (hasState) node.show();
    else node.showModal();
    return () => node.close();
  }, [hasState]);

  const action = async (work: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await work(); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  };

  return (
    <dialog ref={modal} className="modal project-test-dialog" aria-labelledby="project-debug-title"
      style={{
        width: "min(590px, 90vw)", maxHeight: "75vh", color: "inherit", padding: 0,
        ...(hasState ? { position: "fixed", zIndex: 50, inset: "auto 1rem 1rem auto", margin: 0 } : {}),
      }}
      onCancel={(event) => { event.preventDefault(); if (!live) onClose(); }}
    >
      <div className="modal-header"><h2 className="modal-title" id="project-debug-title">Node debugger</h2></div>
      <div className="modal-body">
        {!state ? (
          <>
            <p style={{ overflowWrap: "anywhere" }}>{file}</p>
            <label className="field-label">Breakpoint line <input aria-label="Breakpoint line" type="number" min="1"
              value={line} disabled={busy || !!preview} onChange={(event) => setLine(event.target.value)} /></label>
            {preview ? (
              <section aria-label="Debugger launch details">
                <p className="field-label">Working folder</p>
                <p style={{ overflowWrap: "anywhere" }}>{preview.workspace}</p>
                <p>This runs the saved script with Node.js as you, with access to files and network. It is not sandboxed. Only run scripts you trust.</p>
                <p>Node pauses at entry and at the next executable statement on or after line {preview.line}. The session stops after three minutes.</p>
              </section>
            ) : null}
          </>
        ) : null}
        {state ? (
          <section aria-label="Debug session">
            <p role="status"><strong>{labels[state.status]}</strong>{state.message ? " · " + state.message : ""}</p>
            {state.frames.length > 0 ? (
              <section aria-label="Call stack">
                <p className="field-label">Call stack</p>
                <div style={{ maxHeight: "9rem", overflow: "auto" }}>
                  {state.frames.map((frame, index) => frame.path ? (
                    <button key={index} type="button" className="ghost-button project-test-frame" disabled={busy}
                      onClick={() => void action(() => onFrame(frame))}>
                      {frame.name} · {frame.path.split(/[\\/]/).at(-1)}:{frame.line}
                    </button>
                  ) : <p key={index}>{frame.name}</p>)}
                </div>
              </section>
            ) : null}
            {state.output ? <pre className="terminal-output" style={{ maxHeight: "10rem", overflow: "auto", whiteSpace: "pre-wrap" }}>{state.output}</pre> : null}
          </section>
        ) : null}
        {error ? <p role="alert" className="form-message is-error">{error}</p> : null}
        <div className="modal-actions" style={{ flexWrap: "wrap" }}>
          {state?.status === "paused" ? ([
            ["continue", "Continue"], ["step-over", "Step over"], ["step-in", "Step in"], ["step-out", "Step out"],
          ] as [DebugAction, string][]).map(([command, label]) => (
            <button key={command} className="ghost-button" type="button" disabled={busy}
              onClick={() => void action(() => api.debug.step(state.id, command))}>{label}</button>
          )) : null}
          {state && live ? (
            <button className="primary-button" type="button" disabled={state.status === "stopping"}
              onClick={() => void api.debug.stop().catch((cause) => setError(errorMessage(cause)))}>Stop</button>
          ) : <button className="ghost-button" type="button" disabled={busy} onClick={onClose}>{state ? "Close" : "Cancel"}</button>}
          {!state && !preview ? (
            <button className="primary-button" type="button" disabled={busy}
              onClick={() => void action(async () => setPreview(await api.debug.preview(file, Number(line))))}>Review launch</button>
          ) : null}
          {preview && !state ? (
            <button className="primary-button" type="button" disabled={busy} onClick={() => void action(async () => {
              setPreview(null);
              await api.debug.start(preview.token);
            })}>Start debugging</button>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}
