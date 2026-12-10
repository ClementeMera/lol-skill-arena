"""Capa de persistencia SQLite para Arena de Entrenamiento LoL."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "arena.db"

VALID_MODES = ("kiting", "dodge", "smite", "macro")


def _connect() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Create database tables and indexes if they do not exist."""
    with _connect() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS ddragon_cache (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS scores (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                player_name TEXT NOT NULL,
                mode TEXT NOT NULL,
                difficulty TEXT NOT NULL,
                score REAL NOT NULL,
                metrics_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_scores_mode_score
            ON scores (mode, score DESC, created_at DESC)
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_scores_mode_created
            ON scores (mode, created_at DESC)
            """
        )
        conn.commit()


def get_cached_ddragon_version(max_age_seconds: int = 21600) -> tuple[Optional[str], bool]:
    """Return (version, is_fresh) from SQLite cache."""
    with _connect() as conn:
        row = conn.execute(
            "SELECT value, updated_at FROM ddragon_cache WHERE key = 'latest_version'"
        ).fetchone()
    if not row:
        return None, False

    version = str(row["value"])
    try:
        updated_at = datetime.fromisoformat(row["updated_at"])
        if updated_at.tzinfo is None:
            updated_at = updated_at.replace(tzinfo=timezone.utc)
        age = (datetime.now(timezone.utc) - updated_at).total_seconds()
        return version, age <= max_age_seconds
    except ValueError:
        return version, False


def set_cached_ddragon_version(version: str) -> None:
    """Persist the latest Data Dragon patch version in SQLite."""
    now_iso = datetime.now(timezone.utc).isoformat()
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO ddragon_cache (key, value, updated_at)
            VALUES ('latest_version', ?, ?)
            ON CONFLICT(key) DO UPDATE SET
                value = excluded.value,
                updated_at = excluded.updated_at
            """,
            (version, now_iso),
        )
        conn.commit()


def _serialize_row(row: sqlite3.Row) -> dict[str, Any]:
    raw_metrics = row["metrics_json"]
    try:
        parsed_metrics = json.loads(raw_metrics)
    except (TypeError, json.JSONDecodeError):
        parsed_metrics = {}
    return {
        "id": row["id"],
        "player_name": row["player_name"],
        "mode": row["mode"],
        "difficulty": row["difficulty"],
        "score": row["score"],
        "metrics_json": raw_metrics,
        "metrics": parsed_metrics,
        "created_at": row["created_at"],
    }


def insert_score(
    player_name: str,
    mode: str,
    difficulty: str,
    score: float,
    metrics_json: str,
    created_at: Optional[str] = None,
) -> dict[str, Any]:
    """Insert a completed training session score and return comparison with personal best."""
    timestamp = created_at or datetime.now(timezone.utc).isoformat()
    with _connect() as conn:
        prev_row = conn.execute(
            """
            SELECT MAX(score) AS best_score
            FROM scores
            WHERE LOWER(player_name) = LOWER(?) AND mode = ?
            """,
            (player_name, mode),
        ).fetchone()
        previous_best = (
            float(prev_row["best_score"])
            if prev_row and prev_row["best_score"] is not None
            else None
        )

        cursor = conn.execute(
            """
            INSERT INTO scores (player_name, mode, difficulty, score, metrics_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (player_name, mode, difficulty, score, metrics_json, timestamp),
        )
        new_id = cursor.lastrowid
        conn.commit()

        saved = conn.execute("SELECT * FROM scores WHERE id = ?", (new_id,)).fetchone()

    record = _serialize_row(saved)
    is_new_record = previous_best is None or score > previous_best
    record["previous_best"] = previous_best
    record["personal_best"] = score if is_new_record else previous_best
    record["is_new_record"] = is_new_record
    return record


def get_leaderboard(
    mode: str,
    top_limit: int = 10,
    recent_limit: int = 12,
    player_name: Optional[str] = None,
) -> dict[str, Any]:
    """Return Top 10 scores, recent session history, and optional personal best for a mode."""
    with _connect() as conn:
        top_rows = conn.execute(
            """
            SELECT * FROM scores
            WHERE mode = ?
            ORDER BY score DESC, created_at DESC
            LIMIT ?
            """,
            (mode, top_limit),
        ).fetchall()

        recent_rows = conn.execute(
            """
            SELECT * FROM scores
            WHERE mode = ?
            ORDER BY created_at DESC, id DESC
            LIMIT ?
            """,
            (mode, recent_limit),
        ).fetchall()

        personal_best_row = None
        if player_name:
            personal_best_row = conn.execute(
                """
                SELECT * FROM scores
                WHERE mode = ? AND LOWER(player_name) = LOWER(?)
                ORDER BY score DESC, created_at DESC
                LIMIT 1
                """,
                (mode, player_name),
            ).fetchone()

    return {
        "mode": mode,
        "top10": [_serialize_row(row) for row in top_rows],
        "recent": [_serialize_row(row) for row in recent_rows],
        "personal_best": _serialize_row(personal_best_row) if personal_best_row else None,
    }
