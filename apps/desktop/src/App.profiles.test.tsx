// Choosing a whole profile in the sidebar: results and search stay within it.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import App from "./App";

const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "Meta" : "Control";
const navTree = () => screen.getByRole("tree", { name: "Folders" });
const navRow = (name: string) => {
  const match = within(navTree()).getAllByRole("treeitem").find(row => row.querySelector(".nav-label")?.textContent === name);
  if (!match) throw new Error(`No sidebar folder ${name}`);
  return match;
};
const selectedFolders = () => within(navTree()).getAllByRole("treeitem").filter(row => row.getAttribute("aria-selected") === "true").map(row => row.querySelector(".nav-label")?.textContent);
const profileHeader = (label: string) => screen.getByRole("button", { name: new RegExp(`^${label}`) });
const resultText = () => within(screen.getByRole("tree", { name: "Search results" })).queryAllByRole("treeitem").map(row => row.textContent ?? "").join("\n");
const heading = () => screen.getByRole("heading", { level: 1 }).textContent;
const activeBar = () => document.querySelector(".active-bar")?.textContent ?? "";
const searchBox = () => screen.getByRole("searchbox", { name: "Search bookmarks" }) as HTMLInputElement;

async function setup() {
  const user = userEvent.setup();
  render(<App />);
  await waitFor(() => navRow("Atlas"));
  return user;
}

describe("profile scope from the sidebar", () => {
  it("shows only the chosen profile's bookmarks", async () => {
    const user = await setup();
    await user.click(profileHeader("Chrome · Work"));
    expect(profileHeader("Chrome · Work").getAttribute("aria-pressed")).toBe("true");
    await waitFor(() => {
      expect(resultText()).toContain("Projects");
      expect(resultText()).toContain("Research");
      expect(resultText()).not.toContain("Reading");
    });
    expect(heading()).toBe("Chrome · Work");
    expect(document.querySelector(".breadcrumb strong")?.textContent).toBe("Chrome · Work");
    expect(activeBar()).toContain("Profile: Chrome · Work");
    expect(searchBox().placeholder).toBe("Search in Chrome · Work…");
  });

  it("swaps the profile for a folder, and a folder for the profile", async () => {
    const user = await setup();
    await user.click(profileHeader("Chrome · Work"));
    await user.click(navRow("Atlas"));
    expect(profileHeader("Chrome · Work").getAttribute("aria-pressed")).toBe("false");
    expect(selectedFolders()).toEqual(["Atlas"]);
    await user.keyboard(`{${mod}>}`);
    await user.click(navRow("Research"));
    await user.keyboard(`{/${mod}}`);
    expect(profileHeader("Chrome · Work").getAttribute("aria-pressed")).toBe("false");
    await user.click(profileHeader("Edge · Personal"));
    expect(selectedFolders()).toEqual([]);
    expect(heading()).toBe("Edge · Personal");
  });

  it("returns to everything with All bookmarks", async () => {
    const user = await setup();
    await user.click(profileHeader("Local"));
    await user.click(screen.getByRole("button", { name: /^All bookmarks/ }));
    expect(profileHeader("Local").getAttribute("aria-pressed")).toBe("false");
    expect(heading()).toBe("All bookmarks");
    expect(searchBox().placeholder).toBe("Search by name, folder or URL…");
  });

  it("drops the scope when its profile is turned off", async () => {
    const user = await setup();
    await user.click(profileHeader("Chrome · Work"));
    await user.click(screen.getByRole("button", { name: /Profiles & settings/ }));
    await user.click(screen.getByRole("switch", { name: /^Work/ }));
    await waitFor(() => expect(heading()).toBe("All bookmarks"));
  });
});
