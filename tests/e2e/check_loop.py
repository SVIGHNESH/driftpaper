#!/usr/bin/env -S uv run --script
# /// script
# dependencies = ["numpy"]
# ///
"""Checks an exported loop: a seamless join, stillness outside the motion, true colours.

    tests/e2e/check_loop.py loop.mp4 source.png [x,y,w,h of an area that must not move, 0..1]
"""
import subprocess, sys
import numpy as np

video, source = sys.argv[1:3]
still = [float(v) for v in sys.argv[3].split(",")] if len(sys.argv) > 3 else None
# Small on purpose: at full size the codec's sharper first frame looks like a jump.
W, H = 240, 136

def read(path):
    vf = "scale=flags=accurate_rnd+full_chroma_int,format=rgb24," + f"scale={W}:{H}:flags=area"
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vf", vf, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3).astype(np.int16)

frames = read(video)
steps = np.array([np.abs(frames[i] - frames[i - 1]).mean() for i in range(1, len(frames))])
join = np.abs(frames[0] - frames[-1]).mean()
print(f"frames {len(frames)}  step mean {steps.mean():.4f} max {steps.max():.4f}  join {join:.4f}")
ok = join <= max(steps.max() * 1.25, 0.05)
print("loop join:", "ok" if ok else "VISIBLE")
if still:
    x, y, w, h = still
    src = read(source)[0]
    area = np.s_[int(y * H):int((y + h) * H), int(x * W):int((x + w) * W)]
    drift = max(np.abs(f[area] - frames[0][area]).mean() for f in frames)
    colour = np.abs(frames[0][area].mean((0, 1)) - src[area].mean((0, 1))).max()
    print(f"still area: moves {drift:.3f} levels, colour off by {colour:.2f} levels of 255")
    good = drift < 0.6 and colour < 1.5
    print("still area:", "ok" if good else "NOT STILL")
    ok &= good
sys.exit(0 if ok else 1)
