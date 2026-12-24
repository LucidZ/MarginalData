"""Route by riding time (stops, signals, turns), not length alone: the model behind the site's router
(src/2026/BoulderBikeNet/routing.ts ports it; export_site_data.py packs what it needs into graph.json),
and a comparison with the old length-only router.

The site's router used to price each edge as length x a rider-preference multiplier (route_test.LADDER), with
no cost for turning or stopping. On a street grid a staircase of left-right turns is exactly as long as
one L, so the length router picks among equal-length staircases arbitrarily, and the Painted Lanes
stop (painted = quiet street = 1.02) never prefers a straight painted corridor to side streets.

Here an edge costs its length x the same multiplier (riding at 16 km/h, as the site's minutes estimate
assumes), plus delays at the far end that depend on the next edge (an edge-based search):
  - intersection control: signal wait, a stop (inferred: you arrive on the smaller road at a junction
    with no signal), all-way stops mapped in OSM, half a stop where two equal streets cross;
  - turns: right, left, a left across a busy road where there is no signal, U-turn.
Delays are seconds, converted to metres at the riding speed, and are not scaled by the preference
multipliers: a stop costs the same time whatever the rider prefers.

Stop signs mapped in OSM (524 nodes in the extract, far fewer than Boulder's stop-controlled
approaches) are only used to check the inference rule. Signals and all-way stops come from the raw
extract (most signal nodes sit on approaches, which graph simplification drops) and are snapped to the
nearest intersection.

Usage (comparison):
    python -I route_time.py <work_dir> <out_dir>
<work_dir> = data/boulder_bikenet, <out_dir> = data/boulder_bikenet/routing (graph cache, outputs).
Writes route-time-proto.html (map, old vs new per trip and preference) and route-time-proto.csv.
"""

import heapq
import json
import math
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

import numpy as np
import pandas as pd
from shapely.geometry import LineString, Point
from shapely.strtree import STRtree

sys.path.insert(0, str(Path(__file__).parent))
import route_test as rt  # noqa: E402

V = 16 / 3.6  # riding speed, m/s (the site's "about N min" uses 16 km/h)

# Delays in seconds. Starting points, to tune by eye on the test trips:
#   OSRM's bicycle profile: turn_penalty 6 s at a right angle with turn_bias 1.4 (lefts dearer),
#   u_turn_penalty 20 s. Broach, Dill & Gliebe 2012 (Portland GPS route choice): riders detour ~16% of
#   a trip to avoid an unsignalized left at a busy intersection.
#   A full stop and restart from 16 km/h loses ~4 s braking/accelerating plus a pause; signal waits
#   assume a ~90 s cycle, red about half the time for the side street and less along the main road.
DELAY = {
    "turn right": 3,
    "turn left": 5,
    "u-turn": 20,
    "left across busy road": 10,  # unsignalized left where a secondary+ road meets
    "stop": 8,                    # arrive on the smaller road, junction unsignalized
    "all-way stop": 8,
    "yield": 4,                   # a path or driveway meeting a residential street
    "look": 4,                    # two equal streets cross: OSM can't say which one stops (Boulder's grid
                                  # has many two-way stops), so the expected cost, about half a stop
    "signal (main road)": 8,
    "signal (side road)": 15,
}
# Extra gap wait after the stop, by the rank of the road you cross or enter
GAP = {2: 3, 3: 8, 4: 12}
JUNCTION_M = 30  # intersection nodes closer than this along an edge are one junction
CONTROL = {"stop", "all-way stop", "signal", "yield", "look"}

# Road rank for who-has-priority. Off-street paths and service roads rank 0.
RANK = {"trunk": 4, "primary": 4, "trunk_link": 3, "primary_link": 3, "secondary": 3,
        "secondary_link": 2, "tertiary": 2, "tertiary_link": 2,
        "residential": 1, "unclassified": 1, "living_street": 1}

LAT0 = 40.015
MX = 111320 * math.cos(math.radians(LAT0))
MY = 110540

# Rider preference on the site: three stops (2026-12-23), replacing Most Direct / Painted Lanes /
# Protected Paths / Most Protected. Tuned on 200 random 2-8 km trips (seeded), delays at 1x:
#   fastest    Most Direct's multipliers: busy streets allowed, time decides
#   lanes      Painted Lanes with quiet streets at 1.25 (was 1.02 = painted): a lane wins where there is
#              one, side streets connect. Quiet share 23% -> 16%, painted 39% -> 44%, median ride time
#              unchanged (+1% at the 90th percentile). Breaks route_test's raise-together check (quiet
#              rises more than painted from fastest to lanes): on this scale that's the point, the stops
#              are kinds of facility, not one stress dial.
#   protected  a rule with a time budget: as calm as possible, at most 30% slower than the lanes ride
#              (per leg between via points). The router still minimises one number, lanes multipliers +
#              lam x (Most Protected's - lanes'), per edge: lam = 0 is the lanes route, a larger lam trades
#              time for calm. Every lam on LAMBDAS is routed and the calmest ride (lowest cost at Most
#              Protected's multipliers) within the budget wins: the usual Lagrangian way to solve a
#              shortest path with a constraint, so the detour is capped per trip instead of varying with
#              it. Multipliers are clamped at 1 so A*'s straight-line bound still holds.
#              On the 200 trips: 66% protected, median +16% vs lanes, worst +30%. Fixed multipliers
#              tried first: halfway between Protected Paths and Most Protected got 68% but up to +134%
#              (32 trips past +30%); a +20% budget matched Protected Paths' 61%. Where protection costs
#              more than the budget (Conestoga St -> Manhattan MS: +48%) the stop falls back to the lanes
#              ride; riders drag the route (or add a stop, on phones) onto the path they want.
SITE_PROFILES = {
    "fastest": dict(rt.PROFILES["direct"]),
    "lanes": {**rt.PROFILES["lanes"], "quiet street": 1.25, "path/sidewalk (untagged)": 1.6},
    "most_protected": dict(rt.PROFILES["most_protected"]),
}
STOPS = ["fastest", "lanes", "protected"]
LAMBDAS = [0, 0.1, 0.2, 0.35, 0.5, 0.75, 1, 1.5, 2, 3, 4]
BUDGET = {"stop": "protected", "base": "lanes", "strong": "most_protected", "lambdas": LAMBDAS, "limit": 0.3}


def blend(base, strong, lam):
    return {c: max(1.0, base[c] + lam * (strong[c] - base[c])) for c in base}


def budget_candidates(router, s, t):
    """(lam, path, minutes, calm cost) for each lam; lam 0 = the lanes route."""
    base, strong = SITE_PROFILES[BUDGET["base"]], SITE_PROFILES[BUDGET["strong"]]
    out = []
    for lam in LAMBDAS:
        path, _ = router.route(s, t, blend(base, strong, lam), True)
        minutes = router.summarize(path)[3]
        calm = sum(router.edges[i]["len"] * strong[rt.cost_key(router.edges[i]["d"])] for i in path)
        out.append((lam, path, minutes, calm))
    return out


def pick_budget(cands, budget=BUDGET["limit"]):
    limit = cands[0][2] * (1 + budget)
    ok = [c for c in cands if c[2] <= limit + 1e-9]
    return min(ok, key=lambda c: c[3])


def site_route(router, s, t, stop):
    """Edge ids of the site's route for a stop."""
    if stop == BUDGET["stop"]:
        return pick_budget(budget_candidates(router, s, t))[1]
    return router.route(s, t, SITE_PROFILES[stop], True)[0]


def site_data(router, idx):
    """What routing.ts needs beyond the packed edges: junctions of several nodes (node, root pairs, packed
    node indices), signalized and all-way-stop junctions (roots), and the routing parameters."""
    size = Counter(router.junc.values())
    junc = [x for n, r in router.junc.items() if size[r] > 1 for x in (idx[n], idx[r])]
    return {
        "junc": junc, "signal": sorted(idx[r] for r in router.signal), "allway": sorted(idx[r] for r in router.allway),
        "time": {"speed": V, "delay": DELAY, "gap": {str(k): v for k, v in GAP.items()}, "rank": RANK},
        "profiles": SITE_PROFILES, "stops": STOPS, "budget": BUDGET,
    }


TRIPS = {  # tests/bikenet-rides.mjs fixtures + the 2026-12-23 screenshot trip (start read off the map)
    "2900 19th St -> Manhattan MS": ((40.0285, -105.2725), (39.99435, -105.22912)),
    "1645 Conestoga St -> Manhattan MS": ((40.01568, -105.22876), (39.99435, -105.22912)),
    "2755 15th St -> Boulder High": ((40.02638, -105.27693), (40.01344, -105.27581)),
    "2170 Floral Dr -> Centennial MS": ((40.03026, -105.26853), (40.04522, -105.26705)),
    "North Boulder -> CU campus": ((40.045, -105.283), (40.0089, -105.2706)),
    **{f"{o} -> {d}": (rt.ORIGINS[o], rt.DESTS[d]) for o in rt.ORIGINS for d in rt.DESTS},
}


def xy(lon, lat):
    return lon * MX, lat * MY


def q(c):
    """A coordinate as graph.json stores it (integer micro-degrees), so bearings here and in routing.ts
    agree: a few cm can tip a short edge's turn across 30 degrees."""
    return round(c * 1e6) / 1e6


def raw_controls(osm_xml):
    """Signal, all-way stop and stop-sign points from the raw extract, as projected x, y."""
    pts = {"signal": [], "all-way": [], "stop": []}
    for _, el in ET.iterparse(osm_xml):
        if el.tag == "node":
            t = {x.get("k"): x.get("v") for x in el.findall("tag")}
            p = xy(float(el.get("lon")), float(el.get("lat")))
            hw = t.get("highway")
            if hw == "traffic_signals" or t.get("crossing") == "traffic_signals" or t.get("crossing:signals") == "yes":
                pts["signal"].append(p)
            elif hw == "stop" and t.get("stop") == "all":
                pts["all-way"].append(p)
            elif hw == "stop":
                pts["stop"].append(p)
            el.clear()
        elif el.tag in ("way", "relation"):
            el.clear()
    return {k: np.array(v) for k, v in pts.items()}


class TimeRouter:
    def __init__(self, g, controls):
        self.g = g
        nodes = list(g.nodes)
        self.nx_ = {n: xy(q(g.nodes[n]["x"]), q(g.nodes[n]["y"])) for n in nodes}
        # Edges as (u, v, k) with geometry oriented u -> v in metres
        self.edges = []
        self.out = {n: [] for n in nodes}
        self.into = {n: [] for n in nodes}
        for u, v, k, d in g.edges(keys=True, data=True):
            geom = d.get("geometry")
            coords = [xy(q(x), q(y)) for x, y in geom.coords] if geom is not None else [self.nx_[u], self.nx_[v]]
            if math.dist(coords[0], self.nx_[u]) > math.dist(coords[-1], self.nx_[u]):
                coords = coords[::-1]
            coords = [self.nx_[u]] + coords[1:-1] + [self.nx_[v]]  # graph.json: node, shape points, node
            i = len(self.edges)
            self.edges.append({
                "u": u, "v": v, "d": d, "coords": coords, "len": round(d["length"] * 10) / 10,  # as graph.json
                "rank": RANK.get(rt.first(d.get("highway")), 0),
                "name": rt.first(d.get("name")) or "",
                "b0": self.bearing(coords, start=True), "b1": self.bearing(coords, start=False),
            })
            self.out[u].append(i)
            self.into[v].append(i)
        # Streets meeting at each node (undirected neighbours), for "is this an intersection"
        self.arms = {n: set(g.successors(n)) | set(g.predecessors(n)) for n in nodes}
        self.cluster_junctions()
        self.snap_controls(controls)

    def cluster_junctions(self):
        """One junction = road junctions (3+ road arms, residential and up; sidewalks and service roads
        don't count) within JUNCTION_M of each other along the road, passing through crosswalk nodes on
        the way: the two carriageways of a divided road, or a short jog. Control (stop, signal...) is
        charged once, on entering the junction, against every street that meets it; turns are still
        charged node by node. Elsewhere each node is its own junction."""
        road_nb, road_len = {n: set() for n in self.nx_}, {}
        for e in self.edges:
            if e["rank"] >= 1 and e["u"] != e["v"]:
                road_nb[e["u"]].add(e["v"])
                road_nb[e["v"]].add(e["u"])
                key = frozenset((e["u"], e["v"]))
                road_len[key] = min(road_len.get(key, math.inf), e["len"])
        J = self.road_junctions = {n for n, nb in road_nb.items() if len(nb) >= 3}
        parent = {n: n for n in self.nx_}

        def find(n):
            while parent[n] != n:
                parent[n] = parent[parent[n]]
                n = parent[n]
            return n

        for j in J:
            for nb in road_nb[j]:
                path, prev, cur = [j], j, nb
                dist = road_len[frozenset((j, nb))]
                while cur not in J and len(road_nb[cur]) == 2 and dist < JUNCTION_M:
                    path.append(cur)
                    prev, cur = cur, next(x for x in road_nb[cur] if x != prev)
                    dist += road_len[frozenset((prev, cur))]
                if cur in J and dist < JUNCTION_M:
                    for n in path:
                        parent[find(n)] = find(cur)
        self.junc = {n: find(n) for n in self.nx_}
        size = Counter(self.junc.values())
        for e in self.edges:
            e["internal"] = (e["rank"] >= 1 and self.junc[e["u"]] == self.junc[e["v"]] and size[self.junc[e["u"]]] > 1)
        self.members, self.ext = {}, {}
        for n, r in self.junc.items():
            self.members.setdefault(r, []).append(n)
        for i, e in enumerate(self.edges):
            if not e["internal"]:
                for n in (e["u"], e["v"]):
                    self.ext.setdefault(self.junc[n], set()).add(i)
        sizes = Counter(len(m) for m in self.members.values() if len(m) > 1)
        print("junctions of several nodes, by node count:", dict(sorted(sizes.items())))

    @staticmethod
    def bearing(coords, start, reach=15):
        """Compass bearing (deg) of the first or last ~15 m of an edge, in travel direction."""
        pts = coords if start else coords[::-1]
        a, acc = pts[0], 0.0
        b = pts[1]
        for p, q in zip(pts, pts[1:]):
            b = q
            acc += math.dist(p, q)
            if acc >= reach:
                break
        dx, dy = (b[0] - a[0], b[1] - a[1]) if start else (a[0] - b[0], a[1] - b[1])
        return math.degrees(math.atan2(dx, dy)) % 360

    def snap_controls(self, c):
        """Signals and all-way stops go to the nearest road junction within 30 m (signal points sit on
        approaches and crosswalks); failing that, to the nearest intersection node within 15 m (a
        mid-block path crossing with its own signal)."""
        tiers = []
        for nodes, radius in ((self.road_junctions, 30), ([n for n in self.nx_ if len(self.arms[n]) >= 3], 15)):
            nodes = list(nodes)
            tiers.append((nodes, np.array([self.nx_[n] for n in nodes]), radius))
        self.signal, self.allway = set(), set()
        for kind, target in (("signal", self.signal), ("all-way", self.allway)):
            for p in c[kind]:
                for nodes, P, radius in tiers:
                    dd = np.hypot(*(P - p).T)
                    j = int(dd.argmin())
                    if dd[j] <= radius:
                        target.add(self.junc[nodes[j]])
                        break
        self.mapped_stops = c["stop"]

    def control(self, i, j):
        """(delay label, seconds) list for arriving on edge i and leaving on edge j at their shared node."""
        ei, ej = self.edges[i], self.edges[j]
        v = ei["v"]
        if len(self.arms[v]) < 3:
            return []  # not an intersection: shape breaks, tag changes
        out = []
        turn = (ej["b0"] - ei["b1"] + 540) % 360 - 180  # + = clockwise = right
        is_u = abs(turn) > 150 or ej["v"] == ei["u"]
        if is_u:
            out.append(("u-turn", DELAY["u-turn"]))
        elif turn > 30:
            out.append(("turn right", DELAY["turn right"]))
        elif turn < -30:
            out.append(("turn left", DELAY["turn left"]))
        jn = self.junc[v]
        # Who has priority: the biggest other street at this junction, ignoring the street you're on
        # (same name, or the edges back to where you came from)
        others = [self.edges[k] for k in self.ext[jn]
                  if k != i and {self.edges[k]["u"], self.edges[k]["v"]} != {ei["u"], v}
                  and not (ei["name"] and self.edges[k]["name"] == ei["name"])]
        r_in = ei["rank"]
        r_o = max((e["rank"] for e in others), default=0)
        busiest = max(r_in, r_o, ej["rank"])
        left_busy = turn < -30 and not is_u and busiest >= 3 and jn not in self.signal
        if ei["internal"]:
            # Already inside the junction: control was charged on entering
            return out + ([("left across busy road", DELAY["left across busy road"])] if left_busy else [])
        if jn in self.signal:
            s = DELAY["signal (main road)"] if r_in >= r_o else DELAY["signal (side road)"]
            out.append(("signal", s / 2 if turn > 30 and not is_u else s))  # right on red
            return out
        if jn in self.allway:
            out.append(("all-way stop", DELAY["all-way stop"]))
        elif r_o > r_in:
            if r_o >= 2:
                out.append(("stop", DELAY["stop"] + GAP.get(r_o, 0)))
            else:
                out.append(("yield", DELAY["yield"]))
        elif r_o == r_in and r_in >= 1:
            out.append(("look", DELAY["look"]))
        if left_busy:  # through a median the left is one node or the other, never both
            out.append(("left across busy road", DELAY["left across busy road"]))
        return out

    def route(self, s, t, mult, delays=True):
        """Edge-based A* from node s to node t. mult: class -> multiplier. Returns edge ids."""
        E = self.edges
        tx, ty = self.nx_[t]
        h = lambda n: 0.999 * math.hypot(self.nx_[n][0] - tx, self.nx_[n][1] - ty)
        ecost = lambda i: E[i]["len"] * mult[rt.cost_key(E[i]["d"])]
        best, prev, heap = {}, {}, []
        for i in self.out[s]:
            c = ecost(i)
            best[i], prev[i] = c, -1
            heapq.heappush(heap, (c + h(E[i]["v"]), c, i))
        while heap:
            _, c, i = heapq.heappop(heap)
            if c > best[i]:
                continue
            if E[i]["v"] == t:
                path = []
                while i != -1:
                    path.append(i)
                    i = prev[i]
                return path[::-1], c
            for j in self.out[E[i]["v"]]:
                d = sum(x for _, x in self.control(i, j)) * V if delays else 0.0
                nc = c + d + ecost(j)
                if nc < best.get(j, math.inf):
                    best[j], prev[j] = nc, i
                    heapq.heappush(heap, (nc + h(E[j]["v"]), nc, j))
        return None, math.inf

    def nearest(self, lat, lon):
        p = xy(lon, lat)
        return min(self.nx_, key=lambda n: math.dist(self.nx_[n], p))

    def summarize(self, path):
        E = self.edges
        km = sum(E[i]["len"] for i in path) / 1000
        by = Counter()
        for i in path:
            by[E[i]["d"]["cls"]] += E[i]["len"]
        events, marks = Counter(), []
        for i, j in zip(path, path[1:]):
            for label, sec in self.control(i, j):
                events[label] += 1
                events["delay s"] += sec
                if label in ("stop", "all-way stop", "signal", "turn left", "turn right", "left across busy road", "u-turn"):
                    lon, lat = E[i]["coords"][-1][0] / MX, E[i]["coords"][-1][1] / MY
                    marks.append([round(lat, 6), round(lon, 6), label])
        minutes = (km * 1000 / V + events["delay s"]) / 60
        return km, by, events, minutes, marks

    def check_stop_rule(self):
        """For each mapped stop sign: what the rule charges on the approach it sits on. Crosswalk nodes split
        approaches ~10 m short of the junction, so a short straight continuation is followed once."""
        geoms = [LineString(e["coords"]) for e in self.edges]
        tree = STRtree(geoms)
        out = Counter()
        for p in self.mapped_stops:
            pt = Point(p)
            cand = [k for k in tree.query(pt.buffer(4)) if geoms[k].distance(pt) < 4]
            if not cand:
                out["not on the graph"] += 1
                continue
            i = min(cand, key=lambda k: math.dist(self.edges[k]["coords"][-1], p))  # the direction facing the sign
            if math.dist(self.edges[i]["coords"][-1], p) > 40:
                out["mid-block"] += 1
                continue
            labels = set()
            for _ in range(2):
                e = self.edges[i]
                nxt = [j for j in self.out[e["v"]] if self.edges[j]["v"] != e["u"]]
                labels = {lab for j in nxt for lab, _ in self.control(i, j)} & CONTROL
                straight = [j for j in nxt if self.edges[j]["len"] < 30 and self.edges[j]["name"] == e["name"]]
                if labels or not straight:
                    break
                i = straight[0]
            out[("full stop" if labels & {"stop", "all-way stop", "signal"} else
                 "yield" if "yield" in labels else "half stop (equal streets)" if "look" in labels else "nothing")] += 1
        return out


def main(work, out):
    work, out = Path(work), Path(out)
    g = rt.prepare(rt.load_graph(work, out))
    router = TimeRouter(g, raw_controls(work.parent / "osm" / "boulder-buffered.osm"))
    print(f"signalized intersections: {len(router.signal)}, all-way stops: {len(router.allway)}")
    print("what the rule charges where OSM maps a stop sign:", dict(router.check_stop_rule()))

    rows, routes = [], []
    def record(name, prof, model, path, extra=None):
        km, by, ev, minutes, marks = router.summarize(path)
        rows.append({"trip": name, "profile": prof, "model": model, "km": round(km, 2),
                     "min": round(minutes, 1), "turns": ev["turn left"] + ev["turn right"],
                     "lefts": ev["turn left"], "stops": ev["stop"] + ev["all-way stop"],
                     "signals": ev["signal"], "looks": ev["look"], "delay s": ev["delay s"],
                     **{f"% {c}": round(100 * by[c] / (km * 1000), 1) for c in rt.CLASSES}, **(extra or {})})
        segs = [{"cls": router.edges[i]["d"]["cls"], "name": router.edges[i]["name"],
                 "c": [[round(y / MY, 6), round(x / MX, 6)] for x, y in router.edges[i]["coords"]]} for i in path]
        routes.append({"trip": name, "profile": prof, "model": model, "segs": segs, "marks": marks})

    OLD = {"fastest": "direct", "lanes": "lanes", "protected": "paths"}  # the stop each one replaces
    for name, (a, b) in TRIPS.items():
        s, t = router.nearest(*a), router.nearest(*b)
        for stop in STOPS:
            # "length" = today's site router at the stop this one replaces; "time" = the new one
            record(name, stop, "length", router.route(s, t, rt.PROFILES[OLD[stop]], False)[0])
            record(name, stop, "time", site_route(router, s, t, stop))
    df = pd.DataFrame(rows)
    df.to_csv(out / "route-time-proto.csv", index=False)
    with pd.option_context("display.width", 250, "display.max_columns", 30, "display.max_rows", 500):
        print(df[["trip", "profile", "model", "km", "min", "turns", "lefts", "stops", "signals", "looks",
                  "% protected", "% painted", "% quiet street", "% busy street"]].to_string(index=False))
    data = {"rows": rows, "routes": routes, "trips": {k: v for k, v in TRIPS.items()},
            "profiles": STOPS, "delay": DELAY, "gap": GAP}
    (out / "route-time-proto.html").write_text(TEMPLATE.replace("__DATA__", json.dumps(data, separators=(",", ":"))))
    print("wrote", out / "route-time-proto.html")


TEMPLATE = r"""<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Route by time: prototype</title>
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css">
<script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script>
<style>
:root{--ink:#1d1d1f;--muted:#6b6b70;--line:#e3e3e6}
html,body{margin:0;height:100%;color:var(--ink);font:13px/1.45 system-ui,sans-serif;background:#fff}
#wrap{display:flex;height:100%}#panel{width:470px;flex:none;overflow-y:auto;border-right:1px solid var(--line);padding:14px 16px;box-sizing:border-box}#map{flex:1}
h1{font-size:16px;margin:0 0 4px}h2{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:14px 0 6px}
.sub{color:var(--muted);margin:0 0 8px}.btns{display:flex;flex-wrap:wrap;gap:4px}
.btns button{border:1px solid var(--line);background:#fafafa;border-radius:6px;padding:4px 8px;font:inherit;cursor:pointer}
.btns button.on{background:var(--ink);color:#fff;border-color:var(--ink)}
table{border-collapse:collapse;width:100%;font-size:12px}td,th{padding:3px 4px;border-bottom:1px solid var(--line);text-align:right}td:first-child,th:first-child{text-align:left}
tr.r{cursor:pointer}tr.r:hover{background:#f6f6f8}tr.sel{background:#eef3fb}
.key{display:flex;flex-wrap:wrap;gap:4px 12px}.key span{display:flex;align-items:center;gap:5px}.sw{width:16px;height:4px;border-radius:2px;display:inline-block}
</style></head><body><div id="wrap"><div id="panel">
<h1>Route by length vs. by time</h1>
<p class="sub">Solid, coloured by class: proposed stop, routed by time (stops, signals, turns). Dashed black: today's length-only router at the stop it replaces (fastest = Most Direct, lanes = Painted Lanes, protected = Protected Paths). Dots: red = stop, black = signal, small grey = turn (time route only).</p>
<h2>Rider preference</h2><div class="btns" id="pbtns"></div>
<h2>Show</h2><div class="btns" id="mbtns"></div>
<div class="key" id="key" style="margin-top:10px"></div>
<h2>Trips</h2>
<table><thead><tr><th>Trip</th><th>km</th><th>min</th><th>turns</th><th>stops</th><th>sig</th><th>prot</th><th>paint</th><th>quiet</th></tr></thead><tbody id="rows"></tbody></table>
<h2>Delays (s)</h2><p class="sub" id="delays"></p>
</div><div id="map"></div></div>
<script>
const D = __DATA__;
const COL = {'protected':'#2f6fb3','shared path/sidewalk':'#7fb2e0','painted':'#e9a23b','quiet street':'#8a8f98','busy street':'#d62728','path/sidewalk (untagged)':'#9b59b6','dismount':'#b07aa1'};
const map = L.map('map', {preferCanvas: true}).setView([40.015, -105.258], 13);
L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
  {attribution: 'Tiles &copy; Esri | Data &copy; OpenStreetMap contributors', maxZoom: 19, maxNativeZoom: 16}).addTo(map);
document.getElementById('key').innerHTML = Object.entries(COL).map(([c, v]) => `<span><i class="sw" style="background:${v}"></i>${c}</span>`).join('');
document.getElementById('delays').textContent = Object.entries(D.delay).map(([k, v]) => `${k} ${v}`).join(' · ') + ' · gap wait by rank crossed ' + JSON.stringify(D.gap);
let profile = 'lanes', show = 'both', sel = Object.keys(D.trips)[0], layer = null;
const btns = (id, vals, get, set) => { const el = document.getElementById(id); for (const v of vals) { const b = document.createElement('button'); b.textContent = v; b.dataset.v = v; b.onclick = () => { set(v); draw(); }; el.appendChild(b); } return () => { for (const b of el.children) b.classList.toggle('on', b.dataset.v === get()); }; };
const pOn = btns('pbtns', D.profiles, () => profile, v => profile = v);
const mOn = btns('mbtns', ['both', 'time', 'length'], () => show, v => show = v);
function draw() {
  pOn(); mOn();
  if (layer) map.removeLayer(layer);
  layer = L.featureGroup().addTo(map);
  const get = m => D.routes.find(r => r.trip === sel && r.profile === profile && r.model === m);
  if (show !== 'time') for (const s of get('length').segs) L.polyline(s.c, {color: '#111', weight: show === 'both' ? 2 : 5, dashArray: show === 'both' ? '5 5' : null, opacity: show === 'both' ? .8 : .85, color: show === 'both' ? '#111' : COL[s.cls]}).bindTooltip(`length: ${s.name || '(unnamed)'} · ${s.cls}`, {sticky: true}).addTo(layer);
  if (show !== 'length') {
    for (const s of get('time').segs) L.polyline(s.c, {color: COL[s.cls], weight: 5, opacity: .85}).bindTooltip(`time: ${s.name || '(unnamed)'} · ${s.cls}`, {sticky: true}).addTo(layer);
    for (const [lat, lon, lab] of get('time').marks) {
      const big = lab === 'stop' || lab === 'all-way stop' || lab === 'signal' || lab === 'left across busy road';
      L.circleMarker([lat, lon], {radius: big ? 5 : 3, weight: 1, color: '#fff', fillOpacity: 1, fillColor: lab === 'signal' ? '#111' : big ? '#d62728' : '#999'}).bindTooltip(lab).addTo(layer);
    }
  }
  const [a, b] = D.trips[sel];
  L.circleMarker(a, {radius: 8, color: '#fff', weight: 2, fillColor: '#3a7d3a', fillOpacity: 1}).bindTooltip('A').addTo(layer);
  L.circleMarker(b, {radius: 8, color: '#fff', weight: 2, fillColor: '#111', fillOpacity: 1}).bindTooltip('B').addTo(layer);
  map.fitBounds(layer.getBounds(), {padding: [40, 40]});
  document.getElementById('rows').innerHTML = Object.keys(D.trips).map(t => {
    const r = m => D.rows.find(x => x.trip === t && x.profile === profile && x.model === m);
    const line = (x, lab) => `<td>${lab}</td><td>${x.km.toFixed(1)}</td><td>${x.min.toFixed(0)}</td><td>${x.turns}</td><td>${x.stops}</td><td>${x.signals}</td><td>${Math.round(x['% protected'])}</td><td>${Math.round(x['% painted'])}</td><td>${Math.round(x['% quiet street'])}</td>`;
    return `<tr class="r ${sel === t ? 'sel' : ''}" data-t="${t}"><td colspan="9"><b>${t}</b></td></tr>` +
      `<tr class="r ${sel === t ? 'sel' : ''}" data-t="${t}">${line(r('length'), '&nbsp; length')}</tr><tr class="r ${sel === t ? 'sel' : ''}" data-t="${t}">${line(r('time'), '&nbsp; time')}</tr>`;
  }).join('');
  for (const tr of document.querySelectorAll('tr.r')) tr.onclick = () => { sel = tr.dataset.t; draw(); };
}
draw();
</script></body></html>"""

if __name__ == "__main__":
    main(*sys.argv[1:3])
