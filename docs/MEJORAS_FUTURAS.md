# Mejoras planteadas a futuro

Estado a diciembre de 2026: el sistema funciona como se pensó en un principio. Cada usuario conecta la
app por Bluetooth a un nodo Meshtastic (WisBlock RAK4630) y los mensajes llegan por radio a la central.
Lo que sigue **no está implementado**; es la propuesta para escalarlo.

## 1. Acceso comunitario por Puntos de Encuentro

Una estación en cada Punto (por ejemplo, Raspberry Pi más RAK4630) que cree un Wi-Fi para varios
teléfonos y reenvíe sus mensajes por un solo nodo LoRa, con una página de SOS que no requiera instalar nada.

- Permite pedir ayuda a quien no tiene un nodo propio.
- Los canales por sí solos no resuelven esto: separan conversaciones, pero no permiten compartir un nodo.

## 2. Trabajo multicanal

Canales para que las personas se contacten. Meshtastic ya admite hasta 8 canales por nodo; hay que
evaluar si el cambio de firmware previsto es necesario.

| Uso propuesto | Cómo |
|---|---|
| SOS | Mensaje directo a la central o institución |
| Contacto entre personas | Canal comunitario |
| Bomberos y Carabineros | Canal privado con clave propia |
| Avisos | Canal informativo |

Todos los canales comparten frecuencia y tiempo de aire: conviene limitar los mensajes por persona y
priorizar las emergencias.

## 3. Mensajes estructurados (AM1)

Que la app o las estaciones envíen tipo de emergencia, número de personas y lugar según
[PROTOCOLO.md](PROTOCOLO.md), para que la central no dependa de palabras clave.

## 4. App móvil

- Distinguir de forma muy visible el modo demostración, para que un SOS simulado no se confunda con uno real.
- Firmar la versión de distribución con una clave propia (hoy usa la de depuración).
- Incluir mapas sin internet.

## 5. Central

- Inicio de sesión y roles de operador.
- Sincronización de respaldo con un servidor externo.
- Entrega confirmada a las instituciones, con desvío si no responden.

## Pendiente de validar en terreno

- Que la central reciba el SOS enviado desde la app y que la app muestre el acuse y las respuestas.
- Cobertura real entre nodos.
