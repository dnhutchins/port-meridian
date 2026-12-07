# Changelog

## v11.1 — Weather-aware traffic

- AI traffic reduces cruise targets as road wetness increases (up to 14% at maximum wetness).
- Wet-weather acceleration and braking are moderated, with reduced deceleration to extend stopping distance.
- Shared simulation behavior applies in solo and online rooms; no protocol change (still protocol 8).
- Added a deterministic simulation regression test comparing clear and storm traffic.

## v11.0.1 — Reliability and deployment hardening

- Fixed unbounded weather forecast timeline growth: repeated lookups no longer append redundant spells; the next forecast is generated only when needed.
- Radio playback is initiated synchronously from the game-start user interaction rather than waiting for `/music/index.json`.
- Added visible radio status (`LOADING`, `ON AIR`, `BLOCKED`, `ERROR`) and a retry control for autoplay rejection or playback failure.
- Added regression coverage for synchronous playback initiation and retrying the same track after a browser autoplay rejection.
- The soundtrack build now requires all 18 local tracks by default and fails clearly when they are missing; `PM_REQUIRE_LOCAL_SOUNDTRACK=0` explicitly permits remote fallbacks.
- Host-network mode binds the client and server listeners to loopback by default, keeping raw service ports behind the host TLS reverse proxy. Bridge mode retains container-wide listeners.
- Corrected default Docker image tags, release version metadata and the server package lockfile version.
- Added a dedicated profile persistence test for SQLite and the forced JSON fallback; corrected the prior server-test description that implied it tested reconnection persistence when it only checked for a storage file.

---

