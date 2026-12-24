//! GNOME, through the Hanabi extension.

use super::{Result, file_url, library, path_from_url, run};
use std::path::{Path, PathBuf};
use std::process::Command;

const EXTENSION: &str = "hanabi-extension@jeffshee.github.io";
const SCHEMA: &str = "io.github.jeffshee.hanabi-extension";
const BACKGROUND: &str = "org.gnome.desktop.background";

pub fn ready() -> Result<()> {
    let info = run(Command::new("gnome-extensions").args(["info", EXTENSION])).unwrap_or_default();
    let state = info.lines().find_map(|l| l.trim().strip_prefix("State: ")).unwrap_or_default();
    match state {
        "ACTIVE" | "ENABLED" => Ok(()),
        "OUT OF DATE" => Err("Your Hanabi extension does not support this version of GNOME yet. \
             Look for an update at github.com/jeffshee/gnome-ext-hanabi, or use Export MP4."
            .into()),
        "" => Err("GNOME needs the free Hanabi extension to play this. \
             Install it from github.com/jeffshee/gnome-ext-hanabi, log out and in, then try again."
            .into()),
        _ => Err("The Hanabi extension is installed but not running. \
             Turn it on in the Extensions app, then try again."
            .into()),
    }
}

/// Hanabi's settings may be described only inside the extension's own folder.
fn hanabi() -> Command {
    let mut command = Command::new("gsettings");
    let own = [library::data().unwrap_or_default(), "/usr/share".into()]
        .map(|dir| dir.join("gnome-shell/extensions").join(EXTENSION).join("schemas"))
        .into_iter()
        .find(|dir| dir.join("gschemas.compiled").is_file());
    if let Some(dir) = own {
        command.arg("--schemadir").arg(dir);
    }
    command
}

/// As a quoted value, so a path is never read as anything but text.
fn text(value: &str) -> String {
    serde_json::Value::from(value).to_string()
}

pub fn set(video: &Path, still: &Path) -> Result<()> {
    // The still shows until the video starts, and in the overview.
    let picture = text(&file_url(still));
    for key in ["picture-uri", "picture-uri-dark"] {
        run(Command::new("gsettings").args(["set", BACKGROUND, key, &picture]))?;
    }
    run(Command::new("gsettings").args(["set", BACKGROUND, "picture-options", "zoom"]))?;
    run(hanabi().args(["set", SCHEMA, "mute", "true"]))?;
    // Gtk.ContentFit.COVER. Its default leaves bars when the picture is not shaped like the screen.
    run(hanabi().args(["set", SCHEMA, "content-fit", "2"]))?;
    run(hanabi().args(["set", SCHEMA, "video-path", &text(&video.to_string_lossy())]))?;
    Ok(())
}

pub fn current() -> Result<PathBuf> {
    let scheme = run(Command::new("gsettings").args(["get", "org.gnome.desktop.interface", "color-scheme"]));
    let key = if scheme.is_ok_and(|s| s.contains("prefer-dark")) { "picture-uri-dark" } else { "picture-uri" };
    let value = run(Command::new("gsettings").args(["get", BACKGROUND, key]))?;
    path_from_url(value.trim_matches(['\'', '"'])).ok_or_else(|| "GNOME is not showing a picture.".into())
}
