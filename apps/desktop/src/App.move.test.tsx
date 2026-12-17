// Move To: move local items into another local folder from results or the sidebar.
import { configure, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Bookmark, Folder } from "@bookmarktivity/core";
import App from "./App";
import { createMemoryLocalApi, localSource } from "./local";

configure({ asyncUtilTimeout: 3000 });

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
const options = (picker: HTMLElement) => within(picker).getAllByRole("option").map(option => option.textContent);

const folders = [
  folder("inbox", "Inbox"),
  folder("archive", "Archive"),
  folder("old", "Old", "archive"),
  folder("rust", "Rust", "inbox"),
  folder("async", "Async", "rust"),
  folder("rust2", "rust", "archive")
];
const bookmarks = [
  bookmark("zebra", "Zebra paper", "https://zebra.test", "inbox"),
  bookmark("yak", "Yak paper", "https://yak.test", "inbox"),
  bookmark("tokio", "Tokio guide", "https://tokio.test", "rust")
];

function setup() {
  const api = createMemoryLocalApi({ folders, bookmarks });
  const user = userEvent.setup();
  render(<App localApi={api} />);
  return { api, user };
}

async function search(user: User, query: string, row: string) {
  await user.click(screen.getByRole("searchbox", { name: "Search bookmarks" }));
  await user.paste(query);
  await waitFor(() => resultRow(row));
}

const parentName = async (api: ReturnType<typeof createMemoryLocalApi>, name: string) => {
  const data = await api.read();
  const item = [...data.folders, ...data.bookmarks].find(entry => entry.name === name);
  return data.folders.find(entry => entry.id === item?.parentId)?.name ?? null;
};

describe("Move To", () => {
  it("moves a local bookmark from its menu into another local folder", async () => {
    const { api, user } = setup();
    await search(user, "\"zebra paper\"", "Zebra paper");
    await user.pointer({ keys: "[MouseRight]", target: resultRow("Zebra paper") });
    await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /^Move To…/ }));
    const picker = await screen.findByRole("dialog");
    expect(within(picker).getByRole("heading").textContent).toBe("Move Zebra paper to…");
    // The folder it is already in is not offered.
    expect(options(picker)).not.toContain("Inbox");
    await user.keyboard("Archive{Enter}");
    await waitFor(() => expect(toast()).toBe("Moved 1 bookmark to Archive"));
    expect(await parentName(api, "Zebra paper")).toBe("Archive");
  });

  it("the shortcut moves the selected local results", async () => {
    const { api, user } = setup();
    await search(user, "paper", "Zebra paper");
    await user.click(resultRow("Zebra paper"));
    await user.keyboard(`{${mod}>}`);
    await user.click(resultRow("Yak paper"));
    await user.keyboard(`{/${mod}}`);
    await user.click(screen.getByRole("searchbox", { name: "Search bookmarks" }));
    await user.keyboard(`{${mod}>}{Shift>}m{/Shift}{/${mod}}`);
    const picker = await screen.findByRole("dialog");
    expect(within(picker).getByRole("heading").textContent).toBe("Move 2 items to…");
    await user.keyboard("Old{Enter}");
    await waitFor(() => expect(toast()).toBe("Moved 2 bookmarks to Old"));
    expect(await parentName(api, "Yak paper")).toBe("Old");
  });

  it("is not offered for browser items, and the shortcut says why", async () => {
    const { user } = setup();
    await search(user, "\"search index paper\"", "Search index paper");
    await user.pointer({ keys: "[MouseRight]", target: resultRow("Search index paper") });
    const menu = await screen.findByRole("menu");
    expect(within(menu).queryByRole("menuitem", { name: /^Move To…/ })).toBeNull();
    await user.keyboard("{Escape}");
    await user.click(resultRow("Search index paper"));
    await user.keyboard(`{${mod}>}{Shift>}m{/Shift}{/${mod}}`);
    await waitFor(() => expect(toast()).toBe("Only items in Local folders can be moved"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("moves a sidebar folder, never into itself, and merges a same-named folder", async () => {
    const { api, user } = setup();
    await waitFor(() => expect(navRow("Rust")).toBeTruthy());
    await user.pointer({ keys: "[MouseRight]", target: navRow("Rust")! });
    await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /^Move To…/ }));
    const picker = await screen.findByRole("dialog");
    expect(within(picker).getByRole("heading").textContent).toBe("Move Rust to…");
    expect(options(picker)).not.toContain("Inbox / Rust");
    expect(options(picker)).not.toContain("Inbox / Rust / Async");
    expect(options(picker)).not.toContain("Inbox");
    await user.keyboard("Archive{Enter}");
    const clash = await screen.findByRole("dialog");
    expect(within(clash).getByRole("heading").textContent).toBe("A folder named \"Rust\" is already there");
    await user.click(within(clash).getByRole("button", { name: "Merge" }));
    await waitFor(() => expect(toast()).toBe("Moved 1 folder and 1 bookmark to Archive"));
    const data = await api.read();
    expect(data.folders.filter(f => f.name.toLowerCase() === "rust").map(f => f.id)).toEqual([localId("rust2")]);
    expect(await parentName(api, "Tokio guide")).toBe("rust");
    expect(await parentName(api, "Async")).toBe("rust");
  });

  it("moves nested folders to the top level of Local, asking about a clash", async () => {
    const { api, user } = setup();
    const moveTo = async (name: string) => {
      await waitFor(() => expect(navRow(name)).toBeTruthy());
      await user.pointer({ keys: "[MouseRight]", target: navRow(name)! });
      await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /^Move To…/ }));
      return screen.findByRole("dialog");
    };
    let picker = await moveTo("Rust");
    expect(options(picker)[0]).toBe("Local (top level)");
    await user.keyboard("local{Enter}");
    await waitFor(() => expect(toast()).toBe("Moved 2 folders and 1 bookmark to Local"));
    expect(await parentName(api, "Rust")).toBeNull();
    picker = await moveTo("rust");
    await user.click(within(picker).getByRole("option", { name: "Local (top level)" }));
    const clash = await screen.findByRole("dialog", { name: "A folder named \"rust\" is already there" });
    await user.click(within(clash).getByRole("button", { name: "Keep both" }));
    await waitFor(() => expect(toast()).toBe("Moved 1 empty folder to Local"));
    expect((await api.read()).folders.filter(f => f.parentId === null).map(f => f.name)).toEqual(["Inbox", "Archive", "Rust", "rust (2)"]);
  });

  it("leaves the top level out for folders already there, and disables it for bookmarks", async () => {
    const { user } = setup();
    await waitFor(() => expect(navRow("Inbox")).toBeTruthy());
    await user.pointer({ keys: "[MouseRight]", target: navRow("Inbox")! });
    await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /^Move To…/ }));
    let picker = await screen.findByRole("dialog");
    expect(options(picker)).not.toContain("Local (top level)");
    await user.keyboard("{Escape}");
    // Focus goes back to the folder a frame later; searching before then would lose the typing to it.
    await waitFor(() => expect(document.activeElement).toBe(navRow("Inbox")));
    await search(user, "\"zebra paper\"", "Zebra paper");
    await user.pointer({ keys: "[MouseRight]", target: resultRow("Zebra paper") });
    await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /^Move To…/ }));
    picker = await screen.findByRole("dialog");
    expect(within(picker).getAllByRole("option")[0].getAttribute("aria-disabled")).toBe("true");
  });

  it("lists Move To in Keyboard shortcuts", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Profiles & settings" }));
    const settings = await screen.findByRole("dialog");
    await user.click(within(settings).getByRole("tab", { name: "Keyboard shortcuts" }));
    expect(within(settings).getByText("Move To a local folder")).toBeTruthy();
  });
});
