import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Code2, Monitor, RotateCw, Smartphone, Tablet, Terminal, MousePointer2, Play, StopCircle } from "lucide-react";
import type { PreviewState } from "../bridge";

type GuestView = HTMLElement & {
  reload: () => void;
  loadURL: (url: string) => void;
  executeJavaScript: (code: string) => Promise<unknown>;
};

type GuestEvent = Event & {
  message?: string;
  level?: number;
  line?: number;
  sourceId?: string;
  url?: string;
  errorDescription?: string;
  errorCode?: number;
};

export type SelectedElement = {
  tag: string;
  selector: string;
  text: string;
  html: string;
  attributes: Record<string, string>;
};

type Props = {
  rootName: string | null;
  state: PreviewState;
  onStart: () => void;
  onStop: () => void;
  onBackChat: () => void;
  onOpenEditor: () => void;
  onElementSelect: (element: SelectedElement) => void;
};

const SELECT_PREFIX = "__ANYWAY_PREVIEW_SELECTION__";
const selectionScript = `(() => {
  if (window.__anywayPreviewSelectionInstalled) return;
  window.__anywayPreviewSelectionInstalled = true;
  let active = false;
  let hovered = null;
  let previousOutline = "";
  const selectorFor = (element) => {
    if (element.id) return "#" + CSS.escape(element.id);
    const parts = [];
    let current = element;
    while (current && current.nodeType === 1 && current !== document.body && parts.length < 5) {
      let part = current.tagName.toLowerCase();
      if (current.classList.length) part += "." + [...current.classList].slice(0, 2).map(CSS.escape).join(".");
      const parent = current.parentElement;
      if (parent) {
        const siblings = [...parent.children].filter((node) => node.tagName === current.tagName);
        if (siblings.length > 1) part += ":nth-of-type(" + (siblings.indexOf(current) + 1) + ")";
      }
      parts.unshift(part);
      current = parent;
    }
    return parts.join(" > ");
  };
  const clearHover = () => {
    if (hovered) hovered.style.outline = previousOutline;
    hovered = null;
  };
  document.addEventListener("mousemove", (event) => {
    if (!active) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target || target === document.documentElement || target === document.body) return;
    if (target === hovered) return;
    clearHover();
    hovered = target;
    previousOutline = target.style.outline;
    target.style.outline = "2px solid #3b6df6";
  }, true);
  document.addEventListener("click", (event) => {
    if (!active) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    const element = target.closest("body *") || target;
    const attributes = {};
    for (const attribute of [...element.attributes].slice(0, 12)) {
      attributes[attribute.name] = attribute.value.slice(0, 240);
    }
    const selected = {
      tag: element.tagName.toLowerCase(),
      selector: selectorFor(element),
      text: (element.innerText || element.textContent || "").trim().slice(0, 600),
      html: element.outerHTML.slice(0, 1800),
      attributes
    };
    active = false;
    document.documentElement.style.cursor = "";
    clearHover();
    console.log("__ANYWAY_PREVIEW_SELECTION__" + JSON.stringify(selected));
  }, true);
  window.__anywaySetPreviewSelectMode = (enabled) => {
    active = !!enabled;
    document.documentElement.style.cursor = active ? "crosshair" : "";
    if (!active) clearHover();
  };
})()`;

export function PreviewPanel({ rootName, state, onStart, onStop, onBackChat, onOpenEditor, onElementSelect }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const guest = useRef<GuestView | null>(null);
  const [viewport, setViewport] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [selecting, setSelecting] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [consoleLines, setConsoleLines] = useState<string[]>([]);

  useEffect(() => {
    setSelecting(false);
    guest.current?.executeJavaScript("window.__anywaySetPreviewSelectMode?.(false)").catch(() => {});
  }, [state.url]);

  useEffect(() => {
    if (!host.current || state.status !== "running" || !state.url) return;
    const view = document.createElement("webview") as GuestView;
    view.setAttribute("src", state.url);
    view.setAttribute("webpreferences", "contextIsolation=yes,nodeIntegration=no,sandbox=yes");
    // Disallow popups by leaving the boolean allowpopups attribute unset.
    view.className = "preview-webview";
    const onReady = () => {
      view.executeJavaScript(selectionScript).catch(() => {});
      view.executeJavaScript("window.__anywaySetPreviewSelectMode?.(false)").catch(() => {});
    };
    const onConsole = (event: Event) => {
      const detail = event as GuestEvent;
      const message = String(detail.message ?? "");
      if (message.startsWith(SELECT_PREFIX)) {
        try {
          onElementSelect(JSON.parse(message.slice(SELECT_PREFIX.length)) as SelectedElement);
          setSelecting(false);
        } catch {
          setConsoleLines((items) => [...items.slice(-99), "Could not read the selected element context."]);
        }
        return;
      }
      if (message) {
        const prefix = detail.level === 2 ? "WARN" : detail.level === 3 ? "ERROR" : "LOG";
        setConsoleLines((items) => [...items.slice(-99), "[" + prefix + "] " + message]);
      }
    };
    const onFailure = (event: Event) => {
      const detail = event as GuestEvent;
      const reason = detail.errorDescription || detail.message;
      if (reason) setConsoleLines((items) => [...items.slice(-99), "[LOAD " + (detail.errorCode ?? "") + "] " + reason]);
    };
    const onNavigate = (event: Event) => {
      const detail = event as GuestEvent;
      if (!detail.url) return;
      try {
        if (new URL(detail.url).origin !== new URL(state.url!).origin) event.preventDefault();
      } catch {
        event.preventDefault();
      }
    };
    view.addEventListener("dom-ready", onReady);
    view.addEventListener("console-message", onConsole);
    view.addEventListener("did-fail-load", onFailure);
    view.addEventListener("will-navigate", onNavigate);
    host.current.replaceChildren(view);
    guest.current = view;
    return () => {
      view.removeEventListener("dom-ready", onReady);
      view.removeEventListener("console-message", onConsole);
      view.removeEventListener("did-fail-load", onFailure);
      view.removeEventListener("will-navigate", onNavigate);
      try { view.remove(); } catch {}
      if (guest.current === view) guest.current = null;
    };
  }, [state.status, state.url, onElementSelect]);

  const toggleSelection = () => {
    const next = !selecting;
    setSelecting(next);
    guest.current?.executeJavaScript("window.__anywaySetPreviewSelectMode?.(" + (next ? "true" : "false") + ")").catch(() => {});
  };

  const width = viewport === "mobile" ? 390 : viewport === "tablet" ? 768 : undefined;
  const allLogs = [...state.output.map((line) => "[" + (line.stream === "err" ? "SERVER ERR" : "SERVER") + "] " + line.text), ...consoleLines];

  return (
    <section className="preview-panel">
      <header className="preview-toolbar">
        <div className="preview-toolbar-title">
          <span className={"preview-status-dot is-" + state.status} />
          <strong>Build preview</strong>
          <span className="preview-project-name">{rootName ?? "No project"}</span>
        </div>
        <div className="preview-toolbar-actions">
          {state.status === "running" && state.url ? (
            <>
              <div className="preview-viewport-control" aria-label="Preview viewport">
                <button type="button" className={viewport === "desktop" ? "is-active" : ""} title="Desktop" onClick={() => setViewport("desktop")}><Monitor size={14} /></button>
                <button type="button" className={viewport === "tablet" ? "is-active" : ""} title="Tablet" onClick={() => setViewport("tablet")}><Tablet size={14} /></button>
                <button type="button" className={viewport === "mobile" ? "is-active" : ""} title="Mobile" onClick={() => setViewport("mobile")}><Smartphone size={14} /></button>
              </div>
              <button type="button" className={"preview-tool-button" + (selecting ? " is-active" : "")} title="Select an element to send context to Anyway" onClick={toggleSelection}>
                <MousePointer2 size={14} />
                <span>{selecting ? "Selecting…" : "Select element"}</span>
              </button>
              <button type="button" className="preview-tool-button" title="Reload preview" onClick={() => guest.current?.reload()}><RotateCw size={14} /></button>
              <button type="button" className="preview-tool-button" title="Stop preview" onClick={onStop}><StopCircle size={14} /></button>
            </>
          ) : state.status === "starting" ? (
            <button type="button" className="preview-tool-button" onClick={onStop}>Cancel start</button>
          ) : (
            <button type="button" className="preview-start-button" onClick={onStart} disabled={state.status === "stopping" || !rootName}>
              <Play size={12} /> Start preview
            </button>
          )}
          <button type="button" className="preview-tool-button" onClick={() => setLogsOpen((open) => !open)} title="Toggle console output">
            <Terminal size={14} />
            <span>Console</span>
            {allLogs.length ? <span className="preview-log-count">{allLogs.length}</span> : null}
          </button>
          <button type="button" className="preview-tool-button" title="Back to chat" onClick={onBackChat}><ArrowLeft size={14} /></button>
          <button type="button" className="preview-tool-button" title="Open editor" onClick={onOpenEditor}><Code2 size={14} /></button>
        </div>
      </header>

      {state.status === "running" && state.url ? (
        <div className="preview-stage">
          <div className={"preview-device is-" + viewport} style={width ? { width: "min(" + width + "px, 100%)" } : undefined}>
            <div className="preview-address-bar">
              <span>{state.kind === "static" ? "Local preview · index.html" : state.url}</span>
              <button type="button" title="Reload" onClick={() => guest.current?.reload()}><RotateCw size={12} /></button>
            </div>
            <div className="preview-webview-host" ref={host} />
          </div>
        </div>
      ) : (
        <div className="preview-empty">
          <div className="preview-empty-icon"><Monitor size={19} /></div>
          <h2>{state.status === "starting" ? "Starting your app" : state.status === "stopping" ? "Stopping preview" : "Your app preview"}</h2>
          <p>{state.error ?? (state.status === "starting" ? "Waiting for the local preview to respond." : state.status === "stopping" ? "Closing the local development server." : "Preview a local index.html or start your project’s dev script.")}</p>
          {state.status === "stopped" || state.status === "error" ? (
            <button type="button" className="preview-start-button" onClick={onStart} disabled={!rootName}><Play size={12} /> Start local preview</button>
          ) : null}
        </div>
      )}

      {logsOpen ? (
        <div className="preview-console">
          <div className="preview-console-head">
            <span>Console output</span>
            <button type="button" className="text-button" onClick={() => setConsoleLines([])}>Clear browser logs</button>
          </div>
          <div className="preview-console-lines">
            {allLogs.length ? allLogs.slice(-120).map((line, index) => <div className="preview-console-line" key={index + "-" + line}>{line}</div>) : <div className="preview-console-empty">No output yet.</div>}
          </div>
        </div>
      ) : null}
    </section>
  );
}
