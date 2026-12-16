import * as XLSX from "xlsx";
import type {
  ExperimentalFeature,
  ExperimentalFeatureCollection,
  ExperimentalFeatureKind,
} from "@contracts/map";

const headers = {
  id: ["id", "identificador", "codigo"],
  kind: ["tipo", "kind", "clase"],
  name: ["nombre", "name", "titulo"],
  latitude: ["latitud", "lat", "latitude"],
  longitude: ["longitud", "lon", "lng", "long", "longitude"],
  coordinates: ["coordenadas", "geometry", "geometria", "puntos"],
  description: ["descripcion", "description", "detalle", "observaciones"],
  folder: ["carpeta", "folder", "grupo", "fuente"],
  testNumber: ["prueba", "ensayo", "test", "numeroprueba"],
} as const;

type Row = Record<string, unknown>;
type NormalizedRow = Map<string, unknown>;

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function normalizeRow(row: Row): NormalizedRow {
  return new Map(
    Object.entries(row).map(([key, value]) => [normalize(key), value] as const)
  );
}

function value(row: NormalizedRow, keys: readonly string[]) {
  for (const key of keys) {
    const found = row.get(key);
    if (found !== undefined && found !== null && String(found).trim() !== "")
      return found;
  }
  return undefined;
}

function text(row: NormalizedRow, keys: readonly string[]) {
  const found = value(row, keys);
  return found === undefined ? "" : String(found).trim();
}

function numberValue(raw: unknown, label: string, rowNumber: number) {
  const parsed = typeof raw === "number"
    ? raw
    : Number(String(raw ?? "").trim().replace(",", "."));
  if (!Number.isFinite(parsed))
    throw new Error(`Fila ${rowNumber}: ${label} debe ser un número válido.`);
  return parsed;
}

function slug(value: string) {
  return normalize(value).slice(0, 42) || "registro";
}

function kindValue(raw: string, rowNumber: number): ExperimentalFeatureKind {
  const normalized = normalize(raw);
  if (["nodo", "node", "fijo", "nodofijo"].includes(normalized)) return "node";
  if (["prueba", "test", "movil", "puntomovil", "puntodeprueba"].includes(normalized)) return "test";
  if (["enlace", "link", "linea"].includes(normalized)) return "link";
  if (["area", "zona", "poligono", "cobertura"].includes(normalized)) return "area";
  throw new Error(
    `Fila ${rowNumber}: tipo “${raw || "vacío"}” no reconocido. Usa nodo, prueba, enlace o area.`
  );
}

function coordinateTextPairs(raw: string, rowNumber: number) {
  const pairs = raw
    .split(/[;\n]+/)
    .map(item => item.trim())
    .filter(Boolean)
    .map(item => {
      const match = item.match(/^\s*\[?\s*(-?\d+(?:[.,]\d+)?)\s*[, ]\s*(-?\d+(?:[.,]\d+)?)\s*\]?\s*$/);
      if (!match)
        throw new Error(
          `Fila ${rowNumber}: coordenadas debe usar “latitud,longitud; latitud,longitud”.`
        );
      const latitude = Number(match[1].replace(",", "."));
      const longitude = Number(match[2].replace(",", "."));
      if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180)
        throw new Error(`Fila ${rowNumber}: hay coordenadas fuera de rango.`);
      return [longitude, latitude] as [number, number];
    });
  return pairs;
}

function haversine(a: [number, number], b: [number, number]) {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const lat1 = a[1] * rad;
  const lat2 = b[1] * rad;
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function parseFeature(row: Row, index: number): ExperimentalFeature | null {
  const normalized = normalizeRow(row);
  const rowNumber = index + 2;
  if (![...normalized.values()].some(item => String(item ?? "").trim())) return null;
  const kind = kindValue(text(normalized, headers.kind), rowNumber);
  const name = text(normalized, headers.name);
  if (name.length < 2 || name.length > 180)
    throw new Error(`Fila ${rowNumber}: nombre debe tener entre 2 y 180 caracteres.`);
  const suppliedId = text(normalized, headers.id);
  const id = suppliedId
    ? `${slug(suppliedId)}-${rowNumber}`
    : `${kind}-${slug(name)}-${rowNumber}`;
  const description = text(normalized, headers.description) ||
    "Registro geoespacial importado desde Excel por el equipo.";
  const folder = text(normalized, headers.folder) || "Importación Excel";
  const rawTest = text(normalized, headers.testNumber);
  const testNumber = rawTest ? numberValue(rawTest, "prueba", rowNumber) : undefined;
  const coordinateText = text(normalized, headers.coordinates);
  let geometry: ExperimentalFeature["geometry"];
  let distanceMeters: number | undefined;

  if (kind === "node" || kind === "test") {
    let longitude: number;
    let latitude: number;
    if (coordinateText) {
      const points = coordinateTextPairs(coordinateText, rowNumber);
      if (points.length !== 1)
        throw new Error(`Fila ${rowNumber}: un nodo o prueba admite un solo par de coordenadas.`);
      [longitude, latitude] = points[0];
    } else {
      const rawLatitude = value(normalized, headers.latitude);
      const rawLongitude = value(normalized, headers.longitude);
      if (rawLatitude === undefined || rawLongitude === undefined)
        throw new Error(`Fila ${rowNumber}: latitud y longitud son obligatorias.`);
      latitude = numberValue(rawLatitude, "latitud", rowNumber);
      longitude = numberValue(rawLongitude, "longitud", rowNumber);
      if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180)
        throw new Error(`Fila ${rowNumber}: latitud o longitud fuera de rango.`);
    }
    geometry = { type: "Point", coordinates: [longitude, latitude] };
  } else {
    if (!coordinateText)
      throw new Error(
        `Fila ${rowNumber}: enlace o area requiere la columna coordenadas.`
      );
    const points = coordinateTextPairs(coordinateText, rowNumber);
    if (kind === "link") {
      if (points.length < 2)
        throw new Error(`Fila ${rowNumber}: un enlace requiere al menos dos puntos.`);
      geometry = { type: "LineString", coordinates: points };
      distanceMeters = Math.round(
        points.slice(1).reduce((total, point, pointIndex) =>
          total + haversine(points[pointIndex], point), 0)
      );
    } else {
      if (points.length < 3)
        throw new Error(`Fila ${rowNumber}: un area requiere al menos tres puntos.`);
      const ring = [...points];
      if (ring[0][0] !== ring.at(-1)?.[0] || ring[0][1] !== ring.at(-1)?.[1])
        ring.push(ring[0]);
      geometry = { type: "Polygon", coordinates: [ring] };
    }
  }

  return {
    type: "Feature",
    id,
    properties: {
      id,
      kind,
      name,
      originalName: name,
      folder,
      description,
      ...(testNumber !== undefined ? { testNumber } : {}),
      ...(distanceMeters !== undefined ? { distanceMeters } : {}),
    },
    geometry,
  };
}

export function parseMapWorkbook(bytes: Uint8Array, sourceFileName: string) {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(bytes, { type: "array", cellDates: false, cellFormula: true });
  } catch {
    throw new Error("No fue posible leer el libro. Usa un archivo XLSX o XLS íntegro.");
  }
  const sheetName = workbook.SheetNames.find(name => normalize(name) === "datos") ??
    workbook.SheetNames[0];
  if (!sheetName) throw new Error("El libro no contiene una hoja de datos.");
  const sheet = workbook.Sheets[sheetName];
  const formulaCell = Object.entries(sheet).find(([key, cell]) =>
    !key.startsWith("!") && Boolean((cell as XLSX.CellObject).f));
  if (formulaCell)
    throw new Error(
      `La celda ${formulaCell[0]} contiene una fórmula. Pega los valores antes de importar para evitar coordenadas ambiguas.`
    );
  const rows = XLSX.utils.sheet_to_json<Row>(sheet, { defval: "", raw: true });
  if (!rows.length) throw new Error(`La hoja “${sheetName}” no contiene registros.`);
  if (rows.length > 500) throw new Error("El archivo supera el máximo de 500 registros.");

  const features: ExperimentalFeature[] = [];
  const errors: string[] = [];
  rows.forEach((row, index) => {
    try {
      const feature = parseFeature(row, index);
      if (feature) features.push(feature);
    } catch (error) {
      if (errors.length < 30)
        errors.push(error instanceof Error ? error.message : `Fila ${index + 2}: registro inválido.`);
    }
  });
  if (errors.length) {
    const suffix = errors.length === 30 ? " Se muestran las primeras 30 incidencias." : "";
    throw new Error(`${errors.join("\n")}${suffix}`);
  }
  if (!features.length) throw new Error("No se encontraron geometrías válidas en la hoja.");
  const data: ExperimentalFeatureCollection = {
    type: "FeatureCollection",
    name: `Campo experimental · ${sourceFileName}`,
    features,
  };
  return data;
}

export function createMapTemplate() {
  const workbook = XLSX.utils.book_new();
  const data = XLSX.utils.aoa_to_sheet([[
    "id", "tipo", "nombre", "latitud", "longitud", "coordenadas",
    "descripcion", "carpeta", "prueba",
  ]]);
  data["!cols"] = [
    { wch: 18 }, { wch: 14 }, { wch: 30 }, { wch: 16 }, { wch: 16 },
    { wch: 58 }, { wch: 44 }, { wch: 24 }, { wch: 12 },
  ];
  const instructions = XLSX.utils.aoa_to_sheet([
    ["PLANTILLA DE ACTUALIZACIÓN CARTOGRÁFICA"],
    ["Complete la hoja Datos. No cambie los nombres de las columnas ni use fórmulas."],
    ["tipos admitidos", "nodo, prueba, enlace, area"],
    ["nodo / prueba", "Use latitud y longitud en grados decimales WGS84."],
    ["enlace / area", "Use coordenadas: latitud,longitud; latitud,longitud; …"],
    ["Ejemplo de enlace (NO copiar como medición)", "-35.4208,-71.6781; -35.4211,-71.6773"],
    ["Áreas", "Se cierran automáticamente; requieren al menos tres vértices."],
    ["Advertencia", "Las distancias son geodésicas y no representan cobertura radioeléctrica."],
    ["Privacidad", "No incluya correos, teléfonos, direcciones personales ni datos sensibles."],
  ]);
  instructions["!cols"] = [{ wch: 42 }, { wch: 82 }];
  XLSX.utils.book_append_sheet(workbook, data, "Datos");
  XLSX.utils.book_append_sheet(workbook, instructions, "Instrucciones");
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
