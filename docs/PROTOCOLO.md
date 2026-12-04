# Protocolo AM1

> **Estado: propuesta para una etapa futura.** La app actual no usa este formato: envía texto libre
> (ver [Texto libre](#texto-libre)). La central ya sabe recibir AM1, pero hoy ningún equipo lo emite.

Formato de los mensajes entre los **Puntos de Encuentro** (o la app) y la **central**.
Implementación de referencia: [`backend/protocol.py`](../backend/protocol.py).

## Reglas generales

- Cada mensaje es un **texto Meshtastic normal** (`TEXT_MESSAGE_APP`).
- Empieza con `AM1` y separa los campos con `|`.
- Máximo **200 bytes en UTF-8** (las tildes y la `ñ` ocupan 2 bytes). El emisor debe recortar antes de enviar.
- Un campo no puede contener `|` ni saltos de línea.
- Los campos finales vacíos pueden omitirse.
- Los Puntos deben enviar como **mensaje directo al nodo central**, con `wantAck` activado.

## De un Punto a la central

### SOS

```
AM1|S|ref|tipo|personas|lat|lon|lugar|quién|mensaje|desvío
```

| Campo | Contenido |
|---|---|
| `ref` | Identificador corto creado por quien envía (máx. 16 caracteres), único por Punto durante 24 h |
| `tipo` | `ATR` persona atrapada, `DER` derrumbe, `INU` inundación, `INC` incendio, `HER` persona herida, `OTR` otra |
| `personas` | Número de personas afectadas (0 si no se sabe) |
| `lat`, `lon` | Grados decimales; vacío si no se conoce |
| `lugar` | Referencia escrita |
| `quién` | Nombre de quien pide ayuda |
| `mensaje` | Texto breve |
| `desvío` | Nombre de la institución que no confirmó y obligó a reenviar a la central; vacío en el caso normal |

Ejemplo:

```
AM1|S|k3f9|ATR|2|-35.6742|-71.7488|Pasaje Los Aromos 12|María|Se cayó un muro|
```

Reenviar un SOS con la misma `ref` **no crea un incidente nuevo**; la central vuelve a responder con el mismo código.
Si no llega el acuse, el Punto debe reintentar con la misma `ref`.

### Estado del Punto

```
AM1|P|personas|conectados_wifi|necesidades|energía
```

Ejemplo: `AM1|P|34|12|Agua, frazadas|Batería y panel`

Un nodo que envía cualquier mensaje AM1 y no tiene rol asignado queda registrado como Punto de Encuentro.
Conviene enviarlo cada 5 a 10 minutos: pasado `ALERTAMESH_OFFLINE_AFTER` (900 s por defecto) sin
escuchar un nodo, la central lo marca sin contacto.

### «Estoy aquí»

```
AM1|H|nombre|estado
```

`estado`: `H` herido; cualquier otro valor, bien.

## De la central al Punto

### Respuesta a un SOS

```
AM1|R|ref|estado|código|texto
```

| `estado` | Significado |
|---|---|
| `R` | Recibido (acuse automático) |
| `A` | Unidad asignada |
| `C` | Unidad en camino |
| `F` | Resuelto |
| `M` | Mensaje escrito por el operador (viene en `texto`) |

`código` es el número de seguimiento, por ejemplo `SOS-004`.

### Aviso a la comunidad

```
AVISO: texto
```

Viaja como texto simple para que la app actual lo muestre tal cual. Se envía a un nodo o al canal completo.

## Texto libre

Un mensaje sin el prefijo `AM1` que contenga `sos`, `emergencia`, `auxilio`, `ayuda` o `peligro`
también abre un incidente («Mensaje de auxilio»). Se usa la posición del nodo, y la central contesta
`Recibido en la central. Código SOS-004.` Los mensajes de nodos
con rol *institución* no abren incidentes. Las respuestas a estos avisos viajan como texto simple.

## Limitaciones

- No hay autenticación de mensajes más allá del cifrado del canal o de la clave pública de Meshtastic.
- La central abre un incidente aunque el SOS llegue por el canal común y no como mensaje directo.
- Los enlaces entre nodos que no sean vecinos de la central solo se conocen si esos nodos tienen
  activado el módulo *Neighbor Info* de Meshtastic.
