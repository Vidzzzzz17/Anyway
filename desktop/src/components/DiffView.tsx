import type { ReactNode } from "react";

type Props = {
  title: string;
  patch: string;
  actions?: ReactNode;
  emptyText?: string;
};

export function DiffView({ title, patch, actions, emptyText = "No changes to show." }: Props) {
  const lines = patch ? patch.split("\n") : [];
  let added = 0;
  let removed = 0;
  for (const line of lines) {
    if (line.startsWith("+") && !line.startsWith("+++")) added += 1;
    if (line.startsWith("-") && !line.startsWith("---")) removed += 1;
  }

  return (
    <div className="diff-view">
      <div className="diff-header">
        <div className="diff-title">{title}</div>
        <div className="diff-stats">
          <span className="diff-added">+{added}</span>
          <span className="diff-removed">-{removed}</span>
        </div>
        <div className="diff-actions">{actions}</div>
      </div>
      {patch ? (
        <div className="diff-body">
          {lines.map((line, index) => {
            let cls = "diff-line";
            if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff ") || line.startsWith("index ")) {
              cls += " is-meta";
            } else if (line.startsWith("@@")) cls += " is-hunk";
            else if (line.startsWith("+")) cls += " is-added";
            else if (line.startsWith("-")) cls += " is-removed";
            return (
              <div className={cls} key={index}>
                <span className="diff-gutter">{index + 1}</span>
                <span className="diff-code">{line || " "}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="diff-empty">{emptyText}</div>
      )}
    </div>
  );
}
