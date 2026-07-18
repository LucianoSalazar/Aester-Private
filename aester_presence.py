from __future__ import annotations

import argparse
import os
import subprocess
import sys
import time
import webbrowser
from pathlib import Path

from PySide6.QtCore import QTimer, Qt
from PySide6.QtGui import QAction, QColor, QIcon, QPainter, QPen, QPixmap
from PySide6.QtWidgets import QApplication, QMenu, QMessageBox, QSystemTrayIcon

from presence.hotkey import GlobalHotkey
from presence.hotword import HotwordService
from presence.orb_widget import PresenceOrb
from presence.runtime import (
    BACKEND_URL,
    CREATE_NO_WINDOW,
    FRONTEND_URL,
    ProcessManager,
    SingleInstance,
    backend_is_healthy,
    build_logger,
)
from presence.runtime_manifest import write_runtime_manifest
from presence.state_machine import PresenceState, PresenceStateMachine
from presence.voice_controller import PresenceVoiceController
from presence.watchdog import BackendWatchdog


ROOT = Path(__file__).resolve().parent


def tray_icon() -> QIcon:
    pixmap = QPixmap(64, 64)
    pixmap.fill(Qt.GlobalColor.transparent)
    painter = QPainter(pixmap)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing)
    points = ((8, 34), (18, 17), (24, 43), (32, 27), (40, 36), (47, 14), (55, 31))
    edges = ((0, 1), (0, 2), (1, 3), (2, 3), (2, 4), (3, 4), (3, 5), (4, 6), (5, 6))
    for start, end in edges:
        painter.setPen(
            QPen(
                QColor(61, 123, 255, 125),
                1.4,
                Qt.PenStyle.SolidLine,
                Qt.PenCapStyle.RoundCap,
            )
        )
        painter.drawLine(*points[start], *points[end])
    for index, (x, y) in enumerate(points):
        glow = QColor("#00E6FF" if index in {3, 6} else "#3D7BFF")
        glow.setAlpha(56)
        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(glow)
        painter.drawEllipse(x - 6, y - 6, 12, 12)
        painter.setBrush(QColor("#E6E9FF" if index == 3 else "#7EA5FF"))
        painter.drawEllipse(x - 2, y - 2, 5, 5)
    painter.end()
    return QIcon(pixmap)


class PresenceTray:
    def __init__(
        self,
        app: QApplication,
        processes: ProcessManager,
        orb: PresenceOrb,
        voice: PresenceVoiceController,
        hotkey: GlobalHotkey,
        mute_hotkey: GlobalHotkey,
        hotword: HotwordService,
        watchdog: BackendWatchdog,
        logger,
    ) -> None:
        self.app = app
        self.processes = processes
        self.orb = orb
        self.voice = voice
        self.hotkey = hotkey
        self.mute_hotkey = mute_hotkey
        self.hotword = hotword
        self.watchdog = watchdog
        self.logger = logger
        self.state_machine = voice.state_machine
        self.tray = QSystemTrayIcon(tray_icon(), app)
        self.tray.setToolTip("Aester Presence")
        self.menu = QMenu()
        self._build_menu()
        self.tray.setContextMenu(self.menu)
        self.tray.activated.connect(self._activated)
        self.state_machine.changed.connect(self._sync_from_state)
        self.voice.lifecycle_command_requested.connect(self.handle_lifecycle_command)
        self._sync_from_state(self.state_machine.snapshot())

    def _build_menu(self) -> None:
        self.open_action = QAction("Abrir Aester", self.menu)
        self.open_action.triggered.connect(self.open_aester)
        self.menu.addAction(self.open_action)
        self.menu.addSeparator()

        self.show_orb_action = QAction("Mostrar orbe", self.menu)
        self.show_orb_action.setCheckable(True)
        self.show_orb_action.toggled.connect(self._set_orb_visible)
        self.menu.addAction(self.show_orb_action)

        self.hotword_action = QAction("Activar hotword", self.menu)
        self.hotword_action.setCheckable(True)
        self.hotword_action.toggled.connect(self._set_hotword)
        self.menu.addAction(self.hotword_action)

        self.mute_action = QAction("Apagar micrófono", self.menu)
        self.mute_action.setCheckable(True)
        self.mute_action.toggled.connect(self._set_muted)
        self.menu.addAction(self.mute_action)

        self.continuous_action = QAction("Conversación continua", self.menu)
        self.continuous_action.setCheckable(True)
        self.continuous_action.toggled.connect(self.voice.set_continuous_enabled)
        self.menu.addAction(self.continuous_action)
        self.menu.addSeparator()

        self.state_action = QAction("Estado: iniciando", self.menu)
        self.state_action.triggered.connect(self.show_state)
        self.menu.addAction(self.state_action)

        clear_action = QAction("Borrar métricas de latencia", self.menu)
        clear_action.triggered.connect(self.clear_latency_logs)
        self.menu.addAction(clear_action)

        autostart_action = QAction("Desactivar inicio automático…", self.menu)
        autostart_action.triggered.connect(self.confirm_disable_autostart)
        self.menu.addAction(autostart_action)
        self.menu.addSeparator()

        exit_action = QAction("Cerrar Aester Presence", self.menu)
        exit_action.triggered.connect(self.quit)
        self.menu.addAction(exit_action)

    def show(self) -> None:
        self.tray.show()

    def open_aester(self) -> None:
        self.processes.ensure_frontend()
        webbrowser.open(FRONTEND_URL)
        self.logger.info("ui.open url=%s", FRONTEND_URL)

    def _activated(self, reason: QSystemTrayIcon.ActivationReason) -> None:
        if reason == QSystemTrayIcon.ActivationReason.DoubleClick:
            self.open_aester()

    def _set_muted(self, value: bool) -> None:
        self.voice.set_muted(value)
        self.logger.info("microphone.muted=%s", value)

    def _set_hotword(self, value: bool) -> None:
        self.voice.set_muted(not value)
        self.logger.info("hotword.enabled=%s", value)

    def _set_orb_visible(self, value: bool) -> None:
        self.state_machine.set_orb_visible(value, "tray")

    def toggle_microphone(self) -> None:
        self.voice.set_muted(not self.state_machine.muted)

    def _sync_from_state(self, snapshot: dict) -> None:
        actions = {
            self.show_orb_action: bool(snapshot.get("orb_visible")),
            self.hotword_action: not bool(snapshot.get("muted")),
            self.mute_action: bool(snapshot.get("muted")),
            self.continuous_action: bool(snapshot.get("continuous_enabled")),
        }
        for action, checked in actions.items():
            action.blockSignals(True)
            action.setChecked(checked)
            action.blockSignals(False)
        self.orb.setVisible(bool(snapshot.get("orb_visible")))
        self.orb.set_presence_snapshot(snapshot)
        self.state_action.setText(f"Estado: {snapshot.get('state', 'desconocido')}")
        self.tray.setToolTip(f"Aester Presence — {snapshot.get('state', 'desconocido')}")

    def show_state(self) -> None:
        snapshot = self.state_machine.snapshot()
        self.tray.showMessage(
            "Estado de Aester Presence",
            f"{snapshot['state']} · hotword={'sí' if snapshot['hotword_allowed'] else 'no'}",
            QSystemTrayIcon.MessageIcon.Information,
            3500,
        )

    def clear_latency_logs(self) -> None:
        self.voice.latency_store.clear()
        self.logger.info("latency.logs_cleared=true")

    def confirm_disable_autostart(self) -> bool:
        answer = QMessageBox.question(
            self.orb,
            "Desactivar inicio automático",
            "¿Desactivar la tarea programada ‘Aester Presence’?\nEsto no cerrará la sesión actual.",
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
            QMessageBox.StandardButton.No,
        )
        if answer != QMessageBox.StandardButton.Yes:
            self.logger.info("autostart.disable confirmed=false")
            return False
        result = subprocess.run(
            ["schtasks.exe", "/Change", "/TN", "Aester Presence", "/Disable"],
            capture_output=True,
            text=True,
            timeout=15,
            creationflags=CREATE_NO_WINDOW,
        )
        success = result.returncode == 0
        self.logger.info("autostart.disable confirmed=true success=%s", success)
        QMessageBox.information(
            self.orb,
            "Inicio automático",
            "Inicio automático desactivado." if success else "No se pudo desactivar la tarea programada.",
        )
        return success

    def handle_lifecycle_command(self, command: str) -> None:
        if command == "silence":
            self.voice.set_continuous_enabled(False)
            self.state_machine.transition(PresenceState.IDLE_HOTWORD, "voice:silence")
        elif command == "mute":
            self.voice.set_muted(True)
        elif command == "hide":
            self.state_machine.set_orb_visible(False, "voice:hide")
        elif command == "show":
            self.state_machine.set_orb_visible(True, "voice:show")
        elif command == "open_aester":
            self.open_aester()
        elif command == "disable_autostart":
            self.confirm_disable_autostart()
        elif command == "retire":
            self.quit()

    def quit(self) -> None:
        self.logger.info("presence.exit")
        self.state_machine.transition(PresenceState.SHUTTING_DOWN, "user_exit")
        self.hotkey.stop()
        self.mute_hotkey.stop()
        self.hotword.stop()
        self.watchdog.stop()
        self.voice.cancel()
        self.orb.close()
        self.tray.hide()
        self.app.quit()


def phase2_self_test() -> int:
    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    logger = build_logger(ROOT)
    app = QApplication.instance() or QApplication([])
    orb = PresenceOrb(logger)
    observed: list[str] = []
    orb.state_changed.connect(observed.append)
    for state in orb.available_states:
        orb.set_state(state)
        orb.repaint()
        app.processEvents()
    expected = list(orb.available_states)[1:]
    passed = observed == expected and orb.state == "error"
    logger.info("selftest.phase2 passed=%s states=%s", passed, ",".join(observed))
    print(f"phase2 transitions={passed} states={','.join(observed)}")
    orb.close()
    return 0 if passed else 1


def phase3_self_test() -> int:
    import tracemalloc

    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    logger = build_logger(ROOT)
    app = QApplication.instance() or QApplication([])
    orb = PresenceOrb(logger)

    class SimulatedEngine:
        def __init__(self, *_):
            self.cycles = 0

        def start_push_to_talk(self, callback):
            self.cycles += 1
            for state in ("listening", "transcribing_final", "thinking", "speaking", "idle"):
                callback({"type": "state", "state": state, "message": state})
            return {"success": True}

        def cancel(self, callback=None):
            if callback:
                callback({"type": "state", "state": "idle", "message": "idle"})
            return {"success": True}

    voice = PresenceVoiceController(ROOT, BACKEND_URL, orb, logger, engine_factory=SimulatedEngine)
    tracemalloc.start()
    before = tracemalloc.take_snapshot()
    for _ in range(10):
        result = voice.activate()
        app.processEvents()
        if not result.get("success"):
            print("phase3 activation failed")
            return 1
    after = tracemalloc.take_snapshot()
    growth = sum(stat.size_diff for stat in after.compare_to(before, "lineno") if stat.size_diff > 0)
    tracemalloc.stop()

    hotkey = GlobalHotkey(logger)
    registered = hotkey.start()
    hotkey.stop()
    passed = voice.engine.cycles == 10 and orb.state == "dormida" and growth < 1024 * 1024 and registered
    logger.info(
        "selftest.phase3 passed=%s cycles=%s memory_growth=%s hotkey=%s",
        passed,
        voice.engine.cycles,
        growth,
        registered,
    )
    print(f"phase3 cycles={voice.engine.cycles} memory_growth={growth} hotkey={registered} passed={passed}")
    orb.close()
    return 0 if passed else 1


def phase4_self_test() -> int:
    from presence.hotword import HotwordService

    logger = build_logger(ROOT)

    class FakeCapture:
        def is_available(self):
            return True

    class FakeSTT:
        def __init__(self, *_):
            pass

        def is_available(self):
            return True

    service = HotwordService(
        ROOT,
        logger,
        audio_capture_factory=FakeCapture,
        stt_factory=FakeSTT,
    )
    samples = ["Aester", "Éster", "ruido ambiente", "Aster", "hola"]
    results = [service.observe_transcript(sample) for sample in samples]
    rate = service.detections / service.windows_observed
    passed = results == [True, True, False, True, False] and service.status()["audio_local_only"]
    logger.info(
        "selftest.phase4 passed=%s provider=%s observed_detection_rate=%.4f samples=%s",
        passed,
        service.provider,
        rate,
        len(samples),
    )
    print(
        f"phase4 provider={service.provider} detections={service.detections}/{service.windows_observed} "
        f"observed_detection_rate={rate:.4f} passed={passed}"
    )
    return 0 if passed else 1


def phase5_self_test() -> int:
    from presence.conversation import ConversationContext

    logger = build_logger(ROOT)
    context = ConversationContext()
    session_id = context.session_id
    turns = [
        ("Compré una bicicleta roja.", "Entendido: compraste una bicicleta roja."),
        ("¿Cuánto costó eso?", "Eso, la bicicleta roja, costó lo que indiques."),
        ("Guarda eso como compra importante.", "Guardé esa compra importante."),
        ("Recuérdame eso mañana.", "Te recordaré la compra mañana."),
        ("¿Qué color tenía?", "La bicicleta era roja."),
    ]
    for transcript, response in turns:
        context.observe({"type": "transcript", "text": transcript, "state": "idle"})
        context.observe({"type": "response", "text": response, "state": "thinking"})
    snapshot = context.snapshot()
    passed = (
        context.session_id == session_id
        and snapshot["turn_count"] == 5
        and snapshot["content_retained"] is False
        and snapshot["memory_owner"] == "backend"
    )
    logger.info(
        "selftest.phase5 passed=%s session=%s turns=%s content_retained=%s memory_owner=%s",
        passed,
        session_id,
        snapshot["turn_count"],
        False,
        "backend",
    )
    print(f"phase5 session_stable={context.session_id == session_id} turns={snapshot['turn_count']} backend_memory_only={passed}")
    return 0 if passed else 1


def phase6_self_test() -> int:
    from presence.soak import run_soak_test
    from presence.watchdog import BackendWatchdog

    logger = build_logger(ROOT)
    checks = iter([False, False, True])
    restart_results = iter([False, True])
    watchdog = BackendWatchdog(
        check_fn=lambda: next(checks),
        restart_fn=lambda: next(restart_results),
        logger=logger,
        interval_seconds=0.05,
        max_retries=3,
        base_backoff_seconds=0.01,
    )
    first = watchdog.check_once()
    second = watchdog.check_once()
    third = watchdog.check_once()
    quick_report = run_soak_test(
        2.0,
        ROOT / "tmp" / "presence_phase6_quick.json",
        sample_interval=0.2,
        logger=logger,
    )
    passed = not first and second and third and watchdog.restarts == 2 and quick_report["passed"]
    logger.info(
        "selftest.phase6 passed=%s checks=%s restarts=%s quick_soak=%s",
        passed,
        watchdog.checks,
        watchdog.restarts,
        quick_report["duration_observed_seconds"],
    )
    print(
        f"phase6 watchdog_recovered={second} checks={watchdog.checks} restarts={watchdog.restarts} "
        f"quick_soak={quick_report['duration_observed_seconds']} passed={passed}"
    )
    return 0 if passed else 1


def phase1_self_test() -> int:
    logger = build_logger(ROOT)
    command = [sys.executable, str(Path(__file__).resolve()), "--hold-lock", "3"]
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
    first = subprocess.Popen(
        command,
        cwd=str(ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        creationflags=flags if os.name == "nt" else 0,
    )
    try:
        time.sleep(0.7)
        second = subprocess.run(
            command,
            cwd=str(ROOT),
            capture_output=True,
            text=True,
            timeout=5,
            creationflags=flags if os.name == "nt" else 0,
        )
        passed = second.returncode == 3 and first.poll() is None
        logger.info(
            "selftest.phase1 passed=%s first_alive=%s second_exit=%s no_window_flag=%s",
            passed,
            first.poll() is None,
            second.returncode,
            bool(flags),
        )
        print(f"phase1 single_instance={passed} second_exit={second.returncode} CREATE_NO_WINDOW={bool(flags)}")
        return 0 if passed else 1
    finally:
        if first.poll() is None:
            first.terminate()
            first.wait(timeout=5)


def run(
    hold_lock: float = 0.0,
    skip_services: bool = False,
    retire_after: float = 0.0,
) -> int:
    logger = build_logger(ROOT)
    instance = SingleInstance()
    if not instance.acquire():
        logger.info("instance.duplicate rejected=true")
        return 3
    try:
        if hold_lock:
            logger.info("instance.test_hold seconds=%s", hold_lock)
            time.sleep(hold_lock)
            return 0

        app = QApplication.instance() or QApplication(sys.argv)
        app.setQuitOnLastWindowClosed(False)
        processes = ProcessManager(ROOT, logger)
        if not skip_services:
            backend_ready, frontend_ready = processes.start_all()
            if not backend_ready:
                logger.error("backend.start_failed")
            if not frontend_ready:
                logger.error("frontend.start_failed")
        orb = PresenceOrb(logger)
        state_machine = PresenceStateMachine(logger)
        voice = PresenceVoiceController(
            ROOT, BACKEND_URL, orb, logger, state_machine=state_machine
        )
        hotkey = GlobalHotkey(logger)
        mute_hotkey = GlobalHotkey(
            logger,
            virtual_key=GlobalHotkey.VK_M,
            hotkey_id=GlobalHotkey.MUTE_HOTKEY_ID,
            shortcut="Ctrl+Alt+M",
        )
        hotword = HotwordService(
            ROOT,
            logger,
            can_listen=state_machine.hotword_allowed,
        )
        orb.activated.connect(voice.activate_from_click)
        orb.microphone_toggled.connect(voice.toggle_muted)
        hotkey.activated.connect(voice.activate_from_hotkey)
        mute_hotkey.activated.connect(voice.toggle_muted)
        def activate_from_hotword() -> None:
            voice.set_command_preroll(hotword.take_command_preroll())
            voice.activate_from_hotword()

        hotword.activated.connect(activate_from_hotword)
        state_machine.changed.connect(
            lambda snapshot: hotword.set_paused(not bool(snapshot.get("hotword_allowed")))
        )
        hotkey.start()
        mute_hotkey.start()
        hotword.start()
        state_machine.transition(PresenceState.IDLE_HOTWORD, "services_ready")
        hotword.set_paused(not state_machine.hotword_allowed())
        watchdog = BackendWatchdog(
            check_fn=backend_is_healthy,
            restart_fn=processes.restart_backend,
            logger=logger,
            busy_fn=lambda: state_machine.audio_state in {
                PresenceState.LISTENING_COMMAND,
                PresenceState.TRANSCRIBING,
                PresenceState.PROCESSING,
                PresenceState.EXECUTING_ACTION,
                PresenceState.SPEAKING,
                PresenceState.CONTINUOUS_CONVERSATION,
            },
        )
        watchdog.backend_lost.connect(lambda _attempt: orb.set_state("ejecutando"))
        watchdog.backend_recovered.connect(lambda _attempt: orb.set_state("dormida"))
        watchdog.exhausted.connect(lambda _attempt: orb.set_state("error"))
        watchdog.start()
        orb.show()
        tray = PresenceTray(
            app, processes, orb, voice, hotkey, mute_hotkey, hotword, watchdog, logger
        )
        tray.show()
        manifest_path = write_runtime_manifest(
            ROOT,
            backend_url=BACKEND_URL,
            frontend_url=FRONTEND_URL,
            voice_status=voice.engine.get_status(),
            hotword_status=hotword.status(),
        )
        logger.info("runtime.manifest path=%s", manifest_path)
        logger.info("presence.ready frontend=%s backend_port=9999", FRONTEND_URL)
        if retire_after > 0:
            QTimer.singleShot(
                max(1, int(retire_after * 1000)),
                lambda: tray.handle_lifecycle_command("retire"),
            )
        return app.exec()
    finally:
        instance.release()


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Aester Presence")
    parser.add_argument("--hold-lock", type=float, default=0.0, help=argparse.SUPPRESS)
    parser.add_argument("--skip-services", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--retire-after", type=float, default=0.0, help=argparse.SUPPRESS)
    parser.add_argument("--self-test", choices=["phase1", "phase2", "phase3", "phase4", "phase5", "phase6"])
    parser.add_argument("--soak-test", type=float, default=0.0, metavar="SECONDS", help=argparse.SUPPRESS)
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    if args.soak_test:
        from presence.soak import run_soak_test

        report = run_soak_test(
            args.soak_test,
            ROOT / "runtime" / "presence_soak_report.json",
            sample_interval=float(os.environ.get("AESTER_SOAK_SAMPLE_SECONDS", "30") or "30"),
            logger=build_logger(ROOT),
        )
        raise SystemExit(0 if report["passed"] else 1)
    if args.self_test == "phase1":
        raise SystemExit(phase1_self_test())
    if args.self_test == "phase2":
        raise SystemExit(phase2_self_test())
    if args.self_test == "phase3":
        raise SystemExit(phase3_self_test())
    if args.self_test == "phase4":
        raise SystemExit(phase4_self_test())
    if args.self_test == "phase5":
        raise SystemExit(phase5_self_test())
    if args.self_test == "phase6":
        raise SystemExit(phase6_self_test())
    raise SystemExit(run(args.hold_lock, args.skip_services, args.retire_after))
