import { useMemo, useState } from "react";
import { Link } from "react-router";
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  LoaderCircle,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { Modal } from "@/components/OpsUI";
import { useAuth } from "@/hooks/useAuth";
import type {
  ExperimentalFeatureCollection,
  ExperimentalFeatureKind,
  ExperimentalMapMetadata,
} from "@contracts/map";
import { trl3KindLabels } from "@/data/trl3";

type ImportResponse = {
  data: ExperimentalFeatureCollection;
  metadata: Omit<ExperimentalMapMetadata, "importedAt"> & {
    importedAt: string | null;
  };
  preview: boolean;
};

const kinds: ExperimentalFeatureKind[] = ["node", "test", "link", "area"];

export default function MapExcelImport({
  open,
  onOpenChange,
  onPublished,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPublished: () => void;
}) {
  const { user, isLoading: authLoading } = useAuth();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportResponse | null>(null);
  const [error, setError] = useState("");
  const [phase, setPhase] = useState<"idle" | "validating" | "publishing">("idle");
  const busy = phase !== "idle";
  const isAdmin = user?.role === "admin";

  const counts = useMemo(() => {
    const result = Object.fromEntries(kinds.map(kind => [kind, 0])) as Record<
      ExperimentalFeatureKind,
      number
    >;
    preview?.data.features.forEach(feature => {
      result[feature.properties.kind] += 1;
    });
    return result;
  }, [preview]);

  const reset = () => {
    setFile(null);
    setPreview(null);
    setError("");
    setPhase("idle");
  };

  const changeOpen = (next: boolean) => {
    if (busy) return;
    onOpenChange(next);
    if (!next) reset();
  };

  const submit = async (action: "validate" | "publish") => {
    if (!file || !isAdmin) return;
    setError("");
    setPhase(action === "validate" ? "validating" : "publishing");
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("action", action);
      const response = await fetch("/api/map-import", { method: "POST", body });
      const result = (await response.json()) as ImportResponse & { error?: string };
      if (!response.ok) throw new Error(result.error || "No fue posible procesar el libro.");
      if (action === "validate") {
        setPreview(result);
        return;
      }
      if (preview && result.metadata.sha256 !== preview.metadata.sha256)
        throw new Error("El archivo cambió entre la validación y la publicación. Vuelve a validarlo.");
      onPublished();
      onOpenChange(false);
      reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible procesar el libro.");
    } finally {
      setPhase("idle");
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={changeOpen}
      title="Actualizar el mapa con Excel"
      description="Valida primero el archivo. Ningún dato se publica hasta confirmar la segunda etapa."
      wide
    >
      <div className="map-import-layout">
        <div className="map-import-main">
          <a
            className="map-template-download"
            href="/api/map-import/template"
            download="Plantilla_mapa_Alerta_Mesh.xlsx"
          >
            <FileSpreadsheet size={21} />
            <span>
              <strong>Descargar plantilla Excel</strong>
              <small>Hojas Datos e Instrucciones · formato WGS84</small>
            </span>
            <Download size={17} />
          </a>

          {authLoading ? (
            <p className="map-import-auth">Comprobando permisos…</p>
          ) : !isAdmin ? (
            <div className="map-import-permission" role="note">
              <ShieldCheck size={19} />
              <p>
                <strong>La publicación requiere una cuenta de administrador.</strong>
                La plantilla y el mapa público siguen disponibles. Inicia sesión para validar y actualizar.
              </p>
              <Link to="/login">Ir a acceso <ArrowRight size={14} /></Link>
            </div>
          ) : (
            <>
              <label className="map-file-picker">
                <Upload size={20} />
                <span>
                  <strong>{file ? file.name : "Seleccionar libro .xlsx o .xls"}</strong>
                  <small>{file ? `${(file.size / 1024).toFixed(1)} KB · listo para validar` : "Máximo 5 MB y 500 registros"}</small>
                </span>
                <input
                  type="file"
                  accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                  disabled={busy}
                  onChange={event => {
                    setFile(event.target.files?.[0] ?? null);
                    setPreview(null);
                    setError("");
                  }}
                />
              </label>
              <p className="map-import-rules">
                No uses fórmulas. Nodos y pruebas requieren latitud y longitud; enlaces y áreas usan la celda coordenadas. No incluyas correos, teléfonos, direcciones personales ni datos sensibles.
              </p>
            </>
          )}

          {error && <div className="map-import-error" role="alert">{error}</div>}

          {preview && (
            <section className="map-import-preview" aria-label="Vista previa validada">
              <div className="map-preview-heading">
                <CheckCircle2 size={19} />
                <div>
                  <strong>Archivo válido · todavía no publicado</strong>
                  <small>{preview.metadata.sourceFileName} · {preview.metadata.rowCount} geometrías</small>
                </div>
              </div>
              <div className="map-preview-counts">
                {kinds.map(kind => (
                  <div key={kind}>
                    <span>{trl3KindLabels[kind]}</span>
                    <strong>{counts[kind]}</strong>
                  </div>
                ))}
              </div>
              <div className="map-preview-table" role="table" aria-label="Primeros registros validados">
                {preview.data.features.slice(0, 6).map(feature => (
                  <div role="row" key={feature.properties.id}>
                    <span role="cell">{trl3KindLabels[feature.properties.kind]}</span>
                    <strong role="cell">{feature.properties.name}</strong>
                    <small role="cell">{feature.geometry.type}</small>
                  </div>
                ))}
              </div>
              {preview.data.features.length > 6 && (
                <p className="map-preview-more">Y {preview.data.features.length - 6} registros adicionales validados.</p>
              )}
            </section>
          )}
        </div>

        <aside className="map-import-assurance">
          <ShieldCheck size={22} />
          <strong>Actualización protegida</strong>
          <ol>
            <li><span>01</span>Validar archivo y revisar la vista previa.</li>
            <li><span>02</span>Publicar: se vuelve a validar y se guarda el libro original.</li>
            <li><span>03</span>Si algo falla, el mapa anterior permanece activo.</li>
          </ol>
          <p>Se registran fecha, autor, número de registros y SHA-256 para mantener la trazabilidad.</p>
        </aside>
      </div>

      {isAdmin && (
        <div className="map-import-actions">
          {!preview ? (
            <button
              className="button-primary"
              disabled={!file || busy}
              onClick={() => submit("validate")}
            >
              {phase === "validating" ? <LoaderCircle className="spin" size={17} /> : <FileSpreadsheet size={17} />}
              {phase === "validating" ? "Validando…" : "Validar archivo"}
            </button>
          ) : (
            <>
              <button className="button-secondary" disabled={busy} onClick={() => setPreview(null)}>
                Cambiar revisión
              </button>
              <button className="button-primary" disabled={busy} onClick={() => submit("publish")}>
                {phase === "publishing" ? <LoaderCircle className="spin" size={17} /> : <Upload size={17} />}
                {phase === "publishing" ? "Publicando…" : "Publicar actualización"}
              </button>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
