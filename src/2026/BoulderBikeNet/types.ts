// Mirrors public/data/boulder-bikenet/*.json, produced by
// scripts/boulder_bikenet/export_site_data.py.
import type { FeatureCollection, Geometry, LineString, MultiLineString, Point } from "geojson";

// One version since 2026-12-22: BikeNetKit's own definitions and defaults (.claude/boulder-bikenet-assumptions-audit.md)
export type VersionId = "authors";
export const DEFAULT_VERSION: VersionId = "authors";
// "agree": stretches picked by at least two of grow_existing / fix / link (export_site_data.agreement)
export type ToolId = "fix" | "link" | "grow" | "grow_existing" | "agree";

export interface FixProps { g: number; key: string; ordering: number; name: string; length: number; benefit: number }
export interface LinkProps { g: number; ordering: number; link_length: number; share_after: number; streets: string }
export interface GrowProps { g: number; key: string; ordering: number; streets: string; length: number; length_cumulative: number; trips: number; mesh_m: number } // trips: of mesh_trips, how many use this link (what Grow ranks by); mesh_m: meters along the streets between its two points
export interface AgreeProps { g: number; ordering: number; n: number; streets: string; length: number }
export type ToolProps = FixProps | LinkProps | GrowProps | AgreeProps;

export interface NetworkData {
  versions: Record<VersionId, string>;
  notes: Record<VersionId, string>;
  differs: Record<VersionId, ToolId[]>;
  tools: Record<VersionId, Partial<Record<ToolId, { src: VersionId; features: ToolProps[]; of?: number }>>>; // of: methods compared (agree)
  geoms: (LineString | MultiLineString)[];
  painted: FeatureCollection<LineString | MultiLineString, { name: string }>;
  // Every way BikeNetKit counts as protected. s: the Link connection after which this edge is in the biggest
  // piece, 0 = already is, null = a piece Link never sees (no street in the city reaches it). w: 1 = shared with
  // people walking (a sidewalk or path open to bikes), drawn lighter
  protected: FeatureCollection<LineString | MultiLineString, { s: number | null; w: 0 | 1 }>;
  link_base: { share: number; pieces: number }; // Connect, before any link: % of path in the biggest piece, piece count
  boundary: FeatureCollection<Geometry>;
  crashes: FeatureCollection<Point, { year: number; severity: string }>;
  seeds: Record<string, [number, number]>; // Extend's seed points (default version) by OSM node id, [lng, lat]
  mesh_covered: [string, string, number, number][]; // Extend's mesh edges its output drops (route adds no new path): seed-id pair, trips, meters along the streets
  mesh_trips: number; // the trips Grow counts: one between every two seed points (mesh_trips.py)
  // How FixBikeNet gets to its picks (fix_rides.py); [lng, lat]
  fix_stages: {
    contacts: [number, number][]; // where protected paths meet streets
    n: number; // candidate gaps
    streets: [number, [number, number][][]][]; // the streets under them, as [rides, lines] by band of rides
    spots: [number, number][]; // where the simulated rides start; the first is the one shown on its own
    total: number; // rides simulated
    lead: number; // how many of `rides` leave from the first spot; the rest are a couple from every spot
    rides: number[][]; // a sample of them: x, y, then steps, in 1e-5 degrees
    picks: number[]; // rides along each pick (the average over its length), in rank order
    example: number; // rank of the pick drawn on its own first
  };
}

export type BikeClass = "protected" | "shared path/sidewalk" | "painted" | "quiet street" | "busy street" | "path/sidewalk (untagged)" | "dismount";
/** Rider preference stops, most direct to most protected (route_time.STOPS); graph.json carries their
 * multipliers, and the protected stop's time budget. */
export type ProfileId = "fastest" | "lanes" | "protected";
export const PREFERENCES: ProfileId[] = ["fastest", "lanes", "protected"];

export interface GraphData {
  xy: number[]; // node x,y in micro-degrees
  e: number[]; // 5 per edge: a, b, length*10, flags (class | arterial<<3 | oneway<<4 | mixed<<6 | fast<<7 | shared<<8 | rank<<9), name index
  so: number[]; // shape offsets per edge
  sp: number[]; // interior shape points, micro-degrees, oriented a -> b
  names: string[];
  classes: BikeClass[];
  profiles: Record<string, Record<string, number>>; // multipliers per priced class: fastest, lanes, most_protected
  stops: ProfileId[];
  // The protected stop: the calmest ride between `base` and `strong` at most `limit` slower than `base`'s
  budget: { stop: ProfileId; base: string; strong: string; lambdas: number[]; limit: number };
  // Junction delays (seconds) and riding speed (m/s); gap: extra wait by the rank of the road crossed
  time: { speed: number; delay: Record<string, number>; gap: Record<string, number> };
  junc: number[]; // node, junction root pairs for junctions of several nodes
  signal: number[]; // signalized junctions (roots)
  allway: number[]; // all-way stops (roots)
  osm_source: string;
  plan: number[][]; // per NetworkData.geoms entry: the edges under that recommendation
}

// What the photo panel is pointed at: a spot, plus the street direction there when known.
export interface PhotoTarget {
  lat: number;
  lng: number;
  bearing: number | null;
  title: string;
}
