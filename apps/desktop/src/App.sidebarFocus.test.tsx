// Keyboard focus stays in the folders sidebar after choosing a profile, and the arrow keys walk headers and folders.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import App from "./App";

const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "Meta" : "Control";
const navTree = () => screen.getByRole("tree", { name: "Folders" });
const queryNavRow = (name: string) => within(navTree()).queryAllByRole("treeitem").find(row => row.querySelector(".nav-label")?.textContent === name);
const navRow = (name: string) => {
  const match = queryNavRow(name);
  if (!match) throw new Error(`No sidebar folder ${name}`);
  return match;
};
const profileHeader = (label: string) => screen.getByRole("button", { name: new RegExp(`^${label}`) });
const foldButton = (label: string) => screen.getByRole("button", { name: new RegExp(`^(Hide|Show) folders in ${label}$`) });
const headers = () => [...document.querySelectorAll<HTMLElement>("[data-profile-id]")];
const digitOf = (label: string) => headers().indexOf(profileHeader(label)) + 1;

async function setup() {
  const user = userEvent.setup();
  render(<App />);
  await waitFor(() => navRow("Atlas"));
  return user;
}

describe("sidebar focus", () => {
  it("focuses a profile header when it is clicked", async () => {
    const user = await setup();
    await user.click(profileHeader("Chrome · Work"));
    expect(document.activeElement).toBe(profileHeader("Chrome · Work"));
  });

  it("focuses the profile header that a profile shortcut goes to", async () => {
    const user = await setup();
    await user.click(screen.getByRole("searchbox", { name: "Search bookmarks" }));
    await user.keyboard(`{${mod}>}${digitOf("Chrome · Work")}{/${mod}}`);
    await waitFor(() => expect(document.activeElement).toBe(profileHeader("Chrome · Work")));
  });

  it("opens a hidden sidebar for a profile shortcut and focuses the header", async () => {
    const user = await setup();
    const digit = digitOf("Chrome · Work");
    await user.click(screen.getByRole("button", { name: "Hide folders" }));
    expect(screen.queryByRole("tree", { name: "Folders" })).toBeNull();
    await user.keyboard(`{${mod}>}${digit}{/${mod}}`);
    await waitFor(() => expect(document.activeElement).toBe(profileHeader("Chrome · Work")));
  });

  it("focuses All bookmarks with the 0 shortcut", async () => {
    const user = await setup();
    await user.click(profileHeader("Chrome · Work"));
    await user.keyboard(`{${mod}>}0{/${mod}}`);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: /^All bookmarks/ })));
  });

  it("expands and collapses the clicked profile with the shortcuts", async () => {
    const user = await setup();
    await user.click(profileHeader("Chrome · Work"));
    await user.keyboard(`{${mod}>}{Shift>}e{/Shift}{/${mod}}`);
    expect(queryNavRow("Atlas")).toBeUndefined();
    expect(queryNavRow("Design")).toBeTruthy();
    await user.keyboard(`{${mod}>}e{/${mod}}`);
    expect(queryNavRow("Atlas")).toBeTruthy();
  });
});

describe("sidebar arrow keys across profiles", () => {
  it("moves down from a profile header to its first folder, and up again", async () => {
    const user = await setup();
    await user.click(profileHeader("Chrome · Work"));
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(navRow("Projects"));
    await user.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(profileHeader("Chrome · Work"));
  });

  it("moves from a profile's last folder to the next profile header", async () => {
    const user = await setup();
    expect(digitOf("Chrome · Work")).toBe(digitOf("Edge · Personal") + 1);
    navRow("Travel").focus();
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(profileHeader("Chrome · Work"));
  });

  it("moves past a folded profile's folders to the next header", async () => {
    const user = await setup();
    await user.click(foldButton("Edge · Personal"));
    profileHeader("Edge · Personal").focus();
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(profileHeader("Chrome · Work"));
  });

  it("goes into a profile with the right arrow and back to its header with the left arrow", async () => {
    const user = await setup();
    await user.click(profileHeader("Chrome · Work"));
    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(document.activeElement).toBe(navRow("Projects")));
    await user.keyboard("{ArrowLeft}");
    expect(navRow("Projects").getAttribute("aria-expanded")).toBe("false");
    await waitFor(() => expect(document.activeElement).toBe(navRow("Projects")));
    await user.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(profileHeader("Chrome · Work"));
  });
});
