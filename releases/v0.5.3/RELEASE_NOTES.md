# Bookmarktivity 0.5.3

Bookmarktivity is a bookmark workspace for selected Microsoft Edge, Google Chrome, Brave, Firefox, and Safari sources. Browser bookmarks are read-only, and each result retains its browser and profile source.

This release adds **Move To** for your Local folders and fixes two keyboard problems.

## New: Move To a local folder

- Right-click a local bookmark or folder, a selection of local results, or local folders in the sidebar and choose **Move To…**, or press **Command+Shift+M** (Control+Shift+M on Windows). The shortcut can be changed in **Keyboard shortcuts**.
- The same folder list as Copy To opens. It leaves out the folder the items are already in, and a moved folder with everything inside it. **Create folder "…"** makes a new one from what you typed.
- **If a folder with the same name is already there,** choose **Merge** to move the contents into it, or **Keep both** to keep a numbered folder such as **Research (2)**. A merge that leaves a folder empty removes it.
- A bookmark whose address is already in the target folder stays where it was, and the message after the move says how many.
- A move either completes or changes nothing. Browser bookmarks can't be moved, only copied.

## Fixed

- **Arrow keys in the folders sidebar work again after clicking a folder.** On macOS a click did not give the folder keyboard focus, so the arrow keys went nowhere.
- **The Copy To shortcut works wherever focus is.** It acts on the item whose menu is open, otherwise the focused row, otherwise the selected results, and opens the folder list straight away. Before, it needed a row to have keyboard focus, and with the context menu open it only showed the menu entry.

The [README](https://github.com/dkzsys/Bookmarktivity/blob/v0.5.3/README.md#local-folders) describes local folders, Copy To and Move To, and the full list of changes is in [`CHANGELOG.md`](https://github.com/dkzsys/Bookmarktivity/blob/v0.5.3/CHANGELOG.md).

## Coming next

Undo and Redo for changes to local folders, deleting several local items at once, a Trash, reordering inside local folders, drag and drop, and export are planned for later releases.

## Known limitations

- Undo isn't available yet. A move can be reversed with **Move To…** back to the original folder, except that a merged folder that was removed is not recreated.
- If you already assigned Command+Shift+M (Control+Shift+M) to another action, it now also matches Move To; change one of them in **Keyboard shortcuts**.
- On Windows, Move To, Copy To and their shortcuts have not been tested yet.
- Local folders: backup restore and switching back to an earlier version have been tested only in automated tests so far.
- Selecting several sidebar folders works with the mouse only for now. Screen-reader announcement of selections and the folder picker have not been checked with VoiceOver yet.
- Decryption of encrypted Chromium bookmarks has been validated on real profiles on macOS only. Windows app-bound encryption (`v20`) and Linux keyring encryption (`v11`) cannot be decrypted; those profiles use the clear-text snapshot with a warning.
- Because the macOS build is ad-hoc signed, "Always Allow" in the Keychain prompt does not carry over to later builds.
- The Firefox and Safari sources are covered by synthetic tests and have not yet been validated against real installations on each platform.

## Installation status

The Apple Silicon macOS build is ad-hoc signed but not notarized. The Windows x64 installer is unsigned and was cross-built on macOS; installation on Windows has not been tested. Both packages should be validated on their target platforms before public distribution.
