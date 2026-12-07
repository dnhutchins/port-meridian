from __future__ import annotations

import asyncio
import math
import time
import uuid
from typing import Any

from fastapi import WebSocket

from port_meridian_shared import (
    GENERATOR_VERSION,
    WORLD_HEIGHT,
    WORLD_WIDTH,
    clamp,
    finite_number,
    normalize_angle,
    normalize_city_seed,
    sanitize_player_name,
)
from .simulation import CitySimulation, WorldGeometry, SIM_HZ, SNAPSHOT_HZ

MAX_PLAYERS = 24
PLAYER_PALETTE = ["#55d7d6", "#ef9d68", "#9ca7f5", "#8cce82", "#e5c86d", "#d78fc6"]


class RoomFullError(Exception):
    pass


class WorldManifestError(Exception):
    pass


class CityRoom:
    """An authoritative city instance with a fixed 30 Hz simulation loop."""

    def __init__(self, room_id: str, seed: object, manifest: object = None) -> None:
        self.room_id = room_id
        self.seed = normalize_city_seed(seed)
        if not isinstance(manifest, dict):
            raise WorldManifestError("The first player must provide a generated city manifest.")
        manifest_seed = normalize_city_seed(manifest.get("seed"))
        version = int(finite_number(manifest.get("generatorVersion"), -1))
        if manifest_seed != self.seed:
            raise WorldManifestError("World manifest seed does not match the room seed.")
        if version != GENERATOR_VERSION:
            raise WorldManifestError(f"World generator mismatch. Expected version {GENERATOR_VERSION}.")
        bounds = manifest.get("bounds") if isinstance(manifest.get("bounds"), dict) else {}
        width = finite_number(bounds.get("width"), -1)
        height = finite_number(bounds.get("height"), -1)
        if abs(width - WORLD_WIDTH) > 0.5 or abs(height - WORLD_HEIGHT) > 0.5:
            raise WorldManifestError(
                f"World bounds mismatch. Expected {WORLD_WIDTH}x{WORLD_HEIGHT}; received {width}x{height}."
            )
        self.geometry = WorldGeometry(self.seed, manifest)
        if not self.geometry.roads:
            raise WorldManifestError("The city manifest does not contain a usable road network.")
        from port_meridian_shared import hash_seed
        self.simulation = CitySimulation(self.geometry, hash_seed(self.seed))

        self.players: dict[str, dict[str, Any]] = {}
        self.sockets: dict[str, WebSocket] = {}
        self._send_locks: dict[str, asyncio.Lock] = {}
        self._lock = asyncio.Lock()
        self._task: asyncio.Task[None] | None = None
        self._stopping = False

    def start(self) -> None:
        if self._task is None:
            self._task = asyncio.create_task(self._simulation_loop(), name=f"city-room-{self.room_id}")

    async def add_client(self, websocket: WebSocket, options: dict[str, Any]) -> tuple[str, dict[str, Any]]:
        async with self._lock:
            if len(self.players) >= MAX_PLAYERS:
                raise RoomFullError(f"This city is full ({MAX_PLAYERS} players maximum).")

            spawn = options.get("spawn") if isinstance(options.get("spawn"), dict) else {}
            heading = normalize_angle(spawn.get("a", 0))
            x = finite_number(spawn.get("x"), self.geometry.width * 0.5)
            y = finite_number(spawn.get("y"), self.geometry.height * 0.5)
            slot = len(self.players)
            # A second client may have generated a different local seed before
            # receiving the room's canonical seed. Spawn arrivals beside the
            # first player, using the room's already-authoritative geometry.
            if self.players:
                leader = next(iter(self.players.values()))
                ring = 58.0 + 24.0 * (slot // 8)
                angle = leader["a"] + (slot * 2.399963229728653)
                candidates = [
                    (leader["x"] + math.cos(angle + i * 0.55) * ring,
                     leader["y"] + math.sin(angle + i * 0.55) * ring)
                    for i in range(8)
                ]
                candidates.extend([
                    (leader["x"] - math.sin(leader["a"]) * (42 + slot * 4),
                     leader["y"] + math.cos(leader["a"]) * (42 + slot * 4)),
                    (leader["x"] + math.sin(leader["a"]) * (42 + slot * 4),
                     leader["y"] - math.cos(leader["a"]) * (42 + slot * 4)),
                ])
                for candidate_x, candidate_y in candidates:
                    candidate_x, candidate_y = self.geometry.clamp_position(candidate_x, candidate_y)
                    if not self.geometry.building_hit(candidate_x, candidate_y, 10, 9):
                        x, y = candidate_x, candidate_y
                        heading = normalize_angle(math.atan2(leader["y"] - y, leader["x"] - x))
                        break
            x, y = self.geometry.clamp_position(x, y)
            if self.geometry.building_hit(x, y, 10, 9):
                # Find the nearest unblocked road-adjacent point as a safe
                # fallback instead of dropping players into a building.
                safe = None
                for road in self.geometry.roads:
                    if road.length <= 0:
                        continue
                    for sample_distance in (0.2, 0.5, 0.8):
                        rx, ry, tx, ty = road.sample(road.length * sample_distance)
                        for side in (-1, 1):
                            candidate = self.geometry.clamp_position(rx - ty * side * (road.width * 0.5 + 28), ry + tx * side * (road.width * 0.5 + 28))
                            if not self.geometry.building_hit(*candidate, 10, 9):
                                safe = candidate
                                break
                        if safe:
                            break
                    if safe:
                        break
                x, y = safe if safe else (self.geometry.width * 0.5, self.geometry.height * 0.5)
            session_id = uuid.uuid4().hex[:16]
            player = {
                "sessionId": session_id,
                "name": sanitize_player_name(options.get("name")),
                "x": x,
                "y": y,
                "a": heading,
                "vx": 0.0,
                "vy": 0.0,
                "mode": "foot",
                "vehicleId": None,
                "vehicleType": "",
                "speed": 0.0,
                "alt": 0.0,
                "color": PLAYER_PALETTE[slot % len(PLAYER_PALETTE)],
                "input": {"forward": 0.0, "steer": 0.0, "heading": heading, "run": False, "brake": False, "handbrake": False, "climb": False, "descend": False},
                "lastInputAt": 0.0,
                "lastInputSequence": -1,
                "joinedAt": time.time(),
            }
            self.players[session_id] = player
            self.sockets[session_id] = websocket
            self._send_locks[session_id] = asyncio.Lock()

        await self._send(session_id, {
            "type": "welcome",
            "sessionId": session_id,
            "x": player["x"],
            "y": player["y"],
            "a": player["a"],
            "roomId": self.room_id,
            "seed": self.seed,
            "generatorVersion": GENERATOR_VERSION,
            "playerCount": len(self.players),
            "simulationHz": SIM_HZ,
            "snapshotHz": SNAPSHOT_HZ,
        })
        await self.broadcast_notice(f"{player['name']} joined Port Meridian.", except_session=session_id)
        await self.send_snapshots()
        return session_id, player

    async def remove_client(self, session_id: str) -> bool:
        async with self._lock:
            player = self.players.pop(session_id, None)
            self.sockets.pop(session_id, None)
            self._send_locks.pop(session_id, None)
            if player and player.get("vehicleId"):
                vehicle = self.geometry.vehicles.get(player["vehicleId"])
                if vehicle and vehicle.get("owner") == session_id:
                    vehicle["owner"] = None
                    vehicle["speed"] = vehicle["vx"] = vehicle["vy"] = vehicle["throttle"] = 0.0
                    vehicle["ai"] = None
            is_empty = not self.players
        if player:
            await self.broadcast_notice(f"{player['name']} left Port Meridian.")
        return is_empty

    async def accept_input(self, session_id: str, payload: object) -> None:
        if not isinstance(payload, dict):
            return
        async with self._lock:
            player = self.players.get(session_id)
            if player is None:
                return
            now = time.monotonic()
            if now - player["lastInputAt"] < 0.012:
                return
            sequence = int(finite_number(payload.get("sequence"), player["lastInputSequence"] + 1))
            if sequence <= player["lastInputSequence"]:
                return
            player["lastInputAt"] = now
            player["lastInputSequence"] = sequence
            player["input"] = {
                "forward": clamp(finite_number(payload.get("forward"), 0), -1, 1),
                "steer": clamp(finite_number(payload.get("steer"), 0), -1, 1),
                "heading": normalize_angle(payload.get("heading", player["a"])),
                "run": bool(payload.get("run")),
                "brake": bool(payload.get("brake")),
                "handbrake": bool(payload.get("handbrake")),
                "climb": bool(payload.get("climb")),
                "descend": bool(payload.get("descend")),
            }

    async def interact(self, session_id: str) -> None:
        async with self._lock:
            player = self.players.get(session_id)
            if player is None:
                return
            ok, message = self.simulation.enter_or_exit(player)
        await self._send(session_id, {"type": "action_result", "action": "interact", "ok": ok, "message": message})
        await self.send_snapshots()

    async def skip_hour(self, session_id: str) -> None:
        async with self._lock:
            if session_id not in self.players:
                return
            self.simulation.clock_minutes = (self.simulation.clock_minutes + 60) % 1440
        await self.send_snapshots()

    async def horn(self, session_id: str) -> None:
        async with self._lock:
            player = self.players.get(session_id)
            if player is None:
                return
            event = self.simulation.horn(player)
        if event is None:
            await self._send(session_id, {"type": "action_result", "action": "horn", "ok": False, "message": "You need to be in a road vehicle to use the horn."})
            return
        await self._send(session_id, {"type": "action_result", "action": "horn", "ok": True, "message": ""})
        await self.broadcast_event({"event": "horn", **event}, except_session=session_id)

    def _player_snapshot(self, player: dict[str, Any]) -> dict[str, Any]:
        vehicle = self.geometry.vehicles.get(player.get("vehicleId") or "")
        return {
            "sessionId": player["sessionId"],
            "name": player["name"],
            "x": player["x"],
            "y": player["y"],
            "a": player["a"],
            "vx": player["vx"],
            "vy": player["vy"],
            "mode": player["mode"],
            "vehicleId": player["vehicleId"],
            "vehicleType": player["vehicleType"],
            "speed": player["speed"],
            "alt": player["alt"],
            "color": player["color"],
            "damage": vehicle["damage"] if vehicle else 0.0,
        }

    def _snapshot_message(self, session_id: str) -> dict[str, Any]:
        own = self.players.get(session_id)
        others = [self._player_snapshot(p) for sid, p in self.players.items() if sid != session_id]
        return {
            "type": "snapshot",
            "serverTime": int(time.time() * 1000),
            "tick": self.simulation.tick_count,
            "seed": self.seed,
            "clockMinutes": self.simulation.clock_minutes,
            "self": self._player_snapshot(own) if own else None,
            "players": others,
            "vehicles": self.simulation.vehicles_snapshot(),
            "peds": self.simulation.peds_snapshot(),
        }

    async def send_snapshots(self) -> None:
        async with self._lock:
            session_ids = list(self.sockets)
            messages = {sid: self._snapshot_message(sid) for sid in session_ids}
        await asyncio.gather(*(self._send(sid, messages[sid]) for sid in session_ids), return_exceptions=True)

    async def broadcast_notice(self, text: str, except_session: str | None = None) -> None:
        async with self._lock:
            session_ids = [sid for sid in self.sockets if sid != except_session]
        message = {"type": "notice", "text": text}
        await asyncio.gather(*(self._send(session_id, message) for session_id in session_ids), return_exceptions=True)

    async def broadcast_event(self, event: dict[str, Any], except_session: str | None = None) -> None:
        async with self._lock:
            session_ids = [sid for sid in self.sockets if sid != except_session]
        message = {"type": "event", **event}
        await asyncio.gather(*(self._send(session_id, message) for session_id in session_ids), return_exceptions=True)

    async def _send(self, session_id: str, message: dict[str, Any]) -> None:
        websocket = self.sockets.get(session_id)
        send_lock = self._send_locks.get(session_id)
        if websocket is None or send_lock is None:
            return
        try:
            async with send_lock:
                await websocket.send_json(message)
        except Exception:
            return

    def _expire_stale_inputs(self, now: float) -> None:
        # A dropped tab or suspended browser must not leave throttle/steering held.
        for player in self.players.values():
            if player["lastInputSequence"] >= 0 and now - player["lastInputAt"] > 0.45:
                heading = player["a"]
                player["input"] = {
                    "forward": 0.0, "steer": 0.0, "heading": heading,
                    "run": False, "brake": True, "handbrake": True,
                    "climb": False, "descend": False,
                }
                player["lastInputAt"] = now

    async def _simulation_loop(self) -> None:
        loop = asyncio.get_running_loop()
        step_seconds = 1.0 / SIM_HZ
        snapshot_seconds = 1.0 / SNAPSHOT_HZ
        previous = loop.time()
        accumulator = 0.0
        snapshot_accumulator = 0.0
        try:
            while not self._stopping:
                await asyncio.sleep(1.0 / 120.0)
                now = loop.time()
                elapsed = min(0.15, max(0.0, now - previous))
                previous = now
                accumulator += elapsed
                snapshot_accumulator += elapsed
                stepped = False
                while accumulator >= step_seconds:
                    self._expire_stale_inputs(now)
                    self.simulation.step(self.players, step_seconds)
                    accumulator -= step_seconds
                    stepped = True
                if snapshot_accumulator >= snapshot_seconds:
                    snapshot_accumulator %= snapshot_seconds
                    if self.players:
                        await self.send_snapshots()
                if not stepped and accumulator > 0:
                    await asyncio.sleep(min(step_seconds - accumulator, 0.004))
        except asyncio.CancelledError:
            pass

    async def stop(self) -> None:
        self._stopping = True
        task = self._task
        self._task = None
        if task and task is not asyncio.current_task():
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass


class RoomManager:
    def __init__(self) -> None:
        self.rooms: dict[str, CityRoom] = {}
        self._lock = asyncio.Lock()

    async def join(self, room_id: str, websocket: WebSocket, options: dict[str, Any]) -> tuple[CityRoom, str, dict[str, Any]]:
        async with self._lock:
            room = self.rooms.get(room_id)
            if room is None:
                room = CityRoom(room_id, options.get("seed"), options.get("manifest"))
                room.start()
                self.rooms[room_id] = room
            try:
                session_id, player = await room.add_client(websocket, options)
            except Exception:
                if not room.players:
                    self.rooms.pop(room_id, None)
                    await room.stop()
                raise
        return room, session_id, player

    async def leave(self, room: CityRoom, session_id: str) -> None:
        is_empty = await room.remove_client(session_id)
        if not is_empty:
            await room.send_snapshots()
            return
        async with self._lock:
            if self.rooms.get(room.room_id) is room and not room.players:
                self.rooms.pop(room.room_id, None)
                await room.stop()

    async def shutdown(self) -> None:
        async with self._lock:
            rooms = list(self.rooms.values())
            self.rooms.clear()
        await asyncio.gather(*(room.stop() for room in rooms), return_exceptions=True)
