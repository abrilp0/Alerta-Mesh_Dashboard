import { useEffect, useMemo, useRef } from "react";
import L, { type LatLngExpression, type PathOptions } from "leaflet";
import {
  GeoJSON,
  MapContainer,
  Marker,
  Popup,
  ScaleControl,
  TileLayer,
  useMap,
  ZoomControl,
} from "react-leaflet";
import type { Position } from "geojson";
import type { Trl3Feature } from "@/data/trl3";
import "leaflet/dist/leaflet.css";

export type ExperimentalBaseLayer = "dark" | "streets" | "satellite";

export const experimentalBaseLayers = {
  dark: {
    label: "Oscuro",
    url: "https://tile.openstreetmap.de/{z}/{x}/{y}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  },
  streets: {
    label: "Calles",
    url: "https://tile.openstreetmap.de/{z}/{x}/{y}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  },
  satellite: {
    label: "Satélite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution:
      "Esri, Maxar, Earthstar Geographics y la comunidad GIS",
  },
} as const;

function positionPairs(feature: Trl3Feature): LatLngExpression[] {
  const result: LatLngExpression[] = [];
  const walk = (value: unknown): void => {
    if (!Array.isArray(value)) return;
    if (
      value.length >= 2 &&
      typeof value[0] === "number" &&
      typeof value[1] === "number"
    ) {
      result.push([value[1], value[0]]);
      return;
    }
    value.forEach(walk);
  };
  if ("coordinates" in feature.geometry) walk(feature.geometry.coordinates);
  return result;
}

function pointPosition(feature: Trl3Feature): LatLngExpression {
  if (feature.geometry.type !== "Point") return [0, 0];
  const coordinates = feature.geometry.coordinates as Position;
  return [coordinates[1], coordinates[0]];
}

function BaseLayerController({ baseLayer }: { baseLayer: ExperimentalBaseLayer }) {
  const map = useMap();

  useEffect(() => {
    const container = map.getContainer();
    container.classList.remove("base-dark", "base-streets", "base-satellite");
    container.classList.add(`base-${baseLayer}`);
  }, [map, baseLayer]);

  return null;
}

function MapController({
  features,
  selected,
  fitNonce,
}: {
  features: Trl3Feature[];
  selected?: Trl3Feature;
  fitNonce: number;
}) {
  const map = useMap();
  const previousSelectedId = useRef(selected?.id);
  const visibleSignature = features.map(feature => feature.properties.id).join("|");

  useEffect(() => {
    const positions = features.flatMap(positionPairs);
    if (!positions.length) return;
    const bounds = L.latLngBounds(positions);
    const frame = window.requestAnimationFrame(() => {
      map.invalidateSize(false);
      const padding: [number, number] = map.getSize().x < 600 ? [28, 28] : [64, 64];
      map.fitBounds(bounds, {
        padding,
        maxZoom: 18,
        animate: false,
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [map, visibleSignature, fitNonce]);

  useEffect(() => {
    if (!selected || previousSelectedId.current === selected.id) return;
    previousSelectedId.current = selected.id;
    const positions = positionPairs(selected);
    if (!positions.length) return;
    if (selected.geometry.type === "Point") {
      map.flyTo(positions[0], Math.max(map.getZoom(), 19), { duration: 0.55 });
    } else {
      map.flyToBounds(L.latLngBounds(positions), {
        padding: [64, 64],
        maxZoom: 19,
        duration: 0.55,
      });
    }
  }, [map, selected?.id]);

  return null;
}

function markerIcon(feature: Trl3Feature, selected: boolean) {
  const kind = feature.properties.kind;
  const label =
    kind === "node"
      ? feature.properties.name.replace("Nodo ", "")
      : feature.properties.testNumber ?? "·";
  return L.divIcon({
    className: "trl3-marker-host",
    html: `<span class="trl3-marker trl3-marker--${kind}${selected ? " is-selected" : ""}"><b>${label}</b><i></i></span>`,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
    popupAnchor: [0, -18],
  });
}

function featureStyle(feature: Trl3Feature, selected: boolean): PathOptions {
  if (feature.properties.kind === "link") {
    return {
      className: "trl3-link-flow",
      color: selected ? "#ffffff" : "#22d3ee",
      weight: selected ? 4 : 2,
      opacity: selected ? 1 : 0.74,
      dashArray: selected ? undefined : "8 8",
    };
  }
  return {
    className: "trl3-area-shape",
    color: selected ? "#ffffff" : "#fbbf24",
    weight: selected ? 3 : 1.5,
    opacity: 0.9,
    fillColor: selected ? "#22d3ee" : "#fbbf24",
    fillOpacity: selected ? 0.16 : 0.08,
  };
}

export default function ExperimentalMap({
  features,
  selected,
  baseLayer,
  fitNonce,
  onSelect,
}: {
  features: Trl3Feature[];
  selected?: Trl3Feature;
  baseLayer: ExperimentalBaseLayer;
  fitNonce: number;
  onSelect: (id: string) => void;
}) {
  const base = experimentalBaseLayers[baseLayer];
  const center = useMemo<LatLngExpression>(() => [-35.4204, -71.6788], []);

  return (
    <MapContainer
      center={center}
      zoom={17}
      minZoom={15}
      maxZoom={21}
      zoomControl={false}
      scrollWheelZoom
      worldCopyJump
      className={`experimental-map-canvas base-${baseLayer}`}
      aria-label="Mapa del campo experimental TRL3 en Campus Alameda"
    >
      <TileLayer
        key={baseLayer}
        url={base.url}
        attribution={base.attribution}
        maxZoom={21}
      />
      <ZoomControl position="bottomright" />
      <ScaleControl position="bottomleft" imperial={false} />
      <BaseLayerController baseLayer={baseLayer} />
      <MapController
        features={features}
        selected={selected}
        fitNonce={fitNonce}
      />
      {features.map(feature => {
        const isSelected = selected?.id === feature.id;
        if (feature.geometry.type === "Point") {
          return (
            <Marker
              key={`${feature.id}-${isSelected}`}
              position={pointPosition(feature)}
              icon={markerIcon(feature, isSelected)}
              eventHandlers={{ click: () => onSelect(feature.properties.id) }}
              zIndexOffset={isSelected ? 1000 : 0}
            >
              <Popup>
                <div className="experimental-popup">
                  <small>
                    {feature.properties.kind === "node"
                      ? "NODO FIJO"
                      : `PRUEBA ${feature.properties.testNumber}`}
                  </small>
                  <strong>{feature.properties.name}</strong>
                  <span>{feature.properties.description}</span>
                </div>
              </Popup>
            </Marker>
          );
        }
        return (
          <GeoJSON
            key={`${feature.id}-${isSelected}`}
            data={feature}
            style={() => featureStyle(feature, isSelected)}
            eventHandlers={{ click: () => onSelect(feature.properties.id) }}
          >
            <Popup>
              <div className="experimental-popup">
                <small>
                  {feature.properties.kind === "link" ? "ENLACE" : "ÁREA"}
                </small>
                <strong>{feature.properties.name}</strong>
                <span>{feature.properties.description}</span>
              </div>
            </Popup>
          </GeoJSON>
        );
      })}
    </MapContainer>
  );
}
