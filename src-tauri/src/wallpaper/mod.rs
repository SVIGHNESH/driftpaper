//! Sets a rendered loop as the desktop's wallpaper.
//!
//! Every desktop plays video wallpapers differently, and most need an add-on.
//! Each module here drives the usual player for one of them.

mod gnome;
mod kde;
mod library;
mod mpvpaper;
mod omarchy;

use crate::encoder;
use serde::Serialize;
use std::env;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

type Result<T> = std::result::Result<T, String>;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Desktop {
    Omarchy,
    Kde,
    Gnome,
    /// Sway, Hyprland, niri, labwc and others that let a program draw the background.
    Layered,
}

#[derive(Serialize)]
pub struct Installed {
    still: PathBuf,
    /// Something the user has to do for the wallpaper to stay.
    note: Option<String>,
}

/// The desktop of this session, or None when it has no known way to play a loop.
pub fn desktop() -> Option<Desktop> {
    let names = env::var("XDG_CURRENT_DESKTOP").unwrap_or_default();
    let wayland = env::var_os("WAYLAND_DISPLAY").is_some_and(|v| !v.is_empty());
    recognise(&names, wayland, omarchy::available())
}

fn recognise(names: &str, wayland: bool, omarchy: bool) -> Option<Desktop> {
    // A list such as "ubuntu:GNOME".
    let names = names.to_lowercase();
    let is = |name: &str| names.split(':').any(|n| n == name);
    if omarchy && (names.is_empty() || is("hyprland")) {
        return Some(Desktop::Omarchy);
    }
    if is("kde") {
        return Some(Desktop::Kde);
    }
    // These build on parts of GNOME, but not on its shell or its extensions.
    let other = ["budgie", "x-cinnamon", "cinnamon", "mate", "unity", "pantheon"];
    if other.iter().any(|n| is(n)) {
        return None;
    }
    if is("gnome") || is("gnome-classic") {
        return Some(Desktop::Gnome);
    }
    wayland.then_some(Desktop::Layered)
}

fn current() -> Result<Desktop> {
    desktop().ok_or_else(|| "This desktop has no way to play a video wallpaper. Use Export MP4.".into())
}

/// Checks that everything needed is there, before a long render. The error says what to do.
pub fn ready() -> Result<()> {
    match current()? {
        Desktop::Omarchy => Ok(()),
        Desktop::Kde => kde::ready(),
        Desktop::Gnome => gnome::ready(),
        Desktop::Layered => mpvpaper::ready(),
    }
}

/// Where to write the next loop.
pub fn new_loop_path(name: &str) -> Result<PathBuf> {
    library::new_loop_path(&folder(current()?)?, name)
}

/// Where stills go. Their loops sit in `loops` inside it.
fn folder(desktop: Desktop) -> Result<PathBuf> {
    match desktop {
        Desktop::Omarchy => omarchy::theme_folder(),
        _ => library::own_folder(),
    }
}

/// Shows a finished loop, and tidies away the one it replaces.
pub fn install(video: &Path, replaces: Option<PathBuf>) -> Result<Installed> {
    let desktop = current()?;
    let still = library::still_for(video).ok_or("Unexpected loop path")?;
    let shown = encoder::first_frame(video, &still).and_then(|()| match desktop {
        Desktop::Omarchy => omarchy::set(&still).map(|()| None),
        Desktop::Kde => kde::set(video).map(|()| None),
        Desktop::Gnome => gnome::set(video, &still).map(|()| None),
        Desktop::Layered => mpvpaper::set(video).map(Some),
    });
    let note = shown.inspect_err(|_| library::remove(&still))?;
    if let Some(old) = replaces.filter(|old| *old != still) {
        std::thread::spawn(move || {
            // Let the desktop finish its transition away from the old one first.
            std::thread::sleep(Duration::from_secs(5));
            library::remove(&old);
        });
    }
    Ok(Installed { still, note })
}

/// The picture in use as wallpaper, where the desktop can tell.
pub fn current_still() -> Result<PathBuf> {
    let path = match current()? {
        Desktop::Omarchy => omarchy::current()?,
        Desktop::Kde => kde::current()?,
        Desktop::Gnome => gnome::current()?,
        Desktop::Layered => return Err("This desktop does not say which wallpaper it uses.".into()),
    };
    if !library::is_picture(&path) {
        return Err("The current wallpaper is not a still picture. Open one instead.".into());
    }
    Ok(path)
}

/// Starts the last wallpaper again after logging in, where nothing else does.
pub fn restore() -> Result<()> {
    match current()? {
        Desktop::Layered => mpvpaper::restore(),
        // These remember their wallpaper themselves.
        _ => Ok(()),
    }
}

/// Runs a desktop's own command line tool and returns what it printed.
fn run(command: &mut Command) -> Result<String> {
    let name = command.get_program().to_string_lossy().into_owned();
    let done = command
        // Its words are read below, so they must not be translated.
        .env("LC_ALL", "C.UTF-8")
        .output()
        .map_err(|e| format!("Could not run {name}: {e}"))?;
    if !done.status.success() {
        let error = String::from_utf8_lossy(&done.stderr);
        return Err(format!("{name} failed. {}", error.trim()));
    }
    Ok(String::from_utf8_lossy(&done.stdout).trim().to_owned())
}

/// A `file://` address, with everything but plain characters escaped.
fn file_url(path: &Path) -> String {
    use std::os::unix::ffi::OsStrExt;
    let mut url = String::from("file://");
    for &b in path.as_os_str().as_bytes() {
        if b.is_ascii_alphanumeric() || b"/-_.~".contains(&b) {
            url.push(b as char);
        } else {
            url.push_str(&format!("%{b:02X}"));
        }
    }
    url
}

fn path_from_url(url: &str) -> Option<PathBuf> {
    use std::os::unix::ffi::OsStringExt;
    let raw = url.strip_prefix("file://").unwrap_or(url).as_bytes();
    if raw.first() != Some(&b'/') {
        return None;
    }
    if !url.starts_with("file://") {
        return Some(url.into());
    }
    let mut out = Vec::new();
    let mut i = 0;
    while i < raw.len() {
        let hex = raw.get(i + 1..i + 3).and_then(|h| std::str::from_utf8(h).ok());
        match hex.and_then(|h| u8::from_str_radix(h, 16).ok()) {
            Some(b) if raw[i] == b'%' => {
                out.push(b);
                i += 3;
            }
            _ => {
                out.push(raw[i]);
                i += 1;
            }
        }
    }
    Some(std::ffi::OsString::from_vec(out).into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tells_desktops_apart() {
        let on = |names, omarchy| recognise(names, true, omarchy);
        assert_eq!(on("Hyprland", true), Some(Desktop::Omarchy));
        assert_eq!(on("Hyprland", false), Some(Desktop::Layered));
        assert_eq!(on("KDE", true), Some(Desktop::Kde));
        assert_eq!(on("ubuntu:GNOME", false), Some(Desktop::Gnome));
        assert_eq!(on("Budgie:GNOME", false), None);
        assert_eq!(on("X-Cinnamon", false), None);
        assert_eq!(on("sway:wlroots", false), Some(Desktop::Layered));
        assert_eq!(recognise("XFCE", false, false), None);
    }

    #[test]
    fn urls_survive_a_round_trip() {
        let path = Path::new("/home/a b/海 100%.mp4");
        let url = file_url(path);
        assert!(url.is_ascii() && !url.contains(' '));
        assert_eq!(path_from_url(&url).as_deref(), Some(path));
        assert_eq!(path_from_url("/plain/100%25.png"), Some("/plain/100%25.png".into()));
        assert_eq!(path_from_url("https://example.org/a.png"), None);
    }
}
