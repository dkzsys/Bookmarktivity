// Folding a profile in the folders sidebar: hide or show all of its folders, or expand or collapse them together.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import App from "./App";

const navTree = () => screen.getByRole("tree", { name: "Folders" });
const queryNavRow = (name: string) => within(navTree()).queryAllByRole("treeitem").find(row => row.querySelector(".nav-label")?.textContent === name);
const navRow = (name: string) => {
  const match = queryNavRow(name);
  if (!match) throw new Error(`No sidebar folder ${name}`);
  return match;
};
const profileHeader = (label: string) => screen.getByRole("button", { name: new RegExp(`^${label}`) });
const foldButton = (label: string) => screen.getByRole("button", { name: new RegExp(`^(Hide|Show) folders in ${label}$`) });
const heading = () => screen.getByRole("heading", { level: 1 }).textContent;
const resultText = () => within(screen.getByRole("tree", { name: "Search results" })).queryAllByRole("treeitem").map(row => row.textContent ?? "").join("\n");

async function setup() {
  const user = userEvent.setup();
  render(<App />);
  await waitFor(() => navRow("Atlas"));
  return user;
}

describe("folding a profile", () => {
  it("hides a profile's folders and shows them again", async () => {
    const user = await setup();
    expect(foldButton("Chrome · Work").getAttribute("aria-label")).toBe("Hide folders in Chrome · Work");
    expect(foldButton("Chrome · Work").getAttribute("aria-expanded")).toBe("true");
    await user.click(foldButton("Chrome · Work"));
    expect(queryNavRow("Projects")).toBeUndefined();
    expect(queryNavRow("Research")).toBeUndefined();
    expect(queryNavRow("Reading")).toBeTruthy();
    expect(profileHeader("Chrome · Work")).toBeTruthy();
    expect(foldButton("Chrome · Work").getAttribute("aria-label")).toBe("Show folders in Chrome · Work");
    expect(foldButton("Chrome · Work").getAttribute("aria-expanded")).toBe("false");
    await user.click(foldButton("Chrome · Work"));
    expect(queryNavRow("Projects")).toBeTruthy();
    expect(queryNavRow("Atlas")).toBeTruthy();
  });

  it("does not scope the search", async () => {
    const user = await setup();
    await user.click(foldButton("Chrome · Work"));
    expect(profileHeader("Chrome · Work").getAttribute("aria-pressed")).toBe("false");
    expect(heading()).toBe("All bookmarks");
  });

  it("keeps a selected folder selected while its profile is folded", async () => {
    const user = await setup();
    await user.click(navRow("Atlas"));
    await user.click(foldButton("Chrome · Work"));
    expect(heading()).toBe("Atlas");
    await waitFor(() => expect(resultText()).toContain("Atlas design guide"));
    expect(resultText()).not.toContain("Weekend walking guide");
  });

  it("leaves folds alone with the top Collapse all and Expand all", async () => {
    const user = await setup();
    await user.click(foldButton("Chrome · Work"));
    const actions = document.querySelector<HTMLElement>(".folder-actions")!;
    await user.click(within(actions).getByRole("button", { name: "Collapse all" }));
    await user.click(within(actions).getByRole("button", { name: "Expand all" }));
    expect(queryNavRow("Projects")).toBeUndefined();
    expect(queryNavRow("Design")).toBeTruthy();
    expect(foldButton("Chrome · Work").getAttribute("aria-expanded")).toBe("false");
  });

  it("folds Local too", async () => {
    const user = await setup();
    expect(foldButton("Local").getAttribute("aria-expanded")).toBe("true");
    expect(await screen.findByText(/Keep your own bookmarks here/)).toBeTruthy();
    await user.click(foldButton("Local"));
    expect(foldButton("Local").getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector(".nav-group .sidebar-hint")).toBeNull();
  });
});

const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "Meta" : "Control";
const workFolders = ["Projects", "Atlas", "Research", "Methods"];
async function profileMenuItem(user: ReturnType<typeof userEvent.setup>, label: string, item: RegExp) {
  await user.pointer({ keys: "[MouseRight]", target: profileHeader(label) });
  return within(await screen.findByRole("menu")).getByRole("menuitem", { name: item });
}

describe("expanding and collapsing a whole profile", () => {
  it("collapses every folder of one profile from its menu", async () => {
    const user = await setup();
    await user.click(await profileMenuItem(user, "Chrome · Work", /^Collapse all/));
    expect(navRow("Projects").getAttribute("aria-expanded")).toBe("false");
    expect(navRow("Research").getAttribute("aria-expanded")).toBe("false");
    expect(queryNavRow("Atlas")).toBeUndefined();
    expect(queryNavRow("Methods")).toBeUndefined();
    expect(queryNavRow("Design")).toBeTruthy();
    expect(foldButton("Chrome · Work").getAttribute("aria-expanded")).toBe("true");
  });

  it("expands every folder of a folded profile from its menu", async () => {
    const user = await setup();
    await user.click(navRow("Projects").querySelector<HTMLElement>("[data-branch]")!);
    expect(queryNavRow("Atlas")).toBeUndefined();
    await user.click(foldButton("Chrome · Work"));
    await user.click(await profileMenuItem(user, "Chrome · Work", /^Expand all/));
    expect(queryNavRow("Atlas")).toBeTruthy();
    expect(queryNavRow("Methods")).toBeTruthy();
    expect(foldButton("Chrome · Work").getAttribute("aria-expanded")).toBe("true");
  });

  it("shows the shortcuts in the menu", async () => {
    const user = await setup();
    expect((await profileMenuItem(user, "Chrome · Work", /^Expand all/)).textContent).toMatch(/E$/);
    expect(within(screen.getByRole("menu")).getByRole("menuitem", { name: /^Collapse all/ }).textContent).toMatch(/E$/);
  });

  it("collapses and expands with the shortcuts on a focused profile header", async () => {
    const user = await setup();
    profileHeader("Chrome · Work").focus();
    await user.keyboard(`{${mod}>}{Shift>}e{/Shift}{/${mod}}`);
    expect(queryNavRow("Atlas")).toBeUndefined();
    expect(queryNavRow("Design")).toBeTruthy();
    await user.keyboard(`{${mod}>}e{/${mod}}`);
    expect(queryNavRow("Atlas")).toBeTruthy();
  });

  it("acts on the open profile menu's profile with the shortcuts", async () => {
    const user = await setup();
    await profileMenuItem(user, "Chrome · Work", /^Collapse all/);
    await user.keyboard(`{${mod}>}{Shift>}e{/Shift}{/${mod}}`);
    expect(queryNavRow("Atlas")).toBeUndefined();
    expect(queryNavRow("Design")).toBeTruthy();
  });

  it("folds with the left arrow and unfolds with the right arrow on a focused profile header", async () => {
    const user = await setup();
    profileHeader("Chrome · Work").focus();
    await user.keyboard("{ArrowLeft}");
    expect(queryNavRow("Projects")).toBeUndefined();
    expect(document.activeElement).toBe(profileHeader("Chrome · Work"));
    await user.keyboard("{ArrowRight}");
    expect(queryNavRow("Projects")).toBeTruthy();
  });

  it("skips a folded profile's folders with the arrow keys", async () => {
    const user = await setup();
    const labels = () => within(navTree()).getAllByRole("treeitem").map(row => row.querySelector(".nav-label")?.textContent ?? "");
    const before = labels()[labels().indexOf("Projects") - 1] ?? labels()[labels().indexOf("Methods") + 1];
    await user.click(foldButton("Chrome · Work"));
    navRow(before).focus();
    await user.keyboard("{ArrowDown}");
    await user.keyboard("{ArrowUp}");
    await user.keyboard("{ArrowDown}");
    const focused = (document.activeElement as HTMLElement).querySelector(".nav-label")?.textContent ?? "";
    expect(workFolders).not.toContain(focused);
  });
});

describe("unfolding", () => {
  it("unfolds a profile when its shortcut goes to it", async () => {
    const user = await setup();
    await user.click(foldButton("Chrome · Work"));
    const digit = [...document.querySelectorAll<HTMLElement>("[data-profile-id]")].indexOf(profileHeader("Chrome · Work")) + 1;
    expect(digit).toBeGreaterThan(0);
    await user.keyboard(`{${mod}>}${digit}{/${mod}}`);
    expect(profileHeader("Chrome · Work").getAttribute("aria-pressed")).toBe("true");
    expect(queryNavRow("Projects")).toBeTruthy();
  });

  it("unfolds a folder's profile with Show in sidebar", async () => {
    const user = await setup();
    await user.click(foldButton("Chrome · Work"));
    await user.click(screen.getByRole("searchbox", { name: "Search bookmarks" }));
    await user.paste("\"design guide\"");
    const results = () => within(screen.getByRole("tree", { name: "Search results" })).queryAllByRole("treeitem");
    await waitFor(() => expect(results().find(row => row.textContent?.startsWith("Atlas design guide"))).toBeTruthy());
    await user.pointer({ keys: "[MouseRight]", target: results().find(row => row.textContent?.startsWith("Atlas design guide"))! });
    await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /^Show in sidebar/ }));
    await waitFor(() => expect(document.activeElement).toBe(navRow("Atlas")));
  });
});

describe("review fixes", () => {
  it("unfolds Local when a new folder is created in it", async () => {
    const user = await setup();
    await user.click(foldButton("Local"));
    await user.click(screen.getByRole("button", { name: "New local folder" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByRole("textbox", { name: "Name" }), "Inbox");
    await user.click(within(dialog).getByRole("button", { name: "Create folder" }));
    await waitFor(() => expect(queryNavRow("Inbox")).toBeTruthy());
    expect(foldButton("Local").getAttribute("aria-expanded")).toBe("true");
  });

  it("folds and unfolds with the arrow keys on a focused fold button", async () => {
    const user = await setup();
    foldButton("Chrome · Work").focus();
    await user.keyboard("{ArrowLeft}");
    expect(queryNavRow("Projects")).toBeUndefined();
    await user.keyboard("{ArrowRight}");
    expect(queryNavRow("Projects")).toBeTruthy();
  });

  it("collapses the profile's folders with the shortcut on a focused fold button", async () => {
    const user = await setup();
    foldButton("Chrome · Work").focus();
    await user.keyboard(`{${mod}>}{Shift>}e{/Shift}{/${mod}}`);
    expect(queryNavRow("Atlas")).toBeUndefined();
    expect(queryNavRow("Design")).toBeTruthy();
  });
});
