import { describe, expect, it } from "vitest";
import { arrangeTree, bookmarkCountsByFolder, folderBranchIds, fuzzyWordMatch, itemCopyText, parseQuery, search, type Folder, type Bookmark, type SearchOptions } from "./index";

const work = { browserId: "edge", profileId: "Work", profileName: "Work" };
const personal = { browserId: "edge", profileId: "Personal", profileName: "Personal" };
const research: Folder = { kind: "folder", id: "Work:research", parentId: null, name: "Research", source: work };
const methods: Folder = { kind: "folder", id: "Work:methods", parentId: research.id, name: "Methods", source: work };
const other: Folder = { kind: "folder", id: "Personal:research", parentId: null, name: "Research", source: personal };
const paper: Bookmark = { kind: "bookmark", id: "Work:paper", parentId: methods.id, name: "Index paper", url: "https://papers.example.com/index", source: work };
const board: Bookmark = { kind: "bookmark", id: "Work:board", parentId: research.id, name: "Research board", url: "https://boards.example.com/2026", source: work };
const privateNote: Bookmark = { kind: "bookmark", id: "Personal:note", parentId: other.id, name: "Private note", url: "https://notes.example.com", source: personal };
const items = [research, methods, other, paper, board, privateNote];
const defaults: SearchOptions = { query: "", refine: "", fields: ["name", "url", "folder"], regex: false, scopeIds: [], scopeMode: "descendants", sort: "relevance" };
const run = (patch: Partial<SearchOptions>) => search(items, { ...defaults, ...patch });

describe("query parsing", () => {
  it("keeps phrases and field prefixes together", () => {
    expect(parseQuery('name:"Index paper" OR url:example.com')).toEqual([
      [{ field: "name", value: "Index paper", quoted: true }],
      [{ field: "url", value: "example.com" }]
    ]);
  });
  it("reports incomplete expressions", () => {
    expect(() => parseQuery("name:paper AND")).toThrow();
    expect(() => parseQuery('name:"unclosed')).toThrow();
  });
  it("treats quoted AND and OR as literal words", () => {
    expect(parseQuery('"and"')).toEqual([[{ field: null, value: "and", quoted: true }]]);
    expect(parseQuery('a "OR" b')).toEqual([[
      { field: null, value: "a" },
      { field: null, value: "OR", quoted: true },
      { field: null, value: "b" }
    ]]);
  });
  it("only treats uppercase AND and OR as operators", () => {
    expect(parseQuery("buy or sell")).toEqual([[
      { field: null, value: "buy" },
      { field: null, value: "or" },
      { field: null, value: "sell" }
    ]]);
    expect(parseQuery("terms and")).toEqual([[
      { field: null, value: "terms" },
      { field: null, value: "and" }
    ]]);
    expect(parseQuery("buy OR sell")).toEqual([[{ field: null, value: "buy" }], [{ field: null, value: "sell" }]]);
  });
});

describe("search", () => {
  it("lets an explicit field prefix search a field that is not ticked", () => {
    const result = run({ query: "url:boards", fields: ["name"] });
    expect(result.error).toBeNull();
    expect(result.items.map(item => item.id)).toEqual([board.id]);
  });
  it("explains an empty field selection instead of returning nothing", () => {
    const result = run({ query: "paper", fields: [] });
    expect(result.items).toEqual([]);
    expect(result.error).toMatch(/Search in/);
    expect(run({ query: "index", regex: true, fields: [] }).error).toMatch(/Search in/);
  });
  it("still searches prefixed terms when no field is ticked", () => {
    const result = run({ query: "name:paper", fields: [] });
    expect(result.error).toBeNull();
    expect(result.items.map(item => item.id)).toEqual([paper.id]);
  });
  it("returns everything for an empty query with no field ticked", () => {
    expect(run({ query: "", fields: [] }).items).toHaveLength(items.length);
  });
  it("combines fields with AND and OR", () => {
    expect(run({ query: "url:papers.example.com AND name:index" }).items.map(i => i.id)).toEqual([paper.id]);
    expect(run({ query: "name:board OR name:note" }).items.map(i => i.id)).toEqual([privateNote.id, board.id]);
  });
  it("matches immediate folder names and expands a standalone folder result", () => {
    const found = run({ query: "folder:Research" });
    expect(found.matchedFolderIds).toEqual([research.id, other.id]);
    expect(found.items.map(i => i.id)).toEqual(expect.arrayContaining([research.id, methods.id, paper.id, board.id, other.id, privateNote.id]));
    expect(run({ query: "folder:Research AND name:paper" }).items).toHaveLength(0);
  });
  it("keeps folder scope and profiles distinct", () => {
    expect(run({ scopeIds: [research.id], scopeMode: "direct" }).items.map(i => i.id)).toEqual([methods.id, board.id]);
    expect(run({ scopeIds: [research.id], scopeMode: "descendants" }).items.map(i => i.id)).toEqual([methods.id, paper.id, board.id]);
  });
  it("refines the current result set", () => {
    expect(run({ query: "folder:Research", refine: "name:board" }).items.map(i => i.id)).toEqual([board.id]);
  });
  it("reports bad regex without throwing", () => {
    expect(run({ query: "[", regex: true }).error).toBeTruthy();
  });
  it("finds small typos while keeping quoted phrases literal", () => {
    expect(run({ query: "name:Indax" }).items.map(i => i.id)).toEqual([paper.id]);
    expect(run({ query: 'name:"Indax paper"' }).items).toHaveLength(0);
    expect(fuzzyWordMatch("timezone", "timezome")).toBe(true);
    expect(fuzzyWordMatch("timezone", "timexone")).toBe(true);
    expect(fuzzyWordMatch("timezone", "unrelated")).toBe(false);
  });
  it("finds a Brave result at the end of a combined synthetic collection", () => {
    const edge = { browserId: "edge", profileId: "edge-large", profileName: "Edge" };
    const brave = { browserId: "brave", profileId: "brave-large", profileName: "Brave" };
    const collection: Bookmark[] = Array.from({ length: 12_000 }, (_, index) => ({
      kind: "bookmark", id: `bookmark-${index}`, parentId: null,
      name: index === 11_999 ? "Online timezone converter" : `Reference article ${index}`,
      url: `https://example.com/reference/article/${index}`,
      source: index < 6_000 ? edge : brave
    }));
    const found = search(collection, { ...defaults, query: "online timezone" });
    expect(found.error).toBeNull();
    expect(found.items.map(item => item.id)).toEqual(["bookmark-11999"]);
    expect(found.items[0].source.browserId).toBe("brave");
  });
  it("matches quoted text anywhere within a field, including part of a word", () => {
    expect(run({ query: 'name:"DEX PAP"' }).items.map(i => i.id)).toEqual([paper.id]);
    expect(run({ query: 'name:"search BO"' }).items.map(i => i.id)).toEqual([board.id]);
    expect(run({ query: 'url:"AMPLE.COM/IND"' }).items.map(i => i.id)).toEqual([paper.id]);
  });
  it("returns regex highlight positions for visible matching fields", () => {
    const nameMatch = run({ query: "index", regex: true, fields: ["name"] });
    expect(nameMatch.regexHighlights?.get(paper.id)?.name).toEqual([[0, 5]]);
    const folderMatch = run({ query: "research", regex: true, fields: ["folder"] });
    expect(folderMatch.regexHighlights?.get(board.id)?.folder).toEqual([[0, 8]]);
    const urlMatch = run({ query: "papers\\.example", regex: true, fields: ["url"] });
    expect(urlMatch.regexHighlights?.get(paper.id)?.url).toEqual([[8, 22]]);
  });
  it("arranges and collapses visible tree rows", () => {
    const arranged = arrangeTree(items, new Set([research.id]));
    expect(arranged.visible.map(i => i.id)).toEqual([research.id, other.id, privateNote.id]);
  });
  it("counts bookmarks through each folder's subtree without crossing profiles", () => {
    const counts = bookmarkCountsByFolder(items);
    expect(counts.get(research.id)).toBe(2);
    expect(counts.get(methods.id)).toBe(1);
    expect(counts.get(other.id)).toBe(1);
  });
  it("collects only folders in a selected branch", () => {
    const arranged = arrangeTree(items, new Set());
    expect(folderBranchIds(arranged.children, research.id)).toEqual([research.id, methods.id]);
    expect(folderBranchIds(arranged.children, other.id)).toEqual([other.id]);
  });
});

describe("item copy text", () => {
  const folderMap = new Map([research, methods, other].map(folder => [folder.id, folder]));
  it("copies a bookmark's URL", () => {
    expect(itemCopyText(paper, folderMap)).toBe("https://papers.example.com/index");
  });
  it("copies a folder's full path including itself", () => {
    expect(itemCopyText(methods, folderMap)).toBe("Research / Methods");
  });
  it("falls back to the folder's own name when its parents are unknown", () => {
    const orphan: Folder = { kind: "folder", id: "Work:orphan", parentId: "Work:missing", name: "Orphan", source: work };
    expect(itemCopyText(orphan, folderMap)).toBe("Orphan");
  });
});
