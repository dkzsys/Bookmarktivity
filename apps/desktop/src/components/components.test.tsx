import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ContextMenu } from "./ContextMenu";
import { Toast, useToast } from "./Toast";

const actions = [
  { id: "open" as const, label: "Open" },
  { id: "copy" as const, label: "Copy URL" },
  { id: "expandAll" as const, label: "Expand all", separatorBefore: true }
];

describe("ContextMenu", () => {
  it("focuses the first item, then moves with arrows, Home and End", async () => {
    render(<ContextMenu label="Actions for Plan" x={10} y={20} actions={actions} onAction={() => {}} onDismiss={() => {}} />);
    const menu = screen.getByRole("menu", { name: "Actions for Plan" });
    const items = screen.getAllByRole("menuitem");
    await vi.waitFor(() => expect(document.activeElement).toBe(items[0]));
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(menu, { key: "End" });
    expect(document.activeElement).toBe(items[2]);
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(document.activeElement).toBe(items[2]);
    fireEvent.keyDown(menu, { key: "Home" });
    expect(document.activeElement).toBe(items[0]);
    expect(screen.getAllByRole("separator")).toHaveLength(1);
  });

  it("reports the chosen action and dismisses on an outside pointer press only", () => {
    const onAction = vi.fn();
    const onDismiss = vi.fn();
    render(<ContextMenu label="Actions" x={0} y={0} actions={actions} onAction={onAction} onDismiss={onDismiss} />);
    fireEvent.pointerDown(screen.getByRole("menuitem", { name: "Copy URL" }));
    expect(onDismiss).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("menuitem", { name: "Copy URL" }));
    expect(onAction).toHaveBeenCalledWith("copy");
    fireEvent.pointerDown(document.body);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe("Toast", () => {
  it("shows the latest message and hides it after its timeout", () => {
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() => useToast());
      act(() => result.current.notify("First"));
      act(() => { vi.advanceTimersByTime(2000); });
      act(() => result.current.notify("Second"));
      act(() => { vi.advanceTimersByTime(2000); });
      expect(result.current.message).toBe("Second");
      act(() => { vi.advanceTimersByTime(700); });
      expect(result.current.message).toBe("");
    } finally {
      vi.useRealTimers();
    }
  });

  it("renders nothing without a message", () => {
    const { rerender } = render(<Toast message="" />);
    expect(screen.queryByRole("status")).toBeNull();
    rerender(<Toast message="URL copied" />);
    expect(screen.getByRole("status").textContent).toBe("URL copied");
  });
});
