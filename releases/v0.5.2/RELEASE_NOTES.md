# Bookmarktivity 0.5.2

Bookmarktivity is a bookmark workspace for selected Microsoft Edge, Google Chrome, Brave, Firefox, and Safari sources. Browser bookmarks are read-only, and each result retains its browser and profile source.

This release adds **Copy To**: copy bookmarks and folders from any browser into your own **Local** folders.

## New: Copy To a local folder

- Right-click a search result, a selection of results, or a folder in the sidebar (or several selected sidebar folders) and choose **Copy To…**, or press **Command+Shift+C** (Control+Shift+C on Windows). The shortcut can be changed in **Keyboard shortcuts**.
- Type to find a local folder by its path and press Enter. The folder you used last is listed first, and **Create folder "…"** makes a new one from what you typed.
- **From search results you copy what the results list.** A folder copies only the bookmarks listed under it, keeping its subfolders, and the picker says so, for example **Copy Research (5 of 9 bookmarks) to…**. To copy a whole folder, use **Show in sidebar** and copy it from there.
- **From the sidebar you copy whole folders**, with everything inside them.
- **If a folder with the same name is already there,** choose **Merge** to add only what is missing, or **Keep both** to add a numbered folder such as **Research (2)**. With several, **Apply to all** answers them at once.
- **Nothing is copied twice.** A bookmark whose address is already in the folder it would go to is skipped, and the message after copying says how many. Bookmarks with an address Bookmarktivity can't store, such as one containing spaces, are left out and counted.
- A copy either completes or changes nothing. Browser bookmarks are only read, never changed.

## New: Copied from

- The details panel shows which browser and profile a copied local item came from, such as **Google Chrome › Work**.

The [README](https://github.com/dkzsys/Bookmarktivity/blob/v0.5.2/README.md#local-folders) describes local folders and Copy To, and the full list of changes is in [`CHANGELOG.md`](https://github.com/dkzsys/Bookmarktivity/blob/v0.5.2/CHANGELOG.md).

## Coming next

Deleting several local items at once with Undo, a Trash, moving and reordering inside local folders, drag and drop, and export are planned for later releases.

## Known limitations

- If you already assigned Command+Shift+C (Control+Shift+C) to another action, it now also matches Copy To; change one of them in **Keyboard shortcuts**.
- On Windows, the Control+Shift+C shortcut and Copy To have not been tested yet.
- Undo isn't available yet. A copy can be removed with **Delete…** on the copied folder or bookmark.
- Local folders: backup restore and switching back to an earlier version have been tested only in automated tests so far.
- Selecting several sidebar folders works with the mouse only for now. Screen-reader announcement of selections has not been checked with VoiceOver yet.
- Decryption of encrypted Chromium bookmarks has been validated on real profiles on macOS only. Windows app-bound encryption (`v20`) and Linux keyring encryption (`v11`) cannot be decrypted; those profiles use the clear-text snapshot with a warning.
- Because the macOS build is ad-hoc signed, "Always Allow" in the Keychain prompt does not carry over to later builds.
- The Firefox and Safari sources are covered by synthetic tests and have not yet been validated against real installations on each platform.

## Installation status

The Apple Silicon macOS build is ad-hoc signed but not notarized. The Windows x64 installer is unsigned and was cross-built on macOS; installation on Windows has not been tested. Both packages should be validated on their target platforms before public distribution.
