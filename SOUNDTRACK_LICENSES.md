# Port Meridian v8.6 — Radio soundtrack provenance

All 18 selected tracks are marked **CC0** on their respective OpenGameArt asset pages (checked during the v8.6 soundtrack pass). The project treats these as CC0 1.0/public-domain-dedication assets: no attribution is required as a condition of the selected license. Creator names and source-page URLs are retained here as provenance and to make future replacement/review straightforward; they are not in-game attribution requirements.

Before redistributing a modified soundtrack pack outside this project, re-open the source pages and confirm the asset remains available under the same license. CC0 does not independently verify that an uploader owns every incorporated sample or recording.

## Meridian FM — Lo-fi / chillhop / easy listening

Source collection: [lofi Compilation — TAD](https://opengameart.org/content/lofi-compilation) (page lists CC0).

| Track | Creator | Local filename |
|---|---|---|
| A Cup of Tea | TAD | `a-cup-of-tea.mp3` |
| Cue | TAD | `cue.mp3` |
| Bartender | TAD | `bartender.mp3` |
| Cat Caffe | TAD | `cat-caffe.mp3` |
| Oceanside | TAD | `oceanside.mp3` |
| Florist | TAD | `florist.mp3` |

The collection also contains “Morning Rain”; it is deliberately not included. The page has an old comment thread about an automated content-identification claim involving that specific track. The thread does not establish that the claim was valid, but excluding it avoids adding an unnecessary rights/claim question to this initial soundtrack.

## Coastline Radio — synthwave / retrowave / electronic

| Track | Creator | Local filename | Source page |
|---|---|---|---|
| 80s Mysterywave | DesertDev | `80s-mysterywave.mp3` | [OpenGameArt](https://opengameart.org/content/80s-mysterywave-music) |
| City on Speed | section31 | `city-on-speed.ogg` | [OpenGameArt](https://opengameart.org/content/city-on-speed) |
| Synth Wave | Pro Sensory | `synth-wave.mp3` | [OpenGameArt](https://opengameart.org/content/synth-wave) |
| Electronic Synth | Pro Sensory | `electronic-synth.mp3` | [OpenGameArt](https://opengameart.org/content/electronic-synth) |
| synthwave_type | G_P | `synthwave-type.mp3` | [OpenGameArt](https://opengameart.org/content/synthwavetype) |
| electro | Pro Sensory | `electro.mp3` | [OpenGameArt](https://opengameart.org/content/electro) |

Each listed source page marks the work CC0. Some creators include courtesy credit suggestions on their pages; the CC0 license is the selected license and those suggestions are not treated as a condition of use.

## WXRK City Beat — funk / jazz fusion / bossa nova

| Track | Creator | Local filename | Source page |
|---|---|---|---|
| Funked Up | Joth | `funked-up.mp3` | [OpenGameArt](https://opengameart.org/content/funked-up) |
| Wednesday Night (Funk Fusion) | Zane Little Music | `wednesday-night.ogg` | [OpenGameArt](https://opengameart.org/content/wednesday-night-funk-fusion) |
| Barriers | Zane Little Music | `barriers.mp3` | [OpenGameArt](https://opengameart.org/content/barriers) |
| Bossa Nova | Joth | `bossa-nova.mp3` | [OpenGameArt](https://opengameart.org/content/bossa-nova) |
| Jazz | Spring Spring | `jazz.ogg` | [OpenGameArt](https://opengameart.org/content/jazz-1) |
| Which Brand Of Mustard Shall I Buy | congusbongus | `which-brand-of-mustard.ogg` | [OpenGameArt](https://opengameart.org/content/which-brand-of-mustard-shall-i-buy) |

Each listed source page marks the work CC0.

## Delivery and playback

- The source ZIP includes the playlist metadata, provenance ledger, and downloader, but not the 18 audio binaries. The build environment downloads the selected files into the client image; this keeps the source bundle small and avoids redistributing copies without first retrieving them from the source host.
- Local assets are placed in `apps/client/public/music/` and served by the Port Meridian Nginx client container under `/music/`.
- `scripts/fetch-soundtrack.sh` downloads the selected files from their original OpenGameArt file URLs. `scripts/build-docker.sh` invokes it before the client image build by default.
- Set `PM_FETCH_SOUNDTRACK=0` in `.env.docker` to skip automatic downloads.
- The browser radio prefers local `/music/...` files. If a local file is missing, it tries the original OpenGameArt file URL as a playback fallback.
- Radio playback is client-side and is not synchronized between multiplayer players. Each player can choose their own station and volume.
- Radio uses HTML audio elements; engine, horn, collision, and job sounds remain on the Web Audio effects path.
