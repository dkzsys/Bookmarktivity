# Bookmarktivity 0.4.9

Bookmarktivity is a read-only bookmark workspace for selected Microsoft Edge, Google Chrome, Brave, Firefox, and Safari sources. Each result retains its browser and profile source.

This release makes saved settings safe from crashes.

## Fixes since 0.4.8

- **Settings are saved safely.** Quitting or crashing while settings were being saved could leave the settings file half-written. The app then showed only an error at the next launch, and the next change you made replaced your enabled profiles, folders, and shortcuts with defaults. Settings are now written to a temporary file and swapped in only when complete.
- **A damaged settings file no longer blocks startup.** If the settings file still cannot be read, Bookmarktivity keeps it as `preferences.corrupt.json`, starts with default settings, and shows where the damaged copy is, in the status line and in **Profiles & settings**.

The desktop interface now has automated tests, and the repository has a proposed [decision record](https://github.com/dkzsys/Bookmarktivity/blob/v0.4.9/docs/decisions/0012-local-folders-in-sqlite.md) on how upcoming local bookmark folders will be stored. The full list of changes is in [`CHANGELOG.md`](https://github.com/dkzsys/Bookmarktivity/blob/v0.4.9/CHANGELOG.md).

## Known limitations

- Decryption of encrypted Chromium bookmarks has been validated on real profiles on macOS only. On Windows it has been compile-checked but not run against a real profile.
- Windows app-bound encryption (`v20`) and Linux keyring encryption (`v11`) cannot be decrypted. Those profiles use the clear-text snapshot with a warning.
- Because the macOS build is ad-hoc signed, "Always Allow" in the Keychain prompt does not carry over to later builds.
- The Firefox and Safari sources are covered by synthetic tests and have not yet been validated against real installations on each platform.

## Installation status

The Apple Silicon macOS build is ad-hoc signed but not notarized. The Windows x64 installer is unsigned and was cross-built on macOS; installation on Windows has not been tested. Both packages should be validated on their target platforms before public distribution.
