import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { folderPath, search, type Folder, type Item, type SearchOptions } from "./index";

// Combined-search check on real profiles. Skipped unless BOOKMARKTIVITY_LIVE_DUMP names a file
// written by browser-chromium's `live_search_dump` test. Prints only counts and timings.
const dump = process.env.BOOKMARKTIVITY_LIVE_DUMP;
const defaults: SearchOptions = { query: "", refine: "", fields: ["name", "url", "folder"], regex: false, scopeId: null, scopeMode: "descendants", sort: "relevance" };

describe.skipIf(!dump)("combined search on real profiles", () => {
  const items: Item[] = dump ? JSON.parse(readFileSync(dump, "utf8")) : [];
  const folderMap = new Map(items.filter((i): i is Folder => i.kind === "folder").map(i => [i.id, i]));
  const bookmarks = items.filter(item => item.kind === "bookmark");
  const browsers = new Set(items.map(item => item.source.browserId));
  // Mirrors core's fields: a folder's "folder" field is its own name; a bookmark's is its parent's.
  const text = (item: Item) => (item.kind === "folder"
    ? item.name
    : [item.name, item.url, folderPath(item.parentId, folderMap).at(-1)?.name || ""].join("\n")).toLocaleLowerCase();

  const timed = (query: string) => {
    const started = performance.now();
    const result = search(items, { ...defaults, query });
    return { result, ms: performance.now() - started };
  };
  // Every item holding all query words as substrings must be returned; fuzzy matches may add more.
  const expectComplete = (query: string) => {
    const { result, ms } = timed(query);
    expect(result.error).toBeNull();
    const words = query.toLocaleLowerCase().split(/\s+/);
    const found = new Set(result.items.map(item => item.id));
    const missing = items.filter(item => words.every(word => text(item).includes(word)) && !found.has(item.id));
    expect(missing.map(item => item.id)).toEqual([]);
    return { result, ms };
  };

  it("loads Edge and Brave together", () => {
    console.log(`items=${items.length} bookmarks=${bookmarks.length} browsers=${[...browsers].join(",")}`);
    expect(browsers).toEqual(new Set(["edge", "brave"]));
  });

  it("returns every literal match for the reported query", () => {
    const { result, ms } = expectComplete("online timezone");
    console.log(`"online timezone": results=${result.items.length} ${ms.toFixed(0)} ms`);
  });

  it("finds sampled bookmarks from both browsers, including the last ones loaded", () => {
    const words = (name: string) => (name.match(/[\p{L}\p{N}]{4,}/gu) || []).slice(0, 2);
    const samples = [...bookmarks.slice(-25), ...bookmarks.filter((_, index) => index % Math.ceil(bookmarks.length / 75) === 0)]
      .filter(item => words(item.name).length === 2);
    const perBrowser = new Map<string, number>();
    let slowest = 0;
    for (const item of samples) {
      const { result, ms } = expectComplete(words(item.name).join(" "));
      expect(result.items.some(found => found.id === item.id)).toBe(true);
      perBrowser.set(item.source.browserId, (perBrowser.get(item.source.browserId) || 0) + 1);
      slowest = Math.max(slowest, ms);
    }
    console.log(`samples=${samples.length} ${[...perBrowser].map(([b, n]) => `${b}=${n}`).join(" ")} slowest=${slowest.toFixed(0)} ms`);
    expect([...perBrowser.keys()].sort()).toEqual(["brave", "edge"]);
  });
});
