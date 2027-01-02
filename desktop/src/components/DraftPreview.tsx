import { useMemo, useState } from "react";
import { Eye, Monitor, Smartphone, X } from "lucide-react";
import type { ReviewedFile } from "../bridge";

// An inert template keeps the draft out of the app document. Use a fresh
// sandboxed frame, no scripts, no forms, no external resources or navigation.
function layoutSource(html: string, styles: string[]) {
  const template = document.createElement("template");
  template.innerHTML = html;
  for (const node of template.content.querySelectorAll(
    "script,iframe,frame,object,embed,link,meta,base,noscript,svg,math,template,portal"
  )) node.remove();
  for (const node of template.content.querySelectorAll("*")) {
    for (const { name } of Array.from(node.attributes)) {
      if (/^on|^(href|src|srcset|action|formaction|poster|autofocus|background|ping|target|srcdoc)$/i.test(name))
        node.removeAttribute(name);
    }
  }
  const css = styles.join("\n").replace(/<\/style/gi, "<\\/style");
  return '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" ' +
    'content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">' +
    '<style>html{background:white}body{pointer-events:none}*{animation:none!important;transition:none!important}</style>' +
    "<style>" + css + "</style>" + template.innerHTML;
}

export function DraftPreview({ files }: { files: ReviewedFile[] }) {
  const [width, setWidth] = useState<"desktop" | "mobile" | null>(null);
  const [page, setPage] = useState("");
  const pages = files.filter((file) => /\.html?$/i.test(file.fileName));
  const selected = pages.find((file) => file.fileName === page) ??
    pages.find((file) => /[\\/]index\.html?$/i.test(file.fileName)) ?? pages[0];
  const source = useMemo(() => {
    if (!selected || !width) return "";
    return layoutSource(selected.content, files.filter((file) => /\.css$/i.test(file.fileName)).map((file) => file.content));
  }, [selected, files, width]);
  if (!selected) return null;
  return (
    <section className="draft-preview">
      <div className="draft-actions">
        <button type="button" className="chip-button" onClick={() => setWidth(width ? null : "desktop")}>
          {width ? <X size={13} /> : <Eye size={13} />} {width ? "Close layout" : "Preview layout"}
        </button>
        {width && <>
          {pages.length > 1 && <select aria-label="Preview page" value={selected.fileName} onChange={(event) => setPage(event.target.value)}>
            {pages.map((file) => <option key={file.fileName} value={file.fileName}>{file.fileName.split(/[\\/]/).pop()}</option>)}
          </select>}
          <button type="button" className="chip-button" aria-pressed={width === "desktop"} onClick={() => setWidth("desktop")}>
            <Monitor size={13} /> Desktop
          </button>
          <button type="button" className="chip-button" aria-pressed={width === "mobile"} onClick={() => setWidth("mobile")}>
            <Smartphone size={13} /> Phone
          </button>
        </>}
      </div>
      {width && <>
        <div className="draft-stage">
          <iframe title="Proposed layout" sandbox="" referrerPolicy="no-referrer" srcDoc={source}
            className={width} />
        </div>
        <small>Selected HTML and CSS only. Scripts and external assets are disabled.</small>
      </>}
    </section>
  );
}
