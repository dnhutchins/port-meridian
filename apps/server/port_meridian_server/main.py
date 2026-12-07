from __future__ import annotations

import os
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

PROJECT_ROOT = Path(__file__).resolve().parents[3]
SHARED_PYTHON = PROJECT_ROOT / "packages" / "shared" / "python"
if SHARED_PYTHON.exists() and str(SHARED_PYTHON) not in sys.path:
    sys.path.insert(0, str(SHARED_PYTHON))

from port_meridian_shared import GENERATOR_VERSION, PROTOCOL_VERSION  # noqa: E402
from .room import RoomFullError, RoomManager, WorldManifestError  # noqa: E402


def allowed_origins() -> list[str]:
    raw = os.getenv("ALLOWED_ORIGINS", "*").strip()
    if raw == "*":
        return ["*"]
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


rooms = RoomManager()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    await rooms.shutdown()


app = FastAPI(
    title="Port Meridian Game Server",
    version="0.8.5",
    description="Python-authoritative simulation server for Port Meridian multiplayer.",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins(),
    allow_methods=["GET", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/health")
async def health() -> dict[str, Any]:
    active_players = sum(len(room.players) for room in rooms.rooms.values())
    return {
        "ok": True,
        "service": "port-meridian-python-simulation",
        "protocolVersion": PROTOCOL_VERSION,
        "generatorVersion": GENERATOR_VERSION,
        "simulationHz": 30,
        "snapshotHz": 15,
        "activeRooms": len(rooms.rooms),
        "activePlayers": active_players,
        "worldsReady": sum(bool(room.geometry.roads) for room in rooms.rooms.values()),
    }


@app.get("/")
async def root() -> dict[str, str]:
    return {"service": "Port Meridian Python Simulation", "health": "/health", "websocket": "/ws/port_meridian"}


@app.websocket("/ws/{room_id}")
async def city_socket(websocket: WebSocket, room_id: str) -> None:
    origin = websocket.headers.get("origin")
    origins = allowed_origins()
    if origin and "*" not in origins and origin not in origins:
        await websocket.close(code=1008, reason="Origin not allowed")
        return

    await websocket.accept()
    room = None
    session_id = None
    try:
        try:
            join_message = await websocket.receive_json()
        except Exception:
            await websocket.send_json({"type": "error", "message": "Expected a JSON join message."})
            await websocket.close(code=1003, reason="Invalid join message")
            return

        if not isinstance(join_message, dict) or join_message.get("type") != "join":
            await websocket.send_json({"type": "error", "message": "First message must be type=join."})
            await websocket.close(code=1008, reason="Join required")
            return
        if join_message.get("protocolVersion") != PROTOCOL_VERSION:
            await websocket.send_json({
                "type": "error",
                "message": f"Protocol mismatch. Client {join_message.get('protocolVersion')}; server {PROTOCOL_VERSION}.",
            })
            await websocket.close(code=1008, reason="Protocol mismatch")
            return

        options = {
            "seed": join_message.get("seed"),
            "name": join_message.get("name"),
            "spawn": join_message.get("spawn") if isinstance(join_message.get("spawn"), dict) else {},
            "manifest": join_message.get("manifest") if isinstance(join_message.get("manifest"), dict) else None,
        }
        try:
            room, session_id, _player = await rooms.join(room_id, websocket, options)
        except RoomFullError as error:
            await websocket.send_json({"type": "error", "message": str(error)})
            await websocket.close(code=1013, reason="City full")
            return
        except WorldManifestError as error:
            await websocket.send_json({"type": "error", "message": str(error)})
            await websocket.close(code=1008, reason="Invalid world manifest")
            return

        while True:
            message = await websocket.receive_json()
            if not isinstance(message, dict):
                continue
            message_type = message.get("type")
            if message_type == "input":
                await room.accept_input(session_id, message)
            elif message_type == "interact":
                await room.interact(session_id)
            elif message_type == "skip_hour":
                await room.skip_hour(session_id)
            elif message_type == "horn":
                await room.horn(session_id)
            elif message_type == "ping":
                await websocket.send_json({"type": "pong", "time": message.get("time")})
    except WebSocketDisconnect:
        pass
    except Exception as error:
        try:
            await websocket.send_json({"type": "error", "message": "Server could not process that message."})
        except Exception:
            pass
        print(f"[Port Meridian] websocket error in room {room_id}: {error}", flush=True)
    finally:
        if room is not None and session_id is not None:
            await rooms.leave(room, session_id)
