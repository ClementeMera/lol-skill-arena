"""Servidor FastAPI para Arena de Entrenamiento LoL."""

from __future__ import annotations

import asyncio
import json
import urllib.error
import urllib.request
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal, Optional, Union

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from src.database import (
    VALID_MODES,
    get_cached_ddragon_version,
    get_leaderboard,
    init_db,
    insert_score,
    set_cached_ddragon_version,
)

BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = BASE_DIR / "frontend"

DDRAGON_VERSIONS_URL = "https://ddragon.leagueoflegends.com/api/versions.json"
FALLBACK_VERSION = "14.24.1"

PLAYABLE_CHAMPIONS = [
    {"id": "Jinx", "name": "Jinx", "title": "La Bala Perdida", "role": "Tirador"},
    {"id": "Ezreal", "name": "Ezreal", "title": "El Explorador Pródigo", "role": "Tirador"},
    {"id": "Kaisa", "name": "Kai'Sa", "title": "La Hija del Vacío", "role": "Tirador"},
    {"id": "Vayne", "name": "Vayne", "title": "La Cazadora Nocturna", "role": "Tirador"},
    {"id": "Ashe", "name": "Ashe", "title": "La Arquera de Hielo", "role": "Tirador"},
]

ENEMY_CHAMPIONS = [
    {"id": "Darius", "name": "Darius", "role": "Luchador"},
    {"id": "Zed", "name": "Zed", "role": "Asesino"},
    {"id": "Lux", "name": "Lux", "role": "Mago"},
    {"id": "Blitzcrank", "name": "Blitzcrank", "role": "Gancho"},
    {"id": "Thresh", "name": "Thresh", "role": "Gancho"},
    {"id": "Ezreal", "name": "Ezreal", "role": "Pokeo"},
    {"id": "Morgana", "name": "Morgana", "role": "Control"},
    {"id": "Ahri", "name": "Ahri", "role": "Mago"},
]

JUNGLER_CHAMPIONS = [
    {"id": "LeeSin", "name": "Lee Sin", "role": "Jungla"},
    {"id": "Khazix", "name": "Kha'Zix", "role": "Jungla"},
    {"id": "Vi", "name": "Vi", "role": "Jungla"},
    {"id": "Kayn", "name": "Kayn", "role": "Jungla"},
    {"id": "Elise", "name": "Elise", "role": "Jungla"},
    {"id": "Nidalee", "name": "Nidalee", "role": "Jungla"},
]

PRACTICE_CHAMPIONS = [
    {"id": "Nunu", "name": "Nunu y Willump", "role": "Jungla"},
    {"id": "Kalista", "name": "Kalista", "role": "Tirador"},
    {"id": "Xayah", "name": "Xayah", "role": "Tirador"},
    {"id": "LeeSin", "name": "Lee Sin", "role": "Jungla"},
    {"id": "Chogath", "name": "Cho'Gath", "role": "Tanque"},
]

REFERENCE_ITEMS = {
    "berserkers": {"id": "3006", "name": "Botas de Berserker"},
    "recurve_bow": {"id": "1043", "name": "Arco Recurvo"},
    "infinity_edge": {"id": "3031", "name": "Filo Infinito"},
    "dorans_blade": {"id": "1055", "name": "Espada de Doran"},
    "kraken_slayer": {"id": "6672", "name": "Verdugo de Krakens"},
}


def _fetch_latest_version_sync() -> Optional[str]:
    req = urllib.request.Request(
        DDRAGON_VERSIONS_URL,
        headers={"User-Agent": "arena-entrenamiento-lol/1.0"},
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as response:
            if response.status != 200:
                return None
            versions = json.loads(response.read().decode("utf-8"))
            if isinstance(versions, list) and versions and isinstance(versions[0], str):
                return versions[0]
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, ValueError):
        return None
    return None


async def resolve_ddragon_version() -> tuple[str, bool]:
    """Devuelve (versión, desde_caché). Actualiza desde Data Dragon cuando expira la caché."""
    cached_version, is_fresh = get_cached_ddragon_version()
    if cached_version and is_fresh:
        return cached_version, True

    latest = await asyncio.to_thread(_fetch_latest_version_sync)
    if latest:
        set_cached_ddragon_version(latest)
        return latest, False

    if cached_version:
        return cached_version, True

    set_cached_ddragon_version(FALLBACK_VERSION)
    return FALLBACK_VERSION, False


def build_assets_payload(version: str, from_cache: bool) -> dict[str, Any]:
    cdn = f"https://ddragon.leagueoflegends.com/cdn/{version}"

    def champ_url(champ_id: str) -> str:
        return f"{cdn}/img/champion/{champ_id}.png"

    playable = [{**c, "image": champ_url(c["id"])} for c in PLAYABLE_CHAMPIONS]
    enemies = [{**c, "image": champ_url(c["id"])} for c in ENEMY_CHAMPIONS]
    junglers = [{**c, "image": champ_url(c["id"])} for c in JUNGLER_CHAMPIONS]
    practice = [{**c, "image": champ_url(c["id"])} for c in PRACTICE_CHAMPIONS]

    all_champs: dict[str, str] = {}
    for group in (playable, enemies, junglers, practice):
        for entry in group:
            all_champs[entry["id"]] = entry["image"]

    spells = {
        "smite": {
            "id": "SummonerSmite",
            "name": "Castigo (Smite)",
            "image": f"{cdn}/img/spell/SummonerSmite.png",
        },
    }

    items = {
        key: {
            **item,
            "image": f"{cdn}/img/item/{item['id']}.png",
        }
        for key, item in REFERENCE_ITEMS.items()
    }

    return {
        "version": version,
        "cached": from_cache,
        "cdn_base": cdn,
        "champions": {
            "playable": playable,
            "enemies": enemies,
            "junglers": junglers,
            "practice": practice,
            "by_id": all_champs,
        },
        "spells": spells,
        "items": items,
    }


class ScoreCreate(BaseModel):
    player_name: str = Field(default="Invocador", max_length=40)
    mode: Literal["kiting", "dodge", "smite", "macro"]
    difficulty: str = Field(default="Normal", max_length=40)
    score: float = Field(ge=0)
    metrics_json: Union[dict[str, Any], str] = Field(default_factory=dict)
    created_at: Optional[str] = None


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="Arena de Entrenamiento LoL",
    description="Entrenamiento mecánico y de toma de decisiones para League of Legends",
    version="1.1.0",
    lifespan=lifespan,
)


@app.get("/api/health")
async def health_check() -> dict[str, str]:
    return {"status": "ok", "mensaje": "Servidor activo"}


@app.get("/api/assets")
async def get_assets() -> dict[str, Any]:
    version, from_cache = await resolve_ddragon_version()
    return build_assets_payload(version, from_cache)


@app.post("/api/scores")
async def create_score(payload: ScoreCreate) -> dict[str, Any]:
    clean_name = payload.player_name.strip()[:32] or "Invocador"
    clean_difficulty = payload.difficulty.strip()[:32] or "Normal"

    if isinstance(payload.metrics_json, str):
        try:
            json.loads(payload.metrics_json)
            metrics_str = payload.metrics_json
        except json.JSONDecodeError as exc:
            raise HTTPException(
                status_code=400,
                detail="El campo metrics_json debe contener un JSON válido.",
            ) from exc
    else:
        metrics_str = json.dumps(payload.metrics_json, ensure_ascii=False)

    saved = insert_score(
        player_name=clean_name,
        mode=payload.mode,
        difficulty=clean_difficulty,
        score=round(float(payload.score), 2),
        metrics_json=metrics_str,
        created_at=payload.created_at,
    )
    return saved


@app.get("/api/leaderboard/{mode}")
async def read_leaderboard(
    mode: str,
    player_name: Optional[str] = Query(default=None, max_length=40),
) -> dict[str, Any]:
    if mode not in VALID_MODES:
        raise HTTPException(
            status_code=404,
            detail=f"Modo desconocido '{mode}'. Modos válidos: {', '.join(VALID_MODES)}.",
        )
    return get_leaderboard(mode=mode, player_name=player_name)


@app.get("/")
async def serve_index() -> FileResponse:
    return FileResponse(
        FRONTEND_DIR / "index.html",
        headers={"Cache-Control": "no-cache, no-store, must-revalidate"},
    )


# Servir archivos estáticos del frontend (CSS, JS y modos de entrenamiento)
FRONTEND_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/", StaticFiles(directory=str(FRONTEND_DIR)), name="frontend")
