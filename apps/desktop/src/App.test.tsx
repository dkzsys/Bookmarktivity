// Smoke tests: render the whole app in the browser-preview mode, which uses the synthetic
// bookmarks in sample.ts, and drive it the way a user would.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import App from "./App";

const results = () => screen.getByRole("tree", { name: "Search results" });
const resultNames = () => within(results()).queryAllByRole("treeitem").map(row => row.textContent ?? "");

describe("App (browser preview)", () => {
  it("shows the synthetic workspace", async () => {
    render(<App />);
    expect(await screen.findByText(/Browser preview with synthetic bookmarks/)).toBeTruthy();
    // With no query, results start as collapsed top-level folders from every enabled profile.
    await waitFor(() => expect(resultNames().map(name => name.split("Top-level")[0])).toEqual(["Projects", "Reading", "Research", "Travel"]));
    expect(within(screen.getByRole("tree", { name: "Folders" })).getAllByRole("treeitem").length).toBeGreaterThan(0);
  });

  it("narrows results as you type a search", async () => {
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => expect(resultNames().some(name => name.includes("Travel"))).toBe(true));
    await user.type(screen.getByRole("searchbox", { name: "Search bookmarks" }), "url:atlas");
    await waitFor(() => {
      const names = resultNames();
      expect(names.some(name => name.includes("Atlas design guide"))).toBe(true);
      expect(names.some(name => name.includes("Travel"))).toBe(false);
    });
  });

  it("shows an explanation for an invalid query", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByRole("searchbox", { name: "Search bookmarks" }), "\"unclosed");
    expect((await screen.findAllByText(/Close the quoted phrase/)).length).toBeGreaterThan(0);
  });

  it("opens and closes Profiles & settings", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Profiles & settings" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("tab", { name: "Local bookmark profiles" })).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Close settings" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens a result's context menu and closes it with Escape", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByRole("searchbox", { name: "Search bookmarks" }), "\"design guide\"");
    const row = await waitFor(() => {
      const match = within(results()).getAllByRole("treeitem").find(item => item.textContent?.includes("Atlas design guide"));
      expect(match).toBeTruthy();
      return match!;
    });
    await user.pointer({ keys: "[MouseRight]", target: row });
    const menu = await screen.findByRole("menu", { name: /Actions for Atlas design guide/ });
    expect(within(menu).getByRole("menuitem", { name: /Copy URL/ })).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu", { name: /Actions for/ })).toBeNull());
  });

  it("shows a toast when a context-menu action runs", async () => {
    const user = userEvent.setup();
    render(<App />);
    const row = await waitFor(() => {
      const match = within(results()).getAllByRole("treeitem").find(item => item.textContent?.startsWith("Projects"));
      expect(match).toBeTruthy();
      return match!;
    });
    await user.pointer({ keys: "[MouseRight]", target: row });
    await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /Copy path/ }));
    // jsdom's clipboard may be missing or present; either outcome is reported in a toast.
    expect(await screen.findByText(/^(Path copied|Clipboard unavailable)$/)).toBeTruthy();
    expect(screen.queryByRole("menu", { name: /Actions for/ })).toBeNull();
  });
});
