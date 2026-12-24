// A slower zoom for the "how it works" cards. Leaflet's own flyTo stretches the path canvases like a picture until it
// lands (thick, blurry lines going in; a shrinking patch of map going out), so this redraws them on the way.
import L from "leaflet";

const IN_MS = 1500, OUT_MS = 2000;

/** The canvas renderers' private parts: 1.9 has no public way to redraw one mid-flight without reloading the tiles. */
interface Drawing {
  _renderer?: { _onViewPreReset(): void; _reset(): void };
  _paneRenderers?: Record<string, { _onViewPreReset(): void; _reset(): void }>;
}
function redraw(this: L.Map) {
  const m = this as unknown as Drawing;
  for (const r of [m._renderer, ...Object.values(m._paneRenderers ?? {})]) {
    r?._onViewPreReset(); // one draw per frame, not two
    r?._reset();
  }
}
const landed = (e: L.LeafletEvent) => void (e.target as L.Map).off("zoom", redraw).off("zoomend", landed);

/** Frame `to`, gliding if it's a zoom level or more away. Returns the ms it takes (0: there already, or a short hop). */
export function glide(map: L.Map, to: L.LatLngBounds, opts: L.FitBoundsOptions): number {
  const pad = L.point(opts.paddingTopLeft ?? [0, 0]).add(L.point(opts.paddingBottomRight ?? [0, 0]));
  const by = Math.min(map.getBoundsZoom(to, false, pad), opts.maxZoom ?? Infinity) - map.getZoom();
  if (Math.abs(by) < 1 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    map.fitBounds(to, opts);
    return 0;
  }
  const ms = by > 0 ? IN_MS : OUT_MS;
  map.flyToBounds(to, { ...opts, duration: ms / 1000 });
  map.on("zoom", redraw).on("zoomend", landed); // after flyToBounds, which ends any glide before it
  return ms;
}
