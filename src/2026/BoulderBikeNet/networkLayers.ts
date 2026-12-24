// The whole plan (Advanced, and the "how it works" cards): one BikeNetKit recommendation set at a time plus the input layers, drawn
// on the shared Leaflet map. Ported from scripts/boulder_bikenet/build_preview_map.py.
import { useEffect, useRef } from "react";
import L from "leaflet";
import type { Feature, Geometry } from "geojson";
import { type NetworkData, type ToolId, type ToolProps, type VersionId } from "./types";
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

/** Protected paths: bike paths in the protected blue, sidewalks and paths shared with people walking (w = 1) in the
 * lighter blue. Both count as protected (BikeNetKit's definition); the shade says which is slower and less visible. */
const protectedStyle = (opacity: number, weight: number) => (f?: Feature<Geometry, { w?: 0 | 1 }>) => ({
  color: f?.properties.w ? CLASS_COLOR["shared path/sidewalk"] : CLASS_COLOR.protected,
  opacity,
  weight,
});

/** Number badge for the top-10 recommendations, matching the panel list. */
export const rankIcon = (n: number, on = false) =>
  L.divIcon({ className: "", iconSize: [18, 18], iconAnchor: [9, 9], html: `<div class="bbn-rank${on ? " on" : ""}${n > 99 ? " long" : ""}">${n}</div>` });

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
  faint = false, // a card is showing something else: today's paths step back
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
    ins.protected.setStyle(protectedStyle(faint ? 0.2 : active ? 0.7 : 0.35, under ? 1.2 : quiet ? 1.5 : active ? 2.2 : 1.6));
    if (map.hasLayer(ins.protected)) ins.protected.bringToBack();
    return () => {
      group.remove();
    };
  }, [map, data, view, selected, active, limit, quiet, under, faint]);
}
