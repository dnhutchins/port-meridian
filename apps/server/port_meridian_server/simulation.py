"""Authoritative fixed-step Port Meridian world simulation.

The browser still constructs the deterministic v8 static city and sends a bounded
collision/navigation manifest when a room is first created. Dynamic actor state
(players, vehicles, traffic and pedestrians) is owned and advanced here.
"""
from __future__ import annotations

import math
import random
from bisect import bisect_right
from dataclasses import dataclass, field
from typing import Any

from port_meridian_shared import WORLD_WIDTH, WORLD_HEIGHT, clamp, finite_number, normalize_angle

SIM_HZ = 30
SNAPSHOT_HZ = 15
MAX_BUILDINGS = 5000
MAX_ROADS = 240
MAX_ROAD_POINTS = 1800
MAX_VEHICLES = 180
MAX_PEDS = 500

VEHICLE_SPECS: dict[str, dict[str, float]] = {
    "compact": {"max": 290, "acc": 235, "turn": 2.55, "mass": 1.0, "length": 42, "width": 23},
    "sport": {"max": 410, "acc": 330, "turn": 2.90, "mass": 0.8, "length": 47, "width": 23},
    "pickup": {"max": 270, "acc": 205, "turn": 2.05, "mass": 1.25, "length": 49, "width": 25},
    "van": {"max": 255, "acc": 190, "turn": 1.95, "mass": 1.35, "length": 51, "width": 26},
    "truck": {"max": 205, "acc": 135, "turn": 1.45, "mass": 2.2, "length": 68, "width": 29},
    "bus": {"max": 190, "acc": 125, "turn": 1.25, "mass": 2.6, "length": 112, "width": 27},
    "tow": {"max": 240, "acc": 170, "turn": 1.8, "mass": 2.0, "length": 62, "width": 27},
    "plane": {"max": 520, "acc": 170, "turn": 1.15, "mass": 1.5, "length": 72, "width": 62},
}


def _safe_list(value: object, limit: int) -> list[Any]:
    return value[:limit] if isinstance(value, list) else []


def _exp_blend(dt: float, response: float) -> float:
    return 1.0 - math.exp(-dt * response)


@dataclass(slots=True)
class Road:
    width: float
    points: list[tuple[float, float]]
    junctions: list[dict[str, Any]]
    cumulative: list[float] = field(default_factory=list)
    length: float = 0.0

    def __post_init__(self) -> None:
        self.cumulative = [0.0]
        for a, b in zip(self.points, self.points[1:]):
            self.cumulative.append(self.cumulative[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
        self.length = self.cumulative[-1]

    def sample(self, distance: float) -> tuple[float, float, float, float]:
        if len(self.points) < 2:
            return (*self.points[0], 1.0, 0.0) if self.points else (0.0, 0.0, 1.0, 0.0)
        s = clamp(distance, 0.0, self.length)
        index = min(len(self.cumulative) - 2, max(0, bisect_right(self.cumulative, s) - 1))
        a, b = self.points[index], self.points[index + 1]
        segment = max(1e-6, self.cumulative[index + 1] - self.cumulative[index])
        t = (s - self.cumulative[index]) / segment
        return (
            a[0] + (b[0] - a[0]) * t,
            a[1] + (b[1] - a[1]) * t,
            (b[0] - a[0]) / segment,
            (b[1] - a[1]) / segment,
        )


class WorldGeometry:
    """Static world collision and navigation data supplied by the v8 generator."""

    def __init__(self, seed: str, manifest: dict[str, Any]) -> None:
        self.seed = seed
        self.width = WORLD_WIDTH
        self.height = WORLD_HEIGHT
        self.buildings: list[dict[str, float]] = []
        self.roads: list[Road] = []
        self.vehicles: dict[str, dict[str, Any]] = {}
        self.peds: dict[str, dict[str, Any]] = {}
        self.building_grid: dict[tuple[int, int], list[dict[str, float]]] = {}
        raw_shore = manifest.get("shore") if isinstance(manifest.get("shore"), dict) else {}
        self.shore = {
            key: finite_number(raw_shore.get(key), default)
            for key, default in {"base": 5660, "a1": 118, "f1": 690, "p1": 0.35, "a2": 54, "f2": 1770, "p2": 1.1}.items()
        }
        self._load_buildings(manifest.get("buildings"))
        self._index_buildings()
        self._load_roads(manifest.get("roads"))
        self._load_vehicles(manifest.get("vehicles"))
        self._load_peds(manifest.get("peds"))

    def _load_buildings(self, value: object) -> None:
        for raw in _safe_list(value, MAX_BUILDINGS):
            if not isinstance(raw, dict):
                continue
            x, y = finite_number(raw.get("x"), -1), finite_number(raw.get("y"), -1)
            w, h = finite_number(raw.get("w"), 0), finite_number(raw.get("h"), 0)
            if x < 0 or y < 0 or w <= 0 or h <= 0 or x + w > self.width or y + h > self.height:
                continue
            self.buildings.append({"x": x, "y": y, "w": w, "h": h, "top": finite_number(raw.get("top"), 100)})

    def _index_buildings(self) -> None:
        cell = 256.0
        for building in self.buildings:
            x0 = int(building["x"] // cell)
            x1 = int((building["x"] + building["w"]) // cell)
            y0 = int(building["y"] // cell)
            y1 = int((building["y"] + building["h"]) // cell)
            for cx in range(x0, x1 + 1):
                for cy in range(y0, y1 + 1):
                    self.building_grid.setdefault((cx, cy), []).append(building)

    def _load_roads(self, value: object) -> None:
        raw_roads = _safe_list(value, MAX_ROADS)
        for raw in raw_roads:
            if not isinstance(raw, dict):
                self.roads.append(Road(70, [(0.0, 0.0), (1.0, 0.0)], []))
                continue
            raw_points = _safe_list(raw.get("points"), MAX_ROAD_POINTS)
            points: list[tuple[float, float]] = []
            for point in raw_points:
                if not isinstance(point, dict):
                    continue
                x, y = finite_number(point.get("x"), -1), finite_number(point.get("y"), -1)
                if 0 <= x <= self.width and 0 <= y <= self.height:
                    points.append((x, y))
            if len(points) < 2:
                # Preserve the generator's road indices so vehicle/pedestrian
                # references remain stable even if a malformed path is skipped.
                self.roads.append(Road(70, [(0.0, 0.0), (1.0, 0.0)], []))
                continue
            junctions = []
            for j in _safe_list(raw.get("junctions"), 1000):
                if not isinstance(j, dict):
                    continue
                junctions.append({
                    "s": finite_number(j.get("s"), 0),
                    "to": int(clamp(finite_number(j.get("to"), -1), -1, max(-1, len(raw_roads) - 1))),
                    "ts": finite_number(j.get("ts"), 0),
                    "end": bool(j.get("end")),
                    "gap": max(0.0, finite_number(j.get("gap"), 0)),
                })
            self.roads.append(Road(clamp(finite_number(raw.get("width"), 80), 30, 240), points, junctions))

    def _load_vehicles(self, value: object) -> None:
        for index, raw in enumerate(_safe_list(value, MAX_VEHICLES)):
            if not isinstance(raw, dict):
                continue
            vehicle_type = raw.get("type")
            if vehicle_type not in VEHICLE_SPECS:
                continue
            vehicle_id = str(raw.get("id") or f"veh-{index}")[:32]
            x, y = finite_number(raw.get("x"), -1), finite_number(raw.get("y"), -1)
            if not (0 <= x <= self.width and 0 <= y <= self.height):
                continue
            ai_raw = raw.get("ai") if isinstance(raw.get("ai"), dict) else None
            ai = None
            if ai_raw and self.roads:
                ri = int(clamp(finite_number(ai_raw.get("ri"), -1), -1, len(self.roads) - 1))
                if ri >= 0:
                    ai = {
                        "ri": ri,
                        "s": clamp(finite_number(ai_raw.get("s"), 0), 0, self.roads[ri].length),
                        "dir": -1 if finite_number(ai_raw.get("dir"), 1) < 0 else 1,
                        "lat": finite_number(ai_raw.get("lat"), 0),
                        "speed": clamp(finite_number(ai_raw.get("speed"), 0), 0, VEHICLE_SPECS[vehicle_type]["max"]),
                        "cruise": clamp(finite_number(ai_raw.get("cruise"), 100), 20, VEHICLE_SPECS[vehicle_type]["max"]),
                        "wait": 0.0,
                        "cool": 0.5,
                        "honk": 0.0,
                    }
            self.vehicles[vehicle_id] = {
                "id": vehicle_id,
                "type": vehicle_type,
                "x": x,
                "y": y,
                "a": normalize_angle(raw.get("a", 0)),
                "speed": clamp(finite_number(raw.get("speed"), 0), -100, VEHICLE_SPECS[vehicle_type]["max"]),
                "vx": finite_number(raw.get("vx"), 0),
                "vy": finite_number(raw.get("vy"), 0),
                "alt": clamp(finite_number(raw.get("alt"), 0), 0, 900),
                "damage": clamp(finite_number(raw.get("damage"), 0), 0, 1.5),
                "color": str(raw.get("color") or "#d6dce0")[:16],
                "throttle": 0.0,
                "steer": 0.0,
                "owner": None,
                "ai": ai,
                "pitch": 0.0,
                "roll": 0.0,
                "last_safe_x": x,
                "last_safe_y": y,
                "bump_cooldown": 0.0,
            }

    def _load_peds(self, value: object) -> None:
        for index, raw in enumerate(_safe_list(value, MAX_PEDS)):
            if not isinstance(raw, dict):
                continue
            ri = int(finite_number(raw.get("ri"), -1))
            if not self.roads or ri < 0 or ri >= len(self.roads):
                continue
            p = {
                "id": str(raw.get("id") or f"ped-{index}")[:32],
                "ri": ri,
                "s": clamp(finite_number(raw.get("s"), 0), 0, self.roads[ri].length),
                "dir": -1 if finite_number(raw.get("dir"), 1) < 0 else 1,
                "side": -1 if finite_number(raw.get("side"), 1) < 0 else 1,
                "off": clamp(finite_number(raw.get("off"), self.roads[ri].width * 0.5 + 14), 0, 220),
                "speed": clamp(finite_number(raw.get("speed"), 15), 4, 40),
                "panic": 0.0,
                "phase": finite_number(raw.get("phase"), 0),
                "x": finite_number(raw.get("x"), 0),
                "y": finite_number(raw.get("y"), 0),
                "a": normalize_angle(raw.get("a", 0)),
                "shirt": str(raw.get("shirt") or "#c75b4a")[:16],
                "pants": str(raw.get("pants") or "#2b3440")[:16],
                "skin": str(raw.get("skin") or "#c99a76")[:16],
                "hair": str(raw.get("hair") or "#29231f")[:16],
            }
            self.peds[p["id"]] = p

    def shore_x(self, y: float) -> float:
        s = self.shore
        return s["base"] + s["a1"] * math.sin(y / max(1, s["f1"]) + s["p1"]) + s["a2"] * math.sin(y / max(1, s["f2"]) + s["p2"])

    def clamp_position(self, x: float, y: float, *, flying: bool = False) -> tuple[float, float]:
        y = clamp(y, 18, self.height - 18)
        right = self.width - 18 if flying else self.shore_x(y) - 34
        return clamp(x, 18, right), y

    def building_hit(self, x: float, y: float, half_x: float, half_y: float, *, altitude: float = 0) -> bool:
        cell = 256.0
        x0, x1 = int((x - half_x) // cell), int((x + half_x) // cell)
        y0, y1 = int((y - half_y) // cell), int((y + half_y) // cell)
        checked: set[int] = set()
        for cx in range(x0, x1 + 1):
            for cy in range(y0, y1 + 1):
                for b in self.building_grid.get((cx, cy), ()):
                    marker = id(b)
                    if marker in checked:
                        continue
                    checked.add(marker)
                    if x + half_x <= b["x"] or x - half_x >= b["x"] + b["w"]:
                        continue
                    if y + half_y <= b["y"] or y - half_y >= b["y"] + b["h"]:
                        continue
                    if altitude > 20 and altitude + 18 >= b["top"]:
                        continue
                    return True
        return False

    def road_sample(self, road_index: int, distance: float) -> tuple[float, float, float, float]:
        if road_index < 0 or road_index >= len(self.roads):
            return 0.0, 0.0, 1.0, 0.0
        return self.roads[road_index].sample(distance)


class CitySimulation:
    """Deterministic fixed-step simulation of the dynamic city actors."""

    def __init__(self, geometry: WorldGeometry, seed_hash: int) -> None:
        self.world = geometry
        self.rng = random.Random(seed_hash)
        self.tick_count = 0
        self.clock_minutes = 14 * 60 + 32.0
        self.cash_by_player: dict[str, int] = {}
        self.crashes_by_player: dict[str, int] = {}

    def step(self, players: dict[str, dict[str, Any]], dt: float) -> None:
        self.tick_count += 1
        self.clock_minutes = (self.clock_minutes + dt * 0.75) % 1440
        self._step_traffic(players, dt)
        self._step_pedestrians(players, dt)
        for player in list(players.values()):
            if player.get("vehicleId"):
                vehicle = self.world.vehicles.get(player["vehicleId"])
                if vehicle is None or vehicle.get("owner") != player["sessionId"]:
                    player["vehicleId"] = None
                    player["mode"] = "foot"
                else:
                    self._step_player_vehicle(player, vehicle, dt)
            else:
                self._step_player_foot(player, dt)
        self._resolve_player_vehicle_collisions(players)
        self._resolve_player_collisions(players)

    def _step_player_foot(self, player: dict[str, Any], dt: float) -> None:
        controls = player["input"]
        player["a"] = normalize_angle(controls.get("heading", player["a"]))
        forward = clamp(controls.get("forward", 0), -1, 1)
        strafe = clamp(controls.get("steer", 0), -1, 1)
        ca, sa = math.cos(player["a"]), math.sin(player["a"])
        mx, my = ca * forward - sa * strafe, sa * forward + ca * strafe
        magnitude = math.hypot(mx, my)
        if magnitude > 1:
            mx, my = mx / magnitude, my / magnitude
        speed = 46.0 if controls.get("run") else 23.0
        moving = magnitude > 1e-5
        blend = _exp_blend(dt, 9.5 if moving else 12.5)
        player["vx"] += (mx * speed - player["vx"]) * blend
        player["vy"] += (my * speed - player["vy"]) * blend
        nx, ny = player["x"] + player["vx"] * dt, player["y"] + player["vy"] * dt
        if not self.world.building_hit(nx, player["y"], 10, 9):
            player["x"], _ = self.world.clamp_position(nx, player["y"])
        else:
            player["vx"] = 0.0
        if not self.world.building_hit(player["x"], ny, 10, 9):
            _, player["y"] = self.world.clamp_position(player["x"], ny)
        else:
            player["vy"] = 0.0
        player["mode"] = "foot"
        player["speed"] = math.hypot(player["vx"], player["vy"])
        player["alt"] = 0.0

    def _step_player_vehicle(self, player: dict[str, Any], vehicle: dict[str, Any], dt: float) -> None:
        controls = player["input"]
        spec = VEHICLE_SPECS[vehicle["type"]]
        forward = clamp(controls.get("forward", 0), -1, 1)
        steer_input = clamp(controls.get("steer", 0), -1, 1)
        vehicle["throttle"] += (forward - vehicle["throttle"]) * _exp_blend(dt, 14 if abs(forward) < 0.01 else 5.5)
        vehicle["steer"] += (steer_input - vehicle["steer"]) * _exp_blend(dt, 8.5)
        condition = clamp(1.0 - vehicle["damage"], 0.0, 1.0)
        max_speed = spec["max"] * (0.45 + 0.55 * condition)
        if vehicle["type"] == "plane":
            if vehicle["throttle"] > 0.015:
                vehicle["speed"] = clamp(vehicle["speed"] + spec["acc"] * vehicle["throttle"] * dt, -45, spec["max"])
            elif vehicle["throttle"] < -0.015:
                vehicle["speed"] = clamp(vehicle["speed"] + 260 * vehicle["throttle"] * dt, -45, spec["max"])
            else:
                vehicle["speed"] *= math.exp(-dt * 0.13)
            if controls.get("brake"):
                vehicle["speed"] *= math.exp(-dt * 1.6)
            factor = 0.2 + min(1.0, abs(vehicle["speed"]) / 210) * 0.8
            vehicle["a"] = normalize_angle(vehicle["a"] + vehicle["steer"] * spec["turn"] * factor * dt * (-1 if vehicle["speed"] < 0 else 1))
            if controls.get("climb") and vehicle["speed"] > 110:
                vehicle["alt"] = clamp(vehicle["alt"] + 72 * dt, 0, 900)
            elif controls.get("descend"):
                vehicle["alt"] = clamp(vehicle["alt"] - 78 * dt, 0, 900)
            elif vehicle["alt"] > 0:
                vehicle["alt"] = clamp(vehicle["alt"] - 7 * dt, 0, 900)
            if vehicle["alt"] > 0 and vehicle["speed"] < 90:
                vehicle["alt"] = max(0, vehicle["alt"] - 30 * dt)
            flying = vehicle["alt"] > 20
        else:
            if vehicle["damage"] >= 1:
                vehicle["throttle"] = 0.0
            if vehicle["throttle"] > 0.015:
                vehicle["speed"] = clamp(vehicle["speed"] + spec["acc"] * vehicle["throttle"] * dt * (0.6 + 0.4 * condition), -70, max_speed)
            elif vehicle["throttle"] < -0.015:
                vehicle["speed"] = clamp(vehicle["speed"] + spec["acc"] * 1.22 * vehicle["throttle"] * dt, -95, max_speed)
            else:
                vehicle["speed"] *= math.exp(-dt * 0.42)
            if vehicle["speed"] > max_speed:
                vehicle["speed"] += (max_speed - vehicle["speed"]) * _exp_blend(dt, 2)
            if controls.get("brake"):
                vehicle["speed"] *= math.exp(-dt * 2.8)
            if controls.get("handbrake"):
                vehicle["speed"] *= math.exp(-dt * 7)
            vehicle["speed"] = clamp(vehicle["speed"], -95, max_speed)
            vehicle["a"] = normalize_angle(vehicle["a"] + vehicle["steer"] * spec["turn"] * (0.16 + min(1, abs(vehicle["speed"]) / 220) * 0.78) * dt * (-1 if vehicle["speed"] < 0 else 1))
            flying = False
        traction = 7.5 if vehicle["type"] == "plane" else (4.1 if vehicle["type"] in {"bus", "truck"} else (2.2 if controls.get("handbrake") else 6.2))
        blend = _exp_blend(dt, traction)
        vehicle["vx"] += (math.cos(vehicle["a"]) * vehicle["speed"] - vehicle["vx"]) * blend
        vehicle["vy"] += (math.sin(vehicle["a"]) * vehicle["speed"] - vehicle["vy"]) * blend
        nx, ny = vehicle["x"] + vehicle["vx"] * dt, vehicle["y"] + vehicle["vy"] * dt
        half_x, half_y = self._vehicle_aabb(vehicle)
        blocked = self.world.building_hit(nx, ny, half_x, half_y, altitude=vehicle["alt"] if flying else 0)
        if blocked:
            impact = math.hypot(vehicle["vx"], vehicle["vy"])
            vehicle["speed"] *= -0.16
            vehicle["vx"] *= 0.08
            vehicle["vy"] *= 0.08
            vehicle["damage"] = clamp(vehicle["damage"] + impact / 1100, 0, 1.5)
            if impact > 90:
                self.crashes_by_player[player["sessionId"]] = self.crashes_by_player.get(player["sessionId"], 0) + 1
        else:
            vehicle["x"], vehicle["y"] = self.world.clamp_position(nx, ny, flying=flying)
            vehicle["last_safe_x"], vehicle["last_safe_y"] = vehicle["x"], vehicle["y"]
        vehicle["bump_cooldown"] = max(0, vehicle["bump_cooldown"] - dt)
        player["x"], player["y"], player["a"] = vehicle["x"], vehicle["y"], vehicle["a"]
        player["vx"], player["vy"] = vehicle["vx"], vehicle["vy"]
        player["mode"] = "vehicle"
        player["vehicleType"] = vehicle["type"]
        player["speed"] = abs(vehicle["speed"])
        player["alt"] = vehicle["alt"]

    @staticmethod
    def _vehicle_aabb(vehicle: dict[str, Any]) -> tuple[float, float]:
        spec = VEHICLE_SPECS[vehicle["type"]]
        ca, sa = abs(math.cos(vehicle["a"])), abs(math.sin(vehicle["a"]))
        return (ca * spec["length"] + sa * spec["width"]) * 0.5, (sa * spec["length"] + ca * spec["width"]) * 0.5

    def _step_traffic(self, players: dict[str, dict[str, Any]], dt: float) -> None:
        world = self.world
        for vehicle in world.vehicles.values():
            ai = vehicle.get("ai")
            if not ai or vehicle.get("owner"):
                continue
            if ai["ri"] >= len(world.roads):
                vehicle["ai"] = None
                continue
            spec = VEHICLE_SPECS[vehicle["type"]]
            hx, hy = math.cos(vehicle["a"]), math.sin(vehicle["a"])
            look = 55 + ai["speed"] * 0.75
            gap = math.inf
            by_player = False

            def probe(ox: float, oy: float, lateral: float, length: float, is_player: bool = False) -> None:
                nonlocal gap, by_player
                dx, dy = ox - vehicle["x"], oy - vehicle["y"]
                ahead = dx * hx + dy * hy
                if ahead <= 0 or ahead > look + length or abs(-dx * hy + dy * hx) > lateral:
                    return
                if ahead - length < gap:
                    gap, by_player = ahead - length, is_player

            for other in world.vehicles.values():
                if other is vehicle or other["alt"] > 20:
                    continue
                dx, dy = other["x"] - vehicle["x"], other["y"] - vehicle["y"]
                if dx * dx + dy * dy > (look + 90) ** 2:
                    continue
                other_spec = VEHICLE_SPECS[other["type"]]
                probe(other["x"], other["y"], (spec["width"] + other_spec["width"]) * 0.45, (spec["length"] + other_spec["length"]) * 0.5, bool(other.get("owner")))
            for player in players.values():
                if not player.get("vehicleId"):
                    probe(player["x"], player["y"], 15, spec["length"] * 0.5 + 6, True)
            for ped in world.peds.values():
                dx, dy = ped["x"] - vehicle["x"], ped["y"] - vehicle["y"]
                if dx * dx + dy * dy <= (look + 40) ** 2:
                    probe(ped["x"], ped["y"], spec["width"] * 0.5 + 5, spec["length"] * 0.5 + 5)
            target = ai["cruise"]
            if gap < look:
                target = ai["cruise"] * clamp((gap - 10) / look, 0, 1)
            ai["speed"] += min(target - ai["speed"], 110 * dt) if target > ai["speed"] else max(target - ai["speed"], -420 * dt)
            if target < 3 and ai["speed"] < 6:
                ai["wait"] += dt
                if ai["wait"] > 7:
                    ai["dir"] *= -1
                    ai["wait"] = 0
            else:
                ai["wait"] = max(0, ai["wait"] - dt)
            ai["cool"] -= dt
            road = world.roads[ai["ri"]]
            previous_s = ai["s"]
            ai["s"] += ai["dir"] * ai["speed"] * dt
            switched = False
            if ai["cool"] <= 0:
                for junction in road.junctions:
                    if (junction["s"] - previous_s) * (junction["s"] - ai["s"]) <= 0 and junction["s"] != previous_s:
                        if junction["to"] >= 0 and (junction["end"] or self.rng.random() < 0.25):
                            next_index = junction["to"]
                            next_road = world.roads[next_index]
                            ai["ri"] = next_index
                            ai["s"] = clamp(junction["ts"], 0, next_road.length)
                            ai["dir"] = 1 if ai["s"] < 25 else (-1 if ai["s"] > next_road.length - 25 else (1 if self.rng.random() < 0.5 else -1))
                            ai["cool"] = 1.2
                            switched = True
                        break
            road = world.roads[ai["ri"]]
            if not switched and (ai["s"] < 0 or ai["s"] > road.length):
                ai["s"] = clamp(ai["s"], 0, road.length)
                ai["dir"] *= -1
            px, py, tx, ty = road.sample(ai["s"])
            desired_lat = road.width * 0.2 * ai["dir"]
            ai["lat"] += (desired_lat - ai["lat"]) * _exp_blend(dt, 2.2)
            target_x, target_y = px - ty * ai["lat"], py + tx * ai["lat"]
            blend = _exp_blend(dt, 7)
            old_x, old_y = vehicle["x"], vehicle["y"]
            vehicle["x"] += (target_x - vehicle["x"]) * blend
            vehicle["y"] += (target_y - vehicle["y"]) * blend
            vehicle["vx"] = (vehicle["x"] - old_x) / max(dt, 1e-4)
            vehicle["vy"] = (vehicle["y"] - old_y) / max(dt, 1e-4)
            movement = math.hypot(vehicle["vx"], vehicle["vy"])
            desired_angle = math.atan2(vehicle["vy"], vehicle["vx"]) if movement > 4 else math.atan2(ty * ai["dir"], tx * ai["dir"])
            vehicle["a"] = normalize_angle(vehicle["a"] + normalize_angle(desired_angle - vehicle["a"]) * _exp_blend(dt, 10 if movement > 4 else 3))
            vehicle["speed"] = ai["speed"]

    def _step_pedestrians(self, players: dict[str, dict[str, Any]], dt: float) -> None:
        world = self.world
        for ped in world.peds.values():
            for vehicle in world.vehicles.values():
                if vehicle.get("owner") and vehicle["type"] != "plane" and abs(vehicle["speed"]) > 35:
                    if (vehicle["x"] - ped["x"]) ** 2 + (vehicle["y"] - ped["y"]) ** 2 < 80 ** 2:
                        ped["panic"] = 3.0
                        break
            if ped["panic"] > 0:
                ped["panic"] = max(0, ped["panic"] - dt)
            speed = 52 if ped["panic"] > 0 else ped["speed"]
            road = world.roads[ped["ri"]]
            ped["s"] += ped["dir"] * speed * dt
            if ped["s"] < 0 or ped["s"] > road.length:
                end_s = 0 if ped["s"] < 0 else road.length
                junction = next((j for j in road.junctions if j["end"] and abs(j["s"] - end_s) < 0.01 and j["gap"] < 40), None)
                if junction and junction["to"] >= 0:
                    next_road = world.roads[junction["to"]]
                    ped["ri"] = junction["to"]
                    ped["s"] = clamp(junction["ts"], 0, next_road.length)
                    ped["dir"] = 1 if ped["s"] < 20 else (-1 if ped["s"] > next_road.length - 20 else (1 if self.rng.random() < 0.5 else -1))
                    road = next_road
                else:
                    ped["s"] = end_s
                    ped["dir"] *= -1
            px, py, tx, ty = world.roads[ped["ri"]].sample(ped["s"])
            off = world.roads[ped["ri"]].width * 0.5 + (19 if ped["panic"] > 0 else 14)
            ped["off"] += (off - ped["off"]) * _exp_blend(dt, 3)
            ped["x"] = px - ty * ped["side"] * ped["off"]
            ped["y"] = py + tx * ped["side"] * ped["off"]
            ped["a"] = math.atan2(ty * ped["dir"], tx * ped["dir"])
            ped["phase"] += dt * speed * 0.42

    def _resolve_player_vehicle_collisions(self, players: dict[str, dict[str, Any]]) -> None:
        owned = [v for v in self.world.vehicles.values() if v.get("owner")]
        for vehicle in owned:
            # Aircraft above the low-altitude collision envelope do not strike
            # cars or pedestrians on the ground.
            if vehicle["alt"] > 20:
                continue
            spec = VEHICLE_SPECS[vehicle["type"]]
            radius = spec["width"] * 0.55
            for other in self.world.vehicles.values():
                if other is vehicle or other["alt"] > 20:
                    continue
                dx, dy = vehicle["x"] - other["x"], vehicle["y"] - other["y"]
                minimum = radius + VEHICLE_SPECS[other["type"]]["width"] * 0.55
                distance = math.hypot(dx, dy)
                if 0.001 < distance < minimum:
                    nx, ny = dx / distance, dy / distance
                    overlap = minimum - distance
                    vehicle["x"] += nx * overlap * 0.7
                    vehicle["y"] += ny * overlap * 0.7
                    other["x"] -= nx * overlap * 0.3
                    other["y"] -= ny * overlap * 0.3
                    relative = (vehicle["vx"] - other["vx"]) * nx + (vehicle["vy"] - other["vy"]) * ny
                    if relative < -1:
                        vehicle["speed"] *= -0.18
                        vehicle["damage"] = clamp(vehicle["damage"] + abs(relative) / 1500, 0, 1.5)
            for ped in self.world.peds.values():
                dx, dy = ped["x"] - vehicle["x"], ped["y"] - vehicle["y"]
                if dx * dx + dy * dy < 80 ** 2 and abs(vehicle["speed"]) > 35:
                    ped["panic"] = max(ped["panic"], 3)

    def _resolve_player_collisions(self, players: dict[str, dict[str, Any]]) -> None:
        foot_players = [p for p in players.values() if not p.get("vehicleId")]
        for i, player in enumerate(foot_players):
            for other in foot_players[i + 1:]:
                dx, dy = player["x"] - other["x"], player["y"] - other["y"]
                distance = math.hypot(dx, dy)
                if 0.001 < distance < 18:
                    overlap = 18 - distance
                    player["x"] += dx / distance * overlap * 0.5
                    player["y"] += dy / distance * overlap * 0.5
                    other["x"] -= dx / distance * overlap * 0.5
                    other["y"] -= dy / distance * overlap * 0.5
        for player in foot_players:
            for vehicle in self.world.vehicles.values():
                if vehicle["alt"] > 20:
                    continue
                spec = VEHICLE_SPECS[vehicle["type"]]
                radius = spec["width"] * 0.55
                dx, dy = player["x"] - vehicle["x"], player["y"] - vehicle["y"]
                distance = math.hypot(dx, dy)
                minimum = radius + 8
                if 0.001 < distance < minimum:
                    player["x"] += dx / distance * (minimum - distance)
                    player["y"] += dy / distance * (minimum - distance)

    def enter_or_exit(self, player: dict[str, Any]) -> tuple[bool, str]:
        vehicle_id = player.get("vehicleId")
        if vehicle_id:
            vehicle = self.world.vehicles.get(vehicle_id)
            if vehicle is None:
                player["vehicleId"] = None
                player["mode"] = "foot"
                return False, "Vehicle no longer available."
            if vehicle["type"] == "plane" and vehicle["alt"] > 12:
                return False, "Land the aircraft before exiting."
            spec = VEHICLE_SPECS[vehicle["type"]]
            out = spec["width"] * 0.5 + 16
            spots = []
            for side in (-1, 1):
                spots.append((vehicle["x"] + math.cos(vehicle["a"] + math.pi / 2) * out * side, vehicle["y"] + math.sin(vehicle["a"] + math.pi / 2) * out * side))
            spots.append((vehicle["x"] - math.cos(vehicle["a"]) * (spec["length"] * 0.5 + 16), vehicle["y"] - math.sin(vehicle["a"]) * (spec["length"] * 0.5 + 16)))
            spot = next(((x, y) for x, y in spots if not self.world.building_hit(x, y, 10, 9)), None)
            if spot is None:
                return False, "There's no room to get out here."
            player["x"], player["y"] = self.world.clamp_position(*spot)
            player["a"] = vehicle["a"]
            player["vx"] = player["vy"] = 0.0
            player["vehicleId"] = None
            player["mode"] = "foot"
            player["vehicleType"] = ""
            vehicle["owner"] = None
            vehicle["speed"] = vehicle["vx"] = vehicle["vy"] = vehicle["throttle"] = 0.0
            vehicle["ai"] = None  # player-owned cars remain parked when vacated
            return True, "You stepped out of the vehicle."

        best = None
        best_distance = math.inf
        for candidate in self.world.vehicles.values():
            if candidate.get("owner") or candidate["alt"] > 10:
                continue
            spec = VEHICLE_SPECS[candidate["type"]]
            radius = max(spec["length"] * 0.5, spec["width"] * 0.6) + 32
            distance = math.hypot(candidate["x"] - player["x"], candidate["y"] - player["y"])
            if distance <= radius and distance < best_distance:
                best, best_distance = candidate, distance
        if best is None:
            return False, "No available vehicle close enough."
        best["owner"] = player["sessionId"]
        best["ai"] = None
        best["speed"] = best["vx"] = best["vy"] = best["throttle"] = best["steer"] = 0.0
        player["vehicleId"] = best["id"]
        player["mode"] = "vehicle"
        player["vehicleType"] = best["type"]
        player["x"], player["y"], player["a"] = best["x"], best["y"], best["a"]
        player["vx"] = player["vy"] = player["speed"] = 0.0
        player["alt"] = best["alt"]
        return True, f"You entered a {best['type']}."

    def horn(self, player: dict[str, Any]) -> dict[str, float] | None:
        vehicle_id = player.get("vehicleId")
        vehicle = self.world.vehicles.get(vehicle_id or "")
        if vehicle is None or vehicle["type"] == "plane":
            return None
        x, y = vehicle["x"], vehicle["y"]
        for ped in self.world.peds.values():
            if (ped["x"] - x) ** 2 + (ped["y"] - y) ** 2 <= 250 ** 2:
                ped["panic"] = max(ped["panic"], 3.0)
        return {"x": x, "y": y, "heading": vehicle["a"], "sessionId": player["sessionId"]}

    def set_player_cash(self, session_id: str, value: int) -> None:
        self.cash_by_player[session_id] = max(0, int(value))

    def vehicles_snapshot(self) -> list[dict[str, Any]]:
        result = []
        for v in self.world.vehicles.values():
            result.append({
                "id": v["id"], "type": v["type"], "x": v["x"], "y": v["y"], "a": v["a"],
                "speed": v["speed"], "vx": v["vx"], "vy": v["vy"], "alt": v["alt"],
                "damage": v["damage"], "color": v["color"], "ownerSessionId": v["owner"],
                "ai": bool(v["ai"]),
                "aiState": ({k: v["ai"][k] for k in ("ri", "s", "dir", "lat", "speed", "cruise", "wait", "cool", "honk")} if v["ai"] else None),
                "pitch": v["pitch"], "roll": v["roll"],
            })
        return result

    def peds_snapshot(self) -> list[dict[str, Any]]:
        fields = ("id", "ri", "s", "dir", "side", "off", "speed", "x", "y", "a", "phase", "panic", "shirt", "pants", "skin", "hair")
        return [{k: p[k] for k in fields} for p in self.world.peds.values()]
