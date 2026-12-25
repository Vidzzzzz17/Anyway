import { useState } from "react";
import { Copy, Minus, Square, X } from "lucide-react";

export type MenuItem = {
  label: string;
  shortcut?: string;
  onSelect?: () => void;
  disabled?: boolean;
  separator?: boolean;
};

export type Menu = { label: string; items: MenuItem[] };

type Props = {
  title: string;
  subtitle?: string;
  maximized: boolean;
  menus: Menu[];
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
};

export function TitleBar({ title, subtitle, maximized, menus, onMinimize, onToggleMaximize, onClose }: Props) {
  const [open, setOpen] = useState<string | null>(null);

  return (
    <header className="titlebar">
      <div className="titlebar-left">
        <img className="titlebar-logo" src="./icon.png" alt="" draggable={false} />
        <nav className="menubar">
          {menus.map((menu) => (
            <div className="menu-root" key={menu.label}>
              <button
                type="button"
                className={`menu-trigger${open === menu.label ? " is-open" : ""}`}
                onClick={() => setOpen(open === menu.label ? null : menu.label)}
                onMouseEnter={() => open && setOpen(menu.label)}
              >
                {menu.label}
              </button>
              {open === menu.label ? (
                <>
                  <div className="menu-backdrop" onClick={() => setOpen(null)} />
                  <div className="menu-dropdown" role="menu">
                    {menu.items.map((item, index) =>
                      item.separator ? (
                        <div className="menu-separator" key={`sep-${index}`} />
                      ) : (
                        <button
                          type="button"
                          className="menu-item"
                          key={item.label}
                          disabled={item.disabled}
                          onClick={() => {
                            setOpen(null);
                            item.onSelect?.();
                          }}
                        >
                          <span>{item.label}</span>
                          {item.shortcut ? <kbd>{item.shortcut}</kbd> : null}
                        </button>
                      ),
                    )}
                  </div>
                </>
              ) : null}
            </div>
          ))}
        </nav>
      </div>
      <div className="titlebar-center">
        <span className="titlebar-title">{title}</span>
        {subtitle ? <span className="titlebar-subtitle">{subtitle}</span> : null}
      </div>
      <div className="titlebar-controls">
        <button type="button" className="chrome-button" title="Minimize" onClick={onMinimize}>
          <Minus size={14} strokeWidth={1.6} />
        </button>
        <button
          type="button"
          className="chrome-button"
          title={maximized ? "Restore" : "Maximize"}
          onClick={onToggleMaximize}
        >
          {maximized ? <Copy size={12} strokeWidth={1.6} /> : <Square size={11} strokeWidth={1.6} />}
        </button>
        <button type="button" className="chrome-button is-close" title="Close" onClick={onClose}>
          <X size={15} strokeWidth={1.6} />
        </button>
      </div>
    </header>
  );
}
