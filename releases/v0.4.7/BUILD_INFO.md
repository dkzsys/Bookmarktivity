# Bookmarktivity 0.4.7 build record

Prepared on 30 November 2026 (Australia/Melbourne) from release source tagged `v0.4.7` (commit `536f0a6`), which contains the package version updates. This build record was committed after the tag. It does not change the application source.

## Artifacts

| Asset | Target | Status |
| --- | --- | --- |
| `artifacts/Bookmarktivity-v0.4.7-macos-arm64.dmg` | Apple Silicon macOS | Built locally; app ad-hoc signed; DMG checksum verified; not notarized |
| `artifacts/Bookmarktivity-v0.4.7-windows-x64-setup.exe` | Windows x64 | Cross-built with `cargo-xwin` and NSIS; valid PE/NSIS structure; unsigned; installation not tested |

The staged assets' SHA-256 hashes are in `SHA256SUMS.txt`. The installer binaries in `artifacts/` are ignored by Git and are uploaded separately to the GitHub release.

## Checks performed

- `npm install --package-lock-only --ignore-scripts`: npm workspaces resolve to `0.4.7`. Lockfile diffs changed only version numbers.
- `npm test`: 21 core tests passed (three opt-in live tests skipped).
- `npm run typecheck`: passed.
- `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml`: passed.
- `cargo test --manifest-path packages/browser-chromium/Cargo.toml`: six synthetic adapter tests passed (three live tests ignored by default).
- `cargo test --manifest-path packages/browser-firefox/Cargo.toml`: five synthetic adapter tests passed.
- `cargo test --manifest-path packages/browser-safari/Cargo.toml`: two synthetic adapter tests passed.
- `cargo clippy --target x86_64-pc-windows-msvc --tests` on `browser-chromium`: passed with no warnings.
- `npm run tauri -w @bookmarktivity/desktop -- build --bundles app,dmg --config '{"bundle":{"macOS":{"signingIdentity":"-"}}}'`: built the Apple Silicon app and DMG.
- `codesign --verify --deep --strict` passed for the app. The app version is `0.4.7` and its executable is arm64.
- `hdiutil verify` passed for the DMG.
- `npm run tauri -w @bookmarktivity/desktop -- build --runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis`: built the Windows x64 installer with the rustup compiler, Homebrew LLVM, NSIS, and `cargo-xwin`. Signing was skipped, as expected on a macOS host.
- `file` identified the installer as an NSIS PE32 setup program. `scripts/stage-release.mjs` ran the Windows installer check on it.
- `node scripts/stage-release.mjs 0.4.7` staged both bundles and wrote their hashes; `shasum -a 256 -c ../SHA256SUMS.txt` verified the staged files.
- The draft GitHub release's asset digests matched `SHA256SUMS.txt` before it was published.

## Not verified

- The packaged 0.4.7 app was not launched before release, including its Keychain prompt and the new context menu.
- Encrypted-store decryption on Windows and Linux.
- Firefox and Safari reads against real browser data.
- Installation and behavior on Windows.

## Before publishing

A public macOS release needs Developer ID signing and notarization. A public Windows release needs a trusted Authenticode signature and platform testing.
