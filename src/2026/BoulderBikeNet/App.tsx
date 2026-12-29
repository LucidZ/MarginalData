import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useJsonData } from "../../hooks/useJsonData";
import { PREFERENCES, DEFAULT_VERSION, type GraphData, type NetworkData, type PhotoTarget, type ProfileId, type ToolId, type ToolProps } from "./types";
import { BikeGraph, type LatLng } from "./routing";
import { type PegSnap, useStreetViewPeg } from "./streetViewPeg";
import {
  isGrow,
  planFeatures,
  toolFeatures,
  useNetworkLayers,
  type NetworkView,
  type Pick,
} from "./networkLayers";
import { glide } from "./glide";
import { useGrowLayer, type SeedStage } from "./growLayer";
import { useFixLayer, type FixStage } from "./fixLayer";
import { biggestJump, useLinkLayer } from "./linkLayer";
import { usePins, useRouteLayers, useVias, type Slots, type ViaEdit } from "./routeLayers";
import { PlaceIndex, type Place, type PlacesData } from "./search";
import { CLASS_COLOR, CLASS_DEF, CLASS_LABEL, CRASH_COLOR, DEFAULT_TOOL, M_PER_MI, NEW_LINK_LABEL, REC_COLOR, fmtMi, planName, rideMin } from "./style";
import NetworkPanel, { TOOL_ORDER, growMax, type MethodStats } from "./NetworkPanel";
import RoutePanel, { type FromToProps, type GraphStatus, type PlanInfo, type StopsInfo } from "./RoutePanel";
import TopSearch from "./TopSearch";
import StreetViewPanel from "./StreetViewPanel";
import About from "./About";
import { NO_STOPS, cardHeight, sheetStops } from "./sheetStops";
import Term from "./Term";
import { count, useStayCount } from "./stats";
import Explainer, { EXPLAIN, EXPLAIN_MI, EXPLAIN_TOOL, explainSteps, type ExplainStep, type ExStep, type Playing } from "./Explainer";
import "./App.css";

const CARD_COUNT: Record<ExplainStep, string> = { extend: "Grow", fix: "Fix", link: "Link" }; // in the usage counts (stats.ts)

type Snap = "min" | "peek" | "half" | "full"; // phone bottom-sheet stops (sheetStops)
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

const LayersIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
    <path d="m12 4 8.5 4.5L12 13 3.5 8.5z" />
    <path d="m3.5 12.5 8.5 4.5 8.5-4.5M3.5 16.5 12 21l8.5-4.5" />
  </svg>
);

const PHONE = "(max-width: 760px)";
const TOP_BAR = 66; // phone: the search bar over the map's top edge, with its margin (App.css)
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
// Today's route has to leave the planned one for about a block before the legend names its dashed line
const TODAY_OFF_MIN_M = 200;
const PREF_KEY = "bbn-pref"; // was "bbn-comfort", written on every load: those saved defaults, not choices
const MAX_STOPS = 8; // via points between A and B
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
  mi: EXPLAIN_MI,
  layers: { protected: true, painted: false, crashes: false },
};

const HOLD_MS = 2000; // a card step's map holds still this long once it's framed, so reading and watching don't compete
const LOW_MI = 5; // turning the plan on below this goes back to the default miles (switchPlan)

export default function App() {
  // Map-first app shell: the page itself doesn't scroll (so panel scrolling never drags the map off
  // screen) and the app fills the viewport below the site header. On phones the panel is a bottom
  // sheet over the map.
  const rootRef = useRef<HTMLDivElement>(null);
  const fromRef = useRef<HTMLDivElement>(null);
  const phone = useMedia(PHONE);
  const coarse = useMedia("(pointer: coarse)");
  const [rootH, setRootH] = useState(0);
  const [stops, setStops] = useState<Record<Snap, number>>(NO_STOPS);
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.classList.add("bbn-shell");
    const root = rootRef.current!;
    const header = document.querySelector(".site-header");
    const measure = () => {
      root.style.setProperty("--bbn-header-h", `${header?.getBoundingClientRect().height ?? 0}px`);
      setRootH(root.clientHeight);
      measureStops.current();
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
  const [pane, setPane] = useState<Pane>("main");
  const [explaining, setExplaining] = useState<ExplainStep | null>(null); // a method's "how it works" card
  const measureStops = useRef(() => {}); // set below, once the view is known
  const [wantSnap, setSnap] = useState<Snap>("peek");
  const [dragH, setDragH] = useState<number | null>(null);
  // The stops this view uses, lowest first. The ride's home is its peek, the other views' is half. A stop that would
  // barely move the sheet (its content ends there) is left out.
  const home: Snap = pane === "main" && explaining === null ? "peek" : "half";
  const order = (home === "peek" ? (["min", "peek", "half", "full"] as Snap[]) : (["min", "half", "full"] as Snap[]))
    .reduce<Snap[]>((kept, s) => (s === home || !kept.length || stops[s] >= stops[kept[kept.length - 1]] + 24 ? [...kept, s] : kept), []);
  const snap = order.includes(wantSnap) ? wantSnap : home;
  const sheetH = phone ? dragH ?? stops[snap] : 0;
  // What a tap on the handle does: up a stop, from the top back home, and from a home that is the top down to the title row
  const next = order[order.indexOf(snap) + 1] ?? (snap === home ? "min" : home);
  const dragRef = useRef<{ y0: number; h0: number; moved: boolean; handle: boolean } | null>(null);
  const onHandleDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { y0: e.clientY, h0: sheetH, moved: false, handle: true };
  };
  // The sheet also drags by its title row, and by anything on it at peek or below (nothing scrolls there). A press
  // that doesn't move is still a tap on whatever is under it.
  const swallowClick = useRef(false);
  const onBodyDown = (e: React.PointerEvent) => {
    swallowClick.current = false;
    if (snap === "min" || snap === "peek" || (e.target as Element).closest(".bbn-title"))
      dragRef.current = { y0: e.clientY, h0: sheetH, moved: false, handle: false };
  };
  const onHandleMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dy = e.clientY - d.y0;
    if (!d.moved && Math.abs(dy) > (d.handle ? 4 : 8)) {
      d.moved = true;
      if (!d.handle) {
        swallowClick.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    }
    if (!d.moved) return;
    // Past the top stop there's nothing more to show: it gives a little, then springs back
    const h = Math.max(d.h0 - dy, 48), top = stops[order[order.length - 1]];
    setDragH(h > top ? top + (h - top) * 0.15 : h);
  };
  const onHandleUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    if (!d.moved) {
      if (d.handle) setSnap(next);
    } else if (dragH !== null) {
      let near = order.reduce((a, b) => (Math.abs(stops[b] - dragH) < Math.abs(stops[a] - dragH) ? b : a));
      // A short pull still moves it one stop
      const by = dragH - d.h0;
      if (near === snap && Math.abs(by) > 30) near = order[order.indexOf(snap) + Math.sign(by)] ?? snap;
      setSnap(near);
    }
    setDragH(null);
  };
  // Back at peek or below, the sheet shows its top
  useEffect(() => {
    if (phone && (snap === "peek" || snap === "min")) rootRef.current?.querySelector(".bbn-panel-body")?.scrollTo({ top: 0 });
  }, [phone, snap]);
  // Map framing keeps clear of the sheet and, on a phone, the search bar (`top`); a full sheet drops to half so
  // the framed spot is visible
  const reveal = (top = TOP_BAR, sheet?: number): L.FitBoundsOptions => {
    if (!phone) return { paddingTopLeft: [CARD_EDGE + 40, 40], paddingBottomRight: [50, 40] };
    const s = snap === "full" ? "half" : snap;
    if (s !== snap) setSnap(s);
    // The right margin clears the round buttons there, the bottom one the attribution line
    return { paddingTopLeft: [28, top + 14], paddingBottomRight: [68, (sheet ?? stops[s]) + 28] };
  };

  const { data, error } = useJsonData<NetworkData>("/data/boulder-bikenet/network.json");
  // The network pane draws the whole plan, interactive (rank badges, tooltips, clicks select)
  const showNetwork = pane === "network";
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
  // Rider preference: a setting, kept between visits once picked; Protected Paths until then
  const [profile, setProfile] = useState<ProfileId>(() => {
    const v = typeof localStorage !== "undefined" ? localStorage.getItem(PREF_KEY) : null;
    return PREFERENCES.includes(v as ProfileId) ? (v as ProfileId) : "protected";
  });
  // Saved only when the rider picks one, so a default never gets frozen in as a choice
  const pickProfile = (p: ProfileId) => {
    setProfile(p);
    try {
      localStorage.setItem(PREF_KEY, p);
    } catch {
      /* private mode: the preference just isn't remembered */
    }
  };
  // Dashed line on the map: with the plan, today's route where it differs; on today's network, none
  // The Today / plan switch, page-wide: Today hides the green suggestions and routes on today's network
  const [planOn, setPlanOn] = useState(true);
  const [exStep, setExStep] = useState(0); // the card's step
  // An explainer returns to the panel as it was, on the method watched: a preview, like any picked row, not the plan
  const beforeExplain = useRef<NetworkView | null>(null);
  // The method the plan uses. In the network pane view.tool is only a preview: "Use this plan" keeps it, leaving
  // the pane without that puts this one back.
  const [planTool, setPlanTool] = useState<ToolId>(DEFAULT_TOOL);
  useLayoutEffect(() => {
    if (pane === "network") return;
    if (explaining !== null) {
      // An open "how it works" card is drawing its own view: fix what it goes back to instead
      if (beforeExplain.current) beforeExplain.current = { ...beforeExplain.current, tool: planTool };
    } else setViewRaw((v) => (v.tool === planTool ? v : { ...v, tool: planTool }));
  }, [pane]); // eslint-disable-line react-hooks/exhaustive-deps
  const [seedStage, setSeedStage] = useState<SeedStage>(0); // Grow card: its points and mesh, then the mesh weighted by trips
  const [fx, setFx] = useState<ExStep["fx"] | null>(null); // the open card: what's moving on the map
  const [playing, setPlaying] = useState<Playing | null>(null); // the open card: where the step's animation is, for its replay ring
  const [fixStage, setFixStage] = useState<FixStage>(0); // Fix card: contact points, then candidate gaps, then the rides on them, then just the picks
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
    return () => {
      cancelled = true;
    };
  }, [graph]);
  // On its own: in the graph's effect, addresses that arrived after the graph were thrown away with it
  useEffect(() => {
    let cancelled = false;
    fetch("/data/boulder-bikenet/places.json")
      .then((r) => (r.ok ? (r.json() as Promise<PlacesData>) : Promise.reject(new Error(`places.json: ${r.status}`))))
      .then((D) => !cancelled && setPlaces(new PlaceIndex(D)))
      .catch((e) => console.error(e)); // search box stays disabled; map clicks still work
    return () => {
      cancelled = true;
    };
  }, []);
  const ride = useMemo(() => (pins[0] && pins[1] ? [pins[0], ...vias, pins[1]] : null), [pins, vias]);
  // Only the chosen preference is routed as the ride changes (Protected Paths is ~11 searches a leg);
  // the options table routes every preference while it's open
  const today = useMemo(() => (graph && ride ? graph.routeVia(ride, undefined, [profile]) : null), [graph, ride, profile]);

  // "With BikeNetKit's plan": the network view's recommendations become protected edges
  const planOnRoute = planOn && !!graph && !!data;
  const allRecs = useMemo(() => (data ? toolFeatures(data, view.version, view.tool) : []), [data, view.version, view.tool]);
  const inPlan = useMemo(() => (data ? planFeatures(data, view).length : 0), [data, view]);
  const recEdges = useMemo(() => (graph ? allRecs.map((p) => graph.D.plan?.[p.g] ?? []) : []), [graph, allRecs]);
  // The planned ride is routed even while the map shows today's, so the ride card can show both
  const planMask = useMemo(() => (graph && data ? graph.planMask(recEdges.slice(0, inPlan)) : undefined), [graph, data, recEdges, inPlan]);
  const planned = useMemo(() => (graph && planMask && ride ? graph.routeVia(ride, planMask, [profile]) : null), [graph, planMask, ride, profile]);
  const mask = planOnRoute ? planMask : undefined;
  // The switch's network number: how much of the protected network joins up, today and with the plan
  const todayShare = useMemo(() => (graph ? graph.connectedShare() : null), [graph]);
  const fullPlanShare = useMemo(() => (graph && planMask ? graph.connectedShare(planMask) : null), [graph, planMask]);
  // While the plan grows in after a Today -> plan flip, the plan's number counts up with the map: the real
  // share at each half mile drawn (it steps where a new link joins pieces), from today's at 0 mi
  const growShare = useMemo(() => {
    if (!graph || !data || growMi === null) return null;
    const n = planFeatures(data, { ...view, mi: growMi }).length;
    return graph.connectedShare(graph.planMask(recEdges.slice(0, n)));
  }, [graph, data, view, recEdges, growMi]);
  const planShare = growShare ?? fullPlanShare;
  // The network pane's row per method: its new miles, and how much of the network they'd join up
  const methodStats = useMemo(() => {
    const out: Partial<Record<ToolId, MethodStats>> = {};
    if (!data || !showNetwork) return out;
    for (const tool of TOOL_ORDER) {
      const f = planFeatures(data, { ...view, tool });
      const m = f.reduce((s, p) => s + ("link_length" in p ? p.link_length : p.length), 0);
      out[tool] = { mi: isGrow(tool) ? view.mi : m / M_PER_MI, share: graph ? graph.connectedShare(graph.planMask(f.map((p) => graph.D.plan?.[p.g] ?? []))) : null };
    }
    return out;
  }, [data, graph, view, showNetwork]);
  const routes = mask ? planned : today;
  useStayCount();
  useEffect(() => {
    if (routes) count("plotted a ride");
  }, [routes]);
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
    // Phone: zoom in fine steps, so framing fills the narrow screen and a pinch stays where it's let go
    const m = L.map(mapDiv.current, { preferCanvas: true, zoomControl: false, zoomSnap: phone ? 0.1 : 1 }).setView([40.015, -105.255], 13);
    if (phone) m.attributionControl.setPrefix(false); // the credits fit on one line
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
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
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
  useNetworkLayers(map, data, shownView, selected, true, select, glance && !planOn ? 0 : tourN, glance, glance && !!(pins[0] && pins[1]), explaining === "extend" || explaining === "fix");
  useGrowLayer(map, data, seedStage, view.mi, fx === "trips" || fx === "first" ? fx : null);
  useFixLayer(map, data, fixStage, fx === "example" || fx === "rides" ? fx : null);
  // Link's first step: every piece pale until the biggest one has turned dark
  const unsorted = exStep === 0 && (playing === "wait" || playing === "play");
  useLinkLayer(map, data, explaining === "link" ? (unsorted ? -1 : (tourN ?? Infinity)) : null,
    fx === "biggest" || fx === "reach" || fx === "jump" ? fx : null, explaining === "link" && data !== null && !!explainSteps("link", data)[exStep]?.jump);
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
  useVias(map, vias, viaEdit, routeShown && !!ride, !coarse);
  // Stops listed under From like a maps app's directions: "+ Add stop" opens an empty row, filled by a
  // search or the next map tap; on a touch screen a long press on the map adds one there. A new stop
  // goes into the stretch of the ride nearest it; the list's drag handles reorder it.
  const [adding, setAdding] = useState(false);
  // A searched stop keeps the name it was found by until it's moved (keyed by its snapped spot)
  const [stopNames, setStopNames] = useState<Record<string, string>>({});
  const addStop = (ll: LatLng, name?: string) => {
    const R = routes?.byProfile[profile];
    const leg = graph && R ? graph.legAt(R, ll) : vias.length, at = snapVia(ll);
    if (name) setStopNames((n) => ({ ...n, [at.join()]: name }));
    setVias((v) => (v.length >= MAX_STOPS ? v : [...v.slice(0, leg), at, ...v.slice(leg)]));
    setAdding(false);
  };
  const moveStop = (i: number, ll: LatLng, name: string) => {
    const at = snapVia(ll);
    setStopNames((n) => ({ ...n, [at.join()]: name }));
    setVias((v) => v.map((x, j) => (j === i ? at : x)));
  };
  const stopLabels = useMemo(() => vias.map((v) => stopNames[v.join()] ?? places?.nearest(v) ?? "Stop"), [vias, places, stopNames]);
  // Drag a row in the From / stops / To list: the whole list reorders, so a stop can become an end and
  // an end a stop (an end turned stop snaps to the street like any stop and keeps its name)
  const reorderStops = (from: number, to: number) => {
    if (!pins[0] || !pins[1] || from === to) return;
    const pts: LatLng[] = [pins[0], ...vias, pins[1]], names = [labels[0], ...stopLabels, labels[1]];
    const order = pts.map((_, i) => i);
    order.splice(to, 0, ...order.splice(from, 1));
    const last = order.length - 1, mid = order.slice(1, last).map((k) => (k === 0 || k === pts.length - 1 ? snapVia(pts[k]) : pts[k]));
    setStopNames((n) => ({ ...n, ...Object.fromEntries(order.slice(1, last).map((k, j) => [mid[j].join(), names[k]])) }));
    setPins([pts[order[0]], pts[order[last]]]);
    setLabels([names[order[0]], names[order[last]]]);
    setVias(mid);
  };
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
  useEffect(() => {
    if (photo) count("used the Street View person");
  }, [photo]);

  // Empty-map clicks drop pins, until there are two; then, with an empty stop row open, the stop.
  // Street View is only through the person. On a touch screen, a long press with a ride adds a stop.
  const [searching, setSearching] = useState(false); // phone: the search bar is open into From/To
  const [layersOpen, setLayersOpen] = useState(false); // phone: the map key, opened from its button
  // Phone: a map tap that finishes the ride frames it (on desktop the map is big enough to leave alone)
  const onTap = (i: number, ll: LatLng) => {
    setSlot(i, ll);
    const a = i ? pins[0] : ll, b = i ? ll : pins[1];
    if (phone && a && b) lastFrame.current = { a, b, ride: false };
  };
  const closeTop = () => {
    if (layersOpen) setLayersOpen(false);
    else if (searching && !adding && pins[0] && pins[1]) setSearching(false);
    else return false;
    return true;
  };
  const clickState = useRef({ routeShown, pins, graphStatus, adding, addStop, coarse, n: vias.length, onTap, closeTop });
  clickState.current = { routeShown, pins, graphStatus, adding, addStop, coarse, n: vias.length, onTap, closeTop };
  useEffect(() => {
    if (!map) return;
    const onClick = (e: L.LeafletMouseEvent) => {
      const s = clickState.current;
      if (s.closeTop()) return;
      if (!s.routeShown || s.graphStatus !== "ready") return;
      if (!s.pins[0] || !s.pins[1]) s.onTap(s.pins[0] ? 1 : 0, [e.latlng.lat, e.latlng.lng]);
      else if (s.adding) s.addStop([e.latlng.lat, e.latlng.lng]);
    };
    const onHold = (e: L.LeafletMouseEvent) => {
      const s = clickState.current;
      if (!s.coarse || !s.routeShown || s.graphStatus !== "ready" || !s.pins[0] || !s.pins[1] || s.n >= MAX_STOPS) return;
      e.originalEvent?.preventDefault();
      s.addStop([e.latlng.lat, e.latlng.lng]);
    };
    map.on("click", onClick);
    map.on("contextmenu", onHold);
    return () => {
      map.off("click", onClick);
      map.off("contextmenu", onHold);
    };
  }, [map]);

  // Frame whatever pins are set
  // The last pins framed, until the user moves the map: on a phone, once their ride is routed (it can swing
  // wide of the pins) and the sheet has settled at its new height, the whole ride is framed above it
  const lastFrame = useRef<{ a: LatLng | null; b: LatLng | null; ride: boolean } | null>(null);
  // Leaflet drops a new framing while a zoom is still animating, and of two in one frame can land on the first: wait
  // for the zoom to land, and keep only the latest
  const fitRaf = useRef(0);
  const fitNext = (to: L.LatLngBounds, opts: L.FitBoundsOptions) => {
    cancelAnimationFrame(fitRaf.current);
    const go = () => {
      if ((map as unknown as { _animatingZoom?: boolean })?._animatingZoom) fitRaf.current = requestAnimationFrame(go);
      else map?.fitBounds(to, opts);
    };
    fitRaf.current = requestAnimationFrame(go);
  };
  const frame = (a: LatLng | null, b: LatLng | null) => {
    if (!map || !(a || b)) return;
    lastFrame.current = { a, b, ride: false };
    cityShown.current = false;
    if (phone && a && b && graph) return; // framed with its ride, once that's routed (below)
    const pad = reveal();
    if (a && b) map.fitBounds(L.latLngBounds([a, b]), pad);
    else map.fitBounds(L.latLngBounds([(a ?? b)!, (a ?? b)!]), { ...pad, maxZoom: Math.max(map.getZoom(), 15) });
  };
  const pickPlace = (i: number, p: Place | null) => {
    setSlot(i, p ? p.ll : null, p?.label);
    if (!p) return;
    frame(i ? pins[0] : p.ll, i ? p.ll : pins[1]);
    // Phone: on to the other end if it's empty (the keyboard stays up), else to the ride
    if (!phone) return;
    if (pins[1 - i]) setSearching(false);
    else endBox(1 - i)?.focus();
  };
  const endBox = (i: number) => {
    const rows = rootRef.current?.querySelectorAll<HTMLInputElement>(".bbn-top .bbn-stoplist [data-row] input");
    return rows?.[i ? rows.length - 1 : 0];
  };
  // Phone: the search bar opens into From/To, typing into whichever end is empty. Focus has to come in the same
  // tap, or iOS keeps the keyboard down.
  const openSearch = () => {
    flushSync(() => {
      setPane("main");
      setSnap("peek");
      setLayersOpen(false);
      setSearching(true);
    });
    if (!pins[0] || !pins[1]) endBox(pins[0] ? 1 : 0)?.focus();
  };
  const closeSearch = () => {
    setSearching(false);
    setAdding(false);
  };
  const clearRide = () => {
    setSlot(0, null);
    setSlot(1, null);
    fitCity();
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
  const fitPick = (p: ToolProps) => {
    cityShown.current = false;
    if (map && data) map.fitBounds(L.geoJSON(data.geoms[p.g]).getBounds(), { maxZoom: 17, ...reveal() });
  };
  const pick = (k: Pick | null) => {
    setSelected(k ? k.p.g : null);
    if (k) fitPick(k.p);
  };

  // Explainer cards: each step sets the map from scratch (explainSteps), so Back and Next land on the same picture
  const anim = useRef(0);
  const exTimer = useRef(0);
  const exDone = useRef(0);
  // Core of town (the city boundary also takes in outlying open space and the reservoir)
  const CITY = L.latLngBounds([39.978, -105.285], [40.06, -105.212]);
  const cityShown = useRef(false); // the town is framed and the user hasn't moved the map since
  const fitCity = () => {
    cityShown.current = true;
    map?.fitBounds(CITY, reveal());
  };
  // Frame a card's step, at a pace the eye can follow. Returns the ms it takes.
  const glideToStep = (card: ExplainStep, s: ExStep) => {
    if (!map || !data) return 0;
    const p = s.at ? toolFeatures(data, DEFAULT_VERSION, EXPLAIN_TOOL[card])[s.at - 1] : null;
    const to = p ? L.geoJSON(data.geoms[p.g]).getBounds() : s.jump ? biggestJump(data)?.bounds : null;
    return glide(map, to ?? CITY, { ...(to && { maxZoom: 17 }), ...reveal(26, cardHeight(rootH)) }); // the search bar steps aside for a card
  };
  // Set a card's step on the map. Played (Next, or opening the card): start from the previous step's end and animate
  // its miles or picks up to this one's. A step with a length (`ms`) first frames the map, then pauses. Otherwise (Back, reduced
  // motion) land on the step's end.
  const goExplain = (card: ExplainStep, i: number, play: boolean, replay = false) => {
    if (!data) return;
    const steps = explainSteps(card, data);
    const s = steps[i];
    if (!s) return;
    if (i === steps.length - 1) count(`finished ${CARD_COUNT[card]} card`);
    cancelAnimationFrame(anim.current);
    clearTimeout(exTimer.current);
    clearTimeout(exDone.current);
    stopGrow();
    setPhoto(null);
    setSelected(null);
    const tool = EXPLAIN_TOOL[card];
    if (explaining !== card)
      // Link draws the protected network piece by piece itself (useLinkLayer)
      setViewRaw({ ...INITIAL_VIEW, tool, mi: s.mi, layers: { ...INITIAL_VIEW.layers, protected: card !== "link" } });
    setExplaining(card);
    setExStep(i);
    const played = play && !reducedMotion();
    const prev = steps[i - 1];
    if (!s.ms || !played) {
      setPlaying(s.ms && !reducedMotion() ? "done" : null);
      return showStep(card, s, prev, played);
    }
    // Move the map to where the step plays, still on the previous step's end, and hold there while the reader starts on
    // the text. Then play. A replay is already there and only takes a beat.
    setPlaying("wait");
    setSeedStage(prev?.seed ?? 0);
    setFixStage(prev?.fix ?? 0);
    setFx(null);
    setViewRaw((v) => ({ ...v, mi: (prev ?? s).mi }));
    setTourN((prev ?? s).n);
    const moving = glideToStep(card, s);
    exTimer.current = window.setTimeout(() => {
      setPlaying("play");
      exDone.current = window.setTimeout(() => setPlaying("done"), s.ms);
      showNow.current(card, s, prev, true); // the latest one: opening a card moves the phone's sheet, and framing follows it
    }, moving + (replay ? 500 : HOLD_MS));
  };
  const showStep = (card: ExplainStep, s: ExStep, prev: ExStep | undefined, played: boolean) => {
    if (!data) return;
    const tool = EXPLAIN_TOOL[card];
    setSeedStage(s.seed);
    setFixStage(s.fix);
    setFx((played && s.fx) || null);
    const total = toolFeatures(data, DEFAULT_VERSION, tool).length;
    const setEnd = () => {
      setViewRaw((v) => (v.mi === s.mi ? v : { ...v, mi: s.mi }));
      setTourN(s.n);
    };
    if (played && s.late) {
      exTimer.current = window.setTimeout(() => {
        setEnd();
        setFx(null);
      }, s.ms);
      return;
    }
    glideToStep(card, s);
    if (!played || !s.play || !prev) return setEnd();
    // Count from the previous step's end up to this one's, over ms (ease: share of the way by share of time)
    const { ms, delay = 300, ease = (x: number) => x } = s.play; // 300: a beat for the eye to move from the card to the map
    const n0 = prev.n ?? total, n1 = s.n ?? total;
    setTourN(n0);
    setViewRaw((v) => ({ ...v, mi: prev.mi }));
    const t0 = performance.now() + delay;
    const tick = (t: number) => {
      const x = Math.max(0, Math.min(1, (t - t0) / ms));
      const k = ease(x);
      if (s.mi !== prev.mi) {
        const mi = Math.round(2 * (prev.mi + (s.mi - prev.mi) * k)) / 2;
        setViewRaw((v) => (v.mi === mi ? v : { ...v, mi }));
      }
      if (n1 !== n0) {
        const n = Math.round(n0 + (n1 - n0) * k);
        setTourN((v) => (v === n ? v : n));
      }
      if (x < 1) anim.current = requestAnimationFrame(tick);
      else setEnd();
    };
    anim.current = requestAnimationFrame(tick);
  };
  const showNow = useRef(showStep);
  showNow.current = showStep;
  const explain = (tool: ToolId) => {
    const step = EXPLAIN[tool];
    if (!step) return;
    count(`opened ${CARD_COUNT[step]} card`);
    if (phone) setSnap("half");
    beforeExplain.current = { ...view, tool };
    goExplain(step, 0, true);
  };
  // Closing an explainer puts the panel's view back, on the method just watched
  const closeExplain = () => {
    cancelAnimationFrame(anim.current);
    clearTimeout(exTimer.current);
    clearTimeout(exDone.current);
    setExplaining(null);
    setPlaying(null);
    setSeedStage(0);
    setFx(null);
    setFixStage(0);
    setTourN(null);
    setPhoto(null);
    setSelected(null);
    const back = beforeExplain.current;
    beforeExplain.current = null;
    if (back) setViewRaw(back);
    if (pins[0] || pins[1]) frame(pins[0], pins[1]);
    else if (phone) cityShown.current = true; // framed once the sheet is back at the algorithms' height (below)
    else fitCity();
  };
  useEffect(() => () => {
    cancelAnimationFrame(anim.current);
    clearTimeout(exTimer.current);
    clearTimeout(exDone.current);
  }, []);

  // Grow on switch: flipping Today -> plan draws the plan from 0 up to the slider's miles (~1.5 s), the map
  // key counting up with it. Any slider move, pin or "how it works" card stops it on the full miles.
  const switchPlan = (on: boolean) => {
    if (on === planOn) return;
    setPlanOn(on);
    stopGrow();
    if (!on || !isGrow(view.tool)) return;
    // Turned on at 0 or a mile or two it would look broken; a number the reader chose otherwise stays
    const target = view.mi < LOW_MI ? INITIAL_VIEW.mi : view.mi;
    if (target !== view.mi) setViewRaw({ ...view, mi: target });
    if (reducedMotion()) return;
    const t0 = performance.now(), ms = 1500;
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
    if (!pins[0] || !pins[1]) setAdding(false);
  }, [pins]);
  // A new ride fills the switch's rows: show them from the top (the phone's peek ends just under them)
  const hasRide = !!(pins[0] && pins[1]);
  useEffect(() => {
    if (!hasRide) return;
    rootRef.current?.querySelector(".bbn-panel-body")?.scrollTo({ top: 0 });
    // Phone: the search card folds up and the sheet settles on the answer
    if (!phone) return;
    setSearching(false);
    if (pane === "main") setSnap("peek");
  }, [hasRide]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => {
    cancelAnimationFrame(growRaf.current);
    cancelAnimationFrame(fitRaf.current);
  }, []);
  measureStops.current = () => {
    const root = rootRef.current, panel = root?.querySelector<HTMLElement>(".bbn-panel");
    // Not while the plan grows in: the line counting its miles along would move the sheet
    if (!phone || !root || !panel || growMi !== null) return;
    const s = sheetStops(panel, root.clientHeight, explaining !== null ? "card" : pane);
    setStops((was) => (s.min === was.min && s.peek === was.peek && s.half === was.half && s.full === was.full ? was : s));
  };
  useLayoutEffect(() => measureStops.current(), [phone, routes, planOn, profile, pane, explaining, graphStatus, data, error, methodStats, todayShare, rootH, hasRide, growMi]);
  useEffect(() => {
    if (!map) return;
    // The user took over the map (drag, pinch, wheel, zoom buttons); a tap that drops a pin changes the pins anyway
    const forget = () => {
      lastFrame.current = null;
      cityShown.current = false;
    };
    const el = map.getContainer();
    el.addEventListener("pointerdown", forget);
    el.addEventListener("wheel", forget, { passive: true });
    return () => {
      el.removeEventListener("pointerdown", forget);
      el.removeEventListener("wheel", forget);
    };
  }, [map]);
  useEffect(() => {
    const f = lastFrame.current, R = routes?.byProfile[profile];
    if (!map || !graph || !phone || pane !== "main" || (snap !== "peek" && snap !== "min") || !f || !f.a || !f.b || f.a !== pins[0] || f.b !== pins[1] || !R) return;
    if (f.ride && framedAt.current === stops[snap]) return; // a new plan or preference redraws the ride without moving the map
    f.ride = true;
    framedAt.current = stops[snap];
    const both = [today, planned].flatMap((x) => x?.byProfile[profile]?.steps.flatMap((r) => graph.edgeCoords(r)) ?? []);
    fitNext(L.latLngBounds([f.a, f.b, ...both]), reveal());
  }, [stops[snap], routes, snap, pane]); // eslint-disable-line react-hooks/exhaustive-deps
  const framedAt = useRef(0); // the sheet's height then
  // Every method's numbered links: one frame for all three, so picking another doesn't move the map
  const numbered = useMemo(() => {
    const all = L.latLngBounds([]);
    if (data) for (const t of TOOL_ORDER) for (const p of toolFeatures(data, DEFAULT_VERSION, t).slice(0, 10)) all.extend(L.geoJSON(data.geoms[p.g]).getBounds());
    return all;
  }, [data]);
  // Phone: until the user moves the map, the town fills what the sheet leaves of it, as the rows load and pulled
  // down. The algorithms leave too little for the whole town, so there it's their numbered links. ⓘ is for reading:
  // it leaves the map alone.
  useEffect(() => {
    if (!map || !phone || snap === "full" || pane === "about" || explaining !== null || !cityShown.current) return;
    fitNext(pane === "network" && snap === "half" && numbered.isValid() ? numbered : CITY, reveal());
  }, [stops[snap], pane, explaining]); // eslint-disable-line react-hooks/exhaustive-deps
  // Frame the town once the map exists (the card covers part of it on desktop)
  const framed = useRef(false);
  useEffect(() => {
    if (!map || framed.current || !rootH) return;
    framed.current = true;
    fitCity();
  });
  // Esc leaves ⓘ and the network pane (the explainer handles its own)
  useEffect(() => {
    if (pane === "main" || explaining !== null) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPane("main");
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pane, explaining]);
  // The map key doubles as the layer switcher (Google Maps-style): each row turns its lines on and off,
  // and the plan's row names it, with (Grow) the build-order slider. Its checkbox is the Today/Plan switch, not a
  // layer of its own: a ride never follows green paths that are hidden. Unchecked, the row greys out rather than
  // going, so the key doesn't jump; moving the slider turns the plan on. Methods are explained in the network pane.
  const grow = isGrow(view.tool);
  const setLayer = (k: keyof NetworkView["layers"], on: boolean) => setView({ ...view, layers: { ...view.layers, [k]: on } });
  // Desktop: the key has one fixed home, the map's top-right corner, clear of the card however tall it grows
  // Also up in the network pane (its slider sets the plan's miles there), which always draws a plan: checked and locked
  const planRowOn = planOn || showNetwork;
  // Phone: behind the layers button, in a sheet of its own
  const legend = routeShown && data && (
    <div className="bbn-maplegend" role="group" aria-label="Map layers">
      <label className="bbn-check">
        <input type="checkbox" checked={view.layers.protected} onChange={(e) => setLayer("protected", e.target.checked)} />
        <i className="bbn-sw" style={{ background: CLASS_COLOR.protected }} />
        <span><Term def={CLASS_DEF.protected!}>Protected paths</Term> today</span>
      </label>
      {/* BikeNetKit counts these as protected too; the lighter shade says they're shared with people walking */}
      <div className={`bbn-check bbn-maplegend-sub${view.layers.protected ? "" : " off"}`}>
        <i className="bbn-sw" style={{ background: CLASS_COLOR["shared path/sidewalk"] }} />
        <span><Term def={CLASS_DEF["shared path/sidewalk"]!}>{CLASS_LABEL["shared path/sidewalk"]}</Term></span>
      </div>
      <label className="bbn-check">
        <input type="checkbox" checked={view.layers.painted} onChange={(e) => setLayer("painted", e.target.checked)} />
        <i className="bbn-sw bbn-sw-thin" style={{ background: CLASS_COLOR.painted }} />
        <Term def={CLASS_DEF.painted!}>Painted bike lanes</Term>
      </label>
      <label className="bbn-check">
        <input type="checkbox" checked={view.layers.crashes} onChange={(e) => setLayer("crashes", e.target.checked)} />
        <i className="bbn-sw bbn-sw-dot" style={{ background: CRASH_COLOR }} />
        Bike crashes 2018–24
      </label>
      <label className={`bbn-check bbn-maplegend-plan${planRowOn ? "" : " off"}`}>
        <input type="checkbox" checked={planRowOn} disabled={showNetwork} onChange={(e) => switchPlan(e.target.checked)} />
        <i className="bbn-sw bbn-sw-thick" style={{ background: REC_COLOR }} />
        <span>{planName(view.tool)}{grow && <>: next <b className="bbn-maplegend-mi">{shownView.mi}</b>&nbsp;mi</>}</span>
      </label>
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

  // The card's home view (route search + ride card); the route icon returns here from ⓘ, the network pane or an explainer
  const atRide = pane === "main" && explaining === null;
  const goRide = () => {
    setPane("main");
    if (phone) setSnap("peek");
    if (explaining !== null) closeExplain();
  };
  // ⓘ and the network icon close an open explainer too: the network icon goes back to the algorithms it came from
  const togglePane = (p: Pane) => {
    const closing = pane === p && explaining === null;
    if (!closing) count(p === "about" ? "opened info" : "opened algorithms");
    setPane(closing ? "main" : p);
    if (phone) setSnap(closing ? "peek" : "half");
    if (explaining !== null) closeExplain();
  };

  const stopsInfo: StopsInfo = {
    labels: stopLabels,
    move: (i, p) => moveStop(i, p.ll, p.label),
    remove: (i) => setVias((v) => v.filter((_, j) => j !== i)),
    adding,
    setAdding,
    add: (p) => addStop(p.ll, p.label),
    max: MAX_STOPS,
    reorder: reorderStops,
  };
  const fromTo: FromToProps = { places, pins, labels, setPin: pickPlace, swap, locate, locateMsg, stops: stopsInfo, touch: coarse };
  // Phone: with a ride, its time and length take the title's place
  const summary = phone && atRide && hasRide ? routes?.byProfile[profile] : undefined;
  const lede = (
    <>
      This tool compares Boulder's <b className="bbn-blue">protected bike network today</b> in blue to the network if we
      built <b className="bbn-green">{grow && shownView.mi ? `the next ${shownView.mi} miles of protected paths` : "the protected paths"}</b>{" "}
      suggested in green by{" "}
      <a href="https://bikenetkit.org" target="_blank" rel="noopener noreferrer">BikeNetKit</a>, open-source planning tools
      from Copenhagen.
    </>
  );

  return (
    <div ref={rootRef} className="bbn-root" style={{ "--bbn-sheet-h": `${sheetH}px` } as React.CSSProperties}>
      <aside className={`bbn-panel${dragH !== null ? " dragging" : ""}${phone && dragH === null && snap !== "half" ? ` at-${snap}` : ""}`} style={phone ? { height: sheetH } : undefined}>
        <button
          className="bbn-handle"
          aria-label={order.indexOf(next) < order.indexOf(snap) ? "Collapse the panel" : "Expand the panel"}
          onPointerDown={onHandleDown}
          onPointerMove={onHandleMove}
          onPointerUp={onHandleUp}
          onPointerCancel={onHandleUp}
        >
          <i />
        </button>
        <div className="bbn-panel-body" {...(phone && {
          onPointerDown: onBodyDown,
          onPointerMove: onHandleMove,
          onPointerUp: onHandleUp,
          onPointerCancel: onHandleUp,
          onClickCapture: (e: React.MouseEvent) => {
            if (!swallowClick.current) return;
            swallowClick.current = false;
            e.preventDefault();
            e.stopPropagation();
          },
        })}>
          <div className="bbn-title">
            <h1 className={summary ? "bbn-vh" : undefined}>Boulder's Bike Network</h1>
            {summary && <div className="bbn-sum"><b>{rideMin(summary.sec)} min</b> {fmtMi(summary.m)} mi</div>}
            <button className={`bbn-icon${atRide ? " on" : ""}`} aria-label="Explore your route" aria-pressed={atRide}
              title="Explore your route" onClick={goRide}>
              <RouteIcon />
            </button>
            {/* The two working views side by side; the page's own story last */}
            <button className={`bbn-icon${pane === "network" ? " on" : ""}`} aria-label="Explore the algorithms" aria-pressed={pane === "network"}
              title="Explore the algorithms" onClick={() => togglePane("network")}>
              <NetworkIcon />
            </button>
            <button className={`bbn-icon${pane === "about" ? " on" : ""}`} aria-label="About this map" aria-pressed={pane === "about"}
              title="About this map" onClick={() => togglePane("about")}>
              <InfoIcon />
            </button>
          </div>
          {atRide && !hasRide && (phone ? (
            // Short enough to leave the map in view; the full line is in ⓘ
            <p className="bbn-lede">
              What if Boulder built <b className="bbn-green">{grow && shownView.mi ? `the next ${shownView.mi} miles of protected paths` : "these protected paths"}</b>?
            </p>
          ) : <p className="bbn-lede">{lede}</p>)}
          {explaining !== null && data ? (
            <Explainer
              id={explaining}
              step={exStep}
              steps={explainSteps(explaining, data)}
              go={(i) => goExplain(explaining, i, i > exStep)}
              playing={playing}
              replay={() => goExplain(explaining, exStep, true, true)}
              n={tourN}
              close={closeExplain}
              data={data}
            />
          ) : pane === "about" ? (
            <About intro={phone && lede} />
          ) : pane === "network" ? (
            <div className="bbn-network">
              {data && (
                <NetworkPanel
                  phone={phone}
                  data={data}
                  view={view}
                  setView={setView}
                  stats={methodStats}
                  selected={selected}
                  onPick={pick}
                  explain={explain}
                  inUse={view.tool === planTool}
                  use={() => {
                    count(`used ${CARD_COUNT[EXPLAIN[view.tool]!]} plan`);
                    setPlanTool(view.tool);
                    setPlanOn(true);
                  }}
                />
              )}
            </div>
          ) : (
            <>
              {error && <div className="bbn-empty">Couldn't load the map data. Reload to try again.</div>}
              <RoutePanel
                {...fromTo}
                phone={phone}
                status={graphStatus}
                classes={graph?.D.classes ?? []}
                routes={routes}
                profile={profile}
                setProfile={pickProfile}
                fromRef={fromRef}
                plan={{
                  on: planOn,
                  setOn: switchPlan,
                  todayShown: todayOff >= TODAY_OFF_MIN_M,
                  data: data ?? null,
                  view,
                  set: (patch) => setView({ ...view, ...patch }),
                  today,
                  planned,
                  share: todayShare !== null && planShare !== null ? { today: todayShare, plan: planShare } : null,
                } satisfies PlanInfo}
              />
            </>
          )}
        </div>
      </aside>
      <div className="bbn-mapwrap">
        <div ref={mapDiv} className="bbn-map" />
        {!phone && legend}
        {phone && legend && !photo && !searching && (
          <button className={`bbn-round${layersOpen ? " on" : ""}`} aria-label="Map layers" aria-expanded={layersOpen} onClick={() => setLayersOpen(!layersOpen)}>
            <LayersIcon />
          </button>
        )}
        {photo && <StreetViewPanel target={photo} onClose={() => setPhoto(null)} />}
      </div>
      {phone && routeShown && (
        <TopSearch {...fromTo} open={searching} show={openSearch} close={closeSearch} clear={clearRide} />
      )}
      {phone && layersOpen && legend && (
        <div className="bbn-layers" role="dialog" aria-label="Map layers">
          <div className="bbn-layers-head">
            <h2>On the map</h2>
            <button className="bbn-stop-x" aria-label="Close" onClick={() => setLayersOpen(false)}>✕</button>
          </div>
          {legend}
        </div>
      )}
    </div>
  );
}
