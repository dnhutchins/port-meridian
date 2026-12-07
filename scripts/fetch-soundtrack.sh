#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MUSIC_DIR="${ROOT_DIR}/apps/client/public/music"
PM_REQUIRE_LOCAL_SOUNDTRACK="${PM_REQUIRE_LOCAL_SOUNDTRACK:-1}"
mkdir -p "$MUSIC_DIR"

if ! command -v curl >/dev/null 2>&1; then
  echo "ERROR: curl is not installed; soundtrack assets cannot be fetched." >&2
  if [[ "$PM_REQUIRE_LOCAL_SOUNDTRACK" == "1" ]]; then exit 1; fi
  echo "Continuing with remote playback fallbacks by request (PM_REQUIRE_LOCAL_SOUNDTRACK=0)." >&2
  "$ROOT_DIR/scripts/music-index.sh"
  exit 0
fi

fetch_track() {
  local filename="$1"; shift
  local target="${MUSIC_DIR}/${filename}"
  local tmp="${target}.part"
  local url

  if [[ -s "$target" ]] && [[ "$(wc -c < "$target")" -gt 20000 ]]; then
    echo "  already present: $filename"
    return 0
  fi

  rm -f "$tmp"
  for url in "$@"; do
    echo "  fetching: $filename"
    if curl --fail --location --silent --show-error \
        --connect-timeout 12 --max-time 240 --retry 1 \
        --user-agent 'PortMeridian/11.1 soundtrack asset fetcher' \
        --output "$tmp" "$url"; then
      local size
      size="$(wc -c < "$tmp" | tr -d ' ')"
      if [[ "$size" -gt 20000 ]]; then
        # Reject obvious HTML error pages even when an upstream returns HTTP 200.
        if command -v file >/dev/null 2>&1 && file "$tmp" | grep -qi 'HTML document'; then
          rm -f "$tmp"
          continue
        fi
        mv "$tmp" "$target"
        echo "    saved $filename (${size} bytes)"
        return 0
      fi
    fi
    rm -f "$tmp"
  done
  echo "    WARNING: $filename could not be fetched; browser will try the original CC0 source URL." >&2
  return 1
}

ok=0
failed=0

# Meridian FM — TAD's CC0 lo-fi compilation. Morning Rain is deliberately not
# included; the source page contains a historical automated-claim discussion.
fetch_track 'a-cup-of-tea.mp3' \
  'https://opengameart.org/sites/default/files/A%20cup%20of%20tea_0.mp3' && ((ok+=1)) || ((failed+=1))
fetch_track 'cue.mp3' \
  'https://opengameart.org/sites/default/files/Cue_0.mp3' && ((ok+=1)) || ((failed+=1))
fetch_track 'bartender.mp3' \
  'https://opengameart.org/sites/default/files/Bartender_0.mp3' && ((ok+=1)) || ((failed+=1))
fetch_track 'cat-caffe.mp3' \
  'https://opengameart.org/sites/default/files/Cat%20caffe_0.mp3' && ((ok+=1)) || ((failed+=1))
fetch_track 'oceanside.mp3' \
  'https://opengameart.org/sites/default/files/Oceanside_0.mp3' && ((ok+=1)) || ((failed+=1))
fetch_track 'florist.mp3' \
  'https://opengameart.org/sites/default/files/Florist_0.mp3' && ((ok+=1)) || ((failed+=1))

# Coastline Radio — synthwave and electronic CC0 tracks.
fetch_track '80s-mysterywave.mp3' \
  'https://opengameart.org/sites/default/files/full_track.mp3' && ((ok+=1)) || ((failed+=1))
fetch_track 'city-on-speed.ogg' \
  'https://opengameart.org/sites/default/files/S31-City%20on%20Speed.ogg' && ((ok+=1)) || ((failed+=1))
fetch_track 'synth-wave.mp3' \
  'https://opengameart.org/sites/default/files/Synth%20Wave_0.mp3' && ((ok+=1)) || ((failed+=1))
fetch_track 'electronic-synth.mp3' \
  'https://opengameart.org/sites/default/files/synth.mp3' \
  'https://opengameart.org/sites/default/files/synth_1.mp3' && ((ok+=1)) || ((failed+=1))
fetch_track 'synthwave-type.mp3' \
  'https://opengameart.org/sites/default/files/synth_type.mp3' \
  'https://opengameart.org/sites/default/files/synth_type_1.mp3' && ((ok+=1)) || ((failed+=1))
fetch_track 'electro.mp3' \
  'https://opengameart.org/sites/default/files/synth_wave_sept_7_5_44_mastered.mp3' \
  'https://opengameart.org/sites/default/files/synth_wave_sept_7_5_44_mastered_0.mp3' && ((ok+=1)) || ((failed+=1))

# WXRK City Beat — funk, jazz-fusion, and bossa nova CC0 tracks.
fetch_track 'funked-up.mp3' \
  'https://opengameart.org/sites/default/files/Funked%20Up.mp3' \
  'https://opengameart.org/sites/default/files/Funked%20Up_0.mp3' && ((ok+=1)) || ((failed+=1))
fetch_track 'wednesday-night.ogg' \
  'https://opengameart.org/sites/default/files/wednesday_night.ogg' \
  'https://opengameart.org/sites/default/files/wednesday_night_0.ogg' && ((ok+=1)) || ((failed+=1))
fetch_track 'barriers.mp3' \
  'https://opengameart.org/sites/default/files/barriers_0.mp3' && ((ok+=1)) || ((failed+=1))
fetch_track 'bossa-nova.mp3' \
  'https://opengameart.org/sites/default/files/8bit%20Bossa.mp3' \
  'https://opengameart.org/sites/default/files/8bit%20Bossa_0.mp3' && ((ok+=1)) || ((failed+=1))
fetch_track 'jazz.ogg' \
  'https://opengameart.org/sites/default/files/jazz.ogg' \
  'https://opengameart.org/sites/default/files/jazz_0.ogg' && ((ok+=1)) || ((failed+=1))
fetch_track 'which-brand-of-mustard.ogg' \
  'https://opengameart.org/sites/default/files/which_brand_of_mustard_shall_i_buy.ogg' && ((ok+=1)) || ((failed+=1))

echo
echo "Soundtrack fetch complete: ${ok}/18 local files available; ${failed} not fetched."
if [[ "$failed" -gt 0 ]]; then
  echo "The radio can fall back to the original OpenGameArt CC0 file URLs at playback time."
fi
"$ROOT_DIR/scripts/music-index.sh"
if [[ "$PM_REQUIRE_LOCAL_SOUNDTRACK" == "1" && "$ok" -lt 18 ]]; then
  echo "ERROR: soundtrack incomplete ($ok/18). Build stopped; fix the failed downloads or explicitly set PM_REQUIRE_LOCAL_SOUNDTRACK=0." >&2
  exit 1
fi
exit 0
