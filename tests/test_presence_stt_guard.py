from __future__ import annotations

import unittest
from types import SimpleNamespace

from presence.instrumented_engine import InstrumentedVoiceEngine, REPEAT_REQUEST
from presence.semantic import assess_stt_transcript


class PresenceSttGuardTests(unittest.TestCase):
    def test_rejects_low_confidence_without_logging_content(self) -> None:
        result = assess_stt_transcript(
            "abre Spotify",
            {"provider": "faster_whisper", "confidence": 0.11, "language": "es"},
            min_confidence=0.22,
        )
        self.assertFalse(result["accepted"])
        self.assertEqual(result["reason"], "low_stt_confidence")
        self.assertNotIn("text", result)
        self.assertNotIn("transcript", result)

    def test_accepts_valid_or_unknown_confidence(self) -> None:
        self.assertTrue(
            assess_stt_transcript(
                "Aester abre Spotify",
                {"confidence": 0.41},
                min_confidence=0.22,
            )["accepted"]
        )
        self.assertTrue(
            assess_stt_transcript("dime la hora", {"confidence": None})["accepted"]
        )

    def test_rejects_incoherent_transcript(self) -> None:
        result = assess_stt_transcript("x", {"confidence": 0.9})
        self.assertFalse(result["accepted"])
        self.assertEqual(result["reason"], "incoherent_transcript")

    def test_engine_asks_to_repeat_and_skips_backend(self) -> None:
        events: list[tuple[str, dict]] = []
        engine = object.__new__(InstrumentedVoiceEngine)
        engine._active_trigger_type = "click"
        engine.capture = SimpleNamespace(last_preroll_used=False)
        engine.stt = SimpleNamespace(
            get_last_transcription_metadata=lambda: {
                "provider": "faster_whisper",
                "confidence": 0.1,
                "language": "es",
            }
        )
        engine._emit_telemetry = lambda event, data: events.append((event, data))

        written, spoken = InstrumentedVoiceEngine._send_to_chat(engine, "abre Spotify")

        self.assertEqual(written, REPEAT_REQUEST)
        self.assertEqual(spoken, REPEAT_REQUEST)
        names = [event for event, _data in events]
        self.assertIn("transcript_rejected", names)
        self.assertIn("backend_skipped", names)
        rejected = next(data for event, data in events if event == "transcript_rejected")
        self.assertEqual(rejected["reason"], "low_stt_confidence")
        self.assertNotIn("transcript", rejected)

    def test_hotword_without_confirmed_prefix_stays_silent(self) -> None:
        events: list[tuple[str, dict]] = []
        engine = object.__new__(InstrumentedVoiceEngine)
        engine._active_trigger_type = "hotword"
        engine.capture = SimpleNamespace(last_preroll_used=True)
        engine.stt = SimpleNamespace(
            get_last_transcription_metadata=lambda: {"confidence": 0.9}
        )
        engine._emit_telemetry = lambda event, data: events.append((event, data))

        written, spoken = InstrumentedVoiceEngine._send_to_chat(engine, "este archivo")

        self.assertEqual((written, spoken), ("", ""))
        self.assertEqual(events[0][0], "hotword_verification_failed")


if __name__ == "__main__":
    unittest.main()
