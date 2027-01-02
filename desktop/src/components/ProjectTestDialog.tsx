import { useEffect, useRef, useState } from "react";
import { CheckCircle2, CircleAlert, Loader2, ShieldCheck, Wrench } from "lucide-react";
import { api, errorMessage, type CheckKind, type ProjectTestPreview, type ProjectTestResult, type ProjectTestLocation } from "../bridge";

type Props = {
  kind: "test" | "typecheck" | "suite";
  onClose: () => void;
  onOpenFrame: (frame: ProjectTestLocation) => Promise<void>;
  onResult: (kind: CheckKind, result: ProjectTestResult) => void;
  onFixFailure?: (kind: CheckKind, result: ProjectTestResult) => Promise<void>;
  unsaved: boolean;
  matchedTests?: string[];
};

const labels = {
  passed: "Passed", failed: "Failed", "timed-out": "Timed out",
  cancelled: "Cancelled", error: "Could not start",
};

export function ProjectTestDialog({ kind, onClose, onOpenFrame, onResult, onFixFailure, unsaved, matchedTests }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const running = useRef(false);
  const stopped = useRef(false);
  const [checks, setChecks] = useState<ProjectTestPreview[]>([]);
  const [selected, setSelected] = useState<CheckKind[]>([]);
  const [results, setResults] = useState<Partial<Record<CheckKind, ProjectTestResult>>>({});
  const [loading, setLoading] = useState(true);
  const [current, setCurrent] = useState<CheckKind | null>(null);
  const [finished, setFinished] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState(0);
  const [opening, setOpening] = useState(false);
  const previous = useRef<CheckKind[] | null>(null);

  useEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    return () => {
      stopped.current = true;
      if (running.current) void api.projectTest.cancel().catch(() => {});
      modal?.close();
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setChecks([]);
    setResults({});
    setFinished(false);
    setError("");
    const request = kind === "suite" ? api.projectTest.suite() : api.projectTest.preview(kind).then((item) => [item]);
    void request.then((items) => {
      if (!active) return;
      setChecks(items);
      const defaults = previous.current ?? ["test", "typecheck"];
      setSelected(items.map((item) => item.kind).filter((name) => defaults.includes(name)));
    }).catch((e) => { if (active) setError(errorMessage(e)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [review, kind]);

  const chosen = checks.filter((item) => selected.includes(item.kind));
  const failed = chosen.find((item) => results[item.kind]?.status === "failed");
  const passed = chosen.filter((item) => results[item.kind]?.status === "passed").length;
  const busy = current !== null;

  const run = async () => {
    if (!chosen.length || running.current || finished) return;
    running.current = true;
    stopped.current = false;
    previous.current = selected;
    setError("");
    try {
      for (const item of chosen) {
        if (stopped.current) break;
        setCurrent(item.kind);
        const result = await api.projectTest.run(item.token);
        if (!dialog.current?.open) break;
        setResults((prev) => ({ ...prev, [item.kind]: result }));
        onResult(item.kind, result);
        if (result.status !== "passed") break;
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      running.current = false;
      setCurrent(null);
      setStopping(false);
      setFinished(true);
    }
  };

  const stop = async () => {
    stopped.current = true;
    setStopping(true);
    try { await api.projectTest.cancel(); }
    catch (e) { setError(errorMessage(e)); setStopping(false); }
  };

  const open = async (action: () => Promise<void>) => {
    if (opening || running.current) return;
    setOpening(true);
    setError("");
    try { await action(); }
    catch (e) { setError(errorMessage(e)); }
    finally { setOpening(false); }
  };

  const reviewing = !busy && !finished;
  return (
    <dialog ref={dialog} className="modal project-test-dialog" aria-labelledby="project-test-title"
      onCancel={(event) => { event.preventDefault(); if (!running.current && !opening) onClose(); }}>
      <div className="modal-header">
        <h2 className="modal-title" id="project-test-title"><ShieldCheck size={16} />
          {kind === "suite" ? "Verify changes" : "Project " + kind}
        </h2>
        <span className="field-label" role="status">
          {loading ? "Reading scripts…" : current ? (stopping ? "Stopping…" : "Running " + current) :
            finished ? passed + " of " + chosen.length + " passed" : chosen.length + " selected"}
        </span>
      </div>
      <div className="modal-body">
        {checks.length > 0 && <>
          <div className="check-folder">{checks[0].workspace}</div>
          {reviewing && unsaved && <p className="modal-copy">Unsaved edits are excluded. These checks use the files on disk.</p>}
          {reviewing && matchedTests?.length ? (
            <details className="check-impact">
              <summary>{matchedTests.length} potentially affected test files</summary>
              {matchedTests.map((file) => <code key={file}>{file}</code>)}
              <p className="modal-copy">The test script determines which files actually run.</p>
            </details>
          ) : null}
          <section className="check-list" aria-label="Project checks">
            {(reviewing ? checks : chosen).map((item) => {
              const result = results[item.kind];
              const active = current === item.kind;
              return (
                <div className="check-row" key={item.kind}>
                  <label className="check-heading">
                    {reviewing && kind === "suite" && <input type="checkbox" aria-label={"Include " + item.kind}
                      checked={selected.includes(item.kind)} onChange={(event) => setSelected(event.target.checked ?
                        [...selected, item.kind] : selected.filter((name) => name !== item.kind))} />}
                    <code>{item.command}</code>
                    {!reviewing && <span className={"check-pill " + (result?.status ?? "")}>
                      {active ? <Loader2 size={13} /> : result?.status === "passed" ? <CheckCircle2 size={13} /> :
                        result ? <CircleAlert size={13} /> : null}
                      {result ? labels[result.status] : active ? "Running" : finished ? "Skipped" : "Waiting"}
                    </span>}
                  </label>
                  {reviewing && <pre className="check-script">{item.script}</pre>}
                  {result && <>
                    {result.locations.map((frame) => (
                      <button type="button" className="text-button" key={frame.path + ":" + frame.line + ":" + frame.column}
                        disabled={opening || busy} onClick={() => void open(() => onOpenFrame(frame))}>
                        {frame.relative}:{frame.line}:{frame.column}
                      </button>
                    ))}
                    <details open={result.status !== "passed"} className="check-output">
                      <summary>Output{result.exitCode !== null ? " · exit " + result.exitCode : ""}{result.truncated ? " · truncated" : ""}</summary>
                      <pre className="terminal-output">{result.output || "No output."}</pre>
                    </details>
                  </>}
                </div>
              );
            })}
          </section>
          {reviewing && <p className="modal-copy">
            Only run scripts you trust. They can access files and the network. Pre/post hooks are skipped.
            Checks run in order and stop on the first failure or after {Math.round(checks[0].timeoutMs / 1000)} seconds per script.
          </p>}
          {failed && onFixFailure && <p className="modal-copy">Draft a repair with a diagnostic excerpt and reported files. Review it for sensitive details before sending.</p>}
        </>}
        {error && <p role="alert" className="form-message is-error">{error}</p>}
      </div>
      <div className="modal-actions">
        {busy ? <button type="button" className="ghost-button" onClick={() => void stop()} disabled={stopping}>Stop checks</button> : <>
          <button type="button" className="ghost-button" onClick={onClose} disabled={opening} autoFocus>{reviewing ? "Cancel" : "Close"}</button>
          {reviewing && checks.length > 0 && <button type="button" className="primary-button" disabled={!chosen.length} onClick={() => void run()}>
            {kind === "suite" ? "Run selected (" + chosen.length + ")" : "Run npm " + kind}
          </button>}
          {!loading && (finished || !checks.length) && <button type="button" className="ghost-button" disabled={opening}
            onClick={() => setReview((value) => value + 1)}>Review another run</button>}
          {failed && onFixFailure && <button type="button" className="primary-button" disabled={opening}
            onClick={() => void open(() => onFixFailure(failed.kind, results[failed.kind]!))}>
            <Wrench size={13} /> Draft repair
          </button>}
        </>}
      </div>
    </dialog>
  );
}
