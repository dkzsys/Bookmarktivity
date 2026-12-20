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
    await user.click(row("Projects"));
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

  // The column header is hidden from assistive technology, so the box is found by its class.
  const allBox = () => document.querySelector<HTMLInputElement>(".lh-check input")!;

  it("shows in the header box whether some or all rows are selected", async () => {
    const user = await setup();
    await user.click(row("Reading"));
    expect(allBox().checked).toBe(false);
    expect(allBox().indeterminate).toBe(true);
    await user.keyboard(`{${mod}>}a{/${mod}}`);
    expect(allBox().checked).toBe(true);
    expect(allBox().indeterminate).toBe(false);
  });

  it("selects every row from the header box, then clears", async () => {
    const user = await setup();
    await user.click(allBox());
    expect(selectedNames()).toEqual(["Projects", "Reading", "Research", "Travel"]);
    await user.click(allBox());
    expect(selectedNames()).toEqual([]);
    expect(screen.queryByText(/\d+ selected/)).toBeNull();
  });

  it("keeps the header box in step after a new search", async () => {
    const user = await setup();
    await user.click(allBox());
    await user.type(screen.getByRole("searchbox", { name: "Search bookmarks" }), "Atlas");
    await waitFor(() => expect(within(results()).queryAllByRole("treeitem").some(item => item.textContent?.startsWith("Atlas"))).toBe(true));
    const states = within(results()).queryAllByRole("treeitem").map(item => item.getAttribute("aria-selected") === "true");
    expect(allBox().checked).toBe(states.every(Boolean));
    expect(allBox().indeterminate).toBe(states.some(Boolean) && !states.every(Boolean));
  });

  it("lists Space and Command or Control+arrows in Keyboard shortcuts", async () => {
    const user = await setup();
    await user.click(screen.getByRole("button", { name: "Profiles & settings" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("tab", { name: "Keyboard shortcuts" }));
    for (const line of ["Tick or untick the focused result", "Move without changing the selection"]) expect(within(screen.getByRole("dialog")).getByText(line)).toBeTruthy();
  });

  const branch = (name: string) => row(name).querySelector<HTMLElement>("[data-result-branch]")!;

  it("keeps the ticks when a folder is opened or closed with its arrow", async () => {
    const user = await setup();
    await user.click(row("Reading"));
    await user.click(check("Travel"));
    await user.click(branch("Projects"));
    await waitFor(() => row("Atlas"));
    expect(selectedNames()).toEqual(["Reading", "Travel"]);
  });

  it("keeps ticks inside a folder when the folder is closed", async () => {
    const user = await setup();
    await user.click(row("Reading"));
    await user.click(branch("Projects"));
    await waitFor(() => row("Atlas"));
    await user.click(check("Atlas"));
    expect(screen.getByText("2 selected")).toBeTruthy();
    await user.click(branch("Projects"));
    await waitFor(() => expect(within(results()).queryAllByRole("treeitem").some(item => item.textContent?.startsWith("Atlas"))).toBe(false));
    expect(screen.getByText("2 selected")).toBeTruthy();
  });

  it("does not open an item when its box is double-clicked", async () => {
    const user = await setup();
    const before = row("Travel").getAttribute("aria-expanded");
    await user.dblClick(check("Travel"));
    expect(row("Travel").getAttribute("aria-expanded")).toBe(before);
  });

  it("copies the ticked rows, not the focused one, from the keyboard", async () => {
    const user = await setup();
    await user.click(branch("Projects"));
    await waitFor(() => row("Atlas"));
    await user.click(branch("Atlas"));
    await waitFor(() => row("Project plan"));
    await user.click(row("Project plan"));
    await user.click(check("Atlas design guide"));
    // Move focus off the ticked rows without changing them.
    const ticked = row("Atlas design guide");
    await waitFor(() => expect(document.activeElement).toBe(ticked));
    await user.keyboard(`{${mod}>}{ArrowUp}{/${mod}}`);
    await waitFor(() => expect(document.activeElement).not.toBe(ticked));
    expect((document.activeElement as HTMLElement).getAttribute("aria-selected")).toBe("false");
    await user.keyboard(`{${mod}>}c{/${mod}}`);
    expect(await screen.findByText("Copied 2 URLs")).toBeTruthy();
    expect((await navigator.clipboard.readText()).split("\n").sort()).toEqual([
      "https://docs.example.com/atlas/design-guide",
      "https://docs.example.com/atlas/project-plan"
    ]);
  });
});
