# Product definition

## Purpose

Bookmarktivity combines **bookmarks** and **productivity**. It is a standalone desktop workspace for users who need advanced search and filtering across large bookmark collections, with keyboard shortcuts for fast navigation. Every result must make its browser and profile of origin clear.

## Confirmed scope

- The app is standalone, not a browser extension. It targets macOS, Windows, and Linux; which platforms ship in the first release remains open.
- Microsoft Edge, Google Chrome, Brave, Firefox, and Safari are local browser sources. Safari is offered on macOS and, for the discontinued Safari for Windows, on Windows. Safari exposes one bookmark collection per user rather than separate profiles; its Reading List is not included. The design must allow additional integrations later.
- Users select individual browser profiles in the first Settings tab, **Browser profiles**; local folders are always included and have no setting. Only enabled profiles appear in the workspace or search results. The second Settings tab contains keyboard shortcuts, while the main toolbar contains the light/dark appearance toggle.
- The app reads bookmarks directly from enabled local browser profiles. Access to browser data is read-only; editing browser data requires a separate, tested design.
- On launch, the app rebuilds its browser bookmark model and search data in memory from enabled profiles. It does not persist a copy of browser bookmark data; revisit a rebuildable cache only if measured performance falls short of expectations.
- **Local folders** are folders and bookmarks owned by Bookmarktivity, not by a browser. They appear as a **Local** source, always present, listed first in **Your Folders**, and take part in search, folder scope, details, and counts like a browser profile. Users can create, rename, and delete folders (a top-level **+** and **New folder inside…**), add a bookmark to a folder by hand with a name and address, edit a bookmark's name and address, and delete a single item after confirmation; deleting a folder deletes its contents. Editing actions appear only on local items. An address must be absolute; one typed without a scheme gets `https://`. An empty bookmark name uses the address. Local folders are stored on the user's computer in a SQLite database with a daily backup kept for seven days ([decision 0012](docs/decisions/0012-local-folders-in-sqlite.md)). If the database cannot be opened, the **Local** source shows a read failure and the file is left unchanged for recovery. A Trash, reordering, drag and drop, and export are planned and not yet in scope.
- **Copy To** copies browser or local items into a local folder. It is offered in the context menu of a result, a selection of results, a sidebar folder, and a selection of sidebar folders, and with `Command+Shift+C` on macOS or `Ctrl+Shift+C` on Windows and Linux, which can be reassigned in Settings. A picker lists every local folder by full path, filtered as the user types, with the last used folder first and an option to create a new top-level folder from the typed text; a local folder being copied, and everything inside it, is not offered. Above the folders, **Local (top level)** puts copied folders directly at the top of Local; because bookmarks always live in a folder, it is shown but cannot be chosen when the copy includes a bookmark, with the note *Bookmarks need a folder*. Until the user moves the highlight, it rests on the last used place, the top level included. From search results, a folder copies only the items listed under it in the result tree, keeping the folders between them, and the picker title shows a partial folder as found of total; from the sidebar, a folder copies everything inside it. A copied folder whose name, ignoring case and spacing, is already taken in the target, or by an earlier folder in the same copy, asks the user to **Merge** (the default; folders below merge too), **Keep both** (adding "Name (2)" or the next free number), or **Cancel**, with **Apply to all** when several clash. A bookmark whose address is already in the folder it would land in is skipped; one whose address the store does not accept is left out; both are reported. A copy is written in one transaction, so it either completes or changes nothing. Each copied item records its source browser, profile, and original ID, and the details panel shows **Copied from** *browser* › *profile*. Copying never changes browser data.
- **Move To** moves local folders and bookmarks into another local folder. It is offered in the context menu of a local result, a selection of local results, a local sidebar folder, and a selection of local sidebar folders, and with `Command+Shift+M` on macOS or `Ctrl+Shift+M` on Windows and Linux, which can be reassigned in Settings; for browser items the shortcut says only local items can be moved. It uses the Copy To picker, which leaves out each moved folder and everything inside it, and the folder all the moved items are already in. **Local (top level)** moves folders to the top of Local; it is left out when every moved item is already there, and cannot be chosen when bookmarks are moved. Moved items keep their identity and go to the end of the target. Name clashes ask **Merge** (the default; contents move into the existing folder, folders below merge too, and a source folder left empty is removed), **Keep both**, or **Cancel**. A bookmark whose address is already in the folder it would land in stays where it was and is reported. A move is written in one transaction.
- **Undo and Redo** act on changes to local folders: creating a folder, adding, renaming, editing, or deleting an item, Copy To, and Move To, merges and renames included. `Command+Z` and `Command+Shift+Z` on macOS, or `Ctrl+Z` and `Ctrl+Shift+Z` or `Ctrl+Y` on Windows and Linux, undo and redo the latest change, and can be reassigned in Settings. A change's message offers **Undo**, and an undo's message offers **Redo**; on macOS, **Edit › Undo** and **Redo** name the change they would undo or redo. Each user action is one step, restored exactly as it was before or after (identity, folder, position, names, addresses, origin and dates) in one transaction; if the local data no longer matches the step, it is refused and nothing changes. A new change clears Redo. The history holds the last 100 changes for the session and is not kept after quitting. Changes that alter nothing, such as a copy that skips everything, are not recorded. In text fields the keys undo typing instead, and they do nothing while a dialog is open. Browser data, view state, and settings are never undone.
- Users can manually re-read bookmarks from all enabled sources, one browser source, or one enabled profile. A source-level re-read covers only its enabled profiles; disabled profiles are not read. Re-reading updates only the targeted derived data without writing to browser profiles, reapplies the current query and scope, and reports per-profile read failures without showing stale data as newly refreshed.
- A combined workspace can show bookmarks from multiple enabled profiles while keeping their browser, user-data directory, and profile identities distinct. It does not merge profiles or sync data between them.
- The project is open source under the MIT License.

## Search and filtering

Search must support these fields independently and in combination:

- Folder name: a folder result's own name or a bookmark's immediate containing folder name. Ancestor names and the full folder path are not searched by this field.
- Bookmark name.
- Bookmark URL.

Users can search across all fields or restrict a search to any selection of those fields. The query language should support `folder:`, `name:`, and `url:` field prefixes; quoted phrases that match a literal substring anywhere within a field, including part of a word; `AND` and `OR`; and a regular-expression mode controlled by a toggle. A field prefix searches its field whether or not that field is selected. If no field is selected, an unprefixed query or a regex shows a message instead of returning no results. Text matching is case-insensitive by default. The search UI should explain active fields and modes so a user can see what a query means.

Folder scope must support both a selected folder **and its descendants** and a selected folder **only**. The `folder:` prefix matches folder names; the folder navigation controls search scope. The exact query syntax for descendants versus direct children remains to be defined. Search within the current result set must be possible, so a user can progressively narrow results without rebuilding the original query. A global search returns to **All bookmarks** across enabled profiles; a search within results retains the current query and scope.

Results include matching folders and bookmarks and show folders first within the chosen sort order. All result folders start collapsed, including in the default view. Expanding one folder reveals its immediate contents while leaving child folders collapsed. A folder matched by a standalone folder-name search includes all bookmarks and subfolders in its subtree, including items whose own names do not match; the user can expand child folders to inspect them. The same rule applies to a standalone folder-name search within results, limited to the current result set. Enabled-profile and active folder-scope restrictions still apply. Other refinements narrow these contents. Compound queries follow their own matching terms; their exact grammar remains an open decision. Other search modes show only matching results. Highlight matching text in visible fields. When a bookmark is selected, show its full folder path and browser/profile source. The **Your Folders** navigation section and its folder branches can be collapsed and expanded individually or with **Collapse all** and **Expand all** controls. These controls change navigation display only; they do not change search scope or collapse state in search results. Every search result has a context menu, opened by right-clicking or with `Shift+F10` or the Menu key on a focused result. A bookmark offers **Open** in the default browser and **Copy URL**. A folder offers **Open**, which behaves like `Enter`, **Copy path**, which copies its full folder path including itself, and **Expand all** and **Collapse all** for the folder and its descendants. Folders in the navigation tree offer **Expand all** and **Collapse all**. Local folders and bookmarks, in results and navigation, also offer **New bookmark…** and **New folder inside…** (folders only), **Rename…** or **Edit…**, and **Delete…**; the navigation menu also opens with `Shift+F10` or the Menu key. New result actions join this menu wherever they apply. A toolbar toggle shows or hides each folder's total bookmark count, including descendants, across enabled profiles. In search results, a folder whose results list only some of its bookmarks shows its count as found of total, such as **5 of 9**, where found counts the bookmarks listed under it in the result tree; a folder whose bookmarks are all listed shows one number. Navigation counts are always totals.

Users can select several results: `Command`-click on macOS or `Ctrl`-click on Windows and Linux adds or removes a result, `Shift`-click and `Shift`+Up/Down select a range, `Command+A` or `Ctrl+A` selects every result while the result list has focus, and `Escape` returns to the current result. The selection keeps results that are still listed after a search or re-read. The context menu of a result inside a selection of two or more offers **Copy *N* URLs**, one URL per line, and **Open *N* bookmarks** in the default browser, asking for confirmation above 10. A selected folder stands for the bookmarks listed under it in the results, and each bookmark is used once. Every result also offers **Show in sidebar**, which opens the navigation tree to the folder (a bookmark's containing folder), expands its ancestors, and focuses it without changing the search.

In **Your Folders**, `Command`-click or `Ctrl`-click adds or removes a folder and `Shift`-click selects a range of visible folders; a plain click chooses one folder. Search scope covers every selected folder, with the descendants or direct-only choice applied to each. The context menu inside a multi-folder selection offers **Copy *N* URLs** and **Open *N* bookmarks** for every bookmark inside the selected folders.

Users can choose a relevance order using fuzzy matching and ranking, and explicit orders including recent, date created, date modified, and alphabetical. Only offer an order when the necessary data exists or Bookmarktivity can define it reliably. A stable tie-breaker should keep results from jumping unexpectedly. The precise fuzzy ranking and the meaning of “recent” are open design decisions.

### Query examples to validate in the search design

These illustrate desired behavior, not final parser syntax:

| Query or action | Intent |
| --- | --- |
| `name:"Project plan"` | Match those words anywhere within a longer bookmark name. |
| `url:docs.example.com AND name:guide` | Both conditions must match. |
| `folder:Research` | Match the folder named Research. It starts collapsed; expanding it shows its immediate contents with child folders collapsed. |
| Search in results for `2026` | Narrow the current result set. |
| Limit scope to a folder without descendants | Search direct contents only. |

## Keyboard workflow

- Search: `Command+F` on macOS and `Ctrl+F` on Windows and Linux clears the search-within-results filter, scrolls to the primary search field, and focuses it. It keeps the current scope (a whole profile or selected folders), and the field's placeholder names it, for example "Search in Local…". It retains the primary query and its field/mode choices so the user can revise them.
- Profile scope: clicking a profile's name in the folders sidebar scopes results and search to everything in that profile. `Command+1`…`Command+9` (`Ctrl+1`…`Ctrl+9`) choose the profiles in sidebar order, and `Command+0` (`Ctrl+0`) returns to **All bookmarks**. A profile scope and a folder scope never combine: choosing one replaces the other. Turning off the scoped profile returns to All bookmarks.
- Profile fold: an arrow on each profile header in the folders sidebar, Local included, hides or shows that profile's folders without changing the scope; Left and Right on a focused header do the same. The header's right-click menu offers **Expand all** and **Collapse all** for every folder of the profile, also on `Command+E` and `Command+Shift+E` (`Ctrl+E`, `Ctrl+Shift+E`) when the header is focused; Expand all also shows a hidden profile. A profile shortcut and **Show in sidebar** show the profile they go to. The top **Collapse all** and **Expand all** controls change folders only. Folds last for the session.
- Profile order: Local and each browser are blocks in one saved order, and each browser's profiles stay together inside its block. The sidebar and Settings › Browser profiles always show the same order. In the sidebar, a profile dragged onto a profile of the same browser moves within it; dropped on another browser or on Local, it moves its whole browser. The right-click menu offers Move up/down within the browser and Move <browser> up/down. In Settings, browser sections and a Local folders section can be dragged or moved with buttons, and so can profiles within a browser. A profile that is turned off keeps its place, and a newly found profile goes last in its browser.
- Search within results: `Option+F` on macOS and `Alt+F` on Windows and Linux scrolls to and focuses the refinement field without changing the current global query or folder scope.
- Down Arrow from either search field moves focus to the selected visible result, the first visible result when none is selected, or the empty-results region. It leaves the query and filters unchanged.
- Navigate to results: `Command+G` on macOS and `Alt+R` on Windows and Linux focuses the selected visible result, or the empty-results region when there is no result. It does not alter the query, scope, or enabled profiles.
- Profiles & settings: `Command+,` on macOS and `Ctrl+,` on Windows and Linux opens the settings dialog.
- Folder rows in every new result set start collapsed. Expanding a parent leaves its child folders collapsed.
- `Command+E` / `Command+Shift+E` on macOS, or `Ctrl+E` / `Ctrl+Shift+E` on Windows and Linux, expands or collapses the focused folder and all of its descendants. The same actions are available from a folder's context menu. Both shortcuts can be reassigned in Settings.
- Pressing `Escape` twice in quick succession clears search queries, folder scope, field restrictions, regex mode, and result filtering; it restores the default sort and collapsed result view. Enabled profile choices remain unchanged.
- In **Your Folders**, Up/Down move through visible folders, Right expands a collapsed branch or moves to its first child, and Left collapses an expanded branch or moves to its parent. The section itself is a keyboard-operable disclosure.
- In search results, Up/Down move through visible results. Right expands a selected folder and Left collapses it; when already expanded or collapsed, the respective arrow moves to its first visible child or parent where available. Tab and Shift+Tab move through interactive controls with visible focus.
- Enter on a bookmark opens it in the system default browser. Enter on a folder opens or expands that folder rather than trying to launch a URL.
- `Command+C` on macOS or `Ctrl+C` on Windows and Linux copies the selected bookmark's URL, or the selected folder's full path, when the result list has focus. Normal text-copy behavior remains available inside editable fields.
- `Command+L` on macOS or `Ctrl+L` on Windows and Linux shows the focused result's folder in **Your Folders**, like the **Show in sidebar** menu action. It can be reassigned in Settings.
- `Command+Shift+C` on macOS or `Ctrl+Shift+C` on Windows and Linux opens **Copy To** for the focused result or sidebar folder, or for the selection it belongs to. It can be reassigned in Settings.
- `Command+Shift+M` on macOS or `Ctrl+Shift+M` on Windows and Linux opens **Move To** the same way, for local items only. It can be reassigned in Settings.
- With several results selected, the copy shortcut copies every selected URL, one per line.
- Allow shortcut configuration in Settings, including conflict detection and a way to restore defaults.
- Opening a bookmark in a configured preferred browser with `Command+Enter` on macOS or `Ctrl+Enter` on Windows and Linux is a desired enhancement, pending a reliable cross-platform browser-launch design.

Keyboard navigation, selection, and shortcuts must work consistently across the combined workspace, search results, folder view, and Settings where applicable. Visible focus and discoverable shortcut labels are part of the workflow.

## Design principles

- Preserve each bookmark's browser and profile provenance throughout reading, display, search, and any future edits.
- Make profile inclusion explicit and reversible; disabling a profile removes its data from the workspace without changing the browser profile.
- Keep browser-specific access behind adapters and browser-independent search and navigation behavior in core.
- Use local browser data only for features the user enabled; avoid collecting unrelated profile data.
- Make bulk operations previewable and recoverable before offering changes to browser data.

## Terms

- **Browser profile:** A browser-managed identity and local data area, identified by browser, user-data directory, and profile folder.
- **Enabled profile:** A browser profile the user has selected for inclusion in Bookmarktivity.
- **Bookmark source:** The browser and profile from which a bookmark came.
- **Combined workspace:** A view across enabled profiles that keeps each bookmark's source visible.
- **Folder scope:** The subtree, or direct contents only, within which a search runs.
- **Search in results:** An additional filter applied to the current result set.
- **Manual re-read:** A user action that reads bookmarks again from all enabled sources, one source's enabled profiles, or one enabled profile, then reapplies the current view without writing to browser data.

## Open product and implementation decisions

- Which of macOS, Windows, and Linux ship in the first release, and which browser integrations follow Firefox and Safari.
- Which subset of the search and keyboard workflow forms the first usable release.
- Future query grammar beyond the first implementation recorded in [decision 0007](docs/decisions/0007-first-query-and-preview-behavior.md), including any syntax for descendants versus direct children.
- How a folder name match interacts with folder scoping.
- Fuzzy ranking, “recent” data source, metadata availability across browsers, and fallback behavior for missing dates.
- Whether bookmark data also refreshes automatically, how deleted or moved browser bookmarks are reflected after a re-read, and what measured performance would justify a local database.
- How to discover and launch a preferred browser on each platform, including when it is unavailable.
- Whether a later release edits browser bookmarks; any such design needs concurrency, backup, recovery, and compatibility testing.

Do not treat open decisions or desired enhancements as implemented commitments.
