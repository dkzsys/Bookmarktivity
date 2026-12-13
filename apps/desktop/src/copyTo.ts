import type { LocalCopyCounts } from "./local";

const counted = (count: number, one: string, many: string) => `${count.toLocaleString()} ${count === 1 ? one : many}`;

/** The message after a copy, such as "Copied 3 folders and 18 bookmarks to Research · 2 already there". */
export function copySummary(counts: LocalCopyCounts, target: string): string {
  const { copiedBookmarks, copiedFolders, skipped, invalid } = counts;
  const main = copiedBookmarks
    ? `Copied ${copiedFolders ? `${counted(copiedFolders, "folder", "folders")} and ` : ""}${counted(copiedBookmarks, "bookmark", "bookmarks")} to ${target}`
    : copiedFolders ? `Copied ${counted(copiedFolders, "empty folder", "empty folders")} to ${target}` : `Nothing new to copy to ${target}`;
  return [main, skipped && `${skipped.toLocaleString()} already there`, invalid && `${invalid.toLocaleString()} couldn't be copied`].filter(Boolean).join(" · ");
}

/** What the picker title names: an item, and for a folder in search results how many of its bookmarks are listed. */
export interface CopySubject { name: string; found?: number; total?: number }

/** The picker title, such as "Copy Rust (5 of 9 bookmarks) to…" or "Copy 3 items to…". */
export function copyTitle(subjects: readonly CopySubject[]): string {
  if (subjects.length !== 1) return `Copy ${subjects.length.toLocaleString()} items to…`;
  const [{ name, found, total }] = subjects;
  const partial = found != null && total != null && found < total ? ` (${found.toLocaleString()} of ${counted(total, "bookmark", "bookmarks")})` : "";
  return `Copy ${name}${partial} to…`;
}
