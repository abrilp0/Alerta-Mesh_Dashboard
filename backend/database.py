import sqlite3
import time
import os
from typing import List, Dict, Any, Optional

DB_PATH = os.environ.get("ALERTAMESH_DB_PATH", "/opt/alertamesh/data/alertamesh.db")

def get_connection(db_path: str = DB_PATH):
    conn = sqlite3.connect(db_path, timeout=30.0, check_same_thread=False)
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA busy_timeout=10000;")
    conn.row_factory = sqlite3.Row
    return conn

def init_db(db_path: str = DB_PATH):
    os.makedirs(os.path.dirname(db_path), exist_ok=True)
    conn = get_connection(db_path)
    c = conn.cursor()
    
    # 1. Nodos de la malla
    c.execute("""
    CREATE TABLE IF NOT EXISTS nodes (
        node_num INTEGER PRIMARY KEY,
        node_id TEXT UNIQUE,
        long_name TEXT,
        short_name TEXT,
        hw_model TEXT,
        latitude REAL,
        longitude REAL,
        altitude INTEGER,
        battery_level INTEGER,
        voltage REAL,
        snr REAL,
        rssi INTEGER,
        last_heard INTEGER,
        is_online BOOLEAN DEFAULT 1
    )
    """)

    # 2. Historial de mensajes
    c.execute("""
    CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        packet_id INTEGER,
        from_num INTEGER,
        to_num INTEGER,
        sender_name TEXT,
        text TEXT,
        timestamp INTEGER,
        is_emergency BOOLEAN DEFAULT 0,
        hop_limit INTEGER DEFAULT 3,
        rx_snr REAL,
        rx_rssi INTEGER
    )
    """)

    # 3. Alertas de Emergencia (SOS / Batería crítica)
    c.execute("""
    CREATE TABLE IF NOT EXISTS alerts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        node_num INTEGER,
        sender_name TEXT,
        alert_type TEXT,
        message TEXT,
        latitude REAL,
        longitude REAL,
        timestamp INTEGER,
        acknowledged BOOLEAN DEFAULT 0
    )
    """)

    # 4. Historial de rutas / posiciones
    c.execute("""
    CREATE TABLE IF NOT EXISTS position_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        node_num INTEGER,
        latitude REAL,
        longitude REAL,
        altitude INTEGER,
        timestamp INTEGER
    )
    """)

    conn.commit()
    conn.close()

def upsert_node(
    node_num: int,
    node_id: str,
    long_name: Optional[str] = None,
    short_name: Optional[str] = None,
    hw_model: Optional[str] = None,
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
    altitude: Optional[int] = None,
    battery_level: Optional[int] = None,
    voltage: Optional[float] = None,
    snr: Optional[float] = None,
    rssi: Optional[int] = None,
    db_path: str = DB_PATH
):
    conn = get_connection(db_path)
    c = conn.cursor()
    now = int(time.time())

    try:
        c.execute("SELECT * FROM nodes WHERE node_num = ?", (node_num,))
        existing = c.fetchone()

        if existing:
            new_long = long_name if (long_name and long_name.strip()) else existing["long_name"]
            new_short = short_name if (short_name and short_name.strip()) else existing["short_name"]
            new_hw = hw_model if hw_model else existing["hw_model"]
            new_lat = latitude if latitude is not None else existing["latitude"]
            new_lon = longitude if longitude is not None else existing["longitude"]
            new_alt = altitude if altitude is not None else existing["altitude"]
            new_bat = battery_level if battery_level is not None else existing["battery_level"]
            new_volt = voltage if voltage is not None else existing["voltage"]
            new_snr = snr if snr is not None else existing["snr"]
            new_rssi = rssi if rssi is not None else existing["rssi"]

            c.execute("""
            UPDATE nodes SET
                long_name = ?, short_name = ?, hw_model = ?,
                latitude = ?, longitude = ?, altitude = ?,
                battery_level = ?, voltage = ?, snr = ?, rssi = ?,
                last_heard = ?, is_online = 1
            WHERE node_num = ?
            """, (new_long, new_short, new_hw, new_lat, new_lon, new_alt, new_bat, new_volt, new_snr, new_rssi, now, node_num))
        else:
            c.execute("""
            INSERT INTO nodes (
                node_num, node_id, long_name, short_name, hw_model,
                latitude, longitude, altitude, battery_level, voltage,
                snr, rssi, last_heard, is_online
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
            """, (node_num, node_id, long_name or f"Nodo {node_id}", short_name or node_id[-4:], hw_model or "WisBlock",
                  latitude, longitude, altitude, battery_level, voltage, snr, rssi, now))

        # Guardar en histórico de ruta si viene posición válida
        if latitude is not None and longitude is not None and latitude != 0 and longitude != 0:
            c.execute("""
            INSERT INTO position_history (node_num, latitude, longitude, altitude, timestamp)
            VALUES (?, ?, ?, ?, ?)
            """, (node_num, latitude, longitude, altitude, now))

        conn.commit()
    finally:
        conn.close()

def save_message(
    from_num: int,
    to_num: int,
    sender_name: str,
    text: str,
    packet_id: Optional[int] = None,
    is_emergency: bool = False,
    hop_limit: int = 3,
    rx_snr: Optional[float] = None,
    rx_rssi: Optional[int] = None,
    db_path: str = DB_PATH
) -> int:
    conn = get_connection(db_path)
    c = conn.cursor()
    now = int(time.time())

    try:
        c.execute("""
        INSERT INTO messages (
            packet_id, from_num, to_num, sender_name, text, timestamp,
            is_emergency, hop_limit, rx_snr, rx_rssi
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (packet_id, from_num, to_num, sender_name, text, now, 1 if is_emergency else 0, hop_limit, rx_snr, rx_rssi))
        
        msg_id = c.lastrowid

        # Si es mensaje de emergencia / SOS, registrar alerta
        if is_emergency or "sos" in text.lower() or "auxilio" in text.lower() or "emergencia" in text.lower():
            c.execute("SELECT latitude, longitude FROM nodes WHERE node_num = ?", (from_num,))
            node_row = c.fetchone()
            lat = node_row["latitude"] if node_row else None
            lon = node_row["longitude"] if node_row else None
            
            c.execute("""
            INSERT INTO alerts (node_num, sender_name, alert_type, message, latitude, longitude, timestamp)
            VALUES (?, ?, 'SOS', ?, ?, ?, ?)
            """, (from_num, sender_name, text, lat, lon, now))

        conn.commit()
        return msg_id
    finally:
        conn.close()

def get_all_nodes(db_path: str = DB_PATH) -> List[Dict[str, Any]]:
    conn = get_connection(db_path)
    c = conn.cursor()
    now = int(time.time())
    
    try:
        c.execute("SELECT * FROM nodes ORDER BY last_heard DESC")
        rows = c.fetchall()
        result = []
        for r in rows:
            d = dict(r)
            d["is_online"] = bool(now - (d["last_heard"] or 0) < 900)
            result.append(d)
        return result
    finally:
        conn.close()

def get_recent_messages(limit: int = 50, db_path: str = DB_PATH) -> List[Dict[str, Any]]:
    conn = get_connection(db_path)
    c = conn.cursor()
    try:
        c.execute("SELECT * FROM messages ORDER BY id DESC LIMIT ?", (limit,))
        rows = c.fetchall()
        return [dict(r) for r in reversed(rows)]
    finally:
        conn.close()

def get_node_path(node_num: int, limit: int = 100, db_path: str = DB_PATH) -> List[Dict[str, Any]]:
    conn = get_connection(db_path)
    c = conn.cursor()
    try:
        c.execute("""
        SELECT latitude, longitude, altitude, timestamp 
        FROM position_history 
        WHERE node_num = ? 
        ORDER BY timestamp ASC 
        LIMIT ?
        """, (node_num, limit))
        rows = c.fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()

def get_active_alerts(db_path: str = DB_PATH) -> List[Dict[str, Any]]:
    conn = get_connection(db_path)
    c = conn.cursor()
    try:
        c.execute("SELECT * FROM alerts WHERE acknowledged = 0 ORDER BY timestamp DESC")
        rows = c.fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()

def acknowledge_alert(alert_id: int, db_path: str = DB_PATH) -> bool:
    conn = get_connection(db_path)
    c = conn.cursor()
    try:
        c.execute("UPDATE alerts SET acknowledged = 1 WHERE id = ?", (alert_id,))
        conn.commit()
        return True
    finally:
        conn.close()
