// The ride on the map: draggable A/B pins, via points, and the route drawn by street class (drag it to add a via).
import { useEffect, useRef } from "react";
import L from "leaflet";
import type { Geometry } from "geojson";
import type { BikeGraph, LatLng, PlanMask, Routes } from "./routing";
import type { ProfileId } from "./types";
import { CLASS_COLOR, CLASS_LABEL, NEW_LINK_LABEL, REC_COLOR } from "./style";

const pinIcon = (txt: string, fill: string) =>
  L.divIcon({
    className: "",
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    html: `<div class="bbn-pin" style="background:${fill}">${txt}</div>`,
  });

export const PIN_COLORS = ["#2b8a3e", "#111"];

/** Route endpoints: A and B, either may be unset. */
export type Slots = [LatLng | null, LatLng | null];

export function usePins(map: L.Map | null, pins: Slots, movePin: (i: number, ll: LatLng, done: boolean) => void, active: boolean) {
  const markers = useRef<(L.Marker | null)[]>([null, null]);
  const move = useRef(movePin);
  move.current = movePin;
  const hasA = !!pins[0], hasB = !!pins[1];

  // (Re)create a marker when its slot is filled or emptied
  useEffect(() => {
    if (!map || !active) return;
    const ms = ([0, 1] as const).map((i) => {
      const p = i === 0 ? hasA : hasB;
      if (!p) return null;
      const m = L.marker([0, 0], { draggable: true, icon: pinIcon(i ? "B" : "A", PIN_COLORS[i]), keyboard: false, zIndexOffset: 1000 });
      let raf = 0;
      const at = (): LatLng => [m.getLatLng().lat, m.getLatLng().lng];
      m.on("drag", () => {
        if (!raf) raf = requestAnimationFrame(() => { raf = 0; move.current(i, at(), false); });
      });
      m.on("dragend", () => move.current(i, at(), true));
      return m;
    });
    markers.current = ms;
    return () => {
      for (const m of ms) m?.remove();
      markers.current = [null, null];
    };
  }, [map, active, hasA, hasB]);

  // Keep marker positions in sync with state
  useEffect(() => {
    if (!map) return;
    markers.current.forEach((m, i) => {
      const p = pins[i];
      if (!m || !p) return;
      const ll = m.getLatLng();
      if (ll.lat !== p[0] || ll.lng !== p[1]) m.setLatLng(p);
      if (!map.hasLayer(m)) m.addTo(map);
    });
  }, [map, pins, hasA, hasB, active]);
}

/** Via points: the ride goes through each, in order. `move(i, ll, done)` while dragging, `remove(i)` on click. */
export interface ViaEdit {
  add: (leg: number, ll: LatLng) => void; // a new via, inserted as the via at index `leg`
  move: (i: number, ll: LatLng, done: boolean) => void;
  remove: (i: number) => void;
}

// The release of a drag also fires a click (some browsers a task or more later): eat the first one
// for a short while, as the Street View person does, so it never lands on the map or a via
function swallowClick() {
  const eat = (c: MouseEvent) => {
    c.stopPropagation();
    c.preventDefault();
  };
  window.addEventListener("click", eat, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", eat, { capture: true }), 400);
}

const viaIcon = L.divIcon({ className: "", iconSize: [14, 14], iconAnchor: [7, 7], html: '<div class="bbn-via"></div>' });

/** Via markers: small white circles, dragged to move (rerouting live, like the pins, by mouse or touch).
 * With `tapRemoves` (mouse), a click removes one; on touch screens stops are removed from the list, so a
 * stray tap can't. */
export function useVias(map: L.Map | null, vias: LatLng[], edit: ViaEdit, active: boolean, tapRemoves: boolean) {
  const ed = useRef(edit);
  ed.current = edit;
  const n = vias.length;
  const markers = useRef<L.Marker[]>([]);
  useEffect(() => {
    if (!map || !active || !n) return;
    const ms = Array.from({ length: n }, (_, i) => {
      const m = L.marker([0, 0], { draggable: true, icon: viaIcon, keyboard: false, zIndexOffset: 900 });
      let raf = 0;
      const at = (): LatLng => [m.getLatLng().lat, m.getLatLng().lng];
      if (tapRemoves) {
        m.bindTooltip("Drag to move, click to remove", { direction: "top", offset: [0, -8] });
        m.on("dragstart", () => m.closeTooltip());
      }
      m.on("drag", () => {
        if (!raf) raf = requestAnimationFrame(() => { raf = 0; ed.current.move(i, at(), false); });
      });
      m.on("dragend", () => {
        cancelAnimationFrame(raf);
        swallowClick();
        ed.current.move(i, at(), true);
      });
      if (tapRemoves) m.on("click", () => ed.current.remove(i));
      return m;
    });
    markers.current = ms;
    return () => {
      for (const m of ms) m.remove();
      markers.current = [];
    };
  }, [map, active, n, tapRemoves]);
  useEffect(() => {
    if (!map) return;
    markers.current.forEach((m, i) => {
      const p = vias[i];
      if (!p) return;
      const ll = m.getLatLng();
      if (ll.lat !== p[0] || ll.lng !== p[1]) m.setLatLng(p);
      if (!map.hasLayer(m)) m.addTo(map);
    });
  }, [map, vias, n, active]);
}

export function useRouteLayers(
  map: L.Map | null,
  graph: BikeGraph | null,
  routes: Routes | null,
  profile: ProfileId,
  ghosts: boolean,
  pins: Slots,
  active: boolean,
  plan?: PlanMask, // routes were found with the plan's links as protected
  today?: Routes | null, // with a plan: the same ride on today's network, drawn as the ghost
  planGeoms?: Geometry[] | null, // with a plan: its recommendations, faint context
  via?: ViaEdit | null, // desktop: drag the route line to add a via point
) {
  const viaRef = useRef(via);
  viaRef.current = via;
  const canVia = !!via;
  // The plan's links, under everything else
  useEffect(() => {
    if (!map || !active || !planGeoms) return;
    const l = L.geoJSON({ type: "GeometryCollection", geometries: planGeoms } as Geometry, {
      style: { color: REC_COLOR, weight: 3, opacity: 0.35 },
      interactive: false,
    }).addTo(map);
    return () => {
      l.remove();
    };
  }, [map, active, planGeoms]);

  useEffect(() => {
    if (!map || !graph || !routes || !active) return;
    const R = routes.byProfile[profile];
    if (!R) return;
    const group = L.layerGroup().addTo(map);
    const el = map.getContainer();
    // Drag the line to add a via point: the new via follows the pointer (rerouting live) and lands on
    // release. A press without a move is just a click, and does nothing.
    const startDrag = (e: L.LeafletMouseEvent) => {
      const oe = e.originalEvent;
      if (!viaRef.current || oe.button !== 0) return;
      map.dragging.disable(); // the map's own drag listens after the canvas, so this stops it starting
      oe.preventDefault();
      const leg = graph.legAt(R, [e.latlng.lat, e.latlng.lng]);
      const at = (ev: MouseEvent): LatLng => {
        const p = map.mouseEventToLatLng(ev);
        return [p.lat, p.lng];
      };
      let started = false, raf = 0, last: LatLng = [e.latlng.lat, e.latlng.lng];
      const move = (ev: MouseEvent) => {
        last = at(ev);
        if (!started) {
          if (Math.hypot(ev.clientX - oe.clientX, ev.clientY - oe.clientY) < 5) return;
          started = true;
          el.classList.add("bbn-route-dragging");
          viaRef.current?.add(leg, last);
          return;
        }
        if (!raf) raf = requestAnimationFrame(() => { raf = 0; viaRef.current?.move(leg, last, false); });
      };
      const up = (ev: MouseEvent) => {
        window.removeEventListener("mousemove", move);
        window.removeEventListener("mouseup", up);
        cancelAnimationFrame(raf);
        map.dragging.enable();
        el.classList.remove("bbn-route-dragging");
        if (!started) return;
        swallowClick();
        viaRef.current?.move(leg, at(ev), true);
      };
      window.addEventListener("mousemove", move);
      window.addEventListener("mouseup", up);
    };
    const dragHint = canVia ? '<span class="bbn-tip-hint">Drag to change the route</span>' : "";
    const hover = (l: L.Polyline) => {
      if (!canVia) return l;
      l.on("mousedown", startDrag);
      l.on("mouseover", () => el.classList.add("bbn-route-hover"));
      l.on("mouseout", () => el.classList.remove("bbn-route-hover"));
      return l;
    };
    const ghost = (steps: number[], color: string) =>
      L.polyline(steps.map((r) => graph.edgeCoords(r)), { color, weight: 2.5, opacity: 0.55, dashArray: "2 6", interactive: false }).addTo(group);
    if (ghosts && plan) {
      const T = today?.byProfile[profile];
      // Long dashes (the switch's Today row draws the same sample): short round dashes read as "…"
      if (T) ghost(T.steps, "#111").setStyle({ weight: 3, opacity: 0.75, dashArray: "6 5", lineCap: "butt" }).bindTooltip("Today's route");
    } else if (ghosts)
      for (const [p, x] of Object.entries(routes.byProfile)) if (p !== profile && x) ghost(x.steps, "#444");
    // White casing, then one polyline per run of the same class
    L.polyline(R.steps.map((r) => graph.edgeCoords(r)), { color: "#fff", weight: 10, opacity: 0.9, interactive: false }).addTo(group);
    // An invisible wide line under the coloured runs, so the drag can start a little off the line
    if (canVia)
      hover(L.polyline(R.steps.map((r) => graph.edgeCoords(r)), { color: "#000", weight: 18, opacity: 0, bubblingMouseEvents: false }))
        .bindTooltip(dragHint, { sticky: true })
        .addTo(group);
    let run: LatLng[] = [];
    let cls: string | null = null;
    const flush = () => {
      if (!run.length || !cls) return;
      const isNew = cls === "new";
      const label = isNew ? NEW_LINK_LABEL : CLASS_LABEL[cls as keyof typeof CLASS_LABEL];
      const line = L.polyline(run, { color: isNew ? REC_COLOR : CLASS_COLOR[cls as keyof typeof CLASS_COLOR], weight: 6, opacity: 0.95, bubblingMouseEvents: false });
      hover(line).addTo(group).bindTooltip(dragHint ? `${label}<br>${dragHint}` : label, { sticky: true });
    };
    for (const r of R.steps) {
      const c = graph.isNew(r, plan) ? "new" : graph.classOf(r, plan), pts = graph.edgeCoords(r);
      if (c !== cls) {
        flush();
        run = [pts[0]];
        cls = c;
      }
      run.push(...pts.slice(1));
    }
    flush();
    // Dashed hop from each pin to where it snapped onto the street graph
    [routes.s, routes.t].forEach((n, i) => {
      const p = pins[i];
      if (p) L.polyline([p, graph.nodeLatLng(n)], { color: "#111", weight: 1.5, dashArray: "3 4", interactive: false }).addTo(group);
    });
    return () => {
      group.remove();
      el.classList.remove("bbn-route-hover");
    };
  }, [map, graph, routes, profile, ghosts, pins, active, plan, today, canVia]);
}
