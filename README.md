# Alerta Mesh — Puesto de Mando y Gateway Central (C2)

> **Estado: versión de demostración.** Este dashboard todavía no está conectado al sistema real:
> falta hacer el cambio en el equipo que opera hoy. Se conectará cuando el sistema nuevo esté operativo.
> Demostración con datos ficticios: https://alertamesh-demo.vercel.app

Centro de Comando y Control (C2) táctico y Gateway Central autónomo para **Alerta Mesh**. Diseñado para desplegarse en una **Raspberry Pi 4 Model B** en terreno sin conexión a Internet, integrando radiofrecuencia LoRa (WisBlock RAK4630) vía USB, punto de acceso Wi-Fi autónomo, backend asíncrono en FastAPI/WebSockets, almacenamiento local en SQLite y dashboard táctico 100% offline.

---

## 🛠️ Arquitectura del Sistema

```
                      ┌──────────────────────────────────────┐
                      │    Red LoRa Malla (915 MHz ISM)      │
                      │   Rescatistas / Nodos en Terreno     │
                      └──────────────────┬───────────────────┘
                                         │ (RF LoRa)
                      ┌──────────────────▼───────────────────┐
                      │    WisBlock RAK4630 (Nodo Madre)     │
                      └──────────────────┬───────────────────┘
                                         │ (Serial /dev/ttyACM0)
┌────────────────────────────────────────▼────────────────────────────────────────┐
│                      Raspberry Pi 4 Model B (Base Central)                      │
│                                                                                 │
│   ┌──────────────────────────┐             ┌────────────────────────────────┐   │
│   │     Backend FastAPI      │◄───────────►│       Base de Datos WAL        │   │
│   │  WebSockets + REST API   │             │       SQLite (alertamesh.db)   │   │
│   └─────────────┬────────────┘             └────────────────────────────────┘   │
│                 │                                                               │
│   ┌─────────────▼────────────┐             ┌────────────────────────────────┐   │
│   │    Hotspot Wi-Fi AP      │             │    Servidor de Mapas Offline   │   │
│   │  AlertaMesh-BaseCentral  │             │   ESRI Street/Sat (3.200 tiles)│   │
│   │       192.168.4.1        │             │      /data/tiles/ local        │   │
│   └─────────────┬────────────┘             └────────────────────────────────┘   │
└─────────────────┼───────────────────────────────────────────────────────────────┘
                  │ (Wi-Fi 802.11 b/g/n / HTTP Port 80 & 8000)
┌─────────────────▼───────────────────────────────────────────────────────────────┐
│     Navegadores de Operadores (Laptops, Tablets, Smartphones en Terreno)        │
│          Dashboard Táctico C2 (Leaflet, Audio Web Synthesizer, Chat LoRa)       │
└─────────────────────────────────────────────────────────────────────────────────┘
```

---

## 🚀 Características Principales

- **100% Offline (Cero Dependencias Externas):** Todas las librerías (Leaflet.js), estilos, fuentes y teselas cartográficas se sirven localmente desde la Raspberry Pi.
- **Cartografía Táctica Multi-Capa:**
  - 🌑 **Táctico Nocturno:** Modo de alto contraste militar (inversión de calles).
  - 🛰️ **Satelital:** Cobertura de alta resolución ESRI World Imagery.
  - 🗺️ **Calles / Relieve:** Visualización diurna detallada.
  - Más de 3.200 teselas precargadas (Zoom 6 a 16) para la Región del Maule / Chile Central.
- **Monitoreo de Flota en Tiempo Real:** Seguimiento GPS, nivel de batería exacto en porcentaje y voltios, calidad de enlace LoRa SNR (dB), saltos (hops) y tiempo transcurrido desde el último contacto.
- **Consola de Comunicaciones LoRa:** Mensajería bidireccional a toda la malla (Broadcast Canal 0 AES-256) o comunicación privada con nodos individuales, incluyendo atajos SITREP preconfigurados.
- **Sistema Acústico y Visual SOS:** Detección de paquetes de auxilio con alerta en pantalla parpadeante y sirena sintetizada mediante Web Audio API local.
- **Diseño Responsivo (Mobile & Desktop):** Optimizado para pantallas táctiles (botones de 44px, barra de navegación inferior, vibración háptica `navigator.vibrate`) y monitores grandes de sala de operaciones.

---

## 📁 Estructura del Repositorio

```
.
├── backend/
│   ├── database.py           # Gestor SQLite WAL con soporte concurrente multi-hilo
│   ├── main.py               # Servidor FastAPI, endpoints REST, WebSockets y servidor de tiles
│   ├── radio_manager.py      # Controlador de radio serie Meshtastic para WisBlock RAK4630
│   └── requirements.txt      # Dependencias Python (FastAPI, uvicorn, meshtastic, etc.)
├── data/
│   └── tiles/                # Caché permanente de teselas cartográficas offline (Street/Sat)
├── frontend/
│   ├── index.html            # Dashboard C2 Alerta Mesh
│   └── static/
│       ├── css/              # Estilos tácticos (app.css) y Leaflet local
│       ├── js/               # Lógica C2, WebSockets, mapas y audio (app.js)
│       └── images/           # Logo oficial y recursos gráficos
├── scripts/
│   ├── install.sh            # Script de instalación y despliegue automatizado en Raspberry Pi
│   ├── precache_map.py       # Descarga y pre-caché multihilo de teselas cartográficas
│   └── setup_hotspot.sh      # Configuración del Hotspot Wi-Fi autónomo mediante NetworkManager
└── service/
    └── alertamesh.service    # Unidad Systemd para auto-arranque y auto-recuperación 24/7
```

---

## ⚙️ Despliegue en Raspberry Pi

### 1. Requisitos Previos
- Raspberry Pi 4 Model B con Raspberry Pi OS / Debian aarch64.
- Antena WisBlock RAK4630 conectada vía USB (`/dev/ttyACM0`).
- Python 3.10+ y NetworkManager.

### 2. Instalación Automática
```bash
sudo bash scripts/install.sh
sudo bash scripts/setup_hotspot.sh
```

### 3. Configuración del Servicio Systemd
```bash
sudo cp service/alertamesh.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable alertamesh.service
sudo systemctl start alertamesh.service
```

### 4. Acceso al Puesto de Mando
- **Vía Punto de Acceso Wi-Fi:**
  - **SSID:** `AlertaMesh-BaseCentral`
  - **Clave:** `AlertaMesh2026`
  - **URL:** `http://192.168.4.1` o `http://192.168.4.1:8000`
- **Vía Red Local Ethernet:** `http://<IP_RASPBERRY>:8000` o `http://alertamesh.local:8000`

---

## 🚨 Operación de emergencias

- **Operación:** cola de SOS, mapa con cobertura estimada y enlaces confirmados, asignación de unidad, estados y respuesta a quien pidió ayuda.
- **Puntos y red:** Puntos de Encuentro, búsqueda de personas, infraestructura, uso del canal, avisos a la comunidad, respaldo y configuración.
- **Radio:** mensajes de texto libres en la malla.
- **`/app`:** página pública para descargar la app Android desde la central, sin internet.

### Cómo funciona hoy con la app

La app Android se conecta por Bluetooth a un nodo Meshtastic (WisBlock RAK4630) y envía texto normal.
Un mensaje con «SOS», «ayuda», «auxilio», «emergencia» o «peligro» abre un aviso en la central, que
responde con un acuse y un código. Los avisos y respuestas de la central también viajan como texto simple.

Las mejoras planteadas para más adelante (estaciones en los Puntos de Encuentro, formato AM1 y trabajo
multicanal) están en [docs/MEJORAS_FUTURAS.md](docs/MEJORAS_FUTURAS.md).

### Variables de entorno

| Variable | Valor por defecto | Uso |
|---|---|---|
| `ALERTAMESH_SITE_NAME` | `Central de emergencia` | Nombre que muestra el dashboard |
| `ALERTAMESH_CODE_PREFIX` | `SOS` | Prefijo del código de cada aviso |
| `ALERTAMESH_OFFLINE_AFTER` | `900` | Segundos sin escuchar un nodo para marcarlo sin contacto |
| `ALERTAMESH_LINK_VALID_FOR` | `7200` | Segundos que un enlace se considera confirmado |
| `ALERTAMESH_APP_DIR` | `<carpeta de la base>/app` | Carpeta con el `.apk`, un `.zip` opcional y `version.txt` opcional |

El APK no se versiona en git: cópielo en `data/app/` antes de instalar.

### Probar sin radio, con datos ficticios

```bash
python scripts/demo_data.py demo.db
ALERTAMESH_DB_PATH=demo.db ALERTAMESH_TILES_DIR=data/tiles ALERTAMESH_APP_DIR=data/app     uvicorn backend.main:app --port 8000
```

### Antes de usarlo en terreno

- El dashboard **no tiene inicio de sesión**: cualquiera conectado a la red de la central puede operarlo.
- No existe todavía la sincronización con un servidor externo; el respaldo es una descarga manual.
- La cobertura dibujada es una estimación y debe validarse con pruebas de enlace.
