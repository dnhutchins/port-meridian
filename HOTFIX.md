# Port Meridian v8.4 — Third-person camera and look update

> This hotfix was introduced during v8.5 and is retained in the v8.6 release.

## What's new

Third-person is now the default camera perspective. On foot, the camera follows over the character's shoulder and the local character is drawn as an animated world-space figure. In vehicles and aircraft, the camera follows the occupied vehicle and the vehicle itself remains visible in the scene. The former first-person perspective remains available at any time.

Press **V** to toggle between third-person and first-person. Touchscreen users have a **VIEW** button.

The camera uses smoothed follow, a mild shoulder offset, and a camera-boom clearance test against terrain and building volumes. Vehicle cockpit/dashboard overlays are shown only in first-person. The local player uses the existing jointed pedestrian model and receives a ground shadow in third-person.

## Multiplayer look ownership

The v8.3 camera-look hotfix is preserved:

- `footLookYaw` remains local camera/view direction while on foot.
- `player.a` remains server-authoritative body heading.
- Snapshot reconciliation does not overwrite the local camera look.
- On-foot movement and network input remain camera-relative.

The third-person camera reads the local view yaw, but camera position and pitch are purely client-side presentation state; they are never sent to or reconciled from the Python server.

## Deploy

Preserve the existing `.env.docker` file. Extract this package over the project directory, then rebuild and restart:

```bash
./scripts/build-docker.sh
./scripts/run-docker.sh
```

No Python server or reverse-proxy behavior changes are required. The WebSocket `/ws/` route and existing Nginx configuration remain unchanged.

The run script uses `docker run --env` for `ALLOWED_ORIGINS`.

## Tests

Run:

```bash
npm run check
```

The client suite covers camera look ownership, first-person fallback, camera-relative input, third-person camera boom placement/occlusion, local avatar and occupied vehicle rendering, and `V` toggling. The Python suite continues to cover authoritative simulation and multiplayer session behavior.
