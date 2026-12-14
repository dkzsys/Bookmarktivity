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

const pressed = () => [...document.querySelectorAll(".nav-profile[aria-pressed='true'] .nav-group-name")].map(name => name.textContent);
const press = (user: ReturnType<typeof userEvent.setup>, key: string) => user.keyboard(`{${mod}>}${key}{/${mod}}`);

describe("profile shortcuts", () => {
  it("goes to a profile by its place in the sidebar, and to everything with 0", async () => {
    const user = await setup();
    await press(user, "1");
    expect(pressed()).toEqual(["Local"]);
    await press(user, "3");
    expect(pressed()).toEqual(["Chrome · Work"]);
    await press(user, "9");
    expect(pressed()).toEqual(["Chrome · Work"]);
    await press(user, "0");
    expect(pressed()).toEqual([]);
    expect(heading()).toBe("All bookmarks");
  });

  it("works while typing in the search box", async () => {
    const user = await setup();
    await user.click(searchBox());
    await press(user, "3");
    expect(pressed()).toEqual(["Chrome · Work"]);
  });

  it("keeps the profile when search is focused", async () => {
    const user = await setup();
    await press(user, "3");
    await press(user, "f");
    await waitFor(() => expect(document.activeElement).toBe(searchBox()));
    await user.keyboard("design");
    expect(pressed()).toEqual(["Chrome · Work"]);
    await waitFor(() => {
      expect(resultText()).toContain("Atlas design guide");
      expect(resultText()).not.toContain("Design");
    });
  });

  it("keeps selected folders when search is focused", async () => {
    const user = await setup();
    await user.click(navRow("Atlas"));
    await press(user, "f");
    expect(selectedFolders()).toEqual(["Atlas"]);
  });

  it("resets the profile with Escape twice", async () => {
    const user = await setup();
    await press(user, "3");
    expect(pressed()).toEqual(["Chrome · Work"]);
    await user.click(document.body);
    await user.keyboard("{Escape}{Escape}");
    await waitFor(() => expect(heading()).toBe("All bookmarks"));
  });

  it("lists the shortcuts in Settings", async () => {
    const user = await setup();
    await user.click(screen.getByRole("button", { name: /Profiles & settings/ }));
    await user.click(screen.getByRole("tab", { name: "Keyboard shortcuts" }));
    const panel = screen.getByRole("tabpanel");
    const lines = [...panel.querySelectorAll(".shortcut-line")].map(line => line.textContent);
    expect(lines.some(line => line?.startsWith("Search") && !line.startsWith("Search within"))).toBe(true);
    expect(lines.some(line => line?.startsWith("Global search"))).toBe(false);
    expect(lines.some(line => /^Go to a profile in the sidebar.*1–9/.test(line ?? ""))).toBe(true);
    expect(lines.some(line => /^All bookmarks.*0/.test(line ?? ""))).toBe(true);
  });
});

describe("profile shortcuts and reassigned shortcuts", () => {
  it("refuses a Command or Control digit for another action", async () => {
    const user = await setup();
    await user.click(screen.getByRole("button", { name: /Profiles & settings/ }));
    await user.click(screen.getByRole("tab", { name: "Keyboard shortcuts" }));
    const line = [...document.querySelectorAll(".shortcut-line")].find(row => row.textContent?.startsWith("Navigate to results")) as HTMLElement;
    await user.click(within(line).getByRole("button"));
    await press(user, "2");
    await waitFor(() => expect(document.querySelector(".toast")?.textContent).toBe("That shortcut goes to a profile in the sidebar. Choose another."));
    await user.keyboard("{Escape}");
    expect(within(line).getByRole("button").textContent).not.toMatch(/2$/);
  });
});
