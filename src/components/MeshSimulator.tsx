import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import {
  Circle,
  MapContainer,
  Marker,
  Polyline,
  ScaleControl,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from "react-leaflet";
import {
  Crosshair,
  Download,
  Hand,
  MapPinPlus,
  Network,
  RadioTower,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { simulationSchema, type SimulationNode } from "@contracts/simulation";
import MapLayerControl from "@/components/MapLayerControl";
import { mapLayers, type MapLayerId } from "@/lib/map-layers";
import { trpc } from "@/providers/trpc";
import "@/simulator.css";

type Tool = "add" | "move" | "inspect";
type LatLng = { lat: number; lng: number };

const DEFAULT_CENTER: [number, number] = [-35.6742, -71.7488];
const ranges: Record<SimulationNode["kind"], number> = {
  base: 5000,
  repeater: 4000,
  point: 1500,
  mobile: 1000,
};
const kindNames: Record<SimulationNode["kind"], string> = {
  base: "Estación base",
  repeater: "Repetidor",
  point: "Punto de encuentro",
  mobile: "Unidad móvil",
};

function distanceMeters(a: SimulationNode, b: SimulationNode) {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLon = (b.longitude - a.longitude) * rad;
  const lat1 = a.latitude * rad;
  const lat2 = b.latitude * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function nodeIcon(kind: SimulationNode["kind"], selected: boolean) {
  return L.divIcon({
    className: "simulation-marker-wrap",
    html: `<span class="simulation-marker simulation-marker--${kind}${selected ? " is-selected" : ""}"><i></i></span>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });
}

function MapEvents({
  tool,
  onAdd,
}: {
  tool: Tool;
  onAdd: (point: LatLng) => void;
}) {
  useMapEvents({
    click(event) {
      if (tool === "add") onAdd(event.latlng);
    },
  });
  return null;
}

function FitScenario({
  nodes,
  request,
}: {
  nodes: SimulationNode[];
  request: number;
}) {
  const map = useMap();
  useEffect(() => {
    if (!request) return;
    if (!nodes.length) {
      map.setView(DEFAULT_CENTER, 12);
      return;
    }
    if (nodes.length === 1) {
      map.setView([nodes[0].latitude, nodes[0].longitude], 14);
      return;
    }
    map.fitBounds(
      nodes.map(node => [node.latitude, node.longitude] as [number, number]),
      { padding: [60, 60], maxZoom: 14 }
    );
  }, [request, map, nodes]);
  return null;
}

export default function MeshSimulator({
  onNotice,
  publicMode = false,
}: {
  onNotice?: (message: string) => void;
  publicMode?: boolean;
}) {
  const query = trpc.simulation.get.useQuery(undefined, {
    retry: false,
    enabled: !publicMode,
  });
  const save = trpc.simulation.save.useMutation();
  const clearRemote = trpc.simulation.clear.useMutation();
  const [nodes, setNodes] = useState<SimulationNode[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>("add");
  const [layer, setLayer] = useState<MapLayerId>("light");
  const [showCoverage, setShowCoverage] = useState(true);
  const [showLinks, setShowLinks] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [fitRequest, setFitRequest] = useState(0);
  const [error, setError] = useState("");
  const initialized = useRef(false);
  const importInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (publicMode || !query.data || initialized.current) return;
    setNodes(query.data.scenario.nodes);
    initialized.current = true;
  }, [query.data, publicMode]);

  const selected = nodes.find(node => node.id === selectedId) ?? null;
  const links = useMemo(() => {
    const result: { key: string; a: SimulationNode; b: SimulationNode }[] = [];
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const a = nodes[i];
        const b = nodes[j];
        if (distanceMeters(a, b) <= Math.min(a.rangeMeters, b.rangeMeters))
          result.push({ key: `${a.id}-${b.id}`, a, b });
      }
    }
    return result;
  }, [nodes]);
  const stats = useMemo(() => {
    const parent = new Map(nodes.map(node => [node.id, node.id]));
    const root = (id: string): string => {
      const value = parent.get(id) ?? id;
      if (value === id) return id;
      const next = root(value);
      parent.set(id, next);
      return next;
    };
    links.forEach(({ a, b }) => parent.set(root(a.id), root(b.id)));
    const linked = new Set(links.flatMap(link => [link.a.id, link.b.id]));
    return {
      links: links.length,
      isolated: nodes.filter(node => !linked.has(node.id)).length,
      components: new Set(nodes.map(node => root(node.id))).size,
    };
  }, [nodes, links]);
  const selectedLinkCount = selected
    ? links.filter(link => link.a.id === selected.id || link.b.id === selected.id).length
    : 0;
  const selectedAreaKm2 = selected
    ? (Math.PI * selected.rangeMeters ** 2) / 1_000_000
    : 0;

  const edit = (id: string, patch: Partial<SimulationNode>) => {
    setNodes(current =>
      current.map(node => (node.id === id ? { ...node, ...patch } : node))
    );
    setDirty(true);
  };
  const addNode = ({ lat, lng }: LatLng) => {
    if (nodes.length >= 150) {
      setError("El escenario admite un máximo de 150 nodos.");
      return;
    }
    const kind: SimulationNode["kind"] = "repeater";
    const id = crypto.randomUUID();
    const node: SimulationNode = {
      id,
      name: `SIM-${String(nodes.length + 1).padStart(2, "0")}`,
      kind,
      latitude: Number(lat.toFixed(7)),
      longitude: Number(lng.toFixed(7)),
      rangeMeters: ranges[kind],
    };
    setNodes(current => [...current, node]);
    setSelectedId(id);
    setDirty(true);
    setError("");
  };
  const removeSelected = () => {
    if (!selected) return;
    if (!window.confirm(`¿Eliminar ${selected.name} del escenario?`)) return;
    setNodes(current => current.filter(node => node.id !== selected.id));
    setSelectedId(null);
    setDirty(true);
  };
  const saveScenario = async () => {
    setError("");
    try {
      const result = await save.mutateAsync({ nodes });
      setDirty(false);
      onNotice?.(
        `Escenario guardado de forma privada: ${result.nodes} nodo${result.nodes === 1 ? "" : "s"} simulado${result.nodes === 1 ? "" : "s"}.`
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "No fue posible guardar."
      );
    }
  };
  const clearScenario = async () => {
    if (!nodes.length) return;
    if (
      !window.confirm(
        publicMode
          ? "Se vaciará el escenario visible en este navegador. ¿Continuar?"
          : "Se eliminará el escenario simulado guardado. Los nodos operativos no serán modificados. ¿Continuar?"
      )
    )
      return;
    try {
      if (!publicMode) await clearRemote.mutateAsync();
      setNodes([]);
      setSelectedId(null);
      setDirty(false);
      setError("");
      onNotice?.("Escenario de simulación eliminado.");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "No fue posible eliminar."
      );
    }
  };
  const exportScenario = () => {
    const blob = new Blob([JSON.stringify({ nodes }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "alerta-mesh-escenario.json";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importScenario = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    try {
      if (file.size > 1024 * 1024) throw new Error("El escenario JSON supera el máximo de 1 MB.");
      const parsed = simulationSchema.safeParse(JSON.parse(await file.text()));
      if (!parsed.success)
        throw new Error("El JSON no contiene un escenario válido. Exporta uno desde este simulador para revisar su estructura.");
      setNodes(parsed.data.nodes);
      setSelectedId(null);
      setDirty(true);
      setFitRequest(value => value + 1);
      onNotice?.(`Escenario importado: ${parsed.data.nodes.length} nodos simulados.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible importar el escenario.");
    } finally {
      if (importInput.current) importInput.current.value = "";
    }
  };

  return (
    <section className="simulator-shell">
      <div className="simulator-notice" role="note">
        <Network size={19} />
        <p>
          <strong>Simulación geométrica, no medición radioeléctrica.</strong> Los radios y enlaces se estiman por distancia y alcance bidireccional. No incorporan relieve, potencia, antena, interferencia ni propagación LoRa real; tampoco representan RSSI, SNR, PDR o latencia. Valida el diseño en terreno.
        </p>
      </div>
      <div className="simulator-layout">
        <div className="simulator-map-panel">
          <div className="simulator-toolbar" aria-label="Herramientas del mapa">
            <button
              className={tool === "add" ? "active" : ""}
              onClick={() => setTool("add")}
              title="Agregar un nodo al hacer clic en el mapa"
            >
              <MapPinPlus size={17} /> Agregar
            </button>
            <button
              className={tool === "move" ? "active" : ""}
              onClick={() => setTool("move")}
              title="Arrastrar nodos para cambiar su posición"
            >
              <Hand size={17} /> Mover
            </button>
            <button
              className={tool === "inspect" ? "active" : ""}
              onClick={() => setTool("inspect")}
              title="Recorrer el mapa y seleccionar nodos"
            >
              <Crosshair size={17} /> Explorar
            </button>
            <button onClick={() => setFitRequest(value => value + 1)}>
              <RadioTower size={17} /> Centrar red
            </button>
          </div>
          <div className={`simulator-map simulator-tool-${tool}`}>
            {query.isLoading && (
              <div className="simulator-loading">Cargando escenario…</div>
            )}
            <MapContainer
              center={DEFAULT_CENTER}
              zoom={12}
              scrollWheelZoom
              doubleClickZoom={false}
              className="simulator-map-canvas"
            >
              <TileLayer
                key={layer}
                attribution={mapLayers[layer].attribution}
                url={mapLayers[layer].url}
              />
              <MapEvents tool={tool} onAdd={addNode} />
              <FitScenario nodes={nodes} request={fitRequest} />
              <ScaleControl position="bottomleft" imperial={false} />
              {showLinks &&
                links.map(link => (
                  <Polyline
                    key={link.key}
                    positions={[
                      [link.a.latitude, link.a.longitude],
                      [link.b.latitude, link.b.longitude],
                    ]}
                    pathOptions={{
                      interactive: false,
                      color: "#087f8c",
                      weight: 2,
                      opacity: 0.68,
                      dashArray: "7 8",
                    }}
                  />
                ))}
              {showCoverage &&
                nodes.map(node => (
                  <Circle
                    key={`coverage-${node.id}`}
                    center={[node.latitude, node.longitude]}
                    radius={node.rangeMeters}
                    pathOptions={{
                      interactive: false,
                      color: node.id === selectedId ? "#ff5a1f" : "#087f8c",
                      weight: node.id === selectedId ? 2 : 1,
                      fillColor: "#087f8c",
                      fillOpacity: node.id === selectedId ? 0.09 : 0.045,
                      opacity: 0.52,
                    }}
                  />
                ))}
              {nodes.map(node => (
                <Marker
                  key={node.id}
                  position={[node.latitude, node.longitude]}
                  icon={nodeIcon(node.kind, node.id === selectedId)}
                  draggable={tool === "move"}
                  eventHandlers={{
                    click: () => setSelectedId(node.id),
                    dragend: event => {
                      const point = event.target.getLatLng();
                      edit(node.id, {
                        latitude: Number(point.lat.toFixed(7)),
                        longitude: Number(point.lng.toFixed(7)),
                      });
                    },
                  }}
                >
                  <Tooltip direction="top" offset={[0, -14]}>
                    {node.name} · {(node.rangeMeters / 1000).toFixed(1)} km
                  </Tooltip>
                </Marker>
              ))}
            </MapContainer>
            <MapLayerControl value={layer} onChange={setLayer} />
          </div>
          <div className="simulator-map-help">
            {tool === "add"
              ? "Haz clic en cualquier punto del mapa para agregar un repetidor. Arrastra el fondo para desplazarte y usa la rueda o los controles para zoom."
              : tool === "move"
                ? "Arrastra cada marcador para recalcular cobertura y enlaces. El fondo del mapa también puede desplazarse."
                : "Selecciona un marcador para editar su nombre, tipo y alcance."}
          </div>
        </div>

        <aside className="simulator-sidebar">
          <div className="simulator-stats">
            <div>
              <span>NODOS</span>
              <strong>{nodes.length}</strong>
            </div>
            <div>
              <span>ENLACES</span>
              <strong>{stats.links}</strong>
            </div>
            <div>
              <span>AISLADOS</span>
              <strong>{stats.isolated}</strong>
            </div>
            <div>
              <span>COMPONENTES</span>
              <strong>{stats.components}</strong>
            </div>
          </div>
          <div className="simulator-visibility">
            <label>
              <input
                type="checkbox"
                checked={showCoverage}
                onChange={event => setShowCoverage(event.target.checked)}
              />
              Mostrar radio circular aproximado
            </label>
            <label>
              <input
                type="checkbox"
                checked={showLinks}
                onChange={event => setShowLinks(event.target.checked)}
              />
              Mostrar enlaces posibles
            </label>
          </div>
          <div className="simulator-editor">
            <span>NODO SELECCIONADO</span>
            {selected ? (
              <>
                <label>
                  Nombre
                  <input
                    value={selected.name}
                    minLength={2}
                    maxLength={80}
                    onChange={event =>
                      edit(selected.id, { name: event.target.value })
                    }
                  />
                </label>
                <label>
                  Tipo
                  <select
                    value={selected.kind}
                    onChange={event => {
                      const kind = event.target.value as SimulationNode["kind"];
                      edit(selected.id, { kind, rangeMeters: ranges[kind] });
                    }}
                  >
                    {Object.entries(kindNames).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Alcance radial: {(selected.rangeMeters / 1000).toFixed(1)} km
                  <input
                    type="range"
                    min="100"
                    max="10000"
                    step="100"
                    value={Math.min(selected.rangeMeters, 10000)}
                    onChange={event =>
                      edit(selected.id, {
                        rangeMeters: Number(event.target.value),
                      })
                    }
                  />
                </label>
                <label>
                  Alcance exacto en metros
                  <input
                    type="number"
                    min="50"
                    max="50000"
                    step="50"
                    value={selected.rangeMeters}
                    onChange={event =>
                      edit(selected.id, {
                        rangeMeters: Number(event.target.value),
                      })
                    }
                  />
                </label>
                <div className="simulator-node-metrics" aria-label="Indicadores geométricos del nodo">
                  <div>
                    <span>ÁREA CIRCULAR APROX.</span>
                    <strong>{selectedAreaKm2.toLocaleString("es-CL", { maximumFractionDigits: 2 })} km²</strong>
                    <small>πr² · no es cobertura medida</small>
                  </div>
                  <div>
                    <span>ENLACES POSIBLES</span>
                    <strong>{selectedLinkCount}</strong>
                    <small>Por distancia y alcance bidireccional</small>
                  </div>
                  <div>
                    <span>ESTADO GEOMÉTRICO</span>
                    <strong>{selectedLinkCount ? "Conectado" : "Aislado"}</strong>
                    <small>{selectedLinkCount ? "Tiene al menos un enlace posible" : "Sin enlaces bajo estos supuestos"}</small>
                  </div>
                </div>
                <p className="simulator-coordinates">
                  {selected.latitude.toFixed(6)},{" "}
                  {selected.longitude.toFixed(6)}
                </p>
                <button className="danger-button" onClick={removeSelected}>
                  <Trash2 size={15} /> Eliminar nodo
                </button>
              </>
            ) : (
              <p className="simulator-empty">
                Agrega un nodo o selecciona un marcador para configurarlo.
              </p>
            )}
          </div>
          {(error || query.error) && (
            <p className="form-error" role="alert">
              {error || query.error?.message}
            </p>
          )}
          <div className="simulator-actions">
            {!publicMode && (
              <button
                className="button-primary"
                onClick={saveScenario}
                disabled={save.isPending || !dirty}
              >
                <Save size={16} />
                {save.isPending
                  ? "Guardando…"
                  : dirty
                    ? "Guardar escenario"
                    : "Escenario guardado"}
              </button>
            )}
            <button
              className="button-secondary"
              onClick={exportScenario}
              disabled={!nodes.length}
            >
              <Download size={16} /> Exportar JSON
            </button>
            <button className="button-secondary" onClick={() => importInput.current?.click()}>
              <Upload size={16} /> Importar JSON
            </button>
            <input
              ref={importInput}
              className="simulator-import-input"
              type="file"
              hidden
              accept=".json,application/json"
              onChange={event => void importScenario(event.target.files?.[0])}
            />
            <button
              className="button-text"
              onClick={clearScenario}
              disabled={!nodes.length || clearRemote.isPending}
            >
              Limpiar simulación
            </button>
          </div>
          <p className="simulator-privacy">
            {publicMode
              ? "Modo público: el escenario no se guarda en el servidor. Exporta el JSON para conservarlo o impórtalo después; los nodos operativos no se modifican."
              : "El escenario se guarda de forma privada por usuario y no modifica los nodos ni incidentes operativos."}
          </p>
        </aside>
      </div>
    </section>
  );
}
