//! KDE Plasma 6, through the Smart Video Wallpaper Reborn plugin.

use super::{Result, file_url, library, path_from_url, run};
use std::env;
use std::path::{Path, PathBuf};
use std::process::Command;

const PLUGIN: &str = "luisbocanegra.smart.video.wallpaper.reborn";

pub fn ready() -> Result<()> {
    let system = env::var_os("XDG_DATA_DIRS").unwrap_or_else(|| "/usr/local/share:/usr/share".into());
    let found = env::split_paths(&system)
        .chain([library::data()?])
        .any(|dir| dir.join("plasma/wallpapers").join(PLUGIN).is_dir());
    if found {
        return Ok(());
    }
    Err("KDE needs the free \"Smart Video Wallpaper Reborn\" plugin to play this. \
         Right-click the desktop, choose Desktop and Wallpaper, then Get New Plugins, and install it. \
         Then try again."
        .into())
}

/// Runs a script inside Plasma and returns what it printed.
fn script(code: &str) -> Result<String> {
    let reply = run(Command::new("gdbus")
        .args(["call", "--session", "--dest", "org.kde.plasmashell", "--object-path", "/PlasmaShell"])
        .args(["--method", "org.kde.PlasmaShell.evaluateScript"])
        // As a quoted string, so gdbus never tries to read the script as something else.
        .arg(quote(code)))?;
    // The reply is a tuple holding one string: ('text',)
    let text = reply.trim_start_matches('(').trim_end_matches(')').trim_end_matches(',');
    Ok(text.trim_matches(['\'', '"']).replace("\\n", "\n").trim().to_owned())
}

fn quote(text: &str) -> String {
    serde_json::Value::from(text).to_string()
}

pub fn set(video: &Path) -> Result<()> {
    let videos = serde_json::json!([{ "filename": file_url(video), "enabled": true, "loop": true }]).to_string();
    let reply = script(&format!(
        "const all = desktops();
        for (const d of all) {{
            d.wallpaperPlugin = '{PLUGIN}';
            d.currentConfigGroup = ['Wallpaper', '{PLUGIN}', 'General'];
            d.writeConfig('VideoUrls', {});
            d.writeConfig('FillMode', 2);
            d.writeConfig('MuteMode', 5);
        }}
        print('set ' + all.length);",
        quote(&videos)
    ))?;
    match reply.strip_prefix("set ").and_then(|n| n.parse::<u32>().ok()) {
        Some(1..) => Ok(()),
        _ => Err(format!("Plasma did not take the wallpaper. {reply}")),
    }
}

pub fn current() -> Result<PathBuf> {
    let reply = script(
        "const d = desktops()[0];
        d.currentConfigGroup = ['Wallpaper', d.wallpaperPlugin, 'General'];
        print(d.wallpaperPlugin === 'org.kde.image' ? d.readConfig('Image') : '');",
    )?;
    path_from_url(&reply).ok_or_else(|| "Plasma is not showing a single picture.".into())
}
