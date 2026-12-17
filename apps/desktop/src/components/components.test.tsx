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

  const texts = () => screen.getAllByRole("option").map(option => option.textContent);
  const activeText = (input: HTMLElement) => screen.getAllByRole("option").find(option => option.id === input.getAttribute("aria-activedescendant"))?.textContent;

  it("offers the top level first and chooses it with null", async () => {
    const { user, input, onChoose } = setup({ topLevel: "available" });
    expect(texts()).toEqual(["Local (top level)", "Research", "Research / Rust", "Reading / Go"]);
    await user.keyboard("{ArrowUp}");
    expect(activeText(input)).toBe("Local (top level)");
    await user.keyboard("{Enter}");
    expect(onChoose).toHaveBeenCalledWith(null);
  });

  it("starts on the last-used folder, not the top level", async () => {
    const { user, input, onChoose } = setup({ topLevel: "available" });
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(activeText(input)).toBe("Research");
    await user.keyboard("{Enter}");
    expect(onChoose).toHaveBeenCalledWith("r");
  });

  it("starts on the top level when it was last used", async () => {
    const { user, input, onChoose } = setup({ topLevel: "available", startAtTop: true });
    await waitFor(() => expect(document.activeElement).toBe(input));
    await user.keyboard("{Enter}");
    expect(onChoose).toHaveBeenCalledWith(null);
  });

  it("filters to the top level by typing local", async () => {
    const { user, input } = setup({ topLevel: "available" });
    await user.type(input, "local");
    expect(texts()).toEqual(["Local (top level)", 'Create folder "local"']);
    expect(activeText(input)).toBe("Local (top level)");
  });

  it("shows the top level disabled when bookmarks need a folder", async () => {
    const { user, input, onChoose, onCreate } = setup({ topLevel: "needsFolder" });
    const top = screen.getAllByRole("option")[0];
    expect(top.textContent).toBe("Local (top level)Bookmarks need a folder");
    expect(top.getAttribute("aria-disabled")).toBe("true");
    await user.click(top);
    expect(onChoose).not.toHaveBeenCalled();
    await user.keyboard("{ArrowUp}");
    expect(activeText(input)).toBe("Reading / Go");
    await user.keyboard("{ArrowDown}");
    expect(activeText(input)).toBe("Research");
    await user.type(input, "top");
    expect(activeText(input)).toBe('Create folder "top"');
    await user.keyboard("{Enter}");
    expect(onCreate).toHaveBeenCalledWith("top");
  });

  it("leaves the top level out when not given", () => {
    setup();
    expect(texts()).toEqual(["Research", "Research / Rust", "Reading / Go"]);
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
