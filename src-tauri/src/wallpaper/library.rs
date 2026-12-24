//! The files wallpapers are made of: `name.png` with its moving twin at `loops/name.mp4`.

use super::Result;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// Marks the files this app made, the only ones it may delete.
const PREFIX: &str = "drift-";

pub fn home() -> Result<PathBuf> {
    env::home_dir().ok_or_else(|| "Could not find your home folder".into())
}

/// The user's data folder, `~/.local/share` unless they moved it.
pub fn data() -> Result<PathBuf> {
    match env::var_os("XDG_DATA_HOME").map(PathBuf::from) {
        Some(path) if path.is_absolute() => Ok(path),
        _ => Ok(home()?.join(".local/share")),
    }
}

/// Where wallpapers go on desktops without a folder of their own for them.
pub fn own_folder() -> Result<PathBuf> {
    Ok(data()?.join("driftpaper/wallpapers"))
}

pub fn is_picture(path: &Path) -> bool {
    let kind = path.extension().unwrap_or_default().to_string_lossy().to_lowercase();
    path.is_file() && ["png", "jpg", "jpeg", "webp", "bmp", "gif"].contains(&kind.as_str())
}

fn slug(name: &str) -> String {
    // Setting a wallpaper made here again must not stack prefixes and stamps.
    let name = name.strip_prefix(PREFIX).map_or(name, |rest| match rest.rsplit_once('-') {
        Some((stem, stamp)) if stamp.len() >= 10 && stamp.bytes().all(|b| b.is_ascii_digit()) => stem,
        _ => rest,
    });
    let mut out = String::new();
    for c in name.chars().flat_map(char::to_lowercase) {
        if c.is_alphanumeric() {
            out.push(c);
        } else if !out.is_empty() && !out.ends_with('-') {
            out.push('-');
        }
    }
    let out: String = out.trim_end_matches('-').chars().take(60).collect();
    if out.is_empty() { "picture".into() } else { out }
}

/// A fresh path each time: players ignore a change of contents behind a path
/// they already show.
pub fn new_loop_path(folder: &Path, name: &str) -> Result<PathBuf> {
    let loops = folder.join("loops");
    fs::create_dir_all(&loops).map_err(|e| format!("Could not create {}: {e}", loops.display()))?;
    let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
    Ok(loops.join(format!("{PREFIX}{}-{stamp}.mp4", slug(name))))
}

pub fn still_for(video: &Path) -> Option<PathBuf> {
    Some(video.parent()?.parent()?.join(video.file_stem()?).with_extension("png"))
}

/// Removes an earlier still and its loop, only if this app made them.
pub fn remove(still: &Path) {
    let Ok(own) = own_folder() else { return };
    let Ok(themes) = home().map(|h| h.join(".config/omarchy/backgrounds")) else { return };
    if !removable(still, &own, &themes) {
        return;
    }
    if let (Some(folder), Some(name)) = (still.parent(), still.file_name()) {
        let _ = fs::remove_file(folder.join("loops").join(name).with_extension("mp4"));
        let _ = fs::remove_file(still);
    }
}

fn removable(still: &Path, own: &Path, themes: &Path) -> bool {
    let name = still.file_name().and_then(|n| n.to_str()).unwrap_or_default();
    let Some(folder) = still.parent() else { return false };
    (folder == own || folder.parent() == Some(themes)) && name.starts_with(PREFIX) && name.ends_with(".png")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slugs_are_safe_file_names() {
        assert_eq!(slug("My Photo (1)"), "my-photo-1");
        assert_eq!(slug("../../etc/passwd"), "etc-passwd");
        assert_eq!(slug("***"), "picture");
        assert_eq!(slug("海の波"), "海の波");
    }

    #[test]
    fn slugs_do_not_stack() {
        assert_eq!(slug("drift-lake-1798100000"), "lake");
        assert_eq!(slug("drift-wood"), "wood");
    }

    #[test]
    fn still_sits_beside_the_loops_folder() {
        assert_eq!(still_for(Path::new("/b/nord/loops/drift-a-1.mp4")), Some("/b/nord/drift-a-1.png".into()));
    }

    #[test]
    fn removes_nothing_but_its_own_files() {
        let ok = |p| removable(Path::new(p), Path::new("/d/wallpapers"), Path::new("/o/backgrounds"));
        assert!(ok("/d/wallpapers/drift-a-1.png"));
        assert!(ok("/o/backgrounds/nord/drift-a-1.png"));
        assert!(!ok("/o/backgrounds/nord/holiday.png"));
        assert!(!ok("/o/backgrounds/drift-a-1.png"));
        assert!(!ok("/home/me/drift-a-1.png"));
        assert!(!ok("/d/wallpapers/../drift-a-1.png"));
    }
}
