// Reordering profiles in Settings, within one browser; the sidebar follows.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserProfile, Preferences } from "./native";
import { LOCAL_ID } from "./local";

const { alpha, beta, xray, state, saves, savePreferences } = vi.hoisted(() => {
  const profile = (id: string, name: string, browserId: "edge" | "chrome"): BrowserProfile => ({ id, folderId: id, name, browserId, userDataDir: `/${browserId}` });
  const saves: Preferences[] = [];
  return {
    alpha: profile("edge-a", "Alpha", "edge"), beta: profile("edge-b", "Beta", "edge"), xray: profile("chrome-x", "Xray", "chrome"),
    state: { savedOrder: [] as string[] }, saves,
    savePreferences: vi.fn(async (prefs: Preferences) => { saves.push(prefs); })
  };
});

vi.mock("./native", async importOriginal => {
  const actual = await importOriginal<typeof import("./native")>();
  return {
    ...actual,
    inTauri: true,
    native: {
      ...actual.native,
      loadPreferences: vi.fn(async () => ({ enabledProfileIds: [alpha.id, beta.id, xray.id], edgeUserDataDir: null, chromeUserDataDir: null, braveUserDataDir: null, profileOrder: state.savedOrder })),
      discoverProfiles: vi.fn(async (browserId: string) => browserId === "edge" ? [alpha, beta] : browserId === "chrome" ? [xray] : []),
      savePreferences,
      readProfile: vi.fn(async () => ({ folders: [], bookmarks: [] }))
    }
  };
});

const groupOrder = () => [...document.querySelectorAll(".sidebar .nav-group-name")].map(node => node.textContent);
const edgeRows = () => [...(screen.getByRole("heading", { name: /Microsoft Edge · Profiles/ }).closest(".settings-section") as HTMLElement)
  .querySelectorAll(".profile-setting strong")].map(node => node.textContent);
const rowOf = (name: string) => screen.getByRole("switch", { name: new RegExp(name) }).closest(".profile-setting-row") as HTMLElement;

async function setup(order: string[]) {
  state.savedOrder = order;
  const { default: App } = await import("./App");
  const { createMemoryLocalApi } = await import("./local");
  const user = userEvent.setup();
  render(<App localApi={createMemoryLocalApi()} />);
  await waitFor(() => expect(groupOrder()).toHaveLength(4));
  await user.click(screen.getByRole("button", { name: /Profiles & settings/ }));
  return user;
}

beforeEach(() => { saves.length = 0; savePreferences.mockClear(); });

describe("profile order in Settings", () => {
  it("loads the saved order into the sidebar and Settings", async () => {
    await setup(["chrome-x", LOCAL_ID, "edge-b", "edge-a"]);
    expect(groupOrder()).toEqual(["Chrome · Xray", "Local", "Edge · Beta", "Edge · Alpha"]);
    expect(edgeRows()).toEqual(["Beta", "Alpha"]);
  });

  it("gathers a mixed saved order by browser without saving", async () => {
    await setup([LOCAL_ID, "edge-a", "chrome-x", "edge-b"]);
    expect(groupOrder()).toEqual(["Local", "Edge · Alpha", "Edge · Beta", "Chrome · Xray"]);
    expect(saves).toHaveLength(0);
  });

  it("moves a profile within its browser and the sidebar follows", async () => {
    const user = await setup([LOCAL_ID, "edge-a", "edge-b", "chrome-x"]);
    await user.click(screen.getByRole("button", { name: "Move Beta up" }));
    expect(saves.at(-1)?.profileOrder).toEqual([LOCAL_ID, "edge-b", "edge-a", "chrome-x"]);
    expect(saves.at(-1)?.browserOrder?.slice(0, 3)).toEqual([LOCAL_ID, "edge", "chrome"]);
    expect(edgeRows()).toEqual(["Beta", "Alpha"]);
    await user.click(screen.getByRole("button", { name: "Close settings" }));
    expect(groupOrder()).toEqual(["Local", "Edge · Beta", "Edge · Alpha", "Chrome · Xray"]);
  });

  it("disables the move that would go past an end", async () => {
    await setup([LOCAL_ID, "edge-a", "edge-b", "chrome-x"]);
    expect((screen.getByRole("button", { name: "Move Alpha up" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Move Beta down" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Move Xray up" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("does not turn a profile on or off when moving it", async () => {
    const user = await setup([LOCAL_ID, "edge-a", "edge-b", "chrome-x"]);
    await user.click(screen.getByRole("button", { name: "Move Beta up" }));
    expect((screen.getByRole("switch", { name: /Beta/ }) as HTMLInputElement).checked).toBe(true);
    expect(saves.at(-1)?.enabledProfileIds).toEqual([alpha.id, beta.id, xray.id]);
  });

  it("keeps a turned-off profile's place", async () => {
    const user = await setup([LOCAL_ID, "edge-a", "edge-b", "chrome-x"]);
    await user.click(screen.getByRole("switch", { name: /Alpha/ }));
    await waitFor(() => expect(groupOrder()).toEqual(["Local", "Edge · Beta", "Chrome · Xray"]));
    await user.click(screen.getByRole("switch", { name: /Alpha/ }));
    await waitFor(() => expect(groupOrder()).toEqual(["Local", "Edge · Alpha", "Edge · Beta", "Chrome · Xray"]));
  });

  it("keeps the order when saving fails", async () => {
    const user = await setup([LOCAL_ID, "edge-a", "edge-b", "chrome-x"]);
    savePreferences.mockRejectedValueOnce("Disk full");
    await user.click(screen.getByRole("button", { name: "Move Beta up" }));
    await waitFor(() => expect(document.querySelector(".toast")?.textContent).toContain("Disk full"));
    expect(edgeRows()).toEqual(["Alpha", "Beta"]);
  });

  it("moves a profile by dragging its row within the browser", async () => {
    await setup([LOCAL_ID, "edge-a", "edge-b", "chrome-x"]);
    const handle = rowOf("Beta").querySelector(".drag-handle") as HTMLElement;
    fireEvent.dragStart(handle);
    fireEvent.dragOver(rowOf("Alpha"));
    expect(rowOf("Alpha").classList.contains("drop-before")).toBe(true);
    fireEvent.drop(rowOf("Alpha"));
    fireEvent.dragEnd(handle);
    await waitFor(() => expect(saves.at(-1)?.profileOrder).toEqual([LOCAL_ID, "edge-b", "edge-a", "chrome-x"]));
    expect(within(rowOf("Beta")).getByRole("switch")).toBeTruthy();
  });

  it("ignores a drop onto another browser's profile", async () => {
    await setup([LOCAL_ID, "edge-a", "edge-b", "chrome-x"]);
    const handle = rowOf("Beta").querySelector(".drag-handle") as HTMLElement;
    fireEvent.dragStart(handle);
    fireEvent.dragOver(rowOf("Xray"));
    fireEvent.drop(rowOf("Xray"));
    fireEvent.dragEnd(handle);
    expect(saves).toHaveLength(0);
  });

  it("keeps the order when finding a browser's profiles again", async () => {
    const user = await setup([]);
    expect(groupOrder()).toEqual(["Local", "Edge · Alpha", "Edge · Beta", "Chrome · Xray"]);
    const edge = screen.getByRole("heading", { name: /Microsoft Edge · Profiles/ }).closest(".settings-section") as HTMLElement;
    await user.click(within(edge).getByRole("button", { name: "Find profiles" }));
    await waitFor(() => expect(saves.length).toBeGreaterThan(0));
    expect(groupOrder()).toEqual(["Local", "Edge · Alpha", "Edge · Beta", "Chrome · Xray"]);
    expect(saves.at(-1)?.profileOrder).toEqual([LOCAL_ID, "edge-a", "edge-b", "chrome-x"]);
  });

  it("moves the whole browser when a profile is dropped on another browser", async () => {
    await setup([LOCAL_ID, "edge-a", "edge-b", "chrome-x"]);
    await userEvent.setup().click(screen.getByRole("button", { name: "Close settings" }));
    const label = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) }).closest(".nav-group-label") as HTMLElement;
    fireEvent.dragStart(label("Chrome · Xray"));
    fireEvent.dragOver(label("Edge · Beta"));
    fireEvent.drop(label("Edge · Beta"));
    fireEvent.dragEnd(label("Chrome · Xray"));
    await waitFor(() => expect(groupOrder()).toEqual(["Local", "Chrome · Xray", "Edge · Alpha", "Edge · Beta"]));
  });

  const headings = () => [...document.querySelectorAll(".settings-panel .settings-section h4")].map(node => [...node.childNodes].filter(child => !(child instanceof HTMLElement && child.classList.contains("badge"))).map(child => child.textContent).join("").trim()).filter(text => text !== "macOS browser access");

  it("lists sections in the sidebar's order", async () => {
    await setup([LOCAL_ID, "edge-a", "edge-b", "chrome-x"]);
    expect(headings().slice(0, 3)).toEqual(["Local folders", "Microsoft Edge · Profiles", "Google Chrome · Profiles"]);
  });

  it("moves a browser in Settings and the sidebar follows", async () => {
    const user = await setup([LOCAL_ID, "edge-a", "edge-b", "chrome-x"]);
    await user.click(screen.getByRole("button", { name: "Move Google Chrome up" }));
    expect(saves.at(-1)?.browserOrder?.slice(0, 3)).toEqual([LOCAL_ID, "chrome", "edge"]);
    expect(headings().slice(0, 3)).toEqual(["Local folders", "Google Chrome · Profiles", "Microsoft Edge · Profiles"]);
    await user.click(screen.getByRole("button", { name: "Close settings" }));
    expect(groupOrder()).toEqual(["Local", "Chrome · Xray", "Edge · Alpha", "Edge · Beta"]);
  });

  it("moves Local from Settings", async () => {
    const user = await setup([LOCAL_ID, "edge-a", "edge-b", "chrome-x"]);
    await user.click(screen.getByRole("button", { name: "Move Local folders down" }));
    await user.click(screen.getByRole("button", { name: "Close settings" }));
    expect(groupOrder()).toEqual(["Edge · Alpha", "Edge · Beta", "Local", "Chrome · Xray"]);
  });

  it("disables section moves at the ends", async () => {
    await setup([LOCAL_ID, "edge-a", "edge-b", "chrome-x"]);
    const last = headings().at(-1)!.replace(" · Profiles", "");
    expect((screen.getByRole("button", { name: "Move Local folders up" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: `Move ${last} down` }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("drags a browser section", async () => {
    await setup([LOCAL_ID, "edge-a", "edge-b", "chrome-x"]);
    const section = (name: string) => screen.getByRole("heading", { name: new RegExp(name) }).closest(".settings-section") as HTMLElement;
    const handle = section("Google Chrome · Profiles").querySelector(".section-head .drag-handle") as HTMLElement;
    fireEvent.dragStart(handle);
    fireEvent.dragOver(section("Microsoft Edge · Profiles"));
    fireEvent.drop(section("Microsoft Edge · Profiles"));
    fireEvent.dragEnd(handle);
    await waitFor(() => expect(saves.at(-1)?.browserOrder?.slice(0, 3)).toEqual([LOCAL_ID, "chrome", "edge"]));
  });

  it("does not move a section when a profile row is dropped on it", async () => {
    await setup([LOCAL_ID, "edge-a", "edge-b", "chrome-x"]);
    const handle = rowOf("Beta").querySelector(".drag-handle") as HTMLElement;
    const chrome = screen.getByRole("heading", { name: /Google Chrome · Profiles/ }).closest(".settings-section") as HTMLElement;
    fireEvent.dragStart(handle);
    fireEvent.dragOver(chrome);
    fireEvent.drop(chrome);
    fireEvent.dragEnd(handle);
    expect(saves).toHaveLength(0);
  });

  it("shows the drop line where a moved browser will land", async () => {
    await setup([LOCAL_ID, "edge-a", "edge-b", "chrome-x"]);
    await userEvent.setup().click(screen.getByRole("button", { name: "Close settings" }));
    const label = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) }).closest(".nav-group-label") as HTMLElement;
    fireEvent.dragStart(label("Chrome · Xray"));
    fireEvent.dragOver(label("Edge · Beta"));
    expect(label("Edge · Alpha").classList.contains("drop-before")).toBe(true);
    expect(label("Edge · Beta").classList.contains("drop-before")).toBe(false);
    fireEvent.dragEnd(label("Chrome · Xray"));
  });
});
