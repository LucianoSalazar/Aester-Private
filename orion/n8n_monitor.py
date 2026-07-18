"""Read-only n8n, Gateway and Cloudflare probes with debounced Orion alerts."""

from __future__ import annotations

import json
import os
import sqlite3
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable

try:
    from .orion_common import issue, now_iso
except ImportError:
    from orion_common import issue, now_iso


GOOGLE_CREDENTIAL_TYPES = (
    "gmailOAuth2",
    "googleCalendarOAuth2Api",
    "googleDocsOAuth2Api",
    "googleDriveOAuth2Api",
)
COUNTER_FIELDS = (
    "accepted",
    "rejected",
    "duplicates",
    "rateLimited",
    "downstreamErrors",
    "canonicalAccepted",
    "googleAccepted",
    "telegramAccepted",
)


def _settings(config: dict[str, Any]) -> dict[str, Any]:
    configured = config.get("n8n_monitor", {})
    defaults = {
        "n8n_health_url": "http://127.0.0.1:5678/healthz",
        "gateway_health_url": "http://127.0.0.1:8787/healthz",
        "gateway_status_url": "http://127.0.0.1:8787/internal/status",
        "cloudflare_url_file": "runtime/cloudflare_url.txt",
        "database_path": "~/.n8n/database.sqlite",
        "env_file": ".env",
        "probe_http_timeout_seconds": 0.6,
        "recent_window_minutes": 30,
        "minimum_execution_sample": 5,
        "absolute_error_threshold": 3,
        "failure_rate_warning": 0.35,
        "google_credential_max_age_days": 180,
        "alert_after_consecutive": 2,
        "alert_cooldown_minutes": 30,
        "reject_minimum": 3,
        "reject_ratio_warning": 0.5,
        "downstream_error_minimum": 2,
        "rate_limited_minimum": 5,
    }
    return {**defaults, **configured}


def _root(config: dict[str, Any]) -> Path:
    return Path(config["project_root"]).resolve()


def _resolve_project_path(config: dict[str, Any], value: str) -> Path:
    path = Path(os.path.expandvars(os.path.expanduser(str(value))))
    return path.resolve() if path.is_absolute() else (_root(config) / path).resolve()


def _state_path(config: dict[str, Any]) -> Path:
    custom = _settings(config).get("state_file")
    if custom:
        return _resolve_project_path(config, str(custom))
    return Path(config["_orion_dir"]) / "reports" / "n8n_monitor_state.json"


def _load_state(config: dict[str, Any]) -> dict[str, Any]:
    try:
        payload = json.loads(_state_path(config).read_text(encoding="utf-8"))
        return payload if isinstance(payload, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {"schema_version": 1, "alerts": {}, "last_gateway_stats": {}}


def _save_state(config: dict[str, Any], state: dict[str, Any]) -> None:
    path = _state_path(config)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + ".tmp")
    temp.write_text(json.dumps(state, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temp, path)


def _read_env_value(path: Path, key: str) -> str:
    """Read one allowlisted key without loading or returning any other .env value."""
    try:
        if path.stat().st_size > 512_000:
            return ""
        with path.open("r", encoding="utf-8-sig", errors="replace") as handle:
            prefix = f"{key}="
            for raw in handle:
                line = raw.strip()
                if not line.startswith(prefix):
                    continue
                value = line[len(prefix):].strip()
                if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
                    value = value[1:-1]
                return value
    except OSError:
        return ""
    return ""


def _validated_loopback_url(value: str, *, port: int, path: str) -> str:
    parsed = urllib.parse.urlsplit(str(value))
    if parsed.scheme != "http" or parsed.hostname not in {"127.0.0.1", "localhost", "::1"}:
        raise ValueError("loopback_url_required")
    if parsed.port != port or parsed.path != path or parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise ValueError("loopback_url_components_rejected")
    return parsed.geturl()


def _validated_tunnel_health_url(value: str) -> str:
    parsed = urllib.parse.urlsplit(str(value).strip())
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or not host.endswith(".trycloudflare.com"):
        raise ValueError("cloudflare_quick_tunnel_required")
    if parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise ValueError("cloudflare_url_components_rejected")
    base_path = parsed.path.rstrip("/")
    return urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, f"{base_path}/healthz", "", ""))


def _request_json(
    url: str,
    *,
    timeout: float,
    headers: dict[str, str] | None = None,
) -> tuple[int, dict[str, Any]]:
    request = urllib.request.Request(url, headers={"Accept": "application/json", **(headers or {})}, method="GET")
    try:
        with urllib.request.urlopen(request, timeout=max(0.1, timeout)) as response:
            body = response.read(256_000)
            try:
                payload = json.loads(body.decode("utf-8")) if body else {}
            except (UnicodeDecodeError, json.JSONDecodeError):
                payload = {}
            return int(response.status), payload if isinstance(payload, dict) else {}
    except urllib.error.HTTPError as exc:
        return int(exc.code), {}


def _probe(
    key: str,
    ok: bool,
    evidence: str,
    probable_cause: str,
    affected: str,
    suggestion: str,
    *,
    severity: str = "atencion",
    **metrics: Any,
) -> dict[str, Any]:
    return {
        "key": key,
        "ok": bool(ok),
        "severity": severity,
        "evidence": evidence,
        "probable_cause": probable_cause,
        "affected": affected,
        "suggestion": suggestion,
        "metrics": metrics,
    }


def _probe_n8n_health(
    config: dict[str, Any],
    requester: Callable[..., tuple[int, dict[str, Any]]] = _request_json,
) -> dict[str, Any]:
    settings = _settings(config)
    try:
        url = _validated_loopback_url(settings["n8n_health_url"], port=5678, path="/healthz")
        status, payload = requester(url, timeout=float(settings["probe_http_timeout_seconds"]))
        healthy = status == 200 and payload.get("status") in {None, "ok"}
        evidence = f"n8n /healthz HTTP {status}"
    except Exception as exc:
        healthy = False
        status = 0
        evidence = f"n8n /healthz no disponible ({type(exc).__name__})"
    return _probe(
        "n8n_health",
        healthy,
        evidence,
        "n8n no escucha en loopback o su proceso no esta saludable.",
        "n8n",
        "Revisar n8n-startup.log y reiniciar solo n8n desde el Control Center.",
        severity="critico",
        http_status=status,
        endpoint="loopback",
    )


def _database_uri(path: Path) -> str:
    return f"{path.as_uri()}?mode=ro"


def _probe_execution_failure_rate(config: dict[str, Any]) -> dict[str, Any]:
    settings = _settings(config)
    path = _resolve_project_path(config, settings["database_path"])
    window = max(5, int(settings["recent_window_minutes"]))
    minimum = max(1, int(settings["minimum_execution_sample"]))
    absolute = max(1, int(settings["absolute_error_threshold"]))
    threshold = min(1.0, max(0.01, float(settings["failure_rate_warning"])))
    try:
        connection = sqlite3.connect(_database_uri(path), uri=True, timeout=0.75)
        try:
            row = connection.execute(
                """
                SELECT COUNT(*) AS total,
                       SUM(CASE WHEN status IN ('error', 'crashed') THEN 1 ELSE 0 END) AS errors
                  FROM execution_entity
                 WHERE deletedAt IS NULL
                   AND status NOT IN ('new', 'running', 'waiting')
                   AND COALESCE(stoppedAt, createdAt) >= datetime('now', ?)
                """,
                (f"-{window} minutes",),
            ).fetchone()
        finally:
            connection.close()
        total = int(row[0] or 0)
        errors = int(row[1] or 0)
        failure_rate = errors / total if total else 0.0
        enough_sample = total >= minimum or errors >= absolute
        healthy = not (enough_sample and failure_rate >= threshold)
        sample_state = "sufficient" if enough_sample else "insufficient"
        evidence = f"{errors}/{total} ejecuciones finalizadas fallaron en {window} min"
        return _probe(
            "execution_failure_rate",
            healthy,
            evidence,
            "Hay fallos recientes repetidos en los workflows activos.",
            "n8n executions",
            "Abrir solo las ejecuciones con error y revisar el nodo fallido antes de reintentar.",
            total=total,
            errors=errors,
            failure_rate=round(failure_rate, 4),
            threshold=threshold,
            sample=sample_state,
            window_minutes=window,
            database_mode="read_only",
        )
    except (OSError, sqlite3.Error) as exc:
        return _probe(
            "execution_failure_rate",
            False,
            f"No se pudo consultar SQLite en modo lectura ({type(exc).__name__})",
            "La base de n8n no existe, esta bloqueada o cambio su esquema.",
            "n8n executions",
            "Verificar ~/.n8n/database.sqlite y el usuario que ejecuta Orion.",
            database_mode="read_only",
        )


def _parse_sqlite_datetime(value: str) -> datetime | None:
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return parsed.replace(tzinfo=timezone.utc) if parsed.tzinfo is None else parsed.astimezone(timezone.utc)
    except (TypeError, ValueError):
        return None


def _probe_google_credentials(config: dict[str, Any], *, current_time: datetime | None = None) -> dict[str, Any]:
    settings = _settings(config)
    database = _resolve_project_path(config, settings["database_path"])
    env_path = _resolve_project_path(config, settings["env_file"])
    verified = _read_env_value(env_path, "AESTER_N8N_GOOGLE_CREDENTIALS_VERIFIED").lower() == "true"
    max_age_days = max(1, int(settings["google_credential_max_age_days"]))
    current_time = (current_time or datetime.now(timezone.utc)).astimezone(timezone.utc)
    cutoff = current_time - timedelta(days=max_age_days)
    try:
        placeholders = ",".join("?" for _ in GOOGLE_CREDENTIAL_TYPES)
        connection = sqlite3.connect(_database_uri(database), uri=True, timeout=0.75)
        try:
            rows = connection.execute(
                f"SELECT type, updatedAt FROM credentials_entity WHERE type IN ({placeholders})",
                GOOGLE_CREDENTIAL_TYPES,
            ).fetchall()
        finally:
            connection.close()
        updated = {str(item[0]): _parse_sqlite_datetime(item[1]) for item in rows}
        missing = sorted(set(GOOGLE_CREDENTIAL_TYPES) - set(updated))
        stale = sorted(name for name, timestamp in updated.items() if timestamp is None or timestamp < cutoff)
        healthy = verified and not missing and not stale
        evidence = f"Google OAuth: {len(updated)}/4 tipos presentes; verificacion operativa={'si' if verified else 'no'}"
        return _probe(
            "google_credentials",
            healthy,
            evidence,
            "Falta una credencial, no fue validada o su metadata es demasiado antigua.",
            "Google OAuth en n8n",
            "Renovar solo la credencial afectada desde n8n local y repetir una lectura reversible.",
            expected=4,
            present=len(updated),
            missing=missing,
            stale=stale,
            verified_flag=verified,
            max_age_days=max_age_days,
            secret_data_read=False,
            validity_basis="credential_metadata_plus_verified_live_test",
        )
    except (OSError, sqlite3.Error) as exc:
        return _probe(
            "google_credentials",
            False,
            f"No se pudo leer metadata de credenciales ({type(exc).__name__})",
            "La base de n8n no esta disponible o cambio su esquema.",
            "Google OAuth en n8n",
            "Verificar la base local de n8n; no exportar ni imprimir las credenciales.",
            secret_data_read=False,
        )


def _probe_gateway_tunnel(
    config: dict[str, Any],
    requester: Callable[..., tuple[int, dict[str, Any]]] = _request_json,
) -> dict[str, Any]:
    settings = _settings(config)
    timeout = float(settings["probe_http_timeout_seconds"])
    gateway_status = 0
    tunnel_status = 0
    tunnel_url_state = "missing"
    try:
        gateway_url = _validated_loopback_url(settings["gateway_health_url"], port=8787, path="/healthz")
        gateway_status, gateway_payload = requester(gateway_url, timeout=timeout)
        gateway_ok = gateway_status == 200 and gateway_payload.get("ok") is True
    except Exception:
        gateway_ok = False
    try:
        url_file = _resolve_project_path(config, settings["cloudflare_url_file"])
        tunnel_url = _validated_tunnel_health_url(url_file.read_text(encoding="utf-8").strip())
        tunnel_url_state = "validated_trycloudflare"
        tunnel_status, tunnel_payload = requester(tunnel_url, timeout=timeout)
        tunnel_ok = tunnel_status == 200 and tunnel_payload.get("ok") is True
    except Exception:
        tunnel_ok = False
    healthy = gateway_ok and tunnel_ok
    return _probe(
        "gateway_tunnel",
        healthy,
        f"Gateway HTTP {gateway_status}; tunel HTTP {tunnel_status}",
        "El Secure Gateway o el quick tunnel de Cloudflare dejo de responder.",
        "Secure Gateway / Cloudflare",
        "Revisar secure-gateway-startup.log y el proceso cloudflared sin exponer n8n directamente.",
        severity="critico",
        gateway_ok=gateway_ok,
        gateway_http_status=gateway_status,
        tunnel_ok=tunnel_ok,
        tunnel_http_status=tunnel_status,
        tunnel_url_state=tunnel_url_state,
    )


def _counter_snapshot(stats: dict[str, Any]) -> dict[str, int]:
    return {name: max(0, int(stats.get(name, 0) or 0)) for name in COUNTER_FIELDS}


def evaluate_webhook_stats(
    current: dict[str, Any],
    previous: dict[str, Any] | None,
    config: dict[str, Any],
) -> tuple[dict[str, Any], dict[str, int]]:
    settings = _settings(config)
    current_snapshot = _counter_snapshot(current)
    previous_snapshot = _counter_snapshot(previous or {})
    baseline = not bool(previous)
    reset = not baseline and any(current_snapshot[name] < previous_snapshot[name] for name in COUNTER_FIELDS)
    deltas = {
        name: 0 if baseline or reset else current_snapshot[name] - previous_snapshot[name]
        for name in COUNTER_FIELDS
    }
    accepted = deltas["accepted"]
    rejected = deltas["rejected"]
    denominator = accepted + rejected
    reject_ratio = rejected / denominator if denominator else 0.0
    reject_anomaly = rejected >= int(settings["reject_minimum"]) and reject_ratio >= float(settings["reject_ratio_warning"])
    downstream_anomaly = deltas["downstreamErrors"] >= int(settings["downstream_error_minimum"])
    rate_anomaly = deltas["rateLimited"] >= int(settings["rate_limited_minimum"])
    healthy = not (reject_anomaly or downstream_anomaly or rate_anomaly)
    if baseline or reset:
        traffic_state = "baseline"
    elif not any(deltas.values()):
        traffic_state = "idle"
    elif healthy:
        traffic_state = "expected"
    else:
        traffic_state = "anomalous_rejects"
    probe = _probe(
        "webhook_traffic",
        healthy,
        f"Delta Gateway: aceptadas={accepted}, rechazadas={rejected}, downstream={deltas['downstreamErrors']}",
        "Aumentaron los rechazos, limites o fallos downstream respecto del ciclo anterior.",
        "webhook canonico",
        "Revisar codigos de rechazo del Gateway y confirmar que Telegram apunta solo al webhook publico permitido.",
        traffic_state=traffic_state,
        baseline_reset=reset,
        delta=deltas,
        reject_ratio=round(reject_ratio, 4),
        cumulative=current_snapshot,
    )
    return probe, current_snapshot


def _probe_webhook_traffic(
    config: dict[str, Any],
    state: dict[str, Any],
    requester: Callable[..., tuple[int, dict[str, Any]]] = _request_json,
) -> tuple[dict[str, Any], dict[str, int] | None]:
    settings = _settings(config)
    secret = _read_env_value(_resolve_project_path(config, settings["env_file"]), "AESTER_GATEWAY_SECRET")
    if not secret:
        return _probe(
            "webhook_traffic",
            False,
            "No se pudo autenticar la lectura local de contadores del Gateway",
            "AESTER_GATEWAY_SECRET falta en el entorno local.",
            "webhook canonico",
            "Restaurar el secreto solo en .env y reiniciar Gateway; nunca copiarlo al reporte.",
            secret_logged=False,
        ), None
    try:
        status_url = _validated_loopback_url(settings["gateway_status_url"], port=8787, path="/internal/status")
        status, payload = requester(
            status_url,
            timeout=float(settings["probe_http_timeout_seconds"]),
            headers={"X-Aester-Secret": secret},
        )
        if status != 200 or payload.get("ok") is not True or not isinstance(payload.get("stats"), dict):
            raise RuntimeError(f"gateway_status_http_{status}")
        return evaluate_webhook_stats(payload["stats"], state.get("last_gateway_stats"), config)
    except Exception as exc:
        return _probe(
            "webhook_traffic",
            False,
            f"Contadores del Gateway no disponibles ({type(exc).__name__})",
            "El endpoint interno rechazo la sonda o el Gateway no respondio.",
            "webhook canonico",
            "Verificar Gateway en loopback y que Orion lea el mismo .env, sin imprimir el secreto.",
            secret_logged=False,
        ), None


def collect_n8n_probes(
    config: dict[str, Any],
    state: dict[str, Any] | None = None,
    *,
    requester: Callable[..., tuple[int, dict[str, Any]]] = _request_json,
    current_time: datetime | None = None,
) -> tuple[list[dict[str, Any]], dict[str, int] | None]:
    state = state or {}
    webhook_probe, gateway_stats = _probe_webhook_traffic(config, state, requester)
    probes = [
        _probe_n8n_health(config, requester),
        _probe_execution_failure_rate(config),
        _probe_google_credentials(config, current_time=current_time),
        _probe_gateway_tunnel(config, requester),
        webhook_probe,
    ]
    return probes, gateway_stats


def _parse_alert_time(value: Any) -> datetime | None:
    try:
        parsed = datetime.fromisoformat(str(value))
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        return None


def apply_alert_policy(
    probes: list[dict[str, Any]],
    state: dict[str, Any],
    config: dict[str, Any],
    *,
    current_time: datetime | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    settings = _settings(config)
    current_time = (current_time or datetime.now(timezone.utc)).astimezone(timezone.utc)
    consecutive_required = max(2, int(settings["alert_after_consecutive"]))
    cooldown = timedelta(minutes=max(30, int(settings["alert_cooldown_minutes"])))
    alerts = state.setdefault("alerts", {})
    problems = []
    emitted: list[str] = []
    pending: list[str] = []
    suppressed: list[str] = []
    persistent_severities: list[str] = []

    for probe in probes:
        key = str(probe["key"])
        record = alerts.setdefault(key, {"consecutive_bad": 0, "last_alert_at": "", "active": False})
        if probe.get("ok"):
            record.update({"consecutive_bad": 0, "last_alert_at": "", "active": False, "recovered_at": current_time.isoformat()})
            continue

        record["active"] = True
        record["consecutive_bad"] = int(record.get("consecutive_bad", 0)) + 1
        record["last_bad_at"] = current_time.isoformat()
        if record["consecutive_bad"] < consecutive_required:
            pending.append(key)
            continue

        persistent_severities.append(str(probe.get("severity", "atencion")))
        last_alert = _parse_alert_time(record.get("last_alert_at"))
        if last_alert and current_time - last_alert < cooldown:
            suppressed.append(key)
            continue

        problem = issue(
            str(probe.get("severity", "atencion")),
            str(probe.get("evidence", "Sonda n8n degradada")),
            str(probe.get("probable_cause", "La sonda detecto un problema persistente.")),
            str(probe.get("affected", key)),
            str(probe.get("suggestion", "Revisar el componente afectado.")),
            user_intervention=True,
        )
        problem["alert_key"] = key
        problems.append(problem)
        emitted.append(key)
        record["last_alert_at"] = current_time.isoformat()

    if "critico" in persistent_severities:
        status = "critico"
    elif persistent_severities:
        status = "atencion"
    else:
        status = "ok"

    state["schema_version"] = 1
    state["updated_at"] = current_time.isoformat()
    metrics = {
        "probe_count": len(probes),
        "probes": {
            str(probe["key"]): {"ok": bool(probe.get("ok")), **dict(probe.get("metrics", {}))}
            for probe in probes
        },
        "alert_after_consecutive": consecutive_required,
        "alert_cooldown_minutes": int(cooldown.total_seconds() // 60),
        "pending_alerts": pending,
        "emitted_alerts": emitted,
        "cooldown_suppressed": suppressed,
        "state_file": str(_state_path(config)),
    }
    return {"module": "n8n_monitor", "status": status, "problems": problems, "metrics": metrics}, state


def check_n8n(
    config: dict[str, Any],
    *,
    write_state: bool = True,
    requester: Callable[..., tuple[int, dict[str, Any]]] = _request_json,
    current_time: datetime | None = None,
) -> dict[str, Any]:
    state = _load_state(config)
    probes, gateway_stats = collect_n8n_probes(
        config,
        state,
        requester=requester,
        current_time=current_time,
    )
    if gateway_stats is not None:
        state["last_gateway_stats"] = gateway_stats
    module, state = apply_alert_policy(probes, state, config, current_time=current_time)
    if write_state:
        _save_state(config, state)
    module["metrics"]["checked_at"] = now_iso()
    return module
