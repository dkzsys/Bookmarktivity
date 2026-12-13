// Selecting several folders in the sidebar: the search covers all of them, and right-click acts on them.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import App from "./App";

const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "Meta" : "Control";
const navTree = () => screen.getByRole("tree", { name: "Folders" });
const navRows = () => within(navTree()).getAllByRole("treeitem");
const navRow = (name: string) => {
  const match = navRows().find(row => row.querySelector(".nav-label")?.textContent === name);
  if (!match) throw new Error(`No sidebar folder ${name}`);
  return match;
};
const selectedFolders = () => navRows().filter(row => row.getAttribute("aria-selected") === "true").map(row => row.querySelector(".nav-label")?.textContent);
const resultText = () => within(screen.getByRole("tree", { name: "Search results" })).queryAllByRole("treeitem").map(row => row.textContent ?? "").join("\n");
const activeBar = () => document.querySelector(".active-bar")?.textContent ?? "";
type User = ReturnType<typeof userEvent.setup>;

async function setup() {
  const user = userEvent.setup();
  render(<App />);
  await waitFor(() => navRow("Travel"));
  return user;
}
const modClick = async (user: User, name: string) => {
  await user.keyboard(`{${mod}>}`);
  await user.click(navRow(name));
  await user.keyboard(`{/${mod}}`);
};

describe("sidebar multi-selection", () => {
  it("searches within every selected folder", async () => {
    const user = await setup();
    expect(navTree().getAttribute("aria-multiselectable")).toBe("true");
    await user.click(navRow("Atlas"));
    await modClick(user, "Travel");
    expect(selectedFolders().sort()).toEqual(["Atlas", "Travel"]);
    await waitFor(() => {
      expect(resultText()).toContain("Atlas design guide");
      expect(resultText()).toContain("Weekend walking guide");
      expect(resultText()).not.toContain("Quarterly research board");
    });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("2 folders");
    expect(activeBar()).toMatch(/(Travel, Atlas|Atlas, Travel) · with descendants/);
  });

  it("goes back to one folder on a plain click, and to everything with All bookmarks", async () => {
    const user = await setup();
    await user.click(navRow("Atlas"));
    await modClick(user, "Travel");
    await user.click(navRow("Research"));
    expect(selectedFolders()).toEqual(["Research"]);
    await user.click(screen.getByRole("button", { name: /^All bookmarks/ }));
    expect(selectedFolders()).toEqual([]);
    expect(activeBar()).not.toContain("with descendants");
  });

  it("selects a range of sidebar folders with Shift-click", async () => {
    const user = await setup();
    const names = navRows().map(row => row.querySelector(".nav-label")?.textContent);
    const from = names.indexOf("Projects"), to = names.indexOf("Research");
    await user.click(navRow("Projects"));
    await user.keyboard("{Shift>}");
    await user.click(navRow("Research"));
    await user.keyboard("{/Shift}");
    expect(selectedFolders()).toEqual(names.slice(Math.min(from, to), Math.max(from, to) + 1));
  });

  it("starts a Shift range from a selected folder, not from one chosen before the scope changed", async () => {
    const user = await setup();
    await user.click(navRow("Projects"));
    await user.click(screen.getByRole("button", { name: /^All bookmarks/ }));
    await user.keyboard("{Shift>}");
    await user.click(navRow("Research"));
    await user.keyboard("{/Shift}");
    expect(selectedFolders()).toEqual(["Research"]);
  });

  it("copies every bookmark inside the selected folders from the sidebar menu", async () => {
    const user = await setup();
    await user.click(navRow("Projects"));
    await modClick(user, "Research");
    await user.pointer({ keys: "[MouseRight]", target: navRow("Research") });
    const menu = await screen.findByRole("menu", { name: "Actions for 2 selected folders" });
    // Projects holds 2 bookmarks (in Atlas); Research holds 3 (one of them in Methods).
    await user.click(within(menu).getByRole("menuitem", { name: /^Copy 5 URLs/ }));
    expect(await screen.findByText("Copied 5 URLs")).toBeTruthy();
    expect((await navigator.clipboard.readText()).split("\n")).toHaveLength(5);
  });

  it("drops a disabled profile's folders from the selection", async () => {
    const user = await setup();
    await user.click(navRow("Atlas"));
    await modClick(user, "Travel");
    await user.click(screen.getByRole("button", { name: "Profiles & settings" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("switch", { name: /^Work/ }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close settings" }));
    await waitFor(() => expect(selectedFolders()).toEqual(["Travel"]));
    expect(activeBar()).toContain("Travel · with descendants");
  });
});

const nextFrames = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

// WebKit on macOS does not focus a button when it is clicked, so these clicks use fireEvent, which
// (unlike userEvent) leaves focus where it was, as the packaged app does.
describe("sidebar keyboard navigation after a click", () => {
  it("a clicked folder takes keyboard focus, so the arrow keys move through folders", async () => {
    const user = await setup();
    await user.click(screen.getByRole("searchbox", { name: "Search bookmarks" }));
    fireEvent.click(navRow("Projects"));
    await waitFor(() => expect(document.activeElement).toBe(navRow("Projects")));
    const rows = navRows();
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(rows[rows.indexOf(navRow("Projects")) + 1]);
  });

  it("a folder whose branch arrow was clicked takes keyboard focus", async () => {
    const user = await setup();
    await user.click(screen.getByRole("searchbox", { name: "Search bookmarks" }));
    fireEvent.click(navRow("Projects").querySelector("[data-branch]")!);
    await waitFor(() => expect(document.activeElement).toBe(navRow("Projects")));
    await user.keyboard("{ArrowRight}");
    expect(navRow("Projects").getAttribute("aria-expanded")).toBe("true");
  });

  it("a click elsewhere right after clicking a folder keeps its focus", async () => {
    await setup();
    // Let focus moves still pending from the previous test (two frames) finish first.
    await nextFrames();
    const search = screen.getByRole("searchbox", { name: "Search bookmarks" });
    fireEvent.click(navRow("Projects"));
    search.focus();
    await nextFrames();
    expect(document.activeElement).toBe(search);
  });
});
