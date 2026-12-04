#!/usr/bin/env python3
"""Crea una base de datos de PRUEBA con datos de ejemplo para revisar el dashboard.

Uso (desde la raíz del proyecto):

    python scripts/demo_data.py demo.db
    ALERTAMESH_DB_PATH=demo.db ALERTAMESH_TILES_DIR=data/tiles \
        uvicorn backend.main:app --port 8000

Todo lo que genera es ficticio. Nunca escribe sobre una base que ya exista.
"""
import os
import sys
import time


class FakeRadio:
    """Acepta los envíos sin transmitir nada."""

    def __init__(self):
        self.sent = []

    def send(self, text, destination_id=None, channel_index=0):
        self.sent.append((destination_id, text))
        return True, len(self.sent)


def main():
    if len(sys.argv) != 2:
        sys.exit("Uso: python scripts/demo_data.py <archivo_nuevo.db>")
    path = os.path.abspath(sys.argv[1])
    if os.path.exists(path):
        sys.exit(f"{path} ya existe. Indique un archivo nuevo para no mezclar datos de prueba con reales.")

    # La ruta de la base se fija al importar el backend
    os.environ["ALERTAMESH_DB_PATH"] = path
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    from backend import database, operations

    database.init_db()
    radio = FakeRadio()
    now = int(time.time())
    central = 0x0A000001

    # (num, nombre, rol, lat, lon, batería, hace cuántos segundos se escuchó)
    nodes = [
        (central, "Central Talca (prueba)", "central", -35.4264, -71.6554, 101, 5),
        (0x0A000002, "Repetidor Cerro (prueba)", "repetidor", -35.4900, -71.6900, 78, 40),
        (0x0A000003, "Repetidor Sur (prueba)", "repetidor", -35.5600, -71.7200, 64, 90),
        (0x0A000004, "Escuela Villa Alegre (prueba)", "punto", -35.6700, -71.7430, 86, 30),
        (0x0A000005, "Sede vecinal (prueba)", "punto", -35.6900, -71.7700, 18, 120),
        (0x0A000006, "Posta rural (prueba)", "punto", -35.6350, -71.8300, 55, 5400),
        (0x0A000007, "Bomberos (prueba)", "institucion", -35.6780, -71.7390, 101, 60),
    ]
    for num, name, role, lat, lon, battery, seen in nodes:
        node_id = operations.node_id_of(num)
        database.upsert_node(node_num=num, node_id=node_id, long_name=name, battery_level=battery,
                             snr=6.5, heard_at=now - seen, hops=0 if num == central else 1)
        operations.save_node_config(node_id, name, role, lat, lon, None)

    for a, b in ((central, 0x0A000002), (0x0A000002, 0x0A000003), (0x0A000003, 0x0A000004),
                 (0x0A000004, 0x0A000007)):
        operations.record_link(a, b, 5.0)

    def receive(num, text):
        return operations.handle_incoming_text(num, central, text, central, hops=2, radio=radio)

    receive(0x0A000004, "AM1|P|34|12|Agua, frazadas|Batería y panel")
    receive(0x0A000005, "AM1|P|9|4|Medicamentos|Solo batería")
    receive(0x0A000004, "AM1|H|Ana Prueba|B")
    receive(0x0A000004, "AM1|H|Pedro Prueba|H")
    receive(0x0A000005, "AM1|H|Rosa Prueba|B")

    first = receive(0x0A000004, "AM1|S|d1|ATR|2|-35.6742|-71.7488|Pasaje de ejemplo 12|Vecina de prueba|"
                                "Se cayó un muro y hay dos personas atrapadas|")
    second = receive(0x0A000005, "AM1|S|d2|INU|5|-35.6955|-71.7765|Camino de ejemplo km 3|Vecino de prueba|"
                                 "El estero está entrando a las casas|Bomberos")
    third = receive(0x0A000005, "AM1|S|d3|HER|1|-35.6885|-71.7660|Cancha de ejemplo|Vecino de prueba|"
                                "Persona con una herida en la pierna|")
    operations.set_unit(second["id"], "B-1", "Operador de prueba")
    operations.set_status(second["id"], "asignado", "Operador de prueba", radio)
    operations.set_unit(third["id"], "C-1", "Operador de prueba")
    operations.set_status(third["id"], "camino", "Operador de prueba", radio)

    database.save_message(0x0A000007, central, "Bomberos (prueba)", "Unidad B-1 disponible.")
    for minute in range(30):
        database.execute("INSERT OR REPLACE INTO channel_usage (minute, util) VALUES (?, ?)",
                         (now // 60 - minute, 12 + (minute * 7) % 23))
    operations.send_notice("^all", "Albergue de prueba habilitado. Lleve documentos y abrigo.",
                           "Operador de prueba", radio)

    print(f"Datos de prueba creados en {path} (SOS de ejemplo: {first['code']}, {second['code']}, {third['code']}).")


if __name__ == "__main__":
    main()
