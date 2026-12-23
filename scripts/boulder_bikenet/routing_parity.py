"""Expected routes for tests/bikenet-routing-parity.mjs: the site's router (routing.ts) must match
route_time.py on the graph it ships. Routes random pairs of road junctions (seeded) under each rider
preference stop on export_site_data's graph and writes length, minutes and cost per route (the
A* cost; for the budget stop, the cost at its strong multipliers).

Usage:
    python -I routing_parity.py <work_dir> <out_json>
<work_dir> = data/boulder_bikenet; <out_json> = tests/bikenet-routing-parity.json
"""

import json
import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import export_site_data as ex  # noqa: E402
import route_time as tm  # noqa: E402


def main(work, out, n=40):
    work = Path(work)
    g, D, _ = ex.graph(work)
    router = tm.TimeRouter(g, tm.raw_controls(work.parent / "osm" / "boulder-buffered.osm"))
    idx = {v: i for i, v in enumerate(g.nodes)}
    rng = random.Random(11)
    J = sorted(router.road_junctions, key=lambda v: idx[v])
    pairs = []
    while len(pairs) < n:
        a, b = rng.choice(J), rng.choice(J)
        if 1000 <= math.dist(router.nx_[a], router.nx_[b]) <= 6000:
            pairs.append((a, b))
    rows = []
    for a, b in pairs:
        for stop in tm.STOPS:
            if stop == tm.BUDGET["stop"]:
                path = tm.site_route(router, a, b, stop)
                strong = tm.SITE_PROFILES[tm.BUDGET["strong"]]
                cost = sum(router.edges[i]["len"] * strong[tm.rt.cost_key(router.edges[i]["d"])] for i in path)
            else:
                path, cost = router.route(a, b, tm.SITE_PROFILES[stop], True)
            km, by, ev, minutes, _ = router.summarize(path)
            rows.append({"a": idx[a], "b": idx[b], "stop": stop, "m": round(km * 1000, 1), "min": round(minutes, 3),
                         "cost": round(cost, 1)})
    Path(out).write_text(json.dumps({"graph_osm_source": D["osm_source"], "routes": rows}, indent=0))
    print("wrote", out, len(rows), "routes")


if __name__ == "__main__":
    main(*sys.argv[1:3])
