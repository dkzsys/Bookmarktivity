# Bookmarktivity 0.5.7

Bookmarktivity is a bookmark workspace for selected Microsoft Edge, Google Chrome, Brave, Firefox, and Safari sources. Browser bookmarks are read-only, and each result retains its browser and profile source.

This release adds Undo and Redo for your local folders, lets Copy To and Move To put folders at the top level of Local, and ships Windows as a setup program again.

## New: undo and redo changes to local folders

- **Undo the last change to Local.** Press **Command+Z** to undo creating, renaming, editing or deleting a folder or bookmark, a Copy To, or a Move To (merges included), and **Command+Shift+Z** to redo it. On Windows and Linux, use Control+Z, and Control+Shift+Z or Control+Y.
- **Undo from the message.** The message after a change has an **Undo** button. On macOS, **Edit › Undo** names the change, such as **Undo Move 3 items to Research**.
- Items come back exactly where they were. The last 100 changes can be undone until you quit, and both shortcuts can be changed in **Keyboard shortcuts**. In the search box and other text fields, Command+Z still undoes typing.

## New: copy and move folders to the top level of Local

- Choose **Local (top level)** at the top of the Copy To and Move To picker. A browser folder is copied into Local as it is, without a folder around it, and a nested local folder can be moved out to the top.
- Bookmarks always live in a folder, so the option is shown but unavailable when the selection includes a bookmark. For a move, it is left out when everything you are moving is already at the top.
- A folder whose name is already taken at the top level asks you to **Merge** or **Keep both**, as elsewhere.

## Changed: Windows is a setup program again

- Download `Bookmarktivity-v0.5.7-windows-x64-setup.zip`, unzip it, run `Bookmarktivity_0.5.7_x64-setup.exe`, and open Bookmarktivity from the Start menu. It installs for your Windows account only, without administrator rights.
- On managed PCs, Windows SmartScreen could block the 0.5.6 portable `Bookmarktivity.exe` every time it started, because a copied file stayed marked as downloaded. The installed app does not carry that mark. If you placed a portable copy somewhere by hand, delete it. Your preferences and local folders are kept.

## Fixed

- Pressing a profile shortcut such as Command+3 and then Command+F straight away could put keyboard focus back on the profile instead of the search box. Focus now stays where you last moved it.

The full list of changes is in [`CHANGELOG.md`](https://github.com/dkzsys/Bookmarktivity/blob/v0.5.7/CHANGELOG.md).

## Coming next

Deleting several local items at once, a Trash, reordering inside local folders, drag and drop of bookmarks, and export are planned for later releases.

## Known limitations

- Undo history lasts until you quit and covers local folders only; browser bookmarks are never changed.
- The Windows setup program has not yet been run on Windows for this release. On Windows, Undo and Redo, Copy To, Move To and their shortcuts, and Control+0 to Control+9 (Control+0 may reset the zoom) have not been tested.
- A profile you turn off and back on comes back folded until you quit.
- Local folders: backup restore and switching back to an earlier version have been tested only in automated tests so far.
- Selecting several sidebar folders works with the mouse only for now. Screen-reader announcement of selections and the folder picker have not been checked with VoiceOver yet.
- Decryption of encrypted Chromium bookmarks has been validated on real profiles on macOS only. Windows app-bound encryption (`v20`) and Linux keyring encryption (`v11`) cannot be decrypted; those profiles use the clear-text snapshot with a warning.
- Because the macOS build is ad-hoc signed, "Always Allow" in the Keychain prompt does not carry over to later builds.
- The Firefox and Safari sources are covered by synthetic tests and have not yet been validated against real installations on each platform.

## Installation status

The Apple Silicon macOS build is ad-hoc signed but not notarized. The Windows x64 setup program is unsigned and was cross-built on macOS; it has not been run on Windows, and SmartScreen may warn when it runs. Both packages should be validated on their target platforms before public distribution.
