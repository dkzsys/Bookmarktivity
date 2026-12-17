# Bookmarktivity 0.5.6

Bookmarktivity is a bookmark workspace for selected Microsoft Edge, Google Chrome, Brave, Firefox, and Safari sources. Browser bookmarks are read-only, and each result retains its browser and profile source.

This release lets you fold a profile in the folders sidebar, and ships Windows as a portable ZIP that runs without installing.

## New: fold a profile in the sidebar

- **Hide a profile's folders.** Click the arrow next to a profile, such as **Local** or **Chrome · Work**, to hide or show its folders. The profile's name still scopes the search when you click it, and folding never changes what you are searching.
- **Expand or collapse a whole profile.** Right-click a profile for **Expand all** and **Collapse all** of its folders, or press **Command+E** and **Command+Shift+E** on it (Control+E and Control+Shift+E on Windows). The left and right arrow keys fold and unfold a focused profile.
- **Folded profiles open when you need them.** **Command+1** to **Command+9**, **Show in sidebar**, and adding a new local folder or bookmark show the profile they go to.
- The **Collapse all** and **Expand all** buttons at the top still act on folders only. Folds last until you quit.
- **Clearer nesting.** A profile's top-level folders are now indented under it.
- **The keyboard stays in the sidebar.** Clicking a profile or pressing **Command+1** to **Command+9** puts keyboard focus on that profile, opening the sidebar if needed, and **Command+0** on **All bookmarks**. The up and down arrows move through profiles and folders, the right arrow goes into a profile, the left arrow from a top-level folder goes back to its profile, and **Command+E** and **Command+Shift+E** act on what is in focus.

## Changed: Windows is now a portable ZIP

- Download `Bookmarktivity-v0.5.6-windows-x64-portable.zip`, unzip it anywhere, and run `Bookmarktivity.exe`. Nothing is installed; delete the folder to remove the app.
- It needs the Microsoft Edge WebView2 Runtime, which comes with Windows 11 and current Windows 10.
- Preferences and local folders stay in `%APPDATA%\Bookmarktivity`, so they carry over from an installed earlier version. You can uninstall the earlier version from **Settings › Apps**. Its option to delete app data is not expected to touch `%APPDATA%\Bookmarktivity`, but this has not been tested, so back that folder up first if you keep local folders.

The full list of changes is in [`CHANGELOG.md`](https://github.com/dkzsys/Bookmarktivity/blob/v0.5.6/CHANGELOG.md).

## Coming next

Undo and Redo for changes to local folders, deleting several local items at once, a Trash, reordering inside local folders, drag and drop of bookmarks, and export are planned for later releases.

## Known limitations

- A profile you turn off and back on comes back folded until you quit.
- Dragging profiles and browsers, and dragging a folded profile, have been tested only in automated tests so far, not by hand in the packaged app. On Windows they have not been tested at all.
- The Windows portable app has not yet been run on Windows. On Windows, Control+0 to Control+9 have not been tested; Control+0 may reset the zoom instead. Move To, Copy To and their shortcuts have not been tested there either.
- Undo isn't available yet. A move can be reversed with **Move To…** back to the original folder, except that a merged folder that was removed is not recreated.
- Local folders: backup restore and switching back to an earlier version have been tested only in automated tests so far.
- Selecting several sidebar folders works with the mouse only for now. Screen-reader announcement of selections and the folder picker have not been checked with VoiceOver yet.
- Decryption of encrypted Chromium bookmarks has been validated on real profiles on macOS only. Windows app-bound encryption (`v20`) and Linux keyring encryption (`v11`) cannot be decrypted; those profiles use the clear-text snapshot with a warning.
- Because the macOS build is ad-hoc signed, "Always Allow" in the Keychain prompt does not carry over to later builds.
- The Firefox and Safari sources are covered by synthetic tests and have not yet been validated against real installations on each platform.

## Installation status

The Apple Silicon macOS build is ad-hoc signed but not notarized. The Windows x64 portable app is unsigned and was cross-built on macOS; it has not been run on Windows, and SmartScreen may warn the first time it runs. Both packages should be validated on their target platforms before public distribution.
