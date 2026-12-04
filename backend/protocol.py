"""Formato de mensajes AM1 entre Puntos de Encuentro, app y central.

Es texto plano separado por "|" para que viaje en un mensaje Meshtastic normal.
La especificación completa está en docs/PROTOCOLO.md.
"""
from typing import Any, Dict, Optional

PREFIX = "AM1"
MAX_BYTES = 200

SOS_TYPES = {
    "ATR": "Persona atrapada",
    "DER": "Derrumbe",
    "INU": "Inundación",
    "INC": "Incendio",
    "HER": "Persona herida",
    "OTR": "Otra emergencia",
}

CRITICAL_TYPES = {"ATR"}
HIGH_TYPES = {"DER", "INU", "INC", "HER"}

SOS_KEYWORDS = ("sos", "emergencia", "auxilio", "ayuda", "peligro")

# Textos que genera una central: nunca deben abrir un incidente en otra
ACK_PREFIX = "Recibido en la central"
NOTICE_PREFIX = "AVISO:"


def _clean(value: Any) -> str:
    return str(value if value is not None else "").replace("|", "/").replace("\n", " ").strip()


def fit(text: str, limit: int = MAX_BYTES) -> str:
    """Recorta a un máximo de bytes UTF-8 sin cortar caracteres."""
    raw = text.encode("utf-8")
    if len(raw) <= limit:
        return text
    return raw[:limit].decode("utf-8", errors="ignore")


def _to_int(value: str, default: Optional[int] = None) -> Optional[int]:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _to_coord(value: str, limit: float) -> Optional[float]:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if number == 0 or abs(number) > limit:
        return None
    return number


def parse(text: str) -> Optional[Dict[str, Any]]:
    """Devuelve el mensaje AM1 decodificado, o None si es texto libre."""
    if not text or not text.startswith(PREFIX + "|"):
        return None
    parts = text.split("|")
    kind = parts[1] if len(parts) > 1 else ""
    f = parts[2:] + [""] * 10

    if kind == "S":
        code = f[1] if f[1] in SOS_TYPES else "OTR"
        return {
            "kind": "sos",
            "ref": f[0][:16],
            "type_code": code,
            "type": SOS_TYPES[code],
            "people": max(0, min(999, _to_int(f[2], 0))),
            "lat": _to_coord(f[3], 90),
            "lon": _to_coord(f[4], 180),
            "place": f[5],
            "reporter": f[6],
            "message": f[7],
            "fallback": f[8],
        }
    if kind == "P":
        return {
            "kind": "point",
            "people": _to_int(f[0]),
            "wifi": _to_int(f[1]),
            "needs": f[2],
            "solar": f[3],
        }
    if kind == "H":
        if not f[0].strip():
            return None
        return {"kind": "here", "name": f[0].strip()[:60], "state": "herido" if f[1] == "H" else "bien"}
    if kind in ("R", "A"):
        return {"kind": "from_central"}
    return None


def format_reply(ref: str, status: str, code: str, text: str = "") -> str:
    """Respuesta de la central. status: R recibido, A asignado, C en camino, F resuelto, M mensaje."""
    return fit("|".join([PREFIX, "R", _clean(ref), status, _clean(code), _clean(text)]))


def format_notice(text: str) -> str:
    """Texto simple: la app actual muestra el mensaje tal como llega."""
    return fit(f"{NOTICE_PREFIX} {_clean(text)}")


def format_ack(code: str) -> str:
    """Acuse en texto simple para quien pidió ayuda sin usar AM1."""
    return fit(f"{ACK_PREFIX}. Código {code}.")


def is_free_text_sos(text: str) -> bool:
    if (text or "").startswith((ACK_PREFIX, NOTICE_PREFIX)):
        return False
    low = (text or "").lower()
    return any(k in low for k in SOS_KEYWORDS)


def priority_for(type_code: str) -> str:
    if type_code in CRITICAL_TYPES:
        return "crítica"
    if type_code in HIGH_TYPES:
        return "alta"
    return "media"
