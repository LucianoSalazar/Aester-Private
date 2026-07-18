from __future__ import annotations

import os
import time
from pathlib import Path
from typing import Callable

from PySide6.QtCore import QObject, QTimer, Signal, Slot

from presence.conversation import ConversationContext
from presence.instrumented_engine import InstrumentedVoiceEngine
from presence.latency import LatencyJsonlStore, LatencyTrace
from presence.semantic import semantic_text_fields, trace_content_enabled
from presence.state_machine import PresenceState, PresenceStateMachine


VOICE_TO_ORB_STATE = {
    PresenceState.IDLE_HOTWORD: "dormida",
    PresenceState.LISTENING_COMMAND: "escuchando",
    PresenceState.TRANSCRIBING: "pensando",
    PresenceState.PROCESSING: "pensando",
    PresenceState.EXECUTING_ACTION: "ejecutando",
    PresenceState.SPEAKING: "hablando",
    PresenceState.CONTINUOUS_CONVERSATION: "continuo",
    PresenceState.MIC_MUTED: "silenciado",
    PresenceState.SHUTTING_DOWN: "dormida",
}


def _bounded_int(name: str, default: int, minimum: int, maximum: int) -> int:
    try:
        value = int(os.environ.get(name, str(default)) or str(default))
    except ValueError:
        value = default
    return max(minimum, min(maximum, value))


def _intent_class_from_route(route_kind: str) -> str:
    route = str(route_kind or "").strip().lower()
    if route in {"app_action", "file_action", "orion_command", "safe_action"}:
        return "local_action"
    if route in {"n8n_action", "google_workspace"}:
        return "n8n_action"
    if route in {"web_search", "finance_personal", "information"}:
        return "information"
    if route in {"sensitive_action", "confirmation_required"}:
        return "sensitive_action"
    if route in {"chat", "ultra_fast_local", "strict_local_reply"}:
        return "conversation"
    if route == "music_platform_choice":
        return "clarification"
    return "unknown"


class PresenceVoiceController(QObject):
    """Coordina el motor oficial mediante una sola máquina de estados observable."""

    event_received = Signal(dict)
    microphone_active_changed = Signal(bool)
    lifecycle_command_detected = Signal(str)
    lifecycle_command_requested = Signal(str)

    def __init__(
        self,
        root: Path,
        backend_url: str,
        orb,
        logger=None,
        engine_factory: Callable | None = None,
        state_machine: PresenceStateMachine | None = None,
    ) -> None:
        super().__init__()
        self.root = Path(root)
        self.backend_url = backend_url
        self.orb = orb
        self.logger = logger
        self.state_machine = state_machine or PresenceStateMachine(logger)

        # Ventanas deliberadamente acotadas: una orden no deja el micrófono abierto.
        self.command_silence_ms = _bounded_int(
            "AESTER_PRESENCE_COMMAND_SILENCE_MS", 850, 700, 900
        )
        self.command_max_seconds = _bounded_int(
            "AESTER_PRESENCE_COMMAND_MAX_SECONDS", 14, 12, 15
        )
        self.followup_max_seconds = _bounded_int(
            "AESTER_PRESENCE_FOLLOWUP_MAX_SECONDS", 9, 8, 10
        )
        self.continuous_inactivity_seconds = _bounded_int(
            "AESTER_PRESENCE_CONTINUOUS_INACTIVITY_SECONDS", 25, 20, 30
        )
        self.post_tts_cooldown_ms = _bounded_int(
            "AESTER_PRESENCE_POST_TTS_COOLDOWN_MS", 550, 400, 700
        )

        self.context = ConversationContext()
        self.latency_store = LatencyJsonlStore(self.root)
        self.current_trace: LatencyTrace | None = None
        self._awaiting_response = False
        self._response_seen = False
        self._speaking_seen = False
        self._empty_transcript = False
        self._continuous_deadline = 0.0
        self._pending_lifecycle_command: str | None = None

        factory = engine_factory or InstrumentedVoiceEngine
        self.engine = factory(self.root, self.backend_url)
        if hasattr(self.engine, "set_telemetry_callback"):
            self.engine.set_telemetry_callback(self._handle_telemetry)
        if hasattr(self.engine, "capture_mode"):
            self.engine.capture_mode = "push_to_talk"
        if hasattr(self.engine, "auto_send"):
            self.engine.auto_send = True
        if hasattr(self.engine, "silence_timeout_ms"):
            self.engine.silence_timeout_ms = self.command_silence_ms
        if hasattr(self.engine, "max_record_seconds"):
            self.engine.max_record_seconds = self.command_max_seconds

        self.event_received.connect(self._handle_event)
        self.lifecycle_command_detected.connect(self._queue_lifecycle_command)
        self.microphone_active_changed.connect(self.orb.set_microphone_active)
        self.state_machine.changed.connect(self._render_state)
        self.state_machine.set_continuous(False, "privacy_default")
        if self.state_machine.audio_state == PresenceState.STARTING:
            self.state_machine.transition(PresenceState.IDLE_HOTWORD, "voice_ready")

    @property
    def muted(self) -> bool:
        return self.state_machine.muted

    @property
    def paused(self) -> bool:
        return self.state_machine.muted

    @property
    def continuous_enabled(self) -> bool:
        return self.state_machine.continuous_enabled

    @property
    def is_speaking(self) -> bool:
        return self.state_machine.audio_state == PresenceState.SPEAKING

    @property
    def microphone_active(self) -> bool:
        return self.state_machine.audio_state in {
            PresenceState.LISTENING_COMMAND,
            PresenceState.TRANSCRIBING,
        }

    @Slot()
    def activate(self, trigger_type: str = "click") -> dict:
        trigger = trigger_type if trigger_type in {"hotword", "click", "hotkey", "continuous"} else "click"
        if self.muted:
            return {"success": False, "message": "Micrófono silenciado."}
        allowed = self.state_machine.audio_state == PresenceState.IDLE_HOTWORD
        if trigger == "continuous":
            allowed = self.state_machine.audio_state == PresenceState.CONTINUOUS_CONVERSATION
        if not allowed:
            return {
                "success": False,
                "message": f"Aester ya está ocupado ({self.state_machine.audio_state.value}).",
            }
        if self.logger:
            self.logger.info("voice.activate source=%s", trigger)

        self._awaiting_response = False
        self._response_seen = False
        self._speaking_seen = False
        self._empty_transcript = False
        self.current_trace = LatencyTrace(
            trigger,
            content_logging=trace_content_enabled(self.root),
        )
        if hasattr(self.engine, "set_turn_context"):
            self.engine.set_turn_context(self.current_trace.turn_id, trigger)
        if hasattr(self.engine, "max_record_seconds"):
            self.engine.max_record_seconds = (
                self.followup_max_seconds if trigger == "continuous" else self.command_max_seconds
            )
        self.state_machine.transition(PresenceState.LISTENING_COMMAND, f"trigger:{trigger}")
        result = self.engine.start_push_to_talk(self._emit_from_worker)
        if not result.get("success"):
            self.current_trace.add_error(str(result.get("message") or "activation_failed"))
            self._return_to_idle("activation_failed")
        return result

    def activate_from_hotword(self) -> dict:
        return self.activate("hotword")

    def set_command_preroll(self, wav_bytes: bytes) -> None:
        if hasattr(self.engine, "set_command_preroll"):
            self.engine.set_command_preroll(wav_bytes)

    def activate_from_click(self) -> dict:
        return self.activate("click")

    def activate_from_hotkey(self) -> dict:
        return self.activate("hotkey")

    def cancel(self) -> dict:
        result = self.engine.cancel(self._emit_from_worker)
        if not self.muted:
            self._return_to_idle("cancelled")
        return result

    def set_muted(self, value: bool) -> None:
        if value:
            self.engine.cancel(self._emit_from_worker)
        self.state_machine.set_muted(bool(value), "microphone_control")
        self.microphone_active_changed.emit(False)
        if self.current_trace:
            self.current_trace.add_error("muted")
            self._finish_trace()

    def toggle_muted(self) -> None:
        self.set_muted(not self.muted)

    def set_paused(self, value: bool) -> None:
        # Compatibilidad con el menú anterior: pausa y mute convergen en el único
        # estado que garantiza que ninguna captura quede activa.
        self.set_muted(value)

    def set_continuous_enabled(self, value: bool) -> None:
        was_enabled = self.continuous_enabled
        enabled = bool(value) and not self.muted
        self.state_machine.set_continuous(enabled, "continuous_control")
        self._continuous_deadline = (
            time.monotonic() + self.continuous_inactivity_seconds if enabled else 0.0
        )
        if enabled and self.state_machine.audio_state == PresenceState.IDLE_HOTWORD:
            self.state_machine.transition(PresenceState.CONTINUOUS_CONVERSATION, "continuous_started")
            QTimer.singleShot(0, lambda: self.activate("continuous"))
        elif not enabled and was_enabled:
            if self.state_machine.audio_state != PresenceState.IDLE_HOTWORD:
                self.engine.cancel(self._emit_from_worker)
            self._return_to_idle("continuous_disabled")

    def finish_conversation(self) -> None:
        self.set_continuous_enabled(False)
        self.cancel()

    def _emit_from_worker(self, payload: dict) -> None:
        self.event_received.emit(payload if isinstance(payload, dict) else {})

    def _handle_telemetry(self, event: str, data: dict) -> None:
        command = ""
        if event == "presence_command":
            command = str(data.get("command") or "")
            if command:
                self.lifecycle_command_detected.emit(command)
        trace = self.current_trace
        if trace is None:
            return
        timestamp = data.get("timestamp")
        mapping = {
            "recording_start": "recording_start_ts",
            "transcription_start": "transcription_start_ts",
            "intent_start": "intent_start_ts",
            "request_sent": "request_sent_ts",
            "tts_start": "tts_start_ts",
            "first_audio": "first_audio_chunk_ts",
            "tts_complete": "tts_complete_ts",
        }
        if event in mapping:
            trace.mark(mapping[event], timestamp)
        elif event == "recording_complete":
            trace.mark("recording_end_ts", timestamp)
            trace.mark("silence_detected_ts", data.get("silence_detected_ts") or timestamp)
            trace.mark("last_voice_activity_ts", data.get("last_voice_activity_ts") or 0)
            trace.mark("audio_duration_ms", data.get("audio_duration_ms") or 0)
            trace.mark("audio_preroll_ms", data.get("preroll_duration_ms") or 0)
            trace.mark("audio_rms_mean", data.get("audio_rms_mean") or 0)
            trace.mark("audio_rms_peak", data.get("audio_rms_peak") or 0)
            capture = getattr(self.engine, "capture", None)
            trace.mark("audio_device", dict(getattr(capture, "last_input_device", {}) or {}))
        elif event == "transcription_complete":
            trace.mark("transcription_end_ts", timestamp)
            trace.mark("transcript_char_len", int(data.get("transcript_char_len") or 0))
            trace.mark("stt_provider", data.get("stt_provider") or "")
            trace.mark("stt_confidence", data.get("stt_confidence"))
            trace.mark("stt_language", data.get("stt_language") or "")
            trace.mark("stt_language_probability", data.get("stt_language_probability"))
        elif event == "backend_complete":
            trace.mark("intent_end_ts", timestamp)
            trace.mark("response_complete_ts", timestamp)
            trace.mark("backend_response_status", data.get("status"))
        elif event == "first_token":
            trace.mark("first_token_ts", timestamp)
        elif event == "backend_metadata":
            route_kind = data.get("route_kind")
            trace.mark("route_kind", route_kind or "unknown")
            trace.mark("intent_classified", _intent_class_from_route(route_kind))
            trace.mark("intent_confidence", data.get("intent_confidence"))
            trace.mark("action_name", data.get("action") or None)
            trace.mark("action_parameter_keys", data.get("action_parameter_keys") or [])
            trace.mark("action_registry", data.get("action_registry") or "")
            trace.mark("handler_invoked", data.get("handler_invoked") or "")
            trace.mark("execution_ok", data.get("payload_ok"))
            trace.mark("execution_state", data.get("execution_state") or "")
            trace.mark("endpoint", data.get("endpoint") or "")
            trace.mark("model_selected", data.get("model") or "")
            trace.mark("model_provider", data.get("provider") or "")
            trace.mark("n8n_status_code", data.get("http_status"))
            if data.get("payload_ok") is False:
                trace.add_error("backend_payload_not_ok")
        elif event == "presence_command":
            trace.mark("intent_classified", "system_command")
            trace.mark("action_name", command or None)
            trace.mark("action_registry", "presence_lifecycle")
            trace.mark("handler_invoked", command or "")
            trace.mark("execution_ok", True)
            trace.mark("execution_state", "scheduled")
        elif event == "transcript_rejected":
            reason = str(data.get("reason") or "stt_rejected")
            trace.mark("intent_classified", "clarification")
            trace.mark("action_registry", "presence_stt_guard")
            trace.mark("handler_invoked", "presence_stt_guard")
            trace.mark("execution_ok", False)
            trace.mark("execution_state", reason)
            trace.add_error(f"stt_rejected:{reason}")
        elif event == "backend_skipped":
            trace.mark("backend_response_status", 0)
            if not trace.data.get("execution_state"):
                trace.mark("execution_state", str(data.get("reason") or "backend_skipped"))
        elif event in {"recording_error", "transcription_error", "backend_error", "hotword_verification_failed"}:
            trace.add_error(str(data.get("error") or event))
            if event == "hotword_verification_failed":
                trace.mark("execution_ok", False)
                trace.mark("execution_state", data.get("reason") or "hotword_verification_failed")
            if event == "backend_error":
                trace.mark("backend_response_status", data.get("status"))
        if data.get("tts_engine"):
            trace.mark("tts_engine", data["tts_engine"])

    def _finish_trace(self) -> None:
        trace = self.current_trace
        if trace is None:
            return
        trace.mark("returned_to_idle_ts")
        snapshot = self.state_machine.snapshot()
        trace.mark("final_state", snapshot.get("audio_state") or snapshot.get("state") or "")
        trace.mark(
            "microphone_ready_for_next_turn",
            not bool(snapshot.get("muted"))
            and snapshot.get("audio_state") == PresenceState.IDLE_HOTWORD.value,
        )
        self.latency_store.append(trace)
        self.current_trace = None

    def _return_to_idle(self, reason: str) -> None:
        self.microphone_active_changed.emit(False)
        if not self.muted:
            self.state_machine.transition(PresenceState.IDLE_HOTWORD, reason)
        self._finish_trace()

    @Slot(str)
    def _queue_lifecycle_command(self, command: str) -> None:
        self._pending_lifecycle_command = str(command or "") or None

    def _apply_pending_lifecycle_command(self) -> str | None:
        command = self._pending_lifecycle_command
        self._pending_lifecycle_command = None
        if command:
            self.lifecycle_command_requested.emit(command)
        return command

    def _after_tts_cooldown(self) -> None:
        command = self._apply_pending_lifecycle_command()
        if command in {"mute", "retire"} or self.muted:
            self._finish_trace()
            return
        if self.muted:
            self._finish_trace()
            return
        should_follow_up = (
            self.continuous_enabled
            and not self._empty_transcript
            and time.monotonic() < self._continuous_deadline
        )
        if should_follow_up:
            self.state_machine.transition(PresenceState.CONTINUOUS_CONVERSATION, "followup_window")
            self._finish_trace()
            self.activate("continuous")
        else:
            if self.continuous_enabled:
                self.state_machine.set_continuous(False, "continuous_inactivity")
            self._return_to_idle("tts_cooldown_complete")

    @Slot(dict)
    def _handle_event(self, payload: dict) -> None:
        self.context.observe(payload)
        state = str(payload.get("state") or "idle")
        event_type = str(payload.get("type") or "")
        text = str(payload.get("text") or "").strip()

        if self.current_trace and event_type == "transcript":
            include_content = trace_content_enabled(self.root)
            for key, value in semantic_text_fields(
                "transcript", text, include_content=include_content
            ).items():
                self.current_trace.mark(key, value)
        if self.current_trace and event_type == "error":
            self.current_trace.add_error(str(payload.get("message") or "voice_error"))

        if event_type == "transcript":
            self._empty_transcript = not bool(text)
            self._awaiting_response = True
            if text and self.continuous_enabled:
                self._continuous_deadline = time.monotonic() + self.continuous_inactivity_seconds
            # El motor emite un idle intermedio inmediatamente después; se ignora.
            self.state_machine.transition(PresenceState.TRANSCRIBING, "transcript_final")
        elif event_type == "response":
            self._awaiting_response = False
            self._response_seen = True
            if self.current_trace:
                include_content = trace_content_enabled(self.root)
                for key, value in semantic_text_fields(
                    "final_response", text, include_content=include_content
                ).items():
                    self.current_trace.mark(key, value)
            self.state_machine.transition(PresenceState.PROCESSING, "response_received")
        elif state == "listening":
            self.state_machine.transition(PresenceState.LISTENING_COMMAND, "engine_listening")
        elif state in {"transcribing_partial", "transcribing_final"}:
            self.state_machine.transition(PresenceState.TRANSCRIBING, "engine_transcribing")
        elif state == "thinking":
            self.state_machine.transition(PresenceState.PROCESSING, "engine_processing")
        elif state == "executing":
            self.state_machine.transition(PresenceState.EXECUTING_ACTION, "engine_action")
        elif state == "speaking":
            self._speaking_seen = True
            self.state_machine.transition(PresenceState.SPEAKING, "engine_tts")
        elif state == "error":
            self._awaiting_response = False
            self._response_seen = False
            self._speaking_seen = False
            command = self._apply_pending_lifecycle_command()
            if command in {"mute", "retire"} or self.muted:
                self._finish_trace()
                return
            self._return_to_idle("voice_error")
        elif state == "idle":
            if self._awaiting_response:
                return
            if self._response_seen and self._speaking_seen:
                # Mantiene hotword cerrado hasta que el altavoz haya terminado y
                # deja una ventana corta contra el eco del propio TTS.
                self.state_machine.transition(PresenceState.SPEAKING, "post_tts_cooldown")
                QTimer.singleShot(self.post_tts_cooldown_ms, self._after_tts_cooldown)
                self._response_seen = False
                self._speaking_seen = False
                return
            if self._empty_transcript and self.continuous_enabled:
                self.state_machine.set_continuous(False, "no_voice_detected")
            command = self._apply_pending_lifecycle_command()
            if command in {"mute", "retire"} or self.muted:
                self._finish_trace()
                return
            self._return_to_idle("engine_idle")

        self._render_state(self.state_machine.snapshot())
        if self.logger:
            snapshot = self.context.snapshot()
            self.logger.info(
                "voice.event=%s engine_state=%s presence_state=%s session=%s turns=%s",
                event_type or "state", state, self.state_machine.audio_state.value,
                self.context.session_id, snapshot["turn_count"],
            )

    @Slot(dict)
    def _render_state(self, snapshot: dict) -> None:
        try:
            state = PresenceState(snapshot.get("audio_state", PresenceState.IDLE_HOTWORD.value))
        except ValueError:
            state = PresenceState.IDLE_HOTWORD
        self.microphone_active_changed.emit(
            state in {PresenceState.LISTENING_COMMAND, PresenceState.TRANSCRIBING}
        )
        self.orb.set_presence_snapshot(snapshot)
        self.orb.set_state(VOICE_TO_ORB_STATE.get(state, "dormida"))
