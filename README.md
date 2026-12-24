# Driftpaper

Turn parts of any still picture into a live wallpaper.
Paint the parts that should move, pick how they move, and press **Set as wallpaper**.

![The Driftpaper editor with a painting open and a Flow motion on the wheat](docs/screenshot.jpg)

It runs on Linux and Android.

## Install on Linux

### 1. Get the two things it needs

Copy the line for your distribution into a terminal.
Omarchy users can try step 2 first, because both are often there already.

**Arch, Omarchy**

```sh
sudo pacman -S --needed webkit2gtk-4.1 ffmpeg
```

**Ubuntu 22.04 or newer, Debian 12 or newer**

```sh
sudo apt update && sudo apt install -y curl libwebkit2gtk-4.1-0 ffmpeg
```

**Fedora**

```sh
sudo dnf install -y "https://mirrors.rpmfusion.org/free/fedora/rpmfusion-free-release-$(rpm -E %fedora).noarch.rpm"
sudo dnf install -y --allowerasing webkit2gtk4.1 ffmpeg
```

### 2. Install Driftpaper

```sh
curl -fsSL https://raw.githubusercontent.com/SVIGHNESH/driftpaper/main/install.sh | bash
```

If something is missing, the script names it and stops.

### 3. Open it

Start **Driftpaper** from your app menu.

To update, run step 2 again.
To remove it, run this:

```sh
curl -fsSL https://raw.githubusercontent.com/SVIGHNESH/driftpaper/main/install.sh | bash -s -- --uninstall
```

You can also download the app yourself from the [latest release](https://github.com/SVIGHNESH/driftpaper/releases/latest), which has a `.deb` for Ubuntu and Debian.
The downloads are for 64-bit Intel and AMD computers.
On anything else, [build it from source](CONTRIBUTING.md).

## Install on Android

1. On your phone, download [driftpaper.apk](https://github.com/SVIGHNESH/driftpaper/releases/latest/download/driftpaper.apk).
2. Open it, and allow installs from your browser if Android asks.

You need Android 8 or newer.
The wallpaper is drawn live on the GPU instead of played as a video.
It stops while it is hidden and holds still in battery saver.

## Make a wallpaper

1. Open a picture, or start from your current wallpaper where the desktop allows it.
2. Choose a motion.
3. Paint over the part that should move.
4. Adjust the sliders while it plays.
5. Press **Set as wallpaper**.

Omarchy needs nothing else.
Other desktops need a free add-on, listed under [Desktop support](#desktop-support).

## Motions

| Motion | Good for |
| --- | --- |
| Flow | Water, clouds, smoke: drifts one way without end |
| Sway | Grass, trees, hair, cloth |
| Ripple | Water surfaces, heat haze |
| Float | Moving one object gently, such as a boat |
| Breathe | Growing and shrinking around the centre |
| Glow | Stars, windows, neon |
| Blink | Closing eyes in flat, drawn art |

A picture can have up to eight motions.
Every loop is seamless, because each motion completes whole cycles within the loop.

Driftpaper moves the pixels that are already in the picture.
It does not invent new ones, so it cannot make a person walk or turn a head.

## Shortcuts

| Key | Action |
| --- | --- |
| B, L, W | Brush, lasso, wand |
| E, or hold Alt | Erase |
| [ and ] | Brush size |
| Scroll | Zoom |
| Hold Space and drag | Pan |
| P | Play or pause |
| M | Keep the selection visible |
| Ctrl Z, Ctrl Shift Z | Undo, redo |
| Ctrl O, Ctrl S | Open, save project |

**Save project** writes a `.drift` file that holds the picture and every layer.
You can make one on the desktop and open it on the phone.

## Desktop support

Omarchy plays video wallpapers by itself.
Other desktops need a free add-on.
Driftpaper checks for it before rendering and says what is missing.

| Desktop | Add-on |
| --- | --- |
| Omarchy | None |
| KDE Plasma 6 | [Smart Video Wallpaper Reborn](https://github.com/luisbocanegra/plasma-smart-video-wallpaper-reborn), from Get New Plugins in the wallpaper settings |
| GNOME | [Hanabi](https://github.com/jeffshee/gnome-ext-hanabi), in a version that supports your GNOME |
| Hyprland, Sway, niri and other Wayland desktops with layer-shell | [mpvpaper](https://github.com/GhostNaN/mpvpaper), usually packaged by your distribution |
| Anything else, X11 included | Use **Export MP4** with a video wallpaper player of your choice |

KDE and GNOME remember the wallpaper.
Compositors that use mpvpaper do not, so add this to the commands yours runs at startup:

```sh
~/.local/bin/driftpaper --restore
```

Remove any other wallpaper program, such as `swaybg`, `hyprpaper` or `swww`, from that startup list.
Whichever starts last covers the others.

### Where the files are

On Omarchy, the app writes `drift-<name>-<time>.png` to `~/.config/omarchy/backgrounds/<theme>/` and its video to the `loops` folder beside it.
This is how Omarchy's own themes ship live wallpapers, so the result also shows up in the background switcher.
To remove one, delete both files.

On other desktops, the app writes the same pair of files to `~/.local/share/driftpaper/wallpapers/`.

## Development

[CONTRIBUTING.md](CONTRIBUTING.md) covers running from source, the code layout and the tests.

## Credits

The screenshot shows Vincent van Gogh's *Wheat Field with Cypresses*, 1889, from [The Metropolitan Museum of Art](https://www.metmuseum.org/art/collection/search/436535), public domain.

## Licence

[MIT](LICENSE)
