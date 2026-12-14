# Bookmarktivity 0.5.4

Bookmarktivity is a bookmark workspace for selected Microsoft Edge, Google Chrome, Brave, Firefox, and Safari sources. Browser bookmarks are read-only, and each result retains its browser and profile source.

This release lets you search a single profile, such as your Local folders or one browser profile, and jump between profiles from the keyboard.

## New: search one profile

- **Click a profile's name** in the folders sidebar, such as **Local** or **Edge · Work**, to see and search everything in that profile. Folders added to it later are included. Before, you could only choose folders one at a time.
- **Command+1** goes to Local, **Command+2** to **Command+9** go to the next profiles in sidebar order, and **Command+0** goes back to **All bookmarks** (Control+1 … Control+0 on Windows). They work from the search box too, and with the sidebar hidden. Turning a profile off moves the profiles below it up one number.
- The breadcrumb, the results heading, a chip above the results and the search box ("Search in Local…") show which profile you are in.
- Choosing a folder replaces the profile, and choosing a profile replaces any selected folders.

## Changed: Command+F keeps your scope

- **Command+F** (Control+F on Windows) now searches within the profile or folders selected in the sidebar, instead of returning to All bookmarks. So Command+1 then Command+F searches only Local. Press **Command+0**, choose **All bookmarks**, or press Escape twice to search everything again. In **Keyboard shortcuts** it is now called **Search**.
- Command or Control with a digit can no longer be assigned to another action, because it goes to a profile. A digit shortcut you assigned earlier keeps its action.

The [README](https://github.com/dkzsys/Bookmarktivity/blob/v0.5.4/README.md#keyboard-shortcuts) lists every shortcut, and the full list of changes is in [`CHANGELOG.md`](https://github.com/dkzsys/Bookmarktivity/blob/v0.5.4/CHANGELOG.md).

## Coming next

Undo and Redo for changes to local folders, deleting several local items at once, a Trash, reordering inside local folders, drag and drop, and export are planned for later releases.

## Known limitations

- Profile shortcuts follow sidebar order; they can't yet be assigned to a particular profile.
- On Windows, Control+0 to Control+9 have not been tested yet; Control+0 may reset the zoom instead.
- Undo isn't available yet. A move can be reversed with **Move To…** back to the original folder, except that a merged folder that was removed is not recreated.
- On Windows, Move To, Copy To and their shortcuts have not been tested yet.
- Local folders: backup restore and switching back to an earlier version have been tested only in automated tests so far.
- Selecting several sidebar folders works with the mouse only for now. Screen-reader announcement of selections and the folder picker have not been checked with VoiceOver yet.
- Decryption of encrypted Chromium bookmarks has been validated on real profiles on macOS only. Windows app-bound encryption (`v20`) and Linux keyring encryption (`v11`) cannot be decrypted; those profiles use the clear-text snapshot with a warning.
- Because the macOS build is ad-hoc signed, "Always Allow" in the Keychain prompt does not carry over to later builds.
- The Firefox and Safari sources are covered by synthetic tests and have not yet been validated against real installations on each platform.

## Installation status

The Apple Silicon macOS build is ad-hoc signed but not notarized. The Windows x64 installer is unsigned and was cross-built on macOS; installation on Windows has not been tested. Both packages should be validated on their target platforms before public distribution.
