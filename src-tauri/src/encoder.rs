//! Pipes raw frames into ffmpeg.

use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};

/// Checks that ffmpeg is there and can write H.264. The error tells the user what to install.
pub fn ready() -> Result<(), String> {
    let list = Command::new("ffmpeg")
        .args(["-hide_banner", "-encoders"])
        .stdin(Stdio::null())
        .output()
        .map_err(|_| "Install ffmpeg to make videos, then try again.")?;
    if has_encoder(&String::from_utf8_lossy(&list.stdout)) {
        return Ok(());
    }
    Err("Your ffmpeg cannot write H.264 video. Install a full build of ffmpeg, then try again. \
         On Fedora, that is the ffmpeg package from RPM Fusion."
        .into())
}

/// Each line of the list is flags, then the name, then a description.
fn has_encoder(list: &str) -> bool {
    list.lines().any(|line| line.split_whitespace().nth(1) == Some("libx264"))
}

/// One running encode. Dropping it before `finish` stops ffmpeg and removes the partial file.
pub struct Encoder {
    child: Child,
    frame_bytes: usize,
    partial: PathBuf,
    output: PathBuf,
}

impl Encoder {
    pub fn start(width: u32, height: u32, fps: u32, output: PathBuf) -> Result<Self, String> {
        if width == 0
            || height == 0
            || !width.is_multiple_of(2)
            || !height.is_multiple_of(2)
            || !(1..=60).contains(&fps)
        {
            return Err(format!("Cannot encode {width} x {height} at {fps} fps"));
        }
        let partial = output.with_extension("part.mp4");
        let child = Command::new("ffmpeg")
            .args(["-hide_banner", "-loglevel", "error", "-y"])
            .args(["-f", "rawvideo", "-pixel_format", "rgba"])
            .args(["-video_size", &format!("{width}x{height}"), "-framerate", &fps.to_string(), "-i", "-"])
            // Name the colours, or players guess it from the size and colours shift.
            .args(["-vf", "scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709"])
            .args(["-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-profile:v", "high"])
            .args(["-movflags", "+faststart", "-an"])
            .arg(&partial)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("Could not start ffmpeg: {e}"))?;
        Ok(Self { child, frame_bytes: width as usize * height as usize * 4, partial, output })
    }

    pub fn write(&mut self, frame: &[u8]) -> Result<(), String> {
        if frame.len() != self.frame_bytes {
            return Err(format!("Frame has {} bytes, expected {}", frame.len(), self.frame_bytes));
        }
        let stdin = self.child.stdin.as_mut().ok_or("The encoder is closed")?;
        if stdin.write_all(frame).is_err() {
            return Err(self.failure());
        }
        Ok(())
    }

    pub fn finish(mut self) -> Result<PathBuf, String> {
        drop(self.child.stdin.take());
        let ok = self.child.wait().is_ok_and(|s| s.success());
        if !ok {
            return Err(self.failure());
        }
        fs::rename(&self.partial, &self.output)
            .map_err(|e| format!("Could not save {}: {e}", self.output.display()))?;
        Ok(self.output.clone())
    }

    fn failure(&mut self) -> String {
        drop(self.child.stdin.take());
        let mut log = String::new();
        if let Some(stderr) = self.child.stderr.as_mut() {
            let _ = stderr.read_to_string(&mut log);
        }
        format!("ffmpeg could not encode the video. {}", log.lines().last().unwrap_or_default())
    }
}

impl Drop for Encoder {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        let _ = fs::remove_file(&self.partial);
    }
}

/// Saves the first frame of `video`. Taking it from the encoded file, not the
/// source picture, keeps the still-to-video handoff invisible.
pub fn first_frame(video: &Path, still: &Path) -> Result<(), String> {
    let done = Command::new("ffmpeg")
        .args(["-hide_banner", "-loglevel", "error", "-y", "-i"])
        .arg(video)
        // Without these flags ffmpeg rounds colours down, and the still shows darker than the loop.
        .args(["-vf", "scale=flags=accurate_rnd+full_chroma_int,format=rgb24,setparams=color_trc=iec61966-2-1"])
        .args(["-frames:v", "1"])
        .arg(still)
        .stdin(Stdio::null())
        .output()
        .map_err(|e| format!("Could not start ffmpeg: {e}"))?;
    if done.status.success() {
        Ok(())
    } else {
        Err(format!("Could not save the still. {}", String::from_utf8_lossy(&done.stderr).trim()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_h264_encoder_by_its_whole_name() {
        assert!(has_encoder(" ------\n V....D libx264              libx264 H.264 (codec h264)\n"));
        assert!(!has_encoder(" V....D libx264rgb           libx264 H.264 RGB (codec h264)\n V....D libopenh264  x\n"));
        assert!(!has_encoder(""));
    }
}
