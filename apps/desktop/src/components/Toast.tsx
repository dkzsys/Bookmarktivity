import { useCallback, useEffect, useRef, useState } from "react";

const visibleFor = 2600;

/** A short-lived message. `notify` replaces any message still showing and restarts its timer. */
export function useToast(): { message: string; notify: (message: string) => void } {
  const [message, setMessage] = useState("");
  const timer = useRef<number | null>(null);
  const notify = useCallback((next: string) => {
    setMessage(next);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(""), visibleFor);
  }, []);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  return { message, notify };
}

export function Toast({ message }: { message: string }) {
  return message ? <div className="toast" role="status">{message}</div> : null;
}
