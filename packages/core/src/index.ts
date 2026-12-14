export type Field = "name" | "url" | "folder";
export type Sort = "relevance" | "alphabetical" | "created" | "modified";
export type ScopeMode = "descendants" | "direct";

export interface Source {
  browserId: string;
  profileId: string;
  profileName: string;
}

/** Where a copied local item came from: the browser profile and the item's ID there. */
export interface Origin {
  browserId: string;
  profileId: string;
  profileName: string;
  id: string;
}

export interface Folder {
  kind: "folder";
  id: string;
  parentId: string | null;
  name: string;
  source: Source;
  dateAdded?: number | null;
  dateModified?: number | null;
  /** Set only on local copies of another item. */
  origin?: Origin | null;
}

export interface Bookmark {
  kind: "bookmark";
  id: string;
  parentId: string | null;
  name: string;
  url: string;
  source: Source;
  dateAdded?: number | null;
  dateModified?: number | null;
  /** Set only on local copies of another item. */
  origin?: Origin | null;
}

export type Item = Folder | Bookmark;
export interface ProfileData { folders: Folder[]; bookmarks: Bookmark[]; warning?: string | null }
export interface SearchOptions {
  query: string;
  refine: string;
  fields: Field[];
  regex: boolean;
  /** Folders to search within; empty searches everything. */
  scopeIds: string[];
  /** Profile to search within; null or absent searches every profile. */
  scopeProfileId?: string | null;
  scopeMode: ScopeMode;
  sort: Sort;
}
export interface SearchResult {
  items: Item[];
  matchedFolderIds: string[];
  error: string | null;
  regexHighlights?: Map<string, Partial<Record<Field, MatchSpan[]>>>;
}
export type MatchSpan = readonly [number, number];

type Term = { field: Field | null; value: string; quoted?: boolean };
type Parsed = Term[][];
const FIELD_SET = new Set<Field>(["name", "url", "folder"]);
const NO_FIELDS_ERROR = "Tick at least one field in Search in, or add a prefix such as name:.";

export function parseQuery(input: string): Parsed {
  const tokens: (Term | "AND" | "OR")[] = [];
  let i = 0;
  while (i < input.length) {
    if (/\s/.test(input[i])) { i++; continue; }
    const start = i;
    let field: Field | null = null;
    const prefix = /^(name|url|folder):/i.exec(input.slice(i));
    if (prefix) { field = prefix[1].toLowerCase() as Field; i += prefix[0].length; }
    let value = "";
    let quoted = false;
    if (input[i] === '"') {
      quoted = true;
      i++;
      while (i < input.length && input[i] !== '"') value += input[i++];
      if (input[i] !== '"') throw new Error("Close the quoted phrase.");
      i++;
      if (i < input.length && !/\s/.test(input[i])) throw new Error("Add a space after the quoted phrase.");
    } else {
      while (i < input.length && !/\s/.test(input[i])) value += input[i++];
    }
    if (!value) throw new Error("A search term is missing.");
    if (!field && !quoted && (value === "AND" || value === "OR")) {
      tokens.push(value);
    } else {
      tokens.push(quoted ? { field, value, quoted } : { field, value });
    }
    if (i === start) i++;
  }
  if (!tokens.length) return [];
  const groups: Parsed = [[]];
  let expectTerm = true;
  for (const token of tokens) {
    if (typeof token === "string") {
      if (expectTerm) throw new Error("A search term is missing before an operator.");
      if (token === "OR") groups.push([]);
      expectTerm = true;
    } else {
      groups[groups.length - 1].push(token);
      expectTerm = false;
    }
  }
  if (expectTerm) throw new Error("A search term is missing after an operator.");
  return groups;
}

export function folderPath(folderId: string | null, folderMap: Map<string, Folder>): Folder[] {
  const path: Folder[] = [];
  const seen = new Set<string>();
  let id = folderId;
  while (id && folderMap.has(id) && !seen.has(id)) {
    seen.add(id);
    const folder = folderMap.get(id)!;
    path.unshift(folder);
    id = folder.parentId;
  }
  return path;
}

/** Text a copy action places on the clipboard: a bookmark's URL, or a folder's full path including itself. */
export function itemCopyText(item: Item, folderMap: Map<string, Folder>): string {
  if (item.kind === "bookmark") return item.url;
  const path = folderPath(item.id, folderMap);
  return path.length ? path.map(folder => folder.name).join(" / ") : item.name;
}

function fieldsFor(item: Item, folderMap: Map<string, Folder>): Record<Field, string> {
  return {
    name: item.name,
    url: item.kind === "bookmark" ? item.url : "",
    folder: item.kind === "folder" ? item.name : folderMap.get(item.parentId || "")?.name || ""
  };
}

function distanceWithin(a: string, b: string, limit: number): boolean {
  if (Math.abs(a.length - b.length) > limit) return false;
  let previous = new Uint32Array(b.length + 1);
  let current = new Uint32Array(b.length + 1);
  for (let column = 0; column <= b.length; column++) previous[column] = column;
  for (let row = 1; row <= a.length; row++) {
    current.fill(limit + 1);
    current[0] = row;
    let minimum = limit + 1;
    const first = Math.max(1, row - limit);
    const last = Math.min(b.length, row + limit);
    for (let column = first; column <= last; column++) {
      const cost = a[row - 1] === b[column - 1] ? 0 : 1;
      const value = Math.min(previous[column] + 1, current[column - 1] + 1, previous[column - 1] + cost);
      current[column] = value;
      minimum = Math.min(minimum, value);
    }
    if (minimum > limit) return false;
    [previous, current] = [current, previous];
  }
  return previous[b.length] <= limit;
}

function fuzzyWordMatchNormalized(word: string, query: string): boolean {
  return query.length >= 4 && distanceWithin(word, query, query.length >= 8 ? 2 : 1);
}

export function fuzzyWordMatch(word: string, query: string): boolean {
  return fuzzyWordMatchNormalized(word.toLocaleLowerCase(), query.toLocaleLowerCase());
}

function textMatches(haystack: string, term: Term): boolean {
  const text = haystack.toLocaleLowerCase();
  const needle = term.value.toLocaleLowerCase();
  // Quoted text is a literal substring anywhere in the field, not a whole-field match.
  if (text.includes(needle)) return true;
  if (term.quoted || needle.length < 4) return false;
  return (text.match(/[\p{L}\p{N}]+/gu) || []).some(word => fuzzyWordMatchNormalized(word, needle));
}

function regexSpans(text: string, pattern: RegExp): MatchSpan[] {
  const spans: MatchSpan[] = [];
  for (const match of text.matchAll(new RegExp(pattern.source, "gi"))) {
    if (!match[0].length) continue;
    spans.push([match.index, match.index + match[0].length]);
    if (spans.length === 24) break;
  }
  return spans;
}

function matches(item: Item, groups: Parsed, fields: Field[], folderMap: Map<string, Folder>): boolean {
  if (!groups.length) return true;
  const values = fieldsFor(item, folderMap);
  return groups.some(group => group.every(term => {
    // An explicit prefix such as url: searches that field even when it is not ticked in "Search in".
    const keys = term.field ? [term.field] : fields;
    return keys.some(key => FIELD_SET.has(key) && textMatches(values[key], term));
  }));
}

function isDescendant(item: Item, ancestorId: string, folderMap: Map<string, Folder>): boolean {
  let id = item.parentId;
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    if (id === ancestorId) return true;
    seen.add(id);
    id = folderMap.get(id)?.parentId || null;
  }
  return false;
}

/** In scope when inside any chosen folder. A chosen folder itself is listed only when it sits inside another one. */
function inScope(item: Item, scopeIds: readonly string[], mode: ScopeMode, folderMap: Map<string, Folder>): boolean {
  if (!scopeIds.length) return true;
  return scopeIds.some(scopeId => item.parentId === scopeId || (mode === "descendants" && isDescendant(item, scopeId, folderMap)));
}

function standaloneFolderSearch(groups: Parsed, fields: Field[]): boolean {
  return groups.length === 1 && groups[0].length === 1 &&
    (groups[0][0].field === "folder" || (groups[0][0].field === null && fields.length === 1 && fields[0] === "folder"));
}

function ancestorMatcher(folderIds: string[], folderMap: Map<string, Folder>): (item: Item) => boolean {
  if (!folderIds.length) return () => false;
  const matched = new Set(folderIds);
  const cache = new Map<string, boolean>();
  const visiting = new Set<string>();
  const folderMatches = (id: string | null): boolean => {
    if (!id) return false;
    if (matched.has(id)) return true;
    if (cache.has(id)) return cache.get(id)!;
    if (visiting.has(id)) return false;
    visiting.add(id);
    const result = folderMatches(folderMap.get(id)?.parentId || null);
    visiting.delete(id);
    cache.set(id, result);
    return result;
  };
  return item => folderMatches(item.parentId);
}

function filterStage(items: Item[], groups: Parsed, fields: Field[], folderMap: Map<string, Folder>): { items: Item[]; folderIds: string[] } {
  if (!groups.length) return { items, folderIds: [] };
  const folderIds = standaloneFolderSearch(groups, fields)
    ? items.filter((item): item is Folder => item.kind === "folder" && matches(item, groups, fields, folderMap)).map(item => item.id)
    : [];
  const isWithinMatchedFolder = ancestorMatcher(folderIds, folderMap);
  return {
    items: items.filter(item => matches(item, groups, fields, folderMap) || isWithinMatchedFolder(item)),
    folderIds
  };
}

function score(item: Item, groups: Parsed, fields: Field[], folderMap: Map<string, Folder>): number {
  const values = fieldsFor(item, folderMap);
  return groups.flat().reduce((total, term) => {
    const keys: Field[] = term.field ? [term.field] : fields;
    if (!keys.length) return total;
    const value = term.value.toLocaleLowerCase();
    const best = Math.max(...keys.map(key => {
      const text = values[key].toLocaleLowerCase();
      const weight = key === "name" ? 3 : key === "folder" ? 2 : 1;
      return text === value ? 8 * weight : text.startsWith(value) ? 5 * weight : text.includes(value) ? 3 * weight : textMatches(text, term) ? weight : 0;
    }));
    return total + best;
  }, 0);
}

export function search(allItems: Item[], options: SearchOptions): SearchResult {
  const folderMap = new Map(allItems.filter((i): i is Folder => i.kind === "folder").map(i => [i.id, i]));
  const profileId = options.scopeProfileId;
  // A whole profile in direct-only mode lists just its top-level items.
  const inProfile = (item: Item) => !profileId || (item.source.profileId === profileId
    && (options.scopeMode !== "direct" || options.scopeIds.length > 0 || item.parentId === null));
  let items = allItems.filter(item => inProfile(item) && inScope(item, options.scopeIds, options.scopeMode, folderMap));
  let primary: { items: Item[]; folderIds: string[] };
  let refined: { items: Item[]; folderIds: string[] };
  let groups: Parsed = [];
  let regex: RegExp | null = null;
  try {
    if (options.regex && options.query.trim()) {
      if (!options.fields.length) throw new Error(NO_FIELDS_ERROR);
      const re = regex = new RegExp(options.query, "i");
      const folderIds = options.fields.length === 1 && options.fields[0] === "folder"
        ? items.filter((item): item is Folder => item.kind === "folder" && re.test(item.name)).map(item => item.id)
        : [];
      const isWithinMatchedFolder = ancestorMatcher(folderIds, folderMap);
      primary = {
        items: items.filter(item => options.fields.some(key => re.test(fieldsFor(item, folderMap)[key])) || isWithinMatchedFolder(item)),
        folderIds
      };
    } else {
      groups = parseQuery(options.query);
      if (!options.fields.length && groups.some(group => group.some(term => !term.field))) throw new Error(NO_FIELDS_ERROR);
      primary = filterStage(items, groups, options.fields, folderMap);
    }
    refined = filterStage(primary.items, parseQuery(options.refine), ["name", "url", "folder"], folderMap);
  } catch (error) {
    return { items: [], matchedFolderIds: [], error: error instanceof Error ? error.message : "Invalid query." };
  }
  items = refined.items;
  const scores = options.sort === "relevance" && groups.length
    ? new Map(items.map(item => [item.id, score(item, groups, options.fields, folderMap)]))
    : null;
  items.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
    if (options.sort === "created" || options.sort === "modified") {
      const field = options.sort === "created" ? "dateAdded" : "dateModified";
      const av = a[field] ?? -Infinity, bv = b[field] ?? -Infinity;
      if (av !== bv) return bv - av;
    }
    if (options.sort === "relevance") {
      const difference = (scores?.get(b.id) || 0) - (scores?.get(a.id) || 0);
      if (difference) return difference;
    }
    return a.name.localeCompare(b.name) || a.source.profileId.localeCompare(b.source.profileId) || a.id.localeCompare(b.id);
  });
  const regexHighlights = regex ? new Map<string, Partial<Record<Field, MatchSpan[]>>>() : undefined;
  if (regex && regexHighlights) {
    for (const item of items) {
      const values = fieldsFor(item, folderMap);
      const spans: Partial<Record<Field, MatchSpan[]>> = {};
      for (const field of options.fields) {
        const found = regexSpans(values[field], regex);
        if (found.length) spans[field] = found;
      }
      if (Object.keys(spans).length) regexHighlights.set(item.id, spans);
    }
  }
  return { items, matchedFolderIds: [...new Set([...primary.folderIds, ...refined.folderIds])], error: null, regexHighlights };
}

export function arrangeTree(items: Item[], collapsed: ReadonlySet<string>): { visible: (Item & { level: number })[]; children: Map<string, Item[]>; parents: Map<string, string | null> } {
  const folderMap = new Map(items.filter((i): i is Folder => i.kind === "folder").map(i => [i.id, i]));
  const children = new Map<string, Item[]>([["", []]]);
  const parents = new Map<string, string | null>();
  for (const item of items) {
    let parent = item.parentId;
    while (parent && !folderMap.has(parent)) parent = null;
    parents.set(item.id, parent);
    const key = parent || "";
    if (!children.has(key)) children.set(key, []);
    children.get(key)!.push(item);
  }
  const visible: (Item & { level: number })[] = [];
  const walk = (key: string, level: number) => {
    for (const item of children.get(key) || []) {
      visible.push({ ...item, level });
      if (item.kind === "folder" && !collapsed.has(item.id)) walk(item.id, level + 1);
    }
  };
  walk("", 1);
  return { visible, children, parents };
}

export function folderBranchIds(children: ReadonlyMap<string, readonly Item[]>, rootId: string): string[] {
  const branch: string[] = [];
  const seen = new Set<string>();
  const pending = [rootId];
  while (pending.length) {
    const id = pending.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    branch.push(id);
    for (const child of children.get(id) || []) if (child.kind === "folder") pending.push(child.id);
  }
  return branch;
}

export function bookmarkCountsByFolder(items: Item[]): Map<string, number> {
  const folders = new Map(items.filter((item): item is Folder => item.kind === "folder").map(folder => [folder.id, folder]));
  const counts = new Map<string, number>([...folders.keys()].map(id => [id, 0]));
  for (const item of items) {
    if (item.kind !== "bookmark") continue;
    let id = item.parentId;
    const seen = new Set<string>();
    while (id && !seen.has(id)) {
      const folder = folders.get(id);
      if (!folder || folder.source.browserId !== item.source.browserId || folder.source.profileId !== item.source.profileId) break;
      seen.add(id);
      counts.set(id, counts.get(id)! + 1);
      id = folder.parentId;
    }
  }
  return counts;
}

export * from "./selection";
export * from "./copy";

/** Bookmarks at any depth under a folder in a children map such as `arrangeTree(...).children`, in tree order. */
export function resultBookmarksUnder(children: ReadonlyMap<string, readonly Item[]>, folderId: string): Bookmark[] {
  const found: Bookmark[] = [];
  const seen = new Set<string>([folderId]);
  const walk = (id: string) => {
    for (const child of children.get(id) || []) {
      if (child.kind === "bookmark") found.push(child);
      else if (!seen.has(child.id)) { seen.add(child.id); walk(child.id); }
    }
  };
  walk(folderId);
  return found;
}

/**
 * The bookmarks a selection stands for: each selected bookmark, and every bookmark under each
 * selected folder in `children`. Each bookmark appears once, in the order first reached.
 */
export function bookmarksOf(items: readonly Item[], children: ReadonlyMap<string, readonly Item[]>): Bookmark[] {
  const found = new Map<string, Bookmark>();
  for (const item of items) {
    for (const bookmark of item.kind === "bookmark" ? [item] : resultBookmarksUnder(children, item.id)) {
      if (!found.has(bookmark.id)) found.set(bookmark.id, bookmark);
    }
  }
  return [...found.values()];
}
