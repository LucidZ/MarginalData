"""FixBikeNet's stages before its picks, for the page's "how it works": where protected paths meet streets, the
candidate gaps between them, the rides it simulates to rank them, and how many of those rides use each street.

FixBikeNet picks 300 random spots and takes the shortest ride from each to every intersection within 2.5 km (a meter
without protection counts as 1.5). A gap's score is the average number of rides along it, weighted by length. This
reruns the tool's own steps, checks the scores of all 50 picks against the saved run, and keeps

    contacts  where a protected path meets a street, [lng, lat]
    streets   the streets under every candidate gap as [rides, lines], one entry per band of ride counts
    n         how many candidate gaps there are
    spots     the 300 random spots, the one nearest the middle of town first
    rides     a sample of the rides themselves, chosen at random, as [x, y, dx, dy, ...] in 1e-5 degrees:
              `lead` of them from the first spot, then PER_SPOT from each of the others
    total     how many rides there are in all
    picks     rides on each of the 50 picks (the average along it), in rank order
    example   rank of the pick the page shows first, as one gap drawn on its own

    python -I scripts/boulder_bikenet/fix_rides.py <repo_root>      (py3.12 env with fixbikenet 0.10.1)

Replaces fix_stages in the site's network.json in place (export_site_data.py calls fix_stages too, so a full
export keeps it). Takes a few minutes, nearly all of it FixBikeNet's ride simulation.
"""

import json
import sys
from pathlib import Path

RESULT = "results/boulder-fixbikenet-gaps.gpkg"
LEAD, PER_SPOT = 24, 2  # sample rides kept from the first spot, and from each of the others
MIDDLE = (-105.262, 40.0165)
BANDS = 24
EXAMPLE = 23  # Folsom Street: in the middle of town, half a mile and nearly straight


def fix_stages(work, version="authors"):
    import geopandas as gpd
    import networkx as nx
    import numpy as np
    import osmnx as ox
    import pandas as pd
    from fixbikenet import constants as fc, settings as fs, utils as fu
    from shapely.geometry import LineString
    from shapely.ops import linemerge

    # As fixbikenet.fixbikenet() does it, step by step
    fs.import_path, fs.silent = str(work / "data") + "/", True
    np.random.seed(fs.random_seed)
    fu._validate_settings()
    g = fu.import_network(f"networks/{version.split('_')[0]}/fix_streets.gpkg")
    g = ox.simplify_graph(g, edge_attrs_differ=["cycleway", "highway", "cycleway:right", "cycleway:left", "cycleway:both"])
    g = ox.distance.add_edge_lengths(g)
    g = fu.assign_pbi_to_edges(g)
    g.remove_edges_from(fu.find_edges_to_drop(g))
    G = fu.weigh_edges(nx.Graph(g))
    nodes = fu.graph_nodes_to_gdf(G)
    fu._resolve_crs_calculations(nodes)
    nodes = nodes.to_crs(fc._CRS_CALCULATIONS)
    contacts = fu.find_contact_nodes(G)
    ends, paths = fu.find_actual_gaps(G, fu.find_potential_gaps(contacts, nodes, 800), 20)
    before = np.random.get_state()
    ebc = fu.compute_local_betweenness_centrality(G, nodes)
    np.random.set_state(before)
    spots = np.random.choice(list(G.nodes), size=fc._BETWEENNESS_RANDOM_NODES)  # the same draw
    fc._CRS_CALCULATIONS = "auto"  # _resolve_crs_calculations set it; leave the module as found
    # networkx halves the counts on an undirected graph
    rides = {tuple(sorted(e)): 2 * n for e, n in ebc.items()}

    # The same picks and scores as the saved run
    for a, b in (("distance", "length"), ("distance_weighted", "length")):
        nx.set_edge_attributes(G, nx.get_edge_attributes(G, b), a)
    df = pd.DataFrame({"gap": ends, "benefit": fu.rank_gaps_by_b(paths, G, ebc), "nodelist": paths})
    df = df.sort_values(by="benefit", ascending=False).reset_index(drop=True).iloc[:50 * fc._CLUSTER_GAPS_PER_FINAL_GAP]
    picks = fu.gap_declustering(df, G, ebc, contacts, 20).nlargest(50, "benefit").reset_index(drop=True)
    saved = gpd.read_file(work / version / RESULT, layer="Identified gaps").sort_values("ordering")
    assert np.allclose(picks.benefit, saved.benefit), "scores differ from the saved run"
    assert [p[0] for p in picks.path] == list(saved.source.astype("int64")), "picks differ from the saved run"
    ex = picks.path[EXAMPLE - 1]
    assert tuple(sorted((ex[0], ex[-1]))) in {tuple(sorted(e)) for e in ends}, "the example isn't a candidate gap itself"

    def xy(n):
        return (G.nodes[n]["x"], G.nodes[n]["y"])

    def along(path):
        """The path's line, each street drawn the way it's ridden."""
        out = [xy(path[0])]
        for u, v in zip(path, path[1:]):
            geom = G.edges[u, v].get("geometry")
            c = list(geom.coords) if geom is not None else [xy(u), xy(v)]
            if (c[0][0] - out[-1][0]) ** 2 + (c[0][1] - out[-1][1]) ** 2 > (c[-1][0] - out[-1][0]) ** 2 + (c[-1][1] - out[-1][1]) ** 2:
                c.reverse()
            out += c[1:]
        return LineString(out)

    # Streets under the candidates, by how many rides use them
    street = {tuple(sorted(e)) for p in paths for e in zip(p, p[1:])}
    top = max(rides[e] for e in street)
    bands = {}
    for e in street:
        bands.setdefault(min(BANDS - 1, int(BANDS * rides[e] / top)), []).append(e)
    streets = []
    for _, es in sorted(bands.items()):
        merged = linemerge([along(e) for e in es])
        lines = [[[round(x, 5), round(y, 5)] for x, y in p.simplify(1.5e-5).coords] for p in getattr(merged, "geoms", [merged])]
        streets.append([round(sum(rides[e] for e in es) / len(es)), lines])

    # Every ride from a spot, and a few of them to draw
    pick = np.random.default_rng(1)
    total, sample = 0, []
    spots = sorted(spots, key=lambda n: n != min(spots, key=lambda m: (0.77 * (xy(m)[0] - MIDDLE[0])) ** 2 + (xy(m)[1] - MIDDLE[1]) ** 2))
    for i, s in enumerate(spots):
        near = nodes.iloc[nodes.sindex.query(nodes.loc[s, "geometry"].buffer(fs.radius), predicate="intersects")].index
        cost, route = nx.single_source_dijkstra(G, s, weight="weight")
        there = [n for n in near if n in route and n != s]
        total += len(there)
        for n in pick.choice(there, size=LEAD if i == 0 else PER_SPOT, replace=False):
            c = [(round(x * 1e5), round(y * 1e5)) for x, y in along(route[n]).simplify(5e-5).coords]
            sample.append([*c[0], *(d for a, b in zip(c, c[1:]) for d in (b[0] - a[0], b[1] - a[1]))])
    # Each ride leaves its spot by one street, so the counts there add up to the rides (all but 0.3%: networkx
    # loses a few where two routes tie)
    s = spots[0]
    alone = nx.edge_betweenness_centrality_subset(G, sources=[s], targets=list(route), normalized=False, weight="weight")
    leaving = sum(2 * n for e, n in alone.items() if s in e)
    reach = len(nx.node_connected_component(G, s) & set(route)) - 1
    assert abs(leaving - reach) < 0.01 * reach, f"ride counts are off: {leaving} leave, {reach} places reached"

    print(f"{len(contacts)} contact points, {len(paths)} candidate gaps on {len(street)} streets, {total} rides, "
          f"at most {round(top)} on one; all 50 picks match the saved run")
    return {
        "contacts": [[round(c, 5) for c in xy(n)] for n in sorted(contacts)],
        "streets": streets,
        "n": len(paths),
        "spots": [[round(c, 5) for c in xy(n)] for n in spots],
        "rides": [[int(x) for x in r] for r in sample],
        "lead": LEAD,
        "total": total,
        "picks": [round(2 * b) for b in picks.benefit],
        "example": EXAMPLE,
    }


def main(root):
    site = root / "public" / "data" / "boulder-bikenet" / "network.json"
    out = json.loads(site.read_text())
    old = out["fix_stages"]
    out["fix_stages"] = fix_stages(root / "data" / "boulder_bikenet")
    assert out["fix_stages"]["n"] == old["n"] and len(out["fix_stages"]["contacts"]) == len(old["contacts"])
    site.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    print({k: len(json.dumps(v, separators=(",", ":"))) for k, v in out["fix_stages"].items()}, "bytes")


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
