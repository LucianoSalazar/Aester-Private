from __future__ import annotations

import threading
from enum import Enum

from PySide6.QtCore import QObject, Signal


class PresenceState(str, Enum):
    STARTING = "STARTING"
    IDLE_HOTWORD = "IDLE_HOTWORD"
    LISTENING_COMMAND = "LISTENING_COMMAND"
    TRANSCRIBING = "TRANSCRIBING"
    PROCESSING = "PROCESSING"
    EXECUTING_ACTION = "EXECUTING_ACTION"
    SPEAKING = "SPEAKING"
    CONTINUOUS_CONVERSATION = "CONTINUOUS_CONVERSATION"
    MIC_MUTED = "MIC_MUTED"
    ORB_HIDDEN = "ORB_HIDDEN"
    SHUTTING_DOWN = "SHUTTING_DOWN"


class PresenceStateMachine(QObject):
    changed = Signal(dict)

    def __init__(self, logger=None) -> None:
        super().__init__()
        self.logger = logger
        self._lock = threading.RLock()
        self._audio_state = PresenceState.STARTING
        self._orb_visible = True
        self._muted = False
        self._continuous_enabled = False
        self._reason = "startup"

    @property
    def audio_state(self) -> PresenceState:
        with self._lock:
            return self._audio_state

    @property
    def state(self) -> PresenceState:
        with self._lock:
            return self._audio_state if self._orb_visible else PresenceState.ORB_HIDDEN

    @property
    def muted(self) -> bool:
        with self._lock:
            return self._muted

    @property
    def continuous_enabled(self) -> bool:
        with self._lock:
            return self._continuous_enabled

    def transition(self, state: PresenceState | str, reason: str = "") -> dict:
        target = state if isinstance(state, PresenceState) else PresenceState(str(state))
        with self._lock:
            if self._audio_state == PresenceState.SHUTTING_DOWN and target != PresenceState.SHUTTING_DOWN:
                return self.snapshot()
            if self._muted and target not in {PresenceState.MIC_MUTED, PresenceState.SHUTTING_DOWN}:
                return self.snapshot()
            if target == PresenceState.ORB_HIDDEN:
                self._orb_visible = False
            else:
                self._audio_state = target
                if target == PresenceState.MIC_MUTED:
                    self._muted = True
                elif target == PresenceState.SHUTTING_DOWN:
                    self._continuous_enabled = False
            self._reason = reason or self._reason
            snapshot = self.snapshot()
        self._publish(snapshot)
        return snapshot

    def set_muted(self, muted: bool, reason: str = "control") -> dict:
        with self._lock:
            self._muted = bool(muted)
            self._audio_state = PresenceState.MIC_MUTED if self._muted else PresenceState.IDLE_HOTWORD
            if self._muted:
                self._continuous_enabled = False
            self._reason = reason
            snapshot = self.snapshot()
        self._publish(snapshot)
        return snapshot

    def set_continuous(self, enabled: bool, reason: str = "control") -> dict:
        with self._lock:
            self._continuous_enabled = bool(enabled) and not self._muted
            if not self._continuous_enabled and self._audio_state == PresenceState.CONTINUOUS_CONVERSATION:
                self._audio_state = PresenceState.IDLE_HOTWORD
            self._reason = reason
            snapshot = self.snapshot()
        self._publish(snapshot)
        return snapshot

    def set_orb_visible(self, visible: bool, reason: str = "control") -> dict:
        with self._lock:
            self._orb_visible = bool(visible)
            self._reason = reason
            snapshot = self.snapshot()
        self._publish(snapshot)
        return snapshot

    def hotword_allowed(self) -> bool:
        with self._lock:
            return not self._muted and self._audio_state == PresenceState.IDLE_HOTWORD

    def snapshot(self) -> dict:
        with self._lock:
            effective = self._audio_state if self._orb_visible else PresenceState.ORB_HIDDEN
            return {
                "state": effective.value,
                "audio_state": self._audio_state.value,
                "orb_visible": self._orb_visible,
                "muted": self._muted,
                "continuous_enabled": self._continuous_enabled,
                "hotword_allowed": self.hotword_allowed(),
                "reason": self._reason,
            }

    def _publish(self, snapshot: dict) -> None:
        if self.logger:
            self.logger.info(
                "presence.state=%s audio_state=%s muted=%s continuous=%s visible=%s reason=%s",
                snapshot["state"], snapshot["audio_state"], snapshot["muted"],
                snapshot["continuous_enabled"], snapshot["orb_visible"], snapshot["reason"],
            )
        self.changed.emit(snapshot)
