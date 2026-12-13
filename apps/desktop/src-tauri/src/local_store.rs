//! App-owned local folders and bookmarks, stored in SQLite (see ADR 0012).
//!
//! Unlike browser data, this is the only copy of the user's data, so the store never recreates or
//! overwrites a database it cannot open, refuses a schema newer than it understands, and keeps
//! daily backups.

use browser_model::{node_key, Bookmark, Folder, Origin, ProfileData, Source};
use rusqlite::{params, Connection, OpenFlags, OptionalExtension, Transaction};
use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

pub const BROWSER_ID: &str = "bookmarktivity";
pub const PROFILE_ID: &str = "local";
pub const PROFILE_NAME: &str = "Local";
pub const FILE_NAME: &str = "local-bookmarks.sqlite";
pub const BACKUP_DIR: &str = "backups";
pub const BACKUPS_KEPT: usize = 7;
/// Space between sibling positions. New items take a position past the last sibling; a later
/// move between two siblings can take the midpoint, so reordering rewrites only the moved row.
pub const POSITION_GAP: i64 = 1 << 16;
const STORE: &str = "local";

/// Forward-only migrations; entry `n` upgrades `user_version` from `n` to `n + 1`.
const MIGRATIONS: &[&str] = &[r#"
CREATE TABLE nodes (
  id                  INTEGER PRIMARY KEY,
  uid                 TEXT NOT NULL UNIQUE,
  parent_id           INTEGER REFERENCES nodes(id) ON DELETE CASCADE,
  kind                TEXT NOT NULL CHECK (kind IN ('folder', 'bookmark')),
  name                TEXT NOT NULL,
  url                 TEXT,
  position            INTEGER NOT NULL,
  date_added          INTEGER NOT NULL,
  date_modified       INTEGER,
  origin_browser      TEXT,
  origin_profile      TEXT,
  origin_profile_name TEXT,
  origin_id           TEXT,
  deleted_at          INTEGER,
  CHECK ((kind = 'bookmark') = (url IS NOT NULL))
);
CREATE INDEX nodes_parent ON nodes(parent_id, position);
CREATE INDEX nodes_url ON nodes(url);
"#];

pub const SCHEMA_VERSION: i64 = MIGRATIONS.len() as i64;

pub struct LocalStore {
    conn: Connection,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn source() -> Source {
    Source {
        browser_id: BROWSER_ID.into(),
        profile_id: PROFILE_ID.into(),
        profile_name: PROFILE_NAME.into(),
    }
}

/// The ID the interface sees for a stored node.
pub fn item_id(uid: &str) -> String {
    node_key(PROFILE_ID, STORE, uid)
}

/// The stored node behind an interface ID; anything else is rejected.
fn uid_of(id: &str) -> Result<String, String> {
    match serde_json::from_str::<(String, String, String)>(id) {
        Ok((profile, store, uid)) if profile == PROFILE_ID && store == STORE => Ok(uid),
        _ => Err("This item is not in your local folders.".into()),
    }
}

fn clean_name(name: &str) -> String {
    name.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn folder_name(name: &str) -> Result<String, String> {
    let name = clean_name(name);
    if name.is_empty() {
        return Err("Enter a folder name.".into());
    }
    Ok(name)
}

/// Accepts any absolute URL with a scheme, as browsers do; only HTTP(S) can be opened later.
fn bookmark_url(url: &str) -> Result<String, String> {
    let url = url.trim();
    let scheme_end = url.find(':').unwrap_or(0);
    let scheme_ok = scheme_end > 0
        && url[..scheme_end].starts_with(|c: char| c.is_ascii_alphabetic())
        && url[..scheme_end]
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'));
    if !scheme_ok || url[scheme_end + 1..].trim_start_matches('/').is_empty() {
        return Err("Enter a full address, such as https://example.com.".into());
    }
    if url.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("A web address cannot contain spaces.".into());
    }
    Ok(url.to_string())
}

impl LocalStore {
    /// Opens the database, creating it only when no file exists, and brings its schema up to
    /// date. A file that is damaged, not a database, or from a newer version is an error and is
    /// left exactly as it was.
    pub fn open(path: &Path) -> Result<Self, String> {
        let describe = |error: rusqlite::Error| {
            format!(
                "Your local folders could not be opened ({error}). The file was left unchanged at {}.",
                path.display()
            )
        };
        let exists = path.exists();
        if !exists {
            if let Some(dir) = path.parent() {
                fs::create_dir_all(dir).map_err(|e| e.to_string())?;
            }
        }
        let flags = if exists {
            OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX
        } else {
            OpenFlags::SQLITE_OPEN_READ_WRITE
                | OpenFlags::SQLITE_OPEN_CREATE
                | OpenFlags::SQLITE_OPEN_NO_MUTEX
        };
        let conn = Connection::open_with_flags(path, flags).map_err(describe)?;
        // Read-only checks first: nothing is written to a file that fails them.
        let version: i64 = conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .map_err(describe)?;
        if version > SCHEMA_VERSION {
            return Err(format!(
                "Your local folders were saved by a newer version of Bookmarktivity. Update the app to use them; the file was left unchanged at {}.",
                path.display()
            ));
        }
        let check: String = conn
            .query_row("PRAGMA quick_check", [], |row| row.get(0))
            .map_err(describe)?;
        if check != "ok" {
            return Err(format!(
                "Your local folders file is damaged ({check}). It was left unchanged at {}; restore a backup from the {BACKUP_DIR} folder beside it.",
                path.display()
            ));
        }
        conn.busy_timeout(std::time::Duration::from_secs(5))
            .map_err(describe)?;
        conn.pragma_update(None, "foreign_keys", true)
            .map_err(describe)?;
        let mode: String = conn
            .query_row("PRAGMA journal_mode = WAL", [], |row| row.get(0))
            .map_err(describe)?;
        if !mode.eq_ignore_ascii_case("wal") {
            return Err(format!(
                "Cannot use write-ahead logging for {}.",
                path.display()
            ));
        }
        conn.pragma_update(None, "synchronous", "FULL")
            .map_err(describe)?;
        #[cfg(target_os = "macos")]
        conn.pragma_update(None, "fullfsync", true)
            .map_err(describe)?;
        let mut store = LocalStore { conn };
        store.migrate(version).map_err(describe)?;
        Ok(store)
    }

    fn migrate(&mut self, from: i64) -> rusqlite::Result<()> {
        for (index, step) in MIGRATIONS.iter().enumerate().skip(from as usize) {
            let tx = self.conn.transaction()?;
            tx.execute_batch(step)?;
            tx.pragma_update(None, "user_version", index as i64 + 1)?;
            tx.commit()?;
        }
        Ok(())
    }

    /// Every live folder and bookmark, each sibling group in its stored order.
    pub fn read(&self) -> Result<ProfileData, String> {
        let mut statement = self
            .conn
            .prepare(
                "WITH RECURSIVE live(id) AS (
                   SELECT id FROM nodes WHERE parent_id IS NULL AND deleted_at IS NULL
                   UNION ALL
                   SELECT n.id FROM nodes n JOIN live ON n.parent_id = live.id
                   WHERE n.deleted_at IS NULL)
                 SELECT n.uid, p.uid, n.kind, n.name, n.url, n.date_added, n.date_modified,
                        n.origin_browser, n.origin_profile, n.origin_profile_name, n.origin_id
                 FROM nodes n JOIN live ON live.id = n.id LEFT JOIN nodes p ON p.id = n.parent_id
                 ORDER BY n.parent_id, n.position, n.id",
            )
            .map_err(|e| e.to_string())?;
        let mut rows = statement.query([]).map_err(|e| e.to_string())?;
        let mut data = ProfileData::default();
        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            let uid: String = row.get(0).map_err(|e| e.to_string())?;
            let parent: Option<String> = row.get(1).map_err(|e| e.to_string())?;
            let kind: String = row.get(2).map_err(|e| e.to_string())?;
            let name: String = row.get(3).map_err(|e| e.to_string())?;
            let url: Option<String> = row.get(4).map_err(|e| e.to_string())?;
            let date_added: i64 = row.get(5).map_err(|e| e.to_string())?;
            let date_modified: Option<i64> = row.get(6).map_err(|e| e.to_string())?;
            let origin_browser: Option<String> = row.get(7).map_err(|e| e.to_string())?;
            let origin = match origin_browser {
                Some(browser_id) => Some(Origin {
                    browser_id,
                    profile_id: row
                        .get::<_, Option<String>>(8)
                        .map_err(|e| e.to_string())?
                        .unwrap_or_default(),
                    profile_name: row
                        .get::<_, Option<String>>(9)
                        .map_err(|e| e.to_string())?
                        .unwrap_or_default(),
                    id: row
                        .get::<_, Option<String>>(10)
                        .map_err(|e| e.to_string())?
                        .unwrap_or_default(),
                }),
                None => None,
            };
            let id = item_id(&uid);
            let parent_id = parent.as_deref().map(item_id);
            match (kind.as_str(), url) {
                ("bookmark", Some(url)) => data.bookmarks.push(Bookmark {
                    kind: "bookmark",
                    id,
                    parent_id,
                    name,
                    url,
                    source: source(),
                    date_added: Some(date_added),
                    date_modified,
                    origin,
                }),
                _ => data.folders.push(Folder {
                    kind: "folder",
                    id,
                    parent_id,
                    name,
                    source: source(),
                    date_added: Some(date_added),
                    date_modified,
                    origin,
                }),
            }
        }
        Ok(data)
    }

    /// Creates a folder at the end of `parent` (or at the top level) and returns its ID.
    pub fn create_folder(&mut self, parent: Option<&str>, name: &str) -> Result<String, String> {
        let name = folder_name(name)?;
        self.write(|tx| {
            let parent_id = match parent {
                Some(parent) => Some(live_folder(tx, parent)?),
                None => None,
            };
            insert(tx, parent_id, "folder", &name, None, None).map(|(_, id)| id)
        })
    }

    /// Adds a bookmark at the end of a folder and returns its ID. An empty name uses the URL.
    pub fn add_bookmark(&mut self, parent: &str, name: &str, url: &str) -> Result<String, String> {
        let url = bookmark_url(url)?;
        let name = match clean_name(name) {
            name if name.is_empty() => url.clone(),
            name => name,
        };
        self.write(|tx| {
            let parent_id = live_folder(tx, parent)?;
            insert(tx, Some(parent_id), "bookmark", &name, Some(&url), None).map(|(_, id)| id)
        })
    }

    /// Renames a folder or bookmark.
    pub fn rename(&mut self, id: &str, name: &str) -> Result<(), String> {
        self.write(|tx| {
            let (row, kind) = live_node(tx, id)?;
            let name = if kind == "folder" {
                folder_name(name)?
            } else {
                clean_name(name)
            };
            update(tx, row, &name, None)
        })
    }

    /// Changes a bookmark's name and URL.
    pub fn update_bookmark(&mut self, id: &str, name: &str, url: &str) -> Result<(), String> {
        let url = bookmark_url(url)?;
        let name = match clean_name(name) {
            name if name.is_empty() => url.clone(),
            name => name,
        };
        self.write(|tx| {
            let (row, kind) = live_node(tx, id)?;
            if kind != "bookmark" {
                return Err("Only bookmarks have a web address.".into());
            }
            update(tx, row, &name, Some(&url))
        })
    }

    /// Soft-deletes a folder (with everything inside it) or a bookmark. The rows stay on disk so
    /// a later release can offer undo and a Trash.
    pub fn delete(&mut self, id: &str) -> Result<(), String> {
        self.write(|tx| {
            let (row, _) = live_node(tx, id)?;
            tx.execute(
                "UPDATE nodes SET deleted_at = ?1 WHERE id = ?2",
                params![now_ms(), row],
            )
            .map_err(|e| e.to_string())?;
            Ok(())
        })
    }

    fn write<T>(
        &mut self,
        work: impl FnOnce(&Transaction) -> Result<T, String>,
    ) -> Result<T, String> {
        let tx = self.conn.transaction().map_err(|e| e.to_string())?;
        let value = work(&tx)?;
        tx.commit().map_err(|e| e.to_string())?;
        Ok(value)
    }

    /// Writes today's backup into `dir` unless one exists, then keeps only the newest
    /// [`BACKUPS_KEPT`]. An empty store is not backed up. Returns the new backup, if any.
    pub fn backup_daily(&self, dir: &Path) -> Result<Option<PathBuf>, String> {
        let today: String = self
            .conn
            .query_row("SELECT date('now', 'localtime')", [], |row| row.get(0))
            .map_err(|e| e.to_string())?;
        self.backup_for_day(dir, &today, BACKUPS_KEPT)
    }

    fn backup_for_day(
        &self,
        dir: &Path,
        day: &str,
        keep: usize,
    ) -> Result<Option<PathBuf>, String> {
        let target = dir.join(format!("local-{day}.sqlite"));
        if target.exists() {
            return Ok(None);
        }
        let empty: bool = self
            .conn
            .query_row("SELECT NOT EXISTS (SELECT 1 FROM nodes)", [], |row| {
                row.get(0)
            })
            .map_err(|e| e.to_string())?;
        if empty {
            return Ok(None);
        }
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        // Write beside the target and rename, so a crash never leaves a partial backup under a
        // name that looks complete.
        let temp = dir.join(format!("local-{day}.sqlite.tmp"));
        let _ = fs::remove_file(&temp);
        self.conn
            .execute("VACUUM INTO ?1", [temp.to_string_lossy()])
            .map_err(|e| format!("Cannot back up your local folders: {e}"))?;
        fs::rename(&temp, &target).map_err(|e| e.to_string())?;
        prune_backups(dir, keep)?;
        Ok(Some(target))
    }
}

fn is_backup_name(name: &str) -> bool {
    name.len() == "local-YYYY-MM-DD.sqlite".len()
        && name.starts_with("local-")
        && name.ends_with(".sqlite")
}

fn prune_backups(dir: &Path, keep: usize) -> Result<(), String> {
    let mut names: Vec<String> = fs::read_dir(dir)
        .map_err(|e| e.to_string())?
        .filter_map(|entry| entry.ok()?.file_name().into_string().ok())
        .filter(|name| is_backup_name(name))
        .collect();
    // ISO dates sort chronologically as text.
    names.sort();
    let excess = names.len().saturating_sub(keep);
    for name in &names[..excess] {
        fs::remove_file(dir.join(name)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// The row and kind of a node that is neither deleted nor inside a deleted folder.
fn live_node(tx: &Transaction, id: &str) -> Result<(i64, String), String> {
    let uid = uid_of(id)?;
    let found: Option<(i64, String, bool)> = tx
        .query_row(
            "WITH RECURSIVE up(id, parent_id, deleted_at) AS (
               SELECT id, parent_id, deleted_at FROM nodes WHERE uid = ?1
               UNION ALL
               SELECT n.id, n.parent_id, n.deleted_at FROM nodes n JOIN up ON n.id = up.parent_id)
             SELECT n.id, n.kind, (SELECT count(*) FROM up WHERE deleted_at IS NOT NULL) > 0
             FROM nodes n WHERE n.uid = ?1",
            [&uid],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    match found {
        Some((row, kind, false)) => Ok((row, kind)),
        _ => Err("This item no longer exists. Re-read to refresh the list.".into()),
    }
}

fn live_folder(tx: &Transaction, id: &str) -> Result<i64, String> {
    match live_node(tx, id)? {
        (row, kind) if kind == "folder" => Ok(row),
        _ => Err("Bookmarks can only be added to a folder.".into()),
    }
}

fn insert(
    tx: &Transaction,
    parent_id: Option<i64>,
    kind: &str,
    name: &str,
    url: Option<&str>,
    origin: Option<&Origin>,
) -> Result<(i64, String), String> {
    tx.prepare_cached(
        "INSERT INTO nodes (uid, parent_id, kind, name, url, position, date_added,
                            origin_browser, origin_profile, origin_profile_name, origin_id)
         VALUES (lower(hex(randomblob(16))), ?1, ?2, ?3, ?4,
                 (SELECT coalesce(max(position) + ?6, 0) FROM nodes WHERE parent_id IS ?1), ?5,
                 ?7, ?8, ?9, ?10)
         RETURNING id, uid",
    )
    .and_then(|mut statement| {
        statement.query_row(
            params![
                parent_id,
                kind,
                name,
                url,
                now_ms(),
                POSITION_GAP,
                origin.map(|o| &o.browser_id),
                origin.map(|o| &o.profile_id),
                origin.map(|o| &o.profile_name),
                origin.map(|o| &o.id)
            ],
            |row| Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?)),
        )
    })
    .map(|(row, uid)| (row, item_id(&uid)))
    .map_err(|e| e.to_string())
}

fn update(tx: &Transaction, row: i64, name: &str, url: Option<&str>) -> Result<(), String> {
    tx.execute(
        "UPDATE nodes SET name = ?1, url = coalesce(?2, url), date_modified = ?3 WHERE id = ?4",
        params![name, url, now_ms(), row],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "bookmarktivity-local-{name}-{}-{}",
            std::process::id(),
            now_ms()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn names(data: &ProfileData) -> (Vec<&str>, Vec<&str>) {
        (
            data.folders.iter().map(|f| f.name.as_str()).collect(),
            data.bookmarks.iter().map(|b| b.name.as_str()).collect(),
        )
    }

    #[test]
    fn creates_a_new_database_with_the_current_schema() {
        let dir = temp_dir("create");
        let path = dir.join(FILE_NAME);
        let store = LocalStore::open(&path).unwrap();
        let version: i64 = store
            .conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(version, SCHEMA_VERSION);
        let data = store.read().unwrap();
        assert!(data.folders.is_empty() && data.bookmarks.is_empty());
        drop(store);
        // Reopening an up-to-date database runs no migration and keeps it usable.
        LocalStore::open(&path).unwrap();
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn folders_and_bookmarks_persist_in_order_with_local_provenance() {
        let dir = temp_dir("crud");
        let path = dir.join(FILE_NAME);
        let mut store = LocalStore::open(&path).unwrap();
        let research = store.create_folder(None, "  Research  ").unwrap();
        let rust = store.create_folder(Some(&research), "Rust").unwrap();
        store
            .add_bookmark(&rust, "The Book", "https://doc.rust-lang.org/book/")
            .unwrap();
        store.add_bookmark(&rust, "", "https://crates.io").unwrap();
        drop(store);

        let data = LocalStore::open(&path).unwrap().read().unwrap();
        assert_eq!(
            names(&data),
            (
                vec!["Research", "Rust"],
                vec!["The Book", "https://crates.io"]
            )
        );
        let folder = &data.folders[1];
        assert_eq!(folder.parent_id.as_deref(), Some(research.as_str()));
        assert_eq!(folder.source.browser_id, BROWSER_ID);
        assert_eq!(folder.source.profile_id, PROFILE_ID);
        assert!(data
            .bookmarks
            .iter()
            .all(|b| b.parent_id.as_deref() == Some(rust.as_str())));
        assert!(data.bookmarks[0].date_added.is_some());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn copied_origin_is_read_back() {
        let dir = temp_dir("origin");
        let mut store = LocalStore::open(&dir.join(FILE_NAME)).unwrap();
        let folder = store.create_folder(None, "Research").unwrap();
        let origin = Origin {
            browser_id: "chrome".into(),
            profile_id: "p1".into(),
            profile_name: "Work".into(),
            id: "42".into(),
        };
        store
            .write(|tx| {
                let parent = live_folder(tx, &folder)?;
                insert(
                    tx,
                    Some(parent),
                    "bookmark",
                    "Book",
                    Some("https://a.test"),
                    Some(&origin),
                )
            })
            .map(|(_, id)| id)
            .unwrap();
        let data = store.read().unwrap();
        assert_eq!(data.bookmarks[0].origin.as_ref(), Some(&origin));
        assert_eq!(data.folders[0].origin, None);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn siblings_are_spaced_apart_per_folder_and_positions_are_never_reused() {
        let dir = temp_dir("positions");
        let mut store = LocalStore::open(&dir.join(FILE_NAME)).unwrap();
        let first = store.create_folder(None, "First").unwrap();
        let second = store.create_folder(None, "Second").unwrap();
        let a = store.add_bookmark(&first, "A", "https://a.test").unwrap();
        store.add_bookmark(&first, "B", "https://b.test").unwrap();
        store.add_bookmark(&second, "C", "https://c.test").unwrap();
        // A soft-deleted sibling keeps its position, so a later item can't take its place.
        store.delete(&a).unwrap();
        store.add_bookmark(&first, "D", "https://d.test").unwrap();
        let positions = |parent: Option<&str>| -> Vec<i64> {
            let mut statement = store
                .conn
                .prepare(
                    "SELECT n.position FROM nodes n LEFT JOIN nodes p ON p.id = n.parent_id
                     WHERE p.uid IS ?1 ORDER BY n.position",
                )
                .unwrap();
            let uid = parent.map(|id| uid_of(id).unwrap());
            statement
                .query_map([uid], |row| row.get(0))
                .unwrap()
                .map(Result::unwrap)
                .collect()
        };
        assert_eq!(positions(None), vec![0, POSITION_GAP]);
        assert_eq!(
            positions(Some(&first)),
            vec![0, POSITION_GAP, 2 * POSITION_GAP]
        );
        assert_eq!(positions(Some(&second)), vec![0]);
        assert_eq!(names(&store.read().unwrap()).1, vec!["B", "D", "C"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn renames_and_edits_items() {
        let dir = temp_dir("edit");
        let mut store = LocalStore::open(&dir.join(FILE_NAME)).unwrap();
        let folder = store.create_folder(None, "Old").unwrap();
        let bookmark = store
            .add_bookmark(&folder, "Site", "https://example.com")
            .unwrap();
        store.rename(&folder, "New").unwrap();
        store
            .update_bookmark(&bookmark, "Example", "https://example.org/")
            .unwrap();
        let data = store.read().unwrap();
        assert_eq!(data.folders[0].name, "New");
        assert!(data.folders[0].date_modified.is_some());
        assert_eq!(data.bookmarks[0].name, "Example");
        assert_eq!(data.bookmarks[0].url, "https://example.org/");
        assert!(store
            .update_bookmark(&folder, "x", "https://x.test")
            .is_err());
        assert!(store.rename(&folder, "   ").is_err());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn rejects_bad_input() {
        let dir = temp_dir("validate");
        let mut store = LocalStore::open(&dir.join(FILE_NAME)).unwrap();
        assert!(store.create_folder(None, "").is_err());
        let folder = store.create_folder(None, "F").unwrap();
        let bookmark = store
            .add_bookmark(&folder, "B", "https://example.com")
            .unwrap();
        for url in [
            "",
            "example.com",
            "https://",
            "https://exa mple.com",
            "1http://x",
        ] {
            assert!(store.add_bookmark(&folder, "x", url).is_err(), "{url}");
        }
        assert!(store
            .add_bookmark(&bookmark, "x", "https://x.test")
            .is_err());
        assert!(store.create_folder(Some(&bookmark), "x").is_err());
        let browser_id = node_key("[\"edge\",\"/x\",\"Default\"]", "bookmarks", "1");
        assert!(store.rename(&browser_id, "x").is_err());
        assert!(store.create_folder(Some("not an id"), "x").is_err());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn deleting_a_folder_hides_its_contents_but_keeps_the_rows() {
        let dir = temp_dir("delete");
        let mut store = LocalStore::open(&dir.join(FILE_NAME)).unwrap();
        let keep = store.create_folder(None, "Keep").unwrap();
        let gone = store.create_folder(None, "Gone").unwrap();
        let inner = store.create_folder(Some(&gone), "Inner").unwrap();
        let link = store
            .add_bookmark(&inner, "Deep", "https://deep.test")
            .unwrap();
        store
            .add_bookmark(&keep, "Stays", "https://stays.test")
            .unwrap();
        store.delete(&gone).unwrap();
        assert_eq!(names(&store.read().unwrap()), (vec!["Keep"], vec!["Stays"]));
        // Items inside a deleted folder can no longer be changed or added to.
        assert!(store.rename(&link, "x").is_err());
        assert!(store.add_bookmark(&inner, "x", "https://x.test").is_err());
        assert!(store.delete(&gone).is_err());
        let rows: i64 = store
            .conn
            .query_row("SELECT count(*) FROM nodes", [], |row| row.get(0))
            .unwrap();
        assert_eq!(rows, 5);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_damaged_file_is_an_error_and_left_unchanged() {
        let dir = temp_dir("corrupt");
        let path = dir.join(FILE_NAME);
        let garbage = b"this is not a database, but it is the user's file".repeat(200);
        fs::write(&path, &garbage).unwrap();
        let error = LocalStore::open(&path).err().unwrap();
        assert!(error.contains("left unchanged"), "{error}");
        assert_eq!(fs::read(&path).unwrap(), garbage);
        assert!(!dir.join(format!("{FILE_NAME}-wal")).exists());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_truncated_database_is_an_error_and_left_unchanged() {
        let dir = temp_dir("truncated");
        let path = dir.join(FILE_NAME);
        {
            let store = LocalStore::open(&path).unwrap();
            store
                .conn
                .execute_batch(
                    "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 2000)
                     INSERT INTO nodes (uid, kind, name, url, position, date_added)
                     SELECT 'u' || i, 'bookmark', 'B' || i, 'https://example.com', i, 0 FROM n;",
                )
                .unwrap();
        }
        let bytes = fs::read(&path).unwrap();
        let damaged = &bytes[..bytes.len() / 2];
        fs::write(&path, damaged).unwrap();
        let _ = fs::remove_file(dir.join(format!("{FILE_NAME}-wal")));
        let _ = fs::remove_file(dir.join(format!("{FILE_NAME}-shm")));
        assert!(LocalStore::open(&path).is_err());
        assert_eq!(fs::read(&path).unwrap(), damaged);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_newer_schema_is_refused_and_left_unchanged() {
        let dir = temp_dir("newer");
        let path = dir.join(FILE_NAME);
        drop(LocalStore::open(&path).unwrap());
        {
            let conn = Connection::open(&path).unwrap();
            conn.pragma_update(None, "user_version", SCHEMA_VERSION + 1)
                .unwrap();
        }
        let before = fs::read(&path).unwrap();
        let error = LocalStore::open(&path).err().unwrap();
        assert!(error.contains("newer version"), "{error}");
        assert_eq!(fs::read(&path).unwrap(), before);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn backs_up_once_a_day_and_keeps_the_newest_seven() {
        let dir = temp_dir("backup");
        let backups = dir.join(BACKUP_DIR);
        let mut store = LocalStore::open(&dir.join(FILE_NAME)).unwrap();
        assert_eq!(
            store.backup_for_day(&backups, "2026-12-01", 7).unwrap(),
            None
        );
        let folder = store.create_folder(None, "Saved").unwrap();
        store
            .add_bookmark(&folder, "B", "https://example.com")
            .unwrap();
        for day in 1..=9 {
            let made = store
                .backup_for_day(&backups, &format!("2026-12-{day:02}"), 7)
                .unwrap();
            assert!(made.is_some());
        }
        assert_eq!(
            store.backup_for_day(&backups, "2026-12-09", 7).unwrap(),
            None
        );
        fs::write(backups.join("notes.txt"), "kept").unwrap();
        store.backup_for_day(&backups, "2026-12-10", 7).unwrap();
        let mut left: Vec<String> = fs::read_dir(&backups)
            .unwrap()
            .map(|e| e.unwrap().file_name().into_string().unwrap())
            .collect();
        left.sort();
        assert_eq!(
            left.first().map(String::as_str),
            Some("local-2026-12-04.sqlite")
        );
        assert_eq!(left.len(), 8, "{left:?}");
        assert!(left.contains(&"notes.txt".to_string()));

        // A backup is a complete database that opens with the same contents.
        let restored = LocalStore::open(&backups.join("local-2026-12-10.sqlite")).unwrap();
        assert_eq!(names(&restored.read().unwrap()), (vec!["Saved"], vec!["B"]));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn daily_backup_uses_todays_date() {
        let dir = temp_dir("backup-today");
        let mut store = LocalStore::open(&dir.join(FILE_NAME)).unwrap();
        store.create_folder(None, "F").unwrap();
        let made = store.backup_daily(&dir.join(BACKUP_DIR)).unwrap().unwrap();
        let name = made.file_name().unwrap().to_string_lossy().to_string();
        assert!(is_backup_name(&name), "{name}");
        assert_eq!(store.backup_daily(&dir.join(BACKUP_DIR)).unwrap(), None);
        fs::remove_dir_all(dir).unwrap();
    }
}
