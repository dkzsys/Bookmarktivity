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
#[tauri::command]
fn choose_user_data_dir(
    app: tauri::AppHandle,
    browser_id: String,
) -> Result<Option<String>, String> {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSModalResponseOK, NSOpenPanel};
    use objc2_foundation::NSString;
    use std::sync::mpsc;

    let browser_name = match browser_id.as_str() {
        "edge" => "Microsoft Edge",
        "chrome" => "Google Chrome",
        "brave" => "Brave",
        "firefox" => "Firefox",
        "safari" => "Safari",
        _ => return Err("Unsupported browser source.".into()),
    };
    let purpose = match browser_id.as_str() {
        "firefox" => "folder containing profiles.ini or your profile folders",
        "safari" => "folder containing Bookmarks.plist",
        _ => "user-data folder containing your profile folders",
    };
    let (sender, receiver) = mpsc::channel();
    app.run_on_main_thread(move || {
        let result = (|| {
            let mtm = MainThreadMarker::new()
                .ok_or("Cannot open the folder picker off the main thread.")?;
            let panel = NSOpenPanel::openPanel(mtm);
            panel.setCanChooseDirectories(true);
            panel.setCanChooseFiles(false);
            panel.setAllowsMultipleSelection(false);
            let message = NSString::from_str(&format!(
                "Choose the {browser_name} {purpose}."
            ));
            panel.setMessage(Some(&message));
            if panel.runModal() != NSModalResponseOK {
                return Ok(None);
            }
            Ok(panel
                .URL()
                .and_then(|url| url.path())
                .map(|path| path.to_string()))
        })();
        let _ = sender.send(result);
    })
    .map_err(|error| error.to_string())?;
    receiver.recv().map_err(|error| error.to_string())?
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
