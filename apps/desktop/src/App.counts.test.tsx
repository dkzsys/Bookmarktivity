// Folder counts in the results: "found of total" when the search shows only part of a folder.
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

describe("result folder counts", () => {
  it("shows found of total when the search shows part of a folder", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByRole("searchbox", { name: "Search bookmarks" }), "research");
    // Research holds 3 bookmarks; its Methods subfolder doesn't match, so only 2 are listed under it.
    const count = await waitFor(() => within(row("Research")).getByLabelText("2 of 3 bookmarks in these results"));
    expect(count.textContent).toBe("2 of 3");
  });

  it("shows a single number when every bookmark is listed", async () => {
    render(<App />);
    const count = await waitFor(() => within(row("Projects")).getByLabelText(/^\d+ bookmarks including subfolders$/));
    expect(count.textContent).toMatch(/^\d+$/);
  });
});
