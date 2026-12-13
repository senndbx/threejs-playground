fn main() {
    // Opt into permissions for our own commands. Without an app manifest every command in
    // generate_handler! is callable from any window; with it, each one must be allowed in a
    // capability file (capabilities/default.json), the same way plugin permissions work.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&["save_scene", "load_scene", "list_scenes"]),
    ))
    .expect("failed to run tauri-build");
}
