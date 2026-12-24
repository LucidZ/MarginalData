// Fix's "how it works" card on the map: where paths meet streets, the gaps between those spots, and the simulated
// rides that rank them. Data from scripts/boulder_bikenet/fix_rides.py, which reruns FixBikeNet's own steps.
import { useEffect, useRef } from "react";
import L from "leaflet";
import { DEFAULT_VERSION, type NetworkData } from "./types";
import { toolFeatures } from "./networkLayers";
import { TRIP_COLOR, cardPane, dotsFromCenter, drawOver, fadeAway, fadeIn, ripples } from "./cardAnim";

/** 1 = contact points, 2 = + the streets under every candidate gap, 3 = no points, the streets as wide as the rides on
 * them, 4 = just the picks (drawn by useNetworkLayers). */
export type FixStage = 0 | 1 | 2 | 3 | 4;
/** What moves on a step. example: one gap draws on its own before the rest; rides: a sample of the rides goes out from
 * its spots and the streets widen. */
export type FixFx = "example" | "rides";
/** ms: the points landing; one gap, then all of them; the rides (then the picks come in). */
export const FIX_MS = { land: 1900, example: 3400, rides: 7200, picks: 1600 };

const THIN = { color: "#555", weight: 1.2, opacity: 0.6 };
const WIDE = { color: "#444", least: 0.4, most: 9, opacity: 0.6 };
const REST = 2100; // when the other gaps follow the example

interface Ride {
  xy: L.LatLng[];
  ends: number[]; // meters from the start to each point
}
function rideOf(flat: number[]): Ride {
  let [x, y] = flat;
  const xy = [L.latLng(y / 1e5, x / 1e5)], ends = [0];
  for (let i = 2; i < flat.length; i += 2) {
    x += flat[i];
    y += flat[i + 1];
    const ll = L.latLng(y / 1e5, x / 1e5);
    ends.push(ends[ends.length - 1] + ll.distanceTo(xy[xy.length - 1]));
    xy.push(ll);
  }
  return { xy, ends };
}

/** The sample rides: one spot's first, then every spot's. `grow(k)`: how far the streets have widened, 0..1. */
function sendRides(map: L.Map, data: NetworkData, grow: (k: number) => void): () => void {
  const { spots, rides, lead } = data.fix_stages;
  const LEAD_AT = 700, REST_AT = 2700, LAST = 5200;
  const all = rides.map((flat, i) => {
    const r = rideOf(flat), m = r.ends[r.ends.length - 1], first = i < lead;
    const start = first ? LEAD_AT + 25 * i : REST_AT + ((LAST - REST_AT) * (i - lead)) / Math.max(1, rides.length - lead);
    // Leisurely, but home by the end
    return { ...r, start, pace: Math.min(first ? 1 : 0.8, (FIX_MS.rides - 100 - start) / Math.max(1, m)), size: first ? 4 : 2.4, at: 1 };
  });
  const from = spots.map(([x, y]) => L.latLng(y, x));
  return drawOver(map, (ctx, at, t) => {
    ctx.fillStyle = TRIP_COLOR;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.2;
    const dot = (p: L.Point, r: number, ring: boolean) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, 2 * Math.PI);
      ctx.fill();
      if (ring) ctx.stroke();
    };
    // The spots they leave from: rings that stay until their rides are out
    ctx.save();
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = TRIP_COLOR;
    ctx.lineWidth = 1.6;
    from.forEach((ll, i) => {
      const on = Math.min(1, (i ? t - REST_AT + 700 : t) / 300, (FIX_MS.rides - 600 - t) / 500);
      if (on > 0) dot(at(ll), (i ? 2.6 : 6) * on, true);
    });
    ctx.restore();
    for (const r of all) {
      const m = (t - r.start) / r.pace;
      if (m < 0 || m >= r.ends[r.ends.length - 1]) continue;
      while (r.ends[r.at] <= m) r.at++;
      const a = at(r.xy[r.at - 1]), b = at(r.xy[r.at]), f = (m - r.ends[r.at - 1]) / (r.ends[r.at] - r.ends[r.at - 1]);
      dot(L.point(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f), r.size, r.size > 3);
    }
    const x = Math.max(0, Math.min(1, (t - REST_AT) / (FIX_MS.rides - 300 - REST_AT)));
    grow(x);
    return t >= FIX_MS.rides;
  });
}

export function useFixLayer(map: L.Map | null, data: NetworkData | null, stage: FixStage, fx: FixFx | null) {
  const streets = useRef<{ rides: number; line: L.Polyline }[]>([]);
  const fxNow = useRef(fx);
  fxNow.current = fx;
  const dots = stage === 1 || stage === 2, lines = stage === 2 || stage === 3, wide = stage === 3;

  useEffect(() => {
    if (!map || !data || !dots) return;
    const lls = data.fix_stages.contacts.map(([x, y]) => L.latLng(y, x));
    const { group, stop } = dotsFromCenter(map, lls, 2.5, { from: L.latLngBounds(lls).getCenter(), spread: FIX_MS.land - 500 });
    return () => {
      stop();
      fadeAway(map, group, (k) => group.setStyle({ opacity: k, fillOpacity: k }));
    };
  }, [map, data, dots]);

  useEffect(() => {
    if (!map || !data || !lines) return;
    cardPane(map, "bbn-mesh");
    const group = L.featureGroup().addTo(map);
    streets.current = data.fix_stages.streets.map(([rides, ll]) => ({
      rides,
      line: L.polyline(ll.map((l) => l.map(([x, y]) => L.latLng(y, x))), { ...THIN, pane: "bbn-mesh", interactive: false }).addTo(group),
    }));
    let on = 0;
    const stop = fadeIn([{ x: group, delay: fxNow.current === "example" ? REST : 0 }], (g, k) => {
      on = k;
      g.setStyle({ opacity: k * THIN.opacity });
    }, fxNow.current === "example" ? 900 : 450);
    return () => {
      stop();
      const from = on * THIN.opacity;
      fadeAway(map, group, (k) => group.setStyle({ opacity: k * from }));
      streets.current = [];
    };
  }, [map, data, lines]);

  // One gap on its own: its two ends, then the street route between them
  useEffect(() => {
    if (!map || !data || fx !== "example") return;
    const p = toolFeatures(data, DEFAULT_VERSION, "fix")[data.fix_stages.example - 1];
    const geom = p && data.geoms[p.g];
    if (geom?.type !== "LineString") return;
    cardPane(map, "bbn-over");
    const route = rideOf(geom.coordinates.flatMap(([x, y], i, c) => (i ? [1e5 * (x - c[i - 1][0]), 1e5 * (y - c[i - 1][1])] : [1e5 * x, 1e5 * y])));
    const far = route.ends[route.ends.length - 1];
    const line = L.polyline([route.xy[0]], { pane: "bbn-over", color: "#222", weight: 4, interactive: false }).addTo(map);
    const ends = [route.xy[0], route.xy[route.xy.length - 1]];
    const marks = L.featureGroup(ends.map((ll) => L.circleMarker(ll, { pane: "bbn-seeds", radius: 5, color: "#222", weight: 2, fillColor: "#fff", fillOpacity: 1, interactive: false }))).addTo(map);
    const stops = [
      ripples(map, ends.map((ll) => ({ ll, delay: 0 }))),
      fadeIn([{ x: line, delay: 700 }], (l, k) => {
        const m = k * far, i = Math.max(1, route.ends.findIndex((e) => e >= m)), a = route.xy[i - 1], b = route.xy[i];
        const f = (m - route.ends[i - 1]) / (route.ends[i] - route.ends[i - 1]);
        l.setLatLngs([...route.xy.slice(0, i), L.latLng(a.lat + (b.lat - a.lat) * f, a.lng + (b.lng - a.lng) * f)]);
      }, 800),
      fadeIn([{ x: line, delay: REST + 500 }], (l, k) => {
        l.setStyle({ opacity: 1 - k, weight: 4 - 2.8 * k });
        marks.setStyle({ opacity: 1 - k, fillOpacity: 1 - k });
      }, 700),
    ];
    return () => {
      for (const stop of stops) stop();
      line.remove();
      marks.remove();
    };
  }, [map, data, fx]);

  // As wide as the rides on them. After the rides, or at once when the step is only shown
  useEffect(() => {
    if (!map || !data || !wide) return;
    const all = streets.current, top = Math.max(1, ...all.map((s) => s.rides));
    const grow = (k: number) => {
      for (const { rides, line } of all) {
        const full = WIDE.least + WIDE.most * Math.sqrt(rides / top); // by square root: a few streets carry ten times the rest
        line.setStyle({ color: WIDE.color, weight: THIN.weight + (full - THIN.weight) * k, opacity: THIN.opacity + (WIDE.opacity - THIN.opacity) * k });
      }
    };
    const stop = fx === "rides" ? sendRides(map, data, grow) : void grow(1);
    return () => {
      stop?.();
      for (const { line } of all) line.setStyle(THIN);
    };
  }, [map, data, wide, fx]);
}
