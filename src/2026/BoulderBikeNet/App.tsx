import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useJsonData } from "../../hooks/useJsonData";
import { DEFAULT_VERSION, type GraphData, type NetworkData, type PhotoTarget, type ProfileId, type SidewalkPref, type ToolId } from "./types";
import { BikeGraph, type LatLng } from "./routing";
import { type PegSnap, useStreetViewPeg } from "./streetViewPeg";
import {
  isGrow,
  planFeatures,
  toolFeatures,
  useFixLayer,
  useLinkPieces,
  useNetworkLayers,
  useSeedLayer,
  type FixStage,
  type NetworkView,
  type Pick,
} from "./networkLayers";
import { usePins, useRouteLayers, useVias, type Slots, type ViaEdit } from "./routeLayers";
import { PlaceIndex, type Place, type PlacesData } from "./search";
import { CLASS_COLOR, CLASS_LABEL, CRASH_COLOR, DEFAULT_TOOL, NEW_LINK_LABEL, REC_COLOR, planName } from "./style";
import NetworkPanel, { growMax } from "./NetworkPanel";
import RoutePanel, { type GraphStatus, type PlanInfo } from "./RoutePanel";
import StreetViewPanel from "./StreetViewPanel";
import Notes, { type NoteId } from "./Notes";
import About from "./About";
import Explainer, { EXPLAIN, EXPLAIN_EXAMPLE, EXPLAIN_MI, type ExplainStep } from "./Explainer";
import "./App.css";

type Snap = "peek" | "half" | "full"; // phone bottom-sheet stops
type Pane = "main" | "about" | "network"; // the card's views: the ride, ⓘ and how the plan is picked

// Desktop: the panel is a card floating over the map's top-left corner (width + margin, see App.css)
const CARD_EDGE = 340 + 12;

const InfoIcon = () => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
    <circle cx="10" cy="10" r="8.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
    <circle cx="10" cy="6.2" r="1.1" fill="currentColor" />
    <path d="M10 9v5.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);
const RouteIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="6" cy="19" r="2.2" />
    <circle cx="18" cy="5" r="2.2" />
    <path d="M8.2 19H16a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h7.8" />
  </svg>
);
// Network pane: three nodes joined by paths
const NetworkIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <path d="M7.4 7.6 10.6 15.4M13.4 15.4l3.2-7.8M8.4 6h7.2" />
    <circle cx="6" cy="6" r="2.4" />
    <circle cx="18" cy="6" r="2.4" />
    <circle cx="12" cy="18" r="2.4" />
  </svg>
);

const PHONE = "(max-width: 760px)";
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
// Today's route has to leave the planned one for about a block before the legend names its dashed line
const TODAY_OFF_MIN_M = 200;
function useMedia(q: string) {
  const [on, setOn] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const f = () => setOn(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [q]);
  return on;
}

const INITIAL_VIEW: NetworkView = {
  version: DEFAULT_VERSION,
  tool: DEFAULT_TOOL,
  diff: true,
  mi: EXPLAIN_MI,
  layers: { protected: true, painted: false, crashes: false },
};

export default function App() {
  // Map-first app shell: the page itself doesn't scroll (so panel scrolling never drags the map off
  // screen) and the app fills the viewport below the site header. On phones the panel is a bottom
  // sheet over the map.
  const rootRef = useRef<HTMLDivElement>(null);
  const fromRef = useRef<HTMLDivElement>(null);
  const phone = useMedia(PHONE);
  const coarse = useMedia("(pointer: coarse)");
  const [rootH, setRootH] = useState(0);
  const [peekH, setPeekH] = useState(170);
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.classList.add("bbn-shell");
    const root = rootRef.current!;
    const header = document.querySelector(".site-header");
    const measure = () => {
      root.style.setProperty("--bbn-header-h", `${header?.getBoundingClientRect().height ?? 0}px`);
      setRootH(root.clientHeight);
      measurePeek.current();
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    if (header) ro.observe(header);
    return () => {
      html.classList.remove("bbn-shell");
      ro.disconnect();
    };
  }, []);
  // Phone peek: down to the ride's Today/Plan rows (and the plan's note under them) once there is a ride, else the title and From/To boxes
  const measurePeek = useRef(() => {});
  measurePeek.current = () => {
    const q = (sel: string) => rootRef.current?.querySelector<HTMLElement>(sel);
    const end = q(".bbn-head-line") ?? q(".bbn-pick") ?? fromRef.current;
    if (end) setPeekH(end.offsetTop + end.offsetHeight + 12);
  };
  const [snap, setSnap] = useState<Snap>("peek");
  const [dragH, setDragH] = useState<number | null>(null);
  const stops: Record<Snap, number> = {
    peek: Math.min(peekH, Math.round(rootH * 0.45)),
    half: Math.round(rootH * 0.5),
    full: Math.max(rootH - 56, 0),
  };
  const sheetH = phone ? dragH ?? stops[snap] : 0;
  const dragRef = useRef<{ y0: number; h0: number; moved: boolean } | null>(null);
  const onHandleDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { y0: e.clientY, h0: sheetH, moved: false };
  };
  const onHandleMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dy = e.clientY - d.y0;
    if (Math.abs(dy) > 4) d.moved = true;
    if (d.moved) setDragH(Math.min(Math.max(d.h0 - dy, 48), stops.full));
  };
  const onHandleUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    if (!d.moved) setSnap(snap === "peek" ? "half" : snap === "half" ? "full" : "peek"); // tap cycles
    else if (dragH !== null) {
      const near = (Object.keys(stops) as Snap[]).reduce((a, b) => (Math.abs(stops[b] - dragH) < Math.abs(stops[a] - dragH) ? b : a));
      setSnap(near);
    }
    setDragH(null);
  };
  // Map framing keeps clear of the sheet; a full sheet drops to half so the framed spot is visible
  const reveal = (): L.FitBoundsOptions => {
    if (!phone) return { paddingTopLeft: [CARD_EDGE + 40, 40], paddingBottomRight: [50, 40] };
    const s = snap === "full" ? "half" : snap;
    if (s !== snap) setSnap(s);
    return { paddingTopLeft: [40, 40], paddingBottomRight: [40, stops[s] + 30] };
  };

  const { data, error } = useJsonData<NetworkData>("/data/boulder-bikenet/network.json");
  const [pane, setPane] = useState<Pane>("main");
  // The network pane draws the whole plan, interactive (rank badges, tooltips, clicks select)
  const showNetwork = pane === "network";
  const togglePane = (p: Pane) => setPane((cur) => (cur === p ? "main" : p));
  // The page opens on the plan, drawn at the default miles (no grow-in on load)
  const [view, setViewRaw] = useState<NetworkView>(INITIAL_VIEW);
  const [selected, setSelected] = useState<number | null>(null); // geometry index of the highlighted rec
  // Leaving the network pane drops its list's highlight
  useEffect(() => {
    if (pane !== "network") setSelected(null);
  }, [pane]);
  // Miles drawn while the plan grows in after a Today -> plan flip (null = view.mi; see switchPlan)
  const growRaf = useRef(0);
  const [growMi, setGrowMi] = useState<number | null>(null);
  const stopGrow = () => {
    cancelAnimationFrame(growRaf.current);
    setGrowMi(null);
  };
  const setView = (v: NetworkView) => {
    stopGrow();
    if (v.tool !== view.tool || v.version !== view.version) setSelected(null);
    setViewRaw(v);
  };
  const [photo, setPhoto] = useState<PhotoTarget | null>(null);

  // The street graph and the address list
  const [graph, setGraph] = useState<BikeGraph | null>(null);
  const [graphStatus, setGraphStatus] = useState<GraphStatus>("loading");
  const [places, setPlaces] = useState<PlaceIndex | null>(null);
  const [pins, setPins] = useState<Slots>([null, null]);
  // Points the ride goes through between A and B, in order (desktop: drag the route to add one)
  const [vias, setVias] = useState<LatLng[]>([]);
  const [labels, setLabels] = useState<[string, string]>(["", ""]);
  const [locateMsg, setLocateMsg] = useState("");
  const [profile, setProfile] = useState<ProfileId>("balanced");
  // Dashed line on the map: with the plan, today's route where it differs; on today's network, none
  const [sidewalkPref, setSidewalkPref] = useState<SidewalkPref>("road");
  // The Today / plan switch, page-wide: Today hides the green suggestions and routes on today's network
  const [planOn, setPlanOn] = useState(true);
  const [explaining, setExplaining] = useState<ExplainStep | null>(null); // a method's "how it works" card
  // Notes cover the panel (explainer card or network panel), which comes back as it was on close
  const [notes, setNotes] = useState<{ focus: NoteId | null } | null>(null);
  // An explainer returns to the panel as it was, on the method it explained
  const beforeExplain = useRef<{ view: NetworkView; tool: ToolId } | null>(null);
  const [seedStage, setSeedStage] = useState<0 | 1 | 2>(0); // Grow card: its seed points, then its mesh
  const [fixStage, setFixStage] = useState<FixStage>(0); // Fix card: contact points, then candidate gaps, then fade
  const [tourN, setTourN] = useState<number | null>(null); // Fix/Link cards: recommendations drawn so far (null = all)
  useEffect(() => {
    if (graph) return;
    let cancelled = false;
    setGraphStatus("loading");
    fetch("/data/boulder-bikenet/graph.json")
      .then((r) => {
        if (!r.ok) throw new Error(`graph.json: ${r.status}`);
        return r.json() as Promise<GraphData>;
      })
      .then((D) => {
        if (cancelled) return;
        setGraph(new BikeGraph(D));
        setGraphStatus("ready");
      })
      .catch((e) => {
        console.error(e);
        if (!cancelled) setGraphStatus("error");
      });
    fetch("/data/boulder-bikenet/places.json")
      .then((r) => (r.ok ? (r.json() as Promise<PlacesData>) : Promise.reject(new Error(`places.json: ${r.status}`))))
      .then((D) => !cancelled && setPlaces(new PlaceIndex(D)))
      .catch((e) => console.error(e)); // search box stays disabled; map clicks still work
    return () => {
      cancelled = true;
    };
  }, [graph]);
  const ride = useMemo(() => (pins[0] && pins[1] ? [pins[0], ...vias, pins[1]] : null), [pins, vias]);
  const today = useMemo(() => (graph && ride ? graph.routeVia(ride, sidewalkPref) : null), [graph, ride, sidewalkPref]);

  // "With BikeNetKit's plan": the network view's recommendations become protected edges
  const planOnRoute = planOn && !!graph && !!data;
  const allRecs = useMemo(() => (data ? toolFeatures(data, view.version, view.tool) : []), [data, view.version, view.tool]);
  const inPlan = useMemo(() => (data ? planFeatures(data, view).length : 0), [data, view]);
  const recEdges = useMemo(() => (graph ? allRecs.map((p) => graph.D.plan?.[p.g] ?? []) : []), [graph, allRecs]);
  // The planned ride is routed even while the map shows today's, so the ride card can show both
  const planMask = useMemo(() => (graph && data ? graph.planMask(recEdges.slice(0, inPlan)) : undefined), [graph, data, recEdges, inPlan]);
  const planned = useMemo(() => (graph && planMask && ride ? graph.routeVia(ride, sidewalkPref, planMask) : null), [graph, planMask, ride, sidewalkPref]);
  const mask = planOnRoute ? planMask : undefined;
  // The switch's network number: how much of the protected network joins up, today and with the plan
  const todayShare = useMemo(() => (graph ? graph.connectedShare() : null), [graph]);
  const planShare = useMemo(() => (graph && planMask ? graph.connectedShare(planMask) : null), [graph, planMask]);
  const routes = mask ? planned : today;
  const firstK = useMemo(
    () => (planOnRoute && graph && today ? graph.improvesAt(today, profile, sidewalkPref, recEdges) : null),
    [planOnRoute, graph, today, profile, sidewalkPref, recEdges],
  );
  // How far today's route strays from the planned one: the dashed line only shows where it does
  const todayOff = useMemo(() => {
    const R = planned?.byProfile[profile], T = today?.byProfile[profile];
    return graph && R && T ? graph.metresOff(T, R) : 0;
  }, [graph, planned, today, profile]);

  // Pin edits. `label` defaults to the nearest address.
  const placesRef = useRef(places);
  placesRef.current = places;
  const setSlot = useCallback((i: number, ll: LatLng | null, label?: string) => {
    setPins((prev) => (i ? [prev[0], ll] : [ll, prev[1]]));
    setLabels((prev) => {
      const text = !ll ? "" : label ?? placesRef.current?.nearest(ll) ?? "Dropped pin";
      return i ? [prev[0], text] : [text, prev[1]];
    });
  }, []);
  const movePin = useCallback((i: number, ll: LatLng, done: boolean) => {
    if (done) setSlot(i, ll);
    else setPins((prev) => (i ? [prev[0], ll] : [ll, prev[1]]));
  }, [setSlot]);

  // Map
  const mapDiv = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<L.Map | null>(null);
  useEffect(() => {
    if (!mapDiv.current) return;
    const m = L.map(mapDiv.current, { preferCanvas: true, zoomControl: false }).setView([40.015, -105.255], 13);
    L.control.zoom({ position: "bottomright" }).addTo(m); // the Street View card sits just left of these
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
      attribution: "Tiles &copy; Esri | Data &copy; OpenStreetMap contributors, City of Boulder",
      maxZoom: 19,
      maxNativeZoom: 16,
    }).addTo(m);
    setMap(m);
    return () => {
      m.remove();
    };
  }, []);
  useEffect(() => {
    if (!map || !data) return;
    const b = L.geoJSON(data.boundary, { style: { color: "#888", weight: 1, fill: false, dashArray: "4 4" }, interactive: false }).addTo(map);
    return () => {
      b.remove();
    };
  }, [map, data]);

  const select = useCallback((p: Pick) => setSelected(p.p.g), []);
  // The whole plan on the map: from the network pane, and while a method's "how it works" card is open (the route
  // and its pins step aside for the card)
  const routeShown = explaining === null;
  // Outside the network pane the map shows the plan at a glance, with or without a ride plotted over it:
  // lines only, taps fall through to the map (pins)
  const glance = routeShown && !showNetwork;
  // Flipping Today -> plan grows the plan in from 0 (drawing only: routing and the numbers use view.mi)
  const shownView = growMi === null ? view : { ...view, mi: growMi };
  useNetworkLayers(map, data, shownView, selected, true, select, glance && !planOn ? 0 : tourN, glance, glance && !!(pins[0] && pins[1]));
  useSeedLayer(map, data, seedStage, view.mi);
  useFixLayer(map, data, fixStage);
  useLinkPieces(map, data, explaining === "link" ? (tourN ?? Infinity) : null);
  usePins(map, pins, movePin, routeShown);
  // Via points: desktop only (on a phone, dragging the line would fight panning the map). A dropped via
  // sits on the street node the ride is routed through, so the line always passes under it.
  const viaOk = !phone && !coarse;
  const snapVia = (ll: LatLng): LatLng => {
    const n = graph?.snap(ll) ?? -1;
    return graph && n >= 0 ? graph.nodeLatLng(n) : ll;
  };
  const viaEdit: ViaEdit = {
    add: (i, ll) => setVias((v) => [...v.slice(0, i), ll, ...v.slice(i)]),
    move: (i, ll, done) => setVias((v) => v.map((x, j) => (j === i ? (done ? snapVia(ll) : ll) : x))),
    remove: (i) => setVias((v) => v.filter((_, j) => j !== i)),
  };
  useVias(map, vias, viaEdit, routeShown && !!ride);
  const planGeoms = useMemo(() => (mask && data ? planFeatures(data, shownView).map((p) => data.geoms[p.g]) : null), [mask, data, view, growMi]); // eslint-disable-line react-hooks/exhaustive-deps
  useRouteLayers(map, graph, routes, profile, planOn, pins, routeShown, mask, mask ? today : null, planGeoms, viaOk ? viaEdit : null);
  // Tests plot rides and read their lines here (the map draws to canvas)
  if (import.meta.env.DEV)
    (window as unknown as { __bbn: unknown }).__bbn = {
      ready: !!graph,
      ride: (la: LatLng, lb: LatLng, a?: string, b?: string) => {
        setVias([]);
        setSlot(0, la, a);
        setSlot(1, lb, b);
        frame(la, lb);
      },
      vias,
      line: (which: "today" | "plan") => (which === "today" ? today : planned)?.byProfile[profile]?.steps.flatMap((r) => graph!.edgeCoords(r)) ?? [],
      px: ([lat, lng]: LatLng) => {
        const p = map!.latLngToContainerPoint([lat, lng]), r = map!.getContainer().getBoundingClientRect();
        return [r.left + p.x, r.top + p.y];
      },
    };

  // The Street View person. Dropped (or dragged while standing) it snaps to the nearest street in reach,
  // favouring the plotted route. It faces the route's direction of travel when it lands on the route,
  // otherwise the way it was being dragged along the street.
  const routeDir = useMemo(() => {
    const m = new Map<number, 1 | -1>();
    const R = routeShown ? routes?.byProfile[profile] : null;
    for (const r of R?.steps ?? []) m.set(r >= 0 ? r : -r - 1, r >= 0 ? 1 : -1);
    return m;
  }, [routeShown, routes, profile]);
  const pegSnap: PegSnap = (lat, lng, radius, heading) => {
    if (!graph) return null;
    const hit = graph.nearestEdge([lat, lng], radius, routeDir);
    if (!hit) return null;
    const dir = routeDir.get(hit.k), turn = (b: number) => (b + 180) % 360;
    const bearing = dir !== undefined
      ? (dir > 0 ? hit.bearing : turn(hit.bearing))
      : heading !== null && Math.cos(((heading - hit.bearing) * Math.PI) / 180) < 0 ? turn(hit.bearing) : hit.bearing;
    const onRoute = dir !== undefined, plan = onRoute ? mask : undefined;
    const cls = graph.isNew(hit.k, plan) ? NEW_LINK_LABEL : CLASS_LABEL[graph.classOf(hit.k, plan)];
    const what = hit.name ? `${hit.name}: ${cls.toLowerCase()}` : cls;
    return {
      lat: hit.at[0], lng: hit.at[1], bearing,
      title: onRoute ? `Your route: ${hit.name ? `${hit.name}, ` : ""}${cls.toLowerCase()}` : what,
      label: hit.name || cls,
      line: graph.streetAround(hit.k, hit.at, 200),
    };
  };
  useStreetViewPeg(map, photo, pegSnap, setPhoto);

  // Empty-map clicks drop pins, until there are two. Street View is only through the person.
  const clickState = useRef({ routeShown, pins, graphStatus });
  clickState.current = { routeShown, pins, graphStatus };
  useEffect(() => {
    if (!map) return;
    const onClick = (e: L.LeafletMouseEvent) => {
      const s = clickState.current;
      if (s.routeShown && (!s.pins[0] || !s.pins[1]) && s.graphStatus === "ready")
        setSlot(s.pins[0] ? 1 : 0, [e.latlng.lat, e.latlng.lng]);
    };
    map.on("click", onClick);
    return () => {
      map.off("click", onClick);
    };
  }, [map, setSlot]);

  // Frame whatever pins are set
  // The last pins framed, until the user moves the map: if the phone sheet then grows (the ride card
  // appears under From/To), those pins are framed again above the taller sheet
  const lastFrame = useRef<{ a: LatLng | null; b: LatLng | null } | null>(null);
  const frame = (a: LatLng | null, b: LatLng | null) => {
    if (!map || !(a || b)) return;
    lastFrame.current = { a, b };
    const pad = reveal();
    if (a && b) map.fitBounds(L.latLngBounds([a, b]), pad);
    else map.fitBounds(L.latLngBounds([(a ?? b)!, (a ?? b)!]), { ...pad, maxZoom: Math.max(map.getZoom(), 15) });
  };
  const pickPlace = (i: number, p: Place | null) => {
    setSlot(i, p ? p.ll : null, p?.label);
    if (p) frame(i ? pins[0] : p.ll, i ? p.ll : pins[1]);
  };
  const swap = () => {
    setPins([pins[1], pins[0]]);
    setLabels([labels[1], labels[0]]);
    setVias((v) => [...v].reverse());
  };
  const locate = () => {
    if (!navigator.geolocation) return setLocateMsg("Your browser doesn't share location.");
    setLocateMsg("Finding you…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const ll: LatLng = [coords.latitude, coords.longitude];
        if (!graph || graph.snapDistance(ll) > 1500) return setLocateMsg("You look to be outside Boulder. Search or click the map instead.");
        setLocateMsg("");
        setSlot(0, ll, "My location");
        frame(ll, pins[1]);
      },
      () => setLocateMsg("Location unavailable. Search or click the map instead."),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  // List click: highlight it on the map and frame it
  const pick = (k: Pick | null) => {
    setSelected(k ? k.p.g : null);
    if (!k || !map || !data) return;
    map.fitBounds(L.geoJSON(data.geoms[k.p.g]).getBounds(), { maxZoom: 17, ...reveal() });
  };

  // Explainer cards set the map from scratch, so replay lands on the same picture
  const anim = useRef(0);
  const exTimer = useRef(0);
  // Core of town (the city boundary also takes in outlying open space and the reservoir)
  const fitCity = () => map?.fitBounds(L.latLngBounds([39.978, -105.285], [40.06, -105.212]), reveal());
  const goExplain = (step: ExplainStep) => {
    if (!data) return;
    cancelAnimationFrame(anim.current);
    clearTimeout(exTimer.current);
    const motion = !reducedMotion();
    stopGrow();
    setExplaining(step);
    setSeedStage(step !== "extend" ? 0 : motion ? 1 : 2);
    setFixStage(step !== "fix" ? 0 : motion ? 1 : 2);
    setTourN(null);
    setPhoto(null);
    setSelected(null);
    const tool = step === "extend" ? DEFAULT_TOOL : step;
    // Link draws the protected network piece by piece itself (useLinkPieces)
    setViewRaw({ ...INITIAL_VIEW, tool, mi: EXPLAIN_MI, layers: { ...INITIAL_VIEW.layers, protected: step !== "link" } });
    // Each tool card zooms to one example recommendation (Extend's after its build order grows in)
    const ex = EXPLAIN_EXAMPLE[step];
    const showExample = () => {
      const p = toolFeatures(data, DEFAULT_VERSION, ex[0])[ex[1] - 1];
      if (p) pick({ tool: ex[0], p, rank: ex[1] });
    };
    if (!motion) return showExample();
    fitCity();
    const after = (ms: number, f: () => void) => {
      exTimer.current = window.setTimeout(f, ms);
    };
    // Draw a tool's first n recommendations one by one over ms (ease: share of n by share of time)
    const count = (n: number, ms: number, ease: (x: number) => number, then: () => void) => {
      const t0 = performance.now();
      const tick = (t: number) => {
        const x = Math.min(1, (t - t0) / ms);
        const k = Math.round(n * ease(x));
        setTourN((v) => (v === k ? v : k));
        if (x < 1) anim.current = requestAnimationFrame(tick);
        else then();
      };
      anim.current = requestAnimationFrame(tick);
    };
    if (step === "fix" && motion) {
      // Contact points, then every candidate gap in gray, then the 50 picks in rank order; the scaffolding
      // fades before zooming to the example
      setTourN(0);
      const n = toolFeatures(data, DEFAULT_VERSION, "fix").length;
      after(1000, () => {
        setFixStage(2);
        after(1100, () => count(n, 2400, (x) => x, () => after(400, () => {
          setFixStage(3);
          after(900, showExample);
        })));
      });
    } else if (step === "link" && motion) {
      // The pieces, then connections in order, slow at first (the early ones join the most path)
      setTourN(0);
      after(1200, () => count(toolFeatures(data, DEFAULT_VERSION, "link").length, 4000, (x) => x * x, () => after(600, showExample)));
    } else if (step === "extend" && motion) {
      // Seed points, then the mesh joining them, then the build order grows in half a mile at a time
      // (each mesh edge's dashed line gives way to its routed link)
      const grow = () => {
        const t0 = performance.now(), ms = 2400;
        const tick = (t: number) => {
          const mi = Math.round(2 * EXPLAIN_MI * Math.min(1, (t - t0) / ms)) / 2;
          setViewRaw((v) => (v.mi === mi ? v : { ...v, mi }));
          if (mi < EXPLAIN_MI) anim.current = requestAnimationFrame(tick);
          else exTimer.current = window.setTimeout(showExample, 600);
        };
        anim.current = requestAnimationFrame(tick);
      };
      setViewRaw((v) => ({ ...v, mi: 0 }));
      exTimer.current = window.setTimeout(() => {
        setSeedStage(2);
        exTimer.current = window.setTimeout(grow, 1100);
      }, 1000);
    }
  };
  // A card's "show it": stop the step's animation where it is and zoom to one recommendation
  const tourShow = (tool: ToolId, rank: number) => {
    if (!data) return;
    cancelAnimationFrame(anim.current);
    clearTimeout(exTimer.current);
    setTourN(null);
    setFixStage((s) => (s === 2 ? 3 : 0));
    const p = toolFeatures(data, DEFAULT_VERSION, tool)[rank - 1];
    if (p) pick({ tool, p, rank });
  };
  const explain = (tool: ToolId) => {
    const step = EXPLAIN[tool];
    if (!step) return;
    if (phone) setSnap("half");
    beforeExplain.current = { view, tool };
    goExplain(step);
  };
  // Closing an explainer keeps the panel's settings and shows the method it explained
  const closeExplain = () => {
    cancelAnimationFrame(anim.current);
    clearTimeout(exTimer.current);
    setExplaining(null);
    setSeedStage(0);
    setFixStage(0);
    setTourN(null);
    setPhoto(null);
    setSelected(null);
    const back = beforeExplain.current;
    beforeExplain.current = null;
    if (back && data) {
      const v = back.view;
      setViewRaw(data.tools[v.version][back.tool] ? { ...v, tool: back.tool } : v);
    }
    if (pins[0] || pins[1]) frame(pins[0], pins[1]);
    else fitCity();
  };
  useEffect(() => () => cancelAnimationFrame(anim.current), []);

  // Grow on switch: flipping Today -> plan draws the plan from 0 up to the slider's miles (~1.5 s), the map
  // key counting up with it. Any slider move, pin or "how it works" card stops it on the full miles.
  const switchPlan = (on: boolean) => {
    if (on === planOn) return;
    setPlanOn(on);
    stopGrow();
    if (!on || reducedMotion() || !isGrow(view.tool) || !view.mi) return;
    const target = view.mi, t0 = performance.now(), ms = 1500;
    setGrowMi(0);
    const tick = (t: number) => {
      const x = Math.min(1, (t - t0) / ms);
      setGrowMi(x < 1 ? Math.round(2 * target * x) / 2 : null);
      if (x < 1) growRaf.current = requestAnimationFrame(tick);
    };
    growRaf.current = requestAnimationFrame(tick);
  };
  useEffect(() => {
    if (pins[0] || pins[1]) stopGrow();
    else setVias([]); // Clear (both ends gone) drops the vias; changing one end keeps them
  }, [pins]);
  // A new ride fills the switch's rows: show them from the top (the phone's peek ends just under them)
  const hasRide = !!(pins[0] && pins[1]);
  useEffect(() => {
    if (hasRide) rootRef.current?.querySelector(".bbn-panel-body")?.scrollTo({ top: 0 });
  }, [hasRide]);
  useEffect(() => () => cancelAnimationFrame(growRaf.current), []);
  useLayoutEffect(() => measurePeek.current(), [routes, planOn, profile, pane, notes, explaining, graphStatus, data, todayShare]);
  useEffect(() => {
    if (!map) return;
    // The user took over the map (drag, pinch, wheel, zoom buttons); a tap that drops a pin changes the pins anyway
    const forget = () => (lastFrame.current = null);
    const el = map.getContainer();
    el.addEventListener("pointerdown", forget);
    el.addEventListener("wheel", forget, { passive: true });
    return () => {
      el.removeEventListener("pointerdown", forget);
      el.removeEventListener("wheel", forget);
    };
  }, [map]);
  useEffect(() => {
    const f = lastFrame.current;
    if (!phone || snap !== "peek" || !f || f.a !== pins[0] || f.b !== pins[1]) return;
    frame(f.a, f.b);
  }, [stops.peek]); // eslint-disable-line react-hooks/exhaustive-deps
  // Frame the town once the map exists (the card covers part of it on desktop)
  const framed = useRef(false);
  useEffect(() => {
    if (!map || framed.current || !rootH) return;
    framed.current = true;
    fitCity();
  });
  // Esc leaves ⓘ and the network pane (the explainer and notes handle their own)
  useEffect(() => {
    if (pane === "main" || notes || explaining !== null) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPane("main");
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pane, notes, explaining]);
  // The map key doubles as the layer switcher (Google Maps-style): each row turns its lines on and off,
  // and the plan's row names it, with ⓘ for how its method works and (Grow) the build-order slider. No
  // checkbox on the plan row: the Today/Plan switch decides whether it shows (in Today the row greys out
  // rather than going, so the key doesn't jump; moving the slider turns the plan on). Other methods are in the network pane.
  const grow = isGrow(view.tool);
  const setLayer = (k: keyof NetworkView["layers"], on: boolean) => setView({ ...view, layers: { ...view.layers, [k]: on } });
  // Desktop: the key sits bottom-left under the card, and moves beside it when the card grows down over it
  const panelRef = useRef<HTMLElement>(null);
  const legendRef = useRef<HTMLDivElement>(null);
  const [keyBeside, setKeyBeside] = useState(false);
  useLayoutEffect(() => {
    const panel = panelRef.current, key = legendRef.current;
    if (phone || !panel || !key) return setKeyBeside(false);
    const check = () => {
      const root = rootRef.current!.getBoundingClientRect();
      // the key's spot when bottom-left (bottom: 24px), whether or not it's there now
      setKeyBeside(panel.getBoundingClientRect().bottom + 8 > root.bottom - 24 - key.offsetHeight);
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(panel);
    ro.observe(key);
    return () => ro.disconnect();
  }, [phone, routeShown, !!data]); // eslint-disable-line react-hooks/exhaustive-deps
  // Also up in the network pane (its slider sets the plan's miles there); the plan row is never greyed there
  const planRowOn = planOn || showNetwork;
  const legend = routeShown && data && (
    <div ref={legendRef} className={`bbn-maplegend${keyBeside ? " beside" : ""}`} role="group" aria-label="Map layers">
      <label className="bbn-check">
        <input type="checkbox" checked={view.layers.protected} onChange={(e) => setLayer("protected", e.target.checked)} />
        <i className="bbn-sw" style={{ background: CLASS_COLOR.protected }} />
        Protected paths today
      </label>
      <label className="bbn-check">
        <input type="checkbox" checked={view.layers.painted} onChange={(e) => setLayer("painted", e.target.checked)} />
        <i className="bbn-sw bbn-sw-thin" style={{ background: CLASS_COLOR.painted }} />
        Painted bike lanes
      </label>
      <label className="bbn-check">
        <input type="checkbox" checked={view.layers.crashes} onChange={(e) => setLayer("crashes", e.target.checked)} />
        <i className="bbn-sw bbn-sw-dot" style={{ background: CRASH_COLOR }} />
        Bike crashes 2018–24
      </label>
      <div className={`bbn-check bbn-maplegend-plan${planRowOn ? "" : " off"}`}>
        <i className="bbn-sw bbn-sw-thick" style={{ background: REC_COLOR }} />
        <span>{planName(view.tool)}{grow && (shownView.mi || growMi !== null ? <>: next <b className="bbn-maplegend-mi">{shownView.mi}</b>&nbsp;mi</> : ": none yet")}</span>
        {EXPLAIN[view.tool] && (
          <button className="bbn-info" onClick={() => explain(view.tool)} aria-label={`How ${planName(view.tool)} is chosen`}
            title="How it picks these paths">ⓘ</button>
        )}
      </div>
      {grow && (
        <input type="range" className={`bbn-range bbn-maplegend-range${planRowOn ? "" : " off"}`} aria-label={`Miles of ${planName(view.tool)}`}
          min={0} max={growMax(data, view)} step={0.5} value={Math.min(shownView.mi, growMax(data, view))}
          onChange={(e) => {
            setPlanOn(true);
            setView({ ...view, mi: +e.target.value });
          }} />
      )}
    </div>
  );

  // The card's home view (route search + ride card); the route icon returns here from ⓘ, the network pane, Notes or an explainer
  const atRide = pane === "main" && !notes && explaining === null;
  const goRide = () => {
    setPane("main");
    setNotes(null);
    if (explaining !== null) closeExplain();
  };

  return (
    <div ref={rootRef} className="bbn-root" style={{ "--bbn-sheet-h": `${sheetH}px` } as React.CSSProperties}>
      <aside ref={panelRef} className={`bbn-panel${dragH !== null ? " dragging" : ""}`} style={phone ? { height: sheetH } : undefined}>
        <button
          className="bbn-handle"
          aria-label={snap === "full" ? "Collapse the panel" : "Expand the panel"}
          onPointerDown={onHandleDown}
          onPointerMove={onHandleMove}
          onPointerUp={onHandleUp}
          onPointerCancel={onHandleUp}
        >
          <i />
        </button>
        <div className="bbn-panel-body">
          <div className="bbn-title">
            <h1>Boulder's Bike Network</h1>
            <button className={`bbn-icon${atRide ? " on" : ""}`} aria-label="Back to your route" aria-pressed={atRide}
              title="Back to your route" onClick={goRide}>
              <RouteIcon />
            </button>
            <button className={`bbn-icon${pane === "about" ? " on" : ""}`} aria-label="About this map" aria-pressed={pane === "about"}
              title="About this map" onClick={() => togglePane("about")}>
              <InfoIcon />
            </button>
            <button className={`bbn-icon${pane === "network" ? " on" : ""}`} aria-label="How the plan is picked" aria-pressed={pane === "network"}
              title="How the green paths are picked" onClick={() => togglePane("network")}>
              <NetworkIcon />
            </button>
          </div>
          {pane === "main" && !notes && explaining === null && !(pins[0] && pins[1]) && (
            <p className="bbn-lede">
              This tool compares Boulder's <b className="bbn-blue">protected bike network today</b> in blue to the network if we
              built <b className="bbn-green">{grow && shownView.mi ? `the next ${shownView.mi} miles of protected paths` : "the protected paths"}</b>{" "}
              suggested in green by{" "}
              <a href="https://bikenetkit.org" target="_blank" rel="noopener noreferrer">BikeNetKit</a>, open-source planning tools
              from Copenhagen.
            </p>
          )}
          {notes && data ? (
            <Notes data={data} focus={notes.focus} close={() => setNotes(null)} />
          ) : explaining !== null && data ? (
            <Explainer
              id={explaining}
              replay={() => goExplain(explaining)}
              show={tourShow}
              n={tourN}
              close={closeExplain}
              notes={(focus) => setNotes({ focus })}
              data={data}
            />
          ) : pane === "about" ? (
            <>
              <About notes={() => setNotes({ focus: null })} />
              <button className="bbn-btn" onClick={() => setPane("main")}>Done</button>
            </>
          ) : pane === "network" ? (
            <div className="bbn-settings">
              {data && (
                <NetworkPanel
                  data={data}
                  view={view}
                  setView={setView}
                  selected={selected}
                  onPick={pick}
                  explain={explain}
                  notes={() => setNotes({ focus: null })}
                />
              )}
              <button className="bbn-btn" onClick={() => setPane("main")}>Done</button>
            </div>
          ) : (
            <>
              {error && <div className="bbn-empty">Couldn't load the map data. Reload to try again.</div>}
              <RoutePanel
                status={graphStatus}
                classes={graph?.D.classes ?? []}
                routes={routes}
                places={places}
                pins={pins}
                labels={labels}
                setPin={pickPlace}
                swap={swap}
                locate={locate}
                locateMsg={locateMsg}
                profile={profile}
                setProfile={setProfile}
                sidewalkPref={sidewalkPref}
                setSidewalkPref={setSidewalkPref}
                fromRef={fromRef}
                plan={{
                  on: planOn,
                  setOn: switchPlan,
                  todayShown: todayOff >= TODAY_OFF_MIN_M,
                  differs: todayOff >= TODAY_OFF_MIN_M,
                  data: data ?? null,
                  view,
                  set: (patch) => setView({ ...view, ...patch }),
                  today,
                  planned,
                  feats: allRecs,
                  firstK,
                  share: todayShare !== null && planShare !== null ? { today: todayShare, plan: planShare } : null,
                } satisfies PlanInfo}
              />
            </>
          )}
        </div>
      </aside>
      <div className="bbn-mapwrap">
        <div ref={mapDiv} className="bbn-map" />
        {legend}
        {photo && <StreetViewPanel target={photo} onClose={() => setPhoto(null)} />}
      </div>
    </div>
  );
}
