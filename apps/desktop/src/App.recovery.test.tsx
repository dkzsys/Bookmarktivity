// The desktop app (not the browser preview) when its saved preferences had to be set aside.
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const notice = "Your saved settings could not be read, so Bookmarktivity started with default settings. The damaged file was kept as /prefs/preferences.corrupt.json.";

vi.mock("./native", async importOriginal => {
  const actual = await importOriginal<typeof import("./native")>();
  return {
    ...actual,
    inTauri: true,
    native: {
      ...actual.native,
      loadPreferences: vi.fn(async () => ({ enabledProfileIds: [], edgeUserDataDir: null, chromeUserDataDir: null, braveUserDataDir: null, recoveryNotice: notice })),
      discoverProfiles: vi.fn(async () => []),
      savePreferences: vi.fn(async () => {})
    }
  };
});

describe("App after a damaged preferences file", () => {
  it("shows the recovery notice in Settings, which opens because no profile is enabled", async () => {
    const { default: App } = await import("./App");
    render(<App />);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("alert").textContent).toBe(notice);
    expect(screen.getAllByText(notice).length).toBe(2); // also in the status line behind the dialog
  });
});
