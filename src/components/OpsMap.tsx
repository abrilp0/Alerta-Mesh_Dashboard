import { useEffect, useState } from "react";
import L from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import MapLayerControl from "@/components/MapLayerControl";
import { mapLayers, type MapLayerId } from "@/lib/map-layers";
import "leaflet/dist/leaflet.css";

type MapPoint = {
  id: string;
  name: string;
  detail: string;
  latitude?: string | null;
  longitude?: string | null;
  tone: "incident" | "node" | "base";
};

function markerIcon(tone: MapPoint["tone"]) {
  return L.divIcon({
    className: "mesh-marker-wrap",
    html: `<span class="mesh-map-marker mesh-map-marker--${tone}"><i></i></span>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -14],
  });
}

function FitPoints({ points }: { points: MapPoint[] }) {
  const map = useMap();
  useEffect(() => {
    const valid = points.filter(point => point.latitude && point.longitude);
    if (valid.length > 1) {
      map.fitBounds(
        valid.map(
          point =>
            [Number(point.latitude), Number(point.longitude)] as [
              number,
              number,
            ]
        ),
        { padding: [44, 44], maxZoom: 15 }
      );
    } else if (valid.length === 1) {
      map.setView([Number(valid[0].latitude), Number(valid[0].longitude)], 15);
    }
  }, [points, map]);
  return null;
}

export default function OpsMap({
  points,
  onSelect,
}: {
  points: MapPoint[];
  onSelect?: (id: string) => void;
}) {
  const [layer, setLayer] = useState<MapLayerId>("light");
  const valid = points.filter(
    point =>
      point.latitude &&
      point.longitude &&
      !Number.isNaN(Number(point.latitude)) &&
      !Number.isNaN(Number(point.longitude))
  );
  return (
    <div className="ops-map" aria-label="Mapa de posiciones registradas">
      <MapContainer
        center={[-35.6742, -71.7488]}
        zoom={13}
        scrollWheelZoom
        className="ops-map-canvas"
      >
        <TileLayer
          key={layer}
          attribution={mapLayers[layer].attribution}
          url={mapLayers[layer].url}
        />
        <FitPoints points={valid} />
        {valid.map(point => (
          <Marker
            key={point.id}
            position={[Number(point.latitude), Number(point.longitude)]}
            icon={markerIcon(point.tone)}
            eventHandlers={{ click: () => onSelect?.(point.id) }}
          >
            <Popup>
              <strong>{point.name}</strong>
              <br />
              {point.detail}
            </Popup>
          </Marker>
        ))}
      </MapContainer>
      <MapLayerControl value={layer} onChange={setLayer} />
      <div className="ops-map-caption">
        <span>
          <i className="legend-dot legend-dot--incident" />
          Incidente
        </span>
        <span>
          <i className="legend-dot legend-dot--node" />
          Nodo
        </span>
        <span>{valid.length} posiciones</span>
      </div>
      <p className="ops-map-note">
        La cartografía base requiere conectividad. Las coordenadas quedan
        persistidas aunque las teselas no estén disponibles.
      </p>
    </div>
  );
}
