#!/usr/bin/env bash
# Writes apps/client/public/music/index.json listing the audio files that are present,
# so the radio requests only local tracks that exist and goes straight to the
# OpenGameArt fallback for the rest (no 404 storm when music was not fetched).
set -Eeuo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MUSIC_DIR="${ROOT_DIR}/apps/client/public/music"
mkdir -p "$MUSIC_DIR"
files=()
shopt -s nullglob
for f in "$MUSIC_DIR"/*.mp3 "$MUSIC_DIR"/*.ogg; do
  if [[ -s "$f" ]] && [[ "$(wc -c < "$f")" -gt 20000 ]]; then files+=("$(basename "$f")"); fi
done
{
  printf '{"generated":"%s","files":[' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  for i in "${!files[@]}"; do [[ "$i" -gt 0 ]] && printf ','; printf '"%s"' "${files[$i]}"; done
  printf ']}\n'
} > "$MUSIC_DIR/index.json"
echo "Music index: ${#files[@]} local track(s) listed in apps/client/public/music/index.json"
