# Bookmarktivity 0.5.1

Bookmarktivity is a bookmark workspace for selected Microsoft Edge, Google Chrome, Brave, Firefox, and Safari sources. Browser bookmarks are read-only, and each result retains its browser and profile source.

This release lets you **select several results or folders at once** and act on them, shows **how much of a folder a search found**, and adds **Show in sidebar**.

## New: select several results

- **Command-click** (Control-click on Windows) adds or removes a result. **Shift-click**, or Shift with the arrow keys, selects a range. **Command+A** (Control+A) selects every result while the results list has focus, and **Escape** goes back to a single result.
- The results header shows how many are selected. Results that are still listed after a new search or a re-read stay selected.

## New: Copy URLs and Open all

- Right-click a result inside a selection and choose **Copy *N* URLs** to put every URL on the clipboard, one per line, or **Open *N* bookmarks** to open them all in your default browser. Opening more than 10 asks first.
- A selected folder stands for the bookmarks listed under it in the results, and each bookmark is used once.
- With several results selected, the copy shortcut (Command+C / Control+C) copies every selected URL.

## New: search several folders at once

- In **Your Folders**, Command-click (Control-click) adds or removes a folder, and Shift-click selects a range. The search then covers every selected folder, even across browsers, and the scope chip names them. A plain click still chooses one folder, and **All bookmarks** clears the selection.
- Right-click inside the folder selection to copy the URLs of, or open, every bookmark inside those folders.

## New: Show in sidebar

- Right-click a search result and choose **Show in sidebar**, or press **Command+L** (Control+L on Windows). A bookmark shows the folder it sits in. The sidebar opens the folders above it and moves focus there without changing your search; press Enter to search within that folder. The shortcut can be changed in **Keyboard shortcuts**.

## Changed: folder counts in search results

- When a search lists only some of a folder's bookmarks, its count reads, for example, **5 of 9**: five listed under it in the results, out of nine in the folder. When every bookmark is listed, it still shows one number. Counts in the sidebar are unchanged.

The [README](https://github.com/dkzsys/Bookmarktivity/blob/v0.5.1/README.md#keyboard-shortcuts) lists every shortcut, and the full list of changes is in [`CHANGELOG.md`](https://github.com/dkzsys/Bookmarktivity/blob/v0.5.1/CHANGELOG.md).

## Coming next

Copying browser bookmarks into local folders, undo and a Trash, reordering, drag and drop, and export are planned for later releases.

## Known limitations

- Selecting several sidebar folders works with the mouse only for now.
- On Windows, opening many bookmarks at once and the Control+L shortcut have not been tested yet.
- Screen-reader announcement of the selection has not been checked with VoiceOver yet.
- Local folders: backup restore and switching back to an earlier version have been tested only in automated tests so far. Undo isn't available yet, so a delete is final apart from the daily backups.
- Decryption of encrypted Chromium bookmarks has been validated on real profiles on macOS only. Windows app-bound encryption (`v20`) and Linux keyring encryption (`v11`) cannot be decrypted; those profiles use the clear-text snapshot with a warning.
- Because the macOS build is ad-hoc signed, "Always Allow" in the Keychain prompt does not carry over to later builds.
- The Firefox and Safari sources are covered by synthetic tests and have not yet been validated against real installations on each platform.

## Installation status

The Apple Silicon macOS build is ad-hoc signed but not notarized. The Windows x64 installer is unsigned and was cross-built on macOS; installation on Windows has not been tested. Both packages should be validated on their target platforms before public distribution.
