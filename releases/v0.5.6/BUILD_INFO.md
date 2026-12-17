# Bookmarktivity 0.5.6 build record

Prepared on 17 December 2026 (Australia/Melbourne) from release source tagged `v0.5.6` (commit `da6dc44`), which contains the package version updates. The bundles were built from the release branch, whose tree is identical to the tagged commit. This build record was committed after the tag. It does not change the application source.

## Artifacts

| Asset | Target | Status |
| --- | --- | --- |
| `artifacts/Bookmarktivity-v0.5.6-macos-arm64.dmg` | Apple Silicon macOS | Built locally; app ad-hoc signed; DMG checksum verified; not notarized |
| `artifacts/Bookmarktivity-v0.5.6-windows-x64-portable.zip` | Windows x64 | Cross-built with `cargo-xwin`, no installer; ZIP holds `Bookmarktivity.exe` and `README.txt`; valid PE structure; unsigned; not run on Windows |

This is the first release that ships Windows as a portable ZIP instead of an NSIS setup program. The staged assets' SHA-256 hashes are in `SHA256SUMS.txt`. The binaries in `artifacts/` are ignored by Git and are uploaded separately to the GitHub release.

## Checks performed

- `npm install --package-lock-only --ignore-scripts` and `cargo update -w --offline` for each Rust package: versions resolve to `0.5.6`; lockfile diffs changed only version numbers.
- `npm test`: 65 core tests passed (three opt-in live tests skipped) and 174 desktop UI tests passed. These include:
  - folding a profile, Expand all and Collapse all for a profile, and their keys;
  - unfolding on Command+digits, Show in sidebar and new local items;
  - keyboard focus moving to the sidebar on a profile click and Command+0 to Command+9, and the arrow keys moving through profiles and folders.
- `npm run typecheck`: passed.
- `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`: 46 desktop tests passed.
- `cargo test` for `browser-chromium` (6 passed, 3 live tests ignored), `browser-firefox` (5), `browser-safari` (2) and `browser-edge`: passed.
- `cargo clippy --all-targets -- -D warnings` for the desktop host: no warnings.
- `npm run tauri -w @bookmarktivity/desktop -- build --bundles app,dmg --config '{"bundle":{"macOS":{"signingIdentity":"-"}}}'`: built the Apple Silicon app and DMG.
- `codesign --verify --deep --strict` passed for the app inside the DMG. The app version is `0.5.6` and its executable is arm64.
- `hdiutil verify` passed for the DMG.
- `npm run tauri -w @bookmarktivity/desktop -- build --runner cargo-xwin --target x86_64-pc-windows-msvc --no-bundle`, with the rustup toolchain and `~/.cargo/bin` first on `PATH`: built `bookmarktivity-desktop.exe`. `file` identified it as a PE32+ GUI executable for x86-64; it needs no separate `WebView2Loader.dll`.
- `node scripts/package-windows-portable.mjs 0.5.6` ran the Windows executable check and packed the ZIP; `unzip -t` found no errors.
- `node scripts/stage-release.mjs 0.5.6` staged both bundles and wrote their hashes; `shasum -a 256 -c ../SHA256SUMS.txt` verified the staged files.

## Not verified

- The fold arrow, the new indentation and the keyboard focus changes by hand in the packaged app (covered by automated tests only); dragging a folded profile.
- On Windows: running the portable app at all, the WebView2 runtime requirement, SmartScreen behaviour for an unsigned ZIP download, HTML drag and drop in WebView2, Control+0 to Control+9 (Control+0 may reset the zoom), Move To, Copy To, and their shortcuts. Uninstalling an earlier installed version alongside the portable app.
- From 0.5.3, still open: VoiceOver with the folder picker and clash dialog.
- From 0.5.1, still open: VoiceOver announcement of selections; on Windows, Control+L and opening many bookmarks.
- From 0.5.0, still open: local folders over a release-candidate period, restoring a backup by hand on macOS and Windows, and downgrading and upgrading again.
- Encrypted-store decryption on Windows and Linux, and Firefox and Safari reads against real browser data.

## Before publishing

A public macOS release needs Developer ID signing and notarization. A public Windows release needs a trusted Authenticode signature on the executable and platform testing.
