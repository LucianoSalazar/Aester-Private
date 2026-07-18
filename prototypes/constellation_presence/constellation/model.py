"""Data structures shared by the constellation simulation and Qt renderer."""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum

from .palette import RGB


class PerformanceMode(str, Enum):
    FULL = "completo"
    BALANCED = "equilibrado"
    DISCREET = "discreto"
    LOW_POWER = "bajo_consumo"
    REDUCED_MOTION = "movimiento_reducido"


@dataclass(frozen=True)
class RenderProfile:
    node_count: int
    secondary_count: int
    fps: int
    glow_layers: int
    connections_enabled: bool
    motion_multiplier: float = 1.0


RENDER_PROFILES = {
    PerformanceMode.FULL: RenderProfile(9, 120, 60, 4, True),
    PerformanceMode.BALANCED: RenderProfile(7, 64, 30, 3, True),
    PerformanceMode.DISCREET: RenderProfile(5, 28, 24, 2, False, 0.72),
    PerformanceMode.LOW_POWER: RenderProfile(5, 0, 10, 0, False, 0.0),
    PerformanceMode.REDUCED_MOTION: RenderProfile(7, 42, 10, 1, True, 0.0),
}


@dataclass(frozen=True)
class NodeSeed:
    x: float
    y: float
    depth: float
    phase: float
    orbit_x: float
    orbit_y: float
    weight: float


NODE_SEEDS = (
    NodeSeed(-0.78, -0.12, 0.72, 0.3, 0.050, 0.036, 0.74),
    NodeSeed(-0.56, -0.58, 0.48, 1.7, 0.040, 0.052, 0.54),
    NodeSeed(-0.35, 0.45, 0.92, 3.1, 0.055, 0.035, 1.00),
    NodeSeed(-0.10, -0.34, 0.65, 4.6, 0.046, 0.048, 0.68),
    NodeSeed(0.18, 0.12, 1.00, 5.4, 0.036, 0.042, 1.08),
    NodeSeed(0.42, -0.60, 0.58, 2.5, 0.045, 0.036, 0.61),
    NodeSeed(0.58, 0.44, 0.88, 0.9, 0.052, 0.046, 0.90),
    NodeSeed(0.82, -0.06, 0.74, 3.8, 0.042, 0.055, 0.76),
    NodeSeed(0.12, 0.66, 0.52, 6.0, 0.056, 0.030, 0.57),
)


@dataclass(frozen=True)
class SecondarySeed:
    parent: int
    radius: float
    angle: float
    speed: float
    depth: float
    eccentricity: float
    flicker_phase: float


@dataclass(frozen=True)
class DrawNode:
    x: float
    y: float
    radius: float
    energy: float
    depth: float
    color: RGB


@dataclass(frozen=True)
class DrawParticle:
    x: float
    y: float
    radius: float
    alpha: float
    depth: float
    color: RGB


@dataclass(frozen=True)
class DrawConnection:
    start: int
    end: int
    alpha: float
    width: float
    color: RGB
    progress: float = 1.0


@dataclass(frozen=True)
class SceneFrame:
    nodes: tuple[DrawNode, ...]
    particles: tuple[DrawParticle, ...]
    connections: tuple[DrawConnection, ...]
    color: RGB
    glow: float
    scale: float
    rings: tuple[float, ...] = ()
