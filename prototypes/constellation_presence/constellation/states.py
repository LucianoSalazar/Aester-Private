"""Complete visual-state vocabulary for Aester Presence."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class StateSpec:
    label: str
    color_key: str
    motion_speed: float
    breathing_period: float
    breath_amount: float
    scale: float
    connection_density: float
    particle_ratio: float
    glow: float
    transition_ms: int = 600
    desaturation: float = 0.0
    rings: bool = False


STATE_ORDER = (
    "reposo",
    "atencion",
    "activacion",
    "escuchando",
    "comprendiendo",
    "pensando",
    "hablando",
    "ejecutando",
    "exito",
    "error",
    "confusion",
    "silenciada",
    "dormida",
    "retirada",
    "emergencia",
)


STATE_SPECS: dict[str, StateSpec] = {
    "reposo": StateSpec("REPOSO", "azul_electrico", 0.74, 5.2, 0.05, 1.00, 0.22, 1.00, 0.82),
    "atencion": StateSpec("ATENCIÓN", "cian", 0.86, 4.4, 0.06, 1.03, 0.28, 1.00, 0.92, 550),
    "activacion": StateSpec("ACTIVACIÓN", "cian", 1.30, 3.2, 0.08, 1.08, 0.38, 1.00, 1.18, 400),
    "escuchando": StateSpec("ESCUCHANDO", "cian", 1.00, 3.8, 0.045, 1.07, 0.34, 1.00, 1.08, 500, rings=True),
    "comprendiendo": StateSpec("COMPRENDIENDO", "magenta", 0.86, 4.0, 0.035, 1.02, 0.50, 1.00, 0.98, 650),
    "pensando": StateSpec("PENSANDO", "violeta", 1.34, 3.7, 0.055, 1.04, 0.80, 1.00, 1.12, 700),
    "hablando": StateSpec("HABLANDO", "magenta", 1.08, 3.3, 0.055, 1.05, 0.46, 1.00, 1.16, 500),
    "ejecutando": StateSpec("EJECUTANDO", "dorado_calido", 1.44, 3.1, 0.055, 1.04, 0.62, 1.00, 1.13, 650),
    "exito": StateSpec("ÉXITO", "verde_menta", 0.92, 4.0, 0.04, 1.06, 0.42, 1.00, 1.24, 500),
    "error": StateSpec("ERROR", "rojo_suave", 0.72, 3.0, 0.045, 0.98, 0.34, 0.88, 1.10, 400),
    "confusion": StateSpec("CONFUSIÓN", "magenta", 1.10, 3.6, 0.06, 1.00, 0.36, 1.00, 1.02, 700),
    "silenciada": StateSpec("SILENCIADA", "violeta", 0.42, 9.0, 0.035, 0.86, 0.14, 0.55, 0.46, 800, 0.60),
    "dormida": StateSpec("DORMIDA", "blanco_palido", 0.25, 10.0, 0.025, 0.42, 0.00, 0.00, 0.30, 800, 0.18),
    "retirada": StateSpec("RETIRADA", "blanco_palido", 0.38, 6.5, 0.03, 0.88, 0.10, 0.42, 0.52, 800, 0.22),
    "emergencia": StateSpec("ALERTA", "rojo_suave", 0.82, 2.4, 0.075, 1.20, 0.48, 1.00, 1.30, 400),
}


def state_spec(state: str) -> StateSpec:
    try:
        return STATE_SPECS[state]
    except KeyError as exc:
        raise ValueError(f"Estado visual desconocido: {state}") from exc
