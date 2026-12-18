// A little person in the map's bottom-right corner, above the zoom buttons: drag it onto the map
// and let go to open the Street View card for that spot. Home-made: Google's own drag-to-Street-View
// control only exists on Google's maps.
import { useEffect, useRef } from "react";
import L from "leaflet";

const PERSON = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
  <circle cx="12" cy="5" r="3.2" fill="currentColor"/>
  <path d="M8.2 10.2c0-1.1.9-2 2-2h3.6c1.1 0 2 .9 2 2v5.3h-1.9V22h-3.8v-6.5H8.2z" fill="currentColor"/>
</svg>`;

export function useStreetViewPeg(map: L.Map | null, onDrop: (lat: number, lng: number) => void) {
  const drop = useRef(onDrop);
  drop.current = onDrop;

  useEffect(() => {
    if (!map) return;
    const Peg = L.Control.extend({
      onAdd() {
        const box = L.DomUtil.create("div", "leaflet-bar bbn-peg");
        const btn = L.DomUtil.create("button", "bbn-peg-btn", box);
        btn.type = "button";
        btn.innerHTML = PERSON;
        btn.title = "Drag onto the map for Street View";
        btn.setAttribute("aria-label", "Street View: drag onto the map");
        L.DomEvent.disableClickPropagation(box);
        L.DomEvent.disableScrollPropagation(box);

        btn.addEventListener("pointerdown", (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          const ghost = document.createElement("div");
          ghost.className = "bbn-peg-ghost";
          ghost.innerHTML = PERSON;
          const place = (x: number, y: number) => {
            ghost.style.left = `${x}px`;
            ghost.style.top = `${y}px`;
          };
          place(e.clientX, e.clientY);
          let moved = false;
          const x0 = e.clientX, y0 = e.clientY;
          const onMove = (ev: PointerEvent) => {
            if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
            if (!moved) {
              moved = true;
              document.body.appendChild(ghost);
              map.getContainer().classList.add("bbn-peg-target");
            }
            place(ev.clientX, ev.clientY);
          };
          const end = (ev: PointerEvent, cancelled: boolean) => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onCancel);
            ghost.remove();
            map.getContainer().classList.remove("bbn-peg-target");
            if (cancelled || !moved) return;
            // The release also fires a click on whatever is under it (the map would drop a route pin):
            // swallow that one click
            const eat = (c: MouseEvent) => {
              c.stopPropagation();
              c.preventDefault();
            };
            window.addEventListener("click", eat, { capture: true, once: true });
            setTimeout(() => window.removeEventListener("click", eat, { capture: true }), 0);
            // The feet sit on the pointer: that's the spot. Ignore drops back onto the controls or off the map.
            const r = map.getContainer().getBoundingClientRect();
            const x = ev.clientX - r.left, y = ev.clientY - r.top;
            if (x < 0 || y < 0 || x > r.width || y > r.height) return;
            const under = document.elementFromPoint(ev.clientX, ev.clientY);
            if (under?.closest(".leaflet-control, .bbn-maplegend, .bbn-photo")) return;
            const ll = map.containerPointToLatLng([x, y]);
            drop.current(ll.lat, ll.lng);
          };
          const onUp = (ev: PointerEvent) => end(ev, false);
          const onCancel = (ev: PointerEvent) => end(ev, true);
          window.addEventListener("pointermove", onMove);
          window.addEventListener("pointerup", onUp);
          window.addEventListener("pointercancel", onCancel);
        });
        return box;
      },
    });
    const c = new Peg({ position: "bottomright" });
    // Leaflet stacks bottom-corner controls upward in add order: added after zoom, it sits above it
    c.addTo(map);
    return () => {
      c.remove();
    };
  }, [map]);
}
