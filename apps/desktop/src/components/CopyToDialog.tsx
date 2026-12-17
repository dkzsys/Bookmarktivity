import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { FolderOption } from "@bookmarktivity/core";

interface CopyToDialogProps {
  /** Dialog title, such as "Copy Rust (5 of 9 bookmarks) to…". */
  title: string;
  /** Local folders to offer, the last used first. */
  options: FolderOption[];
  /** Called with the chosen folder's ID, or null for the top level of Local. */
  onChoose: (id: string | null) => void;
  /** Called with the typed text to create a new top-level folder and copy into it. */
  onCreate: (name: string) => void;
  onClose: () => void;
  /** Offers "Local (top level)" first: choosable, or shown disabled because bookmarks need a folder. Left out when not set. */
  topLevel?: "available" | "needsFolder";
  /** Starts on the top level (it was used last) instead of the first folder. */
  startAtTop?: boolean;
}

type Choice = { kind: "top" } | { kind: "folder"; option: FolderOption } | { kind: "create"; name: string };

const TOP_LEVEL_LABEL = "Local (top level)";

/** Picks a local folder to copy into: type to filter by path, arrows to move, Enter to choose. */
export function CopyToDialog({ title, options, onChoose, onCreate, onClose, topLevel, startAtTop = false }: CopyToDialogProps) {
  const titleId = useId();
  const listId = useId();
  const optionId = (index: number) => `${listId}-option-${index}`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<number | null>(null);

  const choices = useMemo<Choice[]>(() => {
    const query = text.trim().toLowerCase();
    const top: Choice[] = topLevel && TOP_LEVEL_LABEL.toLowerCase().includes(query) ? [{ kind: "top" }] : [];
    const matches = options.filter(option => option.path.toLowerCase().includes(query)).map(option => ({ kind: "folder" as const, option }));
    return [...top, ...matches, ...(text.trim() ? [{ kind: "create" as const, name: text.trim() }] : [])];
  }, [options, text, topLevel]);
  const selectable = (index: number) => index >= 0 && index < choices.length && (choices[index].kind !== "top" || topLevel === "available");
  const firstSelectable = (from: number, step: 1 | -1) => {
    for (let i = 0, index = from; i < choices.length; i++, index = (index + step + choices.length) % choices.length) if (selectable(index)) return index;
    return -1;
  };
  // Until the user moves, the highlight rests on the last used place: the top level, or else the first folder.
  const resting = () => {
    const firstFolder = choices.findIndex(choice => choice.kind === "folder");
    if (!text.trim() && !(startAtTop && selectable(0)) && firstFolder >= 0) return firstFolder;
    return firstSelectable(0, 1);
  };
  const activeIndex = picked !== null && selectable(picked) ? picked : resting();

  // Focus moves in as the dialog opens (autoFocus), so even an immediate Escape reaches it.
  useEffect(() => {
    const previous = document.activeElement === inputRef.current ? null : document.activeElement as HTMLElement | null;
    return () => { if (previous?.isConnected) previous.focus(); };
  }, []);
  useEffect(() => { document.getElementById(optionId(activeIndex))?.scrollIntoView?.({ block: "nearest" }); });

  const choose = (index: number) => {
    const choice = choices[index];
    if (!choice || !selectable(index)) return;
    if (choice.kind === "top") onChoose(null);
    else if (choice.kind === "folder") onChoose(choice.option.id);
    else onCreate(choice.name);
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
    if (event.target !== inputRef.current || activeIndex < 0) return;
    const last = choices.length - 1;
    const moves: Record<string, number> = {
      ArrowDown: firstSelectable(activeIndex >= last ? 0 : activeIndex + 1, 1),
      ArrowUp: firstSelectable(activeIndex <= 0 ? last : activeIndex - 1, -1),
      PageDown: firstSelectable(Math.min(last, activeIndex + 8), -1),
      PageUp: firstSelectable(Math.max(0, activeIndex - 8), 1)
    };
    if (event.key in moves) { event.preventDefault(); setPicked(moves[event.key]); return; }
    if (event.key === "Enter") { event.preventDefault(); choose(activeIndex); }
  };

  return <div className="modal-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="dialog copy-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={onKeyDown}>
      <h2 id={titleId}>{title}</h2>
      <label className="dialog-field">Folder
        <input ref={inputRef} autoFocus type="text" role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls={listId}
          aria-activedescendant={activeIndex >= 0 ? optionId(activeIndex) : undefined} autoCorrect="off" autoCapitalize="off" spellCheck={false}
          placeholder="Type to filter or name a new folder" value={text} onChange={event => { setText(event.target.value); setPicked(null); }} />
      </label>
      <ul className="copy-options" id={listId} role="listbox" aria-label="Local folders">
        {choices.map((choice, index) => <li key={choice.kind === "folder" ? choice.option.id : choice.kind} id={optionId(index)} role="option" aria-selected={index === activeIndex}
          aria-disabled={selectable(index) ? undefined : true}
          className={[index === activeIndex && "active", choice.kind !== "folder" && choice.kind, !selectable(index) && "disabled"].filter(Boolean).join(" ")}
          onPointerDown={event => event.preventDefault()} onPointerMove={() => { if (selectable(index)) setPicked(index); }} onClick={() => choose(index)}>
          {choice.kind === "top"
            ? <><span className="top-label">{TOP_LEVEL_LABEL}</span>{topLevel === "needsFolder" && <span className="top-hint">Bookmarks need a folder</span>}</>
            : choice.kind === "folder" ? choice.option.path : `Create folder "${choice.name}"`}
        </li>)}
      </ul>
      {!options.length && !text.trim() && <p className="dialog-description">No local folders yet. Type a name to create one.</p>}
      <div className="dialog-actions"><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
    </div>
  </div>;
}
