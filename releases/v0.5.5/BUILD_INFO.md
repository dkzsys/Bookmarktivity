# Bookmarktivity 0.5.5 build record

Prepared on 14 December 2026 (Australia/Melbourne) from release source tagged `v0.5.5` (commit `598c9e3`), which contains the package version updates. This build record was committed after the tag. It does not change the application source.

## Artifacts

| Asset | Target | Status |
| --- | --- | --- |
| `artifacts/Bookmarktivity-v0.5.5-macos-arm64.dmg` | Apple Silicon macOS | Built locally; app ad-hoc signed; DMG checksum verified; not notarized |
| `artifacts/Bookmarktivity-v0.5.5-windows-x64-setup.exe` | Windows x64 | Cross-built with `cargo-xwin` and NSIS; valid PE/NSIS structure; unsigned; installation not tested |

The staged assets' SHA-256 hashes are in `SHA256SUMS.txt`. The installer binaries in `artifacts/` are ignored by Git and are uploaded separately to the GitHub release.

## Checks performed

- `npm install --package-lock-only --ignore-scripts` and `cargo update -w --offline` for each Rust package: versions resolve to `0.5.5`; lockfile diffs changed only version numbers.
- `npm test`: 65 core tests passed (three opt-in live tests skipped) and 148 desktop UI tests passed. These include:
  - reordering profiles and browsers in the sidebar (drag, right-click menu, keyboard menu);
  - reordering browsers, Local and profiles in Settings;
  - a saved order that mixes browsers being gathered by browser;
  - Find profiles keeping the order;
  - a failed save keeping the order;
  - Command+digits following the new order.
- `npm run typecheck`: passed.
- `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`: 46 desktop tests passed, including loading and saving the profile and browser order.
- `cargo test` for `browser-chromium` (6 passed, 3 live tests ignored), `browser-firefox` (5), `browser-safari` (2) and `browser-edge`: passed.
- `cargo clippy --all-targets -- -D warnings` for the desktop host: no warnings.
- `npm run tauri -w @bookmarktivity/desktop -- build --bundles app,dmg --config '{"bundle":{"macOS":{"signingIdentity":"-"}}}'`: built the Apple Silicon app and DMG.
- `codesign --verify --deep --strict` passed for the app inside the DMG. The app version is `0.5.5` and its executable is arm64.
- `hdiutil verify` passed for the DMG.
- `npm run tauri -w @bookmarktivity/desktop -- build --runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis`, with the rustup toolchain and `~/.cargo/bin` first on `PATH`: built the Windows x64 installer. Signing was skipped, as expected on a macOS host.
- `file` identified the installer as a PE32 Windows program. `scripts/stage-release.mjs` ran the Windows installer check on it.
- `node scripts/stage-release.mjs 0.5.5` staged both bundles and wrote their hashes; `shasum -a 256 -c ../SHA256SUMS.txt` verified the staged files. The files downloaded back from the GitHub release matched the same hashes.

## Not verified

- Dragging and the reorder menus and buttons by hand in the packaged app (covered by automated tests only).
- On Windows: installation, HTML drag and drop in WebView2 (native file drop is turned off for it), Control+0 to Control+9 (Control+0 may reset the zoom), Move To, Copy To, and their shortcuts.
- From 0.5.3, still open: VoiceOver with the folder picker and clash dialog.
- From 0.5.1, still open: VoiceOver announcement of selections; on Windows, Control+L and opening many bookmarks.
- From 0.5.0, still open: local folders over a release-candidate period, restoring a backup by hand on macOS and Windows, and downgrading and upgrading again.
- Encrypted-store decryption on Windows and Linux, and Firefox and Safari reads against real browser data.

## Before publishing

A public macOS release needs Developer ID signing and notarization. A public Windows release needs a trusted Authenticode signature and platform testing.
