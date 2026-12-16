import { useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Download,
  RefreshCw,
  Server,
  ShieldCheck,
} from "lucide-react";
import { CopyButton, Field, Modal } from "@/components/OpsUI";
import { trpc } from "@/providers/trpc";

export default function RaspberryConnectionModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [name, setName] = useState("Raspberry Pi — nodo madre");
  const [dashboardUrl, setDashboardUrl] = useState(window.location.origin);
  const [serialPort, setSerialPort] = useState("/dev/ttyUSB0");
  const [protocol, setProtocol] = useState<"meshcore" | "meshtastic">(
    "meshcore"
  );
  const [credential, setCredential] = useState<{
    id: number;
    token: string;
  } | null>(null);
  const [error, setError] = useState("");
  const createToken = trpc.operations.tokens.create.useMutation();
  const tokensQuery = trpc.operations.tokens.list.useQuery(undefined, {
    enabled: open && Boolean(credential),
    refetchInterval: 4000,
    retry: false,
  });
  const currentToken = credential
    ? tokensQuery.data?.find(token => token.id === credential.id)
    : undefined;
  const connected = Boolean(currentToken?.lastUsedAt);
  const normalizedUrl = dashboardUrl.trim().replace(/\/+$/, "");
  const configuration = credential
    ? `ALERTA_MESH_URL=${normalizedUrl}\nALERTA_MESH_KEY=${credential.token}\nSERIAL_PORT=${serialPort}\nMESH_PROTOCOL=${protocol}\n`
    : "";
  const handshakeCommand = [
    "set -a",
    ". ./alerta-mesh-gateway.env",
    "set +a",
    'curl -fsS -H "Authorization: Bearer ${ALERTA_MESH_KEY}" "${ALERTA_MESH_URL}/api/mesh/handshake"',
  ].join("\n");

  const changeOpen = (next: boolean) => {
    if (!next) {
      setCredential(null);
      setError("");
    }
    onOpenChange(next);
  };
  const createAccess = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    try {
      const url = new URL(normalizedUrl);
      if (url.protocol !== "https:" && url.protocol !== "http:")
        throw new Error("La dirección debe comenzar por https:// o http://.");
      const result = await createToken.mutateAsync({ name });
      setCredential({ id: result.id, token: result.token });
      await tokensQuery.refetch();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No fue posible preparar la conexión."
      );
    }
  };
  const downloadConfiguration = () => {
    if (!configuration) return;
    const blob = new Blob([configuration], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "alerta-mesh-gateway.env";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Modal
      open={open}
      onOpenChange={changeOpen}
      title="Conectar Raspberry"
      description="Vinculación HTTPS autenticada. El navegador no abre SSH ni accede directamente al puerto USB."
      wide
    >
      <div className="raspberry-wizard">
        <div className="raspberry-steps" aria-label="Etapas de conexión">
          <span className="active">1 · Configurar</span>
          <span className={credential ? "active" : ""}>2 · Instalar</span>
          <span className={connected ? "active" : ""}>3 · Confirmar</span>
        </div>
        {!credential ? (
          <form className="form-grid" onSubmit={createAccess}>
            <Field label="Nombre de la instalación">
              <input
                value={name}
                onChange={event => setName(event.target.value)}
                minLength={3}
                maxLength={180}
                required
              />
            </Field>
            <Field
              label="URL del dashboard"
              hint="Usa la URL HTTPS publicada o la IP del C2 accesible desde el Raspberry."
            >
              <input
                type="url"
                value={dashboardUrl}
                onChange={event => setDashboardUrl(event.target.value)}
                required
              />
            </Field>
            <Field label="Puerto del nodo madre">
              <select
                value={serialPort}
                onChange={event => setSerialPort(event.target.value)}
              >
                <option value="/dev/ttyUSB0">/dev/ttyUSB0</option>
                <option value="/dev/ttyACM0">/dev/ttyACM0</option>
              </select>
            </Field>
            <Field label="Perfil del firmware">
              <select
                value={protocol}
                onChange={event =>
                  setProtocol(event.target.value as "meshcore" | "meshtastic")
                }
              >
                <option value="meshcore">MeshCore</option>
                <option value="meshtastic">Meshtastic</option>
              </select>
            </Field>
            {error && (
              <p className="form-error form-span" role="alert">
                {error}
              </p>
            )}
            <div className="form-span raspberry-requirement">
              <ShieldCheck size={18} />
              <p>
                Se creará una credencial revocable visible solo durante esta
                configuración. El servicio puente serial debe estar instalado en
                el Raspberry para leer y transmitir por el nodo.
              </p>
            </div>
            <div className="form-actions form-span">
              <button
                className="button-primary"
                disabled={createToken.isPending}
              >
                <Server size={16} />
                {createToken.isPending
                  ? "Preparando acceso…"
                  : "Crear acceso y continuar"}
              </button>
            </div>
          </form>
        ) : (
          <div className="raspberry-connection">
            <div
              className={`raspberry-status ${connected ? "connected" : "waiting"}`}
              role="status"
            >
              {connected ? <CheckCircle2 size={22} /> : <Server size={22} />}
              <div>
                <strong>
                  {connected
                    ? "Raspberry autenticado"
                    : "Esperando handshake del Raspberry"}
                </strong>
                <p>
                  {connected
                    ? "La API recibió una llamada válida con esta credencial. La lectura USB y la radio todavía deben comprobarse con telemetría de ensayo."
                    : "El estado cambiará únicamente cuando el Raspberry ejecute el handshake y la API valide la credencial."}
                </p>
              </div>
            </div>
            <div className="raspberry-config">
              <div>
                <span>1 · CONFIGURACIÓN PARA EL RASPBERRY</span>
                <div className="raspberry-config-actions">
                  <CopyButton value={configuration} label="Copiar" />
                  <button
                    type="button"
                    className="copy-button"
                    onClick={downloadConfiguration}
                  >
                    <Download size={14} /> Descargar
                  </button>
                </div>
              </div>
              <pre>{configuration}</pre>
              <p>
                Guarda el archivo como <code>alerta-mesh-gateway.env</code> con
                permisos 600. No lo subas a un repositorio ni lo incorpores al
                firmware.
              </p>
            </div>
            <div className="raspberry-config">
              <div>
                <span>2 · HANDSHAKE DESDE EL RASPBERRY</span>
                <CopyButton value={handshakeCommand} label="Copiar comando" />
              </div>
              <pre>{handshakeCommand}</pre>
              <p>
                Ejecuta este comando en el mismo directorio del archivo. Confirma
                red y autenticación; no sustituye la prueba del adaptador serial.
              </p>
            </div>
            <div className="raspberry-verify">
              <button
                type="button"
                className="button-secondary"
                onClick={() => void tokensQuery.refetch()}
                disabled={tokensQuery.isFetching}
              >
                <RefreshCw size={15} />
                {tokensQuery.isFetching
                  ? "Comprobando…"
                  : "Comprobar ahora"}
              </button>
              <button
                type="button"
                className="button-primary"
                onClick={() => changeOpen(false)}
              >
                {connected ? "Finalizar" : "Cerrar"}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
