// Copy To: copy browser or local items into a local folder from results or the sidebar.
import { configure, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Folder } from "@bookmarktivity/core";
import App from "./App";
import { createMemoryLocalApi, localSource } from "./local";

// These flows wait on several searches; under a parallel full run 1 s is sometimes too tight.
configure({ asyncUtilTimeout: 3000 });

const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "Meta" : "Control";
type User = ReturnType<typeof userEvent.setup>;
const localId = (key: string) => JSON.stringify(["local", "local", key]);
const localFolder = (key: string, name: string, parent: string | null = null): Folder => ({ kind: "folder", id: localId(key), parentId: parent && localId(parent), name, source: localSource });
const navTree = () => screen.getByRole("tree", { name: "Folders" });
const navRow = (name: string) => within(navTree()).queryAllByRole("treeitem").find(row => row.querySelector(".nav-label")?.textContent === name);
const results = () => screen.getByRole("tree", { name: "Search results" });
const resultRow = (name: string) => {
  const match = within(results()).queryAllByRole("treeitem").find(item => item.textContent?.startsWith(name));
  if (!match) throw new Error(`No result row starting with ${name}; rows: ${within(results()).queryAllByRole("treeitem").map(r => r.textContent?.slice(0, 40)).join(" | ")}; heading: ${screen.getByRole("heading", { level: 1 }).textContent}; focus: ${(document.activeElement as HTMLElement)?.outerHTML.slice(0, 80)}`);
  return match;
};
const toast = () => document.querySelector(".toast")?.textContent ?? "";

function setup(folders: Folder[] = [localFolder("reading", "Reading list")]) {
  const api = createMemoryLocalApi({ folders, bookmarks: [] });
  const user = userEvent.setup();
  render(<App localApi={api} />);
  return { api, user };
}

async function search(user: User, query: string, row: string) {
  await user.click(screen.getByRole("searchbox", { name: "Search bookmarks" }));
  await user.paste(query);
  await waitFor(() => resultRow(row));
}

async function copyFromMenu(user: User, target: HTMLElement | (() => HTMLElement)) {
  // Results are briefly empty while a search re-runs after a copy, so look the row up again.
  const element = typeof target === "function" ? await waitFor(target) : target;
  await user.pointer({ keys: "[MouseRight]", target: element });
  await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /^Copy To…/ }));
  return screen.findByRole("dialog");
}

const children = async (api: ReturnType<typeof createMemoryLocalApi>, parentKey: string) => {
  const data = await api.read();
  return {
    folders: data.folders.filter(f => f.parentId === localId(parentKey)).map(f => f.name),
    bookmarks: data.bookmarks.filter(b => b.parentId === localId(parentKey)).map(b => b.name)
  };
};

describe("Copy To", () => {
  it("copies a browser bookmark into a local folder and reports it", async () => {
    const { api, user } = setup();
    await waitFor(() => expect(navRow("Reading list")).toBeTruthy());
    await search(user, "\"search index paper\"", "Search index paper");
    const picker = await copyFromMenu(user, () => resultRow("Search index paper"));
    expect(picker.getAttribute("aria-labelledby") && document.getElementById(picker.getAttribute("aria-labelledby")!)?.textContent).toBe("Copy Search index paper to…");
    await user.click(within(picker).getByRole("option", { name: "Reading list" }));
    await waitFor(() => expect(toast()).toBe("Copied 1 bookmark to Reading list"));
    const copied = (await api.read()).bookmarks[0];
    expect(copied).toMatchObject({ name: "Search index paper", url: "https://papers.example.com/search-index", origin: { browserId: "chrome", profileName: "Work", id: "w-paper" } });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("copies only what a search lists under a folder, and says so in the title", async () => {
    const { api, user } = setup();
    // Folders in results start collapsed; the copy still takes what the results list inside them.
    await search(user, "research", "Research");
    const folderRow = resultRow("Research");
    const picker = await copyFromMenu(user, folderRow);
    expect(within(picker).getByRole("heading").textContent).toBe("Copy Research (2 of 3 bookmarks) to…");
    await user.click(within(picker).getByRole("option", { name: "Reading list" }));
    await waitFor(() => expect(toast()).toBe("Copied 1 folder and 2 bookmarks to Reading list"));
    // "Search index paper" sits in Research / Methods and is not listed, so neither it nor Methods is copied.
    const data = await api.read();
    expect(data.folders.map(f => f.name)).toEqual(["Reading list", "Research"]);
    expect(data.bookmarks.map(b => b.name).sort()).toEqual(["Browser bookmark API notes", "Quarterly research board"]);
  });

  it("copies everything inside a sidebar folder", async () => {
    const { api, user } = setup();
    await waitFor(() => expect(navRow("Research")).toBeTruthy());
    const picker = await copyFromMenu(user, navRow("Research")!);
    await user.click(within(picker).getByRole("option", { name: "Reading list" }));
    await waitFor(() => expect(toast()).toBe("Copied 2 folders and 3 bookmarks to Reading list"));
    expect((await children(api, "reading")).folders).toEqual(["Research"]);
  });

  it("asks about a folder name that is already there, and Keep both adds a numbered folder", async () => {
    const { api, user } = setup([localFolder("reading", "Reading list"), localFolder("existing", "research", "reading")]);
    await waitFor(() => expect(navRow("Research")).toBeTruthy());
    const picker = await copyFromMenu(user, navRow("Research")!);
    await user.click(within(picker).getByRole("option", { name: "Reading list" }));
    const clash = await screen.findByRole("dialog", { name: "A folder named \"Research\" is already there" });
    await user.click(within(clash).getByRole("button", { name: "Keep both" }));
    await waitFor(() => expect(toast()).toBe("Copied 2 folders and 3 bookmarks to Reading list"));
    expect((await children(api, "reading")).folders).toEqual(["research", "Research (2)"]);
  });

  it("Cancel in the clash dialog copies nothing", async () => {
    const { api, user } = setup([localFolder("reading", "Reading list"), localFolder("existing", "Research", "reading")]);
    await waitFor(() => expect(navRow("Methods")).toBeTruthy());
    const picker = await copyFromMenu(user, within(navTree()).getAllByRole("treeitem").filter(row => row.querySelector(".nav-label")?.textContent === "Research").at(-1)!);
    await user.click(within(picker).getByRole("option", { name: "Reading list" }));
    const clash = await screen.findByRole("dialog", { name: /is already there/ });
    await user.click(within(clash).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((await api.read()).bookmarks).toHaveLength(0);
  });

  it("copying again skips what is already there", async () => {
    const { user } = setup();
    await search(user, "\"search index paper\"", "Search index paper");
    for (const expected of ["Copied 1 bookmark to Reading list", "Nothing new to copy to Reading list · 1 already there"]) {
      const picker = await copyFromMenu(user, () => resultRow("Search index paper"));
      await user.click(within(picker).getByRole("option", { name: "Reading list" }));
      await waitFor(() => expect(toast()).toBe(expected));
    }
  });

  it("creates a folder from the picker and copies into it", async () => {
    const { api, user } = setup([]);
    await search(user, "\"search index paper\"", "Search index paper");
    const picker = await copyFromMenu(user, () => resultRow("Search index paper"));
    await user.type(within(picker).getByRole("combobox", { name: "Folder" }), "Inbox{Enter}");
    await waitFor(() => expect(toast()).toBe("Copied 1 bookmark to Inbox"));
    const inbox = (await api.read()).folders.find(f => f.name === "Inbox")!;
    expect((await api.read()).bookmarks[0].parentId).toBe(inbox.id);
  });

  it("leaves a local folder being copied, and its subfolders, out of the picker", async () => {
    const { user } = setup([localFolder("reading", "Reading list"), localFolder("inner", "Inner", "reading"), localFolder("other", "Other")]);
    await waitFor(() => expect(navRow("Reading list")).toBeTruthy());
    const picker = await copyFromMenu(user, navRow("Reading list")!);
    expect(within(picker).getAllByRole("option").map(option => option.textContent)).toEqual(["Local (top level)", "Other"]);
  });

  it("copies a sidebar folder to the top level of Local and offers it first next time", async () => {
    const { api, user } = setup();
    await waitFor(() => expect(navRow("Research")).toBeTruthy());
    let picker = await copyFromMenu(user, navRow("Research")!);
    await user.click(within(picker).getByRole("option", { name: "Local (top level)" }));
    await waitFor(() => expect(toast()).toBe("Copied 2 folders and 3 bookmarks to Local"));
    expect((await api.read()).folders.filter(f => f.parentId === null).map(f => f.name)).toEqual(["Reading list", "Research"]);
    // Enter right away goes to the last used place: the top level, where Research now clashes.
    picker = await copyFromMenu(user, () => navRow("Research")!);
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("dialog", { name: "A folder named \"Research\" is already there" })).toBeTruthy();
  });

  it("shows the top level of Local disabled when bookmarks are copied", async () => {
    const { user } = setup();
    await search(user, "\"search index paper\"", "Search index paper");
    const picker = await copyFromMenu(user, () => resultRow("Search index paper"));
    const top = within(picker).getAllByRole("option")[0];
    expect(top.textContent).toBe("Local (top level)Bookmarks need a folder");
    expect(top.getAttribute("aria-disabled")).toBe("true");
    // Enter still copies to the first folder.
    await user.keyboard("{Enter}");
    await waitFor(() => expect(toast()).toBe("Copied 1 bookmark to Reading list"));
  });

  it("offers the last used folder first", async () => {
    const { user } = setup([localFolder("alpha", "Alpha"), localFolder("reading", "Reading list")]);
    await search(user, "\"search index paper\"", "Search index paper");
    let picker = await copyFromMenu(user, () => resultRow("Search index paper"));
    // The first option is the top level of Local, which a bookmark can't go to.
    expect(within(picker).getAllByRole("option")[1].textContent).toBe("Alpha");
    await user.click(within(picker).getByRole("option", { name: "Reading list" }));
    await waitFor(() => expect(toast()).toContain("Reading list"));
    picker = await copyFromMenu(user, () => resultRow("Search index paper"));
    expect(within(picker).getAllByRole("option")[1].textContent).toBe("Reading list");
  });

  it("copies a selection of results", async () => {
    const { api, user } = setup();
    await search(user, "\"project plan\"", "Project plan template");
    await user.click(resultRow("Project plan — Atlas"));
    await user.keyboard(`{${mod}>}`);
    await user.click(resultRow("Project plan template"));
    await user.keyboard(`{/${mod}}`);
    const picker = await copyFromMenu(user, () => resultRow("Project plan template"));
    expect(within(picker).getByRole("heading").textContent).toBe("Copy 2 items to…");
    await user.click(within(picker).getByRole("option", { name: "Reading list" }));
    await waitFor(() => expect(toast()).toBe("Copied 2 bookmarks to Reading list"));
    expect((await children(api, "reading")).bookmarks.sort()).toEqual(["Project plan template", "Project plan — Atlas"].sort());
  });

  it("opens the picker with the shortcut from a result and from a sidebar folder", async () => {
    const { user } = setup();
    await search(user, "\"search index paper\"", "Search index paper");
    await user.click(resultRow("Search index paper"));
    await user.keyboard(`{${mod}>}{Shift>}c{/Shift}{/${mod}}`);
    expect(within(await screen.findByRole("dialog")).getByRole("heading").textContent).toBe("Copy Search index paper to…");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(resultRow("Search index paper")));

    navRow("Research")!.focus();
    await user.keyboard(`{${mod}>}{Shift>}c{/Shift}{/${mod}}`);
    expect(within(await screen.findByRole("dialog")).getByRole("heading").textContent).toBe("Copy Research to…");
  });

  it("the shortcut copies the selected results even when focus is not on a result", async () => {
    const { user } = setup();
    await search(user, "\"project plan\"", "Project plan template");
    await user.click(resultRow("Project plan — Atlas"));
    await user.keyboard(`{${mod}>}`);
    await user.click(resultRow("Project plan template"));
    await user.keyboard(`{/${mod}}`);
    await user.click(screen.getByRole("searchbox", { name: "Search bookmarks" }));
    await user.keyboard(`{${mod}>}{Shift>}c{/Shift}{/${mod}}`);
    const picker = await screen.findByRole("dialog");
    expect(within(picker).getByRole("heading").textContent).toBe("Copy 2 items to…");
    expect(within(picker).getAllByRole("option").map(option => option.textContent)).toEqual(["Local (top level)Bookmarks need a folder", "Reading list"]);
  });

  it("the shortcut runs Copy To from an open context menu", async () => {
    const { user } = setup();
    await search(user, "\"search index paper\"", "Search index paper");
    await user.pointer({ keys: "[MouseRight]", target: resultRow("Search index paper") });
    const menu = await screen.findByRole("menu");
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
    await user.keyboard(`{${mod}>}{Shift>}c{/Shift}{/${mod}}`);
    const picker = await screen.findByRole("dialog");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(within(picker).getByRole("heading").textContent).toBe("Copy Search index paper to…");
    expect(document.activeElement).toBe(within(picker).getByRole("combobox", { name: "Folder" }));
  });

  it("the shortcut runs Copy To for a sidebar folder's open context menu", async () => {
    const { user } = setup();
    await waitFor(() => expect(navRow("Research")).toBeTruthy());
    await user.pointer({ keys: "[MouseRight]", target: navRow("Research")! });
    await screen.findByRole("menu");
    await user.keyboard(`{${mod}>}{Shift>}c{/Shift}{/${mod}}`);
    expect(within(await screen.findByRole("dialog")).getByRole("heading").textContent).toBe("Copy Research to…");
  });

  it("Escape closes the picker even when focus has left it", async () => {
    const { user } = setup();
    await search(user, "\"search index paper\"", "Search index paper");
    const picker = await copyFromMenu(user, () => resultRow("Search index paper"));
    expect(picker).toBeTruthy();
    resultRow("Search index paper").focus();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("a folder created in the picker is removed again when the copy fails", async () => {
    const memory = createMemoryLocalApi({ folders: [], bookmarks: [] });
    const api = { ...memory, copy: () => Promise.reject("The disk is full.") };
    const user = userEvent.setup();
    render(<App localApi={api} />);
    await search(user, "\"search index paper\"", "Search index paper");
    const picker = await copyFromMenu(user, () => resultRow("Search index paper"));
    await user.type(within(picker).getByRole("combobox", { name: "Folder" }), "Inbox{Enter}{Enter}");
    await waitFor(() => expect(toast()).toBe("The disk is full."));
    await waitFor(async () => expect((await memory.read()).folders).toHaveLength(0));
  });

  it("a settings change made while a copy runs is kept", async () => {
    const memory = createMemoryLocalApi({ folders: [localFolder("reading", "Reading list")], bookmarks: [] });
    let finish = () => {};
    const api = { ...memory, copy: (...args: Parameters<typeof memory.copy>) => new Promise<Awaited<ReturnType<typeof memory.copy>>>(resolve => { finish = () => void memory.copy(...args).then(resolve); }) };
    const user = userEvent.setup();
    render(<App localApi={api} />);
    await search(user, "\"search index paper\"", "Search index paper");
    const picker = await copyFromMenu(user, () => resultRow("Search index paper"));
    await user.click(within(picker).getByRole("option", { name: "Reading list" }));
    await user.click(screen.getByRole("button", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    finish();
    await waitFor(() => expect(toast()).toBe("Copied 1 bookmark to Reading list"));
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("lists Copy To in Keyboard shortcuts and uses a new binding", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Profiles & settings" }));
    const settings = await screen.findByRole("dialog");
    await user.click(within(settings).getByRole("tab", { name: "Keyboard shortcuts" }));
    const line = within(settings).getByText("Copy To a local folder").closest(".shortcut-line")!;
    await user.click(within(line as HTMLElement).getByRole("button"));
    expect(within(settings).getByRole("textbox", { name: "Copy To a local folder shortcut" })).toBeTruthy();
    await user.keyboard("{Alt>}k{/Alt}");
    await waitFor(() => expect(toast()).toBe("Copy To a local folder shortcut updated"));
    await user.click(within(settings).getByRole("button", { name: "Close settings" }));

    await search(user, "\"search index paper\"", "Search index paper");
    await user.click(resultRow("Search index paper"));
    await user.keyboard("{Alt>}k{/Alt}");
    expect(within(await screen.findByRole("dialog")).getByRole("heading").textContent).toBe("Copy Search index paper to…");
  });
});
