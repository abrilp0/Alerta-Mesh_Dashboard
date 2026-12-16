import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Crosshair,
  Download,
  FileJson,
  FileUp,
  Layers3,
  MapPin,
  PanelLeft,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import ExperimentalMap, {
  experimentalBaseLayers,
  type ExperimentalBaseLayer,
} from "@/components/ExperimentalMap";
import {
  trl3Data,
  trl3KindLabels,
  type Trl3Feature,
  type Trl3Kind,
} from "@/data/trl3";
import MapExcelImport from "@/components/MapExcelImport";
import { formatDate } from "@/lib/format";
import { trpc } from "@/providers/trpc";
import type { ExperimentalMapMetadata } from "@contracts/map";

const fallbackMetadata: ExperimentalMapMetadata = {
  sourceType: "kml",
  sourceFileName: "Nodos - experimentos Alerta Mesh.kml",
  importedAt: null,
  rowCount: trl3Data.features.length,
  sha256: null,
};

const allLayers: Record<Trl3Kind, boolean> = {
  node: true,
  test: true,
  link: true,
  area: true,
};

const geometryLabels: Record<Trl3Feature["geometry"]["type"], string> = {
  Point: "Punto",
  LineString: "Línea",
  Polygon: "Polígono",
  MultiPoint: "Multipunto",
  MultiLineString: "Multilínea",
  MultiPolygon: "Multipolígono",
  GeometryCollection: "Colección",
};

function pointText(feature: Trl3Feature) {
  if (feature.geometry.type !== "Point") return "";
  const [longitude, latitude] = feature.geometry.coordinates;
  return `${latitude.toFixed(7)}, ${longitude.toFixed(7)}`;
}

function associatedId(feature: Trl3Feature) {
  const number = feature.properties.testNumber;
  if (!number) return null;
  if (feature.properties.kind === "link") return `prueba-${number}`;
  if (feature.properties.kind === "test") return `enlace-${number}`;
  return null;
}

export default function ExperimentalWorkspace({
  compact = false,
}: {
  compact?: boolean;
}) {
  const [layers, setLayers] = useState<Record<Trl3Kind, boolean>>(allLayers);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("nodo-a");
  const [baseLayer, setBaseLayer] = useState<ExperimentalBaseLayer>("dark");
  const [fitNonce, setFitNonce] = useState(0);
  const [listOpen, setListOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const mapQuery = trpc.map.active.useQuery(undefined, { retry: false });
  const utils = trpc.useUtils();
  const data = mapQuery.data?.data ?? trl3Data;
  const metadata = mapQuery.data?.metadata ?? fallbackMetadata;
  const dataSignature = `${metadata.sourceType}:${metadata.sha256 ?? "kml"}:${metadata.rowCount}`;

  useEffect(() => {
    if (!data.features.some(feature => feature.id === selectedId))
      setSelectedId(data.features[0]?.properties.id ?? "");
    setFitNonce(value => value + 1);
  }, [dataSignature]);

  const stats = useMemo(
    () =>
      (["node", "test", "link", "area"] as Trl3Kind[]).map(kind => ({
        kind,
        count: data.features.filter(feature => feature.properties.kind === kind).length,
      })),
    [data]
  );
  const selected = data.features.find(feature => feature.id === selectedId);
  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("es");
    if (!needle) return data.features;
    return data.features.filter(feature =>
      [
        feature.properties.name,
        feature.properties.originalName,
        feature.properties.description,
        feature.properties.folder,
      ]
        .join(" ")
        .toLocaleLowerCase("es")
        .includes(needle)
    );
  }, [query, data]);
  const mapFeatures = filtered.filter(feature => layers[feature.properties.kind]);
  const linkedId = selected ? associatedId(selected) : null;

  const selectFeature = (id: string) => {
    const feature = data.features.find(item => item.id === id);
    if (!feature) return;
    setSelectedId(id);
    setCopied(false);
    setLayers(current => ({ ...current, [feature.properties.kind]: true }));
    setListOpen(false);
  };

  const reset = () => {
    setLayers(allLayers);
    setQuery("");
    setSelectedId(data.features[0]?.properties.id ?? "");
    setFitNonce(value => value + 1);
  };

  const copyCoordinates = async () => {
    if (!selected) return;
    await navigator.clipboard.writeText(pointText(selected));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const downloadCurrent = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/geo+json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `Alerta_Mesh_mapa_${metadata.sourceType}_${new Date().toISOString().slice(0, 10)}.geojson`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="experimental-module">
      <div className="experimental-data-bar">
        <div>
          <span className={`dataset-source dataset-source--${metadata.sourceType}`}>
            {metadata.sourceType === "excel" ? "EXCEL ACTIVO" : "KML DOCUMENTAL"}
          </span>
          <p>
            <strong>{metadata.sourceFileName}</strong>
            <small>
              {metadata.rowCount} geometrías
              {metadata.importedAt ? ` · actualizado ${formatDate(metadata.importedAt)}` : " · fuente original del ensayo"}
              {mapQuery.isLoading ? " · comprobando actualizaciones…" : ""}
              {mapQuery.error ? " · API no disponible; se muestra el respaldo KML" : ""}
            </small>
          </p>
        </div>
        <button className="map-excel-open" onClick={() => setImportOpen(true)}>
          <FileUp size={16} /> Actualizar con Excel
        </button>
      </div>
      <div className={`experimental-workspace ${compact ? "is-compact" : ""}`}>
      {listOpen && (
        <button
          className="experimental-list-backdrop"
          onClick={() => setListOpen(false)}
          aria-label="Cerrar capas"
        />
      )}
      <aside className={`experimental-layers ${listOpen ? "is-open" : ""}`}>
        <div className="workspace-panel-heading">
          <div>
            <Layers3 size={16} />
            <strong>CAPAS DEL ENSAYO</strong>
          </div>
          <button onClick={reset} title="Restablecer mapa" aria-label="Restablecer mapa">
            <RotateCcw size={15} />
          </button>
          <button
            className="experimental-close-list"
            onClick={() => setListOpen(false)}
            aria-label="Cerrar panel"
          >
            <X size={17} />
          </button>
        </div>
        <div className="experimental-layer-options">
          {stats.map(({ kind, count }) => (
            <label key={kind} className={`layer-check layer-check--${kind}`}>
              <input
                type="checkbox"
                checked={layers[kind]}
                onChange={() =>
                  setLayers(current => ({ ...current, [kind]: !current[kind] }))
                }
              />
              <span className="layer-check-mark"><Check size={11} /></span>
              <span>{trl3KindLabels[kind]}</span>
              <b>{String(count).padStart(2, "0")}</b>
            </label>
          ))}
        </div>
        <label className="experimental-search">
          <Search size={15} />
          <input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Buscar nodo o prueba…"
            aria-label="Buscar en el campo experimental"
          />
          {query && (
            <button onClick={() => setQuery("")} aria-label="Limpiar búsqueda">
              <X size={14} />
            </button>
          )}
        </label>
        <div className="experimental-result-count">
          <span>REGISTROS {metadata.sourceType.toUpperCase()}</span>
          <b>{filtered.length} / {data.features.length}</b>
        </div>
        <div className="experimental-feature-list" role="list">
          {filtered.map(feature => (
            <button
              key={feature.id}
              className={`experimental-feature-row ${selectedId === feature.id ? "is-active" : ""} ${!layers[feature.properties.kind] ? "is-muted" : ""}`}
              onClick={() => selectFeature(feature.properties.id)}
              role="listitem"
            >
              <span className={`feature-kind-dot feature-kind-dot--${feature.properties.kind}`} />
              <span>
                <strong>{feature.properties.name}</strong>
                <small>
                  {feature.properties.kind === "link"
                    ? `${feature.properties.distanceMeters} m · geodésica`
                    : feature.properties.kind === "area"
                      ? "Área delimitada"
                      : feature.properties.folder === "Nodos"
                        ? "Infraestructura fija"
                        : "Punto móvil TRL3"}
                </small>
              </span>
            </button>
          ))}
          {!filtered.length && (
            <div className="experimental-empty-search">
              <Search size={22} />
              <strong>Sin coincidencias</strong>
              <span>Prueba con “Nodo A”, “Prueba 7” o “Cobertura”.</span>
            </div>
          )}
        </div>
      </aside>

      <section className="experimental-map-panel" aria-label="Visor cartográfico">
        <div className="experimental-map-toolbar">
          <button
            className="experimental-open-list"
            onClick={() => setListOpen(true)}
            aria-label="Abrir capas y registros"
          >
            <PanelLeft size={17} />
          </button>
          <div className="experimental-base-switch" aria-label="Mapa base">
            {(Object.keys(experimentalBaseLayers) as ExperimentalBaseLayer[]).map(id => (
              <button
                key={id}
                className={baseLayer === id ? "is-active" : ""}
                onClick={() => setBaseLayer(id)}
                aria-pressed={baseLayer === id}
              >
                {experimentalBaseLayers[id].label}
              </button>
            ))}
          </div>
          <button
            className="experimental-fit"
            onClick={() => setFitNonce(value => value + 1)}
            title="Centrar campo experimental"
          >
            <Crosshair size={15} />
            <span>Centrar ensayo</span>
          </button>
        </div>
        <div className="experimental-map-frame">
          <ExperimentalMap
            features={mapFeatures}
            selected={selected}
            baseLayer={baseLayer}
            fitNonce={fitNonce}
            onSelect={selectFeature}
          />
          <div className="experimental-map-readout">
            <span><i /> TRL3 · CAMPO EXPERIMENTAL</span>
            <b>{mapFeatures.length} geometrías visibles</b>
          </div>
          {!mapFeatures.length && (
            <div className="experimental-map-empty">
              <Layers3 size={28} />
              <strong>No hay capas visibles</strong>
              <button onClick={reset}>Restablecer visualización</button>
            </div>
          )}
        </div>
        <div className="experimental-map-legend">
          <span><i className="legend-node" /> Nodo fijo</span>
          <span><i className="legend-test" /> Prueba móvil</span>
          <span><i className="legend-link" /> Enlace</span>
          <span><i className="legend-area" /> Área</span>
          <small>La cartografía base requiere conexión a internet.</small>
        </div>
      </section>

      <aside className="experimental-inspector">
        <div className="workspace-panel-heading">
          <div>
            <MapPin size={16} />
            <strong>FICHA DEL REGISTRO</strong>
          </div>
          <span>{selected ? geometryLabels[selected.geometry.type] : "—"}</span>
        </div>
        {selected && (
          <div className="experimental-selected" key={selected.id}>
            <p className={`experimental-selected-kind kind-${selected.properties.kind}`}>
              {trl3KindLabels[selected.properties.kind].toUpperCase()}
            </p>
            <h3>{selected.properties.name}</h3>
            <p>{selected.properties.description}</p>
            <dl>
              {selected.properties.testNumber && (
                <div>
                  <dt>Ensayo asociado</dt>
                  <dd>Prueba {selected.properties.testNumber}</dd>
                </div>
              )}
              {selected.properties.distanceMeters !== undefined && (
                <div>
                  <dt>Distancia geodésica</dt>
                  <dd>{selected.properties.distanceMeters.toLocaleString("es-CL")} m</dd>
                </div>
              )}
              <div>
                <dt>Geometría</dt>
                <dd>{geometryLabels[selected.geometry.type]}</dd>
              </div>
              {selected.geometry.type === "Point" && (
                <div className="experimental-coordinate-row">
                  <dt>Latitud / longitud</dt>
                  <dd>{pointText(selected)}</dd>
                  <button onClick={copyCoordinates} aria-label="Copiar coordenadas">
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? "Copiado" : "Copiar"}
                  </button>
                </div>
              )}
              <div>
                <dt>Fuente</dt>
                <dd>{selected.properties.folder}</dd>
              </div>
            </dl>
            {linkedId && (
              <button className="experimental-related" onClick={() => selectFeature(linkedId)}>
                {selected.properties.kind === "link" ? "Ver punto de prueba" : "Ver enlace asociado"}
                <Crosshair size={14} />
              </button>
            )}
          </div>
        )}
        <div className="experimental-downloads">
          <p>DATOS ABIERTOS DEL ENSAYO</p>
          <a href="/data/nodos-alerta-mesh.kml" download="Alerta_Mesh_TRL3_Campus_Alameda.kml">
            <Download size={16} />
            <span><strong>Descargar KML</strong><small>Archivo original · 43 KB</small></span>
          </a>
          <button onClick={downloadCurrent}>
            <FileJson size={16} />
            <span><strong>Exportar GeoJSON activo</strong><small>{data.features.length} geometrías · WGS84</small></span>
          </button>
          {metadata.sourceType === "excel" && (
            <a href="/data/nodos-alerta-mesh.geojson" download="Alerta_Mesh_TRL3_Campus_Alameda_original.geojson">
              <FileJson size={16} />
              <span><strong>GeoJSON KML original</strong><small>Respaldo documental · 24 geometrías</small></span>
            </a>
          )}
        </div>
        <div className="experimental-method-note">
          <strong>LECTURA METODOLÓGICA</strong>
          <p>
            Las distancias son cálculos geodésicos de las geometrías. No equivalen a mediciones de alcance radioeléctrico, RSSI, PDR, latencia ni autonomía.
          </p>
        </div>
      </aside>
      </div>
      <MapExcelImport
        open={importOpen}
        onOpenChange={setImportOpen}
        onPublished={() => {
          void utils.map.active.invalidate();
        }}
      />
    </div>
  );
}
