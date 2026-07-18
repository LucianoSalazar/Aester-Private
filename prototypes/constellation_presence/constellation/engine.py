"""Deterministic, lightweight 2D constellation simulation."""

from __future__ import annotations

import math
import random
from itertools import combinations

from .model import (
    NODE_SEEDS,
    RENDER_PROFILES,
    DrawConnection,
    DrawNode,
    DrawParticle,
    PerformanceMode,
    SceneFrame,
    SecondarySeed,
)
from .palette import PALETTE, RGB, desaturate, hex_to_rgb, mix_rgb
from .states import STATE_ORDER, state_spec


def _ease_out_cubic(value: float) -> float:
    value = max(0.0, min(1.0, value))
    return 1.0 - (1.0 - value) ** 3


def _ease_in_out(value: float) -> float:
    value = max(0.0, min(1.0, value))
    return value * value * (3.0 - 2.0 * value)


class ConstellationEngine:
    """Generate an asymmetric living network without per-frame randomness."""

    def __init__(
        self,
        mode: PerformanceMode = PerformanceMode.BALANCED,
        seed: int = 108,
    ) -> None:
        self.mode = PerformanceMode(mode)
        self.profile = RENDER_PROFILES[self.mode]
        self.elapsed = 0.0
        self.state_elapsed = 0.0
        self.state = "reposo"
        self.audio_level = 0.0
        self.pointer: tuple[float, float] | None = None
        self._rng = random.Random(seed)
        self._secondary = self._make_secondary(self.profile.secondary_count)
        self._edge_order = self._make_edge_order(self.profile.node_count)
        initial = hex_to_rgb(PALETTE[state_spec(self.state).color_key])
        self._color_from: RGB = initial
        self._color_to: RGB = initial
        self._transition_elapsed = 1.0
        self._transition_duration = 0.6
        self._state_motion_origin = 0.0

    @property
    def available_states(self) -> tuple[str, ...]:
        return STATE_ORDER

    def _make_secondary(self, count: int) -> tuple[SecondarySeed, ...]:
        seeds: list[SecondarySeed] = []
        node_count = self.profile.node_count
        for index in range(count):
            parent = index % node_count if index < node_count * 2 else self._rng.randrange(node_count)
            depth = self._rng.uniform(0.20, 1.0)
            seeds.append(
                SecondarySeed(
                    parent=parent,
                    radius=self._rng.uniform(0.055, 0.34) * (0.72 + depth * 0.35),
                    angle=self._rng.uniform(0.0, math.tau),
                    speed=self._rng.uniform(0.045, 0.19) * (-1 if index % 4 == 0 else 1),
                    depth=depth,
                    eccentricity=self._rng.uniform(0.48, 1.0),
                    flicker_phase=self._rng.uniform(0.0, math.tau),
                )
            )
        return tuple(seeds)

    @staticmethod
    def _make_edge_order(node_count: int) -> tuple[tuple[int, int], ...]:
        pairs = list(combinations(range(node_count), 2))
        pairs.sort(
            key=lambda pair: (
                (NODE_SEEDS[pair[0]].x - NODE_SEEDS[pair[1]].x) ** 2
                + (NODE_SEEDS[pair[0]].y - NODE_SEEDS[pair[1]].y) ** 2,
                pair[0] + pair[1],
            )
        )
        return tuple(pairs)

    def set_mode(self, mode: PerformanceMode | str) -> None:
        target = PerformanceMode(mode)
        if target == self.mode:
            return
        self.mode = target
        self.profile = RENDER_PROFILES[target]
        self._secondary = self._make_secondary(self.profile.secondary_count)
        self._edge_order = self._make_edge_order(self.profile.node_count)

    def set_state(self, state: str) -> None:
        target = state_spec(state)
        if state == self.state:
            self.state_elapsed = 0.0
            self._state_motion_origin = self.elapsed
            return
        current = self.current_color()
        self.state = state
        self.state_elapsed = 0.0
        self._state_motion_origin = self.elapsed
        self._color_from = current
        self._color_to = hex_to_rgb(PALETTE[target.color_key])
        self._transition_elapsed = 0.0
        self._transition_duration = max(0.4, min(0.8, target.transition_ms / 1000.0))

    def current_color(self) -> RGB:
        factor = _ease_in_out(self._transition_elapsed / self._transition_duration)
        return mix_rgb(self._color_from, self._color_to, factor)

    def advance(self, seconds: float) -> None:
        dt = max(0.0, min(float(seconds), 0.1))
        multiplier = self.profile.motion_multiplier
        self.elapsed += dt * multiplier
        self.state_elapsed += dt
        self._transition_elapsed = min(self._transition_duration, self._transition_elapsed + dt)

    def set_audio_level(self, level: float) -> None:
        self.audio_level = max(0.0, min(1.0, float(level)))

    def set_pointer(self, normalized: tuple[float, float] | None) -> None:
        self.pointer = normalized

    def frame(self, width: float, height: float) -> SceneFrame:
        spec = state_spec(self.state)
        shortest_side = min(width, height)
        symbol_scale = max(0.30, min(1.0, shortest_side / 120.0))
        density_scale = max(0.28, min(1.0, shortest_side / 180.0))
        color = desaturate(self.current_color(), spec.desaturation)
        pale = hex_to_rgb(PALETTE["blanco_palido"])
        t = self._motion_time(spec.motion_speed)
        if self.profile.motion_multiplier == 0.0:
            breathing = 1.0
        else:
            breathing = 1.0 + math.sin(self.state_elapsed * math.tau / spec.breathing_period) * spec.breath_amount
        scale = spec.scale * breathing * self._transient_scale()
        radius_x = width * 0.33 * scale
        radius_y = height * 0.29 * scale
        center_x, center_y = self._center(width, height)
        alignment = self._alignment_amount()
        split = self._confusion_split(width)

        nodes: list[DrawNode] = []
        for index, seed in enumerate(NODE_SEEDS[: self.profile.node_count]):
            drift_x = math.sin(t * 0.42 + seed.phase) * seed.orbit_x
            drift_y = math.cos(t * 0.36 + seed.phase * 1.17) * seed.orbit_y
            x = center_x + (seed.x + drift_x) * radius_x
            y = center_y + (seed.y + drift_y) * radius_y
            if split:
                x += split * (-1.0 if index % 2 else 1.0)
            if alignment:
                target_y = center_y + math.sin(index * 1.7) * height * 0.025
                y += (target_y - y) * alignment
            x, y = self._repel_pointer(x, y, width, height)
            if self.state == "escuchando":
                radial = (0.018 + self.audio_level * 0.055) * min(width, height)
                x += math.cos(seed.phase) * radial * (0.45 + seed.depth * 0.55)
                y += math.sin(seed.phase) * radial * (0.45 + seed.depth * 0.55)
            shimmer = 0.82 + math.sin(t * 1.4 + seed.phase) * 0.12
            if self.state == "hablando":
                envelope = self.audio_level if self.audio_level > 0.02 else (math.sin(self.state_elapsed * 9.0) + 1.0) * 0.32
                shimmer = 0.78 + envelope * 0.48
            elif self.state == "emergencia":
                shimmer += (math.sin(self.state_elapsed * 3.1) + 1.0) * 0.16
            elif self.state == "exito":
                shimmer += math.sin(math.pi * min(1.0, self.state_elapsed / 1.2)) * 0.34
            elif self.state == "error" and index in (2, 5):
                shimmer *= 0.45
            node_color = mix_rgb(color, pale, 0.14 + seed.depth * 0.16)
            nodes.append(
                DrawNode(
                    x=x,
                    y=y,
                    radius=(2.5 + seed.weight * 2.5) * (0.72 + seed.depth * 0.36) * symbol_scale,
                    energy=max(0.18, shimmer),
                    depth=seed.depth,
                    color=node_color,
                )
            )

        particle_count = round(len(self._secondary) * spec.particle_ratio * density_scale)
        particles: list[DrawParticle] = []
        for index, seed in enumerate(self._secondary[:particle_count]):
            parent = nodes[seed.parent]
            angle = seed.angle + t * seed.speed
            travel = min(width, height) * seed.radius
            x = parent.x + math.cos(angle) * travel
            y = parent.y + math.sin(angle) * travel * seed.eccentricity
            if self.state == "ejecutando" and index < min(5, particle_count):
                journey = min(1.0, self.state_elapsed / 0.75)
                if self.state_elapsed > 0.75:
                    journey = max(0.0, 1.0 - (self.state_elapsed - 0.75) / 0.75)
                journey = _ease_in_out(journey)
                x += (width * 0.96 - x) * journey
                y += (height * (0.30 + index * 0.09) - y) * journey
            flicker = 0.52 + math.sin(t * 0.9 + seed.flicker_phase) * 0.22
            particle_color = mix_rgb(color, pale, 0.52 + seed.depth * 0.35)
            particles.append(
                DrawParticle(
                    x=x,
                    y=y,
                    radius=(0.55 + seed.depth * 1.15) * max(0.48, symbol_scale),
                    alpha=max(0.12, flicker) * (0.5 + seed.depth * 0.5),
                    depth=seed.depth,
                    color=particle_color,
                )
            )

        connections = self._connections(nodes, color, spec.connection_density, symbol_scale)
        rings: tuple[float, ...] = ()
        if spec.rings:
            base = min(width, height) * (0.24 + self.audio_level * 0.035)
            phase = (self.state_elapsed * 0.38) % 1.0
            rings = tuple(base * (0.72 + index * 0.19 + phase * 0.12) for index in range(3))

        transient_glow = spec.glow
        if self.state in {"exito", "activacion"}:
            transient_glow += max(0.0, 1.0 - self.state_elapsed / 1.2) * 0.28
        return SceneFrame(tuple(nodes), tuple(particles), connections, color, transient_glow, scale, rings)

    def _connections(
        self,
        nodes: list[DrawNode],
        color: RGB,
        density: float,
        symbol_scale: float,
    ) -> tuple[DrawConnection, ...]:
        if not self.profile.connections_enabled or density <= 0.0:
            return ()
        count = max(1, round(len(self._edge_order) * density))
        result: list[DrawConnection] = []
        for index, (start, end) in enumerate(self._edge_order[:count]):
            if self.state == "error" and index == 2:
                continue
            wave = 0.5 + math.sin(self.elapsed * 0.62 + index * 1.7) * 0.5
            alpha = (0.28 + density * 0.45) * (0.72 + wave * 0.28)
            progress = 1.0
            if self.state in {"pensando", "ejecutando"}:
                progress = _ease_out_cubic((self.state_elapsed * 2.0 - index * 0.09) % 1.25)
            width = (0.62 + density * 0.5) * max(0.55, symbol_scale)
            result.append(DrawConnection(start, end, alpha, width, color, progress))
        return tuple(result)

    def _motion_time(self, speed: float) -> float:
        if self.state == "comprendiendo" and self.state_elapsed < 0.4:
            return self._state_motion_origin
        if self.state == "comprendiendo":
            return self._state_motion_origin + (self.state_elapsed - 0.4) * speed
        return self.elapsed * speed

    def _transient_scale(self) -> float:
        if self.state == "activacion":
            return 0.72 + _ease_out_cubic(self.state_elapsed / 0.60) * 0.28
        if self.state == "retirada":
            return 1.0 - _ease_in_out(self.state_elapsed / 2.4) * 0.58
        if self.state == "error":
            return 1.0 - math.sin(math.pi * min(1.0, self.state_elapsed / 0.8)) * 0.06
        return 1.0

    def _center(self, width: float, height: float) -> tuple[float, float]:
        x, y = width * 0.5, height * 0.52
        if self.state == "atencion" and self.pointer is not None:
            x += (self.pointer[0] - 0.5) * width * 0.08
            y += (self.pointer[1] - 0.5) * height * 0.08
        if self.state == "retirada":
            progress = _ease_in_out(self.state_elapsed / 2.4)
            x += width * 0.27 * progress
            y += height * 0.20 * progress
        return x, y

    def _alignment_amount(self) -> float:
        if self.state != "exito":
            return 0.0
        return math.sin(math.pi * min(1.0, self.state_elapsed / 1.2)) * 0.68

    def _confusion_split(self, width: float) -> float:
        if self.state != "confusion":
            return 0.0
        return math.sin(math.pi * min(1.0, self.state_elapsed / 1.8)) * width * 0.095

    def _repel_pointer(self, x: float, y: float, width: float, height: float) -> tuple[float, float]:
        if self.pointer is None or self.profile.motion_multiplier == 0.0:
            return x, y
        pointer_x = self.pointer[0] * width
        pointer_y = self.pointer[1] * height
        dx, dy = x - pointer_x, y - pointer_y
        distance = math.hypot(dx, dy)
        influence = min(width, height) * 0.12
        if not 0.001 < distance < influence:
            return x, y
        push = (1.0 - distance / influence) * min(width, height) * 0.035
        return x + dx / distance * push, y + dy / distance * push
