import { useMemo, useState } from "react";
import { Link } from "react-router";
import {
  ArrowDownToLine,
  ArrowRight,
  CheckCircle2,
  Cpu,
  FileBox,
  FileUp,
  ShieldCheck,
  Smartphone,
  Waypoints,
} from "lucide-react";
import { CopyButton } from "@/components/OpsUI";
import { formatBytes, formatDate } from "@/lib/format";
import { trpc } from "@/providers/trpc";

type ReleaseFilter = "all" | "apk" | "firmware";

export default function ReleaseRepository() {
  const [filter, setFilter] = useState<ReleaseFilter>("all");
  const [notice, setNotice] = useState("");
  const releasesQuery = trpc.releases.publicList.useQuery(undefined, { retry: false });
  const download = trpc.releases.download.useMutation();
  const releases = releasesQuery.data ?? [];
  const visible = useMemo(
    () => releases.filter(release => filter === "all" || release.artifactType === filter),
    [releases, filter]
  );
  const latest = visible[0];

  const getRelease = async (id: number) => {
    setNotice("");
    try {
      const result = await download.mutateAsync({ id });
      setNotice(`Descarga autorizada: ${result.fileName}. Verifica su SHA-256 antes de instalar o grabar.`);
      window.location.assign(result.url);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No fue posible iniciar la descarga.");
    }
  };

  return (
    <div className="release-repository">
      <div className="release-filters" aria-label="Filtrar artefactos">
        {([
          ["all", "Todo"],
          ["apk", "Aplicación APK"],
          ["firmware", "Firmware"],
        ] as [ReleaseFilter, string][]).map(([id, label]) => (
          <button key={id} className={filter === id ? "is-active" : ""} onClick={() => setFilter(id)} aria-pressed={filter === id}>
            {label}
          </button>
        ))}
        <span>{releases.filter(item => item.artifactType === "apk").length} APK · {releases.filter(item => item.artifactType === "firmware").length} firmware</span>
        <Link to="/consola#releases" className="release-upload-access">
          <FileUp size={15} /> Subir APK o firmware
        </Link>
      </div>
      <div className="releases-layout">
        <aside className="latest-release">
          <div className="latest-release-heading">
            <span>ÚLTIMA PUBLICACIÓN</span><Waypoints size={20} />
          </div>
          {releasesQuery.isLoading ? (
            <div className="release-loading"><i /><span>Consultando repositorio…</span></div>
          ) : latest ? (
            <>
              <strong className="latest-version">{latest.version}</strong>
              <p>{latest.artifactType === "firmware" ? "FIRMWARE" : "APLICACIÓN ANDROID"} · {latest.channel === "stable" ? "CANAL ESTABLE" : "CANAL BETA"}</p>
              <dl>
                <div><dt>Archivo</dt><dd>{latest.fileName}</dd></div>
                <div><dt>Plataforma</dt><dd>{latest.targetPlatform || latest.architecture}</dd></div>
                <div><dt>Arquitectura</dt><dd>{latest.architecture}</dd></div>
                <div><dt>Tamaño</dt><dd>{formatBytes(latest.size)}</dd></div>
                <div><dt>Publicada</dt><dd>{formatDate(latest.publishedAt, false)}</dd></div>
              </dl>
              <button className="final-primary-action" onClick={() => getRelease(latest.id)} disabled={download.isPending}>
                <ArrowDownToLine size={17} />
                {download.isPending ? "Preparando descarga…" : latest.artifactType === "firmware" ? "Descargar firmware" : "Descargar APK"}
              </button>
            </>
          ) : (
            <div className="latest-empty">
              <FileBox size={30} />
              <strong>Repositorio preparado</strong>
              <p>No hay archivos públicos en esta categoría. No se muestran binarios de demostración.</p>
              <Link to="/consola#releases">Gestionar versiones <ArrowRight size={14} /></Link>
            </div>
          )}
          <small className="latest-release-foot"><ShieldCheck size={14} /> PUBLICACIÓN CONTROLADA</small>
        </aside>
        <div className="release-register">
          {releasesQuery.error && (
            <div className="final-inline-error" role="alert">
              No fue posible consultar el repositorio. El mapa y los datos experimentales siguen disponibles.
            </div>
          )}
          {visible.map(release => (
            <article className="final-release-row" key={release.id}>
              <div className="final-release-main">
                <span>{release.artifactType === "firmware" ? <Cpu size={13} /> : <Smartphone size={13} />} {release.artifactType === "firmware" ? "FIRMWARE" : "APK"} · {release.channel === "stable" ? "ESTABLE" : "BETA"}</span>
                <h3>{release.artifactType === "firmware" ? "Firmware" : "Alerta Mesh"} {release.version}</h3>
                <p>{release.notes}</p>
              </div>
              <div className="final-release-meta">
                <span>{release.targetPlatform || release.architecture}</span>
                <span>{release.architecture}</span>
                {release.protocolSupport && <span>{release.protocolSupport}</span>}
                <span>{formatBytes(release.size)}</span>
                <span>{release.downloads} descargas</span>
              </div>
              <div className="final-release-hash">
                <span>SHA-256</span>
                <code>{release.sha256}</code>
                <CopyButton value={release.sha256} label="Copiar hash" />
              </div>
              <button className="final-secondary-action" onClick={() => getRelease(release.id)} disabled={download.isPending}>
                <ArrowDownToLine size={15} /> Descargar
              </button>
            </article>
          ))}
          {!releasesQuery.isLoading && !releasesQuery.error && !visible.length && (
            <div className="release-register-empty">
              <FileBox size={24} />
              <span>Las versiones publicadas aparecerán aquí con plataforma, protocolo, hash y trazabilidad.</span>
            </div>
          )}
          {notice && (
            <div className="final-download-notice" role="status">
              <CheckCircle2 size={17} /><span>{notice}</span>
              <button onClick={() => setNotice("")}>Cerrar</button>
            </div>
          )}
        </div>
      </div>
      <p className="release-method-note">
        La validación estructural de un archivo no acredita compatibilidad con un dispositivo ni transmisión LoRa efectiva. Comprueba placa, arquitectura, protocolo y versión antes de instalar; conserva una copia del firmware anterior.
      </p>
    </div>
  );
}
