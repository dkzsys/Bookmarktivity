// Copy URLs and Open all on a multi-selection of results, in the browser preview.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import App from "./App";
import { createMemoryLocalApi } from "./local";

const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "Meta" : "Control";
const results = () => screen.getByRole("tree", { name: "Search results" });
const rows = () => within(results()).queryAllByRole("treeitem");
const row = (name: string) => {
  const match = rows().find(item => item.textContent?.startsWith(name));
  if (!match) throw new Error(`No result row starting with ${name}`);
  return match;
};
type User = ReturnType<typeof userEvent.setup>;

async function searchAndSelectAll(user: User, query: string, first: string, count: number) {
  await user.click(screen.getByRole("searchbox", { name: "Search bookmarks" }));
  await user.paste(query);
  await waitFor(() => expect(rows().length).toBe(count));
  await user.click(row(first));
  await user.keyboard(`{${mod}>}a{/${mod}}`);
}
const openMenuOn = async (user: User, name: string) => {
  await user.pointer({ keys: "[MouseRight]", target: row(name) });
  return screen.findByRole("menu");
};

afterEach(() => window.history.replaceState(null, "", "/"));

describe("actions on a selection of results", () => {
  it("copies the URLs of selected bookmarks and of bookmarks under selected folders", async () => {
    const user = userEvent.setup();
    render(<App />);
    // Atlas is a collapsed folder holding two bookmarks; the template matches on its own.
    await searchAndSelectAll(user, "atlas OR template", "Atlas", 2);
    const menu = await openMenuOn(user, "Project plan template");
    await user.click(within(menu).getByRole("menuitem", { name: /Copy 3 URLs/ }));
    expect(await screen.findByText("Copied 3 URLs")).toBeTruthy();
    expect((await navigator.clipboard.readText()).split("\n").sort()).toEqual([
      "https://docs.example.com/atlas/design-guide",
      "https://docs.example.com/atlas/project-plan",
      "https://notes.example.com/project-plan-template"
    ]);
  });

  it("keeps the single-item menu when one result is selected", async () => {
    const user = userEvent.setup();
    render(<App />);
    await searchAndSelectAll(user, "template", "Project plan template", 1);
    const menu = await openMenuOn(user, "Project plan template");
    expect(within(menu).getByRole("menuitem", { name: /^Copy URL(?!s)/ })).toBeTruthy();
    expect(within(menu).queryByRole("menuitem", { name: /Copy \d+ URLs/ })).toBeNull();
  });

  it("copies every selected URL with the copy shortcut", async () => {
    const user = userEvent.setup();
    render(<App />);
    await searchAndSelectAll(user, "atlas OR template", "Atlas", 2);
    await user.keyboard(`{${mod}>}c{/${mod}}`);
    expect(await screen.findByText("Copied 3 URLs")).toBeTruthy();
    expect((await navigator.clipboard.readText()).split("\n")).toHaveLength(3);
  });

  it("asks before opening more than 10 bookmarks, and Cancel opens nothing", async () => {
    window.history.replaceState(null, "", "/?benchmark");
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => expect(rows().length).toBeGreaterThan(1));
    await user.click(rows()[0]);
    await user.keyboard(`{${mod}>}a{/${mod}}`);
    await user.pointer({ keys: "[MouseRight]", target: rows()[0] });
    await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /Open 6,000 bookmarks/ }));
    const dialog = await screen.findByRole("dialog", { name: "Open 6,000 bookmarks?" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText(/Sample bookmarks/)).toBeNull();
  });

  it("opens a small selection without asking", async () => {
    const user = userEvent.setup();
    render(<App />);
    await searchAndSelectAll(user, "atlas OR template", "Atlas", 2);
    const menu = await openMenuOn(user, "Atlas");
    await user.click(within(menu).getByRole("menuitem", { name: /Open 3 bookmarks/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // The browser preview has no real browser to open them in, so it says so instead.
    expect(await screen.findByText(/Sample bookmarks/)).toBeTruthy();
  });

  it("reports a selection with no bookmarks in it", async () => {
    const user = userEvent.setup();
    render(<App localApi={createMemoryLocalApi()} />);
    for (const name of ["Empty one", "Empty two"]) {
      await user.click(screen.getByRole("button", { name: "New local folder" }));
      const dialog = screen.getByRole("dialog");
      await user.type(within(dialog).getByRole("textbox", { name: "Name" }), name);
      await user.click(within(dialog).getByRole("button", { name: "Create folder" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
    await searchAndSelectAll(user, "empty", "Empty one", 2);
    const menu = await openMenuOn(user, "Empty two");
    await user.click(within(menu).getByRole("menuitem", { name: /^Copy URLs/ }));
    expect(await screen.findByText("No bookmarks in the selection")).toBeTruthy();
  });
});
