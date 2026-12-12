# Bookmarktivity 0.5.1 build record

Prepared on 12 December 2026 (Australia/Melbourne) from release source tagged `v0.5.1` (commit `253591d`), which contains the package version updates. This build record was committed after the tag. It does not change the application source.

## Artifacts

| Asset | Target | Status |
| --- | --- | --- |
| `artifacts/Bookmarktivity-v0.5.1-macos-arm64.dmg` | Apple Silicon macOS | Built locally; app ad-hoc signed; DMG checksum verified; not notarized |
| `artifacts/Bookmarktivity-v0.5.1-windows-x64-setup.exe` | Windows x64 | Cross-built with `cargo-xwin` and NSIS; valid PE/NSIS structure; unsigned; installation not tested |

The staged assets' SHA-256 hashes are in `SHA256SUMS.txt`. The installer binaries in `artifacts/` are ignored by Git and are uploaded separately to the GitHub release.

## Checks performed

- `npm install --package-lock-only --ignore-scripts` and `cargo update -w --offline` for each Rust package: versions resolve to `0.5.1`; lockfile diffs changed only version numbers.
- `npm test`: 48 core tests passed (three opt-in live tests skipped) and 50 desktop UI tests passed, including result and sidebar multi-selection, Copy URLs and Open all, Show in sidebar, and found-of-total folder counts.
- `npm run typecheck`: passed.
- `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`: 20 desktop tests passed.
- `cargo test` for `browser-chromium` (6 passed, 3 live tests ignored), `browser-firefox` (5), `browser-safari` (2) and `browser-edge`: passed.
- `cargo clippy --all-targets` for the desktop host: no warnings.
- `npm run tauri -w @bookmarktivity/desktop -- build --bundles app,dmg --config '{"bundle":{"macOS":{"signingIdentity":"-"}}}'`: built the Apple Silicon app and DMG.
- `codesign --verify --deep --strict` passed for the app. The app version is `0.5.1` and its executable is arm64.
- `hdiutil verify` passed for the DMG.
- `npm run tauri -w @bookmarktivity/desktop -- build --runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis`, with the rustup toolchain first on `PATH`: built the Windows x64 installer. Signing was skipped, as expected on a macOS host.
- `file` identified the installer as an NSIS PE32 setup program. `scripts/stage-release.mjs` ran the Windows installer check on it.
- `node scripts/stage-release.mjs 0.5.1` staged both bundles and wrote their hashes; `shasum -a 256 -c ../SHA256SUMS.txt` verified the staged files.

## Not verified

- The new selection features by hand in the packaged app, VoiceOver announcement of selections, and opening many bookmarks with real browsers.
- On Windows: installation, the Control+L shortcut in WebView2, and opening many bookmarks.
- From 0.5.0, still open: local folders over a release-candidate period, restoring a backup by hand on macOS and Windows, and downgrading and upgrading again.
- Encrypted-store decryption on Windows and Linux, and Firefox and Safari reads against real browser data.

## Before publishing

A public macOS release needs Developer ID signing and notarization. A public Windows release needs a trusted Authenticode signature and platform testing.
