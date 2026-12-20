// Checkboxes on result rows, driven through the browser-preview workspace.
// With no query the results are four collapsed top-level folders: Projects, Reading, Research, Travel.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import App from "./App";

// Matches the app: Command on macOS, Control elsewhere (jsdom reports neither, so Control).
const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "Meta" : "Control";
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

// Command/Control+arrow moves the focus a frame later; wait for that, as a person's next keypress would.
async function moveTo(user: ReturnType<typeof userEvent.setup>, steps: number, focused: string) {
  for (let step = 0; step < steps; step++) {
    const from = document.activeElement;
    await user.keyboard(`{${mod}>}{ArrowDown}{/${mod}}`);
    await waitFor(() => expect(document.activeElement).not.toBe(from));
  }
  await waitFor(() => expect(document.activeElement).toBe(row(focused)));
}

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

  it("moves with Command or Control+arrows without changing the ticks", async () => {
    const user = await setup();
    await user.click(row("Projects"));
    await moveTo(user, 2, "Research");
    expect(selectedNames()).toEqual(["Projects"]);
  });

  it("ticks and unticks the focused row with Space", async () => {
    const user = await setup();
    await user.click(row("Projects"));
    await moveTo(user, 2, "Research");
    await user.keyboard(" ");
    expect(selectedNames()).toEqual(["Projects", "Research"]);
    await user.keyboard(" ");
    expect(selectedNames()).toEqual(["Projects"]);
  });

  it("ticks a range with Shift+Space", async () => {
    const user = await setup();
    await user.click(row("Reading"));
    await moveTo(user, 2, "Travel");
    await user.keyboard("{Shift>} {/Shift}");
    expect(selectedNames()).toEqual(["Reading", "Research", "Travel"]);
  });
});
