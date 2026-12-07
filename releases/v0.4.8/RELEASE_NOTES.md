# Bookmarktivity 0.4.8

Bookmarktivity is a read-only bookmark workspace for selected Microsoft Edge, Google Chrome, Brave, Firefox, and Safari sources. Each result retains its browser and profile source.

This release fixes bugs only. It adds no new features.

## Fixes since 0.4.7

- **Choose folder… no longer freezes the app on macOS.** Clicking **Choose folder…** in **Profiles & settings** to add a custom browser folder could freeze the app. The folder dialog now opens normally.
- **Re-read is locked while a read is running.** Before, a second read could start (for example while a Keychain prompt was open), and an older result could overwrite a newer one. A profile turned off during a read no longer has its bookmarks added back when the read finishes, and its read errors are cleared.
- **Closing Settings while recording a shortcut no longer blocks typing.** If you closed **Profiles & settings** while a shortcut showed "Press shortcut…", typing in the workspace stopped working and the next key combination you pressed replaced that shortcut. `Tab` now also moves focus while a shortcut is being recorded, so you can reach the **Or type a shortcut** field from the keyboard.
- **`and` and `or` are ordinary words unless written as `AND` and `OR`.** Only uppercase `AND` and `OR` outside quotes are search operators, as the syntax guide describes. Before, searching `"and"` or `"or"` showed an error, and queries such as `buy or sell` were read as an `OR` search.

The repository also has a new [contributing guide](https://github.com/dkzsys/Bookmarktivity/blob/v0.4.8/CONTRIBUTING.md) and [security policy](https://github.com/dkzsys/Bookmarktivity/blob/v0.4.8/SECURITY.md). The full list of changes is in [`CHANGELOG.md`](https://github.com/dkzsys/Bookmarktivity/blob/v0.4.8/CHANGELOG.md).

## Known limitations

- Decryption of encrypted Chromium bookmarks has been validated on real profiles on macOS only. On Windows it has been compile-checked but not run against a real profile.
- Windows app-bound encryption (`v20`) and Linux keyring encryption (`v11`) cannot be decrypted. Those profiles use the clear-text snapshot with a warning.
- Because the macOS build is ad-hoc signed, "Always Allow" in the Keychain prompt does not carry over to later builds.
- The Firefox and Safari sources are covered by synthetic tests and have not yet been validated against real installations on each platform.

## Installation status

The Apple Silicon macOS build is ad-hoc signed but not notarized. The Windows x64 installer is unsigned and was cross-built on macOS; installation on Windows has not been tested. Both packages should be validated on their target platforms before public distribution.
