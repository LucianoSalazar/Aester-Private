"""Write stable JSON and human-readable Markdown reports inside Orion only."""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

try:
    from .orion_common import ORION_DIR, SEVERITY_RANK, now_iso
except ImportError:
    from orion_common import ORION_DIR, SEVERITY_RANK, now_iso


def _overall(modules: list[dict[str, Any]]) -> str:
    rank = max((SEVERITY_RANK.get(item.get("status", "ok"), 0) for item in modules), default=0)
    return "CRITICO" if rank >= 2 else "ATENCION" if rank == 1 else "OK"


def build_report(review_type: str, modules: list[dict[str, Any]], **metadata: Any) -> dict[str, Any]:
    problems = [problem for module in modules for problem in module.get("problems", [])]
    return {
        "schema_version": 1,
        "fecha_hora": now_iso(),
        "tipo_revision": review_type,
        "estado_general": _overall(modules),
        "problemas": problems,
        "modulos": modules,
        "metadata": metadata,
    }


def report_to_markdown(report: dict[str, Any]) -> str:
    lines = [
        "# Reporte Orion Core",
        "",
        f"- Fecha: {report['fecha_hora']}",
        f"- Revision: {report['tipo_revision']}",
        f"- Estado general: {report['estado_general']}",
        f"- Problemas: {len(report.get('problemas', []))}",
        "",
    ]
    for index, problem in enumerate(report.get("problemas", []), 1):
        lines.extend([
            f"## {index}. {str(problem.get('gravedad', 'info')).upper()} — {problem.get('afectado', '')}",
            "",
            f"- Evidencia: {problem.get('evidencia', '')}",
            f"- Causa probable: {problem.get('causa_probable', '')}",
            f"- Sugerencia: {problem.get('solucion_sugerida', '')}",
            f"- Requiere usuario: {'si' if problem.get('requiere_intervencion_usuario') else 'no'}",
            f"- Reparacion segura: {'si' if problem.get('reparable_de_forma_segura') else 'no'}",
        ])
        commands = problem.get("comandos_recomendados") or []
        if commands:
            lines.extend(["- Comandos:", "", "```text", *commands, "```"])
        lines.append("")
    if not report.get("problemas"):
        lines.extend(["No se detectaron problemas.", ""])
    lines.extend(["## Modulos", ""])
    for module in report.get("modulos", []):
        lines.append(f"- `{module.get('module')}`: {module.get('status')} — {module.get('metrics', {})}")
    lines.append("")
    return "\n".join(lines)


def _atomic_write(path: Path, content: str) -> None:
    temp = path.with_suffix(path.suffix + ".tmp")
    temp.write_text(content, encoding="utf-8")
    os.replace(temp, path)


def write_report(report: dict[str, Any], reports_dir: str | Path | None = None) -> dict[str, str]:
    output_dir = Path(reports_dir) if reports_dir else ORION_DIR / "reports"
    output_dir.mkdir(parents=True, exist_ok=True)
    stamp = re.sub(r"[^0-9]", "", report["fecha_hora"][:19])
    kind = re.sub(r"[^a-z0-9_-]+", "_", report["tipo_revision"].lower())
    json_path = output_dir / f"{stamp}_{kind}.json"
    md_path = output_dir / f"{stamp}_{kind}.md"
    json_text = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    markdown = report_to_markdown(report)
    _atomic_write(json_path, json_text)
    _atomic_write(md_path, markdown)
    _atomic_write(output_dir / "latest.json", json_text)
    _atomic_write(output_dir / "latest.md", markdown)
    return {"json": str(json_path), "markdown": str(md_path), "latest": str(output_dir / "latest.json")}
