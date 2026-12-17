//! App-owned local folders and bookmarks, stored in SQLite (see ADR 0012).
//!
//! Unlike browser data, this is the only copy of the user's data, so the store never recreates or
//! overwrites a database it cannot open, refuses a schema newer than it understands, and keeps
//! daily backups.

use browser_model::{node_key, Bookmark, Folder, Origin, ProfileData, Source};
use rusqlite::{
    params, params_from_iter, types::Value, Connection, OpenFlags, OptionalExtension, Transaction,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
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
/// The name a copied folder gets when its source has none.
pub const UNTITLED_FOLDER: &str = "Untitled folder";
/// Why the top level of Local takes no bookmarks.
const BOOKMARKS_NEED_A_FOLDER: &str = "Bookmarks need a folder.";

/// One folder or bookmark to copy into a local folder, with its children.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CopyNode {
    /// "folder" or "bookmark".
    pub kind: String,
    pub name: String,
    pub url: Option<String>,
    pub origin: Option<Origin>,
    #[serde(default)]
    pub children: Vec<CopyNode>,
}

/// What to do with a copied top-level folder whose name is already taken in the target.
#[derive(Debug, Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum ClashChoice {
    /// Add into the existing folder; same-named subfolders merge too.
    Merge,
    /// Create the copy beside it as "Name (2)", or the next free number.
    KeepBoth,
}

/// The outcome of a copy. Merged folders are not counted as copied.
#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CopyCounts {
    pub copied_bookmarks: usize,
    pub copied_folders: usize,
    /// Bookmarks whose URL was already in the folder they would land in.
    pub skipped: usize,
    /// Bookmarks whose address the store does not accept.
    pub invalid: usize,
}

/// The outcome of a move. Items inside a moved folder count; merged folders do not.
#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MoveCounts {
    pub moved_bookmarks: usize,
    pub moved_folders: usize,
    /// Items left where they were: already in the target, or a bookmark whose URL is there.
    pub skipped: usize,
}

/// How many changes can be undone; the oldest is dropped first.
pub const HISTORY_LIMIT: usize = 100;

/// What Undo and Redo would do next, as labels such as "Move 3 items to Research".
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct History {
    pub undo: Option<String>,
    pub redo: Option<String>,
}

/// What an undo or redo did: its label, and the change's main item if it is live afterwards.
#[derive(Debug, Clone, PartialEq)]
pub struct Undone {
    pub label: String,
    pub id: Option<String>,
}

/// Every column of a `nodes` row, in [`COLUMNS`] order.
type Row = Vec<Value>;

/// One user action: the rows it touched as they were before it and after it (`None`: no row).
struct Step {
    label: String,
    main: Option<String>,
    before: Vec<(i64, Option<Row>)>,
    after: Vec<(i64, Option<Row>)>,
}

/// How a change is named in the history, and the item it is about.
struct StepInfo {
    label: String,
    main: Option<String>,
}

impl StepInfo {
    fn new(label: String, main: Option<String>) -> Self {
        StepInfo { label, main }
    }
}

const COLUMNS: [&str; 14] = [
    "id",
    "uid",
    "parent_id",
    "kind",
    "name",
    "url",
    "position",
    "date_added",
    "date_modified",
    "origin_browser",
    "origin_profile",
    "origin_profile_name",
    "origin_id",
    "deleted_at",
];

pub struct LocalStore {
    conn: Connection,
    undo_stack: Vec<Step>,
    redo_stack: Vec<Step>,
    /// Whether the latest change was recorded for Undo (it succeeded and altered something).
    recorded: bool,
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
        let mut store = LocalStore {
            conn,
            undo_stack: Vec::new(),
            redo_stack: Vec::new(),
            recorded: false,
        };
        store.migrate(version).map_err(describe)?;
        create_journal(&store.conn).map_err(describe)?;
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
        self.change(|tx| {
            let parent_id = match parent {
                Some(parent) => Some(live_folder(tx, parent)?),
                None => None,
            };
            let (_, id) = insert(tx, parent_id, "folder", &name, None, None)?;
            let label = format!("Create folder “{name}”");
            Ok((id.clone(), StepInfo::new(label, Some(id))))
        })
    }

    /// Adds a bookmark at the end of a folder and returns its ID. An empty name uses the URL.
    pub fn add_bookmark(&mut self, parent: &str, name: &str, url: &str) -> Result<String, String> {
        let url = bookmark_url(url)?;
        let name = match clean_name(name) {
            name if name.is_empty() => url.clone(),
            name => name,
        };
        self.change(|tx| {
            let parent_id = live_folder(tx, parent)?;
            let (_, id) = insert(tx, Some(parent_id), "bookmark", &name, Some(&url), None)?;
            let label = format!("Add bookmark “{name}”");
            Ok((id.clone(), StepInfo::new(label, Some(id))))
        })
    }

    /// Renames a folder or bookmark.
    pub fn rename(&mut self, id: &str, name: &str) -> Result<(), String> {
        self.change(|tx| {
            let (row, kind) = live_node(tx, id)?;
            let name = if kind == "folder" {
                folder_name(name)?
            } else {
                clean_name(name)
            };
            let (_, old, _) = node_details(tx, row)?;
            update(tx, row, &name, None)?;
            Ok((
                (),
                StepInfo::new(format!("Rename “{old}”"), Some(id.into())),
            ))
        })
    }

    /// Changes a bookmark's name and URL.
    pub fn update_bookmark(&mut self, id: &str, name: &str, url: &str) -> Result<(), String> {
        let url = bookmark_url(url)?;
        let name = match clean_name(name) {
            name if name.is_empty() => url.clone(),
            name => name,
        };
        self.change(|tx| {
            let (row, kind) = live_node(tx, id)?;
            if kind != "bookmark" {
                return Err("Only bookmarks have a web address.".into());
            }
            let (_, old, _) = node_details(tx, row)?;
            update(tx, row, &name, Some(&url))?;
            let label = format!("Edit bookmark “{old}”");
            Ok(((), StepInfo::new(label, Some(id.into()))))
        })
    }

    /// Soft-deletes a folder (with everything inside it) or a bookmark. The rows stay on disk, so
    /// undo can bring them back and a later release can offer a Trash.
    pub fn delete(&mut self, id: &str) -> Result<(), String> {
        self.change(|tx| {
            let (row, kind) = live_node(tx, id)?;
            let (_, name, _) = node_details(tx, row)?;
            tx.execute(
                "UPDATE nodes SET deleted_at = ?1 WHERE id = ?2",
                params![now_ms(), row],
            )
            .map_err(|e| e.to_string())?;
            let label = format!("Delete {kind} “{name}”");
            Ok(((), StepInfo::new(label, Some(id.into()))))
        })
    }

    /// Removes a folder the latest change created, such as one made for a Copy To that was then
    /// cancelled: that change is undone and not offered for Redo. Any other folder is deleted.
    pub fn discard(&mut self, id: &str) -> Result<(), String> {
        let uid = Value::Text(uid_of(id)?);
        let created = self.undo_stack.last().is_some_and(|step| {
            step.main.as_deref() == Some(id)
                && step
                    .before
                    .iter()
                    .zip(&step.after)
                    .any(|((_, before), (_, after))| {
                        before.is_none() && after.as_ref().is_some_and(|row| row[1] == uid)
                    })
        });
        if !created {
            return self.delete(id);
        }
        self.apply(false)?;
        self.redo_stack.pop();
        self.recorded = false;
        Ok(())
    }

    /// Whether the latest change was recorded for Undo: it succeeded and altered something.
    pub fn recorded(&self) -> bool {
        self.recorded
    }

    /// The labels of the next undo and redo.
    pub fn history(&self) -> History {
        History {
            undo: self.undo_stack.last().map(|step| step.label.clone()),
            redo: self.redo_stack.last().map(|step| step.label.clone()),
        }
    }

    /// Puts back the rows the latest change touched, exactly as they were before it.
    pub fn undo(&mut self) -> Result<Undone, String> {
        self.apply(false)
    }

    /// Makes the latest undone change again, exactly as it was.
    pub fn redo(&mut self) -> Result<Undone, String> {
        self.apply(true)
    }

    /// Writes one step's rows back in one transaction: its before images to undo, its after
    /// images to redo. Refuses, changing nothing, if the rows are not as the step left them.
    fn apply(&mut self, redo: bool) -> Result<Undone, String> {
        let (verb, stack) = if redo {
            ("redo", &self.redo_stack)
        } else {
            ("undo", &self.undo_stack)
        };
        let Some(step) = stack.last() else {
            return Err(format!("Nothing to {verb}."));
        };
        let (expected, wanted) = if redo {
            (&step.before, &step.after)
        } else {
            (&step.after, &step.before)
        };
        let tx = self.conn.transaction().map_err(|e| e.to_string())?;
        tx.pragma_update(None, "defer_foreign_keys", true)
            .map_err(|e| e.to_string())?;
        for (id, image) in expected {
            if current_row(&tx, *id)? != *image {
                return Err(format!(
                    "Can't {verb} “{}”: your local folders changed since.",
                    step.label
                ));
            }
        }
        // Rows that stay are written first, so removing a row never cascades into one that
        // moves out of it.
        for (id, image) in wanted {
            if let Some(row) = image {
                write_row(&tx, *id, row)?;
            }
        }
        for (id, image) in wanted {
            if image.is_none() {
                tx.execute("DELETE FROM main.nodes WHERE id = ?1", [id])
                    .map_err(|e| e.to_string())?;
            }
        }
        let id = step
            .main
            .as_deref()
            .filter(|main| live_node(&tx, main).is_ok())
            .map(String::from);
        let label = step.label.clone();
        tx.commit().map_err(|e| e.to_string())?;
        let (from, to) = if redo {
            (&mut self.redo_stack, &mut self.undo_stack)
        } else {
            (&mut self.undo_stack, &mut self.redo_stack)
        };
        to.extend(from.pop());
        Ok(Undone { label, id })
    }

    /// Copies `nodes` into the folder `target`, or the top level when it is `None`, in one
    /// transaction; the top level takes only folders. A top-level folder whose name
    /// is taken in the target is merged or kept beside it as `clashes` says for its index (merge
    /// by default); deeper folders always merge. Bookmarks already in their folder are skipped,
    /// and those with an address the store refuses are counted and left out. Anything else that
    /// fails, such as a deleted target, writes nothing.
    pub fn copy(
        &mut self,
        target: Option<&str>,
        nodes: &[CopyNode],
        clashes: &HashMap<usize, ClashChoice>,
    ) -> Result<CopyCounts, String> {
        self.change(|tx| {
            if target.is_none() && nodes.iter().any(|node| node.kind == "bookmark") {
                return Err(BOOKMARKS_NEED_A_FOLDER.into());
            }
            let target = target.map(|id| live_folder(tx, id)).transpose()?;
            let mut counts = CopyCounts::default();
            for (index, node) in nodes.iter().enumerate() {
                let choice = clashes.get(&index).copied().unwrap_or(ClashChoice::Merge);
                copy_node(tx, target, node, choice, &mut counts)?;
            }
            let name = target_name(tx, target)?;
            let label = format!("Copy {} to {name}", items(nodes.len()));
            Ok((counts, StepInfo::new(label, None)))
        })
    }

    /// Moves the local items `ids` into the folder `target`, or the top level when it is `None`
    /// (folders only), in one transaction, keeping their IDs.
    /// A folder whose name is taken in the target is merged (by default) or kept beside it as
    /// `clashes` says for its index; a merged folder is removed once nothing is left in it.
    /// Bookmarks whose URL is already in the folder they would land in stay where they are.
    pub fn move_items(
        &mut self,
        target: Option<&str>,
        ids: &[String],
        clashes: &HashMap<usize, ClashChoice>,
    ) -> Result<MoveCounts, String> {
        self.change(|tx| {
            let target = target.map(|id| live_folder(tx, id)).transpose()?;
            let above = match target {
                Some(target) => ancestors(tx, target)?,
                None => Vec::new(),
            };
            let mut counts = MoveCounts::default();
            for (index, id) in ids.iter().enumerate() {
                let (row, kind) = live_node(tx, id)?;
                if target.is_none() && kind == "bookmark" {
                    return Err(BOOKMARKS_NEED_A_FOLDER.into());
                }
                if above.contains(&row) {
                    return Err("A folder can't move into itself or a folder inside it.".into());
                }
                let (parent, name, url) = node_details(tx, row)?;
                if parent == target {
                    counts.skipped += 1;
                    continue;
                }
                if kind == "bookmark" {
                    move_bookmark(tx, row, target, url.as_deref().unwrap_or(""), &mut counts)?;
                    continue;
                }
                let siblings = child_folders(tx, target)?;
                let wanted = name.to_lowercase();
                let existing = siblings
                    .iter()
                    .find(|(_, sibling)| sibling.to_lowercase() == wanted)
                    .map(|(row, _)| *row);
                match (
                    existing,
                    clashes.get(&index).copied().unwrap_or(ClashChoice::Merge),
                ) {
                    (Some(into), ClashChoice::Merge) => merge_folder(tx, row, into, &mut counts)?,
                    (existing, _) => {
                        if existing.is_some() {
                            update(tx, row, &next_free_name(&siblings, &name), None)?;
                        }
                        move_subtree(tx, row, target, &mut counts)?;
                    }
                }
            }
            let name = target_name(tx, target)?;
            let label = format!("Move {} to {name}", items(ids.len()));
            Ok((counts, StepInfo::new(label, ids.first().cloned())))
        })
    }

    /// Runs one user action in a transaction and, once it is committed, records the rows it
    /// changed as one step of the undo history (clearing Redo). Nothing is recorded if it fails
    /// or changes nothing.
    fn change<T>(
        &mut self,
        work: impl FnOnce(&Transaction) -> Result<(T, StepInfo), String>,
    ) -> Result<T, String> {
        self.recorded = false;
        let tx = self.conn.transaction().map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM temp.before_images", [])
            .map_err(|e| e.to_string())?;
        let (value, info) = work(&tx)?;
        let mut before = Vec::new();
        let mut after = Vec::new();
        for (id, image) in before_images(&tx)? {
            let now = current_row(&tx, id)?;
            if now != image {
                before.push((id, image));
                after.push((id, now));
            }
        }
        tx.commit().map_err(|e| e.to_string())?;
        if !before.is_empty() {
            self.undo_stack.push(Step {
                label: info.label,
                main: info.main,
                before,
                after,
            });
            if self.undo_stack.len() > HISTORY_LIMIT {
                self.undo_stack.remove(0);
            }
            self.redo_stack.clear();
            self.recorded = true;
        }
        Ok(value)
    }

    /// A plain transaction, outside the undo history.
    #[cfg(test)]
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

/// "1 item", "3 items".
fn items(count: usize) -> String {
    if count == 1 {
        "1 item".into()
    } else {
        format!("{count} items")
    }
}

/// Temporary triggers that keep, for the transaction in progress, the first image of each row a
/// change touches: its old columns, or `existed = 0` for a row it inserted.
fn create_journal(conn: &Connection) -> rusqlite::Result<()> {
    let columns = COLUMNS[1..].join(", ");
    let old = COLUMNS[1..]
        .iter()
        .map(|column| format!("OLD.{column}"))
        .collect::<Vec<_>>()
        .join(", ");
    conn.execute_batch(&format!(
        "CREATE TEMP TABLE before_images (id INTEGER PRIMARY KEY, existed INTEGER NOT NULL, {columns});
         CREATE TEMP TRIGGER journal_insert AFTER INSERT ON main.nodes BEGIN
           INSERT OR IGNORE INTO before_images (id, existed) VALUES (NEW.id, 0);
         END;
         CREATE TEMP TRIGGER journal_update AFTER UPDATE ON main.nodes BEGIN
           INSERT OR IGNORE INTO before_images (id, existed, {columns}) VALUES (OLD.id, 1, {old});
         END;
         CREATE TEMP TRIGGER journal_delete AFTER DELETE ON main.nodes BEGIN
           INSERT OR IGNORE INTO before_images (id, existed, {columns}) VALUES (OLD.id, 1, {old});
         END;"
    ))
}

/// The rows the transaction in progress has touched, as they were before it.
fn before_images(tx: &Transaction) -> Result<Vec<(i64, Option<Row>)>, String> {
    let mut statement = tx
        .prepare(&format!(
            "SELECT existed, {} FROM temp.before_images ORDER BY id",
            COLUMNS.join(", ")
        ))
        .map_err(|e| e.to_string())?;
    let rows = statement
        .query_map([], |row| {
            let existed: bool = row.get(0)?;
            let id: i64 = row.get(1)?;
            let image = if existed {
                Some(
                    (1..=COLUMNS.len())
                        .map(|i| row.get(i))
                        .collect::<Result<_, _>>()?,
                )
            } else {
                None
            };
            Ok((id, image))
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<_, _>>().map_err(|e| e.to_string())
}

/// A row as it is now, or `None` if there is none.
fn current_row(tx: &Transaction, id: i64) -> Result<Option<Row>, String> {
    tx.prepare_cached(&format!(
        "SELECT {} FROM main.nodes WHERE id = ?1",
        COLUMNS.join(", ")
    ))
    .and_then(|mut statement| {
        statement
            .query_row([id], |row| (0..COLUMNS.len()).map(|i| row.get(i)).collect())
            .optional()
    })
    .map_err(|e| e.to_string())
}

/// Puts a row back exactly as `row` has it, updating it in place if it exists. An update rather
/// than a replace, since replacing deletes the row and would cascade to everything inside it.
fn write_row(tx: &Transaction, id: i64, row: &Row) -> Result<(), String> {
    let exists = current_row(tx, id)?.is_some();
    let sql = if exists {
        let set = COLUMNS[1..]
            .iter()
            .enumerate()
            .map(|(i, column)| format!("{column} = ?{}", i + 2))
            .collect::<Vec<_>>()
            .join(", ");
        format!("UPDATE main.nodes SET {set} WHERE id = ?1")
    } else {
        let places = (1..=COLUMNS.len())
            .map(|i| format!("?{i}"))
            .collect::<Vec<_>>()
            .join(", ");
        format!(
            "INSERT INTO main.nodes ({}) VALUES ({places})",
            COLUMNS.join(", ")
        )
    };
    tx.prepare_cached(&sql)
        .and_then(|mut statement| statement.execute(params_from_iter(row)))
        .map_err(|e| e.to_string())?;
    Ok(())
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

fn copy_node(
    tx: &Transaction,
    parent: Option<i64>,
    node: &CopyNode,
    choice: ClashChoice,
    counts: &mut CopyCounts,
) -> Result<(), String> {
    match node.kind.as_str() {
        "bookmark" => {
            let Some(Ok(url)) = node.url.as_deref().map(bookmark_url) else {
                counts.invalid += 1;
                return Ok(());
            };
            if has_bookmark(tx, parent, &url)? {
                counts.skipped += 1;
                return Ok(());
            }
            let name = match clean_name(&node.name) {
                name if name.is_empty() => url.clone(),
                name => name,
            };
            insert(
                tx,
                parent,
                "bookmark",
                &name,
                Some(&url),
                node.origin.as_ref(),
            )?;
            counts.copied_bookmarks += 1;
            Ok(())
        }
        "folder" => {
            let name = match clean_name(&node.name) {
                name if name.is_empty() => UNTITLED_FOLDER.to_string(),
                name => name,
            };
            let siblings = child_folders(tx, parent)?;
            let wanted = name.to_lowercase();
            let existing = siblings
                .iter()
                .find(|(_, sibling)| sibling.to_lowercase() == wanted)
                .map(|(row, _)| *row);
            let row = match (existing, choice) {
                (Some(row), ClashChoice::Merge) => row,
                (existing, _) => {
                    let name = if existing.is_some() {
                        next_free_name(&siblings, &name)
                    } else {
                        name
                    };
                    counts.copied_folders += 1;
                    insert(tx, parent, "folder", &name, None, node.origin.as_ref())?.0
                }
            };
            for child in &node.children {
                copy_node(tx, Some(row), child, ClashChoice::Merge, counts)?;
            }
            Ok(())
        }
        _ => {
            counts.invalid += 1;
            Ok(())
        }
    }
}

/// `row` and every folder above it.
fn ancestors(tx: &Transaction, row: i64) -> Result<Vec<i64>, String> {
    let mut statement = tx
        .prepare_cached(
            "WITH RECURSIVE up(id, parent_id) AS (
               SELECT id, parent_id FROM nodes WHERE id = ?1
               UNION ALL
               SELECT n.id, n.parent_id FROM nodes n JOIN up ON n.id = up.parent_id)
             SELECT id FROM up",
        )
        .map_err(|e| e.to_string())?;
    let rows = statement
        .query_map([row], |row| row.get(0))
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<_, _>>().map_err(|e| e.to_string())
}

/// The name a copy or move target goes by in labels: its own, or "Local" for the top level.
fn target_name(tx: &Transaction, target: Option<i64>) -> Result<String, String> {
    match target {
        Some(row) => Ok(node_details(tx, row)?.1),
        None => Ok("Local".into()),
    }
}

/// A node's parent row, name and URL.
fn node_details(
    tx: &Transaction,
    row: i64,
) -> Result<(Option<i64>, String, Option<String>), String> {
    tx.query_row(
        "SELECT parent_id, name, url FROM nodes WHERE id = ?1",
        [row],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )
    .map_err(|e| e.to_string())
}

/// Puts `row` at the end of `parent` (the top level when `None`).
fn reparent(tx: &Transaction, row: i64, parent: Option<i64>) -> Result<(), String> {
    tx.prepare_cached(
        "UPDATE nodes SET parent_id = ?1, date_modified = ?3,
           position = (SELECT coalesce(max(position) + ?4, 0) FROM nodes WHERE parent_id IS ?1)
         WHERE id = ?2",
    )
    .and_then(|mut statement| statement.execute(params![parent, row, now_ms(), POSITION_GAP]))
    .map_err(|e| e.to_string())?;
    Ok(())
}

fn move_bookmark(
    tx: &Transaction,
    row: i64,
    parent: Option<i64>,
    url: &str,
    counts: &mut MoveCounts,
) -> Result<(), String> {
    if has_bookmark(tx, parent, url)? {
        counts.skipped += 1;
    } else {
        reparent(tx, row, parent)?;
        counts.moved_bookmarks += 1;
    }
    Ok(())
}

/// Moves a folder whole, counting it and the live folders and bookmarks inside it.
fn move_subtree(
    tx: &Transaction,
    row: i64,
    parent: Option<i64>,
    counts: &mut MoveCounts,
) -> Result<(), String> {
    reparent(tx, row, parent)?;
    let (folders, bookmarks): (i64, i64) = tx
        .query_row(
            "WITH RECURSIVE down(id, kind) AS (
               SELECT id, kind FROM nodes WHERE id = ?1
               UNION ALL
               SELECT n.id, n.kind FROM nodes n JOIN down ON n.parent_id = down.id
               WHERE n.deleted_at IS NULL)
             SELECT coalesce(sum(kind = 'folder'), 0), coalesce(sum(kind = 'bookmark'), 0) FROM down",
            [row],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .map_err(|e| e.to_string())?;
    counts.moved_folders += folders as usize;
    counts.moved_bookmarks += bookmarks as usize;
    Ok(())
}

/// Moves what is inside `source` into `into`; same-named subfolders merge too. `source` is
/// removed if nothing is left in it.
fn merge_folder(
    tx: &Transaction,
    source: i64,
    into: i64,
    counts: &mut MoveCounts,
) -> Result<(), String> {
    let children: Vec<(i64, String, String, Option<String>)> = {
        let mut statement = tx
            .prepare_cached(
                "SELECT id, kind, name, url FROM nodes
                 WHERE parent_id = ?1 AND deleted_at IS NULL ORDER BY position",
            )
            .map_err(|e| e.to_string())?;
        let rows = statement
            .query_map([source], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<_, _>>().map_err(|e| e.to_string())?
    };
    for (row, kind, name, url) in children {
        if kind == "bookmark" {
            move_bookmark(tx, row, Some(into), url.as_deref().unwrap_or(""), counts)?;
            continue;
        }
        let wanted = name.to_lowercase();
        let existing = child_folders(tx, Some(into))?
            .into_iter()
            .find(|(_, sibling)| sibling.to_lowercase() == wanted);
        match existing {
            Some((sub, _)) => merge_folder(tx, row, sub, counts)?,
            None => move_subtree(tx, row, Some(into), counts)?,
        }
    }
    let left: bool = tx
        .query_row(
            "SELECT EXISTS (SELECT 1 FROM nodes WHERE parent_id = ?1 AND deleted_at IS NULL)",
            [source],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;
    if !left {
        tx.execute(
            "UPDATE nodes SET deleted_at = ?1 WHERE id = ?2",
            params![now_ms(), source],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// The live folders directly inside `parent` (the top level when `None`), as (row, name).
fn child_folders(tx: &Transaction, parent: Option<i64>) -> Result<Vec<(i64, String)>, String> {
    let mut statement = tx
        .prepare_cached(
            "SELECT id, name FROM nodes
             WHERE parent_id IS ?1 AND kind = 'folder' AND deleted_at IS NULL
             ORDER BY position",
        )
        .map_err(|e| e.to_string())?;
    let rows = statement
        .query_map([parent], |row| Ok((row.get(0)?, row.get(1)?)))
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<_, _>>().map_err(|e| e.to_string())
}

fn has_bookmark(tx: &Transaction, parent: Option<i64>, url: &str) -> Result<bool, String> {
    tx.prepare_cached(
        "SELECT EXISTS (SELECT 1 FROM nodes
         WHERE url = ?2 AND parent_id IS ?1 AND kind = 'bookmark' AND deleted_at IS NULL)",
    )
    .and_then(|mut statement| statement.query_row(params![parent, url], |row| row.get(0)))
    .map_err(|e| e.to_string())
}

/// "Name (2)", or the lowest higher number no sibling folder uses, ignoring case.
fn next_free_name(siblings: &[(i64, String)], name: &str) -> String {
    let taken: std::collections::HashSet<String> = siblings
        .iter()
        .map(|(_, sibling)| sibling.to_lowercase())
        .collect();
    (2..)
        .map(|n| format!("{name} ({n})"))
        .find(|candidate| !taken.contains(&candidate.to_lowercase()))
        .expect("an unused number exists")
}

fn update(tx: &Transaction, row: i64, name: &str, url: Option<&str>) -> Result<(), String> {
    tx.execute(
        // Saving the same name and address changes nothing, so it is not an undo step either.
        "UPDATE nodes SET name = ?1, url = coalesce(?2, url), date_modified = ?3
         WHERE id = ?4 AND (name IS NOT ?1 OR url IS NOT coalesce(?2, url))",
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

    fn folder_node(name: &str, children: Vec<CopyNode>) -> CopyNode {
        CopyNode {
            kind: "folder".into(),
            name: name.into(),
            url: None,
            origin: None,
            children,
        }
    }

    fn bookmark_node(name: &str, url: &str) -> CopyNode {
        CopyNode {
            kind: "bookmark".into(),
            name: name.into(),
            url: Some(url.into()),
            origin: Some(Origin {
                browser_id: "chrome".into(),
                profile_id: "p1".into(),
                profile_name: "Work".into(),
                id: format!("id-{name}"),
            }),
            children: vec![],
        }
    }

    fn children_of<'a>(data: &'a ProfileData, parent: &str) -> (Vec<&'a str>, Vec<&'a str>) {
        (
            data.folders
                .iter()
                .filter(|f| f.parent_id.as_deref() == Some(parent))
                .map(|f| f.name.as_str())
                .collect(),
            data.bookmarks
                .iter()
                .filter(|b| b.parent_id.as_deref() == Some(parent))
                .map(|b| b.name.as_str())
                .collect(),
        )
    }

    fn folder_id(data: &ProfileData, parent: &str, name: &str) -> String {
        data.folders
            .iter()
            .find(|f| f.parent_id.as_deref() == Some(parent) && f.name == name)
            .unwrap_or_else(|| panic!("no folder {name}"))
            .id
            .clone()
    }

    fn store_with_target(name: &str) -> (PathBuf, LocalStore, String) {
        let dir = temp_dir(name);
        let mut store = LocalStore::open(&dir.join(FILE_NAME)).unwrap();
        let target = store.create_folder(None, "Target").unwrap();
        (dir, store, target)
    }

    #[test]
    fn copy_requests_read_the_interface_format() {
        let nodes: Vec<CopyNode> = serde_json::from_str(
            r#"[{"kind":"folder","name":"Rust","children":[
                 {"kind":"bookmark","name":"A","url":"https://a.test",
                  "origin":{"browserId":"chrome","profileId":"p1","profileName":"Work","id":"7"},
                  "children":[]}]}]"#,
        )
        .unwrap();
        assert_eq!(
            nodes[0].children[0].origin.as_ref().unwrap().profile_name,
            "Work"
        );
        let clashes: HashMap<usize, ClashChoice> =
            serde_json::from_str(r#"{"0":"keepBoth","2":"merge"}"#).unwrap();
        assert_eq!(clashes[&0], ClashChoice::KeepBoth);
        assert_eq!(clashes[&2], ClashChoice::Merge);
        let counts = serde_json::to_value(CopyCounts {
            copied_bookmarks: 1,
            ..Default::default()
        })
        .unwrap();
        assert_eq!(counts["copiedBookmarks"], 1);
    }

    #[test]
    fn copies_a_subtree_in_order_with_origin() {
        let (dir, mut store, target) = store_with_target("copy-subtree");
        let nodes = vec![
            folder_node(
                "Rust",
                vec![
                    bookmark_node("Book", "https://book.test"),
                    folder_node("Async", vec![bookmark_node("Tokio", "https://tokio.test")]),
                    bookmark_node("Crates", "https://crates.test"),
                ],
            ),
            bookmark_node("Loose", "https://loose.test"),
        ];
        let counts = store.copy(Some(&target), &nodes, &HashMap::new()).unwrap();
        assert_eq!(
            counts,
            CopyCounts {
                copied_bookmarks: 4,
                copied_folders: 2,
                skipped: 0,
                invalid: 0
            }
        );
        let data = store.read().unwrap();
        assert_eq!(children_of(&data, &target), (vec!["Rust"], vec!["Loose"]));
        let rust = folder_id(&data, &target, "Rust");
        assert_eq!(
            children_of(&data, &rust),
            (vec!["Async"], vec!["Book", "Crates"])
        );
        let book = data.bookmarks.iter().find(|b| b.name == "Book").unwrap();
        assert_eq!(book.origin.as_ref().unwrap().id, "id-Book");
        assert_eq!(book.origin.as_ref().unwrap().profile_name, "Work");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn merges_into_a_same_named_folder_recursively() {
        let (dir, mut store, target) = store_with_target("copy-merge");
        let rust = store.create_folder(Some(&target), "Rust").unwrap();
        let async_folder = store.create_folder(Some(&rust), "Async").unwrap();
        store
            .add_bookmark(&async_folder, "A", "https://a.test")
            .unwrap();
        let nodes = vec![folder_node(
            "rust",
            vec![folder_node(
                "ASYNC",
                vec![
                    bookmark_node("A", "https://a.test"),
                    bookmark_node("B", "https://b.test"),
                ],
            )],
        )];
        let counts = store.copy(Some(&target), &nodes, &HashMap::new()).unwrap();
        assert_eq!(
            counts,
            CopyCounts {
                copied_bookmarks: 1,
                copied_folders: 0,
                skipped: 1,
                invalid: 0
            }
        );
        let data = store.read().unwrap();
        assert_eq!(children_of(&data, &target).0, vec!["Rust"]);
        assert_eq!(children_of(&data, &rust).0, vec!["Async"]);
        assert_eq!(children_of(&data, &async_folder).1, vec!["A", "B"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn keep_both_takes_the_next_free_number() {
        let (dir, mut store, target) = store_with_target("copy-keep-both");
        store.create_folder(Some(&target), "Rust").unwrap();
        store.create_folder(Some(&target), "rust (2)").unwrap();
        let nodes = vec![folder_node(
            "Rust",
            vec![bookmark_node("A", "https://a.test")],
        )];
        let clashes = HashMap::from([(0, ClashChoice::KeepBoth)]);
        store.copy(Some(&target), &nodes, &clashes).unwrap();
        let data = store.read().unwrap();
        assert_eq!(
            children_of(&data, &target).0,
            vec!["Rust", "rust (2)", "Rust (3)"]
        );
        let copy = folder_id(&data, &target, "Rust (3)");
        assert_eq!(children_of(&data, &copy).1, vec!["A"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn same_name_twice_in_one_copy_is_a_clash() {
        let (dir, mut store, target) = store_with_target("copy-twice");
        let nodes = || {
            vec![
                folder_node("Rust", vec![bookmark_node("A", "https://a.test")]),
                folder_node("Rust", vec![bookmark_node("B", "https://b.test")]),
            ]
        };
        store
            .copy(
                Some(&target),
                &nodes(),
                &HashMap::from([(1, ClashChoice::KeepBoth)]),
            )
            .unwrap();
        let data = store.read().unwrap();
        assert_eq!(children_of(&data, &target).0, vec!["Rust", "Rust (2)"]);

        let other = store.create_folder(None, "Other").unwrap();
        store.copy(Some(&other), &nodes(), &HashMap::new()).unwrap();
        let data = store.read().unwrap();
        assert_eq!(children_of(&data, &other).0, vec!["Rust"]);
        let rust = folder_id(&data, &other, "Rust");
        assert_eq!(children_of(&data, &rust).1, vec!["A", "B"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn skips_duplicate_urls_within_the_target_and_the_copy() {
        let (dir, mut store, target) = store_with_target("copy-duplicates");
        store.add_bookmark(&target, "A", "https://a.test").unwrap();
        let nodes = vec![
            bookmark_node("A again", "https://a.test"),
            bookmark_node("B", "https://b.test"),
            bookmark_node("B again", "https://b.test"),
        ];
        let counts = store.copy(Some(&target), &nodes, &HashMap::new()).unwrap();
        assert_eq!(
            counts,
            CopyCounts {
                copied_bookmarks: 1,
                copied_folders: 0,
                skipped: 2,
                invalid: 0
            }
        );
        assert_eq!(
            children_of(&store.read().unwrap(), &target).1,
            vec!["A", "B"]
        );
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn skips_invalid_urls_and_copies_the_rest() {
        let (dir, mut store, target) = store_with_target("copy-invalid");
        let nodes = vec![
            bookmark_node("Broken", "not a url"),
            bookmark_node("Fine", "https://fine.test"),
            folder_node("", vec![]),
        ];
        let counts = store.copy(Some(&target), &nodes, &HashMap::new()).unwrap();
        assert_eq!(
            counts,
            CopyCounts {
                copied_bookmarks: 1,
                copied_folders: 1,
                skipped: 0,
                invalid: 1
            }
        );
        let data = store.read().unwrap();
        assert_eq!(
            children_of(&data, &target),
            (vec!["Untitled folder"], vec!["Fine"])
        );
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_deleted_target_writes_nothing() {
        let (dir, mut store, target) = store_with_target("copy-deleted");
        store.delete(&target).unwrap();
        let before: i64 = store
            .conn
            .query_row("SELECT count(*) FROM nodes", [], |row| row.get(0))
            .unwrap();
        let nodes = vec![folder_node(
            "Rust",
            vec![bookmark_node("A", "https://a.test")],
        )];
        assert!(store.copy(Some(&target), &nodes, &HashMap::new()).is_err());
        let after: i64 = store
            .conn
            .query_row("SELECT count(*) FROM nodes", [], |row| row.get(0))
            .unwrap();
        assert_eq!(before, after);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_missing_merge_folder_is_created() {
        let (dir, mut store, target) = store_with_target("copy-missing-merge");
        let nodes = vec![folder_node("Rust", vec![])];
        let counts = store
            .copy(
                Some(&target),
                &nodes,
                &HashMap::from([(0, ClashChoice::Merge)]),
            )
            .unwrap();
        assert_eq!(counts.copied_folders, 1);
        assert_eq!(children_of(&store.read().unwrap(), &target).0, vec!["Rust"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn copies_ten_thousand_items_quickly() {
        let (dir, mut store, target) = store_with_target("copy-large");
        let nodes: Vec<CopyNode> = (0..100)
            .map(|f| {
                folder_node(
                    &format!("Folder {f}"),
                    (0..100)
                        .map(|b| bookmark_node(&format!("B{b}"), &format!("https://f{f}.test/{b}")))
                        .collect(),
                )
            })
            .collect();
        let started = std::time::Instant::now();
        let counts = store.copy(Some(&target), &nodes, &HashMap::new()).unwrap();
        let elapsed = started.elapsed();
        println!("copied 10,100 items in {elapsed:?}");
        assert_eq!(counts.copied_bookmarks, 10_000);
        assert_eq!(counts.copied_folders, 100);
        assert_eq!(store.read().unwrap().bookmarks.len(), 10_000);
        assert!(elapsed < std::time::Duration::from_secs(2));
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

    fn no_clashes() -> HashMap<usize, ClashChoice> {
        HashMap::new()
    }

    #[test]
    fn moves_a_bookmark_to_the_end_of_the_target_and_keeps_its_id() {
        let (dir, mut store, target) = store_with_target("move-bookmark");
        let source = store.create_folder(None, "Source").unwrap();
        store
            .add_bookmark(&target, "Old", "https://old.test")
            .unwrap();
        let moved = store.add_bookmark(&source, "A", "https://a.test").unwrap();
        let counts = store
            .move_items(Some(&target), std::slice::from_ref(&moved), &no_clashes())
            .unwrap();
        assert_eq!(
            counts,
            MoveCounts {
                moved_bookmarks: 1,
                ..Default::default()
            }
        );
        let data = store.read().unwrap();
        assert_eq!(children_of(&data, &target).1, ["Old", "A"]);
        assert!(children_of(&data, &source).1.is_empty());
        assert!(data.bookmarks.iter().any(|b| b.id == moved));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn moves_a_folder_with_everything_inside_it() {
        let (dir, mut store, target) = store_with_target("move-folder");
        let rust = store.create_folder(None, "Rust").unwrap();
        let inner = store.create_folder(Some(&rust), "Async").unwrap();
        store
            .add_bookmark(&rust, "Book", "https://book.test")
            .unwrap();
        store
            .add_bookmark(&inner, "Tokio", "https://tokio.test")
            .unwrap();
        let counts = store
            .move_items(Some(&target), std::slice::from_ref(&rust), &no_clashes())
            .unwrap();
        assert_eq!(
            counts,
            MoveCounts {
                moved_folders: 2,
                moved_bookmarks: 2,
                skipped: 0
            }
        );
        let data = store.read().unwrap();
        assert_eq!(children_of(&data, &target).0, ["Rust"]);
        assert_eq!(children_of(&data, &rust), (vec!["Async"], vec!["Book"]));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn refuses_to_move_a_folder_into_itself_or_a_folder_inside_it() {
        let (dir, mut store, target) = store_with_target("move-into-self");
        let inner = store.create_folder(Some(&target), "Inner").unwrap();
        let other = store.create_folder(None, "Other").unwrap();
        for into in [&target, &inner] {
            let error = store
                .move_items(Some(into), &[other.clone(), target.clone()], &no_clashes())
                .unwrap_err();
            assert!(error.contains("into itself"), "{error}");
        }
        // Nothing was written, not even the folder listed first.
        let data = store.read().unwrap();
        assert!(data
            .folders
            .iter()
            .any(|f| f.id == other && f.parent_id.is_none()));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn leaves_a_bookmark_whose_address_is_already_in_the_target() {
        let (dir, mut store, target) = store_with_target("move-duplicate");
        let source = store.create_folder(None, "Source").unwrap();
        store
            .add_bookmark(&target, "Kept", "https://a.test")
            .unwrap();
        let duplicate = store
            .add_bookmark(&source, "Dup", "https://a.test")
            .unwrap();
        let counts = store
            .move_items(Some(&target), &[duplicate], &no_clashes())
            .unwrap();
        assert_eq!(
            counts,
            MoveCounts {
                skipped: 1,
                ..Default::default()
            }
        );
        let data = store.read().unwrap();
        assert_eq!(children_of(&data, &source).1, ["Dup"]);
        assert_eq!(children_of(&data, &target).1, ["Kept"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn counts_an_item_already_in_the_target_as_already_there() {
        let (dir, mut store, target) = store_with_target("move-same-parent");
        let there = store.add_bookmark(&target, "A", "https://a.test").unwrap();
        let counts = store
            .move_items(Some(&target), &[there], &no_clashes())
            .unwrap();
        assert_eq!(counts.skipped, 1);
        assert_eq!(counts.moved_bookmarks, 0);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn merges_a_same_named_folder_and_removes_the_emptied_source() {
        let (dir, mut store, target) = store_with_target("move-merge");
        let existing = store.create_folder(Some(&target), "Rust").unwrap();
        let existing_async = store.create_folder(Some(&existing), "async").unwrap();
        store
            .add_bookmark(&existing, "Have", "https://have.test")
            .unwrap();
        let moving = store.create_folder(None, "rust").unwrap();
        let moving_async = store.create_folder(Some(&moving), "Async").unwrap();
        store
            .add_bookmark(&moving, "New", "https://new.test")
            .unwrap();
        store
            .add_bookmark(&moving_async, "Tokio", "https://tokio.test")
            .unwrap();
        let counts = store
            .move_items(Some(&target), std::slice::from_ref(&moving), &no_clashes())
            .unwrap();
        assert_eq!(
            counts,
            MoveCounts {
                moved_bookmarks: 2,
                ..Default::default()
            }
        );
        let data = store.read().unwrap();
        assert_eq!(children_of(&data, &target).0, ["Rust"]);
        assert_eq!(
            children_of(&data, &existing),
            (vec!["async"], vec!["Have", "New"])
        );
        assert_eq!(children_of(&data, &existing_async).1, ["Tokio"]);
        assert!(!data
            .folders
            .iter()
            .any(|f| f.id == moving || f.id == moving_async));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_merged_folder_that_still_holds_a_skipped_bookmark_stays() {
        let (dir, mut store, target) = store_with_target("move-merge-keep");
        let existing = store.create_folder(Some(&target), "Rust").unwrap();
        store
            .add_bookmark(&existing, "Have", "https://a.test")
            .unwrap();
        let moving = store.create_folder(None, "Rust").unwrap();
        store
            .add_bookmark(&moving, "Dup", "https://a.test")
            .unwrap();
        let counts = store
            .move_items(Some(&target), std::slice::from_ref(&moving), &no_clashes())
            .unwrap();
        assert_eq!(counts.skipped, 1);
        let data = store.read().unwrap();
        assert_eq!(children_of(&data, &moving).1, ["Dup"]);
        assert!(data
            .folders
            .iter()
            .any(|f| f.id == moving && f.parent_id.is_none()));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn keeps_both_folders_by_renaming_the_moved_one() {
        let (dir, mut store, target) = store_with_target("move-keep-both");
        store.create_folder(Some(&target), "Rust").unwrap();
        let moving = store.create_folder(None, "Rust").unwrap();
        let clashes = HashMap::from([(0, ClashChoice::KeepBoth)]);
        let counts = store
            .move_items(Some(&target), std::slice::from_ref(&moving), &clashes)
            .unwrap();
        assert_eq!(counts.moved_folders, 1);
        let data = store.read().unwrap();
        assert_eq!(children_of(&data, &target).0, ["Rust", "Rust (2)"]);
        assert!(data
            .folders
            .iter()
            .any(|f| f.id == moving && f.name == "Rust (2)"));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn moving_into_a_deleted_folder_writes_nothing() {
        let (dir, mut store, target) = store_with_target("move-deleted");
        let source = store.create_folder(None, "Source").unwrap();
        let moving = store.add_bookmark(&source, "A", "https://a.test").unwrap();
        store.delete(&target).unwrap();
        assert!(store
            .move_items(Some(&target), &[moving], &no_clashes())
            .is_err());
        assert_eq!(children_of(&store.read().unwrap(), &source).1, ["A"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn move_counts_use_the_interface_format() {
        let counts = serde_json::to_value(MoveCounts {
            moved_bookmarks: 1,
            ..Default::default()
        })
        .unwrap();
        assert_eq!(counts["movedBookmarks"], 1);
        assert_eq!(counts["movedFolders"], 0);
    }

    /// Every column of every row, deleted ones included, in row order.
    fn all_rows(store: &LocalStore) -> Vec<Vec<rusqlite::types::Value>> {
        let mut statement = store
            .conn
            .prepare("SELECT * FROM nodes ORDER BY id")
            .unwrap();
        let columns = statement.column_count();
        let rows = statement
            .query_map([], |row| (0..columns).map(|index| row.get(index)).collect())
            .unwrap();
        rows.collect::<Result<_, _>>().unwrap()
    }

    /// Runs `change`, then checks undo gives the rows before it and redo the rows after it.
    fn assert_undoes(store: &mut LocalStore, what: &str, change: impl FnOnce(&mut LocalStore)) {
        let before = all_rows(store);
        change(store);
        let after = all_rows(store);
        assert_ne!(before, after, "{what} changed nothing");
        store.undo().unwrap();
        assert_eq!(all_rows(store), before, "undo of {what}");
        store.redo().unwrap();
        assert_eq!(all_rows(store), after, "redo of {what}");
        store.undo().unwrap();
        assert_eq!(all_rows(store), before, "second undo of {what}");
        store.redo().unwrap();
    }

    #[test]
    fn undo_and_redo_restore_each_operation_exactly() {
        let (dir, mut store, target) = store_with_target("undo-each");
        let research = store.create_folder(None, "Research").unwrap();
        let docs = store
            .add_bookmark(&research, "Docs", "https://docs.test")
            .unwrap();
        assert_undoes(&mut store, "create folder", |s| {
            s.create_folder(Some(&research), "Rust").unwrap();
        });
        assert_undoes(&mut store, "add bookmark", |s| {
            s.add_bookmark(&research, "Book", "https://book.test")
                .unwrap();
        });
        assert_undoes(&mut store, "rename", |s| {
            s.rename(&research, "Reading").unwrap()
        });
        assert_undoes(&mut store, "edit", |s| {
            s.update_bookmark(&docs, "Docs 2", "https://docs2.test")
                .unwrap()
        });
        let rust = store.create_folder(Some(&target), "Rust").unwrap();
        store
            .add_bookmark(&rust, "Have", "https://have.test")
            .unwrap();
        let copy = || {
            vec![folder_node(
                "Rust",
                vec![
                    bookmark_node("New", "https://new.test"),
                    folder_node("Async", vec![]),
                ],
            )]
        };
        assert_undoes(&mut store, "copy with merge", |s| {
            s.copy(Some(&target), &copy(), &no_clashes()).unwrap();
        });
        assert_undoes(&mut store, "copy keeping both", |s| {
            s.copy(
                Some(&target),
                &copy(),
                &HashMap::from([(0, ClashChoice::KeepBoth)]),
            )
            .unwrap();
        });
        let moving = store.create_folder(None, "rust").unwrap();
        store
            .add_bookmark(&moving, "Have", "https://have.test")
            .unwrap();
        store
            .add_bookmark(&moving, "Moved", "https://moved.test")
            .unwrap();
        let loose = store
            .add_bookmark(&research, "Loose", "https://loose.test")
            .unwrap();
        assert_undoes(&mut store, "move bookmark", |s| {
            s.move_items(Some(&target), std::slice::from_ref(&loose), &no_clashes())
                .unwrap();
        });
        assert_undoes(&mut store, "move merging and removing the source", |s| {
            s.move_items(
                Some(&target),
                std::slice::from_ref(&research),
                &no_clashes(),
            )
            .unwrap();
        });
        assert_undoes(&mut store, "move keeping both", |s| {
            s.move_items(
                Some(&target),
                std::slice::from_ref(&moving),
                &HashMap::from([(0, ClashChoice::KeepBoth)]),
            )
            .unwrap();
        });
        let merging = store.create_folder(None, "RUST").unwrap();
        store
            .add_bookmark(&merging, "Have", "https://have.test")
            .unwrap();
        store
            .add_bookmark(&merging, "Extra", "https://extra.test")
            .unwrap();
        assert_undoes(
            &mut store,
            "move merging and keeping a skipped bookmark",
            |s| {
                s.move_items(Some(&target), std::slice::from_ref(&merging), &no_clashes())
                    .unwrap();
            },
        );
        assert_undoes(&mut store, "delete folder", |s| s.delete(&rust).unwrap());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn labels_name_what_was_done() {
        let (dir, mut store, target) = store_with_target("undo-labels");
        let label = |store: &LocalStore| store.history().undo.unwrap();
        let research = store.create_folder(None, "Research").unwrap();
        let rust = store.create_folder(None, "Rust").unwrap();
        assert_eq!(label(&store), "Create folder “Rust”");
        let docs = store
            .add_bookmark(&research, "Docs", "https://docs.test")
            .unwrap();
        assert_eq!(label(&store), "Add bookmark “Docs”");
        store.rename(&rust, "Rusty").unwrap();
        assert_eq!(label(&store), "Rename “Rust”");
        store
            .update_bookmark(&docs, "Doc", "https://docs.test")
            .unwrap();
        assert_eq!(label(&store), "Edit bookmark “Docs”");
        store
            .copy(
                Some(&research),
                &[bookmark_node("A", "https://a.test")],
                &no_clashes(),
            )
            .unwrap();
        assert_eq!(label(&store), "Copy 1 item to Research");
        let a = store.add_bookmark(&rust, "A", "https://a1.test").unwrap();
        let b = store.add_bookmark(&rust, "B", "https://b.test").unwrap();
        let c = store.create_folder(Some(&rust), "C").unwrap();
        store
            .move_items(Some(&target), &[a, b, c], &no_clashes())
            .unwrap();
        assert_eq!(label(&store), "Move 3 items to Target");
        store.delete(&docs).unwrap();
        assert_eq!(label(&store), "Delete bookmark “Doc”");
        store.delete(&rust).unwrap();
        assert_eq!(label(&store), "Delete folder “Rusty”");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_new_change_clears_redo() {
        let (dir, mut store, _) = store_with_target("undo-clears-redo");
        store.create_folder(None, "A").unwrap();
        store.undo().unwrap();
        assert_eq!(store.history().redo.as_deref(), Some("Create folder “A”"));
        store.create_folder(None, "B").unwrap();
        assert_eq!(store.history().redo, None);
        assert_eq!(store.redo(), Err("Nothing to redo.".into()));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn history_keeps_the_newest_hundred_steps() {
        let dir = temp_dir("undo-limit");
        let mut store = LocalStore::open(&dir.join(FILE_NAME)).unwrap();
        for index in 0..=HISTORY_LIMIT {
            store.create_folder(None, &format!("F{index}")).unwrap();
        }
        for _ in 0..HISTORY_LIMIT {
            store.undo().unwrap();
        }
        assert_eq!(store.undo(), Err("Nothing to undo.".into()));
        assert_eq!(names(&store.read().unwrap()).0, ["F0"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_failed_change_records_no_step() {
        let (dir, mut store, target) = store_with_target("undo-failed");
        let gone = store.create_folder(None, "Gone").unwrap();
        store.delete(&gone).unwrap();
        let history = store.history();
        assert!(store.create_folder(Some(&gone), "X").is_err());
        assert!(store
            .move_items(Some(&gone), std::slice::from_ref(&target), &no_clashes())
            .is_err());
        assert_eq!(store.history(), history);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_write_that_changes_nothing_records_no_step() {
        let (dir, mut store, target) = store_with_target("undo-nothing");
        store.add_bookmark(&target, "A", "https://a.test").unwrap();
        let history = store.history();
        let counts = store
            .copy(
                Some(&target),
                &[bookmark_node("A", "https://a.test")],
                &no_clashes(),
            )
            .unwrap();
        assert_eq!(counts.skipped, 1);
        assert_eq!(store.history(), history);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn saving_without_a_change_records_nothing_and_keeps_redo() {
        let (dir, mut store, target) = store_with_target("undo-same");
        let docs = store
            .add_bookmark(&target, "Docs", "https://docs.test")
            .unwrap();
        store.rename(&target, "Renamed").unwrap();
        store.undo().unwrap();
        let rows = all_rows(&store);
        let history = store.history();
        store.rename(&target, " Target ").unwrap();
        store
            .update_bookmark(&docs, "Docs", "https://docs.test")
            .unwrap();
        assert!(!store.recorded());
        assert_eq!(all_rows(&store), rows);
        assert_eq!(store.history(), history);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn each_change_says_whether_it_was_recorded() {
        let (dir, mut store, target) = store_with_target("undo-recorded");
        let node = || [bookmark_node("A", "https://a.test")];
        store.copy(Some(&target), &node(), &no_clashes()).unwrap();
        assert!(store.recorded());
        store.copy(Some(&target), &node(), &no_clashes()).unwrap();
        assert!(!store.recorded());
        let a = store.add_bookmark(&target, "B", "https://b.test").unwrap();
        let other = store.create_folder(None, "Other").unwrap();
        store
            .move_items(Some(&other), std::slice::from_ref(&a), &no_clashes())
            .unwrap();
        assert!(store.recorded());
        assert!(store.create_folder(Some("bad"), "X").is_err());
        assert!(!store.recorded());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn undoing_a_folder_delete_keeps_earlier_deletes() {
        let (dir, mut store, folder) = store_with_target("undo-earlier-delete");
        let inner = store.add_bookmark(&folder, "B", "https://b.test").unwrap();
        store.delete(&inner).unwrap();
        store.delete(&folder).unwrap();
        store.undo().unwrap();
        let data = store.read().unwrap();
        assert!(data.folders.iter().any(|f| f.id == folder));
        assert!(data.bookmarks.is_empty());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn undo_refuses_when_rows_changed_outside_history() {
        let (dir, mut store, target) = store_with_target("undo-refuses");
        store.rename(&target, "Renamed").unwrap();
        store
            .conn
            .execute("UPDATE nodes SET name = 'Elsewhere'", [])
            .unwrap();
        let rows = all_rows(&store);
        let history = store.history();
        assert_eq!(
            store.undo(),
            Err("Can't undo “Rename “Target””: your local folders changed since.".into())
        );
        assert_eq!(all_rows(&store), rows);
        assert_eq!(store.history(), history);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn undo_returns_the_main_item_when_live() {
        let (dir, mut store, target) = store_with_target("undo-main");
        store.delete(&target).unwrap();
        assert_eq!(store.undo().unwrap().id.as_deref(), Some(target.as_str()));
        let created = store.create_folder(None, "New").unwrap();
        let undone = store.undo().unwrap();
        assert_eq!(
            undone,
            Undone {
                label: "Create folder “New”".into(),
                id: None
            }
        );
        assert_eq!(store.redo().unwrap().id, Some(created));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn discard_removes_a_just_created_folder_without_history() {
        let dir = temp_dir("undo-discard");
        let mut store = LocalStore::open(&dir.join(FILE_NAME)).unwrap();
        let rows = all_rows(&store);
        let created = store.create_folder(None, "X").unwrap();
        store.discard(&created).unwrap();
        assert_eq!(all_rows(&store), rows);
        assert_eq!(store.history(), History::default());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn discard_of_an_older_folder_is_a_delete() {
        let dir = temp_dir("undo-discard-older");
        let mut store = LocalStore::open(&dir.join(FILE_NAME)).unwrap();
        let x = store.create_folder(None, "X").unwrap();
        store.create_folder(None, "Y").unwrap();
        store.discard(&x).unwrap();
        assert_eq!(names(&store.read().unwrap()).0, ["Y"]);
        assert_eq!(store.history().undo.as_deref(), Some("Delete folder “X”"));
        fs::remove_dir_all(dir).unwrap();
    }

    fn top_level(data: &ProfileData) -> Vec<&str> {
        data.folders
            .iter()
            .filter(|f| f.parent_id.is_none())
            .map(|f| f.name.as_str())
            .collect()
    }

    #[test]
    fn copy_to_top_level_adds_folders_at_the_top() {
        let (dir, mut store, _) = store_with_target("copy-top");
        let nodes = vec![folder_node(
            "Rust",
            vec![bookmark_node("Book", "https://book.test")],
        )];
        let counts = store.copy(None, &nodes, &HashMap::new()).unwrap();
        assert_eq!(
            counts,
            CopyCounts {
                copied_bookmarks: 1,
                copied_folders: 1,
                skipped: 0,
                invalid: 0
            }
        );
        let data = store.read().unwrap();
        assert_eq!(top_level(&data), ["Target", "Rust"]);
        let rust = data.folders.iter().find(|f| f.name == "Rust").unwrap();
        assert_eq!(children_of(&data, &rust.id).1, ["Book"]);
        assert_eq!(
            store.history().undo.as_deref(),
            Some("Copy 1 item to Local")
        );
        store.undo().unwrap();
        assert_eq!(top_level(&store.read().unwrap()), ["Target"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn copy_to_top_level_keeps_both_or_merges_clashing_names() {
        let (dir, mut store, _) = store_with_target("copy-top-clash");
        let rust = store.create_folder(None, "Rust").unwrap();
        let keep_both = HashMap::from([(0, ClashChoice::KeepBoth)]);
        store
            .copy(None, &[folder_node("rust", vec![])], &keep_both)
            .unwrap();
        store
            .copy(
                None,
                &[folder_node(
                    "RUST",
                    vec![bookmark_node("A", "https://a.test")],
                )],
                &HashMap::new(),
            )
            .unwrap();
        let data = store.read().unwrap();
        assert_eq!(top_level(&data), ["Target", "Rust", "rust (2)"]);
        assert_eq!(children_of(&data, &rust).1, ["A"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn copy_to_top_level_refuses_bookmarks() {
        let (dir, mut store, _) = store_with_target("copy-top-bookmark");
        let nodes = vec![
            folder_node("Rust", vec![]),
            bookmark_node("Loose", "https://loose.test"),
        ];
        assert_eq!(
            store.copy(None, &nodes, &HashMap::new()),
            Err("Bookmarks need a folder.".to_string())
        );
        assert!(!store.recorded());
        assert_eq!(top_level(&store.read().unwrap()), ["Target"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn move_to_top_level_pulls_a_nested_folder_up() {
        let (dir, mut store, target) = store_with_target("move-top");
        let inner = store.create_folder(Some(&target), "Inner").unwrap();
        let rust = store.create_folder(Some(&inner), "Rust").unwrap();
        store
            .add_bookmark(&rust, "Book", "https://book.test")
            .unwrap();
        let counts = store
            .move_items(None, std::slice::from_ref(&rust), &no_clashes())
            .unwrap();
        assert_eq!(counts.moved_folders, 1);
        assert_eq!(counts.moved_bookmarks, 1);
        let data = store.read().unwrap();
        assert_eq!(top_level(&data), ["Target", "Rust"]);
        assert_eq!(
            store.history().undo.as_deref(),
            Some("Move 1 item to Local")
        );
        store.undo().unwrap();
        assert_eq!(children_of(&store.read().unwrap(), &inner).0, ["Rust"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn move_to_top_level_merges_a_clashing_name() {
        let (dir, mut store, target) = store_with_target("move-top-merge");
        let existing = store.create_folder(None, "Rust").unwrap();
        let moving = store.create_folder(Some(&target), "rust").unwrap();
        store.add_bookmark(&moving, "A", "https://a.test").unwrap();
        store
            .move_items(None, std::slice::from_ref(&moving), &no_clashes())
            .unwrap();
        let data = store.read().unwrap();
        assert_eq!(top_level(&data), ["Target", "Rust"]);
        assert_eq!(children_of(&data, &existing).1, ["A"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn move_to_top_level_skips_items_already_there() {
        let (dir, mut store, target) = store_with_target("move-top-skip");
        let nested = store.create_folder(Some(&target), "Nested").unwrap();
        let counts = store
            .move_items(None, &[target.clone(), nested], &no_clashes())
            .unwrap();
        assert_eq!(counts.skipped, 1);
        assert_eq!(counts.moved_folders, 1);
        assert_eq!(top_level(&store.read().unwrap()), ["Target", "Nested"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn move_to_top_level_refuses_bookmarks() {
        let (dir, mut store, target) = store_with_target("move-top-bookmark");
        let bookmark = store.add_bookmark(&target, "A", "https://a.test").unwrap();
        assert_eq!(
            store.move_items(None, &[bookmark], &no_clashes()),
            Err("Bookmarks need a folder.".to_string())
        );
        assert_eq!(children_of(&store.read().unwrap(), &target).1, ["A"]);
        fs::remove_dir_all(dir).unwrap();
    }
}
