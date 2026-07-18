"""Embedded ChromaDB bridge for Aester's reconstructible episodic index."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import re
import sys
import unicodedata

import chromadb
import psutil


ROOT = Path(__file__).resolve().parents[3]
MEMORY_DIR = Path(os.environ.get("AESTER_MEMORY_DIR", ROOT / "data" / "aester" / "memory"))
CHROMA_DIR = Path(os.environ.get("AESTER_CHROMA_DIR", MEMORY_DIR / "chroma"))
FACTS_FILE = Path(os.environ.get("AESTER_FACTS_FILE", MEMORY_DIR / "facts.jsonl"))
COLLECTION_NAME = os.environ.get("AESTER_CHROMA_COLLECTION", "aester_episodic")
EMBEDDING_NAME = "aester-multilingual-hash-v1"
DIMENSIONS = 384

CONCEPTS = {
    "trabajo": {"trabajo", "tarea", "labor", "proyecto", "actividad"},
    "preferencia": {"prefiero", "preferencia", "gusta", "eleccion", "favorito"},
    "reunion": {"reunion", "meeting", "encuentro", "cita"},
    "familia": {"familia", "familiar", "padre", "madre", "hermano", "hijo"},
    "voz": {"voz", "hablar", "audio", "microfono", "escuchar"},
    "memoria": {"memoria", "recuerdo", "recordar", "acordar"},
    "error": {"error", "bug", "falla", "problema", "incidente"},
    "completar": {"completar", "terminar", "finalizar", "cerrar", "listo"},
}
CANONICAL = {word: key for key, words in CONCEPTS.items() for word in words}


def fold(text: str) -> str:
    normalized = unicodedata.normalize("NFD", str(text or "").lower())
    return "".join(char for char in normalized if unicodedata.category(char) != "Mn")


def embedding(text: str) -> list[float]:
    tokens = re.findall(r"[a-z0-9]+", fold(text))
    normalized = [CANONICAL.get(token, token) for token in tokens]
    features = list(normalized)
    features.extend(f"{a}_{b}" for a, b in zip(normalized, normalized[1:]))
    compact = "_".join(normalized)
    features.extend(f"c3:{compact[index:index + 3]}" for index in range(max(0, len(compact) - 2)))
    vector = [0.0] * DIMENSIONS
    for feature in features:
        digest = hashlib.blake2b(feature.encode("utf-8"), digest_size=8).digest()
        index = int.from_bytes(digest[:4], "little") % DIMENSIONS
        sign = 1.0 if digest[4] & 1 else -1.0
        vector[index] += sign
    norm = math.sqrt(sum(value * value for value in vector)) or 1.0
    return [value / norm for value in vector]


def read_jsonl(path: Path) -> list[dict]:
    if not path.exists():
        return []
    rows = []
    for line in path.read_text(encoding="utf-8").splitlines():
        try:
            rows.append(json.loads(line))
        except (json.JSONDecodeError, TypeError):
            continue
    return rows


def directory_size(path: Path) -> int:
    return sum(item.stat().st_size for item in path.rglob("*") if item.is_file()) if path.exists() else 0


def collection():
    CHROMA_DIR.mkdir(parents=True, exist_ok=True)
    client = chromadb.PersistentClient(path=str(CHROMA_DIR))
    return client.get_or_create_collection(
        name=COLLECTION_NAME,
        metadata={"hnsw:space": "cosine", "embedding": EMBEDDING_NAME, "source": "facts.jsonl"},
    )


def metadata(row: dict) -> dict:
    result = {
        "type": "episodic",
        "active": bool(row.get("active", True)),
        "source": str(row.get("source") or "unified_memory"),
        "created_at": str(row.get("created_at") or ""),
        "updated_at": str(row.get("updated_at") or row.get("created_at") or ""),
        "valid_from": str(row.get("valid_from") or row.get("created_at") or ""),
        "semantic_key": str(row.get("semantic_key") or "episodic.event"),
        "importance": float(row.get("importance") or 0.0),
        "confidence": float(row.get("confidence") or 0.0),
    }
    if row.get("valid_until"):
        result["valid_until"] = str(row["valid_until"])
    return result


def migrate(payload: dict) -> dict:
    rows = [row for row in read_jsonl(Path(payload.get("facts_file") or FACTS_FILE)) if row.get("type") == "episodic"]
    target = collection()
    if rows:
        ids = [str(row["id"]) for row in rows]
        documents = [str(row.get("content") or row.get("summary") or "") for row in rows]
        target.upsert(
            ids=ids,
            documents=documents,
            metadatas=[metadata(row) for row in rows],
            embeddings=[embedding(document) for document in documents],
        )
    return {
        "ok": True,
        "command": "migrate",
        "migrated": len(rows),
        "collection_count": target.count(),
        "collection": COLLECTION_NAME,
        "embedding": EMBEDDING_NAME,
        "path": str(CHROMA_DIR),
        "storage_bytes": directory_size(CHROMA_DIR),
        "rss_bytes": psutil.Process().memory_info().rss,
    }


def rebuild(payload: dict) -> dict:
    CHROMA_DIR.mkdir(parents=True, exist_ok=True)
    client = chromadb.PersistentClient(path=str(CHROMA_DIR))
    try:
        client.delete_collection(COLLECTION_NAME)
    except Exception:
        pass
    result = migrate(payload)
    return {**result, "command": "rebuild"}


def query(payload: dict) -> dict:
    text = str(payload.get("query") or "").strip()
    limit = max(1, min(int(payload.get("limit") or 5), 20))
    include_inactive = bool(payload.get("include_inactive", False))
    if not text:
        return {"ok": True, "command": "query", "items": [], "elapsed_ms": 0}
    target = collection()
    kwargs = {
        "query_embeddings": [embedding(text)],
        "n_results": min(limit, max(1, target.count())),
        "include": ["documents", "metadatas", "distances"],
    }
    if not include_inactive:
        kwargs["where"] = {"active": True}
    result = target.query(**kwargs) if target.count() else {"ids": [[]], "documents": [[]], "metadatas": [[]], "distances": [[]]}
    items = []
    for index, item_id in enumerate(result["ids"][0]):
        distance = float(result["distances"][0][index])
        item_metadata = result["metadatas"][0][index]
        items.append({
            "id": item_id,
            "type": "episodic",
            "content": result["documents"][0][index],
            "summary": result["documents"][0][index][:280],
            "source": "chroma_episodic",
            "score": max(0.0, 1.0 - distance),
            "distance": distance,
            "metadata": item_metadata,
        })
    return {"ok": True, "command": "query", "items": items, "embedding": EMBEDDING_NAME}


def status(_: dict) -> dict:
    target = collection()
    return {
        "ok": True,
        "command": "status",
        "collection": COLLECTION_NAME,
        "count": target.count(),
        "embedding": EMBEDDING_NAME,
        "path": str(CHROMA_DIR),
        "storage_bytes": directory_size(CHROMA_DIR),
        "rss_bytes": psutil.Process().memory_info().rss,
        "chromadb_version": chromadb.__version__,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--command", choices=("init", "migrate", "rebuild", "query", "status"), required=True)
    args = parser.parse_args()
    try:
        raw = sys.stdin.read().strip()
        payload = json.loads(raw) if raw else {}
        handler = {"init": status, "migrate": migrate, "rebuild": rebuild, "query": query, "status": status}[args.command]
        print(json.dumps(handler(payload), ensure_ascii=False))
        return 0
    except Exception as exc:  # bridge must return a machine-readable failure
        print(json.dumps({"ok": False, "command": args.command, "error": str(exc)}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
