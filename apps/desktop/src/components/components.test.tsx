import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ContextMenu } from "./ContextMenu";
import { CopyClashDialog } from "./CopyClashDialog";
import { CopyToDialog } from "./CopyToDialog";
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

  it("a toast with an action shows its button and runs it", async () => {
    const run = vi.fn();
    render(<Toast message="Folder renamed" action={{ label: "Undo", run }} />);
    expect(screen.getByRole("status").textContent).toBe("Folder renamed");
    const button = screen.getByRole("button", { name: "Undo" });
    expect(document.activeElement).not.toBe(button);
    await userEvent.setup().click(button);
    expect(run).toHaveBeenCalledOnce();
  });

  it("a toast with an action stays longer", () => {
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() => useToast());
      act(() => result.current.notify("Folder renamed", { label: "Undo", run: () => {} }));
      expect(result.current.action?.label).toBe("Undo");
      act(() => { vi.advanceTimersByTime(5000); });
      expect(result.current.message).toBe("Folder renamed");
      act(() => { vi.advanceTimersByTime(1000); });
      expect(result.current.message).toBe("");
      expect(result.current.action).toBeNull();
      act(() => result.current.notify("URL copied"));
      expect(result.current.action).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("CopyToDialog", () => {
  const options = [
    { id: "r", path: "Research" },
    { id: "rr", path: "Research / Rust" },
    { id: "g", path: "Reading / Go" }
  ];
  const setup = (overrides: Partial<React.ComponentProps<typeof CopyToDialog>> = {}) => {
    const props = { title: "Copy Plan to…", options, onChoose: vi.fn(), onCreate: vi.fn(), onClose: vi.fn(), ...overrides };
    render(<CopyToDialog {...props} />);
    return { ...props, user: userEvent.setup(), input: screen.getByRole("combobox", { name: "Folder" }) };
  };

  it("filters by substring and chooses with Enter", async () => {
    const { user, input, onChoose } = setup();
    expect(screen.getByRole("dialog", { name: "Copy Plan to…" })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(input));
    await user.type(input, "RUS");
    expect(screen.getAllByRole("option").map(option => option.textContent)).toEqual(["Research / Rust", 'Create folder "RUS"']);
    expect(input.getAttribute("aria-activedescendant")).toBe(screen.getAllByRole("option")[0].id);
    await user.keyboard("{Enter}");
    expect(onChoose).toHaveBeenCalledWith("rr");
  });

  it("moves with the arrow keys and creates a folder from the last option", async () => {
    const { user, input, onCreate, onChoose } = setup();
    await user.type(input, "re");
    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
    const active = screen.getAllByRole("option").find(option => option.id === input.getAttribute("aria-activedescendant"));
    expect(active?.textContent).toBe('Create folder "re"');
    expect(active?.getAttribute("aria-selected")).toBe("true");
    await user.keyboard("{ArrowDown}");
    expect(input.getAttribute("aria-activedescendant")).toBe(screen.getAllByRole("option")[0].id);
    await user.keyboard("{ArrowUp}{Enter}");
    expect(onCreate).toHaveBeenCalledWith("re");
    expect(onChoose).not.toHaveBeenCalled();
  });

  it("chooses an option with a click", async () => {
    const { user, onChoose } = setup();
    await user.click(screen.getByRole("option", { name: "Reading / Go" }));
    expect(onChoose).toHaveBeenCalledWith("g");
  });

  it("with no local folders offers only Create folder, once text is typed", async () => {
    const { user, input } = setup({ options: [] });
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(screen.getByText("No local folders yet. Type a name to create one.")).toBeTruthy();
    await user.type(input, "Inbox");
    expect(screen.getAllByRole("option").map(option => option.textContent)).toEqual(['Create folder "Inbox"']);
  });

  it("closes with Escape", async () => {
    const { user, input, onClose } = setup();
    await user.type(input, "x");
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });
});

describe("CopyClashDialog", () => {
  it("defaults to Merge and offers Apply to all only when more clashes follow", async () => {
    const user = userEvent.setup();
    const onAnswer = vi.fn();
    const { rerender } = render(<CopyClashDialog name="Rust" remaining={0} onAnswer={onAnswer} onCancel={() => {}} />);
    expect(screen.getByRole("dialog", { name: 'A folder named "Rust" is already there' })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Merge" })));
    expect(screen.queryByRole("checkbox", { name: "Apply to all" })).toBeNull();
    await user.keyboard("{Enter}");
    expect(onAnswer).toHaveBeenLastCalledWith("merge", false);

    rerender(<CopyClashDialog name="Go" remaining={2} onAnswer={onAnswer} onCancel={() => {}} />);
    await user.click(screen.getByRole("checkbox", { name: "Apply to all" }));
    await user.click(screen.getByRole("button", { name: "Keep both" }));
    expect(onAnswer).toHaveBeenLastCalledWith("keepBoth", true);
  });

  it("cancels with the Cancel button or Escape", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    render(<CopyClashDialog name="Rust" remaining={0} onAnswer={() => {}} onCancel={onCancel} />);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});
