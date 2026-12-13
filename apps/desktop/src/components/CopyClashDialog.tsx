import { useEffect, useId, useRef, useState } from "react";
import type { ClashChoice } from "@bookmarktivity/core";

interface CopyClashDialogProps {
  /** The copied folder's name. */
  name: string;
  /** How many more clashes follow this one; Apply to all is offered only when some do. */
  remaining: number;
  onAnswer: (choice: ClashChoice, applyToAll: boolean) => void;
  onCancel: () => void;
}

/** Asks what to do when a copied folder's name is already taken in the target. Merge has focus. */
export function CopyClashDialog({ name, remaining, onAnswer, onCancel }: CopyClashDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const mergeRef = useRef<HTMLButtonElement>(null);
  const [applyToAll, setApplyToAll] = useState(false);
  useEffect(() => { const frame = requestAnimationFrame(() => mergeRef.current?.focus()); return () => cancelAnimationFrame(frame); }, [name]);
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onCancel(); return; }
    if (event.key !== "Tab") return;
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>("input, button")];
    const index = controls.indexOf(document.activeElement as HTMLElement);
    event.preventDefault();
    controls[event.shiftKey ? (index <= 0 ? controls.length - 1 : index - 1) : (index + 1) % controls.length]?.focus();
  };
  return <div className="modal-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) onCancel(); }}>
    <div className="dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId} onKeyDown={onKeyDown}>
      <h2 id={titleId}>A folder named "{name}" is already there</h2>
      <p id={descriptionId} className="dialog-description">Merge adds only what is missing. Keep both adds a separate, numbered folder.</p>
      {remaining > 0 && <label className="dialog-check"><input type="checkbox" checked={applyToAll} onChange={event => setApplyToAll(event.target.checked)} />Apply to all</label>}
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="button" className="btn" onClick={() => onAnswer("keepBoth", applyToAll)}>Keep both</button>
        <button type="button" className="btn btn-primary" ref={mergeRef} onClick={() => onAnswer("merge", applyToAll)}>Merge</button>
      </div>
    </div>
  </div>;
}
