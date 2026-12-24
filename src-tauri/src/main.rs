#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(feature = "e2e")]
mod e2e;
mod encoder;
mod wallpaper;

use encoder::Encoder;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::State;
use tauri::ipc::{InvokeBody, Request, Response};
use wallpaper::Installed;

type Result<T> = std::result::Result<T, String>;

#[derive(Default)]
struct Export(Mutex<Option<(Encoder, Target)>>);

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
enum Target {
    File { path: PathBuf },
    Wallpaper { name: String, replaces: Option<PathBuf> },
}

#[derive(Serialize)]
struct Environment {
    /// Whether this desktop can show a loop as wallpaper, given the right add-on.
    wallpaper: bool,
    /// Whether the wallpaper in use is a picture that can be opened.
    current: bool,
}

#[tauri::command(async)]
fn environment() -> Environment {
    Environment { wallpaper: wallpaper::desktop().is_some(), current: wallpaper::current_still().is_ok() }
}

/// Checks what an export needs before it starts. The error tells the user what to install.
#[tauri::command(async)]
fn ready(for_wallpaper: bool) -> Result<()> {
    encoder::ready()?;
    if for_wallpaper { wallpaper::ready() } else { Ok(()) }
}

#[tauri::command(async)]
fn current_wallpaper_name() -> Result<String> {
    let path = wallpaper::current_still()?;
    Ok(path.file_name().unwrap_or_default().to_string_lossy().into_owned())
}

#[tauri::command(async)]
fn current_wallpaper() -> Result<Response> {
    let path = wallpaper::current_still()?;
    let bytes = std::fs::read(&path).map_err(|e| format!("Could not read {}: {e}", path.display()))?;
    Ok(Response::new(bytes))
}

#[tauri::command(async)]
fn save_project(path: PathBuf, contents: String) -> Result<()> {
    std::fs::write(&path, contents).map_err(|e| format!("Could not save {}: {e}", path.display()))
}

#[tauri::command(async)]
fn export_begin(export: State<Export>, width: u32, height: u32, fps: u32, target: Target) -> Result<()> {
    let output = match &target {
        Target::File { path } => path.clone(),
        Target::Wallpaper { name, .. } => wallpaper::new_loop_path(name)?,
    };
    let encoder = Encoder::start(width, height, fps, output)?;
    // Replacing a running export drops it, which stops its ffmpeg and removes its file.
    *export.0.lock().unwrap() = Some((encoder, target));
    Ok(())
}

#[tauri::command(async)]
fn export_frame(export: State<Export>, request: Request) -> Result<()> {
    let InvokeBody::Raw(frame) = request.body() else {
        return Err("Expected raw frame data".into());
    };
    match export.0.lock().unwrap().as_mut() {
        Some((encoder, _)) => encoder.write(frame),
        None => Err("No export is running".into()),
    }
}

/// Ends an export. Returns the installed wallpaper, or nothing for a plain file.
#[tauri::command(async)]
fn export_finish(export: State<Export>) -> Result<Option<Installed>> {
    let (encoder, target) = export.0.lock().unwrap().take().ok_or("No export is running")?;
    let video = encoder.finish()?;
    match target {
        Target::File { .. } => Ok(None),
        Target::Wallpaper { replaces, .. } => wallpaper::install(&video, replaces).map(Some),
    }
}

#[tauri::command(async)]
fn export_cancel(export: State<Export>) {
    export.0.lock().unwrap().take();
}

fn main() {
    // For compositor startup files: bring the wallpaper back without opening a window.
    if std::env::args().nth(1).as_deref() == Some("--restore") {
        if let Err(error) = wallpaper::restore() {
            eprintln!("driftpaper: {error}");
            std::process::exit(1);
        }
        return;
    }

    let builder = tauri::Builder::default().manage(Export::default());

    #[cfg(not(feature = "e2e"))]
    let builder = builder.plugin(tauri_plugin_dialog::init()).invoke_handler(tauri::generate_handler![
        environment,
        ready,
        current_wallpaper_name,
        current_wallpaper,
        save_project,
        export_begin,
        export_frame,
        export_finish,
        export_cancel
    ]);

    #[cfg(feature = "e2e")]
    let builder = e2e::script(builder).invoke_handler(tauri::generate_handler![
        environment,
        ready,
        current_wallpaper_name,
        current_wallpaper,
        save_project,
        export_begin,
        export_frame,
        export_finish,
        export_cancel,
        e2e::e2e_report,
        e2e::e2e_read
    ]);

    builder.run(tauri::generate_context!()).expect("Driftpaper could not start");
}
