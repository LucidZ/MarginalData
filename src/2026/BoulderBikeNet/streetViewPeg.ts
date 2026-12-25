// The Street View person. A map button above the zoom buttons: drag the person onto the map and,
// while dragging, the street it would stand on lights up with its name; let go and it stands there,
// an arrow at its feet showing which way Street View will face, and the Street View card opens.
// The standing person can be dragged again. Any Street View spot (route or network line clicks too)
// shows the standing person. Home-made: Google's own control only exists on Google's maps.
import { useEffect, useRef } from "react";
import L from "leaflet";
import type { PhotoTarget } from "./types";
import type { LatLng } from "./routing";

/** Where a drop would land: the card's target, plus the street to light up and its short name. */
export interface PegHit extends PhotoTarget {
  line: LatLng[][];
  label: string;
}
/** Snap a spot to a street within `radiusM`; `heading` is the drag's compass direction, if any. */
export type PegSnap = (lat: number, lng: number, radiusM: number, heading: number | null) => PegHit | null;

const SNAP_PX = 25; // reach of a drop, in screen pixels at the current zoom
const BOX = 56; // icon box; the feet are at its centre

// Person 20 px tall standing on the box centre; the arrow sits on a 24 px ring, beyond the figure
// whichever way it points, its shaft tucked behind the body
const MAN = `<svg class="bbn-peg-man" viewBox="0 0 24 24" aria-hidden="true">
  <circle cx="12" cy="4.6" r="3.1"/>
  <path d="M8.3 9.8c0-1.1.9-2 2-2h3.4c1.1 0 2 .9 2 2v5.1h-1.8V22h-3.8v-7.1H8.3z"/>
</svg>`;
const arrow = (bearing: number) => `<svg class="bbn-peg-dir" viewBox="-28 -28 56 56" style="transform: rotate(${bearing}deg)" aria-hidden="true">
  <path d="M0 -9V-19" />
  <path d="M0 -27 L5.5 -18 L-5.5 -18 Z" />
</svg>`;
const pegHtml = (bearing: number | null) => `<span class="bbn-peg-shadow"></span>${bearing === null ? "" : arrow(bearing)}${MAN}`;

export function useStreetViewPeg(map: L.Map | null, target: PhotoTarget | null, snap: PegSnap, onPlace: (t: PhotoTarget) => void) {
  const snapRef = useRef(snap);
  snapRef.current = snap;
  const place = useRef(onPlace);
  place.current = onPlace;
  const standing = useRef<L.Marker | null>(null);

  // One drag, from the corner button or from the standing person
  const beginDrag = useRef<(e: PointerEvent, lifted: (HTMLElement | null | undefined)[]) => void>(() => {});
  useEffect(() => {
    if (!map) return;
    beginDrag.current = (e, lifted) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const box = map.getContainer();
      const ghost = document.createElement("div");
      ghost.className = "bbn-peg-ghost";
      const preview = L.layerGroup().addTo(map);
      const trail: [number, number][] = [[e.clientX, e.clientY]];
      let moved = false, hit: PegHit | null = null, raf = 0, last = e;

      // Compass direction of the last ~30 px of the drag (screen is north-up)
      const heading = (): number | null => {
        const [x1, y1] = trail[trail.length - 1];
        for (let i = trail.length - 2; i >= 0; i--) {
          const [x0, y0] = trail[i];
          if (Math.hypot(x1 - x0, y1 - y0) >= 30 || i === 0) {
            if (Math.hypot(x1 - x0, y1 - y0) < 6) return null;
            return ((Math.atan2(x1 - x0, -(y1 - y0)) * 180) / Math.PI + 360) % 360;
          }
        }
        return null;
      };
      const overMap = (ev: PointerEvent) => {
        const r = box.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
        if (x < 0 || y < 0 || x > r.width || y > r.height) return null;
        if (document.elementFromPoint(ev.clientX, ev.clientY)?.closest(".leaflet-control, .bbn-maplegend, .bbn-photo, .bbn-top, .bbn-round, .bbn-layers")) return null;
        return L.point(x, y);
      };
      const update = () => {
        raf = 0;
        const pt = overMap(last);
        hit = null;
        if (pt) {
          const ll = map.containerPointToLatLng(pt);
          const radius = map.distance(ll, map.containerPointToLatLng(pt.add([SNAP_PX, 0])));
          hit = snapRef.current(ll.lat, ll.lng, radius, heading());
        }
        preview.clearLayers();
        ghost.classList.toggle("bbn-peg-miss", !hit);
        ghost.innerHTML = pegHtml(hit ? hit.bearing : null) + (hit ? `<span class="bbn-peg-label">${escapeHtml(hit.label)}</span>` : "");
        // With a street in reach the person jumps onto the spot it will stand on; otherwise it follows the pointer
        const r = box.getBoundingClientRect(), at = hit ? map.latLngToContainerPoint([hit.lat, hit.lng]) : null;
        ghost.style.left = `${at ? r.left + at.x : last.clientX}px`;
        ghost.style.top = `${at ? r.top + at.y : last.clientY}px`;
        if (hit) {
          L.polyline(hit.line, { color: "#fff", weight: 11, opacity: 0.9, interactive: false }).addTo(preview);
          L.polyline(hit.line, { color: "#1f2937", weight: 5, opacity: 0.85, interactive: false }).addTo(preview);
        }
      };
      const onMove = (ev: PointerEvent) => {
        last = ev;
        trail.push([ev.clientX, ev.clientY]);
        if (trail.length > 40) trail.shift();
        if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return;
        if (!moved) {
          moved = true;
          ghost.style.left = `${ev.clientX}px`;
          ghost.style.top = `${ev.clientY}px`;
          document.body.appendChild(ghost);
          box.classList.add("bbn-peg-target");
          for (const el of lifted) if (el) el.style.visibility = "hidden";
        }
        if (!raf) raf = requestAnimationFrame(update);
      };
      const end = (cancelled: boolean) => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        if (raf) {
          cancelAnimationFrame(raf);
          update();
        }
        ghost.remove();
        preview.remove();
        box.classList.remove("bbn-peg-target");
        for (const el of lifted) if (el) el.style.visibility = "";
        if (!moved) return;
        // The release also fires a click on the map, which would drop a route pin. Some browsers send
        // it a task or more later, so swallow the first click for a short while, not just this tick.
        const eat = (c: MouseEvent) => {
          c.stopPropagation();
          c.preventDefault();
        };
        window.addEventListener("click", eat, { capture: true, once: true });
        setTimeout(() => window.removeEventListener("click", eat, { capture: true }), 400);
        // Off the map or no street in reach: nothing happens (a lifted person goes back where it was)
        if (!cancelled && hit) place.current({ lat: hit.lat, lng: hit.lng, bearing: hit.bearing, title: hit.title });
      };
      const onUp = (ev: PointerEvent) => {
        last = ev;
        end(false);
      };
      const onCancel = () => end(true);
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    };
  }, [map]);

  // The corner button
  useEffect(() => {
    if (!map) return;
    const Peg = L.Control.extend({
      onAdd() {
        const box = L.DomUtil.create("div", "leaflet-bar bbn-peg");
        const btn = L.DomUtil.create("button", "bbn-peg-btn", box);
        btn.type = "button";
        btn.innerHTML = MAN;
        btn.title = "Drag onto a street for Street View";
        btn.setAttribute("aria-label", "Street View: drag onto a street");
        L.DomEvent.disableClickPropagation(box);
        L.DomEvent.disableScrollPropagation(box);
        // Only one person: the standing one (if any) is lifted too, and comes back if the drop misses
        btn.addEventListener("pointerdown", (e) =>
          beginDrag.current(e, [btn.querySelector<HTMLElement>("svg"), standing.current?.getElement()]),
        );
        return box;
      },
    });
    // Leaflet stacks bottom-corner controls upward in add order: added after zoom, it sits above it
    const c = new Peg({ position: "bottomright" }).addTo(map);
    return () => {
      c.remove();
    };
  }, [map]);

  // The standing person at the card's spot, draggable to a new one
  const lat = target?.lat, lng = target?.lng, bearing = target?.bearing ?? null;
  useEffect(() => {
    if (!map || lat === undefined || lng === undefined) return;
    const m = L.marker([lat, lng], {
      icon: L.divIcon({ className: "bbn-peg-stand", html: pegHtml(bearing), iconSize: [BOX, BOX], iconAnchor: [BOX / 2, BOX / 2] }),
      interactive: false, // the figure's own DOM listeners do the dragging; the box around it lets clicks through
      keyboard: false,
      zIndexOffset: 2000,
    }).addTo(map);
    const el = m.getElement()!;
    el.title = "Drag to look somewhere else";
    L.DomEvent.disableClickPropagation(el);
    el.addEventListener("pointerdown", (e) => beginDrag.current(e, [el]));
    standing.current = m;
    return () => {
      m.remove();
      standing.current = null;
    };
  }, [map, lat, lng, bearing]);
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}
