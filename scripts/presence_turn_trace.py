from __future__ import annotations

import argparse
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def load_turn(turn_id: str = "") -> dict:
    path = ROOT / "logs" / "presence" / "latency.jsonl"
    if not path.is_file():
        raise SystemExit("No existe el registro de turnos de Presence.")
    matches = []
    with path.open("r", encoding="utf-8") as handle:
        for line in handle:
            try:
                row = json.loads(line)
            except json.JSONDecodeError:
                continue
            if not turn_id or str(row.get("turn_id")) == turn_id:
                matches.append(row)
    if not matches:
        raise SystemExit(f"No se encontró el turno {turn_id}.")
    return matches[-1]


def main() -> int:
    parser = argparse.ArgumentParser(description="Muestra la traza semántica de un turno de Presence.")
    parser.add_argument("turn_id", nargs="?", default="", help="turn_id; sin valor muestra el último")
    args = parser.parse_args()
    print(json.dumps(load_turn(args.turn_id), ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
