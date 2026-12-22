// Client-side bike routing on the packed street graph (graph.json). Ported from the
// commute prototype in scripts/boulder_bikenet/build_commute_proto.py; results match
// route_test.py. Nothing leaves the browser.
import type { BikeClass, GraphData, ProfileId, SidewalkPref } from "./types";

const LAT0 = 40.015;
const MX = 111320 * Math.cos((LAT0 * Math.PI) / 180);
const MY = 110540;
const CELL = 200; // snap grid, metres

export type LatLng = [number, number];

export interface RouteResult {
  steps: number[]; // edge ids, negated-1 when traversed b -> a
  m: number;
  cost: number; // under the profile it was found with
  by: Record<BikeClass, number>; // planned edges count as protected
  planned: number; // metres on edges the plan would make protected
  legs: number[]; // step index where each leg starts (one leg per pair of consecutive stops)
}

/** Edges a plan would make protected (1 = planned). */
export type PlanMask = Uint8Array;

export interface Routes {
  s: number;
  t: number;
  stops: number[]; // snapped nodes: s, the via points in order, t
  byProfile: Partial<Record<ProfileId, RouteResult>>;
}

export class BikeGraph {
  readonly D: GraphData;
  readonly N: number;
  readonly E: number;
  private X: Float64Array;
  private Y: Float64Array;
  readonly EA: Int32Array;
  readonly EB: Int32Array;
  readonly ELEN: Float64Array;
  readonly ECLS: Uint8Array;
  private EART: Uint8Array;
  readonly EMIXED: Uint8Array;
  private EFAST: Uint8Array; // trunk road, no lane, 45 mph+: drawn as busy street, priced as "fast street"
  private ENAME: Int32Array;
  private deg: Int32Array;
  private ADJ: Int32Array;
  private costs: Record<string, Float64Array> = {};
  private grid = new Map<number, number[]>();
  // A* scratch, reused across searches
  private G: Float64Array;
  private PREV: Int32Array;
  private SEEN: Int32Array;
  private stamp = 0;

  constructor(D: GraphData) {
    this.D = D;
    const N = (this.N = D.xy.length / 2);
    const E = (this.E = D.e.length / 5);
    this.X = new Float64Array(N);
    this.Y = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      this.X[i] = (D.xy[2 * i] / 1e6) * MX;
      this.Y[i] = (D.xy[2 * i + 1] / 1e6) * MY;
    }
    this.EA = new Int32Array(E);
    this.EB = new Int32Array(E);
    this.ELEN = new Float64Array(E);
    this.ECLS = new Uint8Array(E);
    this.EART = new Uint8Array(E);
    this.EMIXED = new Uint8Array(E);
    this.EFAST = new Uint8Array(E);
    this.ENAME = new Int32Array(E);
    const deg = (this.deg = new Int32Array(N + 1));
    const ow = new Uint8Array(E);
    for (let k = 0; k < E; k++) {
      const a = D.e[5 * k], b = D.e[5 * k + 1], f = D.e[5 * k + 3];
      this.EA[k] = a;
      this.EB[k] = b;
      this.ELEN[k] = D.e[5 * k + 2] / 10;
      this.ECLS[k] = f & 7;
      this.EART[k] = (f >> 3) & 1;
      this.EMIXED[k] = (f >> 6) & 1;
      this.EFAST[k] = (f >> 7) & 1;
      this.ENAME[k] = D.e[5 * k + 4];
      ow[k] = (f >> 4) & 3; // 1: a->b only, 2: b->a only
      if (ow[k] !== 2) deg[a + 1]++;
      if (ow[k] !== 1) deg[b + 1]++;
    }
    for (let i = 0; i < N; i++) deg[i + 1] += deg[i];
    this.ADJ = new Int32Array(deg[N]);
    const fill = deg.slice(0, N);
    for (let k = 0; k < E; k++) {
      if (ow[k] !== 2) this.ADJ[fill[this.EA[k]]++] = k;
      if (ow[k] !== 1) this.ADJ[fill[this.EB[k]]++] = -k - 1;
    }
    // Sidewalks / walking paths where bikes are allowed: a rider preference. "road" prices them
    // like an untagged path (used to get through, not sought out); "sidewalk" like a bike path.
    for (const p of Object.keys(D.profiles)) {
      for (const pref of ["road", "sidewalk"] as SidewalkPref[]) {
        const m = D.profiles[p as ProfileId], c = new Float64Array(E);
        for (let k = 0; k < E; k++) {
          let cls: string = D.classes[this.ECLS[k]];
          if (cls === "painted" && this.EART[k]) cls = "arterial_painted";
          else if (this.EFAST[k]) cls = "fast street";
          else if (cls === "shared path/sidewalk" && pref === "road") cls = "path/sidewalk (untagged)";
          c[k] = this.ELEN[k] * m[cls];
        }
        this.costs[`${p}|${pref}`] = c;
      }
    }
    for (let i = 0; i < N; i++) {
      const key = this.cellKey(Math.floor(this.X[i] / CELL), Math.floor(this.Y[i] / CELL));
      const list = this.grid.get(key);
      if (list) list.push(i);
      else this.grid.set(key, [i]);
    }
    this.G = new Float64Array(N);
    this.PREV = new Int32Array(N);
    this.SEEN = new Int32Array(N);
  }

  private cellKey(cx: number, cy: number) {
    return cx * 100000 + cy;
  }

  /** Nearest graph node to a lat/lng, or -1. */
  snap([lat, lng]: LatLng): number {
    const x = lng * MX, y = lat * MY, cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    let best = -1, bd = Infinity;
    for (let r = 0; r < 15 && (best < 0 || (r - 1) * CELL < bd); r++)
      for (let dx = -r; dx <= r; dx++)
        for (let dy = -r; dy <= r; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          for (const i of this.grid.get(this.cellKey(cx + dx, cy + dy)) ?? []) {
            const d = Math.hypot(this.X[i] - x, this.Y[i] - y);
            if (d < bd) {
              bd = d;
              best = i;
            }
          }
        }
    return best;
  }

  /** Metres from a lat/lng to its nearest graph node (Infinity if none nearby). */
  snapDistance(ll: LatLng): number {
    const i = this.snap(ll);
    return i < 0 ? Infinity : Math.hypot(this.X[i] - ll[1] * MX, this.Y[i] - ll[0] * MY);
  }

  // A*: multipliers are >= 1 and edges are at least as long as the straight line, so
  // straight-line distance is an admissible heuristic.
  private astar(s: number, t: number, cost: Float64Array): { steps: number[]; cost: number } | null {
    const { X, Y, G, PREV, SEEN, deg, ADJ, EA, EB } = this;
    const stamp = ++this.stamp;
    const hk: number[] = [], hv: number[] = []; // binary heap of (f, node), lazy deletion
    const push = (f: number, v: number) => {
      let i = hk.length;
      hk.push(f);
      hv.push(v);
      while (i) {
        const p = (i - 1) >> 1;
        if (hk[p] <= f) break;
        hk[i] = hk[p];
        hv[i] = hv[p];
        i = p;
      }
      hk[i] = f;
      hv[i] = v;
    };
    const pop = () => {
      const v = hv[0], lk = hk.pop()!, lv = hv.pop()!, n = hk.length;
      if (n) {
        let i = 0;
        for (;;) {
          let m = 2 * i + 1;
          if (m >= n) break;
          if (m + 1 < n && hk[m + 1] < hk[m]) m++;
          if (hk[m] >= lk) break;
          hk[i] = hk[m];
          hv[i] = hv[m];
          i = m;
        }
        hk[i] = lk;
        hv[i] = lv;
      }
      return v;
    };
    const h = (v: number) => 0.999 * Math.hypot(X[v] - X[t], Y[v] - Y[t]);
    SEEN[s] = stamp;
    G[s] = 0;
    PREV[s] = 0;
    push(h(s), s);
    const done = new Uint8Array(this.N);
    while (hk.length) {
      const u = pop();
      if (done[u]) continue;
      done[u] = 1;
      if (u === t) break;
      for (let j = deg[u]; j < deg[u + 1]; j++) {
        const r = ADJ[j], k = r >= 0 ? r : -r - 1, v = r >= 0 ? EB[k] : EA[k];
        const g = G[u] + cost[k];
        if (SEEN[v] !== stamp || g < G[v]) {
          SEEN[v] = stamp;
          G[v] = g;
          PREV[v] = r;
          push(g + h(v), v);
        }
      }
    }
    if (SEEN[t] !== stamp) return null;
    const steps: number[] = [];
    for (let v = t; v !== s; ) {
      const r = PREV[v], k = r >= 0 ? r : -r - 1;
      steps.push(r);
      v = r >= 0 ? EA[k] : EB[k];
    }
    return { steps: steps.reverse(), cost: G[t] };
  }

  private summarize(steps: number[], cost: number, plan?: PlanMask): RouteResult {
    const by = Object.fromEntries(this.D.classes.map((c) => [c, 0])) as Record<BikeClass, number>;
    let m = 0, planned = 0;
    for (const r of steps) {
      const k = r >= 0 ? r : -r - 1, len = this.ELEN[k];
      m += len;
      const cls = this.classOf(r, plan);
      by[cls] += len;
      if (plan?.[k] && this.D.classes[this.ECLS[k]] !== "protected") planned += len;
    }
    return { steps, m, cost, by, planned, legs: [0] };
  }

  /** Edge costs for a profile, with the plan's edges priced as protected (never dearer than today,
   * so adding to a plan can only lower a route's cost). */
  private costFor(p: ProfileId, pref: SidewalkPref, plan?: PlanMask): Float64Array {
    const base = this.costs[`${p}|${pref}`];
    if (!plan) return base;
    const c = base.slice(), mult = this.D.profiles[p].protected;
    for (let k = 0; k < this.E; k++) if (plan[k]) c[k] = Math.min(c[k], this.ELEN[k] * mult);
    return c;
  }

  /** Mask of the edges under a set of recommendations (GraphData.plan lists). */
  planMask(edgeLists: number[][]): PlanMask {
    const m = new Uint8Array(this.E);
    for (const l of edgeLists) for (const k of l) m[k] = 1;
    return m;
  }

  /** Share of protected path (plus the plan's edges) in the biggest connected piece, 0–1: the switch's
   * network number. Union-find over the street graph's edges, so today and the plan use one method.
   * (On this graph today is ~43%; network.json's link_base 39.6% comes from LinkBikeNet's own network.) */
  connectedShare(plan?: PlanMask): number {
    const P = this.D.classes.indexOf("protected"), parent = new Int32Array(this.N);
    for (let i = 0; i < this.N; i++) parent[i] = i;
    const find = (x: number) => {
      while (parent[x] !== x) x = parent[x] = parent[parent[x]];
      return x;
    };
    const on = (k: number) => this.ECLS[k] === P || !!plan?.[k];
    let total = 0;
    for (let k = 0; k < this.E; k++) if (on(k)) parent[find(this.EA[k])] = find(this.EB[k]);
    const size = new Map<number, number>();
    for (let k = 0; k < this.E; k++) {
      if (!on(k)) continue;
      const r = find(this.EA[k]), len = this.ELEN[k];
      total += len;
      size.set(r, (size.get(r) ?? 0) + len);
    }
    return total ? Math.max(...size.values()) / total : 0;
  }

  route(a: LatLng, b: LatLng, pref: SidewalkPref, plan?: PlanMask): Routes | null {
    return this.routeVia([a, b], pref, plan);
  }

  /** A ride through every point in order: each leg routed on its own, joined per profile (steps
   * concatenated, metres and cost summed). Today and the plan go through the same points, so their
   * comparison stays fair leg by leg. A profile that can't make every leg is left out. */
  routeVia(points: LatLng[], pref: SidewalkPref, plan?: PlanMask): Routes | null {
    const stops = points.map((p) => this.snap(p));
    if (stops.some((n) => n < 0)) return null;
    const s = stops[0], t = stops[stops.length - 1];
    if (stops.every((n) => n === s)) return null;
    const byProfile: Routes["byProfile"] = {};
    for (const p of Object.keys(this.D.profiles) as ProfileId[]) {
      const cost = this.costFor(p, pref, plan), steps: number[] = [], legs: number[] = [];
      let total = 0, ok = true;
      for (let i = 0; i + 1 < stops.length && ok; i++) {
        legs.push(steps.length);
        if (stops[i] === stops[i + 1]) continue;
        const r = this.astar(stops[i], stops[i + 1], cost);
        if (!r) ok = false;
        else {
          steps.push(...r.steps);
          total += r.cost;
        }
      }
      if (ok) byProfile[p] = { ...this.summarize(steps, total, plan), legs };
    }
    return { s, t, stops, byProfile };
  }

  /** The leg a point on route `R` lies on: the leg of the step nearest to it. */
  legAt(R: RouteResult, [lat, lng]: LatLng): number {
    const px = lng * MX, py = lat * MY;
    let bj = 0, bd = Infinity;
    R.steps.forEach((r, j) => {
      const pts = this.edgeCoords(r);
      for (let i = 0; i + 1 < pts.length; i++) {
        const ax = pts[i][1] * MX, ay = pts[i][0] * MY, dx = pts[i + 1][1] * MX - ax, dy = pts[i + 1][0] * MY - ay;
        const u = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
        const d = Math.hypot(ax + u * dx - px, ay + u * dy - py);
        if (d < bd) {
          bd = d;
          bj = j;
        }
      }
    });
    let leg = 0;
    while (leg + 1 < R.legs.length && R.legs[leg + 1] <= bj) leg++;
    return leg;
  }

  /** Smallest k such that building the first k recommendations lowers the route's cost (every leg) by
   * more than `minGain` (fraction), or null if even all of them don't. Route cost only falls as
   * recommendations are added, so a binary search over k is enough. */
  improvesAt(routes: Routes, p: ProfileId, pref: SidewalkPref, recs: number[][], minGain = 0.005): number | null {
    const today = routes.byProfile[p];
    if (!today || !recs.length) return null;
    const target = today.cost * (1 - minGain);
    const costWith = (k: number) => {
      const cost = this.costFor(p, pref, this.planMask(recs.slice(0, k))), S = routes.stops;
      let sum = 0;
      for (let i = 0; i + 1 < S.length; i++) if (S[i] !== S[i + 1]) sum += this.astar(S[i], S[i + 1], cost)?.cost ?? Infinity;
      return sum;
    };
    if (costWith(recs.length) > target) return null;
    let lo = 1, hi = recs.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (costWith(mid) <= target) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }

  /** Nearest point on any edge within `maxM` metres: the edge, the point, the bearing of the segment
   * there (in the edge's a -> b direction) and the street's name (blank when unnamed), or null.
   * An edge in `favour` (e.g. the plotted route) within 60% of the reach wins outright, so a drop on
   * the route lands on it rather than on a path drawn under or beside it. Scans every edge, pruned
   * by edge length: cheap enough for one call per animation frame. */
  nearestEdge([lat, lng]: LatLng, maxM: number, favour?: ReadonlyMap<number, unknown>): { k: number; at: LatLng; bearing: number; name: string } | null {
    const px = lng * MX, py = lat * MY, { so, sp } = this.D;
    // [0] nearest of all, [1] nearest favoured: edge, distance, point, bearing
    const best = [
      { k: -1, d: maxM, x: 0, y: 0, b: 0 },
      { k: -1, d: maxM * 0.6, x: 0, y: 0, b: 0 },
    ];
    for (let k = 0; k < this.E; k++) {
      const fav = favour?.has(k) ?? false;
      let ax = this.X[this.EA[k]], ay = this.Y[this.EA[k]];
      // Every point of the edge lies within its length of its first node
      if (Math.hypot(ax - px, ay - py) - this.ELEN[k] > (fav ? Math.max(best[0].d, best[1].d) : best[0].d)) continue;
      for (let j = so[k]; j <= so[k + 1]; j++) {
        const last = j === so[k + 1];
        const cx = last ? this.X[this.EB[k]] : (sp[2 * j] / 1e6) * MX;
        const cy = last ? this.Y[this.EB[k]] : (sp[2 * j + 1] / 1e6) * MY;
        const dx = cx - ax, dy = cy - ay;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
        const qx = ax + t * dx, qy = ay + t * dy, d = Math.hypot(qx - px, qy - py);
        for (const B of fav ? best : [best[0]])
          if (d < B.d) Object.assign(B, { k, d, x: qx, y: qy, b: ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360 });
        ax = cx; ay = cy;
      }
    }
    const B = best[1].k >= 0 ? best[1] : best[0];
    if (B.k < 0) return null;
    return { k: B.k, at: [B.y / MY, B.x / MX], bearing: B.b, name: this.D.names[this.ENAME[B.k]] ?? "" };
  }

  private byName: Map<number, number[]> | null = null;
  /** The street around edge `k` to light up: every edge with its name with a node within `m` metres
   * of (lat, lng), or just the edge when it has no name. */
  streetAround(k: number, [lat, lng]: LatLng, m: number): LatLng[][] {
    const n = this.ENAME[k];
    if (!n) return [this.edgeCoords(k)];
    if (!this.byName) {
      this.byName = new Map();
      for (let j = 0; j < this.E; j++) {
        const nj = this.ENAME[j];
        if (!nj) continue;
        const list = this.byName.get(nj);
        if (list) list.push(j);
        else this.byName.set(nj, [j]);
      }
    }
    const px = lng * MX, py = lat * MY;
    const near = (i: number) => Math.hypot(this.X[i] - px, this.Y[i] - py) <= m;
    return (this.byName.get(n) ?? []).filter((j) => j === k || near(this.EA[j]) || near(this.EB[j])).map((j) => this.edgeCoords(j));
  }

  nodeLatLng(i: number): LatLng {
    return [this.D.xy[2 * i + 1] / 1e6, this.D.xy[2 * i] / 1e6];
  }

  /** [lat, lng] points along an edge in traversal direction. */
  edgeCoords(r: number): LatLng[] {
    const k = r >= 0 ? r : -r - 1, { so, sp } = this.D;
    const pts: LatLng[] = [this.nodeLatLng(this.EA[k])];
    for (let j = so[k]; j < so[k + 1]; j++) pts.push([sp[2 * j + 1] / 1e6, sp[2 * j] / 1e6]);
    pts.push(this.nodeLatLng(this.EB[k]));
    return r >= 0 ? pts : pts.reverse();
  }

  classOf(r: number, plan?: PlanMask): BikeClass {
    const k = r >= 0 ? r : -r - 1;
    return plan?.[k] ? "protected" : this.D.classes[this.ECLS[k]];
  }

  /** Planned and not protected today: drawn as a new link. */
  isNew(r: number, plan?: PlanMask): boolean {
    const k = r >= 0 ? r : -r - 1;
    return !!plan?.[k] && this.D.classes[this.ECLS[k]] !== "protected";
  }

  edgeId(r: number): number {
    return r >= 0 ? r : -r - 1;
  }

  /** Metres of route `a` on edges route `b` doesn't use. */
  metresOff(a: RouteResult, b: RouteResult): number {
    const onB = new Set(b.steps.map((r) => this.edgeId(r)));
    let m = 0;
    for (const r of a.steps) if (!onB.has(this.edgeId(r))) m += this.ELEN[this.edgeId(r)];
    return m;
  }
}
