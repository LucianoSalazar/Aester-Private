import atexit
import json
import os
import shutil
import signal
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

try:
    import requests
except ImportError as exc:
    print("ERROR: falta el paquete Python 'requests'.")
    print("Instala dependencias con: pip install -r desktop_app\\requirements.txt")
    raise SystemExit(1) from exc

try:
    import psutil
except ImportError:
    psutil = None

try:
    from PySide6.QtCore import Qt, QUrl
    from PySide6.QtGui import QColor, QKeySequence, QShortcut
    from PySide6.QtWebEngineCore import QWebEnginePage, QWebEnginePermission, QWebEngineScript
    from PySide6.QtWebEngineWidgets import QWebEngineView
    from PySide6.QtWebChannel import QWebChannel
    from PySide6.QtWidgets import QApplication, QMainWindow, QMessageBox
except ImportError as exc:
    print("ERROR: falta PySide6/PySide6-WebEngine.")
    print("Instala dependencias con: pip install -r desktop_app\\requirements.txt")
    raise SystemExit(1) from exc

try:
    from voice.voice_bridge import AesterVoiceBridge
except ImportError as exc:
    print("ERROR: no se pudo cargar el puente de voz nativa desktop.")
    print(f"Detalle: {exc}")
    raise SystemExit(1) from exc


APP_NAME = "Aester"
BACKEND_PORT = 9999
FRONTEND_PORTS = [8001, 8002, 8003]
BACKEND_URL = f"http://127.0.0.1:{BACKEND_PORT}"
STARTUP_TIMEOUT_SECONDS = 45
WEBVIEW_BACKGROUND_COLOR = "#020513"
SIMPLIFIED_WEBVIEW_BACKGROUND_COLOR = "#064fb8"


class StartupError(RuntimeError):
    pass


def project_root() -> Path:
    return Path(__file__).resolve().parents[1]


ROOT = project_root()
LOG_DIR = ROOT / "data" / "aester" / "logs"
LOG_FILE = LOG_DIR / "desktop_app.log"
STARTED_PROCESSES = []
LOG_HANDLES = []


def load_env_file() -> None:
    env_file = ROOT / ".env"
    if not env_file.exists():
        return
    try:
        for raw_line in env_file.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value
    except Exception as exc:
        log(f"No se pudo leer .env: {exc}")


def desktop_bootstrap_script() -> str:
    settings_file = ROOT / "data" / "aester" / "config" / "ui_settings.json"
    settings = {}
    try:
        parsed = json.loads(settings_file.read_text(encoding="utf-8"))
        if isinstance(parsed, dict):
            settings = parsed
    except Exception:
        settings = {}

    settings_json = json.dumps(settings, ensure_ascii=True)
    voice_bridge_json = json.dumps({
        "mode": "desktop",
        "nativeSttAvailable": False,
        "nativeBridgeExpected": True,
        "webSpeechExpected": False,
        "physicalMicPermission": "local-origin-only",
        "message": "La voz nativa desktop usa un puente local. Si STT no esta configurado, Aester avisara sin bloquear la UI.",
    }, ensure_ascii=True)
    return f"""
window.__AESTER_DESKTOP_APP__ = true;
window.__AESTER_DESKTOP_VOICE_BRIDGE__ = {voice_bridge_json};
try {{
  const settings = {settings_json};
  if (settings && typeof settings === 'object' && Object.keys(settings).length) {{
    localStorage.setItem('aester-ui-settings-v1', JSON.stringify(settings));
    if (Number.isFinite(Number(settings.themeHue))) {{
      localStorage.setItem('aester-theme-hue', String(settings.themeHue));
      localStorage.setItem('jarvis-theme-hue', String(settings.themeHue));
    }}
    if (typeof settings.chatInputHidden === 'boolean') {{
      localStorage.setItem('aester-chat-input-hidden', settings.chatInputHidden ? '1' : '0');
    }}
    if (typeof settings.nucleusHidden === 'boolean') {{
      localStorage.setItem('aester-nucleus-hidden', settings.nucleusHidden ? '1' : '0');
    }}
  }}
}} catch (error) {{}}
"""


def desktop_voice_channel_script() -> str:
    return """
(function () {
  function emitFallback(message) {
    window.__AESTER_NATIVE_VOICE_STATUS__ = { ready: false, message: message };
    window.dispatchEvent(new CustomEvent('aester-native-voice-ready', {
      detail: window.__AESTER_NATIVE_VOICE_STATUS__
    }));
  }
  function connectChannel() {
    try {
      if (!window.qt || !window.qt.webChannelTransport || !window.QWebChannel) {
        emitFallback('Puente de voz desktop no disponible.');
        return;
      }
      new QWebChannel(window.qt.webChannelTransport, function (channel) {
        const bridge = channel.objects.aesterVoiceBridge;
        if (!bridge) {
          emitFallback('Puente de voz desktop no registrado.');
          return;
        }
        window.__AESTER_NATIVE_VOICE_BRIDGE__ = bridge;
        window.__AESTER_NATIVE_VOICE_STATUS__ = {
          ready: true,
          mode: 'native_desktop',
          captureMode: 'push_to_talk'
        };
        if (bridge.event && bridge.event.connect) {
          bridge.event.connect(function (rawPayload) {
            var payload = {};
            try { payload = JSON.parse(rawPayload || '{}'); }
            catch (error) { payload = { type: 'error', state: 'error', message: 'Evento de voz invalido.' }; }
            window.dispatchEvent(new CustomEvent('aester-native-voice-event', { detail: payload }));
          });
        }
        window.dispatchEvent(new CustomEvent('aester-native-voice-ready', {
          detail: window.__AESTER_NATIVE_VOICE_STATUS__
        }));
      });
    } catch (error) {
      emitFallback('No pude conectar la voz desktop.');
    }
  }
  if (window.QWebChannel) {
    connectChannel();
    return;
  }
  var script = document.createElement('script');
  script.src = 'qrc:///qtwebchannel/qwebchannel.js';
  script.onload = connectChannel;
  script.onerror = function () { emitFallback('No pude cargar QWebChannel.'); };
  document.documentElement.appendChild(script);
})();
"""


def desktop_visual_simplification_step() -> str:
    step = os.environ.get("AESTER_DESKTOP_VISUAL_SIMPLIFICATION", "").strip().upper()
    if step in {"A", "B", "C"}:
        return step
    return ""


def desktop_visual_simplification_script(step: str) -> str:
    step_json = json.dumps(step, ensure_ascii=True)
    return """
(function () {
  const step = __AESTER_DESKTOP_VISUAL_SIMPLIFICATION_STEP__;
  if (!step) return;
  window.__AESTER_DESKTOP_VISUAL_SIMPLIFICATION__ = step;

  if (step === 'B' || step === 'C') {
    const slowFrame = function (callback) {
      return window.setTimeout(function () {
        callback(Date.now());
      }, 1000);
    };
    window.requestAnimationFrame = slowFrame;
    window.cancelAnimationFrame = window.clearTimeout.bind(window);
  }

  const solidBlue = '#064fb8';
  const panelBlue = '#0757c7';
  const darkBlue = '#04347a';
  const style = document.createElement('style');
  style.id = 'aester-desktop-aggressive-simplification';
  let css = `
    html,
    body,
    #app,
    .app-shell,
    .aester-shell,
    .space-background,
    .aester-energy-layer,
    .grid-overlay {
      background: ${solidBlue} !important;
      background-color: ${solidBlue} !important;
      background-image: none !important;
    }

    body::before,
    body::after,
    .space-background::before,
    .space-background::after,
    .grid-overlay::before,
    .grid-overlay::after {
      display: none !important;
      content: none !important;
    }

    *,
    *::before,
    *::after {
      background-image: none !important;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
      filter: none !important;
      text-shadow: none !important;
    }

    .terminal-panel,
    .chat-panel,
    .aester-panel,
    .data-panel,
    .system-status,
    .aester-right-panel,
    .spectrum-analyzer,
    .aester-drawer,
    .aester-bottom-status,
    .aester-sidebar-shell,
    .aester-sidebar-button,
    .terminal-line,
    .user-line,
    .jin-line,
    .chat-input-bar,
    .chat-input,
    .btn,
    .chat-send-btn,
    .chat-mic-btn,
    .chat-attach-btn {
      background: ${panelBlue} !important;
      background-color: ${panelBlue} !important;
      box-shadow: none !important;
      border-color: rgba(255, 255, 255, 0.55) !important;
    }

    .avatar-presence,
    .avatar-halo,
    .avatar-glass,
    .avatar-sprite {
      background-color: ${darkBlue} !important;
      box-shadow: none !important;
    }
  `;

  if (step === 'B' || step === 'C') {
    css += `
      *,
      *::before,
      *::after {
        animation: none !important;
        transition: none !important;
        scroll-behavior: auto !important;
      }

      canvas,
      video,
      .scanner-frame,
      .scanner-frame::before,
      .scanner-frame::after,
      .avatar-halo::before,
      .avatar-halo::after,
      .data-bar-fill,
      .data-bar-fill::before,
      .data-bar-fill::after {
        animation: none !important;
        transition: none !important;
      }
    `;
  }

  if (step === 'C') {
    css += `
      .avatar-sprite,
      .avatar-glass,
      .avatar-halo,
      .circular-visualizer,
      #three-container,
      #particles-container,
      .avatar-status-chips,
      .avatar-quote {
        display: none !important;
      }

      .avatar-presence {
        width: min(42vw, 360px) !important;
        height: min(42vw, 360px) !important;
        min-width: 220px !important;
        min-height: 220px !important;
        border-radius: 999px !important;
        background: #1169d8 !important;
        border: 8px solid rgba(255, 255, 255, 0.8) !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        box-shadow: none !important;
      }

      .avatar-presence::after {
        content: '' !important;
        width: 52% !important;
        height: 52% !important;
        border-radius: 999px !important;
        background: #75c8ff !important;
        display: block !important;
      }
    `;
  }

  style.textContent = css;
  function mountStyle() {
    if (style.parentNode) {
      style.parentNode.removeChild(style);
    }
    (document.head || document.documentElement).appendChild(style);
  }

  mountStyle();
  window.addEventListener('load', function () {
    window.setTimeout(mountStyle, 0);
    window.setTimeout(mountStyle, 250);
  }, { once: true });
  window.setTimeout(mountStyle, 750);
})();
""".replace("__AESTER_DESKTOP_VISUAL_SIMPLIFICATION_STEP__", step_json)


def env_bool(name: str, fallback: bool = False) -> bool:
    value = os.environ.get(name)
    if value is None or value == "":
        return fallback
    return value.strip().lower() in {"1", "true", "yes", "on"}


def log(message: str) -> None:
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    line = f"{datetime.now().isoformat(timespec='seconds')} {message}"
    print(line)
    with LOG_FILE.open("a", encoding="utf-8") as handle:
        handle.write(line + "\n")


def command_path(name: str) -> str | None:
    return shutil.which(name)


def check_tooling() -> None:
    missing = []
    if not command_path("node"):
        missing.append("node")
    if not command_path("npm"):
        missing.append("npm")
    if missing:
        raise StartupError(
            "Faltan herramientas de Node.js: "
            + ", ".join(missing)
            + ". Instala Node.js LTS y vuelve a abrir Aester."
        )

    package_json = ROOT / "package.json"
    if not package_json.exists():
        raise StartupError(f"No encontre package.json en {ROOT}")

    vite_cmd = vite_executable()
    if not vite_cmd.exists():
        raise StartupError(
            "No encontre Vite local en node_modules\\.bin. Ejecuta: npm install"
        )


def vite_executable() -> Path:
    suffix = ".cmd" if os.name == "nt" else ""
    return ROOT / "node_modules" / ".bin" / f"vite{suffix}"


def get_url(url: str, timeout: float = 2.0):
    try:
        return requests.get(url, timeout=timeout)
    except requests.RequestException:
        return None


def ollama_base_url() -> str:
    raw = os.environ.get("AESTER_OLLAMA_HOST") or os.environ.get("OLLAMA_HOST") or "http://127.0.0.1:11434"
    raw = raw.strip().rstrip("/")
    if not raw.startswith(("http://", "https://")):
        raw = f"http://{raw}"
    return raw


def ollama_is_online() -> bool:
    response = get_url(f"{ollama_base_url()}/api/tags", timeout=1.5)
    return bool(response and response.status_code == 200)


def find_ollama_executable() -> str | None:
    explicit = os.environ.get("AESTER_OLLAMA_EXE")
    if explicit and Path(explicit).exists():
        return explicit

    from_path = command_path("ollama.exe") or command_path("ollama")
    if from_path:
        return from_path

    candidates = [
        Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "Ollama" / "ollama.exe",
        Path.home() / "AppData" / "Local" / "Programs" / "Ollama" / "ollama.exe",
    ]
    for candidate in candidates:
        if candidate.exists():
            return str(candidate)
    return None


def start_ollama_if_needed() -> None:
    if env_bool("AESTER_RECOVERY_MODE", False):
        log("Recovery Mode activo: no se inicia Ollama automaticamente.")
        return
    if not env_bool("AESTER_MANAGE_OLLAMA", True) or not env_bool("AESTER_START_OLLAMA_ON_LAUNCH", True):
        log("Ollama management disabled by environment.")
        return

    if ollama_is_online():
        log(f"Ollama already running at {ollama_base_url()}")
        return

    executable = find_ollama_executable()
    if not executable:
        log("Ollama no esta activo y no encontre ollama.exe. Aester seguira con fallback local.")
        return

    keep_after_close = env_bool("AESTER_OLLAMA_KEEP_AFTER_CLOSE", True)
    log(f"Starting Ollama: {executable} serve")
    stdout = open_log_handle("desktop_ollama.out.log")
    creationflags = 0
    if os.name == "nt":
        creationflags = subprocess.CREATE_NEW_PROCESS_GROUP | getattr(subprocess, "CREATE_NO_WINDOW", 0)

    process = subprocess.Popen(
        [executable, "serve"],
        cwd=str(ROOT),
        env=os.environ.copy(),
        stdout=stdout,
        stderr=subprocess.STDOUT,
        stdin=subprocess.DEVNULL,
        creationflags=creationflags,
        shell=False,
    )
    if keep_after_close:
        log(f"Ollama started pid={process.pid}; configured to stay open after Aester closes.")
    else:
        STARTED_PROCESSES.append(("ollama", process))
        log(f"Ollama started pid={process.pid}; Aester will stop it on close.")

    if not wait_for(ollama_is_online, f"Ollama {ollama_base_url()}", timeout=15):
        log("Ollama was started but did not become ready within 15s. Aester will keep opening.")


def is_backend_aester() -> bool:
    response = get_url(f"{BACKEND_URL}/api/status")
    if not response or response.status_code != 200:
        return False
    try:
        data = response.json()
    except ValueError:
        return False
    return bool(data.get("localAester") or data.get("sessionKey") == "aester:main")


def frontend_is_aester(port: int) -> bool:
    response = get_url(f"http://127.0.0.1:{port}/")
    if not response or response.status_code >= 500:
        return False
    text = response.text[:8000]
    return "Aester" in text or "src/main.js" in text or "/@vite/client" in text


def port_responds(port: int) -> bool:
    return get_url(f"http://127.0.0.1:{port}/", timeout=1.0) is not None


def open_log_handle(name: str):
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    handle = (LOG_DIR / name).open("a", encoding="utf-8", buffering=1)
    LOG_HANDLES.append(handle)
    return handle


def popen(command: list[str], label: str) -> subprocess.Popen:
    log(f"Starting {label}: {' '.join(command)}")
    env = os.environ.copy()
    env.setdefault("BROWSER", "none")
    stdout = open_log_handle(f"desktop_{label}.out.log")
    stderr = open_log_handle(f"desktop_{label}.err.log")
    creationflags = 0
    if os.name == "nt":
        creationflags = subprocess.CREATE_NEW_PROCESS_GROUP
    process = subprocess.Popen(
        command,
        cwd=str(ROOT),
        env=env,
        stdout=stdout,
        stderr=stderr,
        stdin=subprocess.DEVNULL,
        creationflags=creationflags,
        shell=False,
    )
    STARTED_PROCESSES.append((label, process))
    return process


def wait_for(predicate, description: str, timeout: int = STARTUP_TIMEOUT_SECONDS) -> bool:
    started = time.time()
    while time.time() - started < timeout:
        if predicate():
            log(f"Ready: {description}")
            return True
        time.sleep(0.5)
    return False


def start_backend_if_needed() -> None:
    if is_backend_aester():
        log(f"Backend already running at {BACKEND_URL}")
        return

    if port_responds(BACKEND_PORT):
        raise StartupError(
            f"El puerto {BACKEND_PORT} esta ocupado, pero no parece ser Aester. "
            "Cierra el proceso que usa ese puerto o cambia la configuracion."
        )

    npm_cmd = command_path("npm.cmd") or command_path("npm")
    if not npm_cmd:
        raise StartupError("No encontre npm para iniciar el backend.")

    popen([npm_cmd, "run", "server"], "backend")
    if not wait_for(is_backend_aester, f"backend {BACKEND_URL}"):
        raise StartupError(
            f"El backend no respondio en {BACKEND_URL}. Revisa {LOG_FILE}"
        )


def choose_frontend_port() -> tuple[int, bool]:
    for port in FRONTEND_PORTS:
        if frontend_is_aester(port):
            return port, True
        if not port_responds(port):
            return port, False
        log(f"Port {port} responds but does not look like Aester; trying next port.")
    raise StartupError(
        "No hay puerto frontend disponible entre "
        + ", ".join(str(port) for port in FRONTEND_PORTS)
        + "."
    )


def start_frontend_if_needed() -> str:
    port, already_running = choose_frontend_port()
    url = f"http://127.0.0.1:{port}/"
    if already_running:
        log(f"Frontend already running at {url}")
        return url

    vite_cmd = str(vite_executable())
    popen([vite_cmd, "--host", "127.0.0.1", "--port", str(port), "--strictPort"], "frontend")
    if not wait_for(lambda: frontend_is_aester(port), f"frontend {url}"):
        raise StartupError(f"El frontend no respondio en {url}. Revisa {LOG_FILE}")
    return url


def terminate_process_tree(process: subprocess.Popen, label: str) -> None:
    if process.poll() is not None:
        return
    log(f"Stopping {label} pid={process.pid}")
    if psutil:
        try:
            parent = psutil.Process(process.pid)
            children = parent.children(recursive=True)
            for child in children:
                child.terminate()
            parent.terminate()
            gone, alive = psutil.wait_procs([parent, *children], timeout=5)
            for proc in alive:
                proc.kill()
            return
        except Exception as exc:
            log(f"psutil cleanup failed for {label}: {exc}")

    try:
        if os.name == "nt":
            subprocess.run(
                ["taskkill", "/F", "/T", "/PID", str(process.pid)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
        else:
            process.send_signal(signal.SIGTERM)
            process.wait(timeout=5)
    except Exception as exc:
        log(f"Fallback cleanup failed for {label}: {exc}")


def cleanup() -> None:
    for label, process in reversed(STARTED_PROCESSES):
        terminate_process_tree(process, label)
    for handle in LOG_HANDLES:
        try:
            handle.close()
        except Exception:
            pass


atexit.register(cleanup)


class AesterWindow(QMainWindow):
    def __init__(self, url: str):
        super().__init__()
        self.setWindowTitle(APP_NAME)
        self.resize(1280, 820)

        simplification_step = desktop_visual_simplification_step()
        webview_background = (
            SIMPLIFIED_WEBVIEW_BACKGROUND_COLOR
            if simplification_step
            else WEBVIEW_BACKGROUND_COLOR
        )
        self.web = QWebEngineView(self)
        self.web.setStyleSheet(f"background: {webview_background};")
        self.setCentralWidget(self.web)
        page = self.web.page()
        page.setBackgroundColor(QColor(webview_background))
        self.voice_bridge = AesterVoiceBridge(ROOT, BACKEND_URL)
        self.web_channel = QWebChannel(page)
        self.web_channel.registerObject("aesterVoiceBridge", self.voice_bridge)
        page.setWebChannel(self.web_channel)

        desktop_marker = QWebEngineScript()
        desktop_marker.setName("aester-desktop-marker")
        desktop_marker.setInjectionPoint(QWebEngineScript.InjectionPoint.DocumentCreation)
        desktop_marker.setWorldId(QWebEngineScript.ScriptWorldId.MainWorld)
        desktop_marker.setRunsOnSubFrames(False)
        desktop_marker.setSourceCode(desktop_bootstrap_script())
        page.scripts().insert(desktop_marker)

        if simplification_step:
            log(f"Desktop visual simplification step {simplification_step} active")
            visual_simplification = QWebEngineScript()
            visual_simplification.setName("aester-desktop-visual-simplification")
            visual_simplification.setInjectionPoint(QWebEngineScript.InjectionPoint.DocumentReady)
            visual_simplification.setWorldId(QWebEngineScript.ScriptWorldId.MainWorld)
            visual_simplification.setRunsOnSubFrames(False)
            visual_simplification.setSourceCode(desktop_visual_simplification_script(simplification_step))
            page.scripts().insert(visual_simplification)

        voice_channel = QWebEngineScript()
        voice_channel.setName("aester-native-voice-channel")
        voice_channel.setInjectionPoint(QWebEngineScript.InjectionPoint.DocumentReady)
        voice_channel.setWorldId(QWebEngineScript.ScriptWorldId.MainWorld)
        voice_channel.setRunsOnSubFrames(False)
        voice_channel.setSourceCode(desktop_voice_channel_script())
        page.scripts().insert(voice_channel)

        if hasattr(page, "permissionRequested"):
            page.permissionRequested.connect(self._handle_permission_request)
        else:
            page.featurePermissionRequested.connect(self._handle_legacy_permission)
        self.web.setUrl(QUrl(url))

        fullscreen_shortcut = QShortcut(QKeySequence("F11"), self)
        fullscreen_shortcut.activated.connect(self.toggle_fullscreen)

        escape_shortcut = QShortcut(QKeySequence(Qt.Key_Escape), self)
        escape_shortcut.activated.connect(self.exit_fullscreen)

    @staticmethod
    def _trusted_local_origin(origin: QUrl) -> bool:
        return origin.scheme() in {"http", "https"} and origin.host().lower() in {
            "127.0.0.1",
            "localhost",
            "::1",
        }

    def _handle_permission_request(self, request: QWebEnginePermission) -> None:
        try:
            permission_type = request.permissionType()
            allowed = (
                self._trusted_local_origin(request.origin())
                and permission_type == QWebEnginePermission.PermissionType.MediaAudioCapture
            )
            if allowed:
                request.grant()
            else:
                request.deny()
            log(
                "Desktop media permission "
                f"{permission_type} from {request.origin().toString()}: "
                f"{'granted' if allowed else 'denied'}"
            )
        except Exception as exc:
            try:
                request.deny()
            except Exception:
                pass
            log(f"Web permission request failed: {exc}")

    def _handle_legacy_permission(self, security_origin, feature) -> None:
        allowed = (
            self._trusted_local_origin(security_origin)
            and feature == QWebEnginePage.MediaAudioCapture
        )
        policy = (
            QWebEnginePage.PermissionGrantedByUser
            if allowed
            else QWebEnginePage.PermissionDeniedByUser
        )
        self.web.page().setFeaturePermission(security_origin, feature, policy)
        log(
            "Legacy desktop media permission "
            f"{feature} from {security_origin.toString()}: "
            f"{'granted' if allowed else 'denied'}"
        )

    def toggle_fullscreen(self):
        if self.isFullScreen():
            self.showNormal()
        else:
            self.showFullScreen()

    def exit_fullscreen(self):
        if self.isFullScreen():
            self.showNormal()

    def closeEvent(self, event):
        cleanup()
        super().closeEvent(event)


def show_error(app: QApplication, message: str) -> int:
    log(f"Startup error: {message}")
    QMessageBox.critical(None, "Aester - error de inicio", message)
    return 1


def main() -> int:
    load_env_file()
    log("Aester desktop launcher starting")
    if "--check" in sys.argv:
        try:
            check_tooling()
        except Exception as exc:
            log(f"Check failed: {exc}")
            print(f"ERROR: {exc}")
            return 1
        print("Aester desktop check OK")
        return 0

    app = QApplication(sys.argv)
    app.setApplicationName(APP_NAME)

    try:
        check_tooling()
        start_ollama_if_needed()
        start_backend_if_needed()
        try:
            sys.path.insert(0, str(ROOT))
            from orion.orion_core import start_orion_background
            start_orion_background()
        except BaseException as exc:
            log(f"Orion startup skipped safely: {exc}")
        frontend_url = start_frontend_if_needed()
    except StartupError as exc:
        return show_error(app, str(exc))
    except Exception as exc:
        return show_error(app, f"Error inesperado al iniciar Aester: {exc}")

    window = AesterWindow(frontend_url)
    window.show()
    result = app.exec()
    cleanup()
    log("Aester desktop launcher closed")
    return result


if __name__ == "__main__":
    raise SystemExit(main())
