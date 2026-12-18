import { useState, type FormEvent } from "react";
import { UploadCloud } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { Field, Modal } from "./OpsUI";
import { formatBytes } from "@/lib/format";
import { upload as uploadToBlob } from "@vercel/blob/client";

// En Vercel (VITE_RELEASE_UPLOAD=blob) el archivo va del navegador a Vercel Blob,
// porque las funciones no reciben más de 4,5 MB. En otras instalaciones se envía al servidor.
const directUpload = import.meta.env.VITE_RELEASE_UPLOAD === "blob";

export function NewIncidentModal({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (id: number) => void;
}) {
  const utils = trpc.useUtils();
  const mutation = trpc.operations.createIncident.useMutation();
  const [error, setError] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const optionalNumber = (name: string) =>
      form.get(name) ? Number(form.get(name)) : undefined;
    try {
      const result = await mutation.mutateAsync({
        kind: String(form.get("kind") || ""),
        description: String(form.get("description") || ""),
        priority: String(form.get("priority")) as
          "critical" | "high" | "medium" | "low",
        peopleCount: optionalNumber("peopleCount"),
        reporterName: String(form.get("reporterName") || "") || undefined,
        location: String(form.get("location") || "") || undefined,
        latitude: optionalNumber("latitude"),
        longitude: optionalNumber("longitude"),
      });
      await utils.operations.state.invalidate();
      onOpenChange(false);
      onCreated(result.id);
      formElement.reset();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No fue posible registrar el incidente."
      );
    }
  };
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Registrar incidente"
      description="Crea un antecedente operativo persistente. Los incidentes recibidos desde la malla ingresan por el gateway."
      wide
    >
      <form className="form-grid" onSubmit={submit}>
        <Field label="Tipo de incidente">
          <input
            name="kind"
            required
            minLength={3}
            placeholder="Ej.: persona atrapada, inundación, SITREP"
          />
        </Field>
        <Field label="Prioridad">
          <select name="priority" defaultValue="high">
            <option value="critical">Crítica</option>
            <option value="high">Alta</option>
            <option value="medium">Media</option>
            <option value="low">Baja</option>
          </select>
        </Field>
        <div className="form-span">
          <Field label="Descripción">
            <textarea
              name="description"
              required
              minLength={5}
              maxLength={2000}
              rows={4}
              placeholder="Hechos verificados, necesidades y riesgos…"
            />
          </Field>
        </div>
        <Field label="Personas involucradas">
          <input
            name="peopleCount"
            type="number"
            min="0"
            max="100000"
            placeholder="0"
          />
        </Field>
        <Field label="Reportante">
          <input
            name="reporterName"
            maxLength={180}
            placeholder="Nombre o identificador autorizado"
          />
        </Field>
        <div className="form-span">
          <Field label="Ubicación descriptiva">
            <input
              name="location"
              maxLength={255}
              placeholder="Sector, punto de referencia o dirección"
            />
          </Field>
        </div>
        <Field label="Latitud">
          <input
            name="latitude"
            type="number"
            step="any"
            min="-90"
            max="90"
            placeholder="-35.6742"
          />
        </Field>
        <Field label="Longitud">
          <input
            name="longitude"
            type="number"
            step="any"
            min="-180"
            max="180"
            placeholder="-71.7488"
          />
        </Field>
        {error && (
          <p className="form-error form-span" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions form-span">
          <button
            type="button"
            className="button-secondary"
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </button>
          <button
            className="button-primary"
            type="submit"
            disabled={mutation.isPending}
          >
            {mutation.isPending ? "Guardando…" : "Registrar incidente"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function NodeModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const utils = trpc.useUtils();
  const mutation = trpc.operations.upsertNode.useMutation();
  const [error, setError] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const optionalNumber = (name: string) =>
      form.get(name) ? Number(form.get(name)) : undefined;
    try {
      await mutation.mutateAsync({
        nodeKey: String(form.get("nodeKey") || ""),
        name: String(form.get("name") || ""),
        kind: String(form.get("kind")) as
          "base" | "repeater" | "point" | "mobile",
        protocol: String(form.get("protocol")) as
          "meshtastic" | "meshcore" | "unknown",
        location: String(form.get("location") || "") || undefined,
        latitude: optionalNumber("latitude"),
        longitude: optionalNumber("longitude"),
        firmware: String(form.get("firmware") || "") || undefined,
      });
      await utils.operations.state.invalidate();
      onOpenChange(false);
      formElement.reset();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No fue posible guardar el nodo."
      );
    }
  };
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Registrar o actualizar nodo"
      description="La telemetría se actualizará posteriormente mediante la API del gateway."
      wide
    >
      <form className="form-grid" onSubmit={submit}>
        <Field
          label="Identificador único"
          hint="Debe coincidir con el identificador emitido por el firmware."
        >
          <input
            name="nodeKey"
            required
            minLength={3}
            placeholder="BASE-RAK-01"
          />
        </Field>
        <Field label="Nombre operativo">
          <input
            name="name"
            required
            minLength={3}
            placeholder="Base C2 Villa Alegre"
          />
        </Field>
        <Field label="Rol">
          <select name="kind" defaultValue="point">
            <option value="base">Estación base</option>
            <option value="repeater">Repetidor</option>
            <option value="point">Punto de Encuentro</option>
            <option value="mobile">Unidad móvil</option>
          </select>
        </Field>
        <Field label="Protocolo">
          <select name="protocol" defaultValue="meshcore">
            <option value="meshcore">MeshCore</option>
            <option value="meshtastic">Meshtastic</option>
            <option value="unknown">No definido</option>
          </select>
        </Field>
        <div className="form-span">
          <Field label="Ubicación">
            <input name="location" placeholder="Sector o instalación" />
          </Field>
        </div>
        <Field label="Latitud">
          <input
            name="latitude"
            type="number"
            step="any"
            placeholder="-35.6742"
          />
        </Field>
        <Field label="Longitud">
          <input
            name="longitude"
            type="number"
            step="any"
            placeholder="-71.7488"
          />
        </Field>
        <div className="form-span">
          <Field label="Firmware / versión">
            <input name="firmware" placeholder="Versión identificada" />
          </Field>
        </div>
        {error && (
          <p className="form-error form-span" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions form-span">
          <button
            type="button"
            className="button-secondary"
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </button>
          <button
            className="button-primary"
            type="submit"
            disabled={mutation.isPending}
          >
            {mutation.isPending ? "Guardando…" : "Guardar nodo"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

type UploadResult = { version: string; sha256: string };

async function postJson(url: string, body: unknown) {
  const response = await fetch(url, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  let payload: Record<string, unknown> = {};
  try {
    payload = await response.json();
  } catch {
    throw new Error(`El servidor devolvió una respuesta no válida (HTTP ${response.status}).`);
  }
  if (!response.ok)
    throw new Error(typeof payload.error === "string" ? payload.error : `Error HTTP ${response.status}.`);
  return payload;
}

async function uploadReleaseDirect(
  form: FormData,
  file: File,
  onProgress: (value: number) => void,
  onProcessing: () => void
): Promise<UploadResult> {
  const meta: Record<string, string | number> = {};
  form.forEach((value, key) => {
    if (typeof value === "string") meta[key] = value;
  });
  meta.fileName = file.name;
  meta.size = file.size;
  const type = meta.artifactType === "firmware" ? "firmware" : "apk";
  // Revisa los datos antes de transferir el archivo, para avisar errores con su mensaje real
  await postJson("/api/releases-blob/check", meta);
  const safeName = file.name.replace(/[^\w.()-]+/g, "_").slice(-180);
  let blob;
  try {
    blob = await uploadToBlob(`${type}/${safeName}`, file, {
      access: "public",
      handleUploadUrl: "/api/releases-blob",
      clientPayload: JSON.stringify(meta),
      contentType: type === "apk" ? "application/vnd.android.package-archive" : "application/octet-stream",
      multipart: file.size > 8 * 1024 * 1024,
      onUploadProgress: ({ percentage }) => onProgress(Math.min(100, Math.round(percentage))),
    });
  } catch (cause) {
    throw new Error(
      `No se pudo transferir el archivo: ${cause instanceof Error ? cause.message : "error de red"}. Revisa la conexión e inténtalo de nuevo.`
    );
  }
  onProcessing();
  const result = await postJson("/api/releases-blob/finalize", { ...meta, url: blob.url });
  return { version: String(result.version), sha256: String(result.sha256) };
}

async function waitForReleaseUpload(jobId: string): Promise<UploadResult> {
  const deadline = Date.now() + 5 * 60 * 1000;
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 1200));
    const response = await fetch(`/api/releases-upload/${jobId}`, {
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    let payload: {
      status?: "queued" | "processing" | "complete" | "error";
      result?: UploadResult;
      error?: string;
    };
    try {
      payload = await response.json();
    } catch {
      throw new Error(
        `El seguimiento de la carga devolvió una respuesta no válida (HTTP ${response.status}). Revisa el historial antes de reintentar.`
      );
    }
    if (!response.ok)
      throw new Error(payload.error || "No fue posible consultar la carga.");
    if (payload.status === "error")
      throw new Error(payload.error || "No fue posible almacenar el archivo.");
    if (payload.status === "complete" && payload.result) return payload.result;
  }
  throw new Error(
    "La validación sigue sin confirmarse. Revisa el historial de versiones antes de reintentar para evitar duplicados."
  );
}

export function UploadReleaseModal({
  open,
  onOpenChange,
  onUploaded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploaded: (message: string) => void;
}) {
  const utils = trpc.useUtils();
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<"upload" | "processing">("upload");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [artifactType, setArtifactType] = useState<"apk" | "firmware">("apk");
  const isApk = artifactType === "apk";
  const artifactLabel = isApk ? "APK" : "firmware";
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      setError(`Selecciona un archivo de ${artifactLabel} para continuar.`);
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      setError(`El archivo de ${artifactLabel} supera el límite de 100 MB.`);
      return;
    }
    setBusy(true);
    setPhase("upload");
    setProgress(0);
    try {
      const result = directUpload
        ? await uploadReleaseDirect(form, file, setProgress, () => setPhase("processing"))
        : await (async () => {
        const jobId = await new Promise<string>((resolve, reject) => {
          const request = new XMLHttpRequest();
          request.open("POST", "/api/releases-upload");
          request.withCredentials = true;
          request.timeout = 120_000;
          request.upload.onprogress = progressEvent => {
            if (progressEvent.lengthComputable)
              setProgress(
                Math.min(
                  100,
                  Math.round((progressEvent.loaded / progressEvent.total) * 100)
                )
              );
          };
          request.onerror = () =>
            reject(
              new Error(
                "Se interrumpió la conexión durante la carga. Revisa la red y el historial antes de reintentar."
              )
            );
          request.ontimeout = () =>
            reject(
              new Error(
                "La transferencia superó el tiempo máximo de espera. Revisa el historial antes de reintentar."
              )
            );
          request.onload = () => {
            let payload: { error?: string; jobId?: string };
            try {
              payload = JSON.parse(request.responseText);
            } catch {
              reject(
                new Error(
                  `El servidor no confirmó la recepción de la carga (HTTP ${request.status}). Revisa el historial antes de reintentar.`
                )
              );
              return;
            }
            if (request.status !== 202 || !payload.jobId) {
              reject(
                new Error(
                  payload.error ||
                    `No fue posible iniciar el almacenamiento de ${artifactLabel}.`
                )
              );
              return;
            }
            resolve(payload.jobId);
          };
          request.send(form);
        });
        setPhase("processing");
        return waitForReleaseUpload(jobId);
          })();
      setProgress(100);
      await Promise.all([
        utils.releases.listAll.invalidate(),
        utils.releases.publicList.invalidate(),
        utils.operations.state.invalidate(),
      ]);
      onUploaded(
        `Versión ${result.version} almacenada. SHA-256: ${result.sha256}`
      );
      onOpenChange(false);
      formElement.reset();
      setSelectedFile(null);
      setProgress(0);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Error de carga.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onOpenChange={value => {
        if (!busy) onOpenChange(value);
      }}
      title={`Subir nueva versión de ${artifactLabel}`}
      description="Se almacena el archivo original, se calcula SHA-256 y se registra su versión. Puedes conservarlo como borrador antes de publicarlo."
      wide
    >
      <form className="form-grid" onSubmit={submit}>
        <div className="form-span">
          <Field label="Tipo de artefacto" hint="La validación y los metadatos se adaptan al tipo seleccionado.">
            <select
              name="artifactType"
              value={artifactType}
              disabled={busy}
              onChange={event => {
                setArtifactType(event.target.value as "apk" | "firmware");
                setSelectedFile(null);
                setError("");
              }}
            >
              <option value="apk">APK Android</option>
              <option value="firmware">Firmware para nodos</option>
            </select>
          </Field>
        </div>
        <div className="form-span">
          <label className={`file-drop ${selectedFile ? "has-file" : ""}`}>
            <UploadCloud size={28} />
            <strong>
              {selectedFile ? selectedFile.name : `Seleccionar archivo ${artifactLabel}`}
            </strong>
            <span>
              {selectedFile
                ? `${formatBytes(selectedFile.size)} · listo para validar`
                : isApk
                  ? "Hasta 100 MB · paquete Android .apk"
                  : "Hasta 100 MB · .bin, .uf2, .hex o paquete .zip"}
            </span>
            <input
              name="file"
              type="file"
              accept={isApk
                ? ".apk,application/vnd.android.package-archive"
                : ".bin,.uf2,.hex,.zip,application/octet-stream,application/zip"}
              required
              onChange={event => {
                setSelectedFile(event.target.files?.[0] ?? null);
                setProgress(0);
                setError("");
              }}
            />
          </label>
        </div>
        <Field label="Versión" hint="Formato semántico: 2.1.0">
          <input
            name="version"
            required
            pattern="[0-9]+[.][0-9]+[.][0-9]+([\-+][A-Za-z0-9_.\-]+)?"
            placeholder="2.1.0"
          />
        </Field>
        <Field
          label={isApk ? "versionCode" : "Build incremental"}
          hint={isApk ? "Entero Android creciente y único." : "Entero único para ordenar las versiones del firmware."}
        >
          <input
            name="versionCode"
            required
            type="number"
            min="1"
            placeholder="210"
          />
        </Field>
        <Field label="Canal">
          <select name="channel" defaultValue="stable">
            <option value="stable">Estable</option>
            <option value="beta">Beta</option>
          </select>
        </Field>
        <Field label={isApk ? "Arquitectura" : "Microcontrolador / arquitectura"}>
          <input
            name="architecture"
            key={artifactType}
            defaultValue={isApk ? "arm64-v8a" : "nRF52840"}
            required
          />
        </Field>
        {isApk ? (
          <Field label="Android mínimo">
            <input name="minAndroid" placeholder="10" />
          </Field>
        ) : (
          <Field label="Plataforma de destino" hint="No declares compatibilidad con placas no verificadas.">
            <input name="targetPlatform" defaultValue="WisBlock RAK4631" required />
          </Field>
        )}
        <Field label="Protocolos">
          <input name="protocolSupport" placeholder="MeshCore / Meshtastic" />
        </Field>
        <div className="form-span">
          <Field label="Notas de la versión">
            <textarea
              name="notes"
              required
              minLength={10}
              rows={4}
              placeholder="Cambios, correcciones, compatibilidad y condiciones de validación…"
            />
          </Field>
        </div>
        <label className="check-field form-span">
          <input type="checkbox" name="publish" value="true" />
          <span>Publicar inmediatamente para descarga pública</span>
        </label>
        <p className="form-hint form-span">
          {isApk
            ? "Se valida el contenedor APK/ZIP y se calcula su hash. La firma Android y las pruebas físicas deben verificarse antes de distribuir una versión operacional."
            : "Se valida el formato UF2/HEX/ZIP cuando es posible y siempre se calcula SHA-256. Un archivo BIN no acredita por sí mismo compatibilidad: verifica placa, bootloader, dirección de carga y prueba física antes de publicarlo."}
        </p>
        {busy && (
          <div className="upload-progress form-span" role="status">
            <div>
              <span>
                {phase === "upload" && progress < 100
                  ? `Transfiriendo archivo: ${progress}%`
                  : "Archivo recibido; validando, almacenando y registrando…"}
              </span>
              <strong>
                {phase === "upload" ? `${progress}%` : "EN CURSO"}
              </strong>
            </div>
            <progress
              max="100"
              value={progress}
              aria-label="Progreso de carga"
            />
            <small>
              {phase === "processing"
                ? "La espera de almacenamiento ya no bloquea la conexión. No cierres esta ventana hasta la confirmación final."
                : "No cierres esta ventana hasta recibir la confirmación."}
            </small>
          </div>
        )}
        {error && (
          <p className="form-error form-span" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions form-span">
          <button
            type="button"
            className="button-secondary"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            Cancelar
          </button>
          <button className="button-primary" type="submit" disabled={busy}>
            {busy
              ? phase === "upload" && progress < 100
                ? `Subiendo ${progress}%…`
                : "Confirmando almacenamiento…"
              : "Subir versión"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
