// The desktop app when the profile chosen as the scope is no longer found.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { BrowserProfile } from "./native";

const work: BrowserProfile = { id: "chrome-work", folderId: "Default", name: "Work", browserId: "chrome", userDataDir: "/chrome" };
const source = { browserId: "chrome", profileId: work.id, profileName: work.name };
let chromeProfiles = [work];

vi.mock("./native", async importOriginal => {
  const actual = await importOriginal<typeof import("./native")>();
  return {
    ...actual,
    inTauri: true,
    native: {
      ...actual.native,
      loadPreferences: vi.fn(async () => ({ enabledProfileIds: [work.id], edgeUserDataDir: null, chromeUserDataDir: null, braveUserDataDir: null })),
      discoverProfiles: vi.fn(async (browserId: string) => browserId === "chrome" ? chromeProfiles : []),
      savePreferences: vi.fn(async () => {}),
      readProfile: vi.fn(async () => ({ folders: [{ kind: "folder", id: "w-projects", parentId: null, name: "Projects", source }], bookmarks: [] }))
    }
  };
});

describe("a scoped profile that disappears", () => {
  it("goes back to All bookmarks instead of hiding everything", async () => {
    const { default: App } = await import("./App");
    const { createMemoryLocalApi } = await import("./local");
    const localApi = createMemoryLocalApi();
    await localApi.createFolder(null, "Keepers");
    const user = userEvent.setup();
    render(<App localApi={localApi} />);
    await user.click(await screen.findByRole("button", { name: /^Chrome · Work/ }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Chrome · Work"));

    chromeProfiles = [];
    await user.click(screen.getByRole("button", { name: /Profiles & settings/ }));
    const chrome = screen.getByRole("heading", { name: /Google Chrome · Profiles/ }).closest(".settings-section") as HTMLElement;
    await user.click(within(chrome).getByRole("button", { name: "Find profiles" }));
    await user.click(screen.getByRole("button", { name: "Close settings" }));

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("All bookmarks");
    await waitFor(() => expect(within(screen.getByRole("tree", { name: "Search results" })).getByText("Keepers")).toBeTruthy());
  });
});
