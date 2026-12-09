# Architecture outline

This describes the first implemented architecture. The selected technology direction is in [TECHNOLOGY.MD](../TECHNOLOGY.MD) and [decision 0006](decisions/0006-desktop-technology-stack.md).

## Boundaries

```text
React/TypeScript UI (Tauri webview)
    | queries, focus, profile selection, review
    +--> TypeScript core and in-memory search worker
    |        browser-neutral records with source identity
    |
    +--> Narrow Tauri commands (Rust desktop host)
             |
             +-- Local folder store (SQLite, local-bookmarks.sqlite, daily backups)
             +-- Rust Edge, Chrome, and Brave adapters
             |       +-- Shared Chromium bookmark reader
             +-- Rust Firefox adapter (places.sqlite)
             +-- Rust Safari adapter (Bookmarks.plist)
             +-- Shared browser-neutral adapter model
```

`apps/desktop/` owns the React and TypeScript experience, Tauri host, platform packaging, Settings, and platform-specific URL opening and clipboard integration. `packages/core/` owns browser-neutral TypeScript models, query interpretation, filtering, sorting, and productivity behavior. `packages/browser-edge/`, `packages/browser-chrome/`, and `packages/browser-brave/` own browser-specific profile discovery. `packages/browser-chromium/` owns shared read-only Chromium bookmark parsing. `packages/browser-firefox/` owns Firefox profile discovery and its read-only bookmark database reader, and `packages/browser-safari/` owns Safari's bookmark property list. `packages/browser-model/` owns the browser-neutral records and identity keys every adapter returns. The desktop host's `local_store` module owns local folders: the only bookmark data Bookmarktivity stores, returned in the same browser-neutral records under the **Local** source. The host passes browser-neutral records across the Rust-to-TypeScript boundary with browser and profile identity intact. Search work runs outside the UI thread.

## Profile model

The user enables individual local browser profiles. A source key includes browser ID, canonical user-data directory, and profile folder, so same-named folders in different browsers or directories cannot collide. A combined workspace may query multiple enabled profiles, but each bookmark retains its source identity. Disabling a profile removes it from the workspace without changing that browser profile. Existing Edge selections keyed only by folder name are migrated when that profile is discovered.

Search and folder filtering must operate on records from enabled profiles only. A bookmark's source identity and folder path remain attached to every search result, including when results are narrowed in stages. Browser adapters should expose available bookmark metadata without inventing dates or activity history that the source does not provide.

On launch, browser adapters read enabled profiles into a browser-neutral model. Core builds the bookmark tree and search data in memory. Bookmarktivity initially stores profile selections and app preferences, but no persistent duplicate of bookmark contents. A manual re-read can target all enabled sources, one source's enabled profiles, or one enabled profile; it rebuilds only the targeted in-memory data and then reapplies the current view. Disabled profiles are never read. Reconsider a rebuildable cache of browser data only if benchmarks in the chosen runtime show that launch or refresh performance falls short of expectations. See [decision 0005](decisions/0005-in-memory-bookmark-data.md).

## Local folders

Local folders are owned by Bookmarktivity and exist nowhere else, so unlike browser data they are stored, in one SQLite database in the app data directory, accessed only by the Rust host ([decision 0012](decisions/0012-local-folders-in-sqlite.md)). The store opens on the first local command, takes the day's backup, and returns every live local folder and bookmark as one more `ProfileData` with source `bookmarktivity` / `local`. Item IDs are node keys (`["local","local",uid]`), so they cannot collide with browser IDs, and the host rejects any non-local ID before a write. Each write command runs in one transaction and returns the changed item and the refreshed local collection; the UI replaces only the local source. A database that is damaged or from a newer schema is reported as a failed source and left unchanged.

The desktop UI owns search-focus and result-focus shortcuts, double-Escape reset, and folder expansion state, including collapse-all and expand-all for the navigation tree. Those controls do not change scope or the result tree. Core determines the eligible result set: a standalone folder-name match admits the matched folder's descendants for browsing, while enabled-profile and folder-scope restrictions still apply; result refinement narrows that set. The desktop UI arranges eligible records as a tree. Folder-name matching uses a folder's own name or a bookmark's immediate containing folder name, while the full path remains attached for display. See [decision 0003](decisions/0003-keyboard-search-and-tree-navigation.md) and [decision 0004](decisions/0004-manual-reread-and-folder-name-search.md).

Profile discovery accounts for operating-system differences and a configured user-data directory per browser. The active profile path can be checked at `edge://version`, `chrome://version`, or `brave://version`. The reader handles both `Bookmarks` and `AccountBookmarks` JSON within a selected profile and keeps their node IDs distinct. Encrypted stores are decrypted with the browser's operating-system key and preferred over clear text, as in [ADR 0011](decisions/0011-encrypted-chromium-bookmark-stores.md). If decryption fails, the reader shows the clear-text snapshot with a visible warning that it may be stale. An encrypted-only store that cannot be decrypted fails the profile read to avoid a partial collection.

Firefox profiles come from `profiles.ini` (relative or absolute paths), or from a scan of the chosen directory when that file is absent. The reader builds an in-memory image of `places.sqlite` plus its committed write-ahead-log frames, so bookmarks saved in a running Firefox are included and nothing is created in, or copied out of, the profile. Tags, separators, and saved history queries are not bookmarks and are omitted. Safari has one `Bookmarks.plist` per user, exposed as a single profile; the Reading List and History placeholder are omitted. See [decision 0010](decisions/0010-firefox-and-safari-sources.md).

## First integration boundary

The first technical slice discovers Edge, Chrome, and Brave profiles, lets the user choose among them, and reads bookmark data into a browser-neutral representation. A manual re-read requests fresh data from enabled profiles through the browser adapter, then reapplies core search and scope without changing provenance. Read failures appear by profile and remove that profile's previously loaded records. The browser preview uses synthetic records only. Writing changes back to any browser requires a separate decision covering concurrency, backup, recovery, and compatibility.

## Verification approach

Use synthetic fixtures for parser and model tests. Once the app is scaffolded, add platform-specific discovery tests and end-to-end tests of profile selection and provenance. Test the release platforms' webviews and keyboard behavior. Do not depend on a developer's real Edge profile in automated tests.
