# Alerta Mesh — Portal territorial y Consola C2

**Desarrollo, autoría y mantenimiento: Alerta Mesh.**

Aplicación full-stack para coordinar una red territorial de nodos LoRa, simular escenarios, documentar evidencia experimental y distribuir actualizaciones verificables de APK y firmware. Incluye un portal público de consulta y una consola protegida para administración operativa.

Los registros identificados como **ensayo** sirven para validación funcional. No representan emergencias, personas ni despliegues reales. TRL6, cobertura y autonomía se presentan como objetivos de validación, no como resultados acreditados.

## Funciones principales

- Mapa experimental con geometrías, cobertura aproximada y actualización administrativa mediante Excel.
- Simulador territorial de malla con creación de nodos, enlaces, métricas geométricas e importación/exportación JSON.
- Consola C2 para incidentes, nodos, telemetría, mensajes y confirmaciones de entrega.
- Acceso administrativo mediante correo y contraseña, con sesión firmada y cierre limpio.
- Repositorio de APK y firmware con borradores, publicación, retiro, historial y descargas públicas.
- Integración autenticada para gateway local mediante credenciales revocables.
- Registro de auditoría para acciones sensibles.
- Interfaz adaptable e instalable como PWA.

## Arquitectura

```text
Nodos LoRa / APK Alerta Mesh
       │
       ▼
Nodo madre o supernodo
       │ USB serial
       ▼
Gateway local (Raspberry Pi o miniPC)
       │ HTTPS + credencial revocable
       ▼
API Hono ── tRPC ── Drizzle ORM ── MySQL compatible
       │
       ├── Base de datos operativa
       ├── Almacenamiento de objetos
       └── Portal público y Consola C2
```

El retorno C2 → malla utiliza una bandeja de salida: el gateway retira los mensajes pendientes, los transmite por el nodo madre y devuelve una confirmación o un fallo. La consola no sustituye el firmware ni implementa por sí sola la lectura serial.

Para operar completamente sin Internet deben desplegarse localmente la consola, el API y la base de datos. En un despliegue cloud, el gateway necesita conectividad HTTPS y debe conservar una cola local para reintentar cuando se interrumpa el enlace.

## Stack

- React 19, TypeScript, Vite y Tailwind CSS.
- Hono y tRPC 11 con Superjson.
- Drizzle ORM y base de datos MySQL compatible.
- Sesiones firmadas y contraseñas derivadas mediante scrypt.
- Almacenamiento de objetos para archivos distribuibles.
- Leaflet y React Leaflet.
- PWA mediante `vite-plugin-pwa`.

## Roles y acceso

| Acción | Público | Operador | Administrador |
|---|:---:|:---:|:---:|
| Consultar mapa, simulador y descargas publicadas | Sí | Sí | Sí |
| Consultar y operar incidentes, nodos y mensajes | No | Sí | Sí |
| Crear o revocar credenciales de gateway | No | No | Sí |
| Subir, publicar, retirar o eliminar APK y firmware | No | No | Sí |
| Actualizar el mapa mediante Excel | No | No | Sí |
| Eliminar datos marcados como ensayo | No | No | Sí |

La activación inicial se realiza desde `/login#setup=<clave-de-un-solo-uso>`. Después de registrar el correo y la contraseña, la clave queda consumida. Los ingresos posteriores se realizan desde `/login`.

La contraseña debe tener entre 12 y 128 caracteres. Se almacena únicamente como hash derivado con scrypt y sal aleatoria. La cookie de sesión es `alerta_mesh_sid`, con atributos HttpOnly y SameSite.

## Desarrollo y verificación

```bash
npm install
npm run dev       # desarrollo en http://localhost:3000
npm run check     # comprobación TypeScript
npm run build     # frontend + bundle del servidor
npm start         # producción local del bundle generado
```

El servidor utiliza el puerto `3000`. La compilación del backend produce `dist/boot.js`, con las dependencias incluidas en el bundle.

Gestión del esquema:

```bash
npm run db:generate
npm run db:migrate
```

Durante desarrollo también puede utilizarse `npm run db:push`. No utilizar `db:push --force` ni borrar tablas para resolver migraciones. Los valores de `.env` no deben exponerse ni incorporarse al paquete de distribución del código.

## API del gateway

`GET /api/mesh/health` es público y solo informa disponibilidad. Las demás rutas exigen una credencial activa mediante uno de estos encabezados:

```text
Authorization: Bearer <credencial>
x-mesh-key: <credencial>
```

| Método y ruta | Uso |
|---|---|
| `POST /api/mesh/ingest` | Recibe telemetría, incidentes, mensajes entrantes y ACK. |
| `GET /api/mesh/outbox` | Devuelve mensajes salientes en cola y los marca como retirados. |
| `POST /api/mesh/outbox/:id/ack` | Confirma entrega o informa fallo de un mensaje retirado. |

Estados de mensajes salientes:

```text
queued → sent → acknowledged
             └→ failed
```

- `queued`: guardado en la bandeja, todavía no retirado por el gateway.
- `sent`: entregado al gateway para transmisión; no implica recepción en destino.
- `acknowledged`: el gateway devolvió una confirmación válida.
- `failed`: el gateway informó un fallo.

## Distribución de APK y firmware

Solo un administrador puede subir archivos. El servidor aplica un límite de 100 MB y valida estructura, metadatos, versión y duplicados antes de persistir.

El SHA-256 se calcula sobre los bytes originales. La descarga propia restaura el nombre, la extensión, el MIME y el hash registrados sin modificar el contenido:

```text
GET /api/releases-download/:id         # solo versiones publicadas
GET /api/releases-download/:id/admin   # borradores, sesión administrativa
```

**El hash verifica integridad, no autenticidad ni firma Android.** Antes de distribuir una actualización deben comprobarse la firma Android, `versionCode`, arquitectura, compatibilidad y pruebas físicas. La validación estructural no reemplaza una instalación en dispositivos reales.

## Datos y seguridad

- No guardar archivos de usuarios en el repositorio, la base de datos o `localStorage`.
- No exponer secretos del servidor, credenciales de gateway ni variables privadas al frontend.
- Las descargas públicas quedan limitadas a versiones publicadas; los borradores requieren rol administrador.
- La eliminación de una versión elimina también su objeto almacenado.
- La base con correos de contacto y demás datos sensibles debe mantenerse bajo acceso restringido.
- Las teselas cartográficas y los servicios de almacenamiento requieren conectividad cuando se utilizan.

El almacenamiento, las llamadas API y el runtime de un sitio publicado pueden consumir cuota o generar costos según el proveedor de despliegue.
