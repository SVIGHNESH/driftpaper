//! Hooks for tests/e2e. Compiled only with the `e2e` feature, never in releases.

use tauri::ipc::Response;
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Builder, Wry};

/// Runs the script named by DRIFTPAPER_E2E once the page is up. The save dialog
/// is replaced by one that answers with a file in the test's home folder.
pub fn script(builder: Builder<Wry>) -> Builder<Wry> {
    let dialog = tauri::plugin::Builder::<Wry>::new("dialog").invoke_handler(tauri::generate_handler![save]).build();
    builder.plugin(dialog).on_page_load(|webview, payload| {
        if payload.event() != PageLoadEvent::Finished {
            return;
        }
        if let Some(path) = std::env::var_os("DRIFTPAPER_E2E") {
            let script = std::fs::read_to_string(path).expect("read e2e script");
            webview.eval(script).expect("run e2e script");
        }
    })
}

#[tauri::command]
fn save(options: serde_json::Value) -> String {
    let name = options["defaultPath"].as_str().expect("a suggested name");
    let home = std::env::home_dir().expect("a home folder");
    home.join(name).to_string_lossy().into_owned()
}

/// Prints a line for the runner.
#[tauri::command]
pub fn e2e_report(app: AppHandle, line: String, done: bool) {
    println!("{line}");
    if done {
        app.exit(0);
    }
}

/// Reads a file the app wrote to the test's home folder.
#[tauri::command]
pub fn e2e_read(name: String) -> Response {
    let home = std::env::home_dir().expect("a home folder");
    Response::new(std::fs::read(home.join(name)).unwrap_or_default())
}
