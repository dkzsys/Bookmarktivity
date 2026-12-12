import { useId } from "react";

export interface ConfirmState {
  title: string;
  description: string;
  action: string;
  onConfirm: () => void;
}

/** A small modal that asks before an action. Cancel has focus, so Enter or Escape is safe. */
export function ConfirmDialog({ state, onClose }: { state: ConfirmState; onClose: () => void }) {
  const titleId = useId();
  const descriptionId = useId();
  const keepFocusInside = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); return; }
    if (event.key !== "Tab") return;
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>("button")];
    const index = controls.indexOf(document.activeElement as HTMLElement);
    const next = event.shiftKey ? (index <= 0 ? controls.length - 1 : index - 1) : (index + 1) % controls.length;
    event.preventDefault();
    controls[next]?.focus();
  };
  return <div className="modal-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId} onKeyDown={keepFocusInside}>
      <h2 id={titleId}>{state.title}</h2>
      <p id={descriptionId} className="dialog-description">{state.description}</p>
      <div className="dialog-actions">
        <button type="button" className="btn" autoFocus onClick={onClose}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={() => { onClose(); state.onConfirm(); }}>{state.action}</button>
      </div>
    </div>
  </div>;
}
