// Checkboxes on result rows, driven through the browser-preview workspace.
// With no query the results are four collapsed top-level folders: Projects, Reading, Research, Travel.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import App from "./App";

const results = () => screen.getByRole("tree", { name: "Search results" });
const row = (name: string) => {
  const match = within(results()).queryAllByRole("treeitem").find(item => item.textContent?.startsWith(name));
  if (!match) throw new Error(`No result row starting with ${name}`);
  return match;
};
const check = (name: string) => row(name).querySelector<HTMLElement>("[data-result-check]")!;
const selectedNames = () => within(results()).queryAllByRole("treeitem")
  .filter(item => item.getAttribute("aria-selected") === "true")
  .map(item => ["Projects", "Reading", "Research", "Travel"].find(name => item.textContent?.startsWith(name)) ?? item.textContent);

async function setup() {
  const user = userEvent.setup();
  render(<App />);
  await waitFor(() => row("Travel"));
  return user;
}

describe("result checkboxes", () => {
  it("puts a checkbox on every row", async () => {
    await setup();
    const rows = within(results()).getAllByRole("treeitem");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every(item => item.querySelector("[data-result-check]"))).toBe(true);
  });

  it("adds and removes a row when its box is clicked", async () => {
    const user = await setup();
    await user.click(row("Projects"));
    await user.click(check("Research"));
    await user.click(check("Travel"));
    expect(selectedNames()).toEqual(["Projects", "Research", "Travel"]);
    expect(screen.getByText("3 selected")).toBeTruthy();
    await user.click(check("Research"));
    expect(selectedNames()).toEqual(["Projects", "Travel"]);
  });

  it("selects a range when a box is Shift-clicked", async () => {
    const user = await setup();
    await user.click(row("Reading"));
    await user.keyboard("{Shift>}");
    await user.click(check("Travel"));
    await user.keyboard("{/Shift}");
    expect(selectedNames()).toEqual(["Reading", "Research", "Travel"]);
  });

  it("does not open or close a folder when its box is clicked", async () => {
    const user = await setup();
    const before = row("Projects").getAttribute("aria-expanded");
    await user.click(check("Projects"));
    expect(row("Projects").getAttribute("aria-expanded")).toBe(before);
  });

  it("marks rows under a checked folder as included", async () => {
    const user = await setup();
    await user.click(row("Projects").querySelector<HTMLElement>("[data-result-branch]")!);
    await waitFor(() => row("Atlas"));
    // Opening Projects with its arrow already selects it.
    expect(selectedNames()).toEqual(["Projects"]);
    await user.click(check("Travel"));
    expect(row("Atlas").classList.contains("included")).toBe(true);
    expect(row("Atlas").getAttribute("aria-selected")).toBe("false");
    expect(row("Projects").classList.contains("included")).toBe(false);
    expect(row("Reading").classList.contains("included")).toBe(false);
  });
});
