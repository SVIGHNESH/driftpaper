# Working on Driftpaper

## Get the tools

You need Node 22.12 or newer, pnpm, Rust 1.92 or newer, the `webkit2gtk-4.1` development files, and `ffmpeg` with `libx264`.

**Arch, Omarchy**

```sh
sudo pacman -Syu --needed git base-devel webkit2gtk-4.1 ffmpeg rust nodejs pnpm
```

If you already manage Rust or Node with `rustup` or `mise`, leave `rust` or `nodejs` out.

**Ubuntu 24.04 or newer, Debian 13**

```sh
sudo apt update
sudo apt install -y git curl build-essential pkg-config libwebkit2gtk-4.1-dev ffmpeg
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo bash -
sudo apt install -y nodejs
curl -fsSL https://sh.rustup.rs | sh -s -- -y
. "$HOME/.cargo/env"
```

**Fedora**

```sh
sudo dnf install -y "https://mirrors.rpmfusion.org/free/fedora/rpmfusion-free-release-$(rpm -E %fedora).noarch.rpm"
sudo dnf install -y --allowerasing git gcc pkgconf webkit2gtk4.1-devel ffmpeg rust cargo nodejs
```

On Ubuntu, Debian and Fedora, get pnpm with `sudo npm install -g pnpm`.

## Run it

```sh
git clone https://github.com/SVIGHNESH/driftpaper.git
cd driftpaper
pnpm install
pnpm tauri dev                # run while developing
pnpm tauri build --no-bundle  # src-tauri/target/release/driftpaper
./install.sh --from-source    # build and add to your app menu
```

The editor also opens in a plain browser with `pnpm dev`, without the wallpaper features.

## Build the Android app

You need [mise](https://mise.jdx.dev) and the Android SDK with platform 36.
[Android Studio](https://developer.android.com/studio) installs the SDK to `~/Android/Sdk`.
Plug in a phone with USB debugging on, then run this from the project folder:

```sh
pnpm install
pnpm build:android-web
cd android
mise trust && mise install
export ANDROID_HOME=~/Android/Sdk
mise exec -- ./gradlew installDebug
```

Any JDK from 17 to 25 works, and `android/mise.toml` pins JDK 21 for that folder only.
Run `pnpm build:android-web` again after changing anything in `src`.

## How it is put together

| Path | Contents |
| --- | --- |
| `src/engine/drift.frag` | The motion renderer, compiled by the editor, the export and the Android service |
| `src/engine` | Effects, selections, project files, export |
| `src/ui`, `src/editor.svelte.ts` | The editor |
| `src/platform` | What differs between desktop, Android and a plain browser |
| `src-tauri` | Desktop shell: runs ffmpeg |
| `src-tauri/src/wallpaper` | Setting the wallpaper, one file per desktop |
| `android` | Android shell: hosts the editor and draws the wallpaper |

## Tests

```sh
pnpm test                   # engine
pnpm check                  # types
cd src-tauri && cargo test  # desktop backend
```

The end-to-end tests drive the real app window in a hidden Sway session, with a home folder of its own.
They need `sway`, `grim` and `uv`.

```sh
pnpm build
(cd src-tauri && cargo build --features e2e,tauri/custom-protocol)
tests/e2e/run.py tests/e2e/editor.js picture.jpg /tmp/drift
tests/e2e/run.py tests/e2e/output.js picture.jpg /tmp/drift
tests/e2e/run.py tests/e2e/sway.js picture.jpg /tmp/drift --desktop sway --keep 4  # needs mpvpaper
tests/e2e/run.py tests/e2e/missing.js picture.jpg /tmp/drift --desktop KDE         # without the KDE plugin
tests/e2e/check_loop.py loop.mp4 picture.jpg
```

To test setting a wallpaper inside another desktop, such as one in a container, build `cargo build --example wallpaper` and run `wallpaper set loop.mp4 name` there.

## Release

1. Set the new version in `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` and `android/app/build.gradle.kts`, and raise `versionCode` there.
2. Push a tag such as `v0.1.0`.
   GitHub Actions builds the Linux downloads into a draft release.
3. Build the signed Android app, and add the APK to the draft as `driftpaper.apk`.
   Always sign it with the same key, or phones refuse the update.

   ```sh
   pnpm build:android-web
   cd android
   export ANDROID_HOME=~/Android/Sdk
   export DRIFTPAPER_SIGNING=~/keystores/driftpaper-release.properties
   mise exec -- ./gradlew assembleRelease
   cp app/build/outputs/apk/release/app-release.apk app/build/driftpaper.apk
   gh release upload v0.1.0 app/build/driftpaper.apk
   ```

   The properties file sits beside the key and holds `storeFile`, `storePassword`, `keyAlias` and `keyPassword`.
   Keep both out of the repository.
4. Try the downloads, then publish the draft.
