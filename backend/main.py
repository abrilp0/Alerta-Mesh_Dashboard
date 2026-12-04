import os
import json
import asyncio
import logging
import time
import urllib.request
from typing import Any, Dict, List, Set, Optional
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.responses import HTMLResponse, FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import database, operations, protocol, app_download
from .radio_manager import RadioManager

logger = logging.getLogger("alertamesh.main")
logging.basicConfig(level=logging.INFO)

# Rutas base
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FRONTEND_DIR = os.path.join(BASE_DIR, "frontend")
STATIC_DIR = os.path.join(FRONTEND_DIR, "static")
TILES_CACHE_DIR = os.environ.get("ALERTAMESH_TILES_DIR", "/opt/alertamesh/data/tiles")

os.makedirs(os.path.join(TILES_CACHE_DIR, "osm"), exist_ok=True)
os.makedirs(os.path.join(TILES_CACHE_DIR, "sat"), exist_ok=True)
database.init_db()

app = FastAPI(title="Alerta Mesh - Puesto de Mando y Gateway Central")

# Montar estáticos
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
app.include_router(app_download.router)

# Gestor de conexiones WebSocket
class ConnectionManager:
    def __init__(self):
        self.active_connections: Set[WebSocket] = set()

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.add(websocket)
        logger.info(f"Cliente WebSocket conectado ({len(self.active_connections)} activos)")

    def disconnect(self, websocket: WebSocket):
        self.active_connections.discard(websocket)
        logger.info(f"Cliente WebSocket desconectado ({len(self.active_connections)} activos)")

    async def broadcast(self, message: dict):
        if not self.active_connections:
            return
        payload = json.dumps(message)
        dead = []
        for connection in list(self.active_connections):
            try:
                await connection.send_text(payload)
            except Exception:
                dead.append(connection)
        for d in dead:
            self.active_connections.discard(d)

ws_manager = ConnectionManager()

# Callback síncrono del RadioManager que delega al loop de asyncio
loop: Optional[asyncio.AbstractEventLoop] = None

def radio_packet_callback(event: dict):
    if loop and loop.is_running():
        asyncio.run_coroutine_threadsafe(ws_manager.broadcast(event), loop)

radio = RadioManager(on_packet_callback=radio_packet_callback)

@app.on_event("startup")
async def startup_event():
    global loop
    loop = asyncio.get_running_loop()
    radio.start()
    logger.info("Servidor Alerta Mesh iniciado.")

@app.on_event("shutdown")
def shutdown_event():
    radio.stop()
    logger.info("Servidor Alerta Mesh detenido.")

# Modelos Pydantic
class SendMessageRequest(BaseModel):
    text: str
    destination_id: Optional[str] = None # e.g. "^all" o "!eee91234"
    channel_index: Optional[int] = 0

def resolve_target_num(destination_id: Optional[str]) -> int:
    if not destination_id or destination_id in ("*", "^all"):
        return 0xFFFFFFFF
    clean_id = destination_id.lstrip("!")
    try:
        return int(clean_id, 16)
    except Exception:
        try:
            return int(destination_id)
        except Exception:
            return 0xFFFFFFFF

# Endpoints de Detección de Conectividad (Evita que Android/iOS rechacen el Wi-Fi)
@app.get("/generate_204")
@app.get("/gen_204")
async def captive_portal_android():
    return Response(status_code=204)

@app.get("/hotspot-detect.html")
async def captive_portal_apple():
    return Response(content="<HTML><HEAD><TITLE>Success</TITLE></HEAD><BODY>Success</BODY></HTML>", media_type="text/html")

@app.get("/ncsi.txt")
async def captive_portal_windows():
    return Response(content="Microsoft NCSI", media_type="text/plain")

# Rutas API
@app.get("/", response_class=HTMLResponse)
async def serve_dashboard():
    index_path = os.path.join(FRONTEND_DIR, "index.html")
    if os.path.exists(index_path):
        with open(index_path, "r", encoding="utf-8") as f:
            return HTMLResponse(content=f.read())
    return HTMLResponse("<h1>Alerta Mesh Dashboard no encontrado</h1>", status_code=404)

@app.get("/api/status")
async def get_status():
    nodes = database.get_all_nodes()
    online_count = sum(1 for n in nodes if n["is_online"])
    alerts = database.get_active_alerts()
    radio_status = radio.get_status()
    
    return {
        "status": "online",
        "radio": radio_status,
        "nodes_total": len(nodes),
        "nodes_online": online_count,
        "active_alerts": len(alerts),
        "timestamp": int(time.time())
    }

@app.get("/api/nodes")
async def get_nodes():
    return database.get_all_nodes()

@app.get("/api/nodes/{node_num}/path")
async def get_node_path(node_num: int):
    return database.get_node_path(node_num)

@app.get("/api/messages")
async def get_messages(limit: int = 50):
    return database.get_recent_messages(limit)

@app.post("/api/messages")
async def send_message(req: SendMessageRequest):
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="El mensaje no puede estar vacío")
    
    channel_idx = req.channel_index if req.channel_index is not None else 0
    req.text = protocol.fit(req.text)
    ok = radio.send_text(req.text, req.destination_id, channel_index=channel_idx)
    if not ok:
        raise HTTPException(status_code=503, detail="Radio LoRa no conectada o error en transmisión")

    target_num = resolve_target_num(req.destination_id)

    # Guardar en base de datos local como enviado desde la Base Madre
    msg_id = database.save_message(
        from_num=radio.my_node_num or 0,
        to_num=target_num,
        sender_name="Puesto de Mando (Base)",
        text=req.text,
        is_emergency=False
    )

    # Notificar a WebSockets
    await ws_manager.broadcast({
        "type": "message",
        "data": {
            "id": msg_id,
            "from_num": radio.my_node_num,
            "to_num": target_num,
            "from_id": radio.my_node_id,
            "sender_name": "Puesto de Mando (Base)",
            "text": req.text,
            "timestamp": int(time.time()),
            "is_emergency": False,
            "is_local_send": True
        }
    })

    return {"status": "ok", "transmitted_lora": True, "id": msg_id}

@app.get("/api/alerts")
async def get_alerts():
    return database.get_active_alerts()

@app.post("/api/alerts/{alert_id}/ack")
async def acknowledge_alert(alert_id: int):
    database.acknowledge_alert(alert_id)
    await ws_manager.broadcast({
        "type": "alert_ack",
        "data": {"alert_id": alert_id}
    })
    return {"status": "ok"}

# --------------------------------------------------------------------------
# Operación: estado, incidentes, avisos, red y respaldo
# --------------------------------------------------------------------------
class OperatorRequest(BaseModel):
    operator: str = Field("Operador", max_length=60)

class StatusRequest(OperatorRequest):
    status: str

class UnitRequest(OperatorRequest):
    unit: str = Field("", max_length=20)

class ReplyRequest(OperatorRequest):
    text: str = Field(..., min_length=1, max_length=120)

class NoticeRequest(OperatorRequest):
    dest: str = Field("^all", max_length=12)
    text: str = Field(..., min_length=1, max_length=160)

class NodeConfigRequest(OperatorRequest):
    label: str = Field("", max_length=60)
    role: str = "otro"
    lat: Optional[float] = Field(None, ge=-90, le=90)
    lon: Optional[float] = Field(None, ge=-180, le=180)
    coverage_km: Optional[float] = Field(None, gt=0, le=100)

async def notify_changed():
    await ws_manager.broadcast({"type": "changed"})

def require_incident(incident):
    if not incident:
        raise HTTPException(status_code=404, detail="Incidente no encontrado o estado no válido")
    return incident

@app.get("/app", response_class=HTMLResponse)
async def serve_app_page():
    return FileResponse(os.path.join(FRONTEND_DIR, "app.html"), media_type="text/html")

@app.get("/api/state")
def get_state():
    state = operations.get_state(radio.my_node_num)
    state["radio"] = radio.get_status()
    return state

@app.post("/api/incidents/{incident_id}/status")
async def change_status(incident_id: int, req: StatusRequest):
    incident = require_incident(operations.set_status(incident_id, req.status, req.operator, radio))
    await notify_changed()
    return incident

@app.post("/api/incidents/{incident_id}/unit")
async def change_unit(incident_id: int, req: UnitRequest):
    incident = require_incident(operations.set_unit(incident_id, req.unit, req.operator))
    await notify_changed()
    return incident

@app.post("/api/incidents/{incident_id}/reply")
async def reply_incident(incident_id: int, req: ReplyRequest):
    if not operations.reply(incident_id, req.text.strip(), req.operator, radio):
        raise HTTPException(status_code=503, detail="No se pudo enviar: radio no conectada o aviso sin origen")
    await notify_changed()
    return {"status": "ok"}

@app.post("/api/notices")
async def create_notice(req: NoticeRequest):
    if req.dest != "^all" and operations.node_num_of(req.dest) is None:
        raise HTTPException(status_code=400, detail="Destino no válido")
    if not operations.send_notice(req.dest, req.text.strip(), req.operator, radio):
        raise HTTPException(status_code=503, detail="No se pudo enviar: radio no conectada")
    await notify_changed()
    return {"status": "ok"}

@app.post("/api/nodes/{node_id}/config")
async def configure_node(node_id: str, req: NodeConfigRequest):
    if (req.lat is None) != (req.lon is None):
        raise HTTPException(status_code=400, detail="Indique latitud y longitud, o ninguna")
    num = operations.save_node_config(node_id, req.label.strip(), req.role, req.lat, req.lon, req.coverage_km)
    if num is None:
        raise HTTPException(status_code=400, detail="ID de nodo o rol no válido")
    operations.audit(req.operator, f"configuró el nodo {operations.node_name(num)}")
    await notify_changed()
    return {"status": "ok"}

@app.get("/api/backup")
def download_backup():
    return Response(
        content=json.dumps(operations.export_backup(), ensure_ascii=False, indent=1),
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="alertamesh-respaldo-{int(time.time())}.json"'},
    )

@app.get("/api/config")
def download_config():
    return Response(
        content=json.dumps(operations.export_config(), ensure_ascii=False, indent=1),
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="alertamesh-config.json"'},
    )

class ConfigImport(OperatorRequest):
    config: Dict[str, Any]

@app.post("/api/config")
async def import_config(req: ConfigImport):
    cfg = req.config
    if cfg.get("format") != "alertamesh-config":
        raise HTTPException(status_code=400, detail="El archivo no es una configuración de Alerta Mesh")
    imported = 0
    try:
        for n in cfg.get("nodes", []):
            item = NodeConfigRequest(
                label=n.get("label") or "", role=n.get("role") or "otro",
                lat=n.get("fixed_lat"), lon=n.get("fixed_lon"), coverage_km=n.get("coverage_km"))
            if operations.save_node_config(n.get("node_id", ""), item.label, item.role,
                                           item.lat, item.lon, item.coverage_km) is not None:
                imported += 1
        units = [(str(u["code"])[:20], str(u.get("label", ""))[:60]) for u in cfg.get("units", []) if u.get("code")]
    except (ValueError, TypeError, KeyError, AttributeError):
        raise HTTPException(status_code=400, detail="La configuración tiene datos no válidos")
    if units:
        database.execute("DELETE FROM units")
        for unit in units:
            database.execute("INSERT OR REPLACE INTO units (code, label) VALUES (?, ?)", unit)
    operations.audit(req.operator, f"importó configuración ({imported} nodos, {len(units)} unidades)")
    await notify_changed()
    return {"status": "ok", "nodes": imported, "units": len(units)}

# Manejador de teselas de mapa con caché local permanente
# Utiliza ESRI World Street Map y ESRI World Imagery (100% Libres de API Keys, Bloqueos y Marcas de Agua)
async def handle_tile_fetch(layer: str, z: int, x: int, y: int):
    layer_norm = layer.lower()
    is_sat = layer_norm in ("sat", "satellite")
    folder = "sat" if is_sat else "street"

    # Buscar si existe en caché local como .jpg o .png
    tile_jpg = os.path.join(TILES_CACHE_DIR, folder, f"{z}/{x}/{y}.jpg")
    tile_png = os.path.join(TILES_CACHE_DIR, folder, f"{z}/{x}/{y}.png")

    if os.path.exists(tile_jpg):
        return FileResponse(tile_jpg, media_type="image/jpeg")
    if os.path.exists(tile_png):
        return FileResponse(tile_png, media_type="image/png")

    # Si hay conexión a internet, descargar desde ESRI ArcGIS REST de forma no bloqueante
    def _download_tile():
        try:
            os.makedirs(os.path.join(TILES_CACHE_DIR, folder, str(z), str(x)), exist_ok=True)
            if is_sat:
                url = f"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
            else:
                url = f"https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"

            headers = {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
            }
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=1.5) as response:
                if response.status == 200:
                    content = response.read()
                    if len(content) > 500 and not content.startswith(b"<!DOCTYPE"):
                        with open(tile_jpg, "wb") as f:
                            f.write(content)
                        return content
        except Exception:
            return None
        return None

    remote_content = await asyncio.to_thread(_download_tile)
    if remote_content:
        return Response(content=remote_content, media_type="image/jpeg")

    # Fallback Táctico 100% Offline (Cuadrícula militar SVG con coordenadas)
    svg_grid = f"""<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
        <rect width="256" height="256" fill="#0B132B"/>
        <line x1="0" y1="0" x2="256" y2="0" stroke="#1E293B" stroke-width="1"/>
        <line x1="0" y1="0" x2="0" y2="256" stroke="#1E293B" stroke-width="1"/>
        <line x1="128" y1="120" x2="128" y2="136" stroke="#2563EB" stroke-width="1.5" opacity="0.4"/>
        <line x1="120" y1="128" x2="136" y2="128" stroke="#2563EB" stroke-width="1.5" opacity="0.4"/>
        <circle cx="128" cy="128" r="8" fill="none" stroke="#2563EB" stroke-width="0.8" opacity="0.25"/>
        <text x="10" y="24" fill="#334155" font-family="monospace" font-size="10" font-weight="bold">Z{z} X{x} Y{y}</text>
    </svg>"""
    return Response(content=svg_grid, media_type="image/svg+xml")

@app.get("/api/tiles/{z}/{x}/{y}.png")
@app.get("/api/tiles/{z}/{x}/{y}.jpg")
async def get_map_tile_default(z: int, x: int, y: int):
    return await handle_tile_fetch("street", z, x, y)

@app.get("/api/tiles/{layer}/{z}/{x}/{y}.png")
@app.get("/api/tiles/{layer}/{z}/{x}/{y}.jpg")
async def get_map_tile_layer(layer: str, z: int, x: int, y: int):
    return await handle_tile_fetch(layer, z, x, y)

# WebSocket para transmisión en tiempo real
@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await ws_manager.connect(websocket)
    try:
        # Enviar estado inicial completo al cliente
        nodes = database.get_all_nodes()
        messages = database.get_recent_messages(50)
        alerts = database.get_active_alerts()
        
        await websocket.send_text(json.dumps({
            "type": "init",
            "data": {
                "radio": radio.get_status(),
                "nodes": nodes,
                "messages": messages,
                "alerts": alerts,
                "timestamp": int(time.time())
            }
        }))

        # Escuchar comandos entrantes desde el dashboard
        while True:
            data = await websocket.receive_text()
            try:
                cmd = json.loads(data)
                action = cmd.get("action")
                if action == "ping":
                    await websocket.send_text(json.dumps({"type": "pong", "timestamp": int(time.time())}))
                    continue
                elif action == "send_message":
                    text = cmd.get("text", "")
                    dest = cmd.get("to", None)
                    channel_idx = cmd.get("channel_index", 0)
                    if text.strip():
                        text = protocol.fit(text)
                        ok = radio.send_text(text, dest, channel_index=channel_idx)
                        if not ok:
                            await websocket.send_text(json.dumps({
                                "type": "error",
                                "data": {
                                    "message": "Fallo al transmitir: Radio LoRa desconectada o error de interfaz",
                                    "action": "send_message",
                                    "text": text
                                }
                            }))
                            continue

                        target_num = resolve_target_num(dest)
                        msg_id = database.save_message(
                            from_num=radio.my_node_num or 0,
                            to_num=target_num,
                            sender_name="Puesto de Mando (Base)",
                            text=text,
                            is_emergency=False
                        )
                        await ws_manager.broadcast({
                            "type": "message",
                            "data": {
                                "id": msg_id,
                                "from_num": radio.my_node_num,
                                "to_num": target_num,
                                "from_id": radio.my_node_id,
                                "sender_name": "Puesto de Mando (Base)",
                                "text": text,
                                "timestamp": int(time.time()),
                                "is_emergency": False,
                                "is_local_send": True
                            }
                        })
            except Exception as e:
                logger.error(f"Error procesando comando de websocket: {e}")
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception as e:
        logger.error(f"Error en websocket_endpoint: {e}")
        ws_manager.disconnect(websocket)
