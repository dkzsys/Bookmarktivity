// Local folders in the browser preview, backed by the in-memory stand-in for the Rust store.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import App from "./App";
import { createMemoryLocalApi, localSource, type LocalApi } from "./local";
import { browserNames } from "./native";

const navTree = () => screen.getByRole("tree", { name: "Folders" });
const navRow = (name: string) => within(navTree()).getAllByRole("treeitem").find(row => row.textContent?.includes(name));
const dialog = () => screen.getByRole("dialog");

async function createFolder(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole("button", { name: "New local folder" }));
  await user.type(within(dialog()).getByRole("textbox", { name: "Name" }), name);
  await user.click(within(dialog()).getByRole("button", { name: "Create folder" }));
  await waitFor(() => expect(navRow(name)).toBeTruthy());
}

describe("Local folders", () => {
  it("shows an empty Local group with a hint", async () => {
    render(<App localApi={createMemoryLocalApi()} />);
    expect(await screen.findByText(/Keep your own bookmarks here/)).toBeTruthy();
  });

  it("creates a folder, adds a bookmark, and finds it in search", async () => {
    const user = userEvent.setup();
    render(<App localApi={createMemoryLocalApi()} />);
    await createFolder(user, "Reading list");
    expect(screen.queryByText(/Keep your own bookmarks here/)).toBeNull();

    await user.pointer({ keys: "[MouseRight]", target: navRow("Reading list")! });
    await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: "New bookmark…" }));
    await user.type(within(dialog()).getByRole("textbox", { name: "Address" }), "example.org/zebra-notes");
    await user.type(within(dialog()).getByRole("textbox", { name: "Name" }), "Zebra notes");
    await user.click(within(dialog()).getByRole("button", { name: "Add bookmark" }));
    expect(await screen.findByText("Bookmark added to Reading list")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    // Focus returns to the folder a frame after the dialog closes; typing before that would land on the folder.
    await waitFor(() => expect(document.activeElement).toBe(navRow("Reading list")));

    await user.type(screen.getByRole("searchbox", { name: "Search bookmarks" }), "zebra");
    const results = screen.getByRole("tree", { name: "Search results" });
    await waitFor(() => expect(within(results).getAllByRole("treeitem").some(row => row.textContent?.includes("https://example.org/zebra-notes"))).toBe(true));
  });

  it("shows the store's error in the dialog and keeps it open", async () => {
    const user = userEvent.setup();
    const api: LocalApi = { ...createMemoryLocalApi(), createFolder: () => Promise.reject("The disk is full.") };
    render(<App localApi={api} />);
    await user.click(await screen.findByRole("button", { name: "New local folder" }));
    await user.type(within(dialog()).getByRole("textbox", { name: "Name" }), "Anything");
    await user.click(within(dialog()).getByRole("button", { name: "Create folder" }));
    expect((await within(dialog()).findByRole("alert")).textContent).toBe("The disk is full.");
  });

  it("rejects an address it cannot use without calling the store", async () => {
    const user = userEvent.setup();
    render(<App localApi={createMemoryLocalApi()} />);
    await createFolder(user, "Links");
    await user.pointer({ keys: "[MouseRight]", target: navRow("Links")! });
    await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: "New bookmark…" }));
    await user.type(within(dialog()).getByRole("textbox", { name: "Address" }), "two words");
    await user.click(within(dialog()).getByRole("button", { name: "Add bookmark" }));
    expect((await within(dialog()).findByRole("alert")).textContent).toMatch(/cannot contain spaces/);
  });

  it("renames and deletes a folder after confirmation", async () => {
    const user = userEvent.setup();
    render(<App localApi={createMemoryLocalApi()} />);
    await createFolder(user, "Draft");

    await user.pointer({ keys: "[MouseRight]", target: navRow("Draft")! });
    await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: "Rename…" }));
    const name = within(dialog()).getByRole("textbox", { name: "Name" });
    await user.clear(name);
    await user.type(name, "Final{Enter}");
    await waitFor(() => expect(navRow("Final")).toBeTruthy());

    await user.pointer({ keys: "[MouseRight]", target: navRow("Final")! });
    await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: "Delete…" }));
    expect(within(dialog()).getByText(/Delete “Final”\?/)).toBeTruthy();
    await user.click(within(dialog()).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(navRow("Final")).toBeUndefined());
    expect(await screen.findByText(/Keep your own bookmarks here/)).toBeTruthy();
  });

  it("closes the dialog with Escape without saving", async () => {
    const user = userEvent.setup();
    render(<App localApi={createMemoryLocalApi()} />);
    await user.click(await screen.findByRole("button", { name: "New local folder" }));
    await user.type(within(dialog()).getByRole("textbox", { name: "Name" }), "Never");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(navRow("Never")).toBeUndefined();
  });

  it("does not offer editing on browser bookmarks", async () => {
    const user = userEvent.setup();
    render(<App localApi={createMemoryLocalApi()} />);
    await waitFor(() => expect(navRow("Projects")).toBeTruthy());
    await user.pointer({ keys: "[MouseRight]", target: navRow("Projects")! });
    const menu = await screen.findByRole("menu");
    expect(within(menu).queryByRole("menuitem", { name: /Delete|Rename|New bookmark/ })).toBeNull();
  });

  it("reports a store that cannot be opened as a failed source", async () => {
    const api: LocalApi = { ...createMemoryLocalApi(), read: () => Promise.reject("Your local folders file is damaged.") };
    render(<App localApi={api} />);
    expect(await screen.findByText("Read failed")).toBeTruthy();
    expect(screen.getByText("Your local folders file is damaged.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "New local folder" })).toBeNull();
  });

  it("shows where a copied bookmark came from", async () => {
    const user = userEvent.setup();
    const folderId = JSON.stringify(["local", "local", "f1"]);
    render(<App localApi={createMemoryLocalApi({
      folders: [{ kind: "folder", id: folderId, parentId: null, name: "Copies", source: localSource }],
      bookmarks: [{ kind: "bookmark", id: JSON.stringify(["local", "local", "b1"]), parentId: folderId, name: "Quokka facts", url: "https://example.org/quokka", source: localSource,
        origin: { browserId: "chrome", profileId: "p1", profileName: "Work", id: "42" } }]
    })} />);
    await user.type(screen.getByRole("searchbox", { name: "Search bookmarks" }), "quokka");
    const results = screen.getByRole("tree", { name: "Search results" });
    const row = await waitFor(() => within(results).getAllByRole("treeitem").find(item => item.textContent?.includes("Quokka facts"))!);
    await user.click(row);
    const details = screen.getByRole("complementary", { name: "Selected item details" });
    const term = within(details).getByText("Copied from");
    expect(term.nextElementSibling?.textContent).toBe(`${browserNames.chrome} › Work`);
  });
});
