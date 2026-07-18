"""Launch the isolated Aester Constellation Presence prototype."""

from __future__ import annotations

import sys

from PySide6.QtWidgets import QApplication

from constellation.debug_panel import PrototypeWindow


def main() -> int:
    app = QApplication.instance() or QApplication(sys.argv)
    app.setApplicationName("Aester Constellation Presence Prototype")
    window = PrototypeWindow()
    window.show()
    return app.exec()


if __name__ == "__main__":
    raise SystemExit(main())
