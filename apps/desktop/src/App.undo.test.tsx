// Undo and Redo of local folder changes: shortcuts, toast buttons, and where they don't apply.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Bookmark, Folder } from "@bookmarktivity/core";
import App from "./App";
import type { HistoryMenuListener } from "./native";
import { createMemoryLocalApi, localSource, type LocalApi, type LocalUndoResult } from "./local";

const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "Meta" : "Control";
type User = ReturnType<typeof userEvent.setup>;
const localId = (key: string) => JSON.stringify(["local", "local", key]);
const folder = (key: string, name: string, parent: string | null = null): Folder => ({ kind: "folder", id: localId(key), parentId: parent && localId(parent), name, source: localSource });
const bookmark = (key: string, name: string, url: string, parent: string): Bookmark => ({ kind: "bookmark", id: localId(key), parentId: localId(parent), name, url, source: localSource });
const navTree = () => screen.getByRole("tree", { name: "Folders" });
const navRow = (name: string) => within(navTree()).queryAllByRole("treeitem").find(row => row.querySelector(".nav-label")?.textContent === name);
const results = () => screen.getByRole("tree", { name: "Search results" });
const resultRow = (name: string) => {
  const match = within(results()).queryAllByRole("treeitem").find(item => item.textContent?.startsWith(name));
  if (!match) throw new Error(`No result row starting with ${name}`);
  return match;
};
const toast = () => document.querySelector(".toast")?.textContent ?? "";
const toastButton = (name: string) => within(document.querySelector<HTMLElement>(".toast-bar")!).getByRole("button", { name });
const searchBox = () => screen.getByRole("searchbox", { name: "Search bookmarks" });
const undoKeys = `{${mod}>}z{/${mod}}`;
const redoKeys = `{${mod}>}{Shift>}z{/Shift}{/${mod}}`;

function setup(api: LocalApi = createMemoryLocalApi({ folders: [folder("inbox", "Inbox"), folder("archive", "Archive")], bookmarks: [bookmark("zebra", "Zebra paper", "https://zebra.test", "inbox")] })) {
  const user = userEvent.setup();
  render(<App localApi={api} />);
  return { api, user };
}

async function createFolder(user: User, name: string) {
  await user.click(await screen.findByRole("button", { name: "New local folder" }));
  await user.type(within(screen.getByRole("dialog")).getByRole("textbox", { name: "Name" }), name);
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Create folder" }));
  await waitFor(() => expect(navRow(name)).toBeTruthy());
  // Focus goes back to the sidebar a frame after the dialog closes.
  await waitFor(() => expect(document.activeElement?.closest("[role='dialog']")).toBeNull());
}

async function search(user: User, query: string, row: string) {
  await user.click(searchBox());
  await user.paste(query);
  await waitFor(() => resultRow(row));
}

describe("Undo and Redo", () => {
  it("Cmd+Z undoes creating a folder and Cmd+Shift+Z redoes it", async () => {
    const { user } = setup();
    await createFolder(user, "Reading list");
    await user.click(navRow("Inbox")!);
    await user.keyboard(undoKeys);
    await waitFor(() => expect(toast()).toBe("Undid: Create folder “Reading list”"));
    expect(navRow("Reading list")).toBeUndefined();
    expect(toastButton("Redo")).toBeTruthy();
    await user.keyboard(redoKeys);
    await waitFor(() => expect(toast()).toBe("Redid: Create folder “Reading list”"));
    expect(navRow("Reading list")).toBeTruthy();
    expect(toastButton("Undo")).toBeTruthy();
  });

  it("the Undo button on a change toast undoes it", async () => {
    const { api, user } = setup();
    await waitFor(() => expect(navRow("Inbox")).toBeTruthy());
    await user.pointer({ keys: "[MouseRight]", target: navRow("Inbox")! });
    await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /^Rename/ }));
    const name = within(screen.getByRole("dialog")).getByRole("textbox", { name: "Name" });
    await user.clear(name);
    await user.type(name, "Mail");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Rename" }));
    await waitFor(() => expect(toast()).toBe("Folder renamed"));
    await user.click(toastButton("Undo"));
    await waitFor(() => expect(toast()).toBe("Undid: Rename “Inbox”"));
    expect((await api.read()).folders.map(f => f.name)).toContain("Inbox");
  });

  it("Undo after Move To puts items back", async () => {
    const { api, user } = setup();
    await search(user, "\"zebra paper\"", "Zebra paper");
    await user.pointer({ keys: "[MouseRight]", target: resultRow("Zebra paper") });
    await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /^Move To…/ }));
    await screen.findByRole("dialog");
    await user.keyboard("Archive{Enter}");
    await waitFor(() => expect(toast()).toBe("Moved 1 bookmark to Archive"));
    await user.click(toastButton("Undo"));
    await waitFor(() => expect(toast()).toBe("Undid: Move 1 item to Archive"));
    expect((await api.read()).bookmarks[0].parentId).toBe(localId("inbox"));
  });

  it("no Undo button when nothing was copied", async () => {
    const { user } = setup(createMemoryLocalApi({ folders: [folder("reading", "Reading list")], bookmarks: [] }));
    await search(user, "\"search index paper\"", "Search index paper");
    for (const expected of ["Copied 1 bookmark to Reading list", "Nothing new to copy to Reading list · 1 already there"]) {
      await user.pointer({ keys: "[MouseRight]", target: await waitFor(() => resultRow("Search index paper")) });
      await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /^Copy To…/ }));
      await user.click(within(await screen.findByRole("dialog")).getByRole("option", { name: "Reading list" }));
      await waitFor(() => expect(toast()).toBe(expected));
    }
    expect(within(document.querySelector<HTMLElement>(".toast-bar")!).queryByRole("button")).toBeNull();
  });

  it("a failed copy into a new folder leaves nothing to undo", async () => {
    const memory = createMemoryLocalApi({ folders: [], bookmarks: [] });
    const { user } = setup({ ...memory, copy: () => Promise.reject("The disk is full.") });
    await search(user, "\"search index paper\"", "Search index paper");
    await user.pointer({ keys: "[MouseRight]", target: resultRow("Search index paper") });
    await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /^Copy To…/ }));
    await user.type(within(await screen.findByRole("dialog")).getByRole("combobox", { name: "Folder" }), "Inbox{Enter}{Enter}");
    await waitFor(() => expect(toast()).toBe("The disk is full."));
    await waitFor(async () => expect((await memory.read()).folders).toHaveLength(0));
    await user.click(results());
    await user.keyboard(undoKeys);
    await waitFor(() => expect(toast()).toBe("Nothing to undo."));
  });

  it("a second identical move still offers Undo", async () => {
    const { api, user } = setup(createMemoryLocalApi({ folders: [folder("inbox", "Inbox"), folder("archive", "Archive")], bookmarks: [bookmark("zebra", "Zebra paper", "https://zebra.test", "inbox"), bookmark("yak", "Yak paper", "https://yak.test", "inbox")] }));
    await search(user, "paper", "Zebra paper");
    for (const name of ["Zebra paper", "Yak paper"]) {
      await user.pointer({ keys: "[MouseRight]", target: await waitFor(() => resultRow(name)) });
      await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /^Move To…/ }));
      await screen.findByRole("dialog");
      await user.keyboard("Archive{Enter}");
      await waitFor(async () => expect((await api.read()).bookmarks.find(b => b.name === name)?.parentId).toBe(localId("archive")));
      await waitFor(() => expect(toast()).toBe("Moved 1 bookmark to Archive"));
      expect(toastButton("Undo")).toBeTruthy();
    }
  });

  it("Cmd+Z is ignored while a copy is still running", async () => {
    const memory = createMemoryLocalApi({ folders: [folder("reading", "Reading list")], bookmarks: [] });
    let undoCalls = 0;
    let finish = () => {};
    const api: LocalApi = {
      ...memory,
      copy: (...args) => new Promise(resolve => { finish = () => resolve(memory.copy(...args)); }),
      undo: () => { undoCalls++; return memory.undo(); }
    };
    const { user } = setup(api);
    await search(user, "\"search index paper\"", "Search index paper");
    await user.pointer({ keys: "[MouseRight]", target: resultRow("Search index paper") });
    await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /^Copy To…/ }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("option", { name: "Reading list" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(results());
    await user.keyboard(undoKeys);
    expect(undoCalls).toBe(0);
    finish();
    await waitFor(() => expect(toast()).toBe("Copied 1 bookmark to Reading list"));
  });

  it("Cmd+Z after clicking a filter checkbox undoes the local change", async () => {
    const { user } = setup();
    await createFolder(user, "Reading list");
    await user.click(screen.getByRole("checkbox", { name: "Regex" }));
    await user.keyboard(undoKeys);
    await waitFor(() => expect(toast()).toBe("Undid: Create folder “Reading list”"));
  });

  it("Cmd+Z in the search box does not undo a local change", async () => {
    const { api, user } = setup();
    await createFolder(user, "Reading list");
    await user.click(searchBox());
    await user.keyboard("abc");
    await user.keyboard(undoKeys);
    expect(toast()).not.toMatch(/^Undid/);
    expect((await api.read()).folders.map(f => f.name)).toContain("Reading list");
  });

  it("Cmd+Z is ignored while a dialog is open", async () => {
    const { api, user } = setup();
    await createFolder(user, "Reading list");
    await user.click(screen.getByRole("button", { name: "New local folder" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "New local folder" }));
    await user.keyboard(undoKeys);
    expect((await api.read()).folders.map(f => f.name)).toContain("Reading list");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("a second Cmd+Z while an undo runs is ignored", async () => {
    const memory = createMemoryLocalApi({ folders: [], bookmarks: [] });
    let calls = 0;
    let release = () => {};
    const api: LocalApi = { ...memory, undo: () => { calls++; return new Promise<LocalUndoResult>(resolve => { release = () => resolve(memory.undo()); }); } };
    const { user } = setup(api);
    await createFolder(user, "One");
    await createFolder(user, "Two");
    await user.click(navRow("One")!);
    await user.keyboard(undoKeys);
    await user.keyboard(undoKeys);
    release();
    await waitFor(() => expect(toast()).toBe("Undid: Create folder “Two”"));
    expect(calls).toBe(1);
    expect(navRow("One")).toBeTruthy();
  });

  it("the delete dialog says the delete can be undone", async () => {
    const { user } = setup();
    await waitFor(() => expect(navRow("Archive")).toBeTruthy());
    await user.pointer({ keys: "[MouseRight]", target: navRow("Archive")! });
    await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /^Delete/ }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).not.toContain("can't be undone");
    expect(dialog.textContent).toContain("You can undo this.");
  });

  it.runIf(mod === "Control")("keeps Ctrl+Y for Redo on Windows and Linux", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Profiles & settings" }));
    const settings = await screen.findByRole("dialog");
    await user.click(within(settings).getByRole("tab", { name: "Keyboard shortcuts" }));
    const line = within(settings).getByText("Copy To a local folder").closest(".shortcut-line")!;
    await user.click(within(line as HTMLElement).getByRole("button"));
    await user.keyboard("{Control>}y{/Control}");
    await waitFor(() => expect(toast()).toBe("That shortcut is used for Redo a change to local folders."));
  });

  it("lists Undo and Redo in Keyboard shortcuts", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Profiles & settings" }));
    const settings = await screen.findByRole("dialog");
    await user.click(within(settings).getByRole("tab", { name: "Keyboard shortcuts" }));
    expect(within(settings).getByText("Undo a change to local folders")).toBeTruthy();
    expect(within(settings).getByText("Redo a change to local folders")).toBeTruthy();
  });

});

describe("Edit menu Undo and Redo", () => {
  /** Stands in for the macOS menu: `click` sends what choosing Edit › Undo or Redo would. */
  function fakeMenu() {
    let handler: ((direction: "undo" | "redo") => void) | null = null;
    const listen: HistoryMenuListener = next => { handler = next; return Promise.resolve(() => { handler = null; }); };
    return { listen, click: (direction: "undo" | "redo") => handler?.(direction) };
  }

  it("a history menu event undoes like the shortcut", async () => {
    const menu = fakeMenu();
    const user = userEvent.setup();
    render(<App localApi={createMemoryLocalApi()} onHistoryMenu={menu.listen} />);
    await createFolder(user, "Reading list");
    menu.click("undo");
    await waitFor(() => expect(toast()).toBe("Undid: Create folder “Reading list”"));
    menu.click("redo");
    await waitFor(() => expect(toast()).toBe("Redid: Create folder “Reading list”"));
  });

  it("a history menu event in a text field undoes typing, not Local", async () => {
    const menu = fakeMenu();
    const execCommand = vi.fn(() => true);
    document.execCommand = execCommand;
    const user = userEvent.setup();
    const api = createMemoryLocalApi();
    render(<App localApi={api} onHistoryMenu={menu.listen} />);
    await createFolder(user, "Reading list");
    await user.click(searchBox());
    menu.click("undo");
    expect(execCommand).toHaveBeenCalledWith("undo");
    expect((await api.read()).folders.map(f => f.name)).toContain("Reading list");
  });

  it("the menu event that follows a handled shortcut does not undo twice", async () => {
    const menu = fakeMenu();
    const user = userEvent.setup();
    const api = createMemoryLocalApi();
    render(<App localApi={api} onHistoryMenu={menu.listen} />);
    await createFolder(user, "One");
    await createFolder(user, "Two");
    await user.click(navRow("One")!);
    await user.keyboard(undoKeys);
    menu.click("undo");
    await waitFor(() => expect(toast()).toBe("Undid: Create folder “Two”"));
    expect((await api.read()).folders.map(f => f.name)).toEqual(["One"]);
  });

  it("a history menu event does nothing while a dialog is open", async () => {
    const menu = fakeMenu();
    const user = userEvent.setup();
    const api = createMemoryLocalApi();
    render(<App localApi={api} onHistoryMenu={menu.listen} />);
    await createFolder(user, "Reading list");
    await user.pointer({ keys: "[MouseRight]", target: navRow("Reading list")! });
    await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /^Delete/ }));
    await waitFor(() => expect(document.activeElement).toBe(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" })));
    menu.click("undo");
    await new Promise(resolve => setTimeout(resolve, 50));
    expect((await api.read()).folders.map(f => f.name)).toContain("Reading list");
  });
});
