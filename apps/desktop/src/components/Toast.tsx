import { useCallback, useEffect, useRef, useState } from "react";

const visibleFor = 2600;
/** A toast with a button, such as Undo, stays long enough to reach it. */
const visibleWithActionFor = 6000;

/** A button on a toast, such as Undo. */
export interface ToastAction { label: string; run: () => void }

/** A short-lived message. `notify` replaces any message still showing and restarts its timer. */
export function useToast(): { message: string; action: ToastAction | null; notify: (message: string, action?: ToastAction) => void } {
  const [toast, setToast] = useState<{ message: string; action: ToastAction | null }>({ message: "", action: null });
  const timer = useRef<number | null>(null);
  const notify = useCallback((message: string, action?: ToastAction) => {
    setToast({ message, action: action ?? null });
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast({ message: "", action: null }), action ? visibleWithActionFor : visibleFor);
  }, []);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  return { ...toast, notify };
}

/** The message is announced; its button can be reached with the keyboard but never takes focus. */
export function Toast({ message, action }: { message: string; action?: ToastAction | null }) {
  if (!message) return null;
  return <div className="toast-bar">
    <div className="toast" role="status">{message}</div>
    {action && <button type="button" className="toast-action" onClick={action.run}>{action.label}</button>}
  </div>;
}
