// The whole plan (Advanced, and the "how it works" cards): one BikeNetKit recommendation set at a time plus the input layers, drawn
// on the shared Leaflet map. Ported from scripts/boulder_bikenet/build_preview_map.py.
import { useEffect, useRef } from "react";
import L from "leaflet";
import type { Feature, Geometry } from "geojson";
import { DEFAULT_VERSION, type GrowProps, type NetworkData, type ToolId, type ToolProps, type VersionId } from "./types";
import { CRASH_COLOR, CLASS_COLOR, M_PER_MI, REC_DARK, TOOLS, toolTooltip } from "./style";
import { midpoint } from "./streetview";

export interface NetworkView {
  version: VersionId;
  tool: ToolId;
  mi: number; // Grow: first N miles of build order
  layers: { protected: boolean; painted: boolean; crashes: boolean };
}


/** One recommendation, with its 1-based position in build order. */
export interface Pick {
  tool: ToolId;
  p: ToolProps;
  rank: number;
}

export const isGrow = (t: ToolId) => t === "grow" || t === "grow_existing";

/** A version's recommendations for one tool, in build order. */
export function toolFeatures(data: NetworkData, v: VersionId, tool: ToolId): ToolProps[] {
  return [...(data.tools[v][tool]?.features ?? [])].sort((a, b) => a.ordering - b.ordering);
}

export function inBudget(tool: ToolId, p: ToolProps, mi: number): boolean {
  if (!("length_cumulative" in p) || !isGrow(tool)) return true;
  return p.length_cumulative - p.length < mi * M_PER_MI;
}

/** The recommendations a view counts as "the plan": Grow within the slider budget, others all. */
export function planFeatures(data: NetworkData, view: NetworkView): ToolProps[] {
  return toolFeatures(data, view.version, view.tool).filter((p) => inBudget(view.tool, p, view.mi));
}

/**
 * Grow's explainer card: GrowBikeNet's seed points and the straight-line mesh joining them.
 * stage 1 = points + mesh, 2 = the mesh lines widen by the trips that use them (what Grow ranks by). Each Grow link's key is its two seed ids, so every link is
 * one mesh edge; an edge's gray line goes away once its routed link is inside the build budget. The
 * mesh edges Grow drops (their route adds no new path) fade out together when building starts: the
 * output doesn't say where in the order they fell.
 */
const seedAt = (data: NetworkData, id: string) => L.latLng(data.seeds[id][1], data.seeds[id][0]);
const MESH = { color: "#555", weight: 1.2, opacity: 0.6 };
/** A mesh line's width for its trips, once stage 2 weighs them. */
const tripWeight = (trips: number, most: number) => 0.5 + (8 * trips) / most;
export type SeedStage = 0 | 1 | 2;
const meshOpacity = (p: ToolProps, mi: number) => (inBudget("grow_existing", p, mi) ? 0 : MESH.opacity);

/** Fade canvas layers in (CSS can't reach them): `set(k)` styles one at k = 0..1 after its delay. */
function fadeIn<T>(items: { x: T; delay: number }[], set: (x: T, k: number) => void, ms = 450): () => void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    for (const { x } of items) set(x, 1);
    return () => {};
  }
  const t0 = performance.now();
  let raf = 0;
  const tick = (t: number) => {
    let done = true;
    for (const { x, delay } of items) {
      const k = Math.max(0, Math.min(1, (t - t0 - delay) / ms));
      if (k < 1) done = false;
      set(x, k);
    }
    if (!done) raf = requestAnimationFrame(tick);
  };
  for (const { x } of items) set(x, 0);
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}

/** White dots that fade in from the middle of town outward, in their own pane above the recommendation
 * lines (those are re-added on every animation step). */
function dotsFromCenter(map: L.Map, lls: L.LatLng[], radius: number) {
  const pane = map.getPane("bbn-seeds") ?? map.createPane("bbn-seeds");
  pane.style.zIndex = "450";
  const group = L.featureGroup().addTo(map);
  const c = map.getCenter();
  const pts = lls.map((ll) => ({
    m: L.circleMarker(ll, { pane: "bbn-seeds", radius, color: "#333", weight: radius > 3 ? 1.3 : 1, fillColor: "#fff", interactive: false }).addTo(group),
    d: c.distanceTo(ll),
  }));
  const far = Math.max(1, ...pts.map((q) => q.d));
  const stop = fadeIn(pts.map((q) => ({ x: q.m, delay: (500 * q.d) / far })), (m, k) => m.setStyle({ opacity: k, fillOpacity: k }));
  return { group, markers: pts.map((q) => q.m), stop };
}

export function useSeedLayer(map: L.Map | null, data: NetworkData | null, stage: SeedStage, mi: number) {
  const mesh = useRef<{ p: ToolProps; line: L.Polyline }[]>([]);
  const covered = useRef<L.Polyline[]>([]);
  const trips = useRef<{ line: L.Polyline; w: number }[]>([]);
  const miNow = useRef(mi);
  miNow.current = mi;
  const lines = stage >= 1, weighed = stage >= 2, building = mi > 0;

  useEffect(() => {
    if (!map || !data || !lines) return;
    const { group, stop } = dotsFromCenter(map, Object.keys(data.seeds).map((id) => seedAt(data, id)), 3.5);
    return () => {
      stop();
      group.remove();
    };
  }, [map, data, lines]);

  useEffect(() => {
    if (!map || !data || !lines) return;
    const group = L.featureGroup().addTo(map);
    mesh.current = toolFeatures(data, DEFAULT_VERSION, "grow_existing").map((p) => {
      const [a, b] = (p as { key: string }).key.split("-");
      return { p, line: L.polyline([seedAt(data, a), seedAt(data, b)], { ...MESH, interactive: false }).addTo(group) };
    });
    covered.current = data.mesh_covered.map(([a, b]) =>
      L.polyline([seedAt(data, a), seedAt(data, b)], { ...MESH, interactive: false }).addTo(group),
    );
    const most = Math.max(1, ...mesh.current.map((e) => (e.p as GrowProps).trips), ...data.mesh_covered.map((c) => c[2]));
    trips.current = [
      ...mesh.current.map((e) => ({ line: e.line, w: tripWeight((e.p as GrowProps).trips, most) })),
      ...covered.current.map((line, i) => ({ line, w: tripWeight(data.mesh_covered[i][2], most) })),
    ];
    // After the dots, which spread from the middle of town over the first ~900 ms
    const stop = fadeIn<{ p: ToolProps | null; line: L.Polyline }>(
      [...mesh.current.map((e) => ({ x: e, delay: 800 })), ...covered.current.map((line) => ({ x: { p: null, line }, delay: 800 }))],
      ({ p, line }, k) => line.setStyle({ opacity: k * (p ? meshOpacity(p, miNow.current) : miNow.current > 0 ? 0 : MESH.opacity) }),
    );
    return () => {
      stop();
      group.remove();
      mesh.current = [];
      covered.current = [];
      trips.current = [];
    };
  }, [map, data, lines]);

  useEffect(() => {
    if (!weighed) return;
    const all = trips.current;
    const stop = fadeIn(all.map((x) => ({ x, delay: 0 })), ({ line, w }, k) => line.setStyle({ weight: MESH.weight + (w - MESH.weight) * k }), 900);
    // Back to before the count (the card's Back): even lines again
    return () => {
      stop();
      for (const { line } of all) line.setStyle({ weight: MESH.weight });
    };
  }, [weighed, lines]);

  useEffect(() => {
    if (!building || !covered.current.length) return;
    const lines = covered.current;
    const stop = fadeIn(lines.map((x) => ({ x, delay: 0 })), (line, k) => line.setStyle({ opacity: (1 - k) * MESH.opacity }), 800);
    // Back to before building (the card's Back): they're there again
    return () => {
      stop();
      for (const line of lines) line.setStyle({ opacity: MESH.opacity });
    };
  }, [building, lines]);

  useEffect(() => {
    for (const { p, line } of mesh.current) line.setStyle({ opacity: meshOpacity(p, mi) });
  }, [mi, lines]);
}

export type FixStage = 0 | 1 | 2 | 3;

/**
 * Fix's explainer card: FixBikeNet's first two stages, same look as Grow's seeds and mesh. stage 1 =
 * contact points (where a protected path meets a street), 2 = + the streets under every candidate gap
 * (gray), 3 = both fade out (back to 2 brings them back). Its ranked picks are drawn by useNetworkLayers (`limit` grows them in).
 */
export function useFixLayer(map: L.Map | null, data: NetworkData | null, stage: FixStage) {
  const parts = useRef<L.Path[]>([]);
  const dots = stage >= 1, lines = stage >= 2, out = stage === 3;

  useEffect(() => {
    if (!map || !data || !dots) return;
    const { group, markers, stop } = dotsFromCenter(map, data.fix_stages.contacts.map(([x, y]) => L.latLng(y, x)), 2.5);
    parts.current.push(...markers);
    return () => {
      stop();
      group.remove();
      parts.current = parts.current.filter((p) => !markers.includes(p as L.CircleMarker));
    };
  }, [map, data, dots]);

  useEffect(() => {
    if (!map || !data || !lines) return;
    const lls = data.fix_stages.candidates.map((l) => l.map(([x, y]) => L.latLng(y, x)));
    const line = L.polyline(lls, { ...MESH, interactive: false }).addTo(map);
    parts.current.push(line);
    const stop = fadeIn([{ x: line, delay: 0 }], (l, k) => l.setStyle({ opacity: k * MESH.opacity }));
    return () => {
      stop();
      line.remove();
      parts.current = parts.current.filter((p) => p !== line);
    };
  }, [map, data, lines]);

  useEffect(() => {
    if (!out) return;
    const show = (x: L.Path, k: number) => x.setStyle(x instanceof L.CircleMarker ? { opacity: k, fillOpacity: k } : { opacity: k * MESH.opacity });
    const all = [...parts.current];
    const stop = fadeIn(all.map((x) => ({ x, delay: 0 })), (x, k) => show(x, 1 - k), 800);
    // Back to before the fade (the card's Back): they're there again
    return () => {
      stop();
      for (const x of all) show(x, 1);
    };
  }, [out]);
}

/** Pieces of the protected network not yet joined to the biggest one, in Link's explainer card. */
const PIECE = { joined: { color: CLASS_COLOR.protected, weight: 2.6, opacity: 0.95 }, apart: { color: "#9db7d3", weight: 2.2, opacity: 0.95 } };

/**
 * Link's explainer card: today's protected network drawn by piece, the biggest piece in the usual blue
 * and the rest pale, each turning blue once LinkBikeNet's first `n` connections join it. null = off
 * (the regular protected layer shows instead).
 */
export function useLinkPieces(map: L.Map | null, data: NetworkData | null, n: number | null) {
  const layer = useRef<L.GeoJSON<{ s: number | null }> | null>(null);
  const nNow = useRef(n);
  nNow.current = n;
  const on = n !== null;
  // s null: a piece Link never sees (no street in the city reaches it), so it never joins
  const style = (f?: Feature<Geometry, { s: number | null }>) =>
    f && f.properties.s != null && f.properties.s <= (nNow.current ?? Infinity) ? PIECE.joined : PIECE.apart;

  useEffect(() => {
    if (!map || !data || !on) return;
    const l = L.geoJSON(data.protected, { style, interactive: false }).addTo(map);
    l.bringToBack(); // under the connections, which are re-added on every step
    layer.current = l;
    return () => {
      l.remove();
      layer.current = null;
    };
  }, [map, data, on]);

  useEffect(() => {
    layer.current?.setStyle(style);
  }, [n]);
}

/** Protected paths: bike paths in the protected blue, sidewalks and paths shared with people walking (w = 1) in the
 * lighter blue. Both count as protected (BikeNetKit's definition); the shade says which is slower and less visible. */
const protectedStyle = (opacity: number, weight: number) => (f?: Feature<Geometry, { w?: 0 | 1 }>) => ({
  color: f?.properties.w ? CLASS_COLOR["shared path/sidewalk"] : CLASS_COLOR.protected,
  opacity,
  weight,
});

/** Number badge for the top-10 recommendations, matching the panel list. */
const rankIcon = (n: number, on: boolean) =>
  L.divIcon({ className: "", iconSize: [18, 18], iconAnchor: [9, 9], html: `<div class="bbn-rank${on ? " on" : ""}">${n}</div>` });

export const featureKey = (p: ToolProps) => ("key" in p ? p.key : `g${p.g}`);

export function useNetworkLayers(
  map: L.Map | null,
  data: NetworkData | null,
  view: NetworkView,
  selected: number | null, // geometry index of the highlighted recommendation
  active: boolean,
  onSelect: (pick: Pick) => void,
  limit: number | null = null, // only the first N recommendations (the Fix and Link cards' animations)
  quiet = false, // the empty page's glance: lines only, no rank badges, clicks fall through to the map (pins)
  under = false, // a ride is plotted over the glance: same colors, thinner lines, so the route's width sets it apart
) {
  const cb = useRef({ onSelect });
  cb.current = { onSelect };

  // Input layers, built once per dataset
  const inputs = useRef<Record<string, L.GeoJSON> | null>(null);
  useEffect(() => {
    if (!map || !data) return;
    const built: Record<string, L.GeoJSON> = {
      protected: L.geoJSON(data.protected, { style: protectedStyle(0.7, 2.2), interactive: false }),
      painted: L.geoJSON(data.painted, {
        style: { color: CLASS_COLOR.painted, weight: 1.5, opacity: 0.85 }, // thinner than protected: less protection, and not color alone
        onEachFeature: (f, l) => {
          const t = `Painted lane${f.properties.name ? ": " + f.properties.name : ""}`;
          l.bindTooltip(t, { sticky: true });
        },
      }),
      crashes: L.geoJSON(data.crashes, {
        pointToLayer: (_f, ll) => L.circleMarker(ll, { radius: 3.5, color: "#fff", weight: 0.8, fillColor: CRASH_COLOR, fillOpacity: 0.85 }),
        onEachFeature: (f, l) => {
          const p = f.properties, t = `Bike crash ${p.year}${p.severity ? ", " + p.severity.toLowerCase() : ""}`;
          l.bindTooltip(t);
        },
      }),
    };
    inputs.current = built;
    return () => {
      for (const l of Object.values(built)) l.remove();
      inputs.current = null;
    };
  }, [map, data]);

  // Recommendations + input visibility
  useEffect(() => {
    if (!map || !data || !inputs.current) return;
    const ins = inputs.current;
    const group = L.featureGroup().addTo(map);
    if (active) {
      const t = view.tool;
      const all = toolFeatures(data, view.version, t);
      const feats = all.filter((p) => inBudget(t, p, view.mi)).slice(0, limit ?? undefined);
      const n = Math.max(1, feats.length);
      const dim = selected !== null;
      const of = data.tools[view.version][t]?.of ?? 3;
      // Agreement: the 2-method stretches contain the all-methods ones, so draw those on top
      const order = t === "agree" ? [...feats.keys()].reverse() : [...feats.keys()];
      for (const i of order) {
        const p = feats[i];
        const isSel = p.g === selected;
        const all3 = "n" in p && p.n >= of;
        const geom = data.geoms[p.g];
        if (isSel) L.geoJSON(geom, { style: { color: "#111", weight: 11, opacity: 0.9 }, interactive: false }).addTo(group);
        const line = L.geoJSON(geom, {
          interactive: !quiet,
          style: {
            color: all3 ? REC_DARK : TOOLS[t].color,
            weight: under ? 2.2 : isSel ? 6 : t === "agree" ? (all3 ? 7 : 4.5) : 5 - (3 * i) / n,
            opacity: isSel ? 1 : dim ? 0.3 : 0.95,
          },
        });
        if (!quiet) {
          line.bindTooltip(toolTooltip(t, p, i + 1, of), { sticky: true });
          line.on("click", (e: L.LeafletMouseEvent) => {
            L.DomEvent.stopPropagation(e);
            cb.current.onSelect({ tool: t, p, rank: i + 1 });
          });
        }
        group.addLayer(line);
      }
      // Numbers on the map for the panel's top 10
      if (!quiet) feats.slice(0, 10).forEach((p, i) => {
        const pick = { tool: t, p, rank: i + 1 };
        const m = L.marker(midpoint(data.geoms[p.g]), { icon: rankIcon(i + 1, p.g === selected), keyboard: false, zIndexOffset: 500 });
        m.bindTooltip(toolTooltip(t, p, i + 1, of), { direction: "top", offset: [0, -8] });
        m.on("click", (e: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(e);
          cb.current.onSelect(pick);
        });
        group.addLayer(m);
      });
    }
    const show = (l: L.Layer, on: boolean) => (on ? l.addTo(map) : l.remove());
    ins.painted.setStyle({ weight: under ? 1 : 1.5 });
    show(ins.painted, view.layers.painted);
    show(ins.crashes, view.layers.crashes);
    // The protected network stays on in route mode, as faint context under the route
    show(ins.protected, view.layers.protected);
    ins.protected.setStyle(protectedStyle(active ? 0.7 : 0.35, under ? 1.2 : quiet ? 1.5 : active ? 2.2 : 1.6));
    if (map.hasLayer(ins.protected)) ins.protected.bringToBack();
    return () => {
      group.remove();
    };
  }, [map, data, view, selected, active, limit, quiet, under]);
}
