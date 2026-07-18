from __future__ import annotations

import unittest

from constellation.engine import ConstellationEngine
from constellation.model import PerformanceMode, RENDER_PROFILES
from constellation.palette import PALETTE, hex_to_rgb
from constellation.states import STATE_ORDER, STATE_SPECS


def advance(engine: ConstellationEngine, seconds: float) -> None:
    for _ in range(round(seconds / 0.05)):
        engine.advance(0.05)


class PaletteTests(unittest.TestCase):
    def test_official_palette_is_exact(self) -> None:
        self.assertEqual(PALETTE["violeta"], "#8A5CFF")
        self.assertEqual(PALETTE["azul_electrico"], "#3D7BFF")
        self.assertEqual(PALETTE["cian"], "#00E6FF")
        self.assertEqual(PALETTE["magenta"], "#FF4DFF")
        self.assertEqual(PALETTE["dorado_calido"], "#FFC966")
        self.assertEqual(PALETTE["verde_menta"], "#64F5C1")
        self.assertEqual(PALETTE["rojo_suave"], "#FF6B6B")
        self.assertEqual(PALETTE["blanco_palido"], "#E6E9FF")


class StateTests(unittest.TestCase):
    def test_all_fifteen_declared_states_are_available(self) -> None:
        engine = ConstellationEngine()
        self.assertEqual(len(STATE_ORDER), 15)
        self.assertEqual(engine.available_states, STATE_ORDER)
        self.assertEqual(set(STATE_ORDER), set(STATE_SPECS))

    def test_every_state_reaches_its_dominant_color(self) -> None:
        engine = ConstellationEngine()
        for state in STATE_ORDER:
            engine.set_state(state)
            advance(engine, 0.85)
            expected = hex_to_rgb(PALETTE[STATE_SPECS[state].color_key])
            if STATE_SPECS[state].desaturation == 0:
                self.assertEqual(engine.current_color(), expected, state)

    def test_state_geometry_changes_are_semantic(self) -> None:
        engine = ConstellationEngine()
        reposo = engine.frame(600, 400)
        engine.set_state("pensando")
        advance(engine, 0.8)
        pensando = engine.frame(600, 400)
        self.assertGreater(len(pensando.connections), len(reposo.connections) * 2)

        engine.set_state("escuchando")
        engine.set_audio_level(0.8)
        advance(engine, 0.8)
        self.assertEqual(len(engine.frame(600, 400).rings), 3)

        engine.set_state("dormida")
        advance(engine, 0.8)
        dormida = engine.frame(600, 400)
        self.assertEqual(dormida.particles, ())
        self.assertEqual(dormida.connections, ())
        self.assertLess(dormida.scale, 0.5)

    def test_reduced_motion_freezes_orbits(self) -> None:
        engine = ConstellationEngine(PerformanceMode.REDUCED_MOTION)
        first = engine.frame(500, 320).nodes
        advance(engine, 2.0)
        second = engine.frame(500, 320).nodes
        self.assertEqual(first, second)

    def test_profile_limits_match_specification(self) -> None:
        self.assertEqual(RENDER_PROFILES[PerformanceMode.FULL].secondary_count, 120)
        self.assertEqual(RENDER_PROFILES[PerformanceMode.BALANCED].secondary_count, 64)
        self.assertEqual(RENDER_PROFILES[PerformanceMode.LOW_POWER].secondary_count, 0)
        for mode, profile in RENDER_PROFILES.items():
            engine = ConstellationEngine(mode)
            frame = engine.frame(500, 320)
            self.assertEqual(len(frame.nodes), profile.node_count)
            self.assertLessEqual(len(frame.particles), profile.secondary_count)


if __name__ == "__main__":
    unittest.main()
