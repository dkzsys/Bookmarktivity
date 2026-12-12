// Show in sidebar: reveal a result's folder in the folders sidebar without changing the search.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import App from "./App";

const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "Meta" : "Control";
const results = () => screen.getByRole("tree", { name: "Search results" });
const resultRow = (name: string) => {
  const match = within(results()).queryAllByRole("treeitem").find(item => item.textContent?.startsWith(name));
  if (!match) throw new Error(`No result row starting with ${name}`);
  return match;
};
const navRow = (name: string) => screen.queryByRole("tree", { name: "Folders" })
  && within(screen.getByRole("tree", { name: "Folders" })).queryAllByRole("treeitem").find(item => item.textContent?.startsWith(name));
type User = ReturnType<typeof userEvent.setup>;

async function search(user: User, query: string, row: string) {
  await user.click(screen.getByRole("searchbox", { name: "Search bookmarks" }));
  await user.paste(query);
  await waitFor(() => resultRow(row));
}

describe("Show in sidebar", () => {
  it("reveals a bookmark's folder, expanding the folders above it, without changing the search", async () => {
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => expect(navRow("Atlas")).toBeTruthy());
    await user.click(navRow("Projects")!.querySelector("[data-branch]")!);
    await waitFor(() => expect(navRow("Atlas")).toBeFalsy());
    await search(user, "\"design guide\"", "Atlas design guide");

    await user.pointer({ keys: "[MouseRight]", target: resultRow("Atlas design guide") });
    await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /^Show in sidebar/ }));

    await waitFor(() => expect(document.activeElement).toBe(navRow("Atlas")));
    expect(navRow("Projects")!.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Search results");
    expect(resultRow("Atlas design guide")).toBeTruthy();
  });

  it("opens a hidden sidebar and reveals a folder result with the shortcut", async () => {
    const user = userEvent.setup();
    render(<App />);
    await search(user, "atlas", "Atlas");
    await user.click(screen.getByRole("button", { name: "Hide folders" }));
    expect(screen.queryByRole("tree", { name: "Folders" })).toBeNull();

    await user.click(resultRow("Atlas"));
    await user.keyboard(`{${mod}>}l{/${mod}}`);
    await waitFor(() => expect(document.activeElement).toBe(navRow("Atlas")));
  });

  it("lists the shortcut in Keyboard shortcuts", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Profiles & settings" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("tab", { name: "Keyboard shortcuts" }));
    expect(within(screen.getByRole("dialog")).getByText("Show in sidebar")).toBeTruthy();
    for (const line of ["Add or remove a result or folder", "Select a range", "Select all results"]) expect(within(screen.getByRole("dialog")).getByText(line)).toBeTruthy();
  });
});
