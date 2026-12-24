//! Drives the wallpaper backends without a window, to test them inside other desktops.
//!
//!     cargo build --example wallpaper
//!     wallpaper which | ready | current | restore | set <video.mp4> <name> [still to replace]

#[path = "../src/encoder.rs"]
#[allow(dead_code)]
mod encoder;
#[path = "../src/wallpaper/mod.rs"]
mod wallpaper;

use std::time::Duration;

fn main() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("which") => println!("{:?}", wallpaper::desktop()),
        Some("ready") => {
            wallpaper::ready()?;
            println!("ready");
        }
        Some("current") => println!("{}", wallpaper::current_still()?.display()),
        Some("restore") => wallpaper::restore()?,
        Some("set") => {
            wallpaper::ready()?;
            let video = wallpaper::new_loop_path(&args[2])?;
            std::fs::copy(&args[1], &video).map_err(|e| e.to_string())?;
            let replaces = args.get(3).map(Into::into);
            let waits = replaces.is_some();
            println!("{}", serde_json::to_string(&wallpaper::install(&video, replaces)?).unwrap());
            if waits {
                std::thread::sleep(Duration::from_secs(6));
            }
        }
        _ => return Err("Expected which, ready, current, restore or set".into()),
    }
    Ok(())
}
