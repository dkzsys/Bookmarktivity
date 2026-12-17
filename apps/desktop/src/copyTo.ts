import type { LocalCopyCounts, LocalMoveCounts } from "./local";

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

/** The message after a move, such as "Moved 2 folders and 5 bookmarks to Research · 1 already there". */
export function moveSummary(counts: LocalMoveCounts, target: string): string {
  const { movedBookmarks, movedFolders, skipped } = counts;
  const main = movedBookmarks
    ? `Moved ${movedFolders ? `${counted(movedFolders, "folder", "folders")} and ` : ""}${counted(movedBookmarks, "bookmark", "bookmarks")} to ${target}`
    : movedFolders ? `Moved ${counted(movedFolders, "empty folder", "empty folders")} to ${target}` : `Nothing to move to ${target}`;
  return [main, skipped && `${skipped.toLocaleString()} already there`].filter(Boolean).join(" · ");
}

/** The picker title, such as "Move Rust to…" or "Move 3 items to…". */
export function moveTitle(names: readonly string[]): string {
  return names.length === 1 ? `Move ${names[0]} to…` : `Move ${names.length.toLocaleString()} items to…`;
}

/** What preferences remember as the last used place when it was the top level of Local. */
export const TOP_LEVEL_ID = "local:top-level";
