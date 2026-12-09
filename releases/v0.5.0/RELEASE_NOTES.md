# Bookmarktivity 0.5.0

Bookmarktivity is a bookmark workspace for selected Microsoft Edge, Google Chrome, Brave, Firefox, and Safari sources. Browser bookmarks are read-only, and each result retains its browser and profile source.

This release adds **local folders**: your own folders and bookmarks, kept by Bookmarktivity rather than by any browser.

## New: local folders

- A **Local** group now leads **Your Folders**. Choose **+** to create a folder.
- Right-click a local folder, or use the details panel, to add a bookmark by hand, create a folder inside it, rename it, or delete it. Right-click a local bookmark to edit its name and address or to delete it. A delete asks first and says what's inside.
- Local items appear in search, folder scope, counts, and the details panel alongside your browser bookmarks.
- Editing actions appear only on local items. Browser bookmark files are still never changed.
- Local folders are stored in a SQLite database on your computer, never in the cloud. Every day you have local folders, Bookmarktivity keeps a backup copy, holding the last seven days. If the database can't be opened, the **Local** group shows **Read failed** and the file is left untouched so you can restore a backup. The [README](https://github.com/dkzsys/Bookmarktivity/blob/v0.5.0/README.md#local-folders) explains where the data lives on each platform and how to restore.

## Other changes

- The first tab in **Profiles & settings** is now called **Browser profiles**, so it isn't confused with local folders.

The full list of changes is in [`CHANGELOG.md`](https://github.com/dkzsys/Bookmarktivity/blob/v0.5.0/CHANGELOG.md).

## Coming next

Copying browser bookmarks into local folders, selecting several results at once, undo and a Trash, reordering, drag and drop, and export are planned for later releases.

## Known limitations

- Local folders are new. Backup restore and switching back to an earlier version have been tested only in automated tests so far, not on Windows. Undo isn't available yet, so a delete is final apart from the daily backups.
- Decryption of encrypted Chromium bookmarks has been validated on real profiles on macOS only. On Windows it has been compile-checked but not run against a real profile.
- Windows app-bound encryption (`v20`) and Linux keyring encryption (`v11`) cannot be decrypted. Those profiles use the clear-text snapshot with a warning.
- Because the macOS build is ad-hoc signed, "Always Allow" in the Keychain prompt does not carry over to later builds.
- The Firefox and Safari sources are covered by synthetic tests and have not yet been validated against real installations on each platform.

## Installation status

The Apple Silicon macOS build is ad-hoc signed but not notarized. The Windows x64 installer is unsigned and was cross-built on macOS; installation on Windows has not been tested. Both packages should be validated on their target platforms before public distribution.
