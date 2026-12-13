use std::fs;
use std::path::PathBuf;

use tauri::{AppHandle, Manager};

/// Saved scenes live in the OS's per-app data folder, e.g. on Linux
/// `~/.local/share/dev.playground.threejs/scenes/`.
fn scenes_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("no app data dir: {e}"))?
        .join("scenes");
    fs::create_dir_all(&dir).map_err(|e| format!("can't create {}: {e}", dir.display()))?;
    Ok(dir)
}

/// The frontend picks the name, so never trust it as a path: letters, digits, `-` and `_` only.
/// Otherwise a name like `../../.bashrc` could write anywhere the user can.
fn scene_path(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    let valid = !name.is_empty()
        && name.len() <= 64
        && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if !valid {
        return Err(format!("invalid scene name {name:?}: use letters, digits, - and _"));
    }
    Ok(scenes_dir(app)?.join(format!("{name}.json")))
}

/// `#[tauri::command]` makes a Rust function callable from JavaScript:
/// `invoke("save_scene", { name, json })`. Arguments and results are converted via JSON;
/// returning `Err` rejects the JavaScript promise with the message.
#[tauri::command]
fn save_scene(app: AppHandle, name: String, json: String) -> Result<String, String> {
    // Refuse anything that isn't JSON, so a bug in the frontend can't write garbage files.
    serde_json::from_str::<serde_json::Value>(&json).map_err(|e| format!("not valid JSON: {e}"))?;
    let path = scene_path(&app, &name)?;
    fs::write(&path, json).map_err(|e| format!("can't write {}: {e}", path.display()))?;
    Ok(path.display().to_string())
}

#[tauri::command]
fn load_scene(app: AppHandle, name: String) -> Result<String, String> {
    let path = scene_path(&app, &name)?;
    fs::read_to_string(&path).map_err(|e| format!("can't read {}: {e}", path.display()))
}

#[tauri::command]
fn list_scenes(app: AppHandle) -> Result<Vec<String>, String> {
    let mut names: Vec<String> = fs::read_dir(scenes_dir(&app)?)
        .map_err(|e| e.to_string())?
        .filter_map(|entry| {
            let path = entry.ok()?.path();
            (path.extension()? == "json").then(|| path.file_stem()?.to_str().map(String::from))?
        })
        .collect();
    names.sort();
    Ok(names)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Every command the frontend may call must be listed here...
        .invoke_handler(tauri::generate_handler![save_scene, load_scene, list_scenes])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
