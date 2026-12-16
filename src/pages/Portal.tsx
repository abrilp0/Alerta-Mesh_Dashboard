import { useState } from "react";
import { Link } from "react-router";
import {
  ArrowDownToLine,
  ArrowRight,
  CheckCircle2,
  FileBox,
  KeyRound,
  RadioTower,
  ShieldCheck,
  Waypoints,
} from "lucide-react";
import { trpc } from "@/providers/trpc";
import { formatBytes, formatDate } from "@/lib/format";
import { CopyButton, EmptyState } from "@/components/OpsUI";

export default function Portal() {
  const releasesQuery = trpc.releases.publicList.useQuery(undefined, {
    retry: false,
  });
  const download = trpc.releases.download.useMutation();
  const [notice, setNotice] = useState("");
  const releases = releasesQuery.data ?? [];
  const latest = releases[0];

  const getApk = async (id: number) => {
    setNotice("");
    try {
      const result = await download.mutateAsync({ id });
      setNotice(
        `Descarga autorizada: ${result.fileName}. Verifica su SHA-256 después de descargar.`
      );
      window.location.assign(result.url);
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "No fue posible iniciar la descarga."
      );
    }
  };

  return (
    <div className="public-shell">
      <a className="skip-link" href="#contenido">
        Saltar al contenido
      </a>
      <header className="public-header">
        <Link to="/" className="public-brand" aria-label="Alerta Mesh, inicio">
          <Waypoints size={25} />
          <span>
            ALERTA MESH<small>INFRAESTRUCTURA COMUNITARIA</small>
          </span>
        </Link>
        <nav aria-label="Navegación pública">
          <a href="#descargas">Versiones APK</a>
          <a href="#arquitectura">Integración</a>
        </nav>
        <Link to="/consola" className="header-access">
          Acceso operadores <ArrowRight size={15} />
        </Link>
      </header>

      <main id="contenido">
        <section className="public-hero">
          <div className="hero-copy">
            <p className="overline">
              <span /> COMUNICACIÓN DE EMERGENCIA DESCENTRALIZADA
            </p>
            <h1>
              La emergencia no espera.
              <br />
              <em>La red tampoco.</em>
            </h1>
            <p className="hero-lead">
              Alerta Mesh conecta personas, nodos LoRa y puestos de mando para
              mantener alertas y coordinación locales cuando fallan los canales
              convencionales.
            </p>
            <div className="hero-actions">
              <a className="button-primary" href="#descargas">
                <ArrowDownToLine size={18} />
                Descargar aplicación
              </a>
              <Link className="button-text" to="/consola">
                Abrir consola C2 <ArrowRight size={16} />
              </Link>
            </div>
            <div className="hero-assurance">
              <ShieldCheck size={18} />
              <span>
                Versiones identificadas, hash SHA-256 público e historial de
                actualizaciones.
              </span>
            </div>
          </div>
          <aside
            className="release-focus"
            aria-label="Versión pública más reciente"
          >
            <div className="release-focus-head">
              <span>DISTRIBUCIÓN OFICIAL</span>
              <RadioTower size={21} />
            </div>
            {releasesQuery.isLoading ? (
              <p className="loading-line">Consultando versiones publicadas…</p>
            ) : latest ? (
              <>
                <div className="release-version">
                  <small>
                    VERSIÓN {latest.channel === "stable" ? "ESTABLE" : "BETA"}
                  </small>
                  <strong>{latest.version}</strong>
                  <span>Android · {latest.architecture}</span>
                </div>
                <dl className="release-specs">
                  <div>
                    <dt>Archivo</dt>
                    <dd>{latest.fileName}</dd>
                  </div>
                  <div>
                    <dt>Tamaño</dt>
                    <dd>{formatBytes(latest.size)}</dd>
                  </div>
                  <div>
                    <dt>Publicada</dt>
                    <dd>{formatDate(latest.publishedAt, false)}</dd>
                  </div>
                  <div>
                    <dt>Protocolos</dt>
                    <dd>
                      {latest.protocolSupport || "Según ficha de versión"}
                    </dd>
                  </div>
                </dl>
                <button
                  className="button-primary button-full"
                  onClick={() => getApk(latest.id)}
                  disabled={download.isPending}
                >
                  <ArrowDownToLine size={17} />
                  {download.isPending ? "Preparando…" : "Descargar APK"}
                </button>
              </>
            ) : (
              <div className="release-empty">
                <FileBox size={32} />
                <h2>Repositorio preparado</h2>
                <p>
                  Todavía no hay una APK pública. El administrador puede subir y
                  publicar la primera versión desde la consola.
                </p>
                <Link to="/consola">
                  Gestionar versiones <ArrowRight size={15} />
                </Link>
              </div>
            )}
            <div className="release-focus-foot">
              <span className="status-light" /> DESCARGAS CONTROLADAS POR
              PUBLICACIÓN
            </div>
          </aside>
        </section>

        <section
          className="capability-strip"
          aria-label="Capacidades de la plataforma"
        >
          <span>01 / MALLA LORA</span>
          <span>02 / GATEWAY AUTENTICADO</span>
          <span>03 / CONSOLA PERSISTENTE</span>
          <span>04 / APK VERSIONADA</span>
        </section>

        <section className="downloads-section" id="descargas">
          <div className="section-intro">
            <p className="overline">CENTRO DE ACTUALIZACIONES</p>
            <h2>
              Una versión identificable.
              <br />
              Un archivo verificable.
            </h2>
            <p>
              Las versiones borrador no aparecen aquí. Cada descarga pública
              corresponde a una APK revisada y publicada expresamente por el
              administrador.
            </p>
          </div>
          <div className="release-list">
            {releasesQuery.error && (
              <div className="inline-error" role="alert">
                No fue posible consultar el repositorio. Reintenta al recargar
                la página.
              </div>
            )}
            {!releasesQuery.isLoading && releases.length === 0 && (
              <EmptyState
                icon={<FileBox size={30} />}
                title="Sin versiones públicas"
              >
                La infraestructura está lista para recibir la primera APK. No se
                muestran archivos de demostración.
              </EmptyState>
            )}
            {releases.map(release => (
              <article className="release-row" key={release.id}>
                <div className="release-row-title">
                  <span
                    className={`channel-tag channel-tag--${release.channel}`}
                  >
                    {release.channel === "stable" ? "ESTABLE" : "BETA"}
                  </span>
                  <h3>Alerta Mesh {release.version}</h3>
                  <p>{release.notes}</p>
                </div>
                <div className="release-row-meta">
                  <span>{formatBytes(release.size)}</span>
                  <span>{release.architecture}</span>
                  <span>{release.downloads} descargas</span>
                  <span>
                    {release.minAndroid
                      ? `Android ${release.minAndroid}+`
                      : "Android compatible"}
                  </span>
                </div>
                <div className="release-hash">
                  <span>SHA-256</span>
                  <code>{release.sha256}</code>
                  <CopyButton value={release.sha256} label="Copiar hash" />
                </div>
                <button
                  className="button-secondary"
                  onClick={() => getApk(release.id)}
                  disabled={download.isPending}
                >
                  <ArrowDownToLine size={16} />
                  Descargar
                </button>
              </article>
            ))}
            {notice && (
              <div className="download-notice" role="status">
                <CheckCircle2 size={17} />
                <span>{notice}</span>
                <button onClick={() => setNotice("")} aria-label="Cerrar aviso">
                  Cerrar
                </button>
              </div>
            )}
          </div>
        </section>

        <section className="architecture-section" id="arquitectura">
          <div className="section-intro">
            <p className="overline">CONEXIÓN CON LA MALLA</p>
            <h2>
              Del paquete LoRa
              <br />a una decisión operativa.
            </h2>
            <p>
              El gateway autenticado conecta el territorio con la consola. Si se
              interrumpe el enlace remoto, debe conservar una cola local y
              reenviar los eventos pendientes.
            </p>
          </div>
          <div className="architecture-flow">
            {[
              [
                "A",
                "Malla territorial",
                "Nodos, repetidores y aplicaciones intercambian mensajes por LoRa.",
              ],
              [
                "B",
                "Gateway local",
                "Lee el nodo madre por USB serial, normaliza eventos y protege una cola local.",
              ],
              [
                "C",
                "API autenticada",
                "Recibe telemetría, incidentes, mensajes y ACK mediante credenciales revocables.",
              ],
              [
                "D",
                "Consola C2",
                "Persiste, georreferencia y habilita la coordinación con bitácora auditable.",
              ],
            ].map(([letter, title, text], index) => (
              <div className="architecture-step" key={letter}>
                <span>{letter}</span>
                <div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
                {index < 3 && <ArrowRight size={19} aria-hidden="true" />}
              </div>
            ))}
          </div>
          <div className="architecture-note">
            <KeyRound size={20} />
            <p>
              <strong>Separación de responsabilidades:</strong> la consola nunca
              afirma que un mensaje fue transmitido por radio hasta recibir la
              confirmación del gateway. La operación C2 totalmente offline
              requiere desplegar el servicio en el servidor local del
              territorio.
            </p>
          </div>
        </section>
      </main>
      <footer className="public-footer">
        <div className="public-brand">
          <Waypoints size={22} />
          <span>
            ALERTA MESH<small>UNIVERSIDAD AUTÓNOMA DE CHILE</small>
          </span>
        </div>
        <p>
          Sistema en etapa de validación. En una emergencia real, contacta a los
          servicios oficiales: Bomberos 132 · Ambulancia 131 · Carabineros 133.
        </p>
        <Link to="/consola">
          Acceso autorizado <ArrowRight size={14} />
        </Link>
      </footer>
    </div>
  );
}
