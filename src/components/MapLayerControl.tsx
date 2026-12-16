import { mapLayers, type MapLayerId } from "@/lib/map-layers";

export default function MapLayerControl({
  value,
  onChange,
}: {
  value: MapLayerId;
  onChange: (layer: MapLayerId) => void;
}) {
  return (
    <label className="map-layer-control">
      <span>CAPA</span>
      <select
        value={value}
        onChange={event => onChange(event.target.value as MapLayerId)}
        aria-label="Capa cartográfica"
      >
        {Object.entries(mapLayers).map(([id, layer]) => (
          <option key={id} value={id}>
            {layer.label}
          </option>
        ))}
      </select>
    </label>
  );
}
