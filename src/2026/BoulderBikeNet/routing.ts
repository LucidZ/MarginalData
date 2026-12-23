// Client-side bike routing on the packed street graph (graph.json), by riding time: an edge costs its
// length x the rider preference's multiplier, plus delays where the ride meets a junction (stops,
// signals, turns; seconds at the riding speed). Ported from scripts/boulder_bikenet/route_time.py,
// whose comparison page and tuning notes say why; results match it (tests/bikenet-routing-parity.mjs).
// Nothing leaves the browser.
import type { BikeClass, GraphData, ProfileId } from "./types";

const LAT0 = 40.015;
const MX = 111320 * Math.cos((LAT0 * Math.PI) / 180);
const MY = 110540;
const CELL = 200; // snap grid, metres
const BEARING_REACH = 15; // metres of an edge whose direction counts as its direction at a junction

export type LatLng = [number, number];

export interface RouteResult {
  steps: number[]; // edge ids, negated-1 when traversed b -> a
  m: number;
  sec: number; // riding time at the model's speed plus junction delays
  cost: number; // comparable across networks for one preference (the budget stop: cost at its strong multipliers)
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

type Mult = Record<string, number>;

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
  private ESHARED: Uint8Array; // protected path shared with people on foot: drawn as protected, priced as "multi-use path"
  private ERANK: Uint8Array; // road rank for who has priority: 0 paths/service .. 4 primary/trunk (route_time.RANK)
  private ENAME: Int32Array;
  private deg: Int32Array;
  private ADJ: Int32Array;
  // Junctions (route_time.TimeRouter.cluster_junctions): each node's junction, its control, and the
  // streets that meet it from outside
  private ARMS: Int32Array; // distinct neighbours: 3+ = an intersection
  private JUNC: Int32Array;
  private SIG: Uint8Array;
  private ALLWAY: Uint8Array;
  private INTERNAL: Uint8Array; // short road edge inside a junction of several nodes
  private EXT0: Int32Array;
  private EXT: Int32Array;
  private B0: Float64Array; // bearing leaving a (towards b), degrees
  private B1: Float64Array; // bearing arriving at b (from a)
  private RO: Int8Array; // per state: rank of the biggest other street at the junction ahead (-1 = not yet)
  private costCache = new Map<string, Float64Array>();
  private planCosts = new WeakMap<PlanMask, Map<string, Float64Array>>();
  private grid = new Map<number, number[]>();
  // A* scratch over states (2k: edge k a -> b, 2k+1: b -> a), reused across searches
  private G: Float64Array;
  private PREV: Int32Array;
  private SEEN: Int32Array;
  private DONE: Int32Array;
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
    this.ESHARED = new Uint8Array(E);
    this.ERANK = new Uint8Array(E);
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
      this.ESHARED[k] = (f >> 8) & 1;
      this.ERANK[k] = (f >> 9) & 7;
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
    for (let i = 0; i < N; i++) {
      const key = this.cellKey(Math.floor(this.X[i] / CELL), Math.floor(this.Y[i] / CELL));
      const list = this.grid.get(key);
      if (list) list.push(i);
      else this.grid.set(key, [i]);
    }
    // Intersections: distinct neighbours over every edge, whatever its one-way
    const nb = Array.from({ length: N }, () => new Set<number>());
    for (let k = 0; k < E; k++) {
      nb[this.EA[k]].add(this.EB[k]);
      nb[this.EB[k]].add(this.EA[k]);
    }
    this.ARMS = Int32Array.from(nb, (s) => s.size);
    // Junctions of several nodes, and their control
    this.JUNC = new Int32Array(N);
    for (let i = 0; i < N; i++) this.JUNC[i] = i;
    for (let j = 0; j < D.junc.length; j += 2) this.JUNC[D.junc[j]] = D.junc[j + 1];
    const size = new Int32Array(N);
    for (let i = 0; i < N; i++) size[this.JUNC[i]]++;
    this.SIG = new Uint8Array(N);
    for (const r of D.signal) this.SIG[r] = 1;
    this.ALLWAY = new Uint8Array(N);
    for (const r of D.allway) this.ALLWAY[r] = 1;
    this.INTERNAL = new Uint8Array(E);
    const ext: number[][] = Array.from({ length: N }, () => []);
    for (let k = 0; k < E; k++) {
      const ja = this.JUNC[this.EA[k]], jb = this.JUNC[this.EB[k]];
      if (this.ERANK[k] >= 1 && ja === jb && size[ja] > 1) this.INTERNAL[k] = 1;
      else {
        ext[ja].push(k);
        if (jb !== ja) ext[jb].push(k);
      }
    }
    this.EXT0 = new Int32Array(N + 1);
    for (let i = 0; i < N; i++) this.EXT0[i + 1] = this.EXT0[i] + ext[i].length;
    this.EXT = new Int32Array(this.EXT0[N]);
    for (let i = 0; i < N; i++) this.EXT.set(ext[i], this.EXT0[i]);
    // Direction of each edge's first and last ~15 m
    this.B0 = new Float64Array(E);
    this.B1 = new Float64Array(E);
    const { so, sp } = D;
    for (let k = 0; k < E; k++) {
      const xs = [this.X[this.EA[k]]], ys = [this.Y[this.EA[k]]];
      for (let j = so[k]; j < so[k + 1]; j++) {
        xs.push((sp[2 * j] / 1e6) * MX);
        ys.push((sp[2 * j + 1] / 1e6) * MY);
      }
      xs.push(this.X[this.EB[k]]);
      ys.push(this.Y[this.EB[k]]);
      this.B0[k] = bearingAlong(xs, ys, false);
      this.B1[k] = bearingAlong(xs, ys, true);
    }
    this.RO = new Int8Array(2 * E).fill(-1);
    this.G = new Float64Array(2 * E);
    this.PREV = new Int32Array(2 * E);
    this.SEEN = new Int32Array(2 * E);
    this.DONE = new Int32Array(2 * E);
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

  // --- Riding time -------------------------------------------------------------------------------

  private tail(r: number) {
    return r >= 0 ? this.EA[r] : this.EB[-r - 1];
  }

  private head(r: number) {
    return r >= 0 ? this.EB[r] : this.EA[-r - 1];
  }

  /** Seconds lost where traversal `ri` meets traversal `rj` (route_time.TimeRouter.control): the turn,
   * then the junction's control, charged once on entering a junction of several nodes. */
  private delay(ri: number, rj: number): number {
    const v = this.head(ri);
    if (this.ARMS[v] < 3) return 0; // not an intersection: shape breaks, tag changes
    const { delay: D, gap } = this.D.time;
    const ki = ri >= 0 ? ri : -ri - 1, kj = rj >= 0 ? rj : -rj - 1;
    const arr = ri >= 0 ? this.B1[ki] : (this.B0[ki] + 180) % 360;
    const dep = rj >= 0 ? this.B0[kj] : (this.B1[kj] + 180) % 360;
    const turn = ((dep - arr + 540) % 360) - 180; // + = clockwise = right
    const isU = Math.abs(turn) > 150 || this.head(rj) === this.tail(ri);
    let sec = isU ? D["u-turn"] : turn > 30 ? D["turn right"] : turn < -30 ? D["turn left"] : 0;
    const jn = this.JUNC[v];
    const rIn = this.ERANK[ki], rO = this.otherRank(ri);
    const busiest = Math.max(rIn, rO, this.ERANK[kj]);
    const leftBusy = turn < -30 && !isU && busiest >= 3 && !this.SIG[jn];
    if (this.INTERNAL[ki]) return sec + (leftBusy ? D["left across busy road"] : 0); // charged on entering
    if (this.SIG[jn]) {
      const s = rIn >= rO ? D["signal (main road)"] : D["signal (side road)"];
      return sec + (turn > 30 && !isU ? s / 2 : s); // right on red
    }
    if (this.ALLWAY[jn]) sec += D["all-way stop"];
    else if (rO > rIn) sec += rO >= 2 ? D.stop + (gap[String(rO)] ?? 0) : D.yield;
    else if (rO === rIn && rIn >= 1) sec += D.look;
    if (leftBusy) sec += D["left across busy road"];
    return sec;
  }

  /** Rank of the biggest street at the junction ahead of traversal `ri`, ignoring the street it's on
   * (same name, or any edge back to where it came from). Cached per traversal. */
  private otherRank(ri: number): number {
    const st = ri >= 0 ? 2 * ri : 2 * (-ri - 1) + 1;
    if (this.RO[st] >= 0) return this.RO[st];
    const ki = ri >= 0 ? ri : -ri - 1, u = this.tail(ri), v = this.head(ri), name = this.ENAME[ki], jn = this.JUNC[v];
    let best = 0;
    for (let j = this.EXT0[jn]; j < this.EXT0[jn + 1]; j++) {
      const k = this.EXT[j], a = this.EA[k], b = this.EB[k];
      if ((a === u && b === v) || (a === v && b === u)) continue;
      if (name && this.ENAME[k] === name) continue;
      if (this.ERANK[k] > best) best = this.ERANK[k];
    }
    return (this.RO[st] = best);
  }

  /** The priced class an edge takes: its class, except shared paths, painted arterials and fast trunk roads. */
  private costKey(k: number): string {
    const cls: string = this.D.classes[this.ECLS[k]];
    if (cls === "protected" && this.ESHARED[k]) return "multi-use path";
    if (cls === "painted" && this.EART[k]) return "arterial_painted";
    return this.EFAST[k] ? "fast street" : cls;
  }

  /** Edge costs (metres) for a set of multipliers, with the plan's edges priced as protected (never
   * dearer than today, so adding to a plan can only lower a route's cost). Cached by `key`. */
  private costFor(key: string, mult: Mult, plan?: PlanMask): Float64Array {
    const cache = plan ? this.planCosts.get(plan) ?? this.planCosts.set(plan, new Map()).get(plan)! : this.costCache;
    let c = cache.get(key);
    if (c) return c;
    c = new Float64Array(this.E);
    for (let k = 0; k < this.E; k++) {
      c[k] = this.ELEN[k] * mult[this.costKey(k)];
      if (plan?.[k]) c[k] = Math.min(c[k], this.ELEN[k] * mult.protected);
    }
    cache.set(key, c);
    return c;
  }

  // Edge-based A* (a turn's cost depends on the edge you arrive on): multipliers are >= 1, delays >= 0
  // and edges are at least as long as the straight line, so straight-line distance is an admissible
  // heuristic.
  private astar(s: number, t: number, cost: Float64Array): { steps: number[]; cost: number } | null {
    const { X, Y, G, PREV, SEEN, DONE, deg, ADJ } = this;
    const speed = this.D.time.speed;
    const stamp = ++this.stamp;
    const hk: number[] = [], hv: number[] = []; // binary heap of (f, state), lazy deletion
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
    const stateOf = (r: number) => (r >= 0 ? 2 * r : 2 * (-r - 1) + 1);
    const travOf = (st: number) => (st & 1 ? -(st >> 1) - 1 : st >> 1);
    for (let j = deg[s]; j < deg[s + 1]; j++) {
      const r = ADJ[j], k = r >= 0 ? r : -r - 1, st = stateOf(r);
      if (SEEN[st] !== stamp || cost[k] < G[st]) {
        SEEN[st] = stamp;
        G[st] = cost[k];
        PREV[st] = -1;
        push(cost[k] + h(this.head(r)), st);
      }
    }
    while (hk.length) {
      const st = pop();
      if (DONE[st] === stamp) continue;
      DONE[st] = stamp;
      const ri = travOf(st), u = this.head(ri);
      if (u === t) {
        const steps: number[] = [];
        for (let x = st; x !== -1; x = PREV[x]) steps.push(travOf(x));
        return { steps: steps.reverse(), cost: G[st] };
      }
      for (let j = deg[u]; j < deg[u + 1]; j++) {
        const rj = ADJ[j], kj = rj >= 0 ? rj : -rj - 1, sj = stateOf(rj);
        if (DONE[sj] === stamp) continue;
        const g = G[st] + this.delay(ri, rj) * speed + cost[kj];
        if (SEEN[sj] !== stamp || g < G[sj]) {
          SEEN[sj] = stamp;
          G[sj] = g;
          PREV[sj] = st;
          push(g + h(this.head(rj)), sj);
        }
      }
    }
    return null;
  }

  /** Riding time of a run of steps: length at the model's speed plus the delays between them. */
  private seconds(steps: number[]): number {
    let m = 0, d = 0;
    for (let i = 0; i < steps.length; i++) {
      const k = steps[i] >= 0 ? steps[i] : -steps[i] - 1;
      m += this.ELEN[k];
      if (i) d += this.delay(steps[i - 1], steps[i]);
    }
    return m / this.D.time.speed + d;
  }

  private sumCost(steps: number[], cost: Float64Array): number {
    let c = 0;
    for (const r of steps) c += cost[r >= 0 ? r : -r - 1];
    return c;
  }

  /** One leg for a preference stop. The budget stop (route_time.BUDGET): every lambda between its base
   * and strong multipliers is routed, and the calmest ride (lowest cost at the strong multipliers) no
   * more than `limit` slower than the base ride wins. */
  private leg(s: number, t: number, p: ProfileId, plan?: PlanMask): { steps: number[]; cost: number } | null {
    const B = this.D.budget, P = this.D.profiles;
    if (p !== B.stop) return this.astar(s, t, this.costFor(p, P[p], plan));
    const base = P[B.base], strong = P[B.strong], calmCost = this.costFor(B.strong, strong, plan);
    let best: { steps: number[]; cost: number } | null = null, limit = Infinity;
    for (const lam of B.lambdas) {
      const mult: Mult = {};
      for (const c of Object.keys(base)) mult[c] = Math.max(1, base[c] + lam * (strong[c] - base[c]));
      const r = this.astar(s, t, this.costFor(`${B.stop}:${lam}`, mult, plan));
      if (!r) continue;
      const sec = this.seconds(r.steps);
      if (lam === 0) limit = sec * (1 + B.limit) + 1e-6;
      if (sec > limit) continue;
      const calm = this.sumCost(r.steps, calmCost);
      if (!best || calm < best.cost) best = { steps: r.steps, cost: calm };
    }
    return best;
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
    return { steps, m, sec: 0, cost, by, planned, legs: [0] };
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
    // Protected as BikeNetKit counts it: bike paths plus sidewalks and paths open to bikes
    const P = this.D.classes.indexOf("protected"), S = this.D.classes.indexOf("shared path/sidewalk"), parent = new Int32Array(this.N);
    for (let i = 0; i < this.N; i++) parent[i] = i;
    const find = (x: number) => {
      while (parent[x] !== x) x = parent[x] = parent[parent[x]];
      return x;
    };
    const on = (k: number) => this.ECLS[k] === P || this.ECLS[k] === S || !!plan?.[k];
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

  route(a: LatLng, b: LatLng, plan?: PlanMask, only?: ProfileId[]): Routes | null {
    return this.routeVia([a, b], plan, only);
  }

  /** A ride through every point in order: each leg routed on its own (the budget stop's limit applies
   * per leg), joined per preference (steps concatenated, metres, seconds and cost summed). Today and the
   * plan go through the same points, so their comparison stays fair leg by leg. A preference that can't
   * make every leg is left out. `only` limits the preferences routed (the budget stop is ~11 searches
   * a leg). */
  routeVia(points: LatLng[], plan?: PlanMask, only?: ProfileId[]): Routes | null {
    const stops = points.map((p) => this.snap(p));
    if (stops.some((n) => n < 0)) return null;
    const s = stops[0], t = stops[stops.length - 1];
    if (stops.every((n) => n === s)) return null;
    const byProfile: Routes["byProfile"] = {};
    for (const p of only ?? this.D.stops) {
      const steps: number[] = [], legs: number[] = [];
      let cost = 0, sec = 0, ok = true;
      for (let i = 0; i + 1 < stops.length && ok; i++) {
        legs.push(steps.length);
        if (stops[i] === stops[i + 1]) continue;
        const r = this.leg(stops[i], stops[i + 1], p, plan);
        if (!r) ok = false;
        else {
          steps.push(...r.steps);
          cost += r.cost;
          sec += this.seconds(r.steps);
        }
      }
      if (ok) byProfile[p] = { ...this.summarize(steps, cost, plan), sec, legs };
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

/** Compass bearing (degrees) of an edge's first ~15 m, or (fromEnd) its last ~15 m, in the a -> b
 * direction (route_time.TimeRouter.bearing). */
function bearingAlong(xs: number[], ys: number[], fromEnd: boolean): number {
  const n = xs.length, at = (i: number) => (fromEnd ? n - 1 - i : i);
  let acc = 0, j = 1;
  for (; j < n; j++) {
    acc += Math.hypot(xs[at(j)] - xs[at(j - 1)], ys[at(j)] - ys[at(j - 1)]);
    if (acc >= BEARING_REACH) break;
  }
  j = Math.min(j, n - 1);
  const a = at(0), b = at(j);
  const dx = fromEnd ? xs[a] - xs[b] : xs[b] - xs[a], dy = fromEnd ? ys[a] - ys[b] : ys[b] - ys[a];
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}
