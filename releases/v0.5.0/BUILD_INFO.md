# Bookmarktivity 0.5.0 build record

Prepared on 9 December 2026 (Australia/Melbourne) from release source tagged `v0.5.0` (commit `dc4ea90`), which contains the package version updates. This build record was committed after the tag. It does not change the application source.

## Artifacts

| Asset | Target | Status |
| --- | --- | --- |
| `artifacts/Bookmarktivity-v0.5.0-macos-arm64.dmg` | Apple Silicon macOS | Built locally; app ad-hoc signed; DMG checksum verified; not notarized |
| `artifacts/Bookmarktivity-v0.5.0-windows-x64-setup.exe` | Windows x64 | Cross-built with `cargo-xwin` and NSIS; valid PE/NSIS structure; unsigned; installation not tested |

The staged assets' SHA-256 hashes are in `SHA256SUMS.txt`. The installer binaries in `artifacts/` are ignored by Git and are uploaded separately to the GitHub release.

## Checks performed

- `npm install --package-lock-only --ignore-scripts`: npm workspaces resolve to `0.5.0`. Lockfile diffs changed only version numbers, as did the Cargo lockfiles after `cargo update -w`.
- `npm test`: 23 core tests passed (three opt-in live tests skipped) and 25 desktop UI tests passed, including the local folder flows (create, add, search, rename, delete, errors, failed store).
- `npm run typecheck`: passed.
- `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`: 20 desktop tests passed. They include the local folder store: schema creation and reopen, ordering and spaced positions, editing and validation, soft delete, damaged, truncated and newer-schema files left unchanged, and daily backup rotation with a backup reopened intact.
- `cargo test` for `browser-chromium` (6 passed, 3 live tests ignored), `browser-firefox` (5) and `browser-safari` (2): passed.
- `cargo clippy --all-targets` for the desktop host: no warnings.
- `npm run tauri -w @bookmarktivity/desktop -- build --bundles app,dmg --config '{"bundle":{"macOS":{"signingIdentity":"-"}}}'`: built the Apple Silicon app and DMG.
- `codesign --verify --deep --strict` passed for the app. The app version is `0.5.0` and its executable is arm64.
- `hdiutil verify` passed for the DMG.
- `npm run tauri -w @bookmarktivity/desktop -- build --runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis`: built the Windows x64 installer, which compiles the SQLite local folder store for Windows. Signing was skipped, as expected on a macOS host.
- `file` identified the installer as an NSIS PE32 setup program. `scripts/stage-release.mjs` ran the Windows installer check on it.
- `node scripts/stage-release.mjs 0.5.0` staged both bundles and wrote their hashes; `shasum -a 256 -c ../SHA256SUMS.txt` verified the staged files.

## Not verified

- Local folders in the packaged app: manual use over a release-candidate period, restoring a backup by hand on macOS and Windows, and downgrading to 0.4.9 and upgrading again. Version 0.4.9 has no code that opens the local folders database.
- Encrypted-store decryption on Windows and Linux.
- Firefox and Safari reads against real browser data.
- Installation and behavior on Windows.

## Before publishing

A public macOS release needs Developer ID signing and notarization. A public Windows release needs a trusted Authenticode signature and platform testing.
