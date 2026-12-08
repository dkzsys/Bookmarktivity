# 0012: Store app-owned local folders in SQLite

Status: Proposed

Date: 2026-12-08

Narrows [0005](0005-in-memory-bookmark-data.md) to browser data. Browser bookmarks remain in memory and derived; this decision covers only folders and bookmarks that Bookmarktivity itself owns.

## Context

Planned features let users keep bookmarks in local folders that belong to Bookmarktivity rather than to a browser profile. Users will be able to create these folders, add bookmarks by hand, copy bookmarks or whole folders from browser profiles into them (from a menu or by drag and drop), and later delete or export them in bulk. Unlike browser data, these folders exist nowhere else. They are a source of truth, so they need durable, crash-safe storage with a schema that can evolve.

The storage has to support:

- many small interactive writes (each copy or drop) as well as all-or-nothing bulk adds and deletes;
- deleting a folder together with everything inside it;
- listing every local folder with its full path, for a folder picker;
- reading a subtree for export;
- loading the whole collection into the existing in-memory search model at launch.

Options compared: a JSON snapshot file rewritten atomically on each change, an append-only JSON-lines log, SQLite, an embedded key-value store, `tauri-plugin-sql` (SQL from the webview), `tauri-plugin-store`, real folders of `.url`/`.webloc` files, and writing into a browser profile.

A prototype measured the first three on macOS with the same durability for each (every write flushed to disk, using `F_FULLFSYNC`), on synthetic trees of 1,000 to 100,000 bookmarks:

| Operation | JSON snapshot | JSON-lines log | SQLite (WAL) |
|---|---|---|---|
| Add one bookmark, 10,000 present | 23 ms | 3 ms | 3 ms |
| Add one bookmark, 100,000 present | 117 ms | 4 ms | 6 ms |
| Load everything, 10,000 bookmarks | 3 ms | 7 ms | 4 ms |
| Load everything, 100,000 bookmarks | 34 ms | 80 ms | 25 ms |

A JSON snapshot's write cost grows with the collection because every change rewrites the whole file. A log's load cost grows with its history and it needs compaction. In a test that killed a writing process at random moments, a JSON file written in place was left unreadable in about half of 40 trials, while atomic JSON, the log and SQLite always reopened cleanly.

## Decision

Store local folders and their bookmarks in one SQLite database, `local-bookmarks.sqlite`, in the app data directory. Access it only from the Rust host through `rusqlite`, behind narrow Tauri commands such as read, create folder, rename, add (bulk), delete (bulk) and move. The webview never receives SQL or file paths.

- Use WAL journaling, foreign keys and `ON DELETE CASCADE` for folder deletes. Run each command in one transaction, so a bulk add or delete applies completely or not at all.
- Version the schema with `PRAGMA user_version`. Apply forward-only migrations in a transaction at startup.
- Include from the first schema the fields that planned features need: a stable ID per item, position, dates, the browser and profile a copied bookmark came from, and a soft-delete marker for undo.
- Back up the database on the first launch of each day with `VACUUM INTO`, keeping the last seven copies.
- If the database cannot be opened, report the local folders as failed, as a browser profile read failure is reported. Never recreate or overwrite the file silently.
- At launch and after each change, load local folders into the in-memory search model as one more source with its own source identity, so search, scope and provenance rules apply unchanged.

SQLite is already compiled into the app through the Firefox reader's `rusqlite` dependency, so this adds no new native library.

## Consequences

- Browser data stays read-only and derived; [0005](0005-in-memory-bookmark-data.md) still applies to it. Bookmarktivity now also holds user data that exists nowhere else, so backups, migrations and corruption handling are required, not optional.
- Interactive writes cost a few milliseconds regardless of collection size, and bulk operations are atomic.
- The data file is not human-readable. Export (to Netscape HTML, JSON and other formats) is the readable copy, and the daily backups are the recovery path.
- Removing the app does not remove the data file. Uninstall and data-location documentation must say where it lives.
- Rejected options: JSON-lines and key-value stores would need the same features built by hand; `tauri-plugin-sql` would expose SQL to the webview; real files on disk lose ordering, dates and provenance; writing into browser profiles breaks the read-only rule.

## Validation

- Prototype benchmarks and kill-during-write tests on macOS (Apple Silicon), as summarized above.
- Still needed before acceptance: backup and restore on macOS and Windows, and a downgrade check confirming that an older app version leaves the database untouched.
