// A focus move scheduled for a later frame must not take focus back from where the user has
// since moved it. On a busy machine those frames can arrive after the user's next action.
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "Meta" : "Control";
const navRow = (name: string) => within(screen.getByRole("tree", { name: "Folders" })).getAllByRole("treeitem").find(row => row.querySelector(".nav-label")?.textContent === name);
const searchBox = () => screen.getByRole("searchbox", { name: "Search bookmarks" });

/** Holds animation frames until `flush`, like a machine too busy to paint. */
function holdFrames() {
  const queued: FrameRequestCallback[] = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(callback => { queued.push(callback); return queued.length; });
  return {
    flush: () => act(() => { for (let round = 0; round < 5 && queued.length; round++) queued.splice(0).forEach(callback => callback(performance.now())); })
  };
}

afterEach(() => { vi.restoreAllMocks(); });

describe("late focus moves", () => {
  it("a profile shortcut followed at once by search keeps focus in search", async () => {
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => expect(navRow("Atlas")).toBeTruthy());
    const frames = holdFrames();
    await user.keyboard(`{${mod}>}3{/${mod}}`);
    await user.keyboard(`{${mod}>}f{/${mod}}`);
    frames.flush();
    expect(document.activeElement).toBe(searchBox());
  });

  it("a profile shortcut still moves focus to the profile", async () => {
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => expect(navRow("Atlas")).toBeTruthy());
    const frames = holdFrames();
    await user.keyboard(`{${mod}>}3{/${mod}}`);
    frames.flush();
    expect((document.activeElement as HTMLElement).dataset.profileId).toBeTruthy();
  });
});
