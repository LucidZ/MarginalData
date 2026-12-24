"""Trips per link of GrowBikeNet's mesh: the number it ranks links by, for the page's "how it works".

GrowBikeNet links its seed points into a mesh, takes the shortest trip between every pair of points and
counts how many use each link (edge betweenness); the links with the most trips get built first. Its output
keeps that score only for the links it builds. This reruns the tool up to the ranking to get every link,
including the ones it drops because they add no new path, and checks the kept ones against the saved run.
It also keeps each link's length along the streets, which is what "shortest" goes by: the page's step 2 replays
the trips with it, and straight-line lengths would send them down the wrong links.

    python -I scripts/boulder_bikenet/mesh_trips.py <repo_root>      (py3.12 env with growbikenet 0.17.1)

Run it from a directory holding the authors run's ./cache (data/boulder_bikenet/authors) to reuse its OSM
download. Writes data/boulder_bikenet/authors/mesh_trips.json and adds the counts to the site's
network.json in place (export_site_data.py calls add_trips too, so a full export keeps them).
"""

import json
import sqlite3
import sys
from pathlib import Path

RESULT = "authors/results/boulder-growbikenet-betweenness-grid_square-from_bikenw.gpkg"


def pair(a, b):
    return tuple(sorted((int(a), int(b))))


def add_trips(out, work, version="authors"):
    """Put the counts and lengths into the site data: `trips` and `mesh_m` (meters along the streets) on each Grow
    link, a third and fourth item on each mesh_covered pair."""
    D = json.loads((Path(work) / "authors" / "mesh_trips.json").read_text())
    trips = {pair(a, b): n for a, b, n, _ in D["links"]}
    meters = {pair(a, b): m for a, b, _, m in D["links"]}
    for p in out["tools"][version]["grow_existing"]["features"]:
        k = pair(*p["key"].split("-"))
        p["trips"], p["mesh_m"] = round(trips[k]), meters[k]
    out["mesh_covered"] = [[c[0], c[1], round(trips[pair(c[0], c[1])]), meters[pair(c[0], c[1])]] for c in out["mesh_covered"]]
    out["mesh_trips"] = D["trips"]


def main(root):
    import networkx as nx
    import osmnx as ox

    # Same tag workaround and settings as run_bikenetkit.py's "authors" run
    for tag in ["highway", "cycleway", "bicycle", "cycleway:right", "cycleway:left", "cycleway:both",
                "cyclestreet", "bicycle_road", "access", "area", "service", "motor_vehicle", "motorcar"]:
        if tag not in ox.settings.useful_tags_way:
            ox.settings.useful_tags_way.append(tag)
    import growbikenet as gbn

    work = root / "data" / "boulder_bikenet"
    module = sys.modules["growbikenet.growbikenet"]  # the package exports a function of the same name
    gbn.settings.import_path = f"{work}/data/"
    found = {}

    class Ranked(Exception):
        pass

    def rank(ordering, B, weight):
        found["n"] = B.number_of_nodes()
        found["links"] = nx.edge_betweenness_centrality(B, weight=weight, normalized=False)
        found["meters"] = {pair(a, b): m for a, b, m in B.edges(data=weight)}
        raise Ranked

    module._gbn_compute_edge_metrics = rank
    try:
        module.growbikenet("Boulder, Colorado, USA", city_id="boulder", existing_network_spacing="auto",
                           import_files={"bike_network": "networks/authors/bike_network.gpkg"}, export_data=False)
    except Ranked:
        pass
    n = found["n"]
    links = {pair(a, b): c for (a, b), c in found["links"].items()}

    db = sqlite3.connect(f"file:{work / RESULT}?mode=ro", uri=True)
    saved = db.execute('select source, target, betweenness from "Grown bike network"').fetchall()
    for a, b, score in saved:
        assert abs(links[pair(a, b)] - score * n * (n - 1) / 2) < 1e-6, "differs from the saved run"
    print(f"{n} points, {n * (n - 1) // 2} trips, {len(links)} links ({len(saved)} built), all match the saved run")

    D = {"points": n, "trips": n * (n - 1) // 2, "links": [[str(a), str(b), round(c, 2), round(found["meters"][a, b], 1)] for (a, b), c in sorted(links.items())]}
    (work / "authors" / "mesh_trips.json").write_text(json.dumps(D))
    site = root / "public" / "data" / "boulder-bikenet" / "network.json"
    out = json.loads(site.read_text())
    add_trips(out, work)
    site.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
