"""Descarga de la app Android desde la propia central (funciona sin internet).

Coloque el archivo .apk (y opcionalmente un .zip) en ALERTAMESH_APP_DIR.
La versión se toma de version.txt si existe en esa carpeta.
"""
import hashlib
import io
import os
from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, Response

from . import database

APP_DIR = os.environ.get(
    "ALERTAMESH_APP_DIR", os.path.join(os.path.dirname(database.DB_PATH), "app"))

MIME = {".apk": "application/vnd.android.package-archive", ".zip": "application/zip"}

router = APIRouter()
_hash_cache: Dict[tuple, str] = {}


def _newest(extension: str) -> Optional[str]:
    if not os.path.isdir(APP_DIR):
        return None
    found = [os.path.join(APP_DIR, f) for f in os.listdir(APP_DIR) if f.lower().endswith(extension)]
    return max(found, key=os.path.getmtime) if found else None


def _sha256(path: str) -> str:
    stat = os.stat(path)
    key = (path, stat.st_size, stat.st_mtime)
    if key not in _hash_cache:
        digest = hashlib.sha256()
        with open(path, "rb") as f:
            for block in iter(lambda: f.read(1 << 20), b""):
                digest.update(block)
        _hash_cache[key] = digest.hexdigest()
    return _hash_cache[key]


def _describe(extension: str) -> Optional[Dict[str, Any]]:
    path = _newest(extension)
    if not path:
        return None
    return {"name": os.path.basename(path), "size": os.path.getsize(path), "sha256": _sha256(path)}


@router.get("/api/app-info")
def app_info():
    version = ""
    version_file = os.path.join(APP_DIR, "version.txt")
    if os.path.isfile(version_file):
        with open(version_file, "r", encoding="utf-8") as f:
            version = f.read().strip()[:30]
    return {"version": version, "apk": _describe(".apk"), "zip": _describe(".zip")}


@router.get("/descarga/{kind}")
def download(kind: str):
    extension = "." + kind.lower()
    path = _newest(extension) if extension in MIME else None
    if not path:
        raise HTTPException(status_code=404, detail="El archivo todavía no está disponible en esta central")
    return FileResponse(path, media_type=MIME[extension], filename=os.path.basename(path))


@router.get("/api/app-qr.svg")
def app_qr(request: Request):
    """QR que apunta a la página de descarga, con la misma dirección que usó el visitante."""
    try:
        import qrcode
        import qrcode.image.svg
    except ImportError:
        raise HTTPException(status_code=404, detail="Falta el paquete 'qrcode'")
    url = str(request.base_url).rstrip("/") + "/app"
    buffer = io.BytesIO()
    qrcode.make(url, image_factory=qrcode.image.svg.SvgPathImage, border=2).save(buffer)
    return Response(content=buffer.getvalue(), media_type="image/svg+xml")
