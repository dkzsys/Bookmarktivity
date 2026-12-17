//! The macOS menu bar: Tauri's standard menus, with Edit › Undo and Redo acting on local folder
//! changes. A choice is sent to the interface as a `history-menu` event; the interface decides
//! whether it undoes typing in a text field or the latest local change (see App.tsx).
//!
//! Undo and Redo stay enabled when there is nothing to undo, and keep Command+Z and
//! Command+Shift+Z whatever shortcuts are chosen in Settings: these items are what undoes typing
//! in text fields, as the standard items did. Chosen shortcuts work through the interface.

use crate::local_store::History;
use tauri::{
    menu::{Menu, MenuItem, MenuItemKind},
    AppHandle, Emitter, Manager, Wry,
};

const UNDO: &str = "undo";
const REDO: &str = "redo";
pub const EVENT: &str = "history-menu";

/// The Edit menu's Undo and Redo items, kept to update their text and shortcuts.
pub struct HistoryMenu {
    undo: MenuItem<Wry>,
    redo: MenuItem<Wry>,
}

/// Tauri's standard menu bar with the Edit menu's Undo and Redo replaced by items of our own.
pub fn build(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let menu = Menu::default(app)?;
    let undo = MenuItem::with_id(app, UNDO, "Undo", true, Some("Cmd+Z"))?;
    let redo = MenuItem::with_id(app, REDO, "Redo", true, Some("Cmd+Shift+Z"))?;
    for item in menu.items()? {
        let MenuItemKind::Submenu(edit) = item else {
            continue;
        };
        if edit.text()? != "Edit" {
            continue;
        }
        let entries = edit.items()?;
        for (index, entry) in entries.iter().enumerate().rev() {
            if let MenuItemKind::Predefined(standard) = entry {
                if matches!(standard.text()?.as_str(), "Undo" | "Redo") {
                    edit.remove_at(index)?;
                }
            }
        }
        edit.insert_items(&[&undo, &redo], 0)?;
    }
    app.manage(HistoryMenu { undo, redo });
    Ok(menu)
}

/// Sends a choice of Edit › Undo or Redo to the interface.
pub fn handle_event(app: &AppHandle, id: &str) {
    if id == UNDO || id == REDO {
        if let Err(error) = app.emit(EVENT, id) {
            eprintln!("Could not send {id} from the menu: {error}");
        }
    }
}

/// Names what Undo and Redo would do, such as "Undo Move 3 items to Research".
pub fn show_history(app: &AppHandle, history: &History) {
    let Some(menu) = app.try_state::<HistoryMenu>() else {
        return;
    };
    let results = [
        menu.undo
            .set_text(item_text("Undo", history.undo.as_deref())),
        menu.redo
            .set_text(item_text("Redo", history.redo.as_deref())),
    ];
    for error in results.into_iter().filter_map(Result::err) {
        eprintln!("Could not update the Edit menu: {error}");
    }
}

fn item_text(verb: &str, label: Option<&str>) -> String {
    match label {
        Some(label) => format!("{verb} {label}"),
        None => verb.to_string(),
    }
}
