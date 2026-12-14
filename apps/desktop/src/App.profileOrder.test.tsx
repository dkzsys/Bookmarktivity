// Reordering the sidebar's profile groups, which also sets Cmd+1–9.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import App from "./App";

const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "Meta" : "Control";
const groupOrder = () => [...document.querySelectorAll(".sidebar .nav-group-name")].map(node => node.textContent);
const profileHeader = (label: string) => screen.getByRole("button", { name: new RegExp(`^${label}`) });
const groupLabel = (label: string) => profileHeader(label).closest(".nav-group-label") as HTMLElement;
const heading = () => screen.getByRole("heading", { level: 1 }).textContent;
const menu = () => screen.getByRole("menu");

async function setup() {
  const user = userEvent.setup();
  render(<App />);
  await waitFor(() => expect(groupOrder()).toHaveLength(3));
  return user;
}

describe("profile order in the sidebar", () => {
  it("starts in the default order", async () => {
    await setup();
    expect(groupOrder()).toEqual(["Local", "Edge · Personal", "Chrome · Work"]);
  });

  it("moves a browser up from a profile's right-click menu", async () => {
    const user = await setup();
    fireEvent.contextMenu(groupLabel("Chrome · Work"));
    await user.click(within(menu()).getByRole("menuitem", { name: "Move Google Chrome up" }));
    expect(groupOrder()).toEqual(["Local", "Chrome · Work", "Edge · Personal"]);
    await user.keyboard(`{${mod}>}2{/${mod}}`);
    expect(heading()).toBe("Chrome · Work");
  });

  it("leaves out moves within a browser that has one profile", async () => {
    await setup();
    fireEvent.contextMenu(groupLabel("Chrome · Work"));
    expect(within(menu()).queryByRole("menuitem", { name: "Move up" })).toBeNull();
    expect(within(menu()).queryByRole("menuitem", { name: "Move down" })).toBeNull();
    expect(within(menu()).queryByRole("menuitem", { name: "Move Google Chrome down" })).toBeNull();
  });

  it("leaves out Move up for the first group", async () => {
    await setup();
    fireEvent.contextMenu(groupLabel("Local"));
    expect(within(menu()).getByRole("menuitem", { name: /Move down/ })).toBeTruthy();
    expect(within(menu()).queryByRole("menuitem", { name: /Move up/ })).toBeNull();
  });

  it("keeps the scope and selection when moving", async () => {
    const user = await setup();
    await user.click(profileHeader("Edge · Personal"));
    fireEvent.contextMenu(groupLabel("Chrome · Work"));
    await user.click(within(menu()).getByRole("menuitem", { name: "Move Google Chrome up" }));
    expect(heading()).toBe("Edge · Personal");
    expect(profileHeader("Edge · Personal").getAttribute("aria-pressed")).toBe("true");
  });

  it("closes the profile menu with Escape", async () => {
    const user = await setup();
    fireEvent.contextMenu(groupLabel("Chrome · Work"));
    expect(menu()).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("drags Local below Chrome", async () => {
    const user = await setup();
    fireEvent.dragStart(groupLabel("Local"));
    fireEvent.dragOver(groupLabel("Chrome · Work"));
    fireEvent.drop(groupLabel("Chrome · Work"));
    fireEvent.dragEnd(groupLabel("Local"));
    expect(groupOrder()).toEqual(["Edge · Personal", "Chrome · Work", "Local"]);
    await user.keyboard(`{${mod}>}1{/${mod}}`);
    expect(heading()).toBe("Edge · Personal");
  });

  it("shows where a dragged group will land", async () => {
    await setup();
    fireEvent.dragStart(groupLabel("Chrome · Work"));
    fireEvent.dragOver(groupLabel("Local"));
    expect(groupLabel("Local").classList.contains("drop-before")).toBe(true);
    fireEvent.dragEnd(groupLabel("Chrome · Work"));
    expect(document.querySelector(".drop-before, .drop-after")).toBeNull();
  });

  it("does not choose the profile it drags", async () => {
    await setup();
    fireEvent.dragStart(groupLabel("Chrome · Work"));
    fireEvent.dragOver(groupLabel("Local"));
    fireEvent.drop(groupLabel("Local"));
    fireEvent.dragEnd(groupLabel("Chrome · Work"));
    expect(groupOrder()).toEqual(["Chrome · Work", "Local", "Edge · Personal"]);
    expect(heading()).toBe("All bookmarks");
  });

  it("keeps opened result folders open when moving a profile", async () => {
    const user = await setup();
    const results = () => screen.getByRole("tree", { name: "Search results" });
    const projects = () => within(results()).getAllByRole("treeitem").find(row => row.textContent?.startsWith("Projects"))!;
    await waitFor(() => expect(projects()).toBeTruthy());
    await user.click(projects());
    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(projects().getAttribute("aria-expanded")).toBe("true"));
    fireEvent.contextMenu(groupLabel("Chrome · Work"));
    await user.click(within(menu()).getByRole("menuitem", { name: "Move Google Chrome up" }));
    expect(groupOrder()).toEqual(["Local", "Chrome · Work", "Edge · Personal"]);
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(projects().getAttribute("aria-expanded")).toBe("true");
  });

  it("opens the profile menu from the keyboard and returns focus when it closes", async () => {
    const user = await setup();
    profileHeader("Chrome · Work").focus();
    await user.keyboard("{Shift>}{F10}{/Shift}");
    expect(within(menu()).getByRole("menuitem", { name: "Move Google Chrome up" })).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(profileHeader("Chrome · Work")));
  });
});
