from __future__ import annotations

import hashlib
import os
import re
import unicodedata
from pathlib import Path


DEFAULT_STT_MIN_CONFIDENCE = 0.22


WAKE_PREFIX = re.compile(
    r"^\s*(?:(?:hola|oye)\s+(?:a\s+)?)?(?:aester|ester|esther|aster)\b[\s,.:;!?-]*",
    re.IGNORECASE,
)
WAKE_GLUED_PREFIX = re.compile(
    r"^\s*(?:(?:hola|oye)\s+(?:a\s+)?)?(?:aester|ester|esther|aster|estel)"
    r"(abre|able|apaga|dime|pon|reproduce|busca|sube|baja|muestra|crea|guarda|silencio|retirate)\b",
    re.IGNORECASE,
)


def split_wake_prefix(text: str) -> tuple[str, bool]:
    clean = unicodedata.normalize("NFKC", str(text or "")).strip()
    match = WAKE_PREFIX.match(clean)
    if match:
        return re.sub(r"\s+", " ", clean[match.end():]).strip(), True
    glued = WAKE_GLUED_PREFIX.match(clean)
    if glued:
        command = glued.group(1).lower()
        if command == "able":
            command = "abre"
        remainder = clean[glued.end():].strip(" ,.:;!?-")
        return re.sub(r"\s+", " ", f"{command} {remainder}").strip(), True
    return re.sub(r"\s+", " ", clean).strip(), False


def normalize_command_text(text: str) -> str:
    normalized, _wake_found = split_wake_prefix(text)
    return normalized


def _confidence_threshold(value: float | None = None) -> float:
    if value is None:
        try:
            value = float(
                os.environ.get(
                    "AESTER_PRESENCE_STT_MIN_CONFIDENCE",
                    str(DEFAULT_STT_MIN_CONFIDENCE),
                )
            )
        except (TypeError, ValueError):
            value = DEFAULT_STT_MIN_CONFIDENCE
    return max(0.05, min(0.60, float(value)))


def assess_stt_transcript(
    text: str,
    metadata: dict | None = None,
    *,
    min_confidence: float | None = None,
) -> dict:
    """Decide si una transcripción puede llegar al backend sin guardar su contenido."""
    normalized = normalize_command_text(text)
    details = dict(metadata or {})
    confidence = details.get("confidence")
    try:
        confidence = float(confidence) if confidence is not None else None
    except (TypeError, ValueError):
        confidence = None

    result = {
        "accepted": True,
        "reason": "accepted",
        "confidence": confidence,
        "threshold": _confidence_threshold(min_confidence),
        "char_len": len(normalized),
        "provider": str(details.get("provider") or "")[:40],
        "language": str(details.get("language") or "")[:16],
    }
    if not normalized:
        return {**result, "accepted": False, "reason": "empty_transcript"}

    letters = [char for char in normalized if char.isalpha()]
    if len(letters) < 2 or re.search(r"([^\W\d_])\1{5,}", normalized, re.IGNORECASE):
        return {**result, "accepted": False, "reason": "incoherent_transcript"}

    if confidence is not None and confidence < result["threshold"]:
        return {**result, "accepted": False, "reason": "low_stt_confidence"}
    return result


def trace_content_enabled(root: Path) -> bool:
    configured = os.environ.get("AESTER_PRESENCE_TRACE_CONTENT", "").strip().lower()
    if configured in {"1", "true", "yes", "on"}:
        return True
    return (Path(root) / "runtime" / "presence_semantic_trace_content.enabled").is_file()


def semantic_text_fields(prefix: str, text: str, *, include_content: bool) -> dict:
    literal = str(text or "").strip()
    normalized = normalize_command_text(literal) if prefix == "transcript" else literal
    fields = {
        f"{prefix}_char_len": len(literal),
        f"{prefix}_sha256": hashlib.sha256(literal.encode("utf-8")).hexdigest() if literal else "",
        f"{prefix}_content_logged": bool(include_content and literal),
    }
    if include_content:
        fields[prefix] = literal
        if prefix == "transcript":
            fields["transcript_normalized"] = normalized
    return fields
