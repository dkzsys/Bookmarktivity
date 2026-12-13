import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { FolderOption } from "@bookmarktivity/core";

interface CopyToDialogProps {
  /** Dialog title, such as "Copy Rust (5 of 9 bookmarks) to…". */
  title: string;
  /** Local folders to offer, the last used first. */
  options: FolderOption[];
  onChoose: (id: string) => void;
  /** Called with the typed text to create a new top-level folder and copy into it. */
  onCreate: (name: string) => void;
  onClose: () => void;
}

type Choice = { kind: "folder"; option: FolderOption } | { kind: "create"; name: string };

/** Picks a local folder to copy into: type to filter by path, arrows to move, Enter to choose. */
export function CopyToDialog({ title, options, onChoose, onCreate, onClose }: CopyToDialogProps) {
  const titleId = useId();
  const listId = useId();
  const optionId = (index: number) => `${listId}-option-${index}`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);

  const choices = useMemo<Choice[]>(() => {
    const query = text.trim().toLowerCase();
    const matches = options.filter(option => option.path.toLowerCase().includes(query)).map(option => ({ kind: "folder" as const, option }));
    return text.trim() ? [...matches, { kind: "create" as const, name: text.trim() }] : matches;
  }, [options, text]);
  const activeIndex = Math.min(active, choices.length - 1);

  // Focus moves in as the dialog opens (autoFocus), so even an immediate Escape reaches it.
  useEffect(() => {
    const previous = document.activeElement === inputRef.current ? null : document.activeElement as HTMLElement | null;
    return () => { if (previous?.isConnected) previous.focus(); };
  }, []);
  useEffect(() => { document.getElementById(optionId(activeIndex))?.scrollIntoView?.({ block: "nearest" }); });

  const choose = (choice: Choice | undefined) => {
    if (!choice) return;
    if (choice.kind === "folder") onChoose(choice.option.id); else onCreate(choice.name);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); return; }
    if (event.key === "Tab") {
      const controls = [...event.currentTarget.querySelectorAll<HTMLElement>("input, button")];
      const index = controls.indexOf(document.activeElement as HTMLElement);
      event.preventDefault();
      controls[event.shiftKey ? (index <= 0 ? controls.length - 1 : index - 1) : (index + 1) % controls.length]?.focus();
      return;
    }
    if (event.target !== inputRef.current || !choices.length) return;
    const last = choices.length - 1;
    const moves: Record<string, number> = { ArrowDown: activeIndex >= last ? 0 : activeIndex + 1, ArrowUp: activeIndex <= 0 ? last : activeIndex - 1, PageDown: Math.min(last, activeIndex + 8), PageUp: Math.max(0, activeIndex - 8) };
    if (event.key in moves) { event.preventDefault(); setActive(moves[event.key]); return; }
    if (event.key === "Enter") { event.preventDefault(); choose(choices[activeIndex]); }
  };

  return <div className="modal-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="dialog copy-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={onKeyDown}>
      <h2 id={titleId}>{title}</h2>
      <label className="dialog-field">Folder
        <input ref={inputRef} autoFocus type="text" role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls={listId}
          aria-activedescendant={choices.length ? optionId(activeIndex) : undefined} autoCorrect="off" autoCapitalize="off" spellCheck={false}
          placeholder="Type to filter or name a new folder" value={text} onChange={event => { setText(event.target.value); setActive(0); }} />
      </label>
      <ul className="copy-options" id={listId} role="listbox" aria-label="Local folders">
        {choices.map((choice, index) => <li key={choice.kind === "folder" ? choice.option.id : "create"} id={optionId(index)} role="option" aria-selected={index === activeIndex}
          className={`${index === activeIndex ? "active" : ""} ${choice.kind === "create" ? "create" : ""}`}
          onPointerDown={event => event.preventDefault()} onPointerMove={() => setActive(index)} onClick={() => choose(choice)}>
          {choice.kind === "folder" ? choice.option.path : `Create folder "${choice.name}"`}
        </li>)}
      </ul>
      {!options.length && !text.trim() && <p className="dialog-description">No local folders yet. Type a name to create one.</p>}
      <div className="dialog-actions"><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
    </div>
  </div>;
}
