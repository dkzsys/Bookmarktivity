#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod local_store;
#[cfg(target_os = "macos")]
mod menu;

use browser_edge::{Profile, ProfileData};
use local_store::{ClashChoice, CopyCounts, CopyNode, History, LocalStore, MoveCounts};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::Mutex,
};

#[derive(Default, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum Theme {
    #[default]
    Light,
    Dark,
}

#[derive(Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Preferences {
    enabled_profile_ids: Vec<String>,
    edge_user_data_dir: Option<String>,
    #[serde(default)]
    chrome_user_data_dir: Option<String>,
    #[serde(default)]
    brave_user_data_dir: Option<String>,
    #[serde(default)]
    firefox_user_data_dir: Option<String>,
    #[serde(default)]
    safari_user_data_dir: Option<String>,
    #[serde(default)]
    shortcuts: HashMap<String, String>,
    #[serde(default)]
    theme: Theme,
    /// The local folder Copy To used last, offered first next time.
    #[serde(default)]
    copy_target_id: Option<String>,
    /// Profile groups in the user's order; ids not currently found are kept.
    #[serde(default)]
    profile_order: Vec<String>,
    /// Local and the browsers in the user's order; each browser's profiles stay together.
    #[serde(default)]
    browser_order: Vec<String>,
    /// Set only in a load that had to set a damaged file aside; never read from or written to disk.
    #[serde(skip_deserializing, skip_serializing_if = "Option::is_none")]
    recovery_notice: Option<String>,
}

fn preferences_path() -> Result<PathBuf, String> {
    let dir = dirs::config_dir()
        .ok_or_else(|| "Cannot find the application configuration directory.".to_string())?
        .join("Bookmarktivity");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("preferences.json"))
}

#[tauri::command]
fn load_preferences() -> Result<Preferences, String> {
    load_preferences_from(&preferences_path()?)
}

/// Reads preferences. A file that cannot be parsed is renamed to `preferences.corrupt.json`
/// and defaults are returned with a notice, so the damaged copy is kept for recovery and the
/// next save cannot silently replace it. Failures to read the file are still errors.
fn load_preferences_from(path: &Path) -> Result<Preferences, String> {
    let bytes = match fs::read(path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Ok(Preferences::default())
        }
        Err(error) => return Err(error.to_string()),
    };
    match serde_json::from_slice(&bytes) {
        Ok(preferences) => Ok(preferences),
        Err(parse_error) => {
            let aside = path.with_file_name("preferences.corrupt.json");
            fs::rename(path, &aside).map_err(|error| {
                format!("The preferences file is damaged ({parse_error}) and could not be set aside: {error}")
            })?;
            Ok(Preferences {
                recovery_notice: Some(format!(
                    "Your saved settings could not be read, so Bookmarktivity started with default settings. The damaged file was kept as {}.",
                    aside.display()
                )),
                ..Preferences::default()
            })
        }
    }
}

#[tauri::command]
fn save_preferences(preferences: Preferences) -> Result<(), String> {
    let path = preferences_path()?;
    let bytes = serde_json::to_vec_pretty(&preferences).map_err(|e| e.to_string())?;
    write_atomic(&path, &bytes)
}

/// Replaces `path` with `bytes` so that a crash or forced quit leaves either the old file or the
/// new one, never a partly written file: write a temporary file beside it, flush it to disk, then
/// rename it over the original.
fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let file_name = path
        .file_name()
        .ok_or_else(|| "The file path has no file name.".to_string())?;
    let mut temp_name = file_name.to_os_string();
    temp_name.push(".tmp");
    let temp = path.with_file_name(temp_name);
    let result = (|| {
        let mut file = fs::File::create(&temp)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        fs::rename(&temp, path)
    })();
    if let Err(error) = result {
        let _ = fs::remove_file(&temp);
        return Err(error.to_string());
    }
    // Make the rename itself durable. Directories cannot be opened this way on Windows.
    #[cfg(unix)]
    if let Some(dir) = path.parent() {
        if let Ok(dir) = fs::File::open(dir) {
            let _ = dir.sync_all();
        }
    }
    Ok(())
}

// Profile discovery and reads touch the disk, so they run off the main thread.
#[tauri::command(async)]
fn discover_profiles(
    browser_id: String,
    user_data_dir: Option<String>,
) -> Result<Vec<Profile>, String> {
    match browser_id.as_str() {
        "edge" => browser_edge::discover(user_data_dir.as_deref()),
        "chrome" => browser_chrome::discover(user_data_dir.as_deref()),
        "brave" => browser_brave::discover(user_data_dir.as_deref()),
        "firefox" => browser_firefox::discover(user_data_dir.as_deref()),
        "safari" => browser_safari::discover(user_data_dir.as_deref()),
        _ => Err("Unsupported browser source.".into()),
    }
}

#[cfg(target_os = "macos")]
fn folder_picker_message(browser_id: &str) -> Result<String, String> {
    let browser_name = match browser_id {
        "edge" => "Microsoft Edge",
        "chrome" => "Google Chrome",
        "brave" => "Brave",
        "firefox" => "Firefox",
        "safari" => "Safari",
        _ => return Err("Unsupported browser source.".into()),
    };
    let purpose = match browser_id {
        "firefox" => "folder containing profiles.ini or your profile folders",
        "safari" => "folder containing Bookmarks.plist",
        _ => "user-data folder containing your profile folders",
    };
    Ok(format!("Choose the {browser_name} {purpose}."))
}

/// Runs UI work on the macOS main thread. If already on the main thread, runs inline so
/// queuing onto the main run loop and waiting on a channel cannot deadlock.
#[cfg(target_os = "macos")]
fn run_on_main<M, T, E, C, D, F>(current_main: C, dispatch: D, work: F) -> Result<T, String>
where
    M: 'static,
    T: Send + 'static,
    E: std::fmt::Display,
    C: Fn() -> Option<M> + Send + 'static,
    D: FnOnce(Box<dyn FnOnce() + Send>) -> Result<(), E>,
    F: FnOnce(M) -> Result<T, String> + Send + 'static,
{
    if let Some(marker) = current_main() {
        return work(marker);
    }
    let (sender, receiver) = std::sync::mpsc::channel();
    dispatch(Box::new(move || {
        let result = current_main()
            .ok_or_else(|| "Cannot open the folder picker off the main thread.".to_string())
            .and_then(work);
        let _ = sender.send(result);
    }))
    .map_err(|error| error.to_string())?;
    receiver.recv().map_err(|error| error.to_string())?
}

// Async so waiting for the macOS open panel on the main thread never blocks the main thread.
#[cfg(target_os = "macos")]
#[tauri::command(async)]
fn choose_user_data_dir(
    app: tauri::AppHandle,
    browser_id: String,
) -> Result<Option<String>, String> {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSModalResponseOK, NSOpenPanel};
    use objc2_foundation::NSString;

    let prompt = folder_picker_message(&browser_id)?;
    run_on_main(
        MainThreadMarker::new,
        |task| app.run_on_main_thread(task),
        move |mtm| {
            let panel = NSOpenPanel::openPanel(mtm);
            panel.setCanChooseDirectories(true);
            panel.setCanChooseFiles(false);
            panel.setAllowsMultipleSelection(false);
            let message = NSString::from_str(&prompt);
            panel.setMessage(Some(&message));
            if panel.runModal() != NSModalResponseOK {
                return Ok(None);
            }
            Ok(panel
                .URL()
                .and_then(|url| url.path())
                .map(|path| path.to_string()))
        },
    )
}

#[cfg(target_os = "macos")]
#[tauri::command]
fn open_full_disk_access_settings() -> Result<(), String> {
    open::that(
        "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_AllFiles",
    )
    .map_err(|error| format!("Cannot open Full Disk Access settings: {error}"))
}

#[tauri::command(async)]
fn read_profile(profile_id: String) -> Result<ProfileData, String> {
    let preferences = load_preferences()?;
    if !preferences
        .enabled_profile_ids
        .iter()
        .any(|id| id == &profile_id)
    {
        return Err("Enable this profile before reading it.".into());
    }
    let (browser_id, _, _): (String, String, String) =
        serde_json::from_str(&profile_id).map_err(|_| "Invalid profile identity.".to_string())?;
    match browser_id.as_str() {
        "edge" => {
            browser_edge::read_profile(&profile_id, preferences.edge_user_data_dir.as_deref())
        }
        "chrome" => {
            browser_chrome::read_profile(&profile_id, preferences.chrome_user_data_dir.as_deref())
        }
        "brave" => {
            browser_brave::read_profile(&profile_id, preferences.brave_user_data_dir.as_deref())
        }
        "firefox" => {
            browser_firefox::read_profile(&profile_id, preferences.firefox_user_data_dir.as_deref())
        }
        "safari" => {
            browser_safari::read_profile(&profile_id, preferences.safari_user_data_dir.as_deref())
        }
        _ => Err("Unsupported browser source.".into()),
    }
}

/// Lets an explicit re-read ask the OS again for keys whose lookup failed earlier, such as a
/// declined Keychain prompt. Async so a lookup still in progress doesn't block the UI thread.
#[tauri::command(async)]
fn retry_key_access() {
    browser_chromium::forget_key_failures();
}

/// The local-folder store, opened on first use. A failed open is retried on the next read, so a
/// user who restores a backup can recover without restarting the app.
#[derive(Default)]
struct LocalState(Mutex<Option<LocalStore>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LocalChange {
    /// The created or changed item.
    id: Option<String>,
    /// Every local folder and bookmark after the change.
    data: ProfileData,
    /// What Undo and Redo would do next.
    history: History,
    /// Whether this change can be undone (it altered something).
    recorded: bool,
}

/// What an undo or redo did, and every local folder and bookmark after it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LocalUndo {
    label: String,
    /// The change's main item, if it is there afterwards.
    id: Option<String>,
    data: ProfileData,
    history: History,
}

fn local_store_path() -> Result<PathBuf, String> {
    Ok(dirs::data_dir()
        .ok_or_else(|| "Cannot find the application data directory.".to_string())?
        .join("Bookmarktivity")
        .join(local_store::FILE_NAME))
}

fn with_local_store<T>(
    state: &LocalState,
    work: impl FnOnce(&mut LocalStore) -> Result<T, String>,
) -> Result<T, String> {
    let mut guard = state
        .0
        .lock()
        .map_err(|_| "The local folders are unavailable.".to_string())?;
    if guard.is_none() {
        let path = local_store_path()?;
        let store = LocalStore::open(&path)?;
        if let Some(dir) = path.parent() {
            // A failed backup must not keep the user from their folders.
            if let Err(error) = store.backup_daily(&dir.join(local_store::BACKUP_DIR)) {
                eprintln!("Local folders backup failed: {error}");
            }
        }
        *guard = Some(store);
    }
    work(guard.as_mut().expect("store was just opened"))
}

/// Shows what Undo and Redo would do next in the macOS Edit menu.
fn show_history(app: &tauri::AppHandle, history: &History) {
    #[cfg(target_os = "macos")]
    menu::show_history(app, history);
    #[cfg(not(target_os = "macos"))]
    let _ = (app, history);
}

fn local_change(
    app: &tauri::AppHandle,
    state: &LocalState,
    work: impl FnOnce(&mut LocalStore) -> Result<Option<String>, String>,
) -> Result<LocalChange, String> {
    with_local_store(state, |store| {
        let id = work(store)?;
        let history = store.history();
        show_history(app, &history);
        Ok(LocalChange {
            id,
            data: store.read()?,
            history,
            recorded: store.recorded(),
        })
    })
}

#[tauri::command(async)]
fn local_read(state: tauri::State<LocalState>) -> Result<ProfileData, String> {
    with_local_store(&state, |store| store.read())
}

#[tauri::command(async)]
fn local_create_folder(
    app: tauri::AppHandle,
    state: tauri::State<LocalState>,
    parent_id: Option<String>,
    name: String,
) -> Result<LocalChange, String> {
    local_change(&app, &state, |store| {
        store.create_folder(parent_id.as_deref(), &name).map(Some)
    })
}

#[tauri::command(async)]
fn local_add(
    app: tauri::AppHandle,
    state: tauri::State<LocalState>,
    parent_id: String,
    name: String,
    url: String,
) -> Result<LocalChange, String> {
    local_change(&app, &state, |store| {
        store.add_bookmark(&parent_id, &name, &url).map(Some)
    })
}

#[tauri::command(async)]
fn local_rename(
    app: tauri::AppHandle,
    state: tauri::State<LocalState>,
    id: String,
    name: String,
) -> Result<LocalChange, String> {
    local_change(&app, &state, |store| {
        store.rename(&id, &name).map(|()| Some(id.clone()))
    })
}

#[tauri::command(async)]
fn local_update(
    app: tauri::AppHandle,
    state: tauri::State<LocalState>,
    id: String,
    name: String,
    url: String,
) -> Result<LocalChange, String> {
    local_change(&app, &state, |store| {
        store
            .update_bookmark(&id, &name, &url)
            .map(|()| Some(id.clone()))
    })
}

#[tauri::command(async)]
fn local_delete(
    app: tauri::AppHandle,
    state: tauri::State<LocalState>,
    id: String,
) -> Result<LocalChange, String> {
    local_change(&app, &state, |store| store.delete(&id).map(|()| None))
}

#[tauri::command(async)]
fn local_discard(
    app: tauri::AppHandle,
    state: tauri::State<LocalState>,
    id: String,
) -> Result<LocalChange, String> {
    local_change(&app, &state, |store| store.discard(&id).map(|()| None))
}

fn local_history_step(
    app: &tauri::AppHandle,
    state: &LocalState,
    redo: bool,
) -> Result<LocalUndo, String> {
    with_local_store(state, |store| {
        let undone = if redo { store.redo() } else { store.undo() }?;
        let history = store.history();
        show_history(app, &history);
        Ok(LocalUndo {
            label: undone.label,
            id: undone.id,
            data: store.read()?,
            history,
        })
    })
}

#[tauri::command(async)]
fn local_undo(app: tauri::AppHandle, state: tauri::State<LocalState>) -> Result<LocalUndo, String> {
    local_history_step(&app, &state, false)
}

#[tauri::command(async)]
fn local_redo(app: tauri::AppHandle, state: tauri::State<LocalState>) -> Result<LocalUndo, String> {
    local_history_step(&app, &state, true)
}

/// The outcome of a copy and every local folder and bookmark after it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LocalCopy {
    #[serde(flatten)]
    counts: CopyCounts,
    data: ProfileData,
    history: History,
    recorded: bool,
}

#[tauri::command(async)]
fn local_copy(
    app: tauri::AppHandle,
    state: tauri::State<LocalState>,
    target_id: Option<String>,
    nodes: Vec<CopyNode>,
    clashes: HashMap<usize, ClashChoice>,
) -> Result<LocalCopy, String> {
    with_local_store(&state, |store| {
        let counts = store.copy(target_id.as_deref(), &nodes, &clashes)?;
        let history = store.history();
        show_history(&app, &history);
        Ok(LocalCopy {
            counts,
            data: store.read()?,
            history,
            recorded: store.recorded(),
        })
    })
}

/// The outcome of a move and every local folder and bookmark after it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LocalMove {
    #[serde(flatten)]
    counts: MoveCounts,
    data: ProfileData,
    history: History,
    recorded: bool,
}

#[tauri::command(async)]
fn local_move(
    app: tauri::AppHandle,
    state: tauri::State<LocalState>,
    target_id: Option<String>,
    ids: Vec<String>,
    clashes: HashMap<usize, ClashChoice>,
) -> Result<LocalMove, String> {
    with_local_store(&state, |store| {
        let counts = store.move_items(target_id.as_deref(), &ids, &clashes)?;
        let history = store.history();
        show_history(&app, &history);
        Ok(LocalMove {
            counts,
            data: store.read()?,
            history,
            recorded: store.recorded(),
        })
    })
}

#[tauri::command]
fn open_bookmark(url: String) -> Result<(), String> {
    let lower = url.to_ascii_lowercase();
    if !(lower.starts_with("https://") || lower.starts_with("http://")) {
        return Err("Only HTTP and HTTPS bookmarks can be opened.".into());
    }
    open::that(url).map_err(|e| e.to_string())
}

fn main() {
    let builder = tauri::Builder::default().manage(LocalState::default());
    #[cfg(target_os = "macos")]
    let builder = builder
        .menu(menu::build)
        .on_menu_event(|app, event| menu::handle_event(app, event.id().as_ref()));
    builder
        .invoke_handler(tauri::generate_handler![
            load_preferences,
            save_preferences,
            discover_profiles,
            #[cfg(target_os = "macos")]
            choose_user_data_dir,
            #[cfg(target_os = "macos")]
            open_full_disk_access_settings,
            read_profile,
            retry_key_access,
            open_bookmark,
            local_read,
            local_create_folder,
            local_add,
            local_rename,
            local_update,
            local_delete,
            local_copy,
            local_undo,
            local_redo,
            local_discard,
            local_move
        ])
        .run(tauri::generate_context!())
        .expect("error while running Bookmarktivity");
}

#[cfg(test)]
mod preferences_tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "bookmarktivity-{name}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn creates_and_replaces_the_file_without_leaving_a_temporary_file() {
        let dir = temp_dir("atomic-replace");
        let path = dir.join("preferences.json");
        write_atomic(&path, b"first").unwrap();
        write_atomic(&path, b"second, longer contents").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"second, longer contents");
        assert!(!dir.join("preferences.json.tmp").exists());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn keeps_the_previous_file_when_the_write_fails() {
        let dir = temp_dir("atomic-failure");
        let path = dir.join("preferences.json");
        write_atomic(&path, b"{\"theme\":\"dark\"}").unwrap();
        // A directory where the temporary file belongs makes creating it fail.
        fs::create_dir(dir.join("preferences.json.tmp")).unwrap();
        assert!(write_atomic(&path, b"new").is_err());
        assert_eq!(fs::read(&path).unwrap(), b"{\"theme\":\"dark\"}");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn missing_preferences_load_as_defaults() {
        let dir = temp_dir("load-missing");
        let loaded = load_preferences_from(&dir.join("preferences.json")).unwrap();
        assert!(loaded.enabled_profile_ids.is_empty());
        assert!(loaded.recovery_notice.is_none());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn damaged_preferences_are_set_aside_and_defaults_returned_with_a_notice() {
        let dir = temp_dir("load-damaged");
        let path = dir.join("preferences.json");
        fs::write(&path, b"{\"enabledProfileIds\": [\"a\"").unwrap();
        let loaded = load_preferences_from(&path).unwrap();
        assert!(loaded.enabled_profile_ids.is_empty());
        let notice = loaded.recovery_notice.unwrap();
        assert!(notice.contains("preferences.corrupt.json"));
        assert!(!path.exists());
        assert_eq!(
            fs::read(dir.join("preferences.corrupt.json")).unwrap(),
            b"{\"enabledProfileIds\": [\"a\""
        );
        // The notice is never written back to disk.
        let saved = serde_json::to_string(&load_preferences_from(&path).unwrap()).unwrap();
        assert!(!saved.contains("recovery"));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn saved_preferences_load_back() {
        let dir = temp_dir("atomic-preferences");
        let path = dir.join("preferences.json");
        let preferences = Preferences {
            enabled_profile_ids: vec!["profile".into()],
            theme: Theme::Dark,
            ..Preferences::default()
        };
        write_atomic(&path, &serde_json::to_vec_pretty(&preferences).unwrap()).unwrap();
        let loaded = load_preferences_from(&path).unwrap();
        assert_eq!(loaded.enabled_profile_ids, vec!["profile".to_string()]);
        assert!(matches!(loaded.theme, Theme::Dark));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn preferences_without_profile_order_load_with_an_empty_order() {
        let dir = temp_dir("profile-order-missing");
        let path = dir.join("preferences.json");
        fs::write(
            &path,
            br#"{"enabledProfileIds":["a"],"edgeUserDataDir":null}"#,
        )
        .unwrap();
        assert!(load_preferences_from(&path)
            .unwrap()
            .profile_order
            .is_empty());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn preferences_without_browser_order_load_with_an_empty_one() {
        let dir = temp_dir("browser-order-missing");
        let path = dir.join("preferences.json");
        fs::write(&path, br#"{"enabledProfileIds":[],"edgeUserDataDir":null}"#).unwrap();
        assert!(load_preferences_from(&path)
            .unwrap()
            .browser_order
            .is_empty());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn browser_order_round_trips() {
        let dir = temp_dir("browser-order-saved");
        let path = dir.join("preferences.json");
        let preferences = Preferences {
            browser_order: vec!["chrome".into(), "local".into()],
            ..Preferences::default()
        };
        write_atomic(&path, &serde_json::to_vec_pretty(&preferences).unwrap()).unwrap();
        assert_eq!(
            load_preferences_from(&path).unwrap().browser_order,
            vec!["chrome".to_string(), "local".to_string()]
        );
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn profile_order_round_trips() {
        let dir = temp_dir("profile-order-saved");
        let path = dir.join("preferences.json");
        let preferences = Preferences {
            profile_order: vec!["local".into(), "a".into()],
            ..Preferences::default()
        };
        write_atomic(&path, &serde_json::to_vec_pretty(&preferences).unwrap()).unwrap();
        assert_eq!(
            load_preferences_from(&path).unwrap().profile_order,
            vec!["local".to_string(), "a".to_string()]
        );
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn the_last_copy_target_is_kept_and_older_files_still_load() {
        let dir = temp_dir("copy-target-preferences");
        let path = dir.join("preferences.json");
        fs::write(&path, br#"{"enabledProfileIds":[],"edgeUserDataDir":null}"#).unwrap();
        assert_eq!(load_preferences_from(&path).unwrap().copy_target_id, None);
        let preferences = Preferences {
            copy_target_id: Some("target".into()),
            ..Preferences::default()
        };
        write_atomic(&path, &serde_json::to_vec_pretty(&preferences).unwrap()).unwrap();
        let text = fs::read_to_string(&path).unwrap();
        assert!(text.contains(r#""copyTargetId": "target""#));
        assert_eq!(
            load_preferences_from(&path)
                .unwrap()
                .copy_target_id
                .as_deref(),
            Some("target")
        );
        fs::remove_dir_all(dir).unwrap();
    }
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;
    use std::sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Arc,
    };
    use std::thread;

    #[test]
    fn builds_folder_picker_prompt_for_supported_browsers() {
        assert_eq!(
            folder_picker_message("edge").unwrap(),
            "Choose the Microsoft Edge user-data folder containing your profile folders."
        );
        assert_eq!(
            folder_picker_message("chrome").unwrap(),
            "Choose the Google Chrome user-data folder containing your profile folders."
        );
        assert_eq!(
            folder_picker_message("brave").unwrap(),
            "Choose the Brave user-data folder containing your profile folders."
        );
        assert_eq!(
            folder_picker_message("firefox").unwrap(),
            "Choose the Firefox folder containing profiles.ini or your profile folders."
        );
        assert_eq!(
            folder_picker_message("safari").unwrap(),
            "Choose the Safari folder containing Bookmarks.plist."
        );
        assert!(folder_picker_message("unknown").is_err());
    }

    #[test]
    fn runs_inline_when_already_on_main_thread_without_deadlocking() {
        let dispatched = Arc::new(AtomicBool::new(false));
        let dispatched_flag = Arc::clone(&dispatched);

        // If `run_on_main` tried to queue onto a run loop owned by the calling thread and wait
        // on a channel, this single-threaded dispatcher would deadlock.
        let result = run_on_main(
            || Some(()),
            move |_task| -> Result<(), &'static str> {
                dispatched_flag.store(true, Ordering::SeqCst);
                Ok(())
            },
            |()| Ok(Some("/tmp/chosen".to_string())),
        );

        assert_eq!(result, Ok(Some("/tmp/chosen".to_string())));
        assert!(!dispatched.load(Ordering::SeqCst));
    }

    #[test]
    fn dispatches_to_main_thread_when_called_from_worker_thread() {
        let (queue_tx, queue_rx) = mpsc::channel::<Box<dyn FnOnce() + Send>>();
        let main_handle = thread::spawn(move || {
            if let Ok(task) = queue_rx.recv() {
                task();
            }
        });
        let main_thread_id = main_handle.thread().id();

        let result = run_on_main(
            move || (thread::current().id() == main_thread_id).then_some(main_thread_id),
            move |task| queue_tx.send(task),
            move |marker_thread| {
                assert_eq!(marker_thread, main_thread_id);
                Ok(Some("/tmp/worker-chosen".to_string()))
            },
        );

        main_handle.join().unwrap();
        assert_eq!(result, Ok(Some("/tmp/worker-chosen".to_string())));
    }

    #[test]
    fn reports_dispatch_and_off_main_thread_failures() {
        let dispatch_err = run_on_main(
            || None::<()>,
            |_task| Err("event loop closed"),
            |()| Ok(None::<String>),
        );
        assert_eq!(dispatch_err, Err("event loop closed".to_string()));

        let off_main_err = run_on_main(
            || None::<()>,
            |task| -> Result<(), &'static str> {
                task();
                Ok(())
            },
            |()| Ok(None::<String>),
        );
        assert!(off_main_err.unwrap_err().contains("off the main thread"));
    }
}
