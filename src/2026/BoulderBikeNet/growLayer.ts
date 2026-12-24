// Grow's "how it works" card on the map: GrowBikeNet's points, the straight-line mesh joining them, and what
// happens to it step by step. The lines and points are Leaflet layers in panes of their own (their own canvases, so
// animating them never redraws the thousands of path segments); the moving dots draw on a bare canvas over the map.
import { useEffect, useRef } from "react";
import L from "leaflet";
import { DEFAULT_VERSION, type GrowProps, type NetworkData } from "./types";
import { REC_COLOR } from "./style";
import { dotsFromCenter, fadeIn, inBudget, toolFeatures } from "./networkLayers";

/** 1 = points + mesh, 2 = the mesh lines widen by the trips that use them (what Grow ranks by). */
export type SeedStage = 0 | 1 | 2;
/**
 * What moves on top of a stage. trips: all of them ride the mesh once, widening it as they go, then a trickle;
 * trickle: just that; first: the busiest line turns green and bends onto its streets.
 */
export type GrowFx = "trips" | "trickle" | "first";
/** ms the points take to land and link up, and all the trips to ride (the card's replay ring fills by these). */
export const LAND_MS = 2400, TRIPS_MS = 8600;
/** ms the first pick takes to turn green, then to bend onto its streets (App.tsx zooms in between). */
export const FIRST_MS = { turn: 900, bend: 1200 };
/** Miles that draw only the first pick (it's 0.7 mi long and a link shows once the budget reaches its start). */
export const FIRST_MI = 0.5;

const MESH = { color: "#444", weight: 1.2, opacity: 0.7 };
const THIN = 0.5, WIDEST = 8; // a line's width with no trips, and what the busiest adds to it
const TRIP_COLOR = "#f08c00";
const PICK_WEIGHT = 5; // the first pick as useNetworkLayers draws it, which takes over once it has bent

interface Edge {
  a: string;
  b: string;
  trips: number;
  m: number; // meters along the streets, what "shortest" goes by
  p: GrowProps | null; // null: Grow drops it (its route adds no new path)
  line: L.Polyline;
}
interface Trip {
  stops: string[]; // the points it passes
  edges: number[];
  ends: number[]; // map distance (m, straight lines) from the start to the end of each edge
}

const seedAt = (data: NetworkData, id: string) => L.latLng(data.seeds[id][1], data.seeds[id][0]);
/** A built link's gray line goes away. The links Grow drops go together once the rest get built: the output
 * doesn't say where in the order they fell. */
const meshOpacity = (e: Edge, mi: number) =>
  (e.p ? inBudget("grow_existing", e.p, mi) : mi > FIRST_MI) ? 0 : MESH.opacity;

/** The shortest trip between every two points, by street length, as Grow counts them (mesh_trips.py has the real
 * counts, which these match but for ties). In a fixed shuffled order; the first is a long one over the busiest link. */
function allTrips(data: NetworkData, edges: Edge[]): Trip[] {
  const ids = Object.keys(data.seeds);
  const next: Record<string, { to: string; e: number }[]> = Object.fromEntries(ids.map((id) => [id, []]));
  const span = edges.map((e) => seedAt(data, e.a).distanceTo(seedAt(data, e.b)));
  edges.forEach((e, i) => {
    next[e.a].push({ to: e.b, e: i });
    next[e.b].push({ to: e.a, e: i });
  });
  const trips: Trip[] = [];
  ids.forEach((from, i) => {
    const dist: Record<string, number> = { [from]: 0 }, via: Record<string, { from: string; e: number }> = {};
    const open = new Set([from]);
    while (open.size) {
      let u = "";
      for (const id of open) if (!u || dist[id] < dist[u]) u = id;
      open.delete(u);
      for (const { to, e } of next[u]) {
        const d = dist[u] + edges[e].m;
        if (d >= (dist[to] ?? Infinity)) continue;
        dist[to] = d;
        via[to] = { from: u, e };
        open.add(to);
      }
    }
    for (const to of ids.slice(i + 1)) {
      const t: Trip = { stops: [to], edges: [], ends: [] };
      for (let u = to, sum = 0; via[u]; u = via[u].from) {
        t.stops.push(via[u].from);
        t.edges.push(via[u].e);
        t.ends.push((sum += span[via[u].e]));
      }
      if (t.edges.length) trips.push(t);
    }
  });
  let r = 7;
  const random = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = trips.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [trips[i], trips[j]] = [trips[j], trips[i]];
  }
  const top = edges.reduce((best, e, i) => (e.trips > edges[best].trips ? i : best), 0);
  const long = (t: Trip) => (t.edges.includes(top) ? t.ends[t.ends.length - 1] : 0);
  const lead = trips.reduce((best, t, i) => (long(t) > long(trips[best]) ? i : best), 0);
  [trips[0], trips[lead]] = [trips[lead], trips[0]];
  return trips;
}

/** A canvas over the map, redrawn every frame until stopped. `at` = where a point is on it now. */
function drawOver(map: L.Map, draw: (ctx: CanvasRenderingContext2D, at: (ll: L.LatLng) => L.Point, t: number) => void): () => void {
  const canvas = L.DomUtil.create("canvas", "bbn-trips", map.getContainer());
  const ctx = canvas.getContext("2d")!;
  // Blank while the map zooms: Leaflet scales its own layers with CSS then, and this one would sit still
  let zooming = false, raf = 0;
  const zoomOn = () => void (zooming = true), zoomOff = () => void (zooming = false);
  map.on("zoomstart", zoomOn).on("zoomend", zoomOff);
  const t0 = performance.now();
  const tick = (t: number) => {
    const { x, y } = map.getSize(), dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(x * dpr) || canvas.height !== Math.round(y * dpr)) {
      canvas.width = Math.round(x * dpr);
      canvas.height = Math.round(y * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, x, y);
    ctx.globalAlpha = zooming ? 0 : 1;
    draw(ctx, (ll) => map.latLngToContainerPoint(ll), Math.max(0, t - t0));
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(raf);
    map.off("zoomstart", zoomOn).off("zoomend", zoomOff);
    canvas.remove();
  };
}

/** Dots riding the mesh. `all`: every trip once (one on its own, a few, then the rest, ~8 s), each line widening as
 * they cross it; then, or without `all` at once, a trickle that keeps going until the step is left. */
function rideTrips(map: L.Map, data: NetworkData, edges: Edge[], all: boolean): () => void {
  const trips = allTrips(data, edges);
  const most = Math.max(1, ...edges.map((e) => e.trips));
  const ids = Object.keys(data.seeds), lls = ids.map((id) => seedAt(data, id));
  const MS_PER_M = 0.24, FEW = 6, TRICKLE_MS = 230;
  const rides = !all ? [] : trips.map((trip, i) => {
    const rest = (i - FEW) / Math.max(1, trips.length - FEW);
    const pace = MS_PER_M * (i === 0 ? 1 : i < FEW ? 0.8 : 0.6);
    const start = i === 0 ? 400 : i < FEW ? 2300 + 180 * i : 3900 + 3400 * Math.sqrt(rest);
    return {
      trip,
      start: Math.min(start, TRIPS_MS - pace * trip.ends[trip.ends.length - 1]), // all in by TRIPS_MS
      pace,
      r: i === 0 ? 7 : i < FEW ? 5 : 2.2,
      crossed: 0, // edges counted so far
    };
  });
  const over = all ? TRIPS_MS : 0;
  const count = edges.map(() => 0);
  let settled = false, sent = 0;
  let live: typeof rides = rides;
  return drawOver(map, (ctx, at, t) => {
    const xy = new Map(ids.map((id, i) => [id, at(lls[i])]));
    if (t > over) {
      // A trip every so often, for whoever was still reading the card
      while (sent * TRICKLE_MS < t - over)
        live.push({ trip: trips[(sent * 7) % trips.length], start: over + sent++ * TRICKLE_MS, pace: MS_PER_M, r: 3, crossed: Infinity });
    }
    ctx.fillStyle = TRIP_COLOR;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1;
    live = live.filter((q) => {
      if (t < q.start) return true;
      const { ends, stops, edges: path } = q.trip, d = (t - q.start) / q.pace;
      let k = 0;
      while (k < ends.length && ends[k] <= d) k++;
      for (; q.crossed < k; q.crossed++) count[path[q.crossed]]++;
      if (k === ends.length) return false;
      const from = k ? ends[k - 1] : 0, f = (d - from) / (ends[k] - from);
      const a = xy.get(stops[k])!, b = xy.get(stops[k + 1])!;
      ctx.beginPath();
      ctx.arc(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, q.r, 0, 2 * Math.PI);
      ctx.fill();
      if (q.r > 2.5) ctx.stroke();
      return true;
    });
    if (settled) return;
    // Lines start even, thin out, then widen with every dot across them; they end on Grow's own counts
    const thin = MESH.weight + (THIN - MESH.weight) * Math.min(1, t / 400);
    settled = t >= over;
    edges.forEach((e, i) => {
      const weight = settled ? weightOf(e.trips, most) : thin + (WIDEST * count[i]) / most;
      if (Math.abs(weight - (e.line.options.weight ?? 0)) > 0.02 || settled) e.line.setStyle({ weight });
    });
  });
}
const weightOf = (trips: number, most: number) => THIN + (WIDEST * trips) / most;

/** The first pick, from a line on the mesh to a path on its streets: it turns green where it is, then every point of
 * its route slides from the straight line out to the street. */
function bendFirst(map: L.Map, data: NetworkData, e: Edge, weight: number): () => void {
  const A = seedAt(data, e.a), B = seedAt(data, e.b);
  const geom = data.geoms[e.p!.g];
  const street = (geom.type === "LineString" ? [geom.coordinates] : geom.coordinates).map((l) => l.map(([x, y]) => [y, x]));
  const cos = Math.cos((A.lat * Math.PI) / 180), dx = (B.lng - A.lng) * cos, dy = B.lat - A.lat, len2 = dx * dx + dy * dy;
  const flat = street.map((l) => l.map(([y, x]) => {
    const f = Math.max(0, Math.min(1, ((x - A.lng) * cos * dx + (y - A.lat) * dy) / len2));
    return [A.lat + (B.lat - A.lat) * f, A.lng + (B.lng - A.lng) * f];
  }));
  const opts = { pane: "bbn-mesh", color: REC_COLOR, interactive: false };
  const glow = L.polyline([A, B], { ...opts, opacity: 0 }).addTo(map);
  const line = L.polyline([A, B], { ...opts, opacity: 0 }).addTo(map);
  const path = L.polyline(flat as L.LatLngTuple[][], { ...opts, opacity: 0 }).addTo(map);
  const stops = [
    fadeIn([{ x: line, delay: 200 }], (l, k) => l.setStyle({ opacity: k, weight: weight + 3 * Math.sin(Math.PI * k) }), 500),
    fadeIn([{ x: glow, delay: 200 }], (l, k) => l.setStyle({ opacity: k ? 0.45 * (1 - k) : 0, weight: weight + 26 * k }), 700),
    fadeIn([{ x: path, delay: FIRST_MS.turn }], (l, k) => {
      if (!k) return;
      const s = k * k * (3 - 2 * k);
      l.setStyle({ opacity: 1, weight: weight + (PICK_WEIGHT - weight) * s });
      l.setLatLngs(street.map((part, i) => part.map(([y, x], j) =>
        [flat[i][j][0] + (y - flat[i][j][0]) * s, flat[i][j][1] + (x - flat[i][j][1]) * s] as L.LatLngTuple)));
      line.setStyle({ opacity: Math.max(0, 1 - 2 * k) });
      e.line.setStyle({ opacity: 0 });
    }, FIRST_MS.bend - 200),
  ];
  return () => {
    for (const stop of stops) stop();
    for (const l of [glow, line, path]) l.remove();
  };
}

/** Grow's card. Each Grow link's key is its two point ids, so every link is one mesh edge. */
export function useGrowLayer(map: L.Map | null, data: NetworkData | null, stage: SeedStage, mi: number, fx: GrowFx | null) {
  const edges = useRef<Edge[]>([]);
  const miNow = useRef(mi);
  miNow.current = mi;
  const landed = useRef(0); // 0..1, how far the lines have faded in. Everything that sets their opacity goes through `show`
  const show = useRef((e: Edge, of: number) => void e.line.setStyle({ opacity: landed.current * of })).current;
  const on = stage >= 1, weighed = stage >= 2, building = mi > FIRST_MI;

  // Points land from the middle of town outward, each with one ripple, then the lines between them
  useEffect(() => {
    if (!map || !data || !on) return;
    const pane = map.getPane("bbn-mesh") ?? map.createPane("bbn-mesh");
    pane.style.zIndex = "390"; // under the paths and the plan
    const lls = Object.keys(data.seeds).map((id) => seedAt(data, id));
    const dots = dotsFromCenter(map, lls, 3.5, { from: L.latLngBounds(lls).getCenter(), spread: 1300, ripple: true });
    const group = L.featureGroup().addTo(map);
    const edge = (a: string, b: string, trips: number, m: number, p: GrowProps | null): Edge =>
      ({ a, b, trips, m, p, line: L.polyline([seedAt(data, a), seedAt(data, b)], { ...MESH, pane: "bbn-mesh", interactive: false }).addTo(group) });
    edges.current = [
      ...(toolFeatures(data, DEFAULT_VERSION, "grow_existing") as GrowProps[]).map((p) => {
        const [a, b] = p.key.split("-");
        return edge(a, b, p.trips, p.mesh_m, p);
      }),
      ...data.mesh_covered.map(([a, b, trips, m]) => edge(a, b, trips, m, null)),
    ];
    const stop = fadeIn([{ x: edges.current, delay: LAND_MS - 700 }], (all, k) => {
      landed.current = k;
      for (const e of all) show(e, meshOpacity(e, miNow.current));
    }, 700);
    return () => {
      dots.stop();
      dots.group.remove();
      stop();
      group.remove();
      edges.current = [];
    };
  }, [map, data, on, show]);

  useEffect(() => {
    if (!map || !data || !on) return;
    const most = Math.max(1, ...edges.current.map((e) => e.trips));
    if (fx !== "trips") for (const e of edges.current) e.line.setStyle({ weight: weighed ? weightOf(e.trips, most) : MESH.weight });
    if (fx === "trips" || fx === "trickle") return rideTrips(map, data, edges.current, fx === "trips");
    const first = edges.current[0]; // Grow's own order
    if (fx !== "first" || !first?.p) return;
    const stop = bendFirst(map, data, first, weightOf(first.trips, most));
    return () => {
      stop();
      show(first, meshOpacity(first, miNow.current));
    };
  }, [map, data, on, weighed, fx, show]);

  useEffect(() => {
    if (!building) return;
    const dropped = edges.current.filter((e) => !e.p);
    const stop = fadeIn(dropped.map((x) => ({ x, delay: 0 })), (e, k) => show(e, (1 - k) * MESH.opacity), 800);
    // Back to before building (the card's Back): they're there again
    return () => {
      stop();
      for (const e of dropped) show(e, MESH.opacity);
    };
  }, [building, on, show]);

  useEffect(() => {
    for (const e of edges.current) if (e.p) show(e, meshOpacity(e, mi));
  }, [mi, on, show]);
}
