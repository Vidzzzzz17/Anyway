import { useEffect, useRef, useState } from "react";
import { api, errorMessage, type ProjectTestPreview, type ProjectTestResult, type ProjectTestLocation } from "../bridge";

export function ProjectTestDialog({ kind, onClose, onOpenFrame, onResult, onFixFailure }: {
  kind: "test" | "typecheck";
  onClose: () => void;
  onOpenFrame: (frame: ProjectTestLocation) => Promise<void>;
  onResult?: (kind: "test" | "typecheck", result: ProjectTestResult) => void;
  onFixFailure?: (kind: "test" | "typecheck", result: ProjectTestResult) => void;
}) {
  const label = kind === "typecheck" ? "typecheck" : "test";
  const dialog = useRef<HTMLDialogElement>(null);
  const running = useRef(false);
  const [preview, setPreview] = useState<ProjectTestPreview | null>(null);
  const [result, setResult] = useState<ProjectTestResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState(0);
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    return () => modal?.close();
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setPreview(null);
    setError("");
    setResult(null);
    void api.projectTest.preview(kind)
      .then((reply) => { if (active) setPreview(reply); })
      .catch((error: unknown) => { if (active) setError(errorMessage(error)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [review, kind]);

  const run = async () => {
    if (!preview || running.current) return;
    running.current = true;
    setError("");
    setBusy(true);
    const { token } = preview;
    try {
      const outcome = await api.projectTest.run(token);
      setResult(outcome);
      onResult?.(kind, outcome);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      running.current = false;
      setBusy(false);
      setStopping(false);
      setPreview(null);
    }
  };

  const stop = async () => {
    setStopping(true);
    try {
      await api.projectTest.cancel();
    } catch (error) {
      setError(errorMessage(error));
      setStopping(false);
    }
  };

  const openFrame = async (frame: ProjectTestLocation) => {
    if (opening) return;
    setOpening(true);
    setError("");
    try { await onOpenFrame(frame); }
    catch (error) { setError(errorMessage(error)); }
    finally { setOpening(false); }
  };

  const status = result && {
    passed: "Passed",
    failed: "Failed",
    "timed-out": "Timed out",
    cancelled: "Cancelled",
    error: "Could not start the check",
  }[result.status];

  return (
    <dialog
      ref={dialog}
      className="modal project-test-dialog"
      aria-labelledby="project-test-title"
      style={{ width: "min(620px, 90vw)", maxHeight: "80vh", color: "inherit", padding: 0 }}
      onCancel={(event) => {
        event.preventDefault();
        if (!running.current) onClose();
      }}
    >
      <div className="modal-header">
        <h2 className="modal-title" id="project-test-title">Project {label}</h2>
      </div>
      <div className="modal-body">
        {loading ? <p role="status">Checking the project’s root package.json…</p> : null}
        {preview ? (
          <section aria-label="Project check approval details">
            <p className="field-label">Working folder</p>
            <p style={{ overflowWrap: "anywhere" }}>{preview.workspace}</p>
            <p className="field-label">Command</p>
            <code>{preview.command}</code>
            <p className="field-label">Existing scripts.{kind} entry</p>
            <pre className="terminal-output" style={{ maxHeight: "12rem", overflow: "auto", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{preview.script}</pre>
            <p>This runs local project code with access to your files and network. Continue only if you trust it. Automatic pre/post scripts are skipped.</p>
            <p>The run stops after {Math.round(preview.timeoutMs / 1000)} seconds, or you can stop it yourself.</p>
          </section>
        ) : null}
        {busy ? <p role="status">{stopping ? `Stopping the ${label}…` : `Running the approved ${label}…`}</p> : null}
        {error ? <p role="alert" className="form-message is-error">{error}</p> : null}
        {result ? (
          <section aria-label="Project check result">
            <p role="status" className="project-test-status">
              <strong>{status}{result.exitCode === null ? "" : ` (exit ${result.exitCode})`}</strong>
            </p>
            {result.locations.length > 0 ? (
              <section aria-label="Reported workspace locations">
                <p className="field-label">Open a reported source location</p>
                {result.locations.map((frame) => (
                  <button type="button" className="ghost-button project-test-frame"
                    key={`${frame.path}:${frame.line}:${frame.column}`}
                    disabled={opening} onClick={() => void openFrame(frame)}>
                    {frame.relative}:{frame.line}:{frame.column}
                  </button>
                ))}
              </section>
            ) : null}
            {result.truncated ? <p>Older output was omitted to keep this view responsive.</p> : null}
            <pre className="terminal-output" style={{ maxHeight: "16rem", overflow: "auto", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{result.output || "No output."}</pre>
          </section>
        ) : null}
        <div className="modal-actions">
          {busy ? (
            <button type="button" className="ghost-button" onClick={() => void stop()} disabled={stopping}>Stop {label}</button>
          ) : (
            <button type="button" className="ghost-button" onClick={onClose} autoFocus>{preview ? "Cancel" : "Close"}</button>
          )}
          {preview && !busy ? (
            <button type="button" className="primary-button" onClick={() => void run()}>Run npm {label}</button>
          ) : null}
          {!loading && !busy && !preview && result && result.status !== "passed" && onFixFailure ? (
            <button type="button" className="ghost-button" onClick={() => onFixFailure(kind, result)}>Fix failures</button>
          ) : null}
          {!loading && !busy && !preview ? (
            <button type="button" className="primary-button" onClick={() => setReview((value) => value + 1)}>Review another run</button>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}
