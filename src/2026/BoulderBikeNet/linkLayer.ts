// Link's "how it works" card on the map: today's protected network by piece, and what moves on it step by step.
import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import type { Feature, Geometry } from "geojson";
import { DEFAULT_VERSION, type LinkProps, type NetworkData } from "./types";
import { CLASS_COLOR, REC_COLOR } from "./style";
import { rankIcon, toolFeatures } from "./networkLayers";
import { cardPane, fadeIn, ripples } from "./cardAnim";

/** What moves on a step. biggest: the biggest piece turns dark; reach: it pulses, feeling for what's near it;
 * jump: the link with the biggest payoff goes in and the piece behind it turns dark, from the link outward. */
export type LinkFx = "biggest" | "reach" | "jump";
/** ms each takes. In `reach` the links start going in after `pulse`. */
export const LINK_MS = { biggest: 1400, pulse: 1000, jump: 3200 };

/** Pieces of the protected network not yet joined to the biggest one. */
const PIECE = { joined: { color: CLASS_COLOR.protected, weight: 2.6, opacity: 0.95 }, apart: { color: "#9db7d3", weight: 2.2, opacity: 0.95 } };

type Lines = L.LatLng[][];
const linesOf = (g: Geometry): Lines =>
  (g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : []).map((l) => l.map(([x, y]) => L.latLng(y, x)));
/** The pieces that join at link `s` (0: the biggest piece itself). */
const joining = (data: NetworkData, s: number) => data.protected.features.filter((f) => f.properties.s === s).map((f) => linesOf(f.geometry)).flat();

/** The link that joins the most path at once, its 1-based place in the order, and what it joins. */
export interface Jump {
  rank: number;
  p: LinkProps;
  link: Lines;
  piece: Lines;
  meters: number; // of path in the piece
  bounds: L.LatLngBounds;
}
const jumps = new WeakMap<NetworkData, Jump | null>();
export function biggestJump(data: NetworkData): Jump | null {
  const known = jumps.get(data);
  if (known !== undefined) return known;
  const links = toolFeatures(data, DEFAULT_VERSION, "link") as LinkProps[];
  const gain = links.map((p, i) => p.share_after - (i ? links[i - 1].share_after : data.link_base.share));
  const i = gain.indexOf(Math.max(...gain));
  let jump: Jump | null = null;
  if (i >= 0) {
    const piece = joining(data, i + 1), link = linesOf(data.geoms[links[i].g]);
    const meters = piece.reduce((sum, l) => sum + l.slice(1).reduce((m, ll, k) => m + ll.distanceTo(l[k]), 0), 0);
    jump = { rank: i + 1, p: links[i], link, piece, meters, bounds: L.latLngBounds([...link.flat(), ...piece.flat()]) };
  }
  jumps.set(data, jump);
  return jump;
}

/**
 * The biggest piece in the usual blue and the rest pale, each turning blue once LinkBikeNet's first `n` connections
 * join it (-1: all pale). null = off (the regular protected layer shows instead). `mark`: number the biggest jump's
 * link, too short to see on its own.
 */
export function useLinkLayer(map: L.Map | null, data: NetworkData | null, n: number | null, fx: LinkFx | null, mark: boolean) {
  const layer = useRef<L.GeoJSON<{ s: number | null }> | null>(null);
  const nNow = useRef(n);
  nNow.current = n;
  const on = n !== null;
  const jump = useMemo(() => (on && data ? biggestJump(data) : null), [on, data]);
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

  useEffect(() => {
    if (!map || !mark || !jump) return;
    const m = L.marker(jump.link[0][0], { icon: rankIcon(jump.rank), interactive: false, keyboard: false, zIndexOffset: 600 }).addTo(map);
    return () => void m.remove();
  }, [map, mark, jump]);

  useEffect(() => {
    if (!map || !data || !on || !fx) return;
    cardPane(map, "bbn-mesh");
    cardPane(map, "bbn-over");
    const group = L.featureGroup().addTo(map);
    const draw = (ll: Lines, pane: string, color: string, weight = PIECE.joined.weight) =>
      L.polyline(ll, { pane, color, weight, opacity: 0, interactive: false }).addTo(group);
    // A wide, fading copy under the paths: the piece pulsing
    const pulse = (ll: Lines, delay: number, ms: number, color: string = CLASS_COLOR.protected) =>
      fadeIn([{ x: draw(ll, "bbn-mesh", color), delay }], (l, k) => l.setStyle({ opacity: k ? 0.35 * (1 - k) : 0, weight: 3 + 25 * k }), ms);
    const stops: (() => void)[] = [];
    if (fx === "biggest") {
      stops.push(fadeIn([{ x: draw(joining(data, 0), "bbn-over", PIECE.joined.color), delay: 0 }], (l, k) => l.setStyle({ opacity: k }), LINK_MS.biggest - 200));
    } else if (fx === "reach") {
      stops.push(pulse(joining(data, 0), 0, LINK_MS.pulse + 300));
    } else if (jump) {
      const at = jump.link[0][0];
      stops.push(ripples(map, [{ ll: at, delay: 0 }, { ll: at, delay: 350 }]));
      stops.push(fadeIn([{ x: draw(jump.link, "bbn-over", REC_COLOR, 5), delay: 200 }], (l, k) => l.setStyle({ opacity: k }), 400));
      // Rings of the piece by distance from the link, each turning dark after the one before
      const RINGS = 30, far = Math.max(1, ...jump.piece.map((l) => l[0].distanceTo(at)));
      const rings: Lines[] = Array.from({ length: RINGS }, () => []);
      for (const l of jump.piece) rings[Math.min(RINGS - 1, Math.floor((RINGS * l[0].distanceTo(at)) / far))].push(l);
      const wave = rings.map((ll, i) => ({ x: draw(ll, "bbn-over", PIECE.joined.color), delay: 700 + (1500 * i) / RINGS }));
      stops.push(fadeIn(wave, (l, k) => l.setStyle({ opacity: k, weight: PIECE.joined.weight + 4 * Math.sin(Math.PI * k) }), 600));
    }
    return () => {
      for (const stop of stops) stop();
      group.remove();
    };
  }, [map, data, on, fx, jump]);
}
