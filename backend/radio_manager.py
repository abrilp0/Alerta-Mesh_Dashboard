import threading
import time
import os
import sys
import logging
from typing import Callable, Optional, Dict, Any, Tuple

from . import protocol

logger = logging.getLogger("alertamesh.radio")
logging.basicConfig(level=logging.INFO)

class RadioManager:
    def __init__(self, port: Optional[str] = None, on_packet_callback: Optional[Callable[[Dict[str, Any]], None]] = None):
        self.port = port or os.environ.get("ALERTAMESH_SERIAL_PORT", "/dev/ttyACM0")
        self.on_packet_callback = on_packet_callback
        self.interface = None
        self.running = False
        self.thread: Optional[threading.Thread] = None
        self.is_connected = False
        self.my_node_num = 0
        self.my_node_id = ""
        self._seen_packets: Dict[Any, float] = {}
        self._last_channel_sample = 0.0

    def start(self):
        self.running = True
        self.thread = threading.Thread(target=self._connection_loop, daemon=True)
        self.thread.start()

    def stop(self):
        self.running = False
        if self.interface:
            try:
                self.interface.close()
            except Exception:
                pass
            self.interface = None
        self.is_connected = False

    def _connection_loop(self):
        while self.running:
            if not self.is_connected:
                was_connected = self.is_connected
                try:
                    self._connect_radio()
                except Exception as e:
                    logger.warning(f"Error conectando a radio en {self.port}: {e}. Reintentando en 5s...")
                    self.is_connected = False
                    if self.interface:
                        try:
                            self.interface.close()
                        except Exception:
                            pass
                        self.interface = None
                    if was_connected and self.on_packet_callback:
                        try:
                            self.on_packet_callback({
                                "type": "radio_status",
                                "data": self.get_status()
                            })
                        except Exception:
                            pass
            else:
                try:
                    self._sample_channel_usage()
                except Exception as e:
                    logger.debug(f"No se pudo leer el uso del canal: {e}")
            time.sleep(5)

    def _sample_channel_usage(self):
        if time.time() - self._last_channel_sample < 60 or not self.interface:
            return
        me = (getattr(self.interface, "nodesByNum", None) or {}).get(self.my_node_num, {})
        util = me.get("deviceMetrics", {}).get("channelUtilization")
        if util is None:
            return
        from . import operations
        self._last_channel_sample = time.time()
        operations.record_channel_usage(float(util))
        self._emit({"type": "changed"})

    def _emit(self, event: Dict[str, Any]):
        if self.on_packet_callback:
            try:
                self.on_packet_callback(event)
            except Exception as e:
                logger.debug(f"Aviso al notificar evento: {e}")

    def _on_connection_lost(self, interface=None):
        if interface is not None and interface is not self.interface:
            return
        logger.warning("Se perdió la conexión con la radio.")
        self.is_connected = False
        self._emit({"type": "radio_status", "data": self.get_status()})

    def _is_duplicate(self, from_num: int, packet_id: Any) -> bool:
        if not packet_id:
            return False
        now = time.time()
        if len(self._seen_packets) > 500:
            self._seen_packets = {k: t for k, t in self._seen_packets.items() if now - t < 600}
        key = (from_num, packet_id)
        if now - self._seen_packets.get(key, 0) < 600:
            return True
        self._seen_packets[key] = now
        return False

    def _connect_radio(self):
        if not os.path.exists(self.port):
            # Buscar alternativas si /dev/ttyACM0 no está
            candidates = ["/dev/ttyACM0", "/dev/ttyACM1", "/dev/ttyUSB0", "/dev/ttyUSB1"]
            found = None
            for c in candidates:
                if os.path.exists(c):
                    found = c
                    break
            if found:
                logger.info(f"Puerto {self.port} no encontrado, usando {found}")
                self.port = found
            else:
                logger.debug(f"Ningún puerto serie LoRa encontrado ({candidates}).")
                return

        logger.info(f"Conectando a interfaz Meshtastic Serial en {self.port}...")
        try:
            import meshtastic
            import meshtastic.serial_interface
            from pubsub import pub

            # Desconectar si había algo previo
            if self.interface:
                try:
                    self.interface.close()
                except Exception:
                    pass

            self.interface = meshtastic.serial_interface.SerialInterface(devPath=self.port)
            self.is_connected = True
            
            # Obtener datos del nodo local
            if hasattr(self.interface, "myInfo") and self.interface.myInfo:
                self.my_node_num = getattr(self.interface.myInfo, "my_node_num", 0)
                self.my_node_id = f"!{self.my_node_num:08x}"
                logger.info(f"Radio Madre conectada exitosamente: ID={self.my_node_id} (Num={self.my_node_num})")

            # Suscribir a eventos
            try:
                pub.subscribe(self._on_meshtastic_receive, "meshtastic.receive")
                pub.subscribe(self._on_connection_lost, "meshtastic.connection.lost")
                logger.info("Suscrito a eventos meshtastic.receive")
            except Exception as e:
                logger.debug(f"Aviso al suscribir evento: {e}")

            # Notificar estado de radio en vivo
            if self.on_packet_callback:
                try:
                    self.on_packet_callback({
                        "type": "radio_status",
                        "data": self.get_status()
                    })
                except Exception:
                    pass

            # Publicar nodos existentes que la radio ya conoce
            if hasattr(self.interface, "nodes") and self.interface.nodes:
                for n_num, n_data in list(self.interface.nodes.items()):
                    try:
                        self._handle_node_dict(n_num, n_data)
                    except Exception as ex:
                        logger.debug(f"Error parseando nodo inicial {n_num}: {ex}")

        except Exception as e:
            if self.interface:
                try:
                    self.interface.close()
                except Exception:
                    pass
            self.is_connected = False
            self.interface = None
            raise e

    def _on_meshtastic_receive(self, packet, interface):
        try:
            self._process_packet(packet)
        except Exception as e:
            logger.error(f"Error procesando paquete entrante: {e}", exc_info=True)

    def _process_packet(self, packet: Dict[str, Any]):
        from . import database, operations

        from_raw = packet.get("from", 0)
        try:
            from_num = int(from_raw)
        except Exception:
            from_num = 0

        to_raw = packet.get("to", 0xFFFFFFFF)
        try:
            to_num = int(to_raw)
        except Exception:
            to_num = 0xFFFFFFFF

        from_id = packet.get("fromId", f"!{from_num:08x}" if from_num else "!desconocido")
        packet_id = packet.get("id", None)
        rx_snr = packet.get("rxSnr")
        rx_rssi = packet.get("rxRssi")
        hop_limit = packet.get("hopLimit", 3)
        hop_start = packet.get("hopStart")
        hops = max(0, hop_start - packet.get("hopLimit", 0)) if hop_start else None

        if self._is_duplicate(from_num, packet_id):
            return
        # Un paquete sin saltos confirma enlace de radio directo con esta central
        if hops == 0 and self.my_node_num and from_num != self.my_node_num and rx_snr is not None:
            operations.record_link(self.my_node_num, from_num, rx_snr)

        decoded = packet.get("decoded", {})
        portnum = decoded.get("portnum")
        
        if not decoded and "encrypted" in packet:
            logger.warning(f"⚠️ Paquete recibido de [{from_id}], pero no se pudo descifrar (verifique canal y clave AES-256).")

        # 1. Telemetría y nodo
        node_name = from_id
        by_num = getattr(self.interface, "nodesByNum", None) or {}
        if from_num in by_num:
            user = by_num[from_num].get("user", {})
            node_name = user.get("longName") or user.get("shortName") or from_id

        # 2. Mensajes de texto
        if portnum == "TEXT_MESSAGE_APP" or portnum == 1:
            text = decoded.get("text")
            if not text and "payload" in decoded:
                raw_payload = decoded.get("payload")
                if isinstance(raw_payload, bytes):
                    text = raw_payload.decode("utf-8", errors="replace")
                elif isinstance(raw_payload, str):
                    text = raw_payload
            text = text or ""
            parsed = protocol.parse(text)
            is_sos = parsed["kind"] == "sos" if parsed else protocol.is_free_text_sos(text)
            
            logger.info(f"💬 Mensaje de [{node_name}]: {text}")
            msg_id = database.save_message(
                from_num=from_num,
                to_num=to_num,
                sender_name=node_name,
                text=text,
                packet_id=packet_id,
                is_emergency=is_sos,
                hop_limit=hop_limit,
                rx_snr=rx_snr,
                rx_rssi=rx_rssi
            )

            if from_num and from_num != self.my_node_num:
                database.upsert_node(node_num=from_num, node_id=from_id, snr=rx_snr, rssi=rx_rssi, hops=hops)
            incident = operations.handle_incoming_text(
                from_num, to_num, text, self.my_node_num, hops=hops, radio=self)
            if incident:
                self._emit({"type": "sos", "data": {"id": incident["id"], "code": incident["code"]}})

            # Notificar al callback
            if self.on_packet_callback:
                self.on_packet_callback({
                    "type": "message",
                    "data": {
                        "id": msg_id,
                        "from_num": from_num,
                        "to_num": to_num,
                        "from_id": from_id,
                        "sender_name": node_name,
                        "text": text,
                        "timestamp": int(time.time()),
                        "is_emergency": is_sos,
                        "rx_snr": rx_snr,
                        "rx_rssi": rx_rssi
                    }
                })

        # Confirmaciones de entrega y vecindad entre nodos
        elif portnum == "ROUTING_APP" or portnum == 5:
            request_id = decoded.get("requestId")
            reason = decoded.get("routing", {}).get("errorReason", "NONE")
            if request_id and operations.handle_routing_ack(request_id, reason not in ("NONE", 0)):
                self._emit({"type": "changed"})

        elif portnum == "NEIGHBORINFO_APP" or portnum == 71:
            info = decoded.get("neighborinfo", {})
            for neighbor in info.get("neighbors", []):
                operations.record_link(from_num, neighbor.get("nodeId", 0), neighbor.get("snr"))
            self._emit({"type": "changed"})

        # 3. Posición GPS
        elif portnum == "POSITION_APP" or portnum == 3 or portnum == 256: # 256 es PRIVATE_APP anti-fuzzing
            pos = decoded.get("position", {})
            lat = pos.get("latitude")
            lon = pos.get("longitude")
            alt = pos.get("altitude")

            if lat is not None and lon is not None:
                logger.info(f"📍 Posición GPS de [{node_name}]: Lat={lat:.6f}, Lon={lon:.6f}, Alt={alt}m")
                database.upsert_node(
                    node_num=from_num,
                    node_id=from_id,
                    long_name=node_name,
                    latitude=lat,
                    longitude=lon,
                    altitude=alt,
                    snr=rx_snr,
                    rssi=rx_rssi,
                    hops=hops
                )

                if self.on_packet_callback:
                    self.on_packet_callback({
                        "type": "node_update",
                        "data": {
                            "node_num": from_num,
                            "node_id": from_id,
                            "long_name": node_name,
                            "latitude": lat,
                            "longitude": lon,
                            "altitude": alt,
                            "snr": rx_snr,
                            "rssi": rx_rssi,
                            "last_heard": int(time.time()),
                            "is_online": True
                        }
                    })

        # 4. Telemetría (Batería, voltaje)
        elif portnum == "TELEMETRY_APP" or portnum == 67:
            telemetry = decoded.get("telemetry", {})
            device_metrics = telemetry.get("deviceMetrics", {})
            battery = device_metrics.get("batteryLevel")
            voltage = device_metrics.get("voltage")

            if battery is not None or voltage is not None:
                logger.info(f"🔋 Telemetría de [{node_name}]: Bat={battery}%, Volt={voltage}V")
                database.upsert_node(
                    node_num=from_num,
                    node_id=from_id,
                    long_name=node_name,
                    battery_level=battery,
                    voltage=voltage,
                    snr=rx_snr,
                    rssi=rx_rssi,
                    hops=hops
                )

                if self.on_packet_callback:
                    self.on_packet_callback({
                        "type": "node_update",
                        "data": {
                            "node_num": from_num,
                            "node_id": from_id,
                            "long_name": node_name,
                            "battery_level": battery,
                            "voltage": voltage,
                            "snr": rx_snr,
                            "rssi": rx_rssi,
                            "last_heard": int(time.time()),
                            "is_online": True
                        }
                    })

        # 5. Información del nodo (NodeInfo)
        elif portnum == "NODEINFO_APP" or portnum == 4:
            user = decoded.get("user", {})
            long_name = user.get("longName")
            short_name = user.get("shortName")
            hw_model = user.get("hwModel")

            logger.info(f"👤 NodeInfo de [{from_id}]: {long_name} ({short_name}) [{hw_model}]")
            database.upsert_node(
                node_num=from_num,
                node_id=from_id,
                long_name=long_name,
                short_name=short_name,
                hw_model=str(hw_model) if hw_model else None,
                snr=rx_snr,
                rssi=rx_rssi,
                hops=hops
            )

            if self.on_packet_callback:
                self.on_packet_callback({
                    "type": "node_update",
                    "data": {
                        "node_num": from_num,
                        "node_id": from_id,
                        "long_name": long_name,
                        "short_name": short_name,
                        "hw_model": str(hw_model) if hw_model else None,
                        "last_heard": int(time.time()),
                        "is_online": True
                    }
                })

    def _handle_node_dict(self, n_key: Any, n_data: Dict[str, Any]):
        from . import database
        user = n_data.get("user", {})
        pos = n_data.get("position", {})
        metrics = n_data.get("deviceMetrics", {})
        
        # Extraer num entero de forma robusta
        num_raw = n_data.get("num")
        if num_raw is None:
            if isinstance(n_key, int):
                num_raw = n_key
            elif isinstance(n_key, str) and n_key.startswith("!"):
                try:
                    num_raw = int(n_key[1:], 16)
                except Exception:
                    num_raw = 0
            else:
                try:
                    num_raw = int(n_key)
                except Exception:
                    num_raw = 0
        
        try:
            node_num = int(num_raw)
        except Exception:
            node_num = 0

        if not node_num:
            return
        node_id = user.get("id") or (f"!{node_num:08x}" if node_num else str(n_key))
        long_name = user.get("longName")
        short_name = user.get("shortName")
        hw_model = user.get("hwModel")
        
        lat = pos.get("latitude")
        lon = pos.get("longitude")
        alt = pos.get("altitude")

        battery = metrics.get("batteryLevel")
        voltage = metrics.get("voltage")
        snr = n_data.get("snr")

        database.upsert_node(
            node_num=node_num,
            node_id=node_id,
            long_name=long_name,
            short_name=short_name,
            hw_model=str(hw_model) if hw_model else None,
            latitude=lat,
            longitude=lon,
            altitude=alt,
            battery_level=battery,
            voltage=voltage,
            snr=snr,
            heard_at=n_data.get("lastHeard") or 0,
            hops=n_data.get("hopsAway")
        )

    def send(self, text: str, destination_id: Optional[str] = None, channel_index: int = 0) -> Tuple[bool, Optional[int]]:
        """Transmite un texto. Devuelve (ok, id de paquete) para seguir la confirmación."""
        if not self.is_connected or not self.interface:
            logger.warning("No se puede enviar mensaje: Radio no conectada.")
            return False, None

        try:
            dest = destination_id if (destination_id and destination_id != "*") else "^all"
            want_ack = True if dest != "^all" else False
            logger.info(f"🚀 Transmitiendo mensaje LoRa a '{dest}' (canal {channel_index}): {text}")
            sent = self.interface.sendText(text, destinationId=dest, wantAck=want_ack, channelIndex=channel_index)
            return True, getattr(sent, "id", None)
        except Exception as e:
            logger.error(f"Error enviando mensaje LoRa: {e}", exc_info=True)
            return False, None

    def send_text(self, text: str, destination_id: Optional[str] = None, channel_index: int = 0) -> bool:
        return self.send(text, destination_id, channel_index)[0]

    def get_status(self) -> Dict[str, Any]:
        return {
            "is_connected": self.is_connected,
            "port": self.port,
            "my_node_num": self.my_node_num,
            "my_node_id": self.my_node_id,
        }
