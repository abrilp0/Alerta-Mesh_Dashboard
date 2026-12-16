import type { Feature, FeatureCollection, Geometry } from "geojson";

export type ExperimentalFeatureKind = "node" | "test" | "link" | "area";

export type ExperimentalFeatureProperties = {
  id: string;
  kind: ExperimentalFeatureKind;
  name: string;
  originalName: string;
  folder: string;
  description: string;
  testNumber?: number;
  distanceMeters?: number;
};

export type ExperimentalFeature = Feature<Geometry, ExperimentalFeatureProperties>;
export type ExperimentalFeatureCollection = FeatureCollection<
  Geometry,
  ExperimentalFeatureProperties
> & { name: string };

export type ExperimentalMapMetadata = {
  sourceType: "kml" | "excel";
  sourceFileName: string;
  importedAt: Date | null;
  rowCount: number;
  sha256: string | null;
};

export type ExperimentalMapResponse = {
  data: ExperimentalFeatureCollection;
  metadata: ExperimentalMapMetadata;
};
