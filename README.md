# Bookmarktivity

**Search every bookmark in every browser profile, and keep your own folders, in one keyboard-driven desktop app.**

Bookmarktivity reads the local bookmarks of the Edge, Chrome, Brave, Firefox, and Safari profiles you choose and gives you one fast place to search, filter, and open them. Alongside them, **local folders** hold bookmarks that belong to Bookmarktivity itself, independent of any browser. It runs outside the browser and never changes browser files.

![Bookmarktivity feature guide: the main window with 24 numbered callouts covering the folders sidebar, toolbar, search options, results, and details panel](docs/images/feature-guide.png)

<sub>Shown with synthetic sample bookmarks. Numbers match the legend on the right.</sub>

## Why Bookmarktivity

- **Find it fast in large collections.** Fuzzy, phrase, field, Boolean, and regex search across all enabled profiles at once, with layered filters on top.
- **Keep your hands on the keyboard.** Every common action has a shortcut, and you can reassign them.
- **Works where extensions can't.** A standalone app for browsers whose extensions are unavailable or blocked by corporate policy.
- **Always know where a bookmark lives.** Every result shows its browser and profile. Distinct profiles are never merged.
- **Your own folders, independent of any browser.** Keep links in local folders that live in Bookmarktivity, searchable alongside every browser profile, with daily backups. See [Local folders](#local-folders).
- **Read-only for browsers, local for everything.** Only the profiles you enable are read, browser bookmarks stay in memory, and browser files are never written. Local folders are stored on your computer, never in the cloud.

## Supported browsers

| Browser | Platforms | What is read |
| --- | --- | --- |
| Microsoft Edge, Google Chrome, Brave | macOS, Windows, Linux | Clear-text `Bookmarks` and `AccountBookmarks` files |
| Firefox | macOS, Windows, Linux | An in-memory image of `places.sqlite`, including committed changes from a running Firefox |
| Safari | macOS (and the discontinued Safari for Windows) | `Bookmarks.plist`, without the Reading List. macOS requires Full Disk Access. |

You choose which profiles to include in **Profiles & settings**. See [Project status](#project-status) for platform validation and known limits.

## Search in seconds

Type in the search bar (<kbd>⌘F</kbd> / <kbd>Ctrl+F</kbd>). These query forms can be combined:

| Type this | To find |
| --- | --- |
| `project plan` | Fuzzy matches: substrings or nearby words despite small spelling differences |
| `"Project plan"` | That exact phrase anywhere in a selected field, even inside a longer word or name |
| `name:guide` · `url:docs.example.com` · `folder:Research` | Matches in one field only, even if that field is not ticked under **Search in**. `folder:` matches a folder's own name or a bookmark's immediate folder. |
| `url:docs.example.com AND name:guide` | Both conditions. Adjacent terms imply `AND`, and `AND` takes precedence over `OR`. |
| `design OR research` | Either condition |
| Regex mode + `^https://.*\.example\.com/` | A case-insensitive regular expression, run in a time-limited background worker |

Then narrow down:

- **Search within results** (<kbd>⌥F</kbd> / <kbd>Alt+F</kbd>) filters the current results while keeping the original query and folder scope. For example, search `folder:Research`, then search within for `2026`.
- **Scope to one or more folders** by selecting them in the sidebar, and choose **Including descendants** or **Direct contents only**. Click a folder to search within it. <kbd>⌘</kbd>-click (<kbd>Ctrl</kbd>-click on Windows and Linux) adds or removes a folder, and <kbd>Shift</kbd>-click selects a range, so one search can cover several folders, even from different browsers. **All bookmarks** clears the selection. Folder-name matching and folder scope are separate controls.
- **Pick the fields** to search: any combination of Name, URL, and Folder name. Text matching is case-insensitive.
- **Sort** by relevance or alphabetically, or by created and modified date when the browser provides them.
- **Explore matching folders.** A standalone folder-name search lists folders whose names match and lets you expand their full contents, even items that don't match the name. Other search modes show matching items only.
- **See how much of a folder matched.** A folder in the results shows its bookmark count as found of total, for example **5 of 9**: five bookmarks listed under it in these results, out of nine in the folder. When every bookmark is listed, it shows one number.

Matching text is highlighted, active filters stay visible above the results, and invalid query syntax is reported in the results area. Searches run in a background worker, so large collections stay responsive. Text searches show progress until the latest one finishes.

## Keyboard shortcuts

| | Action | macOS | Windows and Linux |
| --- | --- | --- | --- |
| **Search** | Focus search within the current profile or folders, and clear the within-results filter | <kbd>⌘F</kbd> | <kbd>Ctrl+F</kbd> |
| | Focus Search within results | <kbd>⌥F</kbd> | <kbd>Alt+F</kbd> |
| | Move from either search field into results | <kbd>↓</kbd> | <kbd>↓</kbd> |
| | Reset the query, filters, folder scope, sort, and result expansion | <kbd>Esc</kbd> <kbd>Esc</kbd> | <kbd>Esc</kbd> <kbd>Esc</kbd> |
| **Navigate** | Go to the first to ninth profile in the sidebar, in your order | <kbd>⌘1</kbd> … <kbd>⌘9</kbd> | <kbd>Ctrl+1</kbd> … <kbd>Ctrl+9</kbd> |
| | Go back to All bookmarks (focus moves to the sidebar with these shortcuts) | <kbd>⌘0</kbd> | <kbd>Ctrl+0</kbd> |
| | Focus the selected result, or the empty-results area | <kbd>⌘G</kbd> | <kbd>Alt+R</kbd> |
| | Move through visible profiles and folders in the sidebar, or result rows | <kbd>↑</kbd> <kbd>↓</kbd> | <kbd>↑</kbd> <kbd>↓</kbd> |
| | Jump to the first or last visible result | <kbd>Home</kbd> <kbd>End</kbd> | <kbd>Home</kbd> <kbd>End</kbd> |
| | Expand or enter a folder, or show a focused profile's folders; collapse or move to its parent, or hide a profile's folders | <kbd>→</kbd> <kbd>←</kbd> | <kbd>→</kbd> <kbd>←</kbd> |
| | Expand the focused folder and its descendants, or every folder of a focused profile | <kbd>⌘E</kbd> | <kbd>Ctrl+E</kbd> |
| | Collapse the focused folder and its descendants, or every folder of a focused profile | <kbd>⌘⇧E</kbd> | <kbd>Ctrl+Shift+E</kbd> |
| | Show the focused result's folder in the sidebar | <kbd>⌘L</kbd> | <kbd>Ctrl+L</kbd> |
| **Select** | Add or remove a result, or a folder in the sidebar | <kbd>⌘</kbd>-click | <kbd>Ctrl</kbd>-click |
| | Select a range of results, or of sidebar folders with <kbd>Shift</kbd>-click | <kbd>Shift</kbd>-click, <kbd>Shift+↑</kbd> <kbd>Shift+↓</kbd> | <kbd>Shift</kbd>-click, <kbd>Shift+↑</kbd> <kbd>Shift+↓</kbd> |
| | Tick or untick the focused result, or tick a range with <kbd>Shift</kbd> | <kbd>Space</kbd> | <kbd>Space</kbd> |
| | Move to the next or previous result without changing the selection | <kbd>⌘↑</kbd> <kbd>⌘↓</kbd> | <kbd>Ctrl+↑</kbd> <kbd>Ctrl+↓</kbd> |
| | Select every result when results have focus | <kbd>⌘A</kbd> | <kbd>Ctrl+A</kbd> |
| | Go back to a single result | <kbd>Esc</kbd> | <kbd>Esc</kbd> |
| **Act** | Open the selected bookmark or folder | <kbd>Enter</kbd> | <kbd>Enter</kbd> |
| | Copy the selected bookmark URL, or every selected URL, when results have focus | <kbd>⌘C</kbd> | <kbd>Ctrl+C</kbd> |
| | Copy the focused result or sidebar folder, or the selection it is in, to a local folder | <kbd>⌘⇧C</kbd> | <kbd>Ctrl+Shift+C</kbd> |
| | Move the focused local item, or the local selection it is in, to another local folder | <kbd>⌘⇧M</kbd> | <kbd>Ctrl+Shift+M</kbd> |
| | Undo the last change to your local folders | <kbd>⌘Z</kbd> | <kbd>Ctrl+Z</kbd> |
| | Redo it | <kbd>⌘⇧Z</kbd> | <kbd>Ctrl+Shift+Z</kbd> or <kbd>Ctrl+Y</kbd> |
| | Open Profiles & settings | <kbd>⌘,</kbd> | <kbd>Ctrl+,</kbd> |

- **Reassign shortcuts** in Profiles & settings › Keyboard shortcuts. You can reassign the search, results, copy, show-in-sidebar, Copy To, Move To, undo, redo, settings, and branch shortcuts. Settings detects duplicate bindings and can restore the defaults. Arrow keys, <kbd>Enter</kbd>, double <kbd>Esc</kbd>, the profile shortcuts <kbd>⌘0</kbd>–<kbd>⌘9</kbd>, and <kbd>Ctrl+Y</kbd> for redo on Windows and Linux are fixed.
- **Search keeps your query and scope:** <kbd>⌘F</kbd> / <kbd>Ctrl+F</kbd> keeps the primary query so you can revise it, and searches only the profile or folders selected in the sidebar. Press <kbd>⌘0</kbd> / <kbd>Ctrl+0</kbd> first to search everything.
- **Fold a profile:** click the arrow next to a profile in the sidebar to hide or show its folders. Right-click a profile for **Expand all** and **Collapse all** of its folders.
- **Search one profile:** click a profile's name in the sidebar, such as **Local** or **Edge · Work**, or press its number, to search only that profile, including every folder in it.
- **Put browsers and profiles in your order:** each browser's profiles stay together, and the sidebar and Profiles & settings always show the same order. In the sidebar, drag a profile within its browser, or drop it on another browser to move that whole browser. You can also right-click a profile and choose **Move up**, **Move down**, or, for example, **Move Google Chrome up**. In Profiles & settings, drag or use the arrow buttons on a browser's section, on the **Local folders** section, or on a profile. <kbd>⌘1</kbd>–<kbd>⌘9</kbd> follow the sidebar order, which is saved.
- **Reset keeps your profiles:** double <kbd>Esc</kbd> doesn't change which profiles are enabled.
- **Tab navigation works:** <kbd>Tab</kbd> and <kbd>Shift+Tab</kbd> move through controls with a visible focus ring.

## Browse and act

- **Navigate folders and results as trees.** Result folders start collapsed, and opening one reveals its immediate children. Expand or collapse a selected branch, or everything in **Your Folders**.
- **Keep context visible.** The details panel shows the selected item's source and full folder path. Optional folder counts include bookmarks in subfolders.
- **Open and copy quickly.** Open a bookmark in your default browser or copy its URL. Opening a folder navigates into it or expands it.
- **Select several results.** <kbd>⌘</kbd>-click (<kbd>Ctrl</kbd>-click on Windows and Linux), <kbd>Shift</kbd>-click, <kbd>Shift</kbd> with the arrow keys, and <kbd>⌘A</kbd> / <kbd>Ctrl+A</kbd> select several results. You can also tick the checkbox at the start of a row, or press <kbd>Space</kbd> on it; <kbd>⌘↑</kbd> <kbd>⌘↓</kbd> (<kbd>Ctrl+↑</kbd> <kbd>Ctrl+↓</kbd>) move between rows without changing the selection. The box above the rows selects every result, or clears the selection when all are selected. A ticked folder includes everything under it, shown with a lighter tick. Opening or closing a folder with its arrow keeps the ticks, and keyboard actions such as <kbd>⌘C</kbd> act on the ticked rows even when focus is on another row. To pick local folders and bookmarks, click **Local** in the sidebar with the search box empty: every local folder and bookmark is listed. The results header shows how many are selected. Results still listed after a new search or a re-read stay selected.
- **Copy or open a whole selection.** Right-click inside a selection and choose **Copy *N* URLs** to put every URL on the clipboard, one per line, or **Open *N* bookmarks** to open every bookmark in your default browser. A selected folder stands for the bookmarks listed under it in the results. Right-click inside a selection of sidebar folders to act on everything inside them. Opening more than 10 bookmarks asks first.
- **Find a result's folder.** Right-click a result and choose **Show in sidebar**, or press <kbd>⌘L</kbd> / <kbd>Ctrl+L</kbd>. The sidebar opens the folders above it and moves focus there without changing your search. Press <kbd>Enter</kbd> to search within that folder.
- **Re-read only what you need.** Refresh all enabled profiles, one browser, or one profile. Your current query and scope are reapplied, and read failures are reported per profile.
- **Arrange your workspace.** Show, hide, and resize the folder and details sidebars, and switch between light and dark themes.

## Local folders

Besides browser profiles, the folders sidebar has a **Local** group: folders and bookmarks that belong to Bookmarktivity rather than to any browser. Use it for links you want to keep together whatever browser they came from.

- **Create a folder** with **+** beside **Local**. Right-click a local folder, or use the details panel, to add a bookmark, create a folder inside it, rename it, or delete it. Right-click a local bookmark to edit its name and address or delete it.
- **Search them like everything else.** Local items appear in results, scope, and the details panel with the **Local** source.
- **Copy bookmarks in from any browser.** Right-click a result, a selection of results, or a folder in the sidebar and choose **Copy To…**, or press <kbd>⌘⇧C</kbd> / <kbd>Ctrl+Shift+C</kbd>. Type to filter your local folders by path, then press <kbd>Enter</kbd>; the folder you used last is listed first, and **Create folder "…"** makes a new one from what you typed.
  - **From search results you copy what the results list.** A folder copies only the bookmarks listed under it, keeping its subfolders, and the picker says so, for example **Copy Research (5 of 9 bookmarks) to…**. To copy a whole folder, choose **Show in sidebar** and copy it from there.
  - **From the sidebar you copy whole folders**, with everything inside them.
  - **If a folder with the same name is already there,** choose **Merge** to add only what is missing, or **Keep both** to add a numbered folder such as **Research (2)**. With several, **Apply to all** answers them at once.
  - **Nothing is copied twice.** A bookmark whose address is already in the folder it would go to is skipped. Bookmarks with an address Bookmarktivity can't store, such as one containing spaces, are left out. The message after copying says how many of each.
- **Reorganise your local folders with Move To.** Right-click a local bookmark or folder, a selection of local results, or local folders in the sidebar and choose **Move To…**, or press <kbd>⌘⇧M</kbd> / <kbd>Ctrl+Shift+M</kbd>. The same folder list opens, without the folder the items are already in and without a moved folder or anything inside it. Same-named folders ask **Merge** or **Keep both** as with Copy To; when a merge leaves a folder empty, it is removed. A bookmark whose address is already in the target stays where it was. Browser bookmarks can't be moved, only copied.
  - **Each copy remembers where it came from.** The details panel shows **Copied from**, such as *Google Chrome › Work*.
- **Undo and redo any change to your local folders.** Press <kbd>⌘Z</kbd> / <kbd>Ctrl+Z</kbd> to undo the last change: creating, renaming, editing, deleting, Copy To, or Move To, merges included. Press <kbd>⌘⇧Z</kbd> / <kbd>Ctrl+Shift+Z</kbd> (or <kbd>Ctrl+Y</kbd>) to redo it. The message after a change has an **Undo** button too, and on macOS **Edit › Undo** names the change, such as **Undo Move 3 items to Research**. Each action undoes as one step, and items come back exactly where they were. The last 100 changes can be undone until you quit. In the search box and other text fields, <kbd>⌘Z</kbd> still undoes typing.
- **Browser bookmarks stay read-only.** Copying reads them and never changes them; editing actions appear only on local items.

Local folders are stored in one SQLite database on this computer, which is the only copy:

| Platform | Location |
| --- | --- |
| macOS | `~/Library/Application Support/Bookmarktivity/local-bookmarks.sqlite` |
| Windows | `%APPDATA%\Bookmarktivity\local-bookmarks.sqlite` |
| Linux | `~/.local/share/Bookmarktivity/local-bookmarks.sqlite` |

**Backups.** On the first launch each day that you have local folders, Bookmarktivity copies the database to the `backups` folder beside it as `local-YYYY-MM-DD.sqlite`, keeping the newest seven. To restore one:

1. Quit Bookmarktivity.
2. Delete `local-bookmarks.sqlite-wal` and `local-bookmarks.sqlite-shm` beside the database, if they exist.
3. Copy the backup you want over `local-bookmarks.sqlite`.
4. Start Bookmarktivity.

If the database can't be opened, the **Local** group shows **Read failed** with the reason, and the file is left exactly as it was so you can restore a backup. Uninstalling the app does not remove this folder.

## Get started

Install Node.js 20+ and a Rust toolchain, then run the desktop app in development mode:

```sh
npm install
npm run tauri -w @bookmarktivity/desktop -- dev
```

Open **Profiles & settings**, choose **Find profiles** for each browser, and enable the profiles you want to search.

On macOS 27, automatic profile discovery may need Full Disk Access:

1. If no profiles appear, open **Profiles & settings** and click **Open Full Disk Access settings**.
2. Add or enable Bookmarktivity in System Settings.
3. Return to the app and click **Find profiles** for each browser.

Only you can grant this permission. **Choose folder…** works for custom browser user-data locations, but it doesn't give access to protected default locations. Browser files remain read-only either way.

`npm run dev` starts a browser-only preview with synthetic bookmarks. `npm run build` builds only the frontend; to package the desktop app, see [Build installers](#build-installers).

### Tests

```sh
npm test                                                           # search tests and desktop UI smoke tests
cargo test --manifest-path packages/browser-chromium/Cargo.toml    # also browser-firefox, browser-safari
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml       # native host
```

## Build installers

Run these commands from the repository root (the directory containing the top-level `package.json`). Packaging builds the frontend and the Rust host. `-w @bookmarktivity/desktop` selects the desktop npm workspace, and `--` passes the remaining arguments to the Tauri CLI.

<details>
<summary><strong>macOS (.app and DMG)</strong></summary>

Install Node.js 20+, Rust, and Xcode Command Line Tools (`xcode-select --install`). Then run:

```sh
npm ci
npm run tauri -w @bookmarktivity/desktop -- build
```

This creates `apps/desktop/src-tauri/target/release/bundle/macos/Bookmarktivity.app` and a DMG in `apps/desktop/src-tauri/target/release/bundle/dmg/`. To build only the `.app`, add `--bundles app` after `build`.

</details>

<details>
<summary><strong>Windows (NSIS setup .exe, as shipped in releases)</strong></summary>

On a 64-bit Windows PC, install Node.js 20+, Rust with the MSVC toolchain, and Microsoft C++ Build Tools with **Desktop development with C++** selected. Tauri also requires the WebView2 runtime, which is usually present on current Windows systems. In PowerShell, run:

```powershell
npm ci
npm run tauri -w @bookmarktivity/desktop -- build --bundles nsis
```

The NSIS setup `.exe` appears in `apps\desktop\src-tauri\target\release\bundle\nsis\`. `--bundles nsis` builds the setup executable without also requesting an MSI package. See the [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/) if a required tool is missing.

Releases ship the setup program inside a ZIP. Build it with `--target x86_64-pc-windows-msvc --bundles nsis` (from macOS, also add `--runner cargo-xwin` after `build`), then run `node scripts/package-windows-installer.mjs X.Y.Z`; the ZIP appears next to the setup `.exe` in `apps/desktop/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`.

Before transferring an installer, verify that it is a Windows executable and record its SHA-256:

```powershell
Get-ChildItem .\apps\desktop\src-tauri\target\release\bundle\nsis\*-setup.exe |
  ForEach-Object { node scripts/check-windows-installer.mjs $_.FullName }
```

On the destination PC, run `Get-FileHash <installer-path> -Algorithm SHA256` in PowerShell and compare it with the build PC's hash. A `.exe` filename alone does not establish that the file contains a valid installer.

</details>

<details>
<summary><strong>Windows portable ZIP (no installation)</strong></summary>

A portable ZIP holds `Bookmarktivity.exe` and a `README.txt` in one folder, which runs from anywhere without installing. Releases do not ship it: a downloaded and copied `.exe` stays marked as coming from the internet, so SmartScreen checks it every time it starts and can block it on a managed PC. It needs the WebView2 runtime, which comes with Windows 11 and current Windows 10. Preferences and local folders are still kept in `%APPDATA%\Bookmarktivity`. Build the executable without an installer, then package it:

```sh
npm run tauri -w @bookmarktivity/desktop -- build --no-bundle
node scripts/package-windows-portable.mjs X.Y.Z
```

From macOS, add `--runner cargo-xwin --target x86_64-pc-windows-msvc` after `build`. The ZIP appears in `apps/desktop/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/portable/`.

</details>

These local packages are unsigned. Before distributing them publicly, follow the signing, notarization, and testing guidance in [release preparation](releases/README.md) and [Windows distribution](docs/windows-distribution.md).

## Project status

The first usable desktop implementation is in place. Real profile access runs only in the Tauri app; the browser preview uses synthetic bookmarks. An [HTML mockup of this README](docs/readme-mockup.html) shows an alternative presentation.

**Platforms**
- **macOS:** the native app has been compile-checked.
- **Builds:** an Apple Silicon DMG, a Windows x64 NSIS installer, and a Windows x64 portable ZIP can be built locally. Releases ship the NSIS installer, in a ZIP, for Windows.
- **Windows:** installation and webview behavior still need validation before a public release.
- **Linux:** packaging is unvalidated.
- **Unsigned installers:** Windows test installers are unsigned. See [Windows distribution](docs/windows-distribution.md) for managed-PC testing and signing requirements.

**Browser sources**
- **Chromium-based browsers (Edge, Chrome, Brave):**
  - Encrypted bookmark stores are decrypted and preferred, as the browser does. On macOS, the first read asks for Keychain access to the browser's "Safe Storage" item.
  - If decryption fails, for example because Keychain access was declined, Bookmarktivity shows the clear-text snapshot with a "possibly stale" warning. If there is no clear-text copy, that profile's read fails and its previously loaded results are removed.
  - Windows app-bound (`v20`) and Linux keyring (`v11`) encryption are not supported. Windows decryption still needs validation on a real profile. See [ADR 0011](docs/decisions/0011-encrypted-chromium-bookmark-stores.md).
- **Firefox:** tags, separators, and saved history queries are not included.
- **Firefox and Safari:** the readers are tested with synthetic data and still need validation against real installations on each platform.

**Selections**
- Opening many bookmarks at once, and the <kbd>Ctrl+L</kbd> shortcut, still need validation on Windows.

**Local folders**
- Create, rename, and delete folders; add, edit, and delete bookmarks by hand. Copy To, Move To, and undo and redo are also available. Reordering, a Trash, drag and drop, and export are planned next.
- Backup and restore, and a downgrade to an earlier version, still need validation on macOS and Windows. The storage decision is [proposed in ADR 0012](docs/decisions/0012-local-folders-in-sqlite.md) until then.

Changes in each version are listed in [CHANGELOG.md](CHANGELOG.md). Manual release preparation is documented in [releases/README.md](releases/README.md). Product scope and open decisions are in [PRODUCT.md](PRODUCT.md), and implementation boundaries are in [TECHNOLOGY.MD](TECHNOLOGY.MD).

## Repository map

| Path | Purpose |
| --- | --- |
| `apps/desktop/` | Desktop user interface and platform packaging |
| `apps/desktop/src-tauri/src/local_store.rs` | Local folders: SQLite store, migrations, and daily backups |
| `packages/core/` | Browser-independent bookmark models and productivity features |
| `packages/browser-edge/` | Edge profile discovery |
| `packages/browser-chrome/` | Chrome profile discovery |
| `packages/browser-brave/` | Brave profile discovery |
| `packages/browser-chromium/` | Shared read-only Chromium bookmark parser |
| `packages/browser-firefox/` | Firefox profile discovery and read-only `places.sqlite` reader |
| `packages/browser-safari/` | Safari `Bookmarks.plist` reader |
| `packages/browser-model/` | Browser-neutral records shared by the adapters |
| `fixtures/` | Synthetic, non-personal browser data for development and tests |
| `docs/architecture.md` | System boundaries and data flow |
| `docs/decisions/` | Recorded product and architecture decisions |
| `docs/images/` | README images, captured with synthetic data |
| `apps/desktop/wireframe.html` | Interactive desktop wireframe using synthetic bookmarks |
| `PRODUCT.md` | Product scope and terminology |
| `TECHNOLOGY.MD` | Selected technology direction and implementation boundaries |
| `CHANGELOG.md` | Changes and bug fixes in each version |
| `AGENTS.md` | Guidance for coding agents |

## License

Bookmarktivity is licensed under the [MIT License](LICENSE).
