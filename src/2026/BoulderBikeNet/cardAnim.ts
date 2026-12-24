// Moving parts the "how it works" cards share: fades, dots, ripples and a canvas over the map for things that ride.
import L from "leaflet";

/** What rides a card's streets: a simulated trip. */
export const TRIP_COLOR = "#f08c00";

/** Fade canvas layers in (CSS can't reach them): `set(k)` styles one at k = 0..1 after its delay. */
export function fadeIn<T>(items: { x: T; delay: number }[], set: (x: T, k: number) => void, ms = 450): () => void {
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

/** The cards' own panes, each a canvas of its own so animating one never redraws the page's thousands of path segments:
 * lines under the paths and the plan, lines over them, and points over everything but the number badges. */
const PANES = { "bbn-mesh": "390", "bbn-over": "420", "bbn-seeds": "450" };
export function cardPane(map: L.Map, name: keyof typeof PANES) {
  if (map.getPane(name)) return;
  const pane = map.createPane(name);
  pane.style.zIndex = PANES[name];
  pane.style.pointerEvents = "none";
}

/** One ring spreading out of each point, fading. */
export function ripples(map: L.Map, at: { ll: L.LatLng; delay: number }[]): () => void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  cardPane(map, "bbn-seeds");
  const group = L.featureGroup().addTo(map);
  const rings = at.map(({ ll, delay }) => ({
    x: L.circleMarker(ll, { pane: "bbn-seeds", radius: 1, color: "#222", weight: 2, fill: false, interactive: false }).addTo(group),
    delay,
  }));
  const stop = fadeIn(rings, (m, k) => void m.setStyle({ opacity: k ? 0.8 * (1 - k) : 0, radius: 3 + 15 * k }), 1000);
  return () => {
    stop();
    group.remove();
  };
}

/** White dots that fade in from the middle outward (`from`, else the map's) over `spread` ms, each with a ripple if asked. */
export function dotsFromCenter(map: L.Map, lls: L.LatLng[], radius: number, { from = map.getCenter(), spread = 500, ripple = false } = {}) {
  cardPane(map, "bbn-seeds");
  const group = L.featureGroup().addTo(map);
  const pts = lls.map((ll) => ({
    m: L.circleMarker(ll, { pane: "bbn-seeds", radius, color: "#333", weight: radius > 3 ? 1.3 : 1, fillColor: "#fff", interactive: false }).addTo(group),
    d: from.distanceTo(ll),
  }));
  const far = Math.max(1, ...pts.map((q) => q.d));
  const stop = fadeIn(pts.map((q) => ({ x: q.m, delay: (spread * q.d) / far })), (m, k) => m.setStyle({ opacity: k, fillOpacity: k }));
  const still = ripple ? ripples(map, pts.map((q) => ({ ll: q.m.getLatLng(), delay: (spread * q.d) / far }))) : () => {};
  return { group, markers: pts.map((q) => q.m), stop: () => (stop(), still()) };
}

/** Fade a card's layers out, then drop them: what an effect's cleanup returns to leave without a blink. */
export function fadeAway(map: L.Map, group: L.FeatureGroup, set: (k: number) => void, ms = 400) {
  const t0 = performance.now();
  const tick = (t: number) => {
    if (!map.getPane("mapPane")) return; // the page is gone, and the map with it
    const k = Math.max(0, 1 - (t - t0) / ms);
    if (!k) return void group.remove();
    set(k);
    requestAnimationFrame(tick);
  };
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) group.remove();
  else requestAnimationFrame(tick);
}

/** A canvas over the map, redrawn every frame until stopped or `draw` says it's over (true). `at` = where a point is on it now. */
export function drawOver(map: L.Map, draw: (ctx: CanvasRenderingContext2D, at: (ll: L.LatLng) => L.Point, t: number) => boolean): () => void {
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
    if (draw(ctx, (ll) => map.latLngToContainerPoint(ll), Math.max(0, t - t0))) stop();
    else raf = requestAnimationFrame(tick);
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    map.off("zoomstart", zoomOn).off("zoomend", zoomOff);
    canvas.remove();
  };
  raf = requestAnimationFrame(tick);
  return stop;
}
