import { useEffect, useRef } from "react";
import type { MenuAction, MenuActionId } from "../resultActions";

interface ContextMenuProps {
  /** Accessible name, such as "Actions for Project plan". */
  label: string;
  x: number;
  y: number;
  actions: MenuAction[];
  onAction: (action: MenuActionId) => void;
  /** Called when the pointer goes down outside the menu. Escape is handled by the app's key handler. */
  onDismiss: () => void;
}

/** A positioned action menu: focuses its first item, moves with the arrow keys, Home and End, keeps Tab inside, and closes on an outside click. */
export function ContextMenu({ label, x, y, actions, onAction, onDismiss }: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  useEffect(() => {
    const frame = requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus());
    const outside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) dismiss.current();
    };
    document.addEventListener("pointerdown", outside);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", outside);
    };
  }, [label, x, y]);

  const moveFocus = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Tab") { event.preventDefault(); return; }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    event.stopPropagation();
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=menuitem]")];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (index + (event.key === "ArrowDown" ? 1 : buttons.length - 1)) % buttons.length;
    buttons[next]?.focus();
  };

  return <div className="menu result-context-menu" role="menu" aria-label={label} ref={ref} style={{ left: x, top: y }} onKeyDown={moveFocus}>
    {actions.map(action => <div key={action.id} role="none">
      {action.separatorBefore && <div className="menu-rule" role="separator" />}
      <button type="button" role="menuitem" onClick={() => onAction(action.id)}>{action.label}{action.shortcut && <span className="key">{action.shortcut}</span>}</button>
    </div>)}
  </div>;
}
