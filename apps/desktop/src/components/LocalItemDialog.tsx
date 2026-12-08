import { useEffect, useId, useRef, useState } from "react";
import type { Bookmark, Folder, Item } from "@bookmarktivity/core";
import { urlProblem, withScheme } from "../local";

export type LocalDialogState =
  | { mode: "newFolder"; parentId: string | null; parentName: string | null }
  | { mode: "newBookmark"; parentId: string; parentName: string }
  | { mode: "rename"; item: Folder }
  | { mode: "editBookmark"; item: Bookmark }
  | { mode: "delete"; item: Item; folders: number; bookmarks: number };

export interface LocalDialogValues { name: string; url: string }

interface LocalItemDialogProps {
  state: LocalDialogState;
  /** Resolves to an error message to show, or null when the change was saved. */
  onSubmit: (values: LocalDialogValues) => Promise<string | null>;
  onClose: () => void;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function copyFor(state: LocalDialogState): { title: string; description: string; action: string } {
  switch (state.mode) {
    case "newFolder": return { title: "New folder", description: state.parentName ? `Inside ${state.parentName}.` : "At the top of your local folders.", action: "Create folder" };
    case "newBookmark": return { title: "New bookmark", description: `In ${state.parentName}.`, action: "Add bookmark" };
    case "rename": return { title: "Rename folder", description: state.item.name, action: "Rename" };
    case "editBookmark": return { title: "Edit bookmark", description: state.item.name, action: "Save" };
    case "delete": {
      const { item, folders, bookmarks } = state;
      const contents = item.kind === "folder" && (folders || bookmarks)
        ? ` It contains ${[bookmarks && plural(bookmarks, "bookmark", "bookmarks"), folders && plural(folders, "folder", "folders")].filter(Boolean).join(" and ")}, which will be deleted too.`
        : "";
      return { title: `Delete ${item.kind}`, description: `Delete “${item.name}”?${contents} This can't be undone in the app yet.`, action: "Delete" };
    }
  }
}

/** A small modal for naming local folders, editing bookmarks, and confirming deletes. */
export function LocalItemDialog({ state, onSubmit, onClose }: LocalItemDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const ref = useRef<HTMLFormElement>(null);
  const initial = state.mode === "rename" || state.mode === "editBookmark" ? state.item : null;
  const [name, setName] = useState(initial?.name ?? "");
  const [url, setUrl] = useState(initial?.kind === "bookmark" ? initial.url : "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const hasName = state.mode !== "delete";
  const hasUrl = state.mode === "newBookmark" || state.mode === "editBookmark";
  const { title, description, action } = copyFor(state);

  // Return focus to the control that opened the dialog, if it is still there.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    return () => { if (previous?.isConnected) previous.focus(); };
  }, []);
  const selectOnFocus = (event: React.FocusEvent<HTMLInputElement>) => event.currentTarget.select();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const finalUrl = hasUrl ? withScheme(url) : "";
    if (hasUrl) {
      const problem = urlProblem(finalUrl);
      if (problem) { setError(problem); return; }
      setUrl(finalUrl);
    }
    if (hasName && !hasUrl && !name.trim()) { setError("Enter a folder name."); return; }
    setSaving(true);
    const message = await onSubmit({ name, url: finalUrl });
    setSaving(false);
    if (message) setError(message);
  };

  const keepFocusInside = (event: React.KeyboardEvent<HTMLFormElement>) => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); return; }
    if (event.key !== "Tab") return;
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>("input, button:not(:disabled)")];
    const index = controls.indexOf(document.activeElement as HTMLElement);
    const next = event.shiftKey ? (index <= 0 ? controls.length - 1 : index - 1) : (index + 1) % controls.length;
    event.preventDefault();
    controls[next]?.focus();
  };

  return <div className="modal-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <form className="dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId} ref={ref} onSubmit={event => void submit(event)} onKeyDown={keepFocusInside}>
      <h2 id={titleId}>{title}</h2>
      <p id={descriptionId} className="dialog-description">{description}</p>
      {hasUrl && <label className="dialog-field">Address<input name="url" autoFocus onFocus={selectOnFocus} type="text" inputMode="url" autoCorrect="off" autoCapitalize="off" spellCheck={false} placeholder="https://example.com" value={url} onChange={event => { setUrl(event.target.value); setError(null); }} /></label>}
      {hasName && <label className="dialog-field">Name<input name="name" autoFocus={!hasUrl} onFocus={selectOnFocus} type="text" autoCorrect="off" spellCheck={false} placeholder={hasUrl ? "Uses the address if left empty" : "Folder name"} value={name} onChange={event => { setName(event.target.value); setError(null); }} /></label>}
      {error && <p className="settings-note error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="btn" autoFocus={state.mode === "delete"} onClick={onClose}>Cancel</button>
        <button type="submit" className={`btn ${state.mode === "delete" ? "btn-danger" : "btn-primary"}`} disabled={saving}>{action}</button>
      </div>
    </form>
  </div>;
}
