import { describe, expect, it } from "vitest";
import { search, type Item, type SearchOptions } from "./index";

const source = { browserId: "edge", profileId: "work", profileName: "work" };
const folder = (id: string, parentId: string | null): Item => ({ kind: "folder", id, parentId, name: id, source });
const bookmark = (id: string, parentId: string): Item => ({ kind: "bookmark", id, parentId, name: id, url: `https://example.com/${id}`, source });
// a/ (a1, sub/ (s1)), b/ (b1), c/ (c1)
const items = [folder("a", null), bookmark("a1", "a"), folder("sub", "a"), bookmark("s1", "sub"), folder("b", null), bookmark("b1", "b"), folder("c", null), bookmark("c1", "c")];
const base: SearchOptions = { query: "", refine: "", fields: ["name", "url", "folder"], regex: false, scopeIds: [], scopeMode: "descendants", sort: "alphabetical" };
const ids = (options: Partial<SearchOptions>) => search(items, { ...base, ...options }).items.map(item => item.id).sort();

describe("scope over several folders", () => {
  it("searches everything when no folder is chosen", () => {
    expect(ids({})).toEqual(items.map(item => item.id).sort());
  });

  it("combines the contents of several folders", () => {
    expect(ids({ scopeIds: ["a", "b"] })).toEqual(["a1", "b1", "s1", "sub"]);
  });

  it("lists a chosen subfolder once, as part of its chosen parent", () => {
    expect(ids({ scopeIds: ["a", "sub"] })).toEqual(["a1", "s1", "sub"]);
  });

  it("keeps direct-only mode for each folder", () => {
    expect(ids({ scopeIds: ["a", "b"], scopeMode: "direct" })).toEqual(["a1", "b1", "sub"]);
  });
});

describe("scope over a whole profile", () => {
  const home = { browserId: "chrome", profileId: "home", profileName: "home" };
  const both: Item[] = [...items, { kind: "folder", id: "h", parentId: null, name: "h", source: home }, { kind: "bookmark", id: "h1", parentId: "h", name: "h1", url: "https://example.com/h1", source: home }];
  const profileIds = (options: Partial<SearchOptions>) => search(both, { ...base, ...options }).items.map(item => item.id).sort();

  it("keeps only the chosen profile's items", () => {
    expect(profileIds({ scopeProfileId: "work" })).toEqual(items.map(item => item.id).sort());
    expect(profileIds({ scopeProfileId: "home" })).toEqual(["h", "h1"]);
  });

  it("keeps only the profile's top-level items in direct-only mode", () => {
    expect(profileIds({ scopeProfileId: "work", scopeMode: "direct" })).toEqual(["a", "b", "c"]);
  });

  it("finds nothing for a profile that has no items", () => {
    expect(profileIds({ scopeProfileId: "missing" })).toEqual([]);
  });

  it("searches every profile when no profile is chosen", () => {
    expect(profileIds({ scopeProfileId: null })).toHaveLength(both.length);
  });
});
