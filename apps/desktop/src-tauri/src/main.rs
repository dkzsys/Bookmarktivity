#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use browser_edge::{Profile, ProfileData};
use serde::{Deserialize, Serialize};
use std::{collections::HashMap, fs, path::PathBuf};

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
    let path = preferences_path()?;
    if !path.exists() {
        return Ok(Preferences::default());
    }
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    serde_json::from_slice(&bytes).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_preferences(preferences: Preferences) -> Result<(), String> {
    let path = preferences_path()?;
    let bytes = serde_json::to_vec_pretty(&preferences).map_err(|e| e.to_string())?;
    fs::write(path, bytes).map_err(|e| e.to_string())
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
fn run_on_main<M, T, E, C, D, F>(
    current_main: C,
    dispatch: D,
    work: F,
) -> Result<T, String>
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

#[tauri::command]
fn open_bookmark(url: String) -> Result<(), String> {
    let lower = url.to_ascii_lowercase();
    if !(lower.starts_with("https://") || lower.starts_with("http://")) {
        return Err("Only HTTP and HTTPS bookmarks can be opened.".into());
    }
    open::that(url).map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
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
            open_bookmark
        ])
        .run(tauri::generate_context!())
        .expect("error while running Bookmarktivity");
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
        assert!(off_main_err
            .unwrap_err()
            .contains("off the main thread"));
    }
}
