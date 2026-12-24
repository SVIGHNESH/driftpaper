//! Sway, Hyprland, niri and other compositors with layer-shell, through mpvpaper.
//!
//! Nothing in these sessions owns the wallpaper, so this starts the player
//! itself and remembers what it played for `--restore`.

use super::{Result, library};
use std::env;
use std::fs;
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::Duration;

const PLAYER: &str = "mpvpaper";

pub fn ready() -> Result<()> {
    // Listing the outputs also proves the compositor lets it draw a background.
    match Command::new(PLAYER).arg("--help-output").stdin(Stdio::null()).output() {
        Err(_) => Err("Install mpvpaper to play this as your wallpaper, then try again. \
             Most distributions have it as a package; the source is at github.com/GhostNaN/mpvpaper."
            .into()),
        Ok(done) if !done.status.success() => {
            Err("This desktop does not let mpvpaper draw the wallpaper. Use Export MP4.".into())
        }
        Ok(_) => Ok(()),
    }
}

/// Remembers the loop to start after logging in.
fn choice() -> Result<PathBuf> {
    Ok(library::own_folder()?.join("current"))
}

/// Plays a loop. Returns how to make it come back after logging in.
pub fn set(video: &Path) -> Result<String> {
    play(video)?;
    let choice = choice()?;
    fs::write(&choice, video.to_string_lossy().as_bytes())
        .map_err(|e| format!("Could not save {}: {e}", choice.display()))?;
    let app = env::current_exe().map_or("driftpaper".into(), |p| p.to_string_lossy().into_owned());
    Ok(format!(
        "To bring it back each time you log in, add this command to your compositor's startup:\n{app} --restore"
    ))
}

pub fn restore() -> Result<()> {
    let video = fs::read_to_string(choice()?).map_err(|_| "No wallpaper has been set yet")?;
    let video = PathBuf::from(video);
    if !video.is_file() {
        return Err(format!("{} is gone. Set a wallpaper again.", video.display()));
    }
    play(&video)
}

fn play(video: &Path) -> Result<()> {
    let old = players();
    // A file, not a pipe: writing to a pipe nobody reads would end the player when this app closes.
    let log = library::own_folder()?.join("mpvpaper.log");
    let output = fs::File::create(&log).map_err(|e| format!("Could not create {}: {e}", log.display()))?;
    let mut child = Command::new(PLAYER)
        // Pauses while windows cover it.
        .args(["--auto-pause", "--mpv-options"])
        .arg("no-audio loop-file=inf msg-level=all=error panscan=1.0 hwdec=auto-safe")
        .arg("ALL")
        .arg(video)
        // Its own group, so closing this app or its terminal leaves it playing.
        .process_group(0)
        .stdin(Stdio::null())
        .stdout(output.try_clone().map_or(Stdio::null(), Stdio::from))
        .stderr(output)
        .spawn()
        .map_err(|e| format!("Could not start mpvpaper: {e}"))?;
    std::thread::sleep(Duration::from_millis(1200));
    if let Ok(Some(_)) = child.try_wait() {
        let log = fs::read_to_string(&log).unwrap_or_default();
        return Err(format!("mpvpaper stopped. {}", log.lines().last().unwrap_or_default()));
    }
    // The new one is up, so the desktop is never bare.
    for pid in old {
        let _ = Command::new("kill").arg(pid.to_string()).status();
    }
    std::thread::spawn(move || child.wait());
    Ok(())
}

/// Players showing a loop from this app. Others are the user's own.
fn players() -> Vec<u32> {
    let Ok(folder) = library::own_folder() else { return Vec::new() };
    let Ok(processes) = fs::read_dir("/proc") else { return Vec::new() };
    processes
        .flatten()
        .filter_map(|entry| {
            let pid = entry.file_name().to_str()?.parse().ok()?;
            let line = fs::read(entry.path().join("cmdline")).ok()?;
            plays_from(&line, &folder).then_some(pid)
        })
        .collect()
}

/// Whether a command line, as /proc shows it, is mpvpaper playing something in `folder`.
fn plays_from(line: &[u8], folder: &Path) -> bool {
    let words: Vec<_> = line.split(|b| *b == 0).filter(|w| !w.is_empty()).map(String::from_utf8_lossy).collect();
    let (Some(program), Some(last)) = (words.first(), words.last()) else { return false };
    Path::new(program.as_ref()).file_name().is_some_and(|n| n == PLAYER) && Path::new(last.as_ref()).starts_with(folder)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_stops_its_own_players() {
        let folder = Path::new("/d/wallpapers");
        assert!(plays_from(b"/usr/bin/mpvpaper\0ALL\0/d/wallpapers/loops/drift-a-1.mp4\0", folder));
        assert!(!plays_from(b"mpvpaper\0ALL\0/home/me/film.mp4\0", folder));
        assert!(!plays_from(b"mpv\0/d/wallpapers/loops/drift-a-1.mp4\0", folder));
        assert!(!plays_from(b"", folder));
    }
}
