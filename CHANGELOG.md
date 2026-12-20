# Changelog

All notable changes to Bookmarktivity are recorded here, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). Each release's full notes, build record, and checksums are in [`releases/`](releases/README.md). Bug fixes are recorded here under **Fixed**.

## [Unreleased]

### Added

- **Checkboxes to select results.** Every result now has a checkbox, so you can pick several bookmarks and folders with the mouse alone, ready for Copy URLs, Open all, Copy To or Move To. Ticking a folder includes everything under it, shown with a lighter tick on the rows below. The box above the rows selects every result, or clears the selection. From the keyboard, Space ticks or unticks the focused result (Shift+Space ticks a range), and Command+Up and Command+Down (Control on Windows and Linux) move between results without changing what is ticked. To pick from your local folders, click **Local** in the sidebar with the search box empty.

### Changed

- **Opening or closing a folder in the results with its arrow no longer changes the selection,** so ticks stay put while you look inside folders. Ticks inside a folder you close are kept too. When focus is on a row that isn't ticked, Command+C, Copy To and Move To from the keyboard act on the ticked rows (Control on Windows and Linux).

## [0.5.7] - 2026-12-18

### Added

- **Undo and redo changes to your local folders.** Press Command+Z to undo the last change to Local, such as creating, renaming, editing or deleting a folder or bookmark, Copy To, or Move To (merges included), and Command+Shift+Z to redo it (Control+Z, and Control+Shift+Z or Control+Y, on Windows and Linux). The message after a change has an **Undo** button, and on macOS **Edit › Undo** names the change, such as **Undo Move 3 items to Research**. Items come back exactly where they were. The last 100 changes can be undone until you quit, and both shortcuts can be changed in **Keyboard shortcuts**. In the search box and other text fields, Command+Z still undoes typing.
- **Copy To and Move To can put folders at the top level of Local.** Choose **Local (top level)** at the top of the picker to copy a browser folder into Local as it is, without a folder around it, or to move a local folder out to the top. Bookmarks always need a folder, so this option is unavailable when the selection includes a bookmark.

### Changed

- The Windows release is a setup program again, delivered in a ZIP. Unzip it, run `Bookmarktivity_X.Y.Z_x64-setup.exe`, and open Bookmarktivity from the Start menu. It installs for your Windows account only, without administrator rights. On managed PCs, Windows SmartScreen could block a portable `Bookmarktivity.exe` copied into a folder every time it started, because the copy stayed marked as downloaded; the installed app does not carry that mark. If you placed a portable copy somewhere by hand, delete it. Your preferences and local folders are kept.

### Fixed

- Pressing a profile shortcut such as Command+3 and then Command+F straight away (Control on Windows and Linux) could put keyboard focus back on the profile instead of the search box, so typing went nowhere. Focus now stays where you last moved it.

## [0.5.6] - 2026-12-17

### Added

- **Fold a profile in the sidebar.** Click the arrow next to a profile, such as **Local** or **Chrome · Work**, to hide or show its folders. Right-click a profile for **Expand all** and **Collapse all** of its folders, or press Command+E and Command+Shift+E on it (Control+E and Control+Shift+E on Windows and Linux); the left and right arrow keys fold and unfold it. Command+1 to Command+9 and **Show in sidebar** unfold the profile they go to. Folds last until you quit.

### Changed

- In the folders sidebar, a profile's top-level folders are now indented under the profile instead of lining up with it.
- Keyboard focus stays in the folders sidebar. Clicking a profile, or pressing Command+1 to Command+9 (Control+1 … Control+9 on Windows and Linux), puts focus on that profile, opening the sidebar if it is hidden; Command+0 puts focus on **All bookmarks**. The up and down arrow keys now move through profiles as well as folders, the right arrow goes into a profile and the left arrow from a top-level folder goes back to its profile, and Command+E and Command+Shift+E act on the profile or folder in focus.
- The Windows release is now a portable ZIP instead of a setup program. Unzip it and run `Bookmarktivity.exe`; nothing is installed. Preferences and local folders stay in your Windows user profile, so an earlier installed version and the portable app share them.

## [0.5.5] - 2026-12-14

### Added

- **Put browsers and profiles in your order.** Each browser's profiles stay together, and the folders sidebar and **Profiles & settings** always show the same order. In the sidebar, drag a profile to move it within its browser, or drop it on another browser to move that whole browser. Right-click for **Move up**, **Move down**, or a move such as **Move Google Chrome up**. In **Profiles & settings**, drag or use the arrow buttons to move a browser, the **Local folders** section, or a profile within its browser. Command+1 to Command+9 (Control+1 … Control+9 on Windows and Linux) follow the new order, which is saved. Finding profiles again no longer changes the order.

## [0.5.4] - 2026-12-14

### Added

- **Search one profile.** Click a profile's name in the folders sidebar, such as **Local** or **Edge · Work**, to see and search everything in that profile, including folders added later. Press Command+1 for Local and Command+2 to Command+9 for the next profiles in sidebar order, and Command+0 for All bookmarks (Control+1 … Control+0 on Windows and Linux).

### Changed

- Command+F (Control+F on Windows and Linux) now searches within the profile or folders selected in the sidebar instead of returning to All bookmarks. The search box shows the scope, for example "Search in Local…". Press Command+0 or choose **All bookmarks** to search everything. In Settings the shortcut is now called **Search**.
- Command or Control with a digit can no longer be assigned to another action in **Keyboard shortcuts**, because it goes to a profile. A digit shortcut you assigned earlier keeps its action.

## [0.5.3] - 2026-12-14

### Added

- **Move To** a local folder. Right-click a local bookmark or folder, a selection of local results, or local folders in the sidebar and choose **Move To…**, or press Command+Shift+M (Control+Shift+M on Windows and Linux; reassignable in Settings). It uses the Copy To folder list, leaving out the folder the items are already in and a moved folder's own subfolders. A same-named folder asks **Merge** or **Keep both**; a merge that empties a folder removes it. A bookmark already in the target stays where it was. Browser bookmarks can still only be copied.

### Fixed

- Arrow keys work in the folders sidebar again after clicking a folder. On macOS a click did not give the folder keyboard focus, so Up, Down, Left and Right went nowhere until you tabbed into the sidebar. Clicking a folder, or its expand arrow, now focuses it, as clicking a result already did.
- The **Copy To** shortcut (Command+Shift+C, or Control+Shift+C on Windows) now works wherever focus is. Before, it did nothing unless a result or sidebar row had keyboard focus, so it could fail with results selected, and pressing it while the context menu was open only showed the menu entry. It now copies the item whose menu is open, otherwise the focused row, otherwise the selected results, and opens the folder list straight away.

## [0.5.2] - 2026-12-13

### Added

- **Copy To a local folder.** Right-click a search result, a selection of results, or a folder in the sidebar and choose **Copy To…**, or press Command+Shift+C (Control+Shift+C on Windows), to copy bookmarks and folders from any browser, or from your local folders, into a local folder. Type to find the folder by its path, or create a new one from what you typed; the folder you used last is listed first. From search results you copy what the results list under a folder, and the picker says when that is only part of it, such as **Research (5 of 9 bookmarks)**; from the sidebar you copy whole folders. If a folder with the same name is already there, choose **Merge** or **Keep both**. Bookmarks already in the folder are skipped, and the message after copying says what was copied and skipped. A copy either completes or changes nothing, and browser bookmarks are never changed. The shortcut can be changed in **Keyboard shortcuts**.
- **Copied from.** The details panel shows which browser and profile a copied local item came from.

## [0.5.1] - 2026-12-12

### Added

- **Select several results.** Command-click (Control-click on Windows) adds or removes a result, Shift-click or Shift with the arrow keys selects a range, and Command+A (Control+A on Windows) selects every result while the results list has focus. Escape goes back to a single result. The results header shows how many are selected, and the selection keeps results that are still listed after a search or re-read.
- **Copy URLs and Open all.** Right-click a result inside a selection to copy every URL, one per line, or open every bookmark in your default browser. A selected folder stands for the bookmarks listed under it in the results, and each bookmark is used once. The copy shortcut copies all the selected URLs too. Opening more than 10 bookmarks asks first.
- **Show in sidebar.** Right-click a search result and choose **Show in sidebar**, or press Command+L (Control+L on Windows), to find its folder in the folders sidebar. A bookmark shows the folder it sits in. The sidebar opens the folders above it and moves focus there without changing your search; press Enter to search within that folder. The shortcut can be changed in **Keyboard shortcuts**.
- **Search several folders at once.** In the folders sidebar, Command-click (Control-click on Windows) adds or removes a folder and Shift-click selects a range. The search then covers every selected folder, and the scope chip names them. Right-click inside the selection to copy the URLs of, or open, every bookmark inside those folders. A plain click still chooses a single folder, and **All bookmarks** clears the selection.

### Changed

- **Folder counts in search results show how many bookmarks were found.** When a search lists only some of a folder's bookmarks, its Bookmarks count reads, for example, **5 of 9**: five listed under it in the results, out of nine in the folder. When all of them are listed it still shows one number. Counts in the folders sidebar are unchanged.

### Documentation

- README, product scope, and the in-app shortcut guide describe selecting several results and folders, Copy URLs and Open all, found-of-total folder counts, and Show in sidebar.

## [0.5.0] - 2026-12-09

### Added

- **Local folders.** A new **Local** group in the folders sidebar holds folders and bookmarks that belong to Bookmarktivity rather than to a browser. Create, rename, and delete folders; add bookmarks by hand; and edit or delete them. Local items appear in search, folder scope, and the details panel like browser bookmarks, which stay read-only. They are stored in a SQLite database on your computer, with a daily backup that keeps the last seven days. See [Local folders](README.md#local-folders) for where the data lives and how to restore a backup.

### Changed

- The first tab in **Profiles & settings** is now called **Browser profiles** (was **Local bookmark profiles**), and each browser's section is headed "*Browser* · Profiles", so it isn't confused with the new **Local** folders.

### Documentation

- README, product scope, technology, architecture, and contributing guides now describe local folders, where their data is stored, and the rules that protect it. Browser bookmarks remain read-only and are still never stored.

## [0.4.9] - 2026-12-08

### Fixed

- Settings are now saved safely. Before, quitting or crashing while settings were being saved could leave the settings file half-written. The app then showed only an error at the next launch, and the next change you made replaced your enabled profiles, folders, and shortcuts with defaults. Settings are now written to a temporary file and swapped in only when complete. If a settings file still cannot be read, Bookmarktivity keeps it as `preferences.corrupt.json`, starts with default settings, and tells you where the damaged copy is.

### Changed

- The desktop interface now has automated tests, run by `npm test` alongside the search tests.

### Documentation

- Proposed [decision 0012](docs/decisions/0012-local-folders-in-sqlite.md): store folders that Bookmarktivity itself owns in a SQLite database, in preparation for local bookmark folders. Browser bookmarks are still read in memory and never stored.

## [0.4.8] - 2026-12-08

### Fixed

- Only uppercase `AND` and `OR` outside quotes are search operators, as the syntax guide describes. Before, searching `"and"` or `"or"` showed an error, `a "or" b` acted as an `OR` search, and ordinary words in queries such as `buy or sell` or `terms and` were read as operators.
- Closing **Profiles & settings** while a shortcut was waiting for a key press no longer blocks typing in the workspace or replaces the shortcut with the next key combination you press. `Tab` now moves focus while a shortcut is being recorded, so you can reach the **Or type a shortcut** field from the keyboard.
- Clicking **Choose folder…** in **Profiles & settings** on macOS no longer freezes the app. The folder-picker command now runs asynchronously off the main thread before opening the macOS folder dialog, and runs inline if already on the main thread.
- **Re-read** and its source and profile menu are now locked while a read is running. Before, a second read could start (for example while a Keychain prompt was open), an older result could overwrite a newer one, and the button became active again as soon as the first read finished. A profile turned off during a read no longer has its bookmarks added back when the read finishes, and its read errors are cleared.

### Documentation

- Added a [contributing guide](CONTRIBUTING.md) covering how to report bugs, set up a development environment, run the checks, and open a pull request.
- Added a [security policy](SECURITY.md). Report vulnerabilities privately through the repository's Security tab, not in a public issue.

## [0.4.7] - 2026-11-30

### Added

- Right-click any search result, or press `Shift+F10` or the Menu key on it, for a context menu. Bookmarks offer **Open** and **Copy URL**. Folders offer **Open**, **Copy path**, **Expand all**, and **Collapse all**.
- The copy shortcut (`Command+C` / `Ctrl+C`) on a selected folder now copies its full folder path.

### Changed

- Upgraded the core package's test runner to Vitest 5.

### Fixed

- Confirmed on real macOS profiles that searching Edge and Brave together no longer hides valid results. The 0.4.1 search fix had only been tested on synthetic data. Across about 16,000 real bookmarks, every literal match was returned and each search took under 60 ms. An opt-in live check (`live_search_dump` in `browser-chromium`, then `BOOKMARKTIVITY_LIVE_DUMP=… npm test`) repeats this on any machine. It is skipped in normal test runs.
- With several Chrome, Edge, or Brave profiles, startup no longer asks for Keychain access once per profile. Profiles read at the same time now share one request per browser. If you decline, the app stops asking for the rest of the session and shows the clear-text snapshots with a warning. Choose **Re-read** to be asked again.
- A field prefix such as `url:` now searches that field even when it is not ticked in **Search in**. Before, `url:example` with URL unticked returned nothing and no error. Unticking every field now shows a message instead of silently returning no results.

### Documentation

- Added this changelog, covering every version since 0.1.
- Retired `BUG.md`. Fixed bugs are now recorded in this changelog under **Fixed**.

## [0.4.6] - 2026-11-25

### Added

- Chrome, Brave, and Edge bookmarks stored encrypted (`EncryptedBookmarks2`, `EncryptedAccountBookmarks2`) are now decrypted and used in preference to clear-text copies, as the browser does. Profiles with only encrypted bookmark files can now be read ([ADR 0011](docs/decisions/0011-encrypted-chromium-bookmark-stores.md)).
- macOS reads the decryption key from the browser's "Safe Storage" Keychain item. The first read of each browser in a session asks for permission, and the key stays in memory only until the app quits.
- Windows decrypts stores protected by the current user's DPAPI key (`v10`).

### Changed

- When decryption fails, for example because Keychain access is declined, the clear-text snapshot is shown and the "possibly stale" warning gives the reason. A profile whose bookmark files exist only in encrypted form and cannot be decrypted fails to read instead of showing partial results.
- The licence copyright holder is now named.

### Known limitations

- Windows app-bound encryption (`v20`) and Linux keyring encryption (`v11`) are not supported.
- Decryption has been validated on real profiles on macOS only. On Windows it has been compile-checked but not run.

## [0.4.5] - 2026-11-19

### Changed

- The "possibly stale" warning banner is hidden by default. The **possibly stale profile** chip above the results shows or hides it, and the choice is remembered between launches. The sidebar and details panel still flag the affected profile.
- When profile discovery fails, each browser's error is listed on its own line. On macOS, the Full Disk Access instruction appears once instead of after every browser.

### Documentation

- The README now opens with an annotated feature guide image, a query cheat sheet, and grouped keyboard shortcuts.

## [0.4.4] - 2026-11-11

### Changed

- Redesigned workspace in the Native desktop design. The main search field sits in the toolbar. Search fields, regex mode, folder scope, and sort share one filter bar.
- Results are shown in a compact table with name and URL, folder location, bookmark count, and source, which fits about twice as many results on screen.
- Folder paths, sources, counts, and labels are larger, with stronger contrast in light and dark appearance.
- Profile read failures and possibly-stale snapshots appear as separate banners, and the folder sidebar flags the affected profile.
- Each browser has its own coloured badge, and icons look the same on macOS and Windows.
- **Profiles & settings** opens as a wider two-pane window with room for all five browsers.

### Added

- The details panel shows when a bookmark was added, where the browser records it.

### Fixed

- The count beside **All bookmarks** showed the number of enabled profiles. It now shows the number of bookmarks in those profiles.

## [0.4.3] - 2026-11-11

### Added

- Firefox as a bookmark source on macOS, Windows, and Linux. Profiles are discovered from `profiles.ini`, and bookmarks saved in a running Firefox are included without quitting it. Tags, separators, and saved history queries are not shown.
- Safari as a bookmark source, showing Favorites and the Bookmarks Menu but not the Reading List. Safari bookmarks need Full Disk Access on macOS. On Windows, only the legacy Safari 5 data location is read ([ADR 0010](docs/decisions/0010-firefox-and-safari-sources.md)).

### Changed

- Reading and discovering profiles no longer blocks the window while large profiles load.
- A profile read that fails because of macOS permissions now points to Full Disk Access, as discovery already did.

### Documentation

- Added early UI design explorations in `design-explorations/`.

## [0.4.2] - 2026-11-02

### Added

- A shortcut in profile settings that opens macOS Full Disk Access settings ([ADR 0009](docs/decisions/0009-macos-browser-data-access.md)).
- A native **Choose folder…** control for browsers that use a custom user-data directory.
- Pressing Down Arrow in either search field moves focus into the results.

### Changed

- Profile discovery reports access failures instead of treating a protected directory as empty.
- Updated Windows bundle metadata, and added installer validation to the release workflow.

## [0.4.1] - 2026-10-25

Includes the untagged 0.4.0 work.

### Added

- Google Chrome and Brave as read-only sources, including custom user-data directories ([ADR 0008](docs/decisions/0008-chromium-browser-sources.md)).
- Local (`Bookmarks`) and account (`AccountBookmarks`) bookmark stores are read as separate trees within a profile.
- A clear-text bookmark file with an encrypted copy is read with a "possibly stale" warning.

### Changed

- Automatic text correction is off in search, custom directory, and shortcut fields.

### Fixed

- Profiles with the same folder name in different browsers, such as `Default`, overwrote or mixed with each other. Profiles are now keyed by browser, user-data directory, and folder, and saved Edge selections are migrated.
- A profile that failed to re-read kept showing its old bookmarks. Its results are now removed and its error is shown.
- Large or combined searches could time out after three seconds and show no results. New queries now replace older ones, text searches show progress, and fuzzy matching does less work per candidate.

## [0.3.0] - 2026-10-20

### Added

- Expand or collapse a whole folder branch from its context menu or a configurable keyboard shortcut.
- A toolbar toggle that shows or hides each folder's total bookmark count, including its subfolders.
- Resizable, hideable folder and details sidebars.
- A light and dark appearance toggle, remembered between launches.

### Changed

- Folder results start collapsed. Expanding a folder shows its immediate contents with child folders still collapsed.
- Settings is split into tabs for local Edge profiles and keyboard shortcuts.

### Fixed

- Shortcut capture, focus behaviour, and the details sidebar.

## 0.2 - 2026-10-20

Untagged; first stable Microsoft Edge build.

### Changed

- Quoted phrases match a literal substring anywhere in a field, including part of a word.
- A folder-name search includes the folder's whole subtree, even items whose own names don't match.

## 0.1 - 2026-10-19

Untagged; first working version.

### Added

- Tauri 2 desktop app with a React and TypeScript interface and a Rust host.
- Read-only discovery and reading of local Microsoft Edge profiles, limited to profiles the user enables.
- Search across folder, name, and URL with `folder:`, `name:`, and `url:` prefixes, quoted phrases, `AND`/`OR`, fuzzy matching, and a regular-expression mode.
- Folder tree navigation and a details panel that shows each bookmark's folder path and browser/profile source. Links open in the system default browser.
- Manual re-read of all enabled sources or a chosen one.
- Updated application icons.

[Unreleased]: https://github.com/dkzsys/Bookmarktivity/compare/v0.5.7...HEAD
[0.5.7]: https://github.com/dkzsys/Bookmarktivity/compare/v0.5.6...v0.5.7
[0.5.6]: https://github.com/dkzsys/Bookmarktivity/compare/v0.5.5...v0.5.6
[0.5.5]: https://github.com/dkzsys/Bookmarktivity/compare/v0.5.4...v0.5.5
[0.5.4]: https://github.com/dkzsys/Bookmarktivity/compare/v0.5.3...v0.5.4
[0.5.3]: https://github.com/dkzsys/Bookmarktivity/compare/v0.5.2...v0.5.3
[0.5.2]: https://github.com/dkzsys/Bookmarktivity/compare/v0.5.1...v0.5.2
[0.5.1]: https://github.com/dkzsys/Bookmarktivity/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/dkzsys/Bookmarktivity/compare/v0.4.9...v0.5.0
[0.4.9]: https://github.com/dkzsys/Bookmarktivity/compare/v0.4.8...v0.4.9
[0.4.8]: https://github.com/dkzsys/Bookmarktivity/compare/v0.4.7...v0.4.8
[0.4.7]: https://github.com/dkzsys/Bookmarktivity/compare/v0.4.6...v0.4.7
[0.4.6]: https://github.com/dkzsys/Bookmarktivity/compare/v0.4.5...v0.4.6
[0.4.5]: https://github.com/dkzsys/Bookmarktivity/compare/v0.4.4...v0.4.5
[0.4.4]: https://github.com/dkzsys/Bookmarktivity/compare/v0.4.3...v0.4.4
[0.4.3]: https://github.com/dkzsys/Bookmarktivity/compare/v0.4.2...v0.4.3
[0.4.2]: https://github.com/dkzsys/Bookmarktivity/compare/v0.4.1...v0.4.2
[0.4.1]: https://github.com/dkzsys/Bookmarktivity/compare/0.3.0...v0.4.1
[0.3.0]: https://github.com/dkzsys/Bookmarktivity/releases/tag/0.3.0
