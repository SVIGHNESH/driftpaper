#!/usr/bin/env bash
# Installs Driftpaper for the current user. Never needs sudo.
#
#   ./install.sh                download the latest release and install it, or update
#   ./install.sh --from-source  build this folder instead
#   ./install.sh --uninstall    remove the app, but keep your wallpapers
set -euo pipefail

release="https://github.com/SVIGHNESH/driftpaper/releases/latest/download"
bin="$HOME/.local/bin/driftpaper"
data="${XDG_DATA_HOME:-$HOME/.local/share}"
entry="$data/applications/driftpaper.desktop"
icons="$data/icons/hicolor"

missing=()
need() { missing+=("$1"); }
stop_if_missing() {
  ((${#missing[@]})) || return 0
  echo "Driftpaper needs these first:" >&2
  printf '  - %s\n' "${missing[@]}" >&2
  echo "The command that installs them is in $1" >&2
  exit 1
}

# at_least 1.92 1.100.1: whether the second version is the first or newer.
at_least() { [[ "$(printf '%s\n' "$1" "$2" | sort -V | head -n 1)" == "$1" ]]; }

has_x264() { [[ "$(ffmpeg -hide_banner -encoders 2>/dev/null || true)" == *" libx264 "* ]]; }

# place BINARY PNG SVG
place() {
  install -Dm755 "$1" "$bin"
  install -Dm644 "$2" "$icons/128x128/apps/driftpaper.png"
  install -Dm644 "$3" "$icons/scalable/apps/driftpaper.svg"
  mkdir -p "$(dirname "$entry")"
  cat >"$entry" <<EOF
[Desktop Entry]
Type=Application
Name=Driftpaper
Comment=Turn parts of any still picture into a live wallpaper
Exec="$bin"
Icon=driftpaper
Categories=Graphics;
StartupWMClass=driftpaper
EOF
}

download() {
  if [[ "$(uname -sm)" != "Linux x86_64" ]]; then
    echo "The download is for 64-bit Intel and AMD Linux. On other machines, use --from-source." >&2
    exit 1
  fi
  command -v curl >/dev/null || need "curl"
  command -v tar >/dev/null || need "tar"
  [[ "$(PATH="$PATH:/sbin:/usr/sbin" ldconfig -p)" == *libwebkit2gtk-4.1.so.0* ]] || need "webkit2gtk 4.1"
  has_x264 || need "ffmpeg with libx264"
  stop_if_missing "step 1 of https://github.com/SVIGHNESH/driftpaper#install-on-linux"

  # Not local: the trap runs after this function has returned.
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  echo "Downloading Driftpaper."
  curl -fL --progress-bar "$release/driftpaper-linux-x86_64.tar.gz" | tar -xz -C "$tmp"
  place "$tmp/driftpaper" "$tmp/driftpaper.png" "$tmp/driftpaper.svg"
}

build() {
  cd "$(dirname "${BASH_SOURCE[0]:-$0}")"
  if [[ ! -f src-tauri/Cargo.toml ]]; then
    echo "--from-source only works inside a copy of the repository." >&2
    exit 1
  fi
  local node_version rust_version pnpm
  node_version="$(node --version 2>/dev/null | tr -d v || true)"
  rust_version="$(rustc --version 2>/dev/null | cut -d ' ' -f 2 || true)"
  at_least 22.12 "${node_version:-0}" || need "Node 22.12 or newer (found: ${node_version:-none})"
  at_least 1.92 "${rust_version:-0}" || need "Rust 1.92 or newer (found: ${rust_version:-none})"
  command -v cargo >/dev/null || need "cargo, which comes with Rust"
  command -v cc >/dev/null || need "a C compiler"
  pkg-config --exists webkit2gtk-4.1 2>/dev/null || need "the webkit2gtk 4.1 development files and pkg-config"
  has_x264 || need "ffmpeg with libx264"
  if command -v pnpm >/dev/null; then
    pnpm=(pnpm)
  elif command -v npx >/dev/null; then
    pnpm=(npx --yes pnpm@12.21.0)
  else
    need "pnpm"
  fi
  stop_if_missing "CONTRIBUTING.md"

  echo "Building. The first time takes a few minutes."
  "${pnpm[@]}" install --frozen-lockfile
  "${pnpm[@]}" tauri build --no-bundle
  place "${CARGO_TARGET_DIR:-src-tauri/target}/release/driftpaper" src-tauri/icons/128x128.png src-tauri/icons/icon.svg
}

main() {
  case "${1:-}" in
    "") download ;;
    --from-source) build ;;
    --uninstall)
      rm -f "$bin" "$entry" "$icons/128x128/apps/driftpaper.png" "$icons/scalable/apps/driftpaper.svg"
      echo "Driftpaper is removed. Your wallpapers are still there."
      exit
      ;;
    *)
      echo "Usage: ./install.sh [--from-source | --uninstall]" >&2
      exit 2
      ;;
  esac
  echo
  echo "Done. Open Driftpaper from your app menu, or run $bin"
}

main "$@"
