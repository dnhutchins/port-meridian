"""Python counterpart to packages/shared/src/index.js.

Keep protocol constants and validation semantics in sync with the browser package.
"""
from __future__ import annotations

import math
import re

PROTOCOL_VERSION = 3
GENERATOR_VERSION = 8
WORLD_WIDTH = 14080
WORLD_HEIGHT = 11440
WORLD_TO_METERS = 0.1
DEFAULT_CITY_SEED = "port-meridian-8"
PLAYER_SPEED_LIMIT = 52.0
VEHICLE_SPEED_LIMITS = {
    "compact": 290.0,
    "sport": 410.0,
    "pickup": 270.0,
    "van": 255.0,
    "truck": 205.0,
    "bus": 190.0,
    "tow": 240.0,
    "plane": 520.0,
}


def normalize_city_seed(value: object = None) -> str:
    seed = str(value if value is not None else DEFAULT_CITY_SEED).strip().lower()[:40]
    return seed or DEFAULT_CITY_SEED


def hash_seed(value: object) -> int:
    """FNV-1a using JavaScript UTF-16 code units, matching v7 hashSeed()."""
    seed = normalize_city_seed(value)
    encoded = seed.encode("utf-16-le", errors="surrogatepass")
    h = 2166136261
    for i in range(0, len(encoded), 2):
        code_unit = encoded[i] | (encoded[i + 1] << 8)
        h = ((h ^ code_unit) * 16777619) & 0xFFFFFFFF
    return h


def clamp(value: float, minimum: float, maximum: float) -> float:
    return max(minimum, min(maximum, value))


def finite_number(value: object, fallback: float = 0.0) -> float:
    if isinstance(value, bool):
        return fallback
    try:
        result = float(value)
    except (TypeError, ValueError, OverflowError):
        return fallback
    return result if math.isfinite(result) else fallback


def normalize_angle(value: object) -> float:
    angle = finite_number(value, 0.0)
    return math.atan2(math.sin(angle), math.cos(angle))


def sanitize_player_name(value: object) -> str:
    name = str(value if value is not None else "Driver")
    name = re.sub(r"[<>\x00-\x1f\x7f]", "", name).strip()[:20]
    return name or "Driver"
