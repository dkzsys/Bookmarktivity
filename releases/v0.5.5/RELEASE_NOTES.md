# Bookmarktivity 0.5.5

Bookmarktivity is a bookmark workspace for selected Microsoft Edge, Google Chrome, Brave, Firefox, and Safari sources. Browser bookmarks are read-only, and each result retains its browser and profile source.

This release lets you put your browsers and profiles in your own order. The folders sidebar and **Profiles & settings** always show the same order, and the profile shortcuts follow it.

## New: put browsers and profiles in your order

- **One order everywhere.** Local and each browser sit in the order you choose, and each browser's profiles stay together. The folders sidebar and **Profiles & settings** always match.
- **In the sidebar:**
  - Drag a profile onto another profile of the same browser to reorder it within that browser.
  - Drop it on a different browser, or on Local, to move its whole browser. A line shows where it will land.
  - Right-click a profile for **Move up** and **Move down** within its browser, or a move for the whole browser, such as **Move Google Chrome up**. Shift+F10 or the Menu key opens the same menu from the keyboard.
- **In Profiles & settings:**
  - The browser sections follow the sidebar order, and a new **Local folders** section shows where Local sits.
  - Drag a section by its handle, or use its up and down buttons, to move a browser or Local.
  - Profiles can be reordered within their browser in the same way.
- **Shortcuts follow your order.** **Command+1** to **Command+9** (Control+1 … Control+9 on Windows) go to the profiles from the top of the sidebar down.
- **The order is saved.** Finding profiles again no longer reshuffles them. A profile you turn off keeps its place for when you turn it back on, and a newly found profile goes last in its browser.
- If you had mixed profiles from different browsers in the sidebar in an earlier build, each browser's profiles are gathered where its first profile was.

The full list of changes is in [`CHANGELOG.md`](https://github.com/dkzsys/Bookmarktivity/blob/v0.5.5/CHANGELOG.md).

## Coming next

Undo and Redo for changes to local folders, deleting several local items at once, a Trash, reordering inside local folders, drag and drop of bookmarks, and export are planned for later releases.

## Known limitations

- Profiles from different browsers can't be mixed in the sidebar: each browser's profiles stay together.
- Dragging profiles and browsers has been tested only in automated tests so far, not by hand in the packaged app. On Windows it has not been tested at all.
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
