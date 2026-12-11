// Multi-selection in the results list, driven through the browser-preview workspace.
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
const selectedNames = () => within(results()).queryAllByRole("treeitem")
  .filter(item => item.getAttribute("aria-selected") === "true")
  .map(item => ["Projects", "Reading", "Research", "Travel"].find(name => item.textContent?.startsWith(name)) ?? item.textContent);

// The app focuses the next row a frame after a key; wait for that, as a person's next keypress would.
async function press(user: ReturnType<typeof userEvent.setup>, keys: string, focused: string) {
  await user.keyboard(keys);
  await waitFor(() => expect(document.activeElement).toBe(row(focused)));
}

async function setup() {
  const user = userEvent.setup();
  render(<App />);
  await waitFor(() => row("Travel"));
  return user;
}

describe("results multi-selection", () => {
  it("marks the results tree as multi-selectable", async () => {
    await setup();
    expect(results().getAttribute("aria-multiselectable")).toBe("true");
  });

  it("adds and removes rows with Command or Control-click", async () => {
    const user = await setup();
    await user.click(row("Projects"));
    await user.keyboard(`{${mod}>}`);
    await user.click(row("Research"));
    await user.click(row("Travel"));
    await user.keyboard(`{/${mod}}`);
    expect(selectedNames()).toEqual(["Projects", "Research", "Travel"]);
    expect(screen.getByText("3 selected")).toBeTruthy();
    await user.keyboard(`{${mod}>}`);
    await user.click(row("Research"));
    await user.keyboard(`{/${mod}}`);
    expect(selectedNames()).toEqual(["Projects", "Travel"]);
  });

  it("selects a range with Shift-click", async () => {
    const user = await setup();
    await user.click(row("Reading"));
    await user.keyboard("{Shift>}");
    await user.click(row("Travel"));
    await user.keyboard("{/Shift}");
    expect(selectedNames()).toEqual(["Reading", "Research", "Travel"]);
  });

  it("extends and shrinks the range with Shift and the arrow keys", async () => {
    const user = await setup();
    await user.click(row("Projects"));
    await press(user, "{Shift>}{ArrowDown}", "Reading");
    await press(user, "{ArrowDown}{/Shift}", "Research");
    expect(selectedNames()).toEqual(["Projects", "Reading", "Research"]);
    await press(user, "{Shift>}{ArrowUp}{/Shift}", "Reading");
    expect(selectedNames()).toEqual(["Projects", "Reading"]);
  });

  it("goes back to a single row on a plain click or arrow", async () => {
    const user = await setup();
    await user.click(row("Projects"));
    await press(user, "{Shift>}{ArrowDown}", "Reading");
    await press(user, "{ArrowDown}{/Shift}", "Research");
    await press(user, "{ArrowDown}", "Travel");
    expect(selectedNames()).toEqual(["Travel"]);
    await user.keyboard(`{${mod}>}`);
    await user.click(row("Projects"));
    await user.keyboard(`{/${mod}}`);
    await user.click(row("Reading"));
    expect(selectedNames()).toEqual(["Reading"]);
  });

  it("selects all results with Command or Control+A in the list only", async () => {
    const user = await setup();
    await user.click(screen.getByRole("searchbox", { name: "Search bookmarks" }));
    await user.keyboard(`{${mod}>}a{/${mod}}`);
    expect(selectedNames().length).toBeLessThanOrEqual(1);
    await user.click(row("Reading"));
    await user.keyboard(`{${mod}>}a{/${mod}}`);
    expect(selectedNames()).toEqual(["Projects", "Reading", "Research", "Travel"]);
    expect(screen.getByText("4 selected")).toBeTruthy();
  });

  it("clears the selection back to the current row with Escape", async () => {
    const user = await setup();
    await user.click(row("Reading"));
    await user.keyboard(`{${mod}>}a{/${mod}}`);
    await user.keyboard("{Escape}");
    expect(selectedNames()).toEqual(["Reading"]);
    expect(screen.queryByText(/\d+ selected/)).toBeNull();
    expect(screen.queryByText("Press Escape again to reset")).toBeNull();
  });

  it("keeps selected rows that are still listed after the results change", async () => {
    const user = await setup();
    await user.click(row("Reading"));
    await user.keyboard(`{${mod}>}a{/${mod}}`);
    // Pasted in one go: typing it letter by letter passes through queries that match neither folder.
    await user.click(screen.getByRole("searchbox", { name: "Search within results" }));
    await user.paste("Travel OR Reading");
    await waitFor(() => {
      const names = within(results()).queryAllByRole("treeitem").map(item => item.textContent ?? "");
      expect(names.some(name => name.startsWith("Travel"))).toBe(true);
      expect(names.some(name => name.startsWith("Projects"))).toBe(false);
    });
    expect(selectedNames()).toEqual(["Reading", "Travel"]);
    expect(screen.getByText("2 selected")).toBeTruthy();
  });
});
