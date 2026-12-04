"""Lógica de operación: incidentes SOS, respuestas, avisos, red y respaldo.

La usan tanto la radio (mensajes entrantes) como la API (acciones del operador).
"""
import os
import time
import logging
from typing import Any, Dict, List, Optional

from . import database, protocol

logger = logging.getLogger("alertamesh.operations")

BROADCAST_NUM = 0xFFFFFFFF

SITE_NAME = os.environ.get("ALERTAMESH_SITE_NAME", "Central de emergencia")
CODE_PREFIX = os.environ.get("ALERTAMESH_CODE_PREFIX", "SOS")
OFFLINE_AFTER = int(os.environ.get("ALERTAMESH_OFFLINE_AFTER", "900"))
LINK_VALID_FOR = int(os.environ.get("ALERTAMESH_LINK_VALID_FOR", "7200"))
LOW_BATTERY = 25
FREE_TEXT_GROUP_SECONDS = 300

ROLES = ("central", "repetidor", "punto", "institucion", "otro")
DEFAULT_COVERAGE_KM = {"central": 3.0, "repetidor": 5.0, "punto": 2.5, "institucion": 3.0, "otro": 1.5}

STATUSES = ("nuevo", "asignado", "camino", "resuelto")
REPLY_CODE = {"asignado": "A", "camino": "C", "resuelto": "F"}
PLAIN_NOTICE = {
    "asignado": "{code}: se asignó una unidad a su aviso.",
    "camino": "{code}: una unidad va en camino.",
    "resuelto": "{code}: el aviso quedó marcado como resuelto.",
}


def now_ts() -> int:
    return int(time.time())


def node_id_of(num: Optional[int]) -> str:
    return f"!{num:08x}" if num else ""


def node_num_of(node_id: str) -> Optional[int]:
    try:
        num = int(str(node_id).strip().lstrip("!"), 16)
    except ValueError:
        return None
    return num if 0 < num < BROADCAST_NUM else None


def audit(who: str, text: str):
    database.execute("INSERT INTO audit (timestamp, who, text) VALUES (?, ?, ?)", (now_ts(), who[:60], text[:300]))


def node_name(num: Optional[int]) -> str:
    rows = database.query("SELECT label, long_name, node_id FROM nodes WHERE node_num = ?", (num,))
    if not rows:
        return node_id_of(num) or "Origen desconocido"
    r = rows[0]
    return r["label"] or r["long_name"] or r["node_id"]


def node_role(num: Optional[int]) -> Optional[str]:
    rows = database.query("SELECT role FROM nodes WHERE node_num = ?", (num,))
    return rows[0]["role"] if rows else None


def _ensure_node(num: int):
    if not database.query("SELECT 1 FROM nodes WHERE node_num = ?", (num,)):
        database.upsert_node(node_num=num, node_id=node_id_of(num))


def _mark_as_point(num: int):
    database.execute("UPDATE nodes SET role = 'punto' WHERE node_num = ? AND (role IS NULL OR role = '')", (num,))


# --------------------------------------------------------------------------
# Incidentes
# --------------------------------------------------------------------------
def add_event(incident_id: int, text: str):
    database.execute(
        "INSERT INTO incident_events (incident_id, timestamp, text) VALUES (?, ?, ?)",
        (incident_id, now_ts(), text[:300]),
    )
    database.execute("UPDATE incidents SET updated_at = ? WHERE id = ?", (now_ts(), incident_id))


def get_incident(incident_id: int) -> Optional[Dict[str, Any]]:
    rows = database.query("SELECT * FROM incidents WHERE id = ?", (incident_id,))
    return rows[0] if rows else None


def _create_incident(**data) -> Dict[str, Any]:
    ts = now_ts()
    columns = ["ref", "node_num", "origin_name", "type", "people", "place", "lat", "lon",
               "reporter", "message", "priority", "hops", "direct", "fallback"]
    placeholders = ", ".join(["?"] * (len(columns) + 2))
    incident_id = database.execute(
        f"INSERT INTO incidents ({', '.join(columns)}, created_at, updated_at) VALUES ({placeholders})",
        tuple(data.get(c) for c in columns) + (ts, ts),
    )
    code = f"{CODE_PREFIX}-{incident_id:03d}"
    database.execute("UPDATE incidents SET code = ? WHERE id = ?", (code, incident_id))
    add_event(incident_id, f"SOS recibido desde {data.get('origin_name')}")
    audit("Sistema", f"recibió el aviso {code} desde {data.get('origin_name')}")
    return get_incident(incident_id)


def handle_incoming_text(
    from_num: int,
    to_num: int,
    text: str,
    my_node_num: int,
    hops: Optional[int] = None,
    radio=None,
) -> Optional[Dict[str, Any]]:
    """Procesa un texto recibido por radio. Devuelve el incidente nuevo, si se creó uno."""
    if not from_num or from_num == my_node_num:
        return None
    direct = bool(my_node_num) and to_num == my_node_num
    msg = protocol.parse(text)

    if msg is None:
        if not protocol.is_free_text_sos(text) or node_role(from_num) == "institucion":
            return None
        _ensure_node(from_num)
        recent = database.query(
            "SELECT id FROM incidents WHERE node_num = ? AND ref IS NULL AND status != 'resuelto' "
            "AND created_at > ? ORDER BY id DESC LIMIT 1",
            (from_num, now_ts() - FREE_TEXT_GROUP_SECONDS),
        )
        if recent:
            add_event(recent[0]["id"], f"Nuevo mensaje: “{text}”")
            return None
        node = database.query("SELECT * FROM nodes WHERE node_num = ?", (from_num,))[0]
        incident = _create_incident(
            ref=None, node_num=from_num, origin_name=node_name(from_num), type="Mensaje de auxilio",
            people=0, place="",
            lat=node["fixed_lat"] if node["fixed_lat"] is not None else node["latitude"],
            lon=node["fixed_lon"] if node["fixed_lon"] is not None else node["longitude"],
            reporter=node_name(from_num), message=text, priority="alta",
            hops=hops, direct=1 if direct else 0, fallback="",
        )
        if radio is not None:
            ok, _ = radio.send(protocol.format_ack(incident["code"]), node_id_of(from_num))
            add_event(incident["id"], "Acuse enviado a la persona" if ok else "No se pudo enviar el acuse")
        return incident

    if msg["kind"] == "from_central":
        return None

    _ensure_node(from_num)
    _mark_as_point(from_num)

    if msg["kind"] == "point":
        database.execute(
            "INSERT OR REPLACE INTO point_status (node_num, people, wifi, needs, solar, timestamp) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (from_num, msg["people"], msg["wifi"], msg["needs"], msg["solar"], now_ts()),
        )
        return None

    if msg["kind"] == "here":
        database.execute(
            "INSERT INTO registry (node_num, name, state, timestamp) VALUES (?, ?, ?, ?) "
            "ON CONFLICT(node_num, name) DO UPDATE SET state = excluded.state, timestamp = excluded.timestamp",
            (from_num, msg["name"], msg["state"], now_ts()),
        )
        return None

    # SOS estructurado: un reenvío con la misma referencia no duplica el incidente
    ref = msg["ref"] or None
    existing = database.query(
        "SELECT * FROM incidents WHERE node_num = ? AND ref = ? AND created_at > ?",
        (from_num, ref, now_ts() - 86400),
    ) if ref else []

    if existing:
        incident = existing[0]
        add_event(incident["id"], "El Punto reenvió este SOS")
        created = None
    else:
        incident = created = _create_incident(
            ref=ref, node_num=from_num, origin_name=node_name(from_num), type=msg["type"],
            people=msg["people"], place=msg["place"], lat=msg["lat"], lon=msg["lon"],
            reporter=msg["reporter"], message=msg["message"],
            priority=protocol.priority_for(msg["type_code"]),
            hops=hops, direct=1 if direct else 0, fallback=msg["fallback"],
        )

    # Acuse con el código de seguimiento para que la persona sepa que llegó
    if radio is not None and ref:
        ok, _ = radio.send(protocol.format_reply(ref, "R", incident["code"]), node_id_of(from_num))
        if created:
            add_event(incident["id"], "Acuse “Recibido” enviado al Punto" if ok else "No se pudo enviar el acuse al Punto")
    return created


def _send_to_origin(incident: Dict[str, Any], status_code: str, text: str, radio) -> bool:
    if not incident["node_num"] or radio is None:
        return False
    if incident["ref"]:
        payload = protocol.format_reply(incident["ref"], status_code, incident["code"], text)
    else:
        payload = protocol.fit(text)
    ok, _ = radio.send(payload, node_id_of(incident["node_num"]))
    return ok


def set_status(incident_id: int, status: str, operator: str, radio=None) -> Optional[Dict[str, Any]]:
    incident = get_incident(incident_id)
    if not incident or status not in STATUSES:
        return None
    if incident["status"] == status:
        return incident
    database.execute(
        "UPDATE incidents SET status = ?, updated_at = ?, resolved_at = ? WHERE id = ?",
        (status, now_ts(), now_ts() if status == "resuelto" else None, incident_id),
    )
    label = {"nuevo": "Reabierto", "asignado": "Asignado", "camino": "Marcado en camino", "resuelto": "Resuelto"}[status]
    unit = f" ({incident['unit']})" if incident["unit"] and status != "nuevo" else ""
    add_event(incident_id, f"{label}{unit} por {operator}")
    state = {"nuevo": "reabierto", "asignado": "asignado", "camino": "en camino", "resuelto": "resuelto"}[status]
    audit(operator, f"marcó {incident['code']} como {state}{unit}")

    if status in REPLY_CODE:
        text = "" if incident["ref"] else PLAIN_NOTICE[status].format(code=incident["code"])
        ok = _send_to_origin(incident, REPLY_CODE[status], text, radio)
        add_event(incident_id, "Aviso de estado enviado a la persona" if ok else "No se pudo avisar: radio no conectada")
    return get_incident(incident_id)


def set_unit(incident_id: int, unit: str, operator: str) -> Optional[Dict[str, Any]]:
    incident = get_incident(incident_id)
    if not incident:
        return None
    database.execute("UPDATE incidents SET unit = ? WHERE id = ?", (unit, incident_id))
    add_event(incident_id, f"Unidad asignada: {unit}" if unit else "Unidad desasignada")
    audit(operator, f"cambió la unidad de {incident['code']} a {unit or 'ninguna'}")
    return get_incident(incident_id)


def reply(incident_id: int, text: str, operator: str, radio) -> bool:
    incident = get_incident(incident_id)
    if not incident:
        return False
    ok = _send_to_origin(incident, "M", text, radio)
    if ok:
        add_event(incident_id, f"Respuesta de {operator}: “{text}”")
        audit(operator, f"respondió a {incident['code']}")
    return ok


# --------------------------------------------------------------------------
# Avisos a la comunidad
# --------------------------------------------------------------------------
def send_notice(dest: str, text: str, operator: str, radio) -> bool:
    ok, packet_id = radio.send(protocol.format_notice(text), None if dest == "^all" else dest)
    if not ok:
        return False
    database.execute(
        "INSERT INTO notices (dest, text, operator, status, packet_id, timestamp) VALUES (?, ?, ?, 'transmitido', ?, ?)",
        (dest, text, operator, packet_id, now_ts()),
    )
    target = "toda la malla" if dest == "^all" else node_name(node_num_of(dest))
    audit(operator, f"envió aviso a {target}: “{text}”")
    return True


def handle_routing_ack(request_id: int, failed: bool) -> bool:
    """Confirmación de entrega de la malla para mensajes directos."""
    rows = database.query("SELECT id FROM notices WHERE packet_id = ? AND dest != '^all'", (request_id,))
    if not rows:
        return False
    database.execute("UPDATE notices SET status = ? WHERE id = ?",
                     ("sin confirmación" if failed else "confirmado", rows[0]["id"]))
    return True


# --------------------------------------------------------------------------
# Red
# --------------------------------------------------------------------------
def record_link(a: int, b: int, snr: Optional[float] = None):
    if not a or not b or a == b:
        return
    low, high = sorted((a, b))
    database.execute(
        "INSERT OR REPLACE INTO links (a, b, last_seen, snr) VALUES (?, ?, ?, ?)",
        (low, high, now_ts(), snr),
    )


def record_channel_usage(util: float):
    minute = now_ts() // 60
    database.execute("INSERT OR REPLACE INTO channel_usage (minute, util) VALUES (?, ?)", (minute, util))
    database.execute("DELETE FROM channel_usage WHERE minute < ?", (minute - 24 * 60,))


def get_nodes(my_node_num: int = 0) -> List[Dict[str, Any]]:
    status = {r["node_num"]: r for r in database.query("SELECT * FROM point_status")}
    people = {r["node_num"]: r["n"] for r in database.query(
        "SELECT node_num, COUNT(*) AS n FROM registry GROUP BY node_num")}
    result = []
    for n in database.query("SELECT * FROM nodes ORDER BY last_heard DESC"):
        num = n["node_num"]
        is_self = bool(my_node_num) and num == my_node_num
        role = "central" if is_self else (n["role"] or "otro")
        fixed = n["fixed_lat"] is not None and n["fixed_lon"] is not None
        lat = n["fixed_lat"] if fixed else n["latitude"]
        lon = n["fixed_lon"] if fixed else n["longitude"]
        if lat == 0 and lon == 0:
            lat = lon = None
        online = is_self or bool(n["last_heard"] and now_ts() - n["last_heard"] < OFFLINE_AFTER)
        battery = n["battery_level"]
        ps = status.get(num)
        result.append({
            "node_num": num,
            "node_id": n["node_id"],
            "name": n["label"] or n["long_name"] or n["node_id"],
            "label": n["label"] or "",
            "role": role,
            "is_self": is_self,
            "lat": lat,
            "lon": lon,
            "fixed_lat": n["fixed_lat"],
            "fixed_lon": n["fixed_lon"],
            "coverage_km": n["coverage_km"] or DEFAULT_COVERAGE_KM[role],
            "online": online,
            "low_battery": battery is not None and battery <= LOW_BATTERY,
            "battery": battery,
            "voltage": n["voltage"],
            "snr": n["snr"],
            "hops": n["hops"],
            "hw_model": n["hw_model"],
            "last_heard": n["last_heard"] or None,
            "point": {
                "people": ps["people"] if ps and ps["people"] is not None else people.get(num),
                "wifi": ps["wifi"] if ps else None,
                "needs": ps["needs"] if ps else "",
                "solar": ps["solar"] if ps else "",
            },
        })
    return result


def save_node_config(node_id: str, label: str, role: str, lat: Optional[float], lon: Optional[float],
                     coverage_km: Optional[float]) -> Optional[int]:
    num = node_num_of(node_id)
    if num is None or role not in ROLES:
        return None
    if not database.query("SELECT 1 FROM nodes WHERE node_num = ?", (num,)):
        database.upsert_node(node_num=num, node_id=node_id_of(num), long_name=label or None, heard_at=0)
    database.execute(
        "UPDATE nodes SET label = ?, role = ?, fixed_lat = ?, fixed_lon = ?, coverage_km = ? WHERE node_num = ?",
        (label, role, lat, lon, coverage_km, num),
    )
    return num


# --------------------------------------------------------------------------
# Estado completo para el dashboard
# --------------------------------------------------------------------------
def _meta(key: str) -> Optional[str]:
    rows = database.query("SELECT value FROM meta WHERE key = ?", (key,))
    return rows[0]["value"] if rows else None


def backup_info() -> Dict[str, Any]:
    last = int(_meta("last_export") or 0)
    pending = 0
    for table in ("messages", "incident_events", "audit"):
        pending += database.query(f"SELECT COUNT(*) AS n FROM {table} WHERE timestamp > ?", (last,))[0]["n"]
    return {"last_export": last or None, "pending": pending}


def export_backup() -> Dict[str, Any]:
    tables = ("nodes", "incidents", "incident_events", "messages", "registry", "point_status", "notices", "audit", "units")
    data = {t: database.query(f"SELECT * FROM {t}") for t in tables}
    database.execute("INSERT OR REPLACE INTO meta (key, value) VALUES ('last_export', ?)", (str(now_ts()),))
    return {"format": "alertamesh-backup", "version": 1, "site": SITE_NAME, "created_at": now_ts(), "data": data}


def export_config() -> Dict[str, Any]:
    nodes = database.query(
        "SELECT node_id, label, role, fixed_lat, fixed_lon, coverage_km FROM nodes WHERE role IS NOT NULL AND role != ''")
    return {"format": "alertamesh-config", "version": 1, "nodes": nodes, "units": database.query("SELECT * FROM units")}


def get_state(my_node_num: int = 0) -> Dict[str, Any]:
    ts = now_ts()
    today = ts - 86400
    incidents = database.query(
        "SELECT * FROM incidents WHERE status != 'resuelto' OR resolved_at > ? ORDER BY created_at DESC", (today,))
    events: Dict[int, List[Dict[str, Any]]] = {}
    for e in database.query(
            "SELECT incident_id, timestamp, text FROM incident_events WHERE incident_id IN "
            "(SELECT id FROM incidents WHERE status != 'resuelto' OR resolved_at > ?) ORDER BY id", (today,)):
        events.setdefault(e["incident_id"], []).append({"t": e["timestamp"], "text": e["text"]})
    for i in incidents:
        i["events"] = events.get(i["id"], [])
        i["direct"] = bool(i["direct"])

    resolved = [i for i in incidents if i["status"] == "resuelto" and i["resolved_at"]]
    average = round(sum(i["resolved_at"] - i["created_at"] for i in resolved) / len(resolved) / 60) if resolved else None

    return {
        "now": ts,
        "site": SITE_NAME,
        "nodes": get_nodes(my_node_num),
        "links": database.query("SELECT a, b, snr, last_seen FROM links WHERE last_seen > ?", (ts - LINK_VALID_FOR,)),
        "incidents": incidents,
        "resolved_today": len(resolved),
        "average_minutes": average,
        "units": database.query("SELECT code, label FROM units ORDER BY code"),
        "registry": database.query("SELECT node_num, name, state, timestamp FROM registry ORDER BY timestamp DESC LIMIT 500"),
        "notices": database.query("SELECT * FROM notices ORDER BY id DESC LIMIT 10"),
        "audit": database.query("SELECT timestamp, who, text FROM audit ORDER BY id DESC LIMIT 15"),
        "messages": database.get_recent_messages(100),
        "channel": database.query("SELECT minute, util FROM channel_usage WHERE minute > ? ORDER BY minute", (ts // 60 - 30,)),
        "backup": backup_info(),
    }
