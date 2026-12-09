# Technology direction

Bookmarktivity uses **Tauri 2, React, TypeScript, Vite, and a small Rust native layer**. The first implementation is scaffolded. See [decision 0006](docs/decisions/0006-desktop-technology-stack.md) for the rationale and trade-offs.

## Responsibilities

| Area | Technology | Responsibility |
| --- | --- | --- |
| Desktop host | Tauri 2 and Rust | Window and operating-system integration; expose narrow commands to the UI. |
| Desktop UI | React, TypeScript, and Vite | Search controls, Settings, keyboard and focus behavior, folder trees, result rendering, and packaging assets. |
| Browser-neutral core | TypeScript in `packages/core/` | Bookmark and folder models, query parsing, filtering, scope rules, ranking, and sorting. |
| Browser adapters | Rust in `packages/browser-edge/`, `packages/browser-chrome/`, and `packages/browser-brave/` | Discover candidate profiles for each browser. |
| Shared Chromium reader | Rust in `packages/browser-chromium/` | Parse selected profiles' local and account bookmark JSON into browser-neutral records. |
| Firefox adapter | Rust in `packages/browser-firefox/` | Discover profiles from `profiles.ini` and read bookmarks from an in-memory image of `places.sqlite`. |
| Safari adapter | Rust in `packages/browser-safari/` | Read the user's `Bookmarks.plist` as a single profile. |
| Shared adapter model | Rust in `packages/browser-model/` | Browser-neutral profile, folder, and bookmark records, identity keys, and data-directory resolution. |
| Search execution | In-memory TypeScript worker | Build derived search data from enabled profiles and run potentially expensive search work without blocking keyboard interaction. |
| Persistence | Small local preferences store | Save enabled profile references and app preferences, written atomically. Do not persist a duplicate of browser bookmark data. |
| Local folders | SQLite (`rusqlite`, bundled) in the Rust host, `apps/desktop/src-tauri/src/local_store.rs` | Store folders and bookmarks that Bookmarktivity owns in `local-bookmarks.sqlite` in the app data directory: WAL, full sync, foreign keys, forward-only migrations on `user_version`, soft delete, spaced sibling positions, and a daily `VACUUM INTO` backup kept for seven days. Exposed only through narrow `local_*` commands; the webview never receives SQL or file paths ([decision 0012](docs/decisions/0012-local-folders-in-sqlite.md)). |

The Rust adapter returns browser-neutral records through the desktop host. Every record carries browser and profile identity. The TypeScript core receives only enabled-profile data; disabling a profile removes its derived records. A manual re-read replaces only the targeted profile data and reports each failed profile separately. The UI retains the current query and scope when it refreshes results.

## Performance approach

- Start with an in-memory index and measure launch, targeted re-read, query latency, memory use, and rendering with large synthetic collections on the platforms chosen for the first release.
- Parse field prefixes, phrases, and Boolean operators explicitly. Apply fuzzy scoring to eligible results for relevance; a fuzzy-search library must not define the query language or folder-scope rules.
- Run search and regular-expression mode outside the UI thread. Allow expensive regex work to be cancelled or stopped so an expression cannot freeze navigation.
- Render only visible result rows for large collections while preserving keyboard navigation, selection, and accessible tree behavior.
- Consider a rebuildable local cache or moving a measured bottleneck to Rust only after benchmarks show the need. Neither is part of the initial storage design.

## Integration and privacy

- Keep native file access behind narrow, read-only browser adapters. Do not expose broad filesystem access to the web UI.
- Local folders are the only data Bookmarktivity writes besides preferences. Never recreate, overwrite, or silently repair a local database that fails to open; refuse a schema newer than the app understands; run each change in one transaction.
- Discover platform-specific profile locations and allow a configured user-data directory per browser; do not assume one fixed path. The active profile path is visible at each browser's `://version` page.
- Identify enabled profiles by browser, canonical user-data directory, and profile folder. Read `Bookmarks` and `AccountBookmarks` when present. Prefer a decrypted encrypted store (OS key access is read-only; see ADR 0011). When decryption fails, fall back to clear text with a staleness warning, or fail the profile read if a store exists only in encrypted form, rather than returning partial results.
- Read Firefox bookmarks without opening `places.sqlite` through SQLite in place: load the file and its write-ahead log into memory, apply committed log frames there, and query the image. Do not copy the database to disk; it also contains browsing history. See [decision 0010](docs/decisions/0010-firefox-and-safari-sources.md).
- Read only profiles the user enabled. Do not persist or log bookmark contents unnecessarily; use synthetic or sanitized fixtures for tests.
- Open bookmark URLs in the system default browser. A preferred-browser action remains a separate product decision.
- Do not write to browser profile files until an editing, concurrency, backup, and recovery design is recorded and tested.

## Verification and open choices

Core unit tests use synthetic trees and queries. Adapter tests use synthetic Chromium profile directories, synthetic Firefox databases (including one held open in write-ahead-log mode), and synthetic Safari property lists. Desktop integration tests for profile selection, provenance, refresh failures, search, and keyboard focus are still needed. Test the chosen release platforms because Tauri uses different system webviews on Windows, macOS, and Linux. Working local commands are listed in the README.

First-release operating systems, fuzzy ranking, performance targets, and packaging details remain open. The first query grammar and browser preview behavior are recorded in decision 0007. The initial preferences store is a small local JSON file. Electron is the fallback if cross-platform webview differences or native integration costs prove material in a working prototype.

## References

- [Tauri 2 process model](https://v2.tauri.app/concept/process-model/)
- [Tauri commands](https://v2.tauri.app/develop/calling-rust/)
- [Microsoft Edge user-data directory policy](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-policies/userdatadir)
- [Chromium user-data directory guide](https://chromium.googlesource.com/chromium/src/+/HEAD/docs/user_data_dir.md)
- [Chromium bookmark storage filenames](https://github.com/chromium/chromium/blob/main/components/bookmarks/common/bookmark_constants.cc)
- [Brave profile directory examples](https://github.com/brave/brave-browser/wiki/Brave-Country-Id)
- [Electron process model](https://www.electronjs.org/docs/latest/tutorial/process-model)
