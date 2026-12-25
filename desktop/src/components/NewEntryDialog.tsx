import { useEffect, useState } from "react";
import { FilePlus, FolderPlus, X } from "lucide-react";

type Props = {
  open: boolean;
  type: "file" | "dir";
  onClose: () => void;
  onCreate: (name: string) => Promise<void>;
};

export function NewEntryDialog({ open, type, onClose, onCreate }: Props) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setName("");
      setError("");
      setBusy(false);
    }
  }, [open, type]);

  if (!open) return null;

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter a name.");
      return;
    }
    if (/[\\/:*?"<>|]/.test(trimmed) || trimmed === "." || trimmed === "..") {
      setError("Names cannot contain \\ / : * ? \" < > |");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onCreate(trimmed);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': Error: /, "") : "Could not create the item.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="modal small" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            {type === "file" ? <FilePlus size={16} /> : <FolderPlus size={16} />}
            <span>{type === "file" ? "New file" : "New folder"}</span>
          </div>
          <button type="button" className="icon-button" onClick={onClose} title="Close">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <label className="field-label" htmlFor="new-entry-name">
            {type === "file" ? "File name, including extension" : "Folder name"}
          </label>
          <input
            id="new-entry-name"
            autoFocus
            value={name}
            spellCheck={false}
            placeholder={type === "file" ? "notes.md" : "components"}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") submit();
              if (event.key === "Escape") onClose();
            }}
          />
          {error ? <div className="form-message is-error">{error}</div> : null}
          <div className="modal-actions">
            <button type="button" className="ghost-button" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="primary-button" onClick={submit} disabled={busy}>
              Create
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
