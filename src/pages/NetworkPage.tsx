import { useState } from "react";
import { CheckCircle2, RefreshCw, Server, X } from "lucide-react";
import SitePageShell from "@/components/SitePageShell";
import { IntegrationView, MessagesView } from "@/pages/Console";
import { useAuth } from "@/hooks/useAuth";
import { trpc } from "@/providers/trpc";

export default function NetworkPage() {
  const { user } = useAuth();
  const [notice, setNotice] = useState("");
  const stateQuery = trpc.operations.state.useQuery(undefined, {
    enabled: Boolean(user),
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });
  const data = stateQuery.data;

  return (
    <SitePageShell>
      <section className="network-page">
        <div className="public-page-heading">
          <div><p className="final-overline">CONECTIVIDAD OPERATIVA · ACCESO AUTENTICADO</p><h1>Raspberry, servidor y chat persistente</h1></div>
          <button className="final-secondary-action" onClick={() => stateQuery.refetch()} disabled={stateQuery.isFetching}>
            <RefreshCw size={16} className={stateQuery.isFetching ? "spin" : ""} /> Actualizar datos
          </button>
        </div>
        <div className="public-page-notice" role="note">
          <Server size={19} />
          <p>La mensajería se guarda primero en el servidor. “Retirado por gateway” no significa “recibido en destino”; solo un ACK registrado confirma esa etapa. La transmisión LoRa física depende de un gateway correctamente conectado y configurado.</p>
        </div>
        {stateQuery.error && <div className="final-inline-error" role="alert">No fue posible leer los datos operativos: {stateQuery.error.message}</div>}
        {stateQuery.isLoading && <div className="console-loading" role="status"><span className="site-pulse" /> Cargando comunicaciones persistentes…</div>}
        {data && (
          <div className="network-real-workspace console-shell">
            <section aria-labelledby="network-chat-title">
              <div className="network-section-title"><span>01 / COMUNICACIONES</span><h2 id="network-chat-title">Mensajes y confirmaciones</h2></div>
              <MessagesView data={data} onNotice={setNotice} />
            </section>
            <section aria-labelledby="network-integration-title">
              <div className="network-section-title"><span>02 / INTEGRACIÓN</span><h2 id="network-integration-title">Gateway Raspberry o servidor</h2></div>
              <IntegrationView data={data} isAdmin={user?.role === "admin"} onNotice={setNotice} />
            </section>
          </div>
        )}
      </section>
      {notice && <div className="console-toast" role="status"><CheckCircle2 size={18} /><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Cerrar aviso"><X size={15} /></button></div>}
    </SitePageShell>
  );
}
