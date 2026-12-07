from __future__ import annotations

import sys
from pathlib import Path
import unittest
import time

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "packages" / "shared" / "python"))
sys.path.insert(0, str(ROOT / "apps" / "server"))

from fastapi.testclient import TestClient  # noqa: E402
from port_meridian_server.main import app  # noqa: E402
from port_meridian_server.simulation import CitySimulation, WorldGeometry  # noqa: E402
from port_meridian_server.room import CityRoom, WorldManifestError  # noqa: E402
from port_meridian_shared import hash_seed, normalize_city_seed  # noqa: E402


def small_manifest(seed: str = "copper-harbor-42") -> dict:
    return {
        "seed": seed,
        "generatorVersion": 8,
        "bounds": {"width": 14080, "height": 11440},
        "shore": {"base": 6200, "a1": 0, "f1": 690, "p1": 0, "a2": 0, "f2": 1770, "p2": 0},
        "buildings": [{"x": 260, "y": 80, "w": 80, "h": 120, "top": 100}],
        "roads": [{
            "width": 80,
            "points": [{"x": 50, "y": 300}, {"x": 300, "y": 300}, {"x": 600, "y": 300}],
            "junctions": [],
        }],
        "vehicles": [
            {"id": "veh-0", "type": "compact", "x": 150, "y": 300, "a": 0, "color": "#d6dce0",
             "ai": {"ri": 0, "s": 100, "dir": 1, "lat": 16, "speed": 0, "cruise": 100}},
            {"id": "veh-1", "type": "plane", "x": 520, "y": 420, "a": 0, "color": "#e2e7e8", "ai": None},
        ],
        "peds": [
            {"id": "ped-0", "ri": 0, "s": 120, "dir": 1, "side": 1, "off": 54, "speed": 14,
             "phase": 0, "x": 170, "y": 354, "a": 0, "shirt": "#c75b4a"}
        ],
    }


class SharedProtocolTests(unittest.TestCase):
    def test_seed_normalization(self) -> None:
        self.assertEqual(normalize_city_seed("  COPPER-HARBOR-42  "), "copper-harbor-42")
        self.assertEqual(normalize_city_seed(""), "port-meridian-8")

    def test_seed_hash_is_stable(self) -> None:
        self.assertEqual(hash_seed("copper-harbor-42"), hash_seed("COPPER-HARBOR-42"))
        self.assertNotEqual(hash_seed("copper-harbor-42"), hash_seed("amber-pier-17"))


class AuthoritativeSimulationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.geometry = WorldGeometry("copper-harbor-42", small_manifest())
        self.sim = CitySimulation(self.geometry, hash_seed("copper-harbor-42"))
        self.player = {
            "sessionId": "player-one", "name": "Driver", "x": 100.0, "y": 500.0, "a": 0.0,
            "vx": 0.0, "vy": 0.0, "mode": "foot", "vehicleId": None, "vehicleType": "", "speed": 0.0,
            "alt": 0.0, "input": {"forward": 0.0, "steer": 0.0, "heading": 0.0, "run": False,
                                    "brake": False, "handbrake": False, "climb": False, "descend": False},
        }
        self.players = {self.player["sessionId"]: self.player}

    def test_player_movement_is_advanced_by_server_tick(self) -> None:
        start_x = self.player["x"]
        self.player["input"].update({"forward": 1.0, "heading": 0.0})
        for _ in range(30):
            self.sim.step(self.players, 1 / 30)
        self.assertGreater(self.player["x"], start_x + 10)
        self.assertEqual(self.player["mode"], "foot")

    def test_vehicle_claim_and_physics_are_server_owned(self) -> None:
        self.player["x"], self.player["y"] = 100, 300
        ok, _ = self.sim.enter_or_exit(self.player)
        self.assertTrue(ok)
        self.assertEqual(self.player["vehicleId"], "veh-0")
        vehicle = self.geometry.vehicles["veh-0"]
        self.assertEqual(vehicle["owner"], self.player["sessionId"])
        start_x = vehicle["x"]
        self.player["input"].update({"forward": 1.0, "steer": 0.0})
        for _ in range(30):
            self.sim.step(self.players, 1 / 30)
        self.assertGreater(vehicle["x"], start_x)
        self.assertGreater(vehicle["speed"], 0)

    def test_stale_input_is_neutralized(self) -> None:
        room = CityRoom("stale-input-test", "copper-harbor-42", small_manifest())
        player = {
            "a": 0.25, "lastInputAt": 10.0, "lastInputSequence": 1,
            "input": {"forward": 1.0, "steer": 1.0, "heading": 0.25, "run": True,
                      "brake": False, "handbrake": False, "climb": False, "descend": False},
        }
        room.players["player-one"] = player
        room._expire_stale_inputs(11.0)
        self.assertEqual(player["input"]["forward"], 0.0)
        self.assertEqual(player["input"]["steer"], 0.0)
        self.assertTrue(player["input"]["brake"])
        self.assertTrue(player["input"]["handbrake"])

    def test_horn_panics_nearby_pedestrians(self) -> None:
        self.player["x"], self.player["y"] = 100, 300
        ok, _ = self.sim.enter_or_exit(self.player)
        self.assertTrue(ok)
        ped = self.geometry.peds["ped-0"]
        self.assertEqual(ped["panic"], 0)
        self.assertIsNotNone(self.sim.horn(self.player))
        self.assertGreaterEqual(ped["panic"], 3)

    def test_aircraft_above_collision_envelope_does_not_push_foot_player(self) -> None:
        plane = self.geometry.vehicles["veh-1"]
        plane["alt"] = 120
        self.player["x"], self.player["y"] = plane["x"] + 20, plane["y"]
        before = (self.player["x"], self.player["y"])
        self.sim._resolve_player_collisions(self.players)
        self.assertEqual((self.player["x"], self.player["y"]), before)

    def test_traffic_and_pedestrians_advance_on_server(self) -> None:
        car = self.geometry.vehicles["veh-0"]
        ped = self.geometry.peds["ped-0"]
        start_car = car["x"]
        start_ped = ped["s"]
        for _ in range(30):
            self.sim.step({}, 1 / 30)
        self.assertNotEqual(car["x"], start_car)
        self.assertNotEqual(ped["s"], start_ped)

    def test_world_geometry_uses_expanded_v8_bounds(self) -> None:
        self.assertEqual((self.geometry.width, self.geometry.height), (14080, 11440))
        x, y = self.geometry.clamp_position(13990, 11390, flying=True)
        self.assertLessEqual(x, 14062)
        self.assertLessEqual(y, 11422)

    def test_buildings_block_player_movement(self) -> None:
        self.player["x"], self.player["y"], self.player["a"] = 220, 130, 0
        self.player["input"].update({"forward": 1.0, "heading": 0.0})
        for _ in range(90):
            self.sim.step(self.players, 1 / 30)
        self.assertLess(self.player["x"], 260)


class MultiplayerWebSocketTests(unittest.TestCase):
    def test_two_clients_share_one_authoritative_seeded_city(self) -> None:
        with TestClient(app) as client:
            health = client.get("/health").json()
            self.assertTrue(health["ok"])
            self.assertEqual(health["simulationHz"], 30)
            with client.websocket_connect("/ws/port_meridian") as first:
                first.send_json({
                    "type": "join", "protocolVersion": 3,
                    "seed": "copper-harbor-42", "name": "First",
                    "spawn": {"x": 100, "y": 500, "a": 0},
                    "manifest": small_manifest(),
                })
                welcome_one = first.receive_json()
                self.assertEqual(welcome_one["type"], "welcome")
                self.assertEqual(welcome_one["seed"], "copper-harbor-42")
                initial = first.receive_json()
                self.assertEqual(initial["type"], "snapshot")
                self.assertEqual(initial["self"]["name"], "First")
                self.assertEqual(len(initial["vehicles"]), 2)

                with client.websocket_connect("/ws/port_meridian") as second:
                    second.send_json({
                        "type": "join", "protocolVersion": 3,
                        "seed": "a-different-seed", "name": "Second",
                        "spawn": {"x": 120, "y": 500, "a": 0},
                        "manifest": small_manifest("a-different-seed"),
                    })
                    welcome_two = second.receive_json()
                    self.assertEqual(welcome_two["type"], "welcome")
                    self.assertEqual(welcome_two["seed"], "copper-harbor-42")
                    self.assertEqual(welcome_two["playerCount"], 2)
                    snapshot = second.receive_json()
                    self.assertEqual(snapshot["type"], "snapshot")
                    self.assertEqual(snapshot["self"]["name"], "Second")
                    self.assertEqual(len(snapshot["players"]), 1)
                    self.assertEqual(snapshot["players"][0]["name"], "First")
                    self.assertEqual(snapshot["seed"], "copper-harbor-42")
                    self.assertLess(((snapshot["self"]["x"] - initial["self"]["x"]) ** 2 + (snapshot["self"]["y"] - initial["self"]["y"]) ** 2) ** 0.5, 200)

    def test_websocket_input_changes_server_player_state(self) -> None:
        with TestClient(app) as client:
            with client.websocket_connect("/ws/input-test") as socket:
                socket.send_json({
                    "type": "join", "protocolVersion": 3, "seed": "copper-harbor-42", "name": "Mover",
                    "spawn": {"x": 100, "y": 500, "a": 0}, "manifest": small_manifest(),
                })
                self.assertEqual(socket.receive_json()["type"], "welcome")
                initial = socket.receive_json()
                initial_x = initial["self"]["x"]
                socket.send_json({"type": "input", "sequence": 1, "forward": 1, "steer": 0, "heading": 0})
                time.sleep(0.18)
                latest = None
                for _ in range(5):
                    message = socket.receive_json()
                    if message.get("type") == "snapshot":
                        latest = message
                        if latest["self"]["x"] > initial_x + 0.5:
                            break
                self.assertIsNotNone(latest)
                self.assertGreater(latest["self"]["x"], initial_x + 0.5)

    def test_interact_claims_a_vehicle(self) -> None:
        manifest = small_manifest()
        with TestClient(app) as client:
            with client.websocket_connect("/ws/claim-test") as socket:
                socket.send_json({
                    "type": "join", "protocolVersion": 3, "seed": "copper-harbor-42", "name": "Claimant",
                    "spawn": {"x": 100, "y": 300, "a": 0}, "manifest": manifest,
                })
                self.assertEqual(socket.receive_json()["type"], "welcome")
                self.assertEqual(socket.receive_json()["type"], "snapshot")
                socket.send_json({"type": "interact"})
                action = socket.receive_json()
                self.assertEqual(action["type"], "action_result")
                self.assertTrue(action["ok"])

    def test_world_manifest_rejects_old_or_incompatible_bounds(self) -> None:
        manifest = small_manifest()
        manifest["bounds"] = {"width": 6400, "height": 5200}
        with self.assertRaises(WorldManifestError):
            CityRoom("bad-bounds", "copper-harbor-42", manifest)

    def test_first_player_must_supply_world_manifest(self) -> None:
        with self.assertRaises(WorldManifestError):
            CityRoom("missing-manifest", "copper-harbor-42", None)

    def test_horn_event_is_broadcast_to_other_clients(self) -> None:
        with TestClient(app) as client:
            with client.websocket_connect("/ws/horn-room") as first:
                first.send_json({
                    "type": "join", "protocolVersion": 3, "seed": "copper-harbor-42", "name": "Driver",
                    "spawn": {"x": 100, "y": 300, "a": 0}, "manifest": small_manifest(),
                })
                self.assertEqual(first.receive_json()["type"], "welcome")
                self.assertEqual(first.receive_json()["type"], "snapshot")
                with client.websocket_connect("/ws/horn-room") as second:
                    second.send_json({
                        "type": "join", "protocolVersion": 3, "seed": "copper-harbor-42", "name": "Passenger",
                        "spawn": {"x": 130, "y": 340, "a": 0}, "manifest": small_manifest(),
                    })
                    self.assertEqual(second.receive_json()["type"], "welcome")
                    self.assertEqual(second.receive_json()["type"], "snapshot")
                    self.assertEqual(first.receive_json()["type"], "notice")
                    self.assertEqual(first.receive_json()["type"], "snapshot")
                    first.send_json({"type": "interact"})
                    self.assertEqual(first.receive_json()["type"], "action_result")
                    self.assertEqual(first.receive_json()["type"], "snapshot")
                    self.assertEqual(second.receive_json()["type"], "snapshot")
                    first.send_json({"type": "horn"})
                    self.assertEqual(first.receive_json()["type"], "action_result")
                    event = second.receive_json()
                    self.assertEqual(event["type"], "event")
                    self.assertEqual(event["event"], "horn")

    def test_protocol_mismatch_is_rejected(self) -> None:
        with TestClient(app) as client:
            with client.websocket_connect("/ws/protocol-test") as socket:
                socket.send_json({"type": "join", "protocolVersion": 999, "seed": "bad"})
                message = socket.receive_json()
                self.assertEqual(message["type"], "error")
                self.assertIn("Protocol mismatch", message["message"])


if __name__ == "__main__":
    unittest.main()
