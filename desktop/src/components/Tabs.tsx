import { FileText, X } from "lucide-react";
import { baseName, languageOf } from "../bridge";
import type { Tab } from "../types";

type Props = {
  tabs: Tab[];
  activePath: string | null;
  onSelect: (path: string) => void;
  onClose: (path: string) => void;
};

function iconTone(filePath: string) {
  const lang = languageOf(filePath);
  if (lang.startsWith("TypeScript")) return "tone-blue";
  if (lang.startsWith("JavaScript")) return "tone-yellow";
  if (lang === "CSS" || lang === "SCSS") return "tone-pink";
  if (lang === "HTML") return "tone-orange";
  if (lang === "Markdown" || lang === "MDX") return "tone-sky";
  if (lang === "Python") return "tone-teal";
  return "tone-muted";
}

export function Tabs({ tabs, activePath, onSelect, onClose }: Props) {
  if (tabs.length === 0) return null;
  return (
    <div className="tabbar">
      <div className="tabbar-scroll">
        {tabs.map((tab) => {
          const dirty = tab.content !== tab.saved;
          return (
            <div
              key={tab.path}
              className={`tab${tab.path === activePath ? " is-active" : ""}`}
              role="tab"
              aria-selected={tab.path === activePath}
              tabIndex={0}
              onMouseDown={(event) => {
                if (event.button === 1) {
                  event.preventDefault();
                  onClose(tab.path);
                }
              }}
              onClick={() => onSelect(tab.path)}
              title={tab.path}
            >
              <FileText size={14} className={iconTone(tab.path)} />
              <span className="tab-title">{baseName(tab.path)}</span>
              {dirty ? <span className="tab-dirty" /> : null}
              <button
                type="button"
                className="tab-close"
                title="Close (Ctrl+W)"
                onClick={(event) => {
                  event.stopPropagation();
                  onClose(tab.path);
                }}
              >
                <X size={13} />
              </button>
            </div>
          );
        })}
      </div>
      <div className="tabbar-fill" />
    </div>
  );
}
