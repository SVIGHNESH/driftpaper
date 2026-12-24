//! Omarchy: loops go where its own themes keep them, so they also show up in
//! its background switcher. It shows the still, then plays the loop.

use super::{Result, library, run};
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

const SETTER: &str = "omarchy-theme-bg-set";

fn state() -> Result<PathBuf> {
    Ok(library::home()?.join(".local/state/omarchy/current"))
}

/// The setter, on PATH or where the package puts it (launchers may run with a short PATH).
fn setter() -> Option<PathBuf> {
    env::split_paths(&env::var_os("PATH").unwrap_or_default())
        .chain([PathBuf::from("/usr/share/omarchy/bin")])
        .map(|dir| dir.join(SETTER))
        .find(|p| p.is_file())
}

pub fn available() -> bool {
    setter().is_some() && theme_folder().is_ok()
}

/// Backgrounds the user added for the current theme.
pub fn theme_folder() -> Result<PathBuf> {
    let name = fs::read_to_string(state()?.join("theme.name"))
        .map_err(|e| format!("Could not read the current Omarchy theme: {e}"))?;
    let name = name.trim();
    if name.is_empty() || name.starts_with('.') || name.contains('/') {
        return Err(format!("Unexpected Omarchy theme name: {name}"));
    }
    Ok(library::home()?.join(".config/omarchy/backgrounds").join(name))
}

pub fn current() -> Result<PathBuf> {
    fs::canonicalize(state()?.join("background")).map_err(|e| format!("Could not find the current wallpaper: {e}"))
}

pub fn set(still: &Path) -> Result<()> {
    let setter = setter().ok_or("Omarchy's background command was not found")?;
    run(Command::new(setter).arg(still)).map(drop)
}
