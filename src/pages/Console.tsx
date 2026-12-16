import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router";
import {
  Activity,
  Antenna,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Clock3,
  Database,
  Download,
  FileBox,
  FileUp,
  KeyRound,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Network,
  Plus,
  RadioTower,
  RefreshCw,
  Search,
  Send,
  Server,
  ShieldCheck,
  Trash2,
  Waypoints,
  X,
  type LucideIcon,
} from "lucide-react";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/hooks/useAuth";
import {
  downloadCsv,
  formatBytes,
  formatDate,
  relativeTime,
} from "@/lib/format";
import OpsMap from "@/components/OpsMap";
import MeshSimulator from "@/components/MeshSimulator";
import ExperimentalWorkspace from "@/components/ExperimentalWorkspace";
import { AlertaMeshMark } from "@/components/AlertaMeshLogo";
import RaspberryConnectionModal from "@/components/RaspberryConnectionModal";
import { CopyButton, EmptyState, Field, Modal } from "@/components/OpsUI";
import {
  NewIncidentModal,
  NodeModal,
  UploadReleaseModal,
} from "@/components/OpsForms";

function useOperations(enabled: boolean) {
  return trpc.operations.state.useQuery(undefined, {
    enabled,
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });
}
export type OperationsData = NonNullable<ReturnType<typeof useOperations>["data"]>;
type Incident = OperationsData["incidents"][number];
type View =
  | "operation"
  | "field"
  | "nodes"
  | "simulation"
  | "messages"
  | "releases"
  | "integration";

const navItems: { id: View; label: string; icon: LucideIcon }[] = [
  { id: "operation", label: "Operación C2", icon: LayoutDashboard },
  { id: "field", label: "Campo experimental TRL3", icon: MapPin },
  { id: "nodes", label: "Nodos y telemetría", icon: RadioTower },
  { id: "simulation", label: "Simulador de malla", icon: Network },
  { id: "messages", label: "Mensajes y ACK", icon: MessageSquare },
  { id: "releases", label: "APK y firmware", icon: FileUp },
  { id: "integration", label: "Integración mesh", icon: Antenna },
];
const viewTitles: Record<View, [string, string]> = {
  operation: ["OPERACIÓN TERRITORIAL", "Centro de coordinación"],
  field: ["EVIDENCIA EXPERIMENTAL", "Campo TRL3 · Campus Alameda"],
  nodes: ["INFRAESTRUCTURA", "Nodos y telemetría"],
  simulation: ["DISEÑO Y COBERTURA", "Simulador de malla"],
  messages: ["COMUNICACIONES", "Mensajes y confirmaciones"],
  releases: ["DISTRIBUCIÓN", "Repositorio APK y firmware"],
  integration: ["CONECTIVIDAD", "Gateway y trazabilidad"],
};
const statusLabels = {
  new: "Sin asignar",
  assigned: "Asignado",
  enroute: "En camino",
  resolved: "Resuelto",
};
const priorityLabels = {
  critical: "Crítica",
  high: "Alta",
  medium: "Media",
  low: "Baja",
};
const kindLabels = {
  base: "Base",
  repeater: "Repetidor",
  point: "Punto de Encuentro",
  mobile: "Móvil",
};
const messageStatusLabels = {
  received: "Recibido",
  queued: "En cola",
  sent: "Retirado por gateway",
  acknowledged: "ACK confirmado",
  failed: "Fallido",
};
const ONLINE_WINDOW_MS = 5 * 60 * 1000;
const LOW_BATTERY_PERCENT = 20;

type NodeHealth = "online" | "stale" | "unknown";
type NetworkAlert = {
  id: string;
  severity: "critical" | "warning";
  title: string;
  detail: string;
};

function getNodeHealth(node: { lastSeen: Date | string | null }): NodeHealth {
  if (!node.lastSeen) return "unknown";
  return Date.now() - new Date(node.lastSeen).getTime() < ONLINE_WINDOW_MS
    ? "online"
    : "stale";
}

function getNetworkAlerts(data: OperationsData): NetworkAlert[] {
  const alerts: NetworkAlert[] = [];
  for (const node of data.nodes) {
    const health = getNodeHealth(node);
    if (health !== "online")
      alerts.push({
        id: `pulse-${node.id}`,
        severity: health === "unknown" ? "warning" : "critical",
        title:
          health === "unknown"
            ? "Nodo sin telemetría"
            : "Pérdida de pulso reciente",
        detail: `${node.name} · ${health === "unknown" ? "nunca ha informado un pulso" : `último pulso ${relativeTime(node.lastSeen)}`}${node.isTest ? " · ENSAYO" : ""}`,
      });
    if (node.battery !== null && node.battery <= LOW_BATTERY_PERCENT)
      alerts.push({
        id: `battery-${node.id}`,
        severity: node.battery <= 10 ? "critical" : "warning",
        title: `Batería ${node.battery <= 10 ? "crítica" : "baja"}`,
        detail: `${node.name} · ${node.battery}% informado por telemetría${node.isTest ? " · ENSAYO" : ""}`,
      });
  }
  const failed = data.messages.filter(
    message => message.status === "failed"
  ).length;
  if (failed)
    alerts.push({
      id: "failed-messages",
      severity: "critical",
      title: "Mensajes con fallo informado",
      detail: `${failed} registro${failed === 1 ? " requiere" : "s requieren"} revisión en Mensajes y ACK.`,
    });
  const oldQueued = data.messages.filter(
    message =>
      message.status === "queued" &&
      Date.now() - new Date(message.createdAt).getTime() > 10 * 60 * 1000
  ).length;
  if (oldQueued)
    alerts.push({
      id: "old-queued",
      severity: "warning",
      title: "Cola de salida con espera prolongada",
      detail: `${oldQueued} mensaje${oldQueued === 1 ? "" : "s"} llevan más de 10 minutos sin retiro del gateway.`,
    });
  return alerts.sort(
    (a, b) =>
      Number(b.severity === "critical") - Number(a.severity === "critical")
  );
}

function csvDate(value: Date | string | null) {
  return value ? new Date(value).toISOString() : "";
}

function ConsoleAccessPrompt() {
  return (
    <section className="workspace-panel console-access-prompt">
      <KeyRound size={30} />
      <div>
        <h2>Acceso operador requerido</h2>
        <p>
          Este módulo contiene datos y acciones operativas protegidas. El campo
          experimental, el simulador y el repositorio de descargas sí pueden
          consultarse directamente.
        </p>
      </div>
      <Link className="button-primary" to="/login">
        Iniciar sesión <ArrowRight size={16} />
      </Link>
    </section>
  );
}

export default function Console() {
  const { user, logout, isLoading } = useAuth();
  const isAdmin = user?.role === "admin";
  const [view, setView] = useState<View>(() =>
    window.location.hash === "#releases" ? "releases" : "operation"
  );
  const [navOpen, setNavOpen] = useState(false);
  const [newIncidentOpen, setNewIncidentOpen] = useState(false);
  const [selectedIncidentId, setSelectedIncidentId] = useState<number | null>(
    null
  );
  const [messageIncidentId, setMessageIncidentId] = useState<
    number | undefined
  >();
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(new Date());
  const stateQuery = useOperations(Boolean(user));
  const utils = trpc.useUtils();
  const clearTest = trpc.operations.clearTestData.useMutation();

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!isLoading && !user)
      setView(current => (current === "operation" ? "releases" : current));
  }, [isLoading, user]);
  useEffect(() => {
    const rows = stateQuery.data?.incidents ?? [];
    if (rows.length && !rows.some(row => row.id === selectedIncidentId))
      setSelectedIncidentId(
        rows.find(row => row.status !== "resolved")?.id ?? rows[0].id
      );
    if (!rows.length) setSelectedIncidentId(null);
  }, [stateQuery.data, selectedIncidentId]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 7000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const data = stateQuery.data;
  const refresh = async () => {
    await utils.operations.state.invalidate();
  };
  const goTo = (next: View) => {
    setView(next);
    setNavOpen(false);
  };
  const openMessage = (incident: Incident) => {
    setMessageIncidentId(incident.id);
    goTo("messages");
  };
  const hasTestData = Boolean(
    data?.incidents.some(row => row.isTest) ||
    data?.nodes.some(row => row.isTest)
  );
  const removeTestData = async () => {
    if (
      !window.confirm(
        "Se eliminarán únicamente los nodos, incidentes y mensajes marcados como ensayo. ¿Continuar?"
      )
    )
      return;
    try {
      const result = await clearTest.mutateAsync();
      await refresh();
      setNotice(`Datos de ensayo eliminados: ${result.removed} incidentes.`);
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "No fue posible eliminar los datos de ensayo."
      );
    }
  };

  return (
    <div className="console-shell">
      <a className="skip-link" href="#console-main">
        Saltar al contenido
      </a>
      {navOpen && (
        <button
          className="nav-backdrop"
          onClick={() => setNavOpen(false)}
          aria-label="Cerrar navegación"
        />
      )}
      <aside className={`console-sidebar ${navOpen ? "is-open" : ""}`}>
        <Link to="/" className="console-brand">
          <AlertaMeshMark size={38} />
          <span>
            CONSOLA C2<small>CLOUD / EDGE</small>
          </span>
        </Link>
        <div className="console-site">
          <span className="site-pulse" />
          <div>
            <strong>Red territorial</strong>
            <small>{user ? `${data?.nodes.length ?? 0} nodos registrados` : "Consulta pública directa"}</small>
          </div>
          <span>C2</span>
        </div>
        <p className="nav-caption">MÓDULOS OPERATIVOS</p>
        <nav className="console-nav" aria-label="Módulos de la consola">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={view === id ? "active" : ""}
              onClick={() => goTo(id)}
              aria-current={view === id ? "page" : undefined}
            >
              <Icon size={17} />
              <span>{label}</span>
              {id === "operation" &&
                data &&
                data.incidents.filter(row => row.status !== "resolved").length >
                  0 && (
                  <em>
                    {
                      data.incidents.filter(row => row.status !== "resolved")
                        .length
                    }
                  </em>
                )}
              <ChevronRight size={14} />
            </button>
          ))}
        </nav>
        <div className="sidebar-service">
          <Database size={18} />
          <div>
            <strong>
              {!user
                ? "Módulos públicos"
                : stateQuery.isSuccess
                  ? "Persistencia conectada"
                  : "Consultando servicio"}
            </strong>
            <small>
              {!user
                ? "Mapa, simulador y descargas"
                : stateQuery.dataUpdatedAt
                  ? `Lectura ${relativeTime(new Date(stateQuery.dataUpdatedAt))}`
                  : "Base de datos operativa"}
            </small>
          </div>
        </div>
        <div className="sidebar-user">
          <span>{user?.name?.slice(0, 2).toUpperCase() || "AM"}</span>
          <div>
            <strong>{user?.name || "Consulta pública"}</strong>
            <small>
              {user ? (isAdmin ? "Administrador" : "Operador autorizado") : "Sin sesión"}
            </small>
          </div>
          {user ? (
            <button
              onClick={logout}
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
            >
              <LogOut size={17} />
            </button>
          ) : (
            <Link to="/login" aria-label="Iniciar sesión" title="Iniciar sesión">
              <KeyRound size={17} />
            </Link>
          )}
        </div>
      </aside>

      <main className="console-main" id="console-main">
        <header className="console-topbar">
          <div>
            <button
              className="mobile-menu"
              onClick={() => setNavOpen(true)}
              aria-label="Abrir navegación"
            >
              <Menu size={20} />
            </button>
            <span>ALERTA MESH</span>
            <ChevronRight size={13} />
            <strong>{viewTitles[view][1]}</strong>
          </div>
          <div className="topbar-right">
            <img
              className="console-university-logo"
              src="/images/universidad-autonoma-chile.png"
              alt="Universidad Autónoma de Chile"
            />
            <span
              className={`service-status ${stateQuery.error ? "is-error" : ""}`}
            >
              <i />
              {!user
                ? "CONSULTA PÚBLICA"
                : stateQuery.error
                  ? "ERROR DE SERVICIO"
                  : stateQuery.isSuccess
                    ? "SERVICIO DISPONIBLE"
                    : "CONECTANDO"}
            </span>
            <span className="mission-clock">
              LOCAL{" "}
              <strong>
                {now.toLocaleTimeString("es-CL", { hour12: false })}
              </strong>
            </span>
            {user && (
              <button
                className="icon-button"
                onClick={() => refresh()}
                disabled={stateQuery.isFetching}
                aria-label="Actualizar datos"
              >
                <RefreshCw
                  size={17}
                  className={stateQuery.isFetching ? "spin" : ""}
                />
              </button>
            )}
          </div>
        </header>
        <div className="console-content">
          <section className="console-heading">
            <div>
              <p>{viewTitles[view][0]}</p>
              <h1>{viewTitles[view][1]}</h1>
            </div>
            <div className="heading-actions">
              {hasTestData && (
                <span className="test-badge">DATOS DE ENSAYO PRESENTES</span>
              )}
              {user && view === "operation" && (
                <button
                  className="button-primary"
                  onClick={() => setNewIncidentOpen(true)}
                >
                  <Plus size={17} />
                  Registrar incidente
                </button>
              )}
              {view === "operation" && hasTestData && isAdmin && (
                <button
                  className="button-text"
                  onClick={removeTestData}
                  disabled={clearTest.isPending}
                >
                  Depurar ensayo
                </button>
              )}
            </div>
          </section>
          {hasTestData && (
            <div className="test-banner" role="note">
              <CircleAlert size={18} />
              <p>
                <strong>Entorno de validación.</strong> Los registros
                identificados como ensayo no representan personas, emergencias
                ni nodos operativos. Las acciones de edición y eliminación sí
                son reales y persistentes.
              </p>
            </div>
          )}
          {stateQuery.error && (
            <div className="inline-error" role="alert">
              No fue posible leer la consola: {stateQuery.error.message}
              <button onClick={() => refresh()}>Reintentar</button>
            </div>
          )}
          {stateQuery.isLoading && (
            <div className="console-loading" role="status">
              <span className="site-pulse" />
              Cargando información persistente…
            </div>
          )}
          {!user && ["operation", "nodes", "messages", "integration"].includes(view) && (
            <ConsoleAccessPrompt />
          )}
          {data && view === "operation" && (
            <OperationView
              data={data}
              selectedId={selectedIncidentId}
              onSelect={setSelectedIncidentId}
              onMessage={openMessage}
              onNotice={setNotice}
            />
          )}
          {view === "field" && (
            <div className="final-shell console-field-workspace" data-theme="intelligence">
              <ExperimentalWorkspace compact />
            </div>
          )}
          {data && view === "nodes" && (
            <NodesView data={data} isAdmin={isAdmin} />
          )}
          {view === "simulation" && <MeshSimulator onNotice={setNotice} publicMode={!user} />}
          {data && view === "messages" && (
            <MessagesView
              data={data}
              initialIncidentId={messageIncidentId}
              onNotice={setNotice}
            />
          )}
          {view === "releases" && (
            <ReleasesView
              isAdmin={isAdmin}
              isAuthenticated={Boolean(user)}
              onNotice={setNotice}
            />
          )}
          {data && view === "integration" && (
            <IntegrationView
              data={data}
              isAdmin={isAdmin}
              onNotice={setNotice}
            />
          )}
        </div>
      </main>
      <NewIncidentModal
        open={newIncidentOpen}
        onOpenChange={setNewIncidentOpen}
        onCreated={id => {
          setSelectedIncidentId(id);
          setNotice("Incidente registrado y persistido correctamente.");
        }}
      />
      {notice && (
        <div className="console-toast" role="status">
          <CheckCircle2 size={18} />
          <span>{notice}</span>
          <button onClick={() => setNotice("")} aria-label="Cerrar aviso">
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}

function OperationView({
  data,
  selectedId,
  onSelect,
  onMessage,
  onNotice,
}: {
  data: OperationsData;
  selectedId: number | null;
  onSelect: (id: number) => void;
  onMessage: (incident: Incident) => void;
  onNotice: (message: string) => void;
}) {
  const [filter, setFilter] = useState<"active" | "new" | "resolved" | "all">(
    "active"
  );
  const [query, setQuery] = useState("");
  const selected = data.incidents.find(row => row.id === selectedId) ?? null;
  const online = data.nodes.filter(
    node => getNodeHealth(node) === "online"
  ).length;
  const active = data.incidents.filter(row => row.status !== "resolved");
  const queued = data.messages.filter(row => row.status === "queued").length;
  const networkAlerts = getNetworkAlerts(data);
  const incidents = data.incidents.filter(row => {
    const matchesFilter =
      filter === "all" ||
      (filter === "active"
        ? row.status !== "resolved"
        : filter === "new"
          ? row.status === "new"
          : row.status === "resolved");
    return (
      matchesFilter &&
      `${row.publicId} ${row.kind} ${row.location} ${row.description}`
        .toLowerCase()
        .includes(query.toLowerCase())
    );
  });
  const points = useMemo(
    () => [
      ...data.nodes.map(node => ({
        id: `node-${node.id}`,
        name: node.name,
        detail: `${kindLabels[node.kind]} · ${node.battery ?? "—"}% · ${node.protocol}`,
        latitude: node.latitude,
        longitude: node.longitude,
        tone: node.kind === "base" ? ("base" as const) : ("node" as const),
      })),
      ...data.incidents.map(incident => ({
        id: `incident-${incident.id}`,
        name: `${incident.publicId} · ${incident.kind}`,
        detail: `${statusLabels[incident.status]} · ${incident.location || "Sin ubicación descriptiva"}`,
        latitude: incident.latitude,
        longitude: incident.longitude,
        tone: "incident" as const,
      })),
    ],
    [data.nodes, data.incidents]
  );
  return (
    <>
      <section className="metric-strip" aria-label="Indicadores operativos">
        <div>
          <span>INCIDENTES ACTIVOS</span>
          <strong>{active.length}</strong>
          <small>
            {active.filter(row => row.priority === "critical").length} críticos
          </small>
        </div>
        <div>
          <span>SIN ASIGNAR</span>
          <strong>
            {data.incidents.filter(row => row.status === "new").length}
          </strong>
          <small>Requieren coordinación</small>
        </div>
        <div>
          <span>NODOS CON PULSO &lt; 5 MIN</span>
          <strong>
            {online}
            <i> / {data.nodes.length}</i>
          </strong>
          <small>Lectura basada en última telemetría</small>
        </div>
        <div>
          <span>MENSAJES EN COLA</span>
          <strong>{queued}</strong>
          <small>Pendientes de retiro por gateway</small>
        </div>
      </section>
      <section
        className={`network-watch ${networkAlerts.length ? "has-alerts" : "is-clear"}`}
        aria-label="Alertas derivadas de telemetría y mensajes"
      >
        <div className="network-watch-summary">
          <Activity size={19} />
          <div>
            <span>VIGILANCIA DE RED</span>
            <strong>
              {networkAlerts.length
                ? `${networkAlerts.length} alerta${networkAlerts.length === 1 ? "" : "s"} por revisar`
                : "Sin alertas bajo las reglas actuales"}
            </strong>
          </div>
          <small>
            Pulso &gt; 5 min · batería ≤ 20% · fallos y cola &gt; 10 min
          </small>
        </div>
        <div className="network-watch-list">
          {networkAlerts.slice(0, 3).map(alert => (
            <div
              className={`network-alert network-alert--${alert.severity}`}
              key={alert.id}
            >
              <CircleAlert size={16} />
              <p>
                <strong>{alert.title}</strong>
                <span>{alert.detail}</span>
              </p>
            </div>
          ))}
          {networkAlerts.length > 3 && (
            <span className="network-alert-more">
              + {networkAlerts.length - 3} adicionales en Nodos y Mensajes
            </span>
          )}
          {!networkAlerts.length && (
            <p className="network-clear-copy">
              {data.nodes.length
                ? "La telemetría disponible no supera los umbrales definidos."
                : "Registra nodos y recibe telemetría para activar la vigilancia."}
            </p>
          )}
        </div>
      </section>
      <section className="operation-grid">
        <div className="incident-queue panel-block">
          <div className="panel-title">
            <div>
              <span>COLA OPERATIVA</span>
              <h2>Incidentes</h2>
            </div>
            <strong>{incidents.length}</strong>
          </div>
          <label className="console-search">
            <Search size={16} />
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Buscar ID, tipo o ubicación"
              aria-label="Buscar incidentes"
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                aria-label="Limpiar búsqueda"
              >
                <X size={14} />
              </button>
            )}
          </label>
          <div className="filter-tabs">
            {(
              [
                ["active", "Activos"],
                ["new", "Sin asignar"],
                ["resolved", "Resueltos"],
                ["all", "Todos"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                className={filter === id ? "active" : ""}
                onClick={() => setFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="incident-list">
            {incidents.length ? (
              incidents.map(incident => (
                <button
                  className={`incident-item ${selectedId === incident.id ? "selected" : ""}`}
                  key={incident.id}
                  onClick={() => onSelect(incident.id)}
                >
                  <span
                    className={`priority-mark priority-${incident.priority}`}
                  />
                  <div>
                    <span className="incident-meta">
                      <code>{incident.publicId}</code>
                      {incident.isTest && <em>ENSAYO</em>}
                      <time>{relativeTime(incident.createdAt)}</time>
                    </span>
                    <strong>{incident.kind}</strong>
                    <p>{incident.description}</p>
                    <span className={`status-tag status-${incident.status}`}>
                      {statusLabels[incident.status]}
                    </span>
                  </div>
                  <ChevronRight size={16} />
                </button>
              ))
            ) : (
              <EmptyState
                icon={<CircleAlert size={26} />}
                title="No hay incidentes en este filtro"
              >
                Los nuevos registros manuales o recibidos desde el gateway
                aparecerán aquí.
              </EmptyState>
            )}
          </div>
        </div>
        <div className="map-panel panel-block">
          <div className="panel-title">
            <div>
              <span>GEORREFERENCIACIÓN</span>
              <h2>Mapa operativo</h2>
            </div>
            <MapPin size={18} />
          </div>
          <OpsMap
            points={points}
            onSelect={id => {
              if (id.startsWith("incident-"))
                onSelect(Number(id.replace("incident-", "")));
            }}
          />
          <div className="network-summary">
            <div>
              <span>NODOS REGISTRADOS</span>
              <strong>{data.nodes.length}</strong>
            </div>
            <div>
              <span>BASE / REPETIDORES</span>
              <strong>
                {data.nodes.filter(row => row.kind === "base").length} /{" "}
                {data.nodes.filter(row => row.kind === "repeater").length}
              </strong>
            </div>
            <div>
              <span>ÚLTIMA LECTURA</span>
              <strong>
                {data.nodes[0]?.lastSeen
                  ? relativeTime(data.nodes[0].lastSeen)
                  : "Sin datos"}
              </strong>
            </div>
          </div>
        </div>
        <IncidentDetail
          incident={selected}
          data={data}
          onMessage={onMessage}
          onNotice={onNotice}
        />
      </section>
    </>
  );
}

function IncidentDetail({
  incident,
  data,
  onMessage,
  onNotice,
}: {
  incident: Incident | null;
  data: OperationsData;
  onMessage: (incident: Incident) => void;
  onNotice: (message: string) => void;
}) {
  const utils = trpc.useUtils();
  const update = trpc.operations.updateIncident.useMutation();
  const [error, setError] = useState("");
  if (!incident)
    return (
      <aside className="incident-detail panel-block">
        <EmptyState icon={<MapPin size={26} />} title="Selecciona un incidente">
          Aquí se mostrarán su ubicación, asignación y bitácora.
        </EmptyState>
      </aside>
    );
  const events = data.events
    .filter(event => event.incidentId === incident.id)
    .reverse();
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      await update.mutateAsync({
        id: incident.id,
        status: String(form.get("status")) as Incident["status"],
        priority: String(form.get("priority")) as Incident["priority"],
        assignedUnit: String(form.get("assignedUnit") || "") || null,
        note: String(form.get("note") || ""),
      });
      await utils.operations.state.invalidate();
      onNotice("Incidente actualizado; la acción quedó en la bitácora.");
      formElement.reset();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "No fue posible actualizar."
      );
    }
  };
  return (
    <aside className="incident-detail panel-block">
      <div className="panel-title">
        <div>
          <span>FICHA DEL INCIDENTE</span>
          <h2>{incident.publicId}</h2>
        </div>
        <span className={`priority-label priority-text-${incident.priority}`}>
          {priorityLabels[incident.priority]}
        </span>
      </div>
      <div className="incident-detail-scroll">
        <div className="incident-title-block">
          <span className={`status-tag status-${incident.status}`}>
            {statusLabels[incident.status]}
          </span>
          {incident.isTest && <span className="test-inline">ENSAYO</span>}
          <h3>{incident.kind}</h3>
          <p>{incident.description}</p>
        </div>
        <dl className="detail-list">
          <div>
            <dt>Ubicación</dt>
            <dd>{incident.location || "No informada"}</dd>
          </div>
          <div>
            <dt>Coordenadas</dt>
            <dd>
              {incident.latitude && incident.longitude
                ? `${incident.latitude}, ${incident.longitude}`
                : "No informadas"}
            </dd>
          </div>
          <div>
            <dt>Reportante</dt>
            <dd>{incident.reporterName || "No informado"}</dd>
          </div>
          <div>
            <dt>Personas</dt>
            <dd>{incident.peopleCount ?? "No informado"}</dd>
          </div>
          <div>
            <dt>Unidad asignada</dt>
            <dd>{incident.assignedUnit || "Pendiente"}</dd>
          </div>
          <div>
            <dt>Actualización</dt>
            <dd>{formatDate(incident.updatedAt)}</dd>
          </div>
        </dl>
        <div className="event-log">
          <h3>Bitácora auditable</h3>
          {events.length ? (
            events.map(event => (
              <div key={event.id}>
                <span />
                <time>{formatDate(event.createdAt)}</time>
                <p>{event.message}</p>
              </div>
            ))
          ) : (
            <p>Sin eventos adicionales.</p>
          )}
        </div>
        <form className="incident-update" key={incident.id} onSubmit={submit}>
          <Field label="Estado">
            <select name="status" defaultValue={incident.status}>
              <option value="new">Sin asignar</option>
              <option value="assigned">Asignado</option>
              <option value="enroute">En camino</option>
              <option value="resolved">Resuelto</option>
            </select>
          </Field>
          <Field label="Prioridad">
            <select name="priority" defaultValue={incident.priority}>
              <option value="critical">Crítica</option>
              <option value="high">Alta</option>
              <option value="medium">Media</option>
              <option value="low">Baja</option>
            </select>
          </Field>
          <Field label="Unidad asignada">
            <input
              name="assignedUnit"
              defaultValue={incident.assignedUnit ?? ""}
              placeholder="Ej.: Unidad Bravo"
            />
          </Field>
          <Field label="Nota obligatoria de actualización">
            <textarea
              name="note"
              required
              minLength={2}
              rows={2}
              placeholder="Fundamento del cambio o acción realizada…"
            />
          </Field>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button
            className="button-primary button-full"
            disabled={update.isPending}
          >
            {update.isPending
              ? "Guardando…"
              : "Guardar y registrar en bitácora"}
          </button>
        </form>
      </div>
      <div className="detail-footer">
        <button
          className="button-secondary button-full"
          onClick={() => onMessage(incident)}
        >
          <MessageSquare size={16} />
          Preparar mensaje asociado
        </button>
      </div>
    </aside>
  );
}

function NodesView({
  data,
  isAdmin,
}: {
  data: OperationsData;
  isAdmin: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [healthFilter, setHealthFilter] = useState<
    "all" | NodeHealth | "battery"
  >("all");
  const [kindFilter, setKindFilter] = useState<"all" | keyof typeof kindLabels>(
    "all"
  );
  const [sort, setSort] = useState<"pulse" | "battery" | "name">("pulse");
  const nodes = data.nodes
    .filter(node => {
      const matchesQuery = `${node.name} ${node.nodeKey} ${node.location}`
        .toLowerCase()
        .includes(query.toLowerCase());
      const matchesHealth =
        healthFilter === "all" ||
        (healthFilter === "battery"
          ? node.battery !== null && node.battery <= LOW_BATTERY_PERCENT
          : getNodeHealth(node) === healthFilter);
      return (
        matchesQuery &&
        matchesHealth &&
        (kindFilter === "all" || node.kind === kindFilter)
      );
    })
    .sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name, "es");
      if (sort === "battery") return (a.battery ?? 101) - (b.battery ?? 101);
      return (
        new Date(b.lastSeen ?? 0).getTime() -
        new Date(a.lastSeen ?? 0).getTime()
      );
    });
  const exportNodes = () => {
    downloadCsv(
      `alerta-mesh-telemetria-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Nodo",
        "Identificador",
        "Rol",
        "Estado derivado",
        "Batería %",
        "Voltaje mV",
        "RSSI dBm",
        "SNR dB",
        "Saltos",
        "Protocolo",
        "Firmware",
        "Ubicación",
        "Latitud",
        "Longitud",
        "Último pulso",
        "Ensayo",
      ],
      nodes.map(node => [
        node.name,
        node.nodeKey,
        kindLabels[node.kind],
        getNodeHealth(node) === "online"
          ? "Pulso reciente"
          : getNodeHealth(node) === "stale"
            ? "Sin pulso reciente"
            : "Sin telemetría",
        node.battery,
        node.voltageMv,
        node.rssi,
        node.snrTenths === null ? null : node.snrTenths / 10,
        node.hops,
        node.protocol,
        node.firmware,
        node.location,
        node.latitude,
        node.longitude,
        csvDate(node.lastSeen),
        node.isTest ? "Sí" : "No",
      ])
    );
  };
  return (
    <>
      <section className="telemetry-kpis" aria-label="Resumen de telemetría">
        <div>
          <span>PULSO RECIENTE</span>
          <strong>
            {data.nodes.filter(node => getNodeHealth(node) === "online").length}
          </strong>
        </div>
        <div>
          <span>SIN PULSO &gt; 5 MIN</span>
          <strong>
            {data.nodes.filter(node => getNodeHealth(node) === "stale").length}
          </strong>
        </div>
        <div>
          <span>BATERÍA ≤ 20%</span>
          <strong>
            {
              data.nodes.filter(
                node =>
                  node.battery !== null && node.battery <= LOW_BATTERY_PERCENT
              ).length
            }
          </strong>
        </div>
        <div>
          <span>SIN TELEMETRÍA</span>
          <strong>
            {
              data.nodes.filter(node => getNodeHealth(node) === "unknown")
                .length
            }
          </strong>
        </div>
      </section>
      <section className="workspace-panel">
        <div className="workspace-toolbar">
          <label className="console-search">
            <Search size={16} />
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Buscar nodo, ID o ubicación"
              aria-label="Buscar nodos"
            />
          </label>
          {isAdmin && (
            <button className="button-primary" onClick={() => setOpen(true)}>
              <Plus size={16} />
              Registrar nodo
            </button>
          )}
        </div>
        <div className="telemetry-filterbar">
          <select
            value={healthFilter}
            onChange={event =>
              setHealthFilter(event.target.value as typeof healthFilter)
            }
            aria-label="Filtrar por estado"
          >
            <option value="all">Todos los estados</option>
            <option value="online">Pulso reciente</option>
            <option value="stale">Sin pulso &gt; 5 min</option>
            <option value="unknown">Sin telemetría</option>
            <option value="battery">Batería ≤ 20%</option>
          </select>
          <select
            value={kindFilter}
            onChange={event =>
              setKindFilter(event.target.value as typeof kindFilter)
            }
            aria-label="Filtrar por rol"
          >
            <option value="all">Todos los roles</option>
            <option value="base">Estaciones base</option>
            <option value="repeater">Repetidores</option>
            <option value="point">Puntos de Encuentro</option>
            <option value="mobile">Unidades móviles</option>
          </select>
          <select
            value={sort}
            onChange={event => setSort(event.target.value as typeof sort)}
            aria-label="Ordenar nodos"
          >
            <option value="pulse">Orden: último pulso</option>
            <option value="battery">Orden: batería más baja</option>
            <option value="name">Orden: nombre</option>
          </select>
          <button
            className="button-secondary"
            onClick={exportNodes}
            disabled={!nodes.length}
          >
            <Download size={16} />
            Exportar vista ({nodes.length})
          </button>
        </div>
        <div className="table-result-count" role="status">
          Mostrando {nodes.length} de {data.nodes.length} nodos · filtros y
          orden no modifican los datos almacenados.
        </div>
        <div className="node-table-wrap">
          <table className="node-table">
            <thead>
              <tr>
                <th>Nodo / identificador</th>
                <th>Rol</th>
                <th>Estado</th>
                <th>Energía</th>
                <th>Enlace</th>
                <th>Protocolo</th>
                <th>Último pulso</th>
              </tr>
            </thead>
            <tbody>
              {nodes.map(node => {
                const health = getNodeHealth(node);
                const online = health === "online";
                return (
                  <tr key={node.id}>
                    <td>
                      <strong>{node.name}</strong>
                      <code>{node.nodeKey}</code>
                      <small>{node.location || "Sin ubicación"}</small>
                    </td>
                    <td>{kindLabels[node.kind]}</td>
                    <td>
                      <span
                        className={`node-state ${online ? "online" : "offline"}`}
                      >
                        <i />
                        {online
                          ? "Pulso reciente"
                          : health === "unknown"
                            ? "Sin telemetría"
                            : "Sin pulso reciente"}
                      </span>
                      {node.isTest && (
                        <small className="test-inline">ENSAYO</small>
                      )}
                    </td>
                    <td>
                      <strong>
                        {node.battery ?? "—"}
                        {node.battery !== null && "%"}
                      </strong>
                      <small>
                        {node.voltageMv
                          ? `${(node.voltageMv / 1000).toFixed(2)} V`
                          : "Sin voltaje"}
                      </small>
                    </td>
                    <td>
                      <strong>
                        {node.rssi !== null ? `${node.rssi} dBm` : "—"}
                      </strong>
                      <small>
                        {node.snrTenths !== null
                          ? `SNR ${(node.snrTenths / 10).toFixed(1)} dB · ${node.hops ?? 0} saltos`
                          : "Sin SNR"}
                      </small>
                    </td>
                    <td>
                      <span className="protocol-tag">{node.protocol}</span>
                      <small>{node.firmware || "Firmware no informado"}</small>
                    </td>
                    <td>
                      {relativeTime(node.lastSeen)}
                      <small>{formatDate(node.lastSeen)}</small>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!nodes.length && (
            <EmptyState
              icon={<RadioTower size={28} />}
              title={
                data.nodes.length
                  ? "No hay nodos que coincidan con los filtros"
                  : "No hay nodos registrados"
              }
            >
              {data.nodes.length
                ? "Ajusta la búsqueda o los filtros para ampliar la vista."
                : "Registra un nodo o envía telemetría autenticada desde el gateway. No se inventan estados de conexión."}
            </EmptyState>
          )}
        </div>
      </section>
      <div className="info-callout">
        <Activity size={19} />
        <p>
          <strong>Criterio de disponibilidad:</strong> “pulso reciente”
          significa que el último evento de telemetría tiene menos de cinco
          minutos. No reemplaza las pruebas de cobertura, autonomía ni entrega
          extremo a extremo.
        </p>
      </div>
      <NodeModal open={open} onOpenChange={setOpen} />
    </>
  );
}

export function MessagesView({
  data,
  initialIncidentId,
  onNotice,
}: {
  data: OperationsData;
  initialIncidentId?: number;
  onNotice: (message: string) => void;
}) {
  const [direction, setDirection] = useState<"all" | "inbound" | "outbound">(
    "all"
  );
  const [statusFilter, setStatusFilter] = useState<
    "all" | keyof typeof messageStatusLabels
  >("all");
  const [query, setQuery] = useState("");
  const utils = trpc.useUtils();
  const send = trpc.operations.sendMessage.useMutation();
  const [error, setError] = useState("");
  const rows = data.messages.filter(message => {
    const matchesDirection =
      direction === "all" || message.direction === direction;
    const matchesStatus =
      statusFilter === "all" || message.status === statusFilter;
    const matchesQuery =
      `${message.externalId} ${message.body} ${message.channel} ${message.nodeKey}`
        .toLowerCase()
        .includes(query.toLowerCase());
    return matchesDirection && matchesStatus && matchesQuery;
  });
  const outbound = data.messages.filter(
    message => message.direction === "outbound"
  );
  const acknowledged = outbound.filter(
    message => message.status === "acknowledged"
  ).length;
  const exportMessages = () => {
    downloadCsv(
      `alerta-mesh-mensajes-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "ID externo",
        "Dirección",
        "Canal",
        "Nodo",
        "Mensaje",
        "Prioridad",
        "Estado",
        "Creado",
        "ACK registrado",
        "Incidente ID",
        "Ensayo",
      ],
      rows.map(message => [
        message.externalId,
        message.direction === "inbound" ? "Entrante" : "Saliente",
        message.channel,
        message.nodeKey || "broadcast",
        message.body,
        message.priority,
        messageStatusLabels[message.status],
        csvDate(message.createdAt),
        csvDate(message.acknowledgedAt),
        message.incidentId,
        message.isTest ? "Sí" : "No",
      ])
    );
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const result = await send.mutateAsync({
        body: String(form.get("body") || ""),
        channel: String(form.get("channel") || "general"),
        nodeKey: String(form.get("nodeKey") || "") || undefined,
        incidentId: form.get("incidentId")
          ? Number(form.get("incidentId"))
          : undefined,
        priority: String(form.get("priority")) as
          "critical" | "high" | "normal",
      });
      await utils.operations.state.invalidate();
      formElement.reset();
      onNotice(
        `Mensaje ${result.externalId} guardado en cola. Todavía no se declara transmitido por radio.`
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No fue posible encolar el mensaje."
      );
    }
  };
  return (
    <>
      <section className="message-kpis" aria-label="Resumen de comunicaciones">
        <div>
          <span>REGISTROS</span>
          <strong>{data.messages.length}</strong>
        </div>
        <div>
          <span>EN COLA</span>
          <strong>
            {
              data.messages.filter(message => message.status === "queued")
                .length
            }
          </strong>
        </div>
        <div>
          <span>ACK CONFIRMADOS</span>
          <strong>{acknowledged}</strong>
        </div>
        <div>
          <span>ACK / SALIENTES</span>
          <strong>
            {outbound.length
              ? `${Math.round((acknowledged / outbound.length) * 100)}%`
              : "—"}
          </strong>
        </div>
        <div>
          <span>FALLOS INFORMADOS</span>
          <strong>
            {
              data.messages.filter(message => message.status === "failed")
                .length
            }
          </strong>
        </div>
      </section>
      <section className="messages-layout">
        <div className="workspace-panel">
          <div className="panel-title">
            <div>
              <span>REGISTRO PERSISTENTE</span>
              <h2>Historial de comunicaciones</h2>
            </div>
            <div className="filter-tabs">
              {(
                [
                  ["all", "Todos"],
                  ["inbound", "Entrantes"],
                  ["outbound", "Salientes"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  className={direction === id ? "active" : ""}
                  onClick={() => setDirection(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="message-tools">
            <label className="console-search">
              <Search size={16} />
              <input
                value={query}
                onChange={event => setQuery(event.target.value)}
                placeholder="Buscar ID, texto, canal o nodo"
                aria-label="Buscar mensajes"
              />
              {query && (
                <button
                  onClick={() => setQuery("")}
                  aria-label="Limpiar búsqueda de mensajes"
                >
                  <X size={14} />
                </button>
              )}
            </label>
            <select
              value={statusFilter}
              onChange={event =>
                setStatusFilter(event.target.value as typeof statusFilter)
              }
              aria-label="Filtrar por estado de mensaje"
            >
              <option value="all">Todos los estados</option>
              <option value="received">Recibidos</option>
              <option value="queued">En cola</option>
              <option value="sent">Retirados por gateway</option>
              <option value="acknowledged">ACK confirmado</option>
              <option value="failed">Fallidos</option>
            </select>
            <button
              className="button-secondary"
              onClick={exportMessages}
              disabled={!rows.length}
            >
              <Download size={16} />
              Exportar vista ({rows.length})
            </button>
          </div>
          <div className="table-result-count" role="status">
            Mostrando {rows.length} de {data.messages.length} registros · el
            porcentaje ACK se calcula sobre mensajes salientes.
          </div>
          <div className="message-list">
            {rows.map(message => (
              <article className="message-row" key={message.id}>
                <div className="message-direction">
                  {message.direction === "inbound" ? (
                    <ArrowLeft size={17} />
                  ) : (
                    <ArrowRight size={17} />
                  )}
                  <span>
                    {message.direction === "inbound" ? "ENTRANTE" : "SALIENTE"}
                  </span>
                </div>
                <div className="message-body">
                  <div>
                    <code>{message.externalId}</code>
                    <time>{formatDate(message.createdAt)}</time>
                    {message.isTest && (
                      <span className="test-inline">ENSAYO</span>
                    )}
                  </div>
                  <p>{message.body}</p>
                  <small>
                    Canal {message.channel} · Nodo{" "}
                    {message.nodeKey || "broadcast"} · Prioridad{" "}
                    {message.priority}
                  </small>
                </div>
                <span
                  className={`message-state message-state--${message.status}`}
                >
                  {messageStatusLabels[message.status]}
                </span>
              </article>
            ))}
            {!rows.length && (
              <EmptyState
                icon={<MessageSquare size={28} />}
                title="Sin mensajes"
              >
                Los mensajes recibidos y las órdenes para el gateway se
                conservarán aquí con su estado de entrega.
              </EmptyState>
            )}
          </div>
        </div>
        <aside className="compose-panel">
          <div className="panel-title">
            <div>
              <span>BANDEJA DE SALIDA</span>
              <h2>Preparar mensaje</h2>
            </div>
            <Send size={18} />
          </div>
          <form onSubmit={submit}>
            <Field label="Mensaje">
              <textarea
                name="body"
                required
                maxLength={500}
                rows={5}
                defaultValue={
                  initialIncidentId
                    ? "SITREP — Solicitar reporte de situación y posición."
                    : ""
                }
                placeholder="Instrucción breve y verificable…"
              />
            </Field>
            <div className="quick-message-row">
              {[
                "SITREP — Reportar situación.",
                "BASE OK — Recepción confirmada.",
                "RETORNO BASE — Finalizar desplazamiento.",
              ].map(text => (
                <button
                  type="button"
                  key={text}
                  onClick={event => {
                    const form = event.currentTarget.closest("form");
                    const area = form?.elements.namedItem("body");
                    if (area instanceof HTMLTextAreaElement) area.value = text;
                  }}
                >
                  {text.split(" — ")[0]}
                </button>
              ))}
            </div>
            <Field label="Canal">
              <input name="channel" defaultValue="general" required />
            </Field>
            <Field
              label="Nodo destino"
              hint="Déjalo vacío para difusión según la configuración del gateway."
            >
              <select name="nodeKey" defaultValue="">
                <option value="">Toda la malla / broadcast</option>
                {data.nodes.map(node => (
                  <option key={node.id} value={node.nodeKey}>
                    {node.name} · {node.nodeKey}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Incidente asociado">
              <select
                name="incidentId"
                defaultValue={initialIncidentId?.toString() ?? ""}
              >
                <option value="">Ninguno</option>
                {data.incidents.map(incident => (
                  <option key={incident.id} value={incident.id}>
                    {incident.publicId} · {incident.kind}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Prioridad">
              <select
                name="priority"
                defaultValue={initialIncidentId ? "high" : "normal"}
              >
                <option value="normal">Normal</option>
                <option value="high">Alta</option>
                <option value="critical">Crítica</option>
              </select>
            </Field>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button
              className="button-primary button-full"
              disabled={send.isPending}
            >
              <Send size={16} />
              {send.isPending ? "Guardando…" : "Guardar en cola del gateway"}
            </button>
            <p className="form-hint">
              Esta acción no transmite directamente. El gateway debe retirar el
              mensaje desde <code>/api/mesh/outbox</code> y devolver el ACK.
            </p>
          </form>
        </aside>
      </section>
    </>
  );
}

function ReleasesView({
  isAdmin,
  isAuthenticated,
  onNotice,
}: {
  isAdmin: boolean;
  isAuthenticated: boolean;
  onNotice: (message: string) => void;
}) {
  const [uploadOpen, setUploadOpen] = useState(false);
  const utils = trpc.useUtils();
  const allQuery = trpc.releases.listAll.useQuery(undefined, {
    enabled: isAdmin,
    retry: false,
  });
  const publicQuery = trpc.releases.publicList.useQuery(undefined, {
    enabled: !isAdmin,
  });
  const publish = trpc.releases.setPublished.useMutation();
  const remove = trpc.releases.remove.useMutation();
  const download = trpc.releases.download.useMutation();
  const rows = isAdmin ? (allQuery.data ?? []) : (publicQuery.data ?? []);
  const releasesLoading = isAdmin ? allQuery.isLoading : publicQuery.isLoading;
  const releasesError = isAdmin ? allQuery.error : publicQuery.error;
  const getFile = async (id: number, published = true) => {
    try {
      const result =
        isAdmin && !published
          ? await utils.releases.adminDownload.fetch({ id })
          : await download.mutateAsync({ id });
      window.location.assign(result.url);
    } catch (error) {
      onNotice(
        error instanceof Error ? error.message : "Descarga no disponible."
      );
    }
  };
  const toggle = async (id: number, published: boolean, artifactType: "apk" | "firmware") => {
    try {
      await publish.mutateAsync({ id, published });
      await Promise.all([
        utils.releases.listAll.invalidate(),
        utils.releases.publicList.invalidate(),
      ]);
      onNotice(
        published
          ? `${artifactType === "apk" ? "APK" : "Firmware"} publicado en el portal de descargas.`
          : `${artifactType === "apk" ? "APK" : "Firmware"} retirado del portal público; el archivo sigue en el historial administrativo.`
      );
    } catch (error) {
      onNotice(
        error instanceof Error
          ? error.message
          : "No fue posible cambiar la publicación."
      );
    }
  };
  const deleteRelease = async (id: number, version: string, artifactType: "apk" | "firmware") => {
    if (
      !window.confirm(
        `Se eliminará definitivamente ${artifactType === "apk" ? "la APK" : "el firmware"} ${version} y su archivo almacenado. ¿Continuar?`
      )
    )
      return;
    try {
      await remove.mutateAsync({ id });
      await Promise.all([
        utils.releases.listAll.invalidate(),
        utils.releases.publicList.invalidate(),
      ]);
      onNotice(`Versión ${version} eliminada.`);
    } catch (error) {
      onNotice(
        error instanceof Error ? error.message : "No fue posible eliminar."
      );
    }
  };
  return (
    <>
      <section className="workspace-panel">
        <div className="workspace-toolbar">
          <div>
            <strong>Repositorio de distribución</strong>
            <p>
              {isAdmin
                ? "Borradores, publicación e historial administrativo."
                : "Versiones publicadas para descarga."}
            </p>
          </div>
          {isAdmin ? (
            <button
              className="button-primary"
              onClick={() => setUploadOpen(true)}
            >
              <FileUp size={17} />
              Subir APK o firmware
            </button>
          ) : !isAuthenticated ? (
            <Link className="button-primary" to="/login">
              <KeyRound size={17} />
              Acceder para subir APK o firmware
            </Link>
          ) : (
            <span className="admin-only-note">Subida exclusiva del administrador</span>
          )}
        </div>
        <div className="admin-release-list">
          {releasesLoading && (
            <div className="console-loading" role="status">
              Consultando versiones almacenadas…
            </div>
          )}
          {releasesError && (
            <div className="inline-error" role="alert">
              No fue posible consultar las versiones: {releasesError.message}
              <button
                onClick={() =>
                  void (isAdmin ? allQuery.refetch() : publicQuery.refetch())
                }
              >
                Reintentar
              </button>
            </div>
          )}
          {rows.map(release => (
            <article key={release.id} className="admin-release">
              <div className="admin-release-main">
                <div>
                  <span
                    className={`channel-tag channel-tag--${release.channel}`}
                  >
                    {release.channel === "stable" ? "ESTABLE" : "BETA"}
                  </span>
                  <span
                    className={
                      release.published ? "published-tag" : "draft-tag"
                    }
                  >
                    {release.published ? "PUBLICADA" : "BORRADOR"}
                  </span>
                  <h2>{release.artifactType === "apk" ? "APK" : "Firmware"} · versión {release.version}</h2>
                  <code>{release.artifactType === "apk" ? "versionCode" : "build"} {release.versionCode}</code>
                </div>
                <p>{release.notes}</p>
                <div className="release-facts">
                  <span>
                    <FileBox size={14} />
                    {release.fileName}
                  </span>
                  <span>{formatBytes(release.size)}</span>
                  <span>{release.architecture}</span>
                  {release.targetPlatform && <span>{release.targetPlatform}</span>}
                  <span>{release.downloads} descargas</span>
                  <span>{formatDate(release.createdAt)}</span>
                </div>
                <div className="release-hash">
                  <span>SHA-256</span>
                  <code>{release.sha256}</code>
                  <CopyButton value={release.sha256} label="Copiar" />
                </div>
              </div>
              <div className="admin-release-actions">
                {(release.published || isAdmin) && (
                  <button
                    className="button-secondary"
                    onClick={() => getFile(release.id, release.published)}
                  >
                    <Download size={16} />
                    {release.published ? "Descargar" : `Revisar ${release.artifactType === "apk" ? "APK" : "firmware"}`}
                  </button>
                )}
                {isAdmin && (
                  <button
                    className="button-secondary"
                    onClick={() => toggle(release.id, !release.published, release.artifactType)}
                    disabled={publish.isPending}
                  >
                    {release.published ? "Retirar de público" : `Publicar ${release.artifactType === "apk" ? "APK" : "firmware"}`}
                  </button>
                )}
                {isAdmin && (
                  <button
                    className="danger-button"
                    onClick={() => deleteRelease(release.id, release.version, release.artifactType)}
                    disabled={remove.isPending}
                  >
                    <Trash2 size={15} />
                    Eliminar
                  </button>
                )}
              </div>
            </article>
          ))}
          {!rows.length && !releasesLoading && !releasesError && (
            <EmptyState
              icon={<FileUp size={30} />}
              title={
                isAdmin
                  ? "Sube la primera versión"
                  : "No hay versiones públicas"
              }
              action={
                isAdmin ? (
                  <button
                    className="button-primary"
                    onClick={() => setUploadOpen(true)}
                  >
                    <FileUp size={17} />
                    Seleccionar APK o firmware
                  </button>
                ) : undefined
              }
            >
              {isAdmin
                ? "El archivo quedará almacenado como borrador salvo que marques publicación inmediata."
                : "El administrador todavía no ha publicado archivos."}
            </EmptyState>
          )}
        </div>
      </section>
      <div className="info-callout">
        <ShieldCheck size={19} />
        <p>
          <strong>Integridad y cadena de custodia:</strong> el hash permite
          verificar que el archivo descargado coincide con el registrado. Antes
          de una distribución operacional deben comprobarse también la firma
          Android, versionCode/build, compatibilidad de plataforma y pruebas físicas. La carga se
          confirma por etapas y solo aparece en el historial después de
          verificar el objeto almacenado y persistir su registro.
        </p>
      </div>
      <UploadReleaseModal
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        onUploaded={onNotice}
      />
    </>
  );
}

export function IntegrationView({
  data,
  isAdmin,
  onNotice,
}: {
  data: OperationsData;
  isAdmin: boolean;
  onNotice: (message: string) => void;
}) {
  const [health, setHealth] = useState<"unknown" | "ok" | "error">("unknown");
  const [tokenName, setTokenName] = useState("");
  const [newToken, setNewToken] = useState("");
  const [tokenModalOpen, setTokenModalOpen] = useState(false);
  const [raspberryOpen, setRaspberryOpen] = useState(false);
  const tokensQuery = trpc.operations.tokens.list.useQuery(undefined, {
    enabled: isAdmin,
    retry: false,
  });
  const createToken = trpc.operations.tokens.create.useMutation();
  const revokeToken = trpc.operations.tokens.revoke.useMutation();
  const origin = window.location.origin;
  const checkHealth = async () => {
    try {
      const response = await fetch("/api/mesh/health");
      if (!response.ok) throw new Error();
      const result = await response.json();
      setHealth(result.ok ? "ok" : "error");
    } catch {
      setHealth("error");
    }
  };
  useEffect(() => {
    void checkHealth();
  }, []);
  const generate = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const result = await createToken.mutateAsync({ name: tokenName });
      setNewToken(result.token);
      setTokenModalOpen(true);
      setTokenName("");
      await tokensQuery.refetch();
    } catch (error) {
      onNotice(
        error instanceof Error
          ? error.message
          : "No fue posible crear la credencial."
      );
    }
  };
  const revoke = async (id: number, name: string) => {
    if (
      !window.confirm(
        `Revocar la credencial “${name}” interrumpirá su uso por el gateway. ¿Continuar?`
      )
    )
      return;
    await revokeToken.mutateAsync({ id });
    await tokensQuery.refetch();
    onNotice("Credencial revocada.");
  };
  const example = JSON.stringify(
    {
      type: "telemetry",
      nodeKey: "BASE-RAK-01",
      name: "Base C2",
      kind: "base",
      latitude: -35.6742,
      longitude: -71.7488,
      battery: 94,
      voltageMv: 4050,
      rssi: -78,
      snr: 6.5,
      hops: 0,
      protocol: "meshcore",
      isTest: true,
    },
    null,
    2
  );
  return (
    <>
      <section className="integration-grid">
        <div className="workspace-panel">
          <div className="panel-title">
            <div>
              <span>CONTRATO DE INTEGRACIÓN</span>
              <h2>Gateway Alerta Mesh</h2>
            </div>
            <span className={`health-tag health-${health}`}>
              <i />
              {health === "ok"
                ? "API DISPONIBLE"
                : health === "error"
                  ? "ERROR DE API"
                  : "COMPROBANDO"}
            </span>
          </div>
          <div className="integration-intro">
            <p>
              El gateway se autentica con una credencial revocable. La API
              persiste eventos y entrega mensajes salientes; no sustituye el
              firmware ni la lectura serial del nodo madre.
            </p>
            <div className="integration-actions">
              {isAdmin && (
                <button
                  className="button-primary"
                  onClick={() => setRaspberryOpen(true)}
                >
                  <Server size={16} />
                  Conectar Raspberry
                </button>
              )}
              <button className="button-secondary" onClick={checkHealth}>
                <RefreshCw size={15} />
                Comprobar API
              </button>
            </div>
          </div>
          <div className="endpoint-list">
            {[
              [
                "POST",
                "/api/mesh/ingest",
                "Telemetría, incidentes, mensajes entrantes y ACK.",
              ],
              [
                "GET",
                "/api/mesh/outbox",
                "Retira mensajes pendientes para transmisión por la malla.",
              ],
              [
                "POST",
                "/api/mesh/outbox/{id}/ack",
                "Confirma entrega o informa fallo de un mensaje saliente.",
              ],
              [
                "GET",
                "/api/mesh/health",
                "Comprueba disponibilidad sin exponer datos operativos.",
              ],
              [
                "GET",
                "/api/mesh/handshake",
                "Confirma red y credencial del Raspberry; requiere autenticación.",
              ],
            ].map(([method, path, description]) => (
              <div key={`${method}-${path}`}>
                <span>{method}</span>
                <div>
                  <code>{path}</code>
                  <p>{description}</p>
                </div>
                <CopyButton value={`${origin}${path}`} label="Copiar URL" />
              </div>
            ))}
          </div>
          <div className="code-example">
            <div>
              <span>EJEMPLO · TELEMETRÍA MARCADA COMO ENSAYO</span>
              <CopyButton value={example} label="Copiar JSON" />
            </div>
            <pre>{example}</pre>
            <p>
              Autenticación:{" "}
              <code>Authorization: Bearer &lt;credencial-del-gateway&gt;</code>
            </p>
          </div>
        </div>
        <aside className="gateway-guide">
          <div className="panel-title">
            <div>
              <span>SECUENCIA EXTREMO A EXTREMO</span>
              <h2>Cómo se conecta</h2>
            </div>
            <Antenna size={18} />
          </div>
          <ol>
            {[
              [
                "1",
                "Recibir",
                "El nodo madre recibe LoRa y entrega el paquete por USB serial.",
              ],
              [
                "2",
                "Normalizar",
                "El servicio puente valida IDs, convierte unidades y controla duplicados.",
              ],
              [
                "3",
                "Persistir",
                "Envía el evento a /ingest. Si no hay enlace, conserva una cola local.",
              ],
              [
                "4",
                "Coordinar",
                "La consola actualiza mapa, incidentes, telemetría y bitácora.",
              ],
              [
                "5",
                "Confirmar",
                "El gateway retira /outbox, transmite y devuelve el ACK real.",
              ],
            ].map(([number, title, text]) => (
              <li key={number}>
                <span>{number}</span>
                <div>
                  <strong>{title}</strong>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="gateway-warning">
            <Server size={18} />
            <p>
              Para C2 totalmente offline, despliega la consola y la base de
              datos en el mismo servidor local. El alojamiento remoto sirve para
              respaldo y distribución, no garantiza continuidad sin internet.
            </p>
          </div>
        </aside>
      </section>

      <section className="workspace-panel gateway-setup">
        <div className="panel-title">
          <div>
            <span>PUESTA EN MARCHA</span>
            <h2>Conectar el dashboard a los nodos</h2>
          </div>
          <Waypoints size={18} />
        </div>
        <ol>
          <li>
            <span>01</span>
            <div>
              <strong>Publica y comprueba el dashboard</strong>
              <p>
                Usa la dirección HTTPS de la versión publicada y pulsa
                “Comprobar API”. En una instalación local, utiliza en su lugar
                la IP del servidor C2 accesible desde el gateway.
              </p>
            </div>
          </li>
          <li>
            <span>02</span>
            <div>
              <strong>Conecta el nodo madre por USB</strong>
              <p>
                Conecta el RAK/WisBlock a una Raspberry Pi o miniPC. Identifica
                el puerto, habitualmente /dev/ttyUSB0 o /dev/ttyACM0, y concede
                al servicio permiso de lectura y escritura.
              </p>
            </div>
          </li>
          <li>
            <span>03</span>
            <div>
              <strong>Instala el adaptador serial del firmware</strong>
              <p>
                Configura MeshCore o Meshtastic para emitir paquetes por serial.
                El adaptador debe convertirlos al JSON del contrato, conservar
                IDs únicos, validar coordenadas y mantener una cola local ante
                cortes. Este adaptador depende del firmware utilizado.
              </p>
            </div>
          </li>
          <li>
            <span>04</span>
            <div>
              <strong>Crea una credencial por instalación</strong>
              <p>
                Usa “Conectar Raspberry” para generar la configuración y validar
                el handshake, o crea una credencial en “Credenciales del
                gateway”. Nunca la incorpores al firmware, la APK o un
                repositorio.
              </p>
            </div>
          </li>
          <li>
            <span>05</span>
            <div>
              <strong>Envía primero telemetría de ensayo</strong>
              <p>
                Publica un paquete con isTest:true a /api/mesh/ingest. Comprueba
                que el nodo aparece en “Nodos y telemetría” y que los duplicados
                no generan registros repetidos. Después valida un incidente y un
                mensaje entrante.
              </p>
            </div>
          </li>
          <li>
            <span>06</span>
            <div>
              <strong>Verifica el retorno y el ACK</strong>
              <p>
                Crea un mensaje saliente, retira /api/mesh/outbox, transmítelo
                por el nodo madre y devuelve /ack solo cuando exista una
                confirmación real. “Retirado por gateway” no significa “recibido
                en destino”.
              </p>
            </div>
          </li>
        </ol>
        <div className="gateway-config-example">
          <span>CONFIGURACIÓN MÍNIMA DEL GATEWAY</span>
          <pre>{`ALERTA_MESH_URL=<URL_HTTPS_DEL_DASHBOARD>\nALERTA_MESH_KEY=<CREDENCIAL_DEL_GATEWAY>\nSERIAL_PORT=/dev/ttyUSB0`}</pre>
        </div>
        <p className="form-hint">
          La API ya está implementada; la lectura USB y la transmisión LoRa
          requieren el servicio puente instalado en el equipo local y una prueba
          con el firmware y los nodos físicos.
        </p>
      </section>

      <section className="integration-lower">
        <div className="workspace-panel">
          <div className="panel-title">
            <div>
              <span>SEGURIDAD DE ACCESO</span>
              <h2>Credenciales del gateway</h2>
            </div>
            <KeyRound size={18} />
          </div>
          {isAdmin ? (
            <>
              <form className="token-form" onSubmit={generate}>
                <input
                  value={tokenName}
                  onChange={event => setTokenName(event.target.value)}
                  required
                  minLength={3}
                  placeholder="Ej.: Gateway Villa Alegre"
                  aria-label="Nombre de la credencial"
                />
                <button
                  className="button-primary"
                  disabled={createToken.isPending}
                >
                  <Plus size={16} />
                  Crear credencial
                </button>
              </form>
              <div className="token-list">
                {tokensQuery.data?.map(token => (
                  <div key={token.id}>
                    <span
                      className={`node-state ${token.active ? "online" : "offline"}`}
                    >
                      <i />
                      {token.active ? "Activa" : "Revocada"}
                    </span>
                    <div>
                      <strong>{token.name}</strong>
                      <code>{token.prefix}••••••••</code>
                    </div>
                    <span>Último uso: {relativeTime(token.lastUsedAt)}</span>
                    {token.active && (
                      <button
                        className="danger-button"
                        onClick={() => revoke(token.id, token.name)}
                      >
                        Revocar
                      </button>
                    )}
                  </div>
                ))}
                {!tokensQuery.data?.length && (
                  <p className="empty-line">
                    No hay credenciales. Crea una para cada gateway o
                    instalación.
                  </p>
                )}
              </div>
            </>
          ) : (
            <EmptyState
              icon={<ShieldCheck size={26} />}
              title="Administración restringida"
            >
              Solo el administrador puede crear o revocar credenciales. La API
              pública de salud sí está disponible.
            </EmptyState>
          )}
        </div>
        <div className="workspace-panel">
          <div className="panel-title">
            <div>
              <span>AUDITORÍA</span>
              <h2>Actividad reciente</h2>
            </div>
            <Clock3 size={18} />
          </div>
          <div className="audit-list">
            {data.activity.slice(0, 12).map(row => (
              <div key={row.id}>
                <span />
                <div>
                  <strong>
                    {row.action} · {row.entity}
                  </strong>
                  <p>{row.detail || "Sin detalle adicional"}</p>
                </div>
                <time>{formatDate(row.createdAt)}</time>
              </div>
            ))}
            {!data.activity.length && (
              <p className="empty-line">
                Las acciones administrativas y operativas aparecerán aquí.
              </p>
            )}
          </div>
        </div>
      </section>
      <RaspberryConnectionModal
        open={raspberryOpen}
        onOpenChange={setRaspberryOpen}
      />
      <Modal
        open={tokenModalOpen}
        onOpenChange={setTokenModalOpen}
        title="Guarda la credencial ahora"
        description="Por seguridad, solo se almacena su hash. El valor completo no podrá recuperarse después de cerrar esta ventana."
      >
        <div className="new-token-box">
          <code>{newToken}</code>
          <CopyButton value={newToken} label="Copiar credencial" />
        </div>
        <p className="form-hint">
          Configúrala como variable secreta en el gateway. Nunca la incorpores
          al código fuente, a la APK ni a un repositorio público.
        </p>
        <button
          className="button-primary button-full"
          onClick={() => setTokenModalOpen(false)}
        >
          Ya guardé la credencial
        </button>
      </Modal>
    </>
  );
}
