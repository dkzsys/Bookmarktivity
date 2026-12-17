# Bookmarktivity 0.5.7 build record

Prepared on 18 December 2026 (Australia/Melbourne) from release source tagged `v0.5.7` (commit `f557120`), which contains the package version updates. The bundles were built from `main` at the tagged commit. This build record was committed after the tag. It does not change the application source.

## Artifacts

| Asset | Target | Status |
| --- | --- | --- |
| `artifacts/Bookmarktivity-v0.5.7-macos-arm64.dmg` | Apple Silicon macOS | Built locally; app ad-hoc signed; DMG checksum verified; not notarized |
| `artifacts/Bookmarktivity-v0.5.7-windows-x64-setup.zip` | Windows x64 | Cross-built with `cargo-xwin`; ZIP holds the NSIS setup program `Bookmarktivity_0.5.7_x64-setup.exe`; unsigned; not run on Windows |

Windows ships as a setup program in a ZIP again, replacing the 0.5.6 portable ZIP. The staged assets' SHA-256 hashes are in `SHA256SUMS.txt`. The binaries in `artifacts/` are ignored by Git and were uploaded separately to the GitHub release, then downloaded again and checked against `SHA256SUMS.txt`.

## Checks performed

- `npm install --package-lock-only --ignore-scripts` and `cargo update -w --offline` for each Rust package: versions resolve to `0.5.7`; lockfile diffs changed only version numbers.
- `npm test`: 65 core tests passed (three opt-in live tests skipped) and 218 desktop UI tests passed. These include:
  - Undo and Redo for local folder changes, their shortcuts and the message's **Undo** button;
  - Copy To and Move To to the top level of Local, including name clashes, the disabled entry for bookmarks and the last used place.
- A Move To test that failed intermittently under the full run was fixed before the release (it searched before focus had returned after Escape); it then passed 12 runs in a row.
- `npm run typecheck`: passed.
- `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`: 66 desktop tests passed.
- `cargo test` for `browser-chromium` (6 passed, 3 live tests ignored), `browser-firefox` (5), `browser-safari` (2) and `browser-edge`: passed.
- `cargo clippy --all-targets -- -D warnings` for the desktop host: no warnings.
- `npm run tauri -w @bookmarktivity/desktop -- build --bundles app,dmg --config '{"bundle":{"macOS":{"signingIdentity":"-"}}}'`: built the Apple Silicon app and DMG.
- `codesign --verify --deep --strict` passed for the app inside the DMG. The app version is `0.5.7` and its executable is arm64.
- `hdiutil verify` passed for the DMG.
- `npm run tauri -w @bookmarktivity/desktop -- build --runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis`, with the rustup toolchain and `~/.cargo/bin` first on `PATH`: built `Bookmarktivity_0.5.7_x64-setup.exe`.
- `node scripts/package-windows-installer.mjs 0.5.7` checked the setup program and packed the ZIP; `unzip -t` found no errors.
- `node scripts/stage-release.mjs 0.5.7` staged both bundles and wrote their hashes; `shasum -a 256 -c ../SHA256SUMS.txt` verified the staged files and the copies downloaded from the release.

## Not verified

- Undo, Redo and Copy To or Move To to the top level of Local by hand in the packaged app (covered by automated tests only).
- On Windows: running the setup program and the installed app, SmartScreen behaviour for the unsigned setup program, the WebView2 runtime requirement, Undo and Redo, Move To, Copy To and their shortcuts, and Control+0 to Control+9 (Control+0 may reset the zoom). Upgrading over an earlier installed version, and removing a 0.5.6 portable copy.
- From 0.5.3, still open: VoiceOver with the folder picker and clash dialog.
- From 0.5.1, still open: VoiceOver announcement of selections; on Windows, Control+L and opening many bookmarks.
- From 0.5.0, still open: local folders over a release-candidate period, restoring a backup by hand on macOS and Windows, and downgrading and upgrading again.
- Encrypted-store decryption on Windows and Linux, and Firefox and Safari reads against real browser data.

## Before publishing

A public macOS release needs Developer ID signing and notarization. A public Windows release needs a trusted Authenticode signature on the executable and installer, and platform testing.
