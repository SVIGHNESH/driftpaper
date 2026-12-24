#!/usr/bin/env python3
"""Runs a scenario in the real app, inside a hidden Sway session that uses the GPU.

    tests/e2e/run.py scenario.js picture.png out/ [--size 1280x800] [--scale 1]

The app gets a home folder of its own (out/home), so "Set as wallpaper" writes
there and never touches the real desktop. Needs sway and grim, and an app built with:
    pnpm build && cd src-tauri && cargo build --features e2e,tauri/custom-protocol
"""
import argparse, base64, mimetypes, os, pathlib, signal, subprocess, sys, tempfile, time

root = pathlib.Path(__file__).resolve().parents[2]
ap = argparse.ArgumentParser()
ap.add_argument("scenario", type=pathlib.Path)
ap.add_argument("picture", type=pathlib.Path)
ap.add_argument("out", type=pathlib.Path)
ap.add_argument("--size", default="1280x800")
ap.add_argument("--scale", default="1")
ap.add_argument("--desktop", default="omarchy", help="omarchy, or a value for XDG_CURRENT_DESKTOP such as sway")
ap.add_argument("--keep", type=int, default=0, help="seconds to keep the session after the app closes")
ap.add_argument("--timeout", type=int, default=180)
args = ap.parse_args()
args.out.mkdir(parents=True, exist_ok=True)

mime = mimetypes.guess_type(args.picture)[0] or "application/octet-stream"
data = base64.b64encode(args.picture.read_bytes()).decode()
script = "(async () => {\n" + (root / "tests/e2e/harness.js").read_text()
script += f"\nconst PICTURE = 'data:{mime};base64,{data}';\nconst NAME = {args.picture.name!r};\n"
script += "try {\n" + args.scenario.read_text() + "\nawait say('PASS', true);\n"
script += "} catch (e) { await shot('failure'); await say('FAIL ' + e, true); }\n})()"

home = (args.out / "home").resolve()
state = home / ".local/state/omarchy/current"
state.mkdir(parents=True, exist_ok=True)
(state / "theme.name").unlink(missing_ok=True)
(state / "background").unlink(missing_ok=True)
if args.desktop == "omarchy":
    (state / "theme.name").write_text("test\n")
    (state / "background").symlink_to(args.picture.resolve())

with tempfile.TemporaryDirectory() as tmp:
    tmp = pathlib.Path(tmp)
    (tmp / "script.js").write_text(script)
    (tmp / "sway.conf").write_text(
        f"output HEADLESS-1 resolution {args.size} scale {args.scale}\ndefault_border none\nseat * hide_cursor 1\n"
        f"exec sh -c 'echo $WAYLAND_DISPLAY > {tmp}/display'\n")
    env = {k: v for k, v in os.environ.items() if k not in ("WAYLAND_DISPLAY", "DISPLAY", "SWAYSOCK", "HYPRLAND_INSTANCE_SIGNATURE", "XDG_DATA_HOME")}
    env["XDG_CURRENT_DESKTOP"] = "Hyprland" if args.desktop == "omarchy" else args.desktop
    sway = subprocess.Popen(["sway", "-c", tmp / "sway.conf"], start_new_session=True,
                            env=env | {"WLR_BACKENDS": "headless", "WLR_LIBINPUT_NO_DEVICES": "1"},
                            stdout=subprocess.DEVNULL, stderr=(args.out / "sway.log").open("w"))
    app = None
    ok = False
    try:
        for _ in range(100):
            if (tmp / "display").exists() and (tmp / "display").read_text().strip():
                break
            time.sleep(0.1)
        env["WAYLAND_DISPLAY"] = (tmp / "display").read_text().strip()
        app = subprocess.Popen([root / "src-tauri/target/debug/driftpaper"], start_new_session=True, text=True,
                               env=env | {"DRIFTPAPER_E2E": str(tmp / "script.js"), "GDK_BACKEND": "wayland", "HOME": str(home)},
                               stdout=subprocess.PIPE, stderr=(args.out / "app.log").open("w"))
        signal.signal(signal.SIGALRM, lambda *_: (print("FAIL timed out"), os.killpg(app.pid, signal.SIGKILL)))
        signal.alarm(args.timeout)
        for line in app.stdout:
            line = line.rstrip()
            if line.startswith("SHOT "):
                subprocess.run(["grim", args.out / f"{line[5:]}.png"], env=env, check=True)
            else:
                print(line, flush=True)
            ok |= line == "PASS"
        signal.alarm(0)
        if args.keep:
            app.wait(10)
            for i in range(2):
                time.sleep(args.keep / 2)
                subprocess.run(["grim", args.out / f"after-{i + 1}.png"], env=env, check=True)
    finally:
        for p in (app, sway):
            if p and p.poll() is None:
                os.killpg(p.pid, signal.SIGTERM)
                p.wait(10)
sys.exit(0 if ok else 1)
