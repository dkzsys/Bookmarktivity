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
