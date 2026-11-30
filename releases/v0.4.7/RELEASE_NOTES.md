# Bookmarktivity 0.4.7 (test release)

Bookmarktivity is a read-only bookmark workspace for selected Microsoft Edge, Google Chrome, Brave, Firefox, and Safari sources. Each result retains its browser and profile source.

## What's new since 0.4.6

- **Context menu for results.** Right-click any search result, or press `Shift+F10` or the Menu key on it. Bookmarks offer **Open** and **Copy URL**. Folders offer **Open**, **Copy path**, **Expand all**, and **Collapse all**.
- **Copy a folder's path.** `Command+C` / `Ctrl+C` on a selected folder copies its full folder path.
- **One Keychain prompt per browser.** With several Chrome, Edge, or Brave profiles, startup no longer asks for Keychain access once per profile. If you decline, the app stops asking for the rest of the session and shows the clear-text snapshots with a warning. Choose **Re-read** to be asked again.
- **Field prefixes always apply.** A prefix such as `url:` now searches that field even when it is not ticked in **Search in**. Unticking every field now shows a message instead of silently returning no results.
- **Edge and Brave together.** Searching Edge and Brave profiles together was confirmed on about 16,000 real macOS bookmarks to return every literal match.

All existing keyboard shortcuts, search syntax, folder scope, re-read options, and settings otherwise work as before. The full list of changes is in [`CHANGELOG.md`](https://github.com/dkzsys/Bookmarktivity/blob/v0.4.7/CHANGELOG.md).

## Known limitations

- Decryption of encrypted Chromium bookmarks has been validated on real profiles on macOS only. On Windows it has been compile-checked but not run against a real profile.
- Windows app-bound encryption (`v20`) and Linux keyring encryption (`v11`) cannot be decrypted. Those profiles use the clear-text snapshot with a warning.
- Because the macOS build is ad-hoc signed, "Always Allow" in the Keychain prompt does not carry over to later builds.
- The Firefox and Safari sources are covered by synthetic tests and have not yet been validated against real installations on each platform.

## Installation status

This is a test release. The Apple Silicon macOS build is ad-hoc signed but not notarized. The Windows x64 installer is unsigned and was cross-built on macOS; installation on Windows has not been tested. Both packages should be validated on their target platforms before public distribution.
