"""Export the BoulderBikeNet site page's data (src/2026/BoulderBikeNet) to public/data/boulder-bikenet/:

    network.json  map layers + BikeNetKit results for all versions. Tool geometries are stored once
                  in a shared table (the versions mostly re-rank the same links) and features point
                  at them by index; coordinates rounded to 1e-5 deg (~1 m).
    graph.json    bike routing graph for "Your route", same packing as build_commute_proto.py, with
                  edge shapes simplified. Loaded only when the reader opens route mode.
    places.json   addresses + named places inside the routing graph's area, from the same local
                  Geofabrik extract, for the in-page From/To search (no geocoding service).

Usage:
    python -I export_site_data.py <work_dir> <out_dir>

Same inputs as build_preview_map.py (work_dir = data/boulder_bikenet) plus the routing graph cache
route_test.py builds in <work_dir>/routing/. Classes come from OpenStreetMap only (2026-11-22: the
City of Boulder inventory is no longer mixed in; fixes go to OSM). The painted-lane map layer comes
from the same graph classes.
"""

import gzip
import json
import sys
from pathlib import Path

import geopandas as gpd
import numpy as np
import osmnx as ox
from shapely.geometry import LineString, Point, shape
from shapely.ops import linemerge

sys.path.insert(0, str(Path(__file__).parent))
import build_commute_proto as proto  # noqa: E402
import build_preview_map as bpm  # noqa: E402
import route_test as rt  # noqa: E402

# Advanced choices on the page: what counts as protected x data fed to the tools (run_bikenetkit.py)
VERSIONS = {"bike": "Bike facilities only, no data", "bike_crashes": "Bike facilities only, crashes",
            "shared": "+ shared sidewalks, no data", "shared_crashes": "+ shared sidewalks, crashes"}
DEFAULT = "bike"
NOTES = {
    "bike": "Protected = bike paths, multi-use paths and protected bike lanes, as mapped in OpenStreetMap. "
            "Painted lanes and sidewalks don't count.",
    "bike_crashes": "Same network; bike crashes (Boulder PD, 2018–24) reweight Grow ordering and Fix gap ranking. "
                    "Link unchanged.",
    "shared": "Sidewalks and walking paths that OpenStreetMap marks as open to bikes also count "
              "as protected, so streets with one look covered. Fix isn't run: with most streets covered, its "
              "gaps mean little.",
    "shared_crashes": "Sidewalks count as protected, and bike crashes reweight Grow. Link unchanged; Fix not run.",
}


def tool_source(run, tool):
    """Run directory holding a run's results for one tool. Grow from scratch ignores the existing
    network (old v1 / v2 runs); Link ignores crashes; Fix isn't run with shared sidewalks (None)."""
    crashes = run.endswith("_crashes")
    if tool == "fix" and run.startswith("shared"):
        return None
    if tool == "grow":
        return "v2" if crashes else "v1"
    if tool == "link":
        return run.split("_")[0]
    return run


def edges_layer(path):
    return gpd.read_file(path, layer="edges")


def grow_seeds(work, version=DEFAULT):
    """Extend's seed points (the square grid plus points along today's paths), keyed by OSM node id,
    for the tour's mesh drawing. Grow feature keys are "<seed>-<seed>", so each one is a mesh edge."""
    path = bpm.find(work / tool_source(version, "grow_existing") / "results", bpm.FILES["grow_existing"][0])
    pts = gpd.read_file(path, layer="Seed points").to_crs(4326)
    return {str(int(r.osmid)): rounded([r.geometry.x, r.geometry.y]) for r in pts.itertuples()}


def mesh_covered(work, version=DEFAULT):
    """Extend's mesh edges missing from its output: GrowBikeNet triangulates the seed points (scipy Delaunay
    in UTM, as growbikenet.utils._create_delaunay_edges) and later drops every link whose route adds no new
    path (_remove_edge_overlaps): it runs on today's paths or on links built before it. Seed-id pairs."""
    from scipy.spatial import Delaunay

    path = bpm.find(work / tool_source(version, "grow_existing") / "results", bpm.FILES["grow_existing"][0])
    pts = gpd.read_file(path, layer="Seed points")
    pts = pts.to_crs(pts.estimate_utm_crs())
    ids = [int(x) for x in pts.osmid]
    mesh = set()
    for t in Delaunay([[g.x, g.y] for g in pts.geometry]).simplices:
        for i in range(3):
            a, b = ids[t[i]], ids[t[(i + 1) % 3]]
            mesh.add((min(a, b), max(a, b)))
    grown = gpd.read_file(path, layer="Grown bike network")
    kept = {(min(int(a), int(b)), max(int(a), int(b))) for a, b in zip(grown.source, grown.target)}
    assert kept <= mesh, "grown links outside the triangulation"
    return [[str(a), str(b)] for a, b in sorted(mesh - kept)]


def fix_stages(work, version=DEFAULT, simplify_deg=1.5e-5):
    """Close the gaps' first two stages, for the tour's Fix step: the contact points (where a protected
    path meets a street) and the candidate gaps (shortest street route between two contact points under
    800 m apart, none of it protected, >= 20 m), merged into lines. Reruns FixBikeNet's own steps
    (fixbikenet.py up to find_actual_gaps, all deterministic) on the network it was given; ranking and
    declustering then keep 50 of them. Needs the fixbikenet package."""
    import networkx as nx
    from fixbikenet import constants as fc, settings as fs, utils as fu

    assert not version.startswith("shared"), "Fix isn't run with shared sidewalks"
    fs.import_path, fs.silent = str(work / "data") + "/", True
    fu._validate_settings()
    g = fu.import_network(f"networks/{version.split('_')[0]}/fix_streets.gpkg")
    g = ox.simplify_graph(g, edge_attrs_differ=["cycleway", "highway", "cycleway:right", "cycleway:left", "cycleway:both"])
    g = ox.distance.add_edge_lengths(g)
    g = fu.assign_pbi_to_edges(g)
    g.remove_edges_from(fu.find_edges_to_drop(g))
    G = fu.weigh_edges(nx.Graph(g))
    nodes = fu.graph_nodes_to_gdf(G)
    fu._resolve_crs_calculations(nodes)
    contacts = fu.find_contact_nodes(G)
    _, paths = fu.find_actual_gaps(G, fu.find_potential_gaps(contacts, nodes.to_crs(fc._CRS_CALCULATIONS), 800), 20)
    fc._CRS_CALCULATIONS = "auto"  # _resolve_crs_calculations set it; leave the module as found
    edges = {tuple(sorted(e)) for p in paths for e in zip(p, p[1:])}
    lines = []
    for u, v in edges:
        d = G.edges[u, v]
        lines.append(d.get("geometry") or LineString([(G.nodes[u]["x"], G.nodes[u]["y"]), (G.nodes[v]["x"], G.nodes[v]["y"])]))
    merged = linemerge(lines)
    parts = list(getattr(merged, "geoms", [merged]))

    # Every gap FixBikeNet kept starts and ends on a contact point and runs on candidate streets
    out = bpm.find(work / tool_source(version, "fix") / "results", bpm.FILES["fix"][0])
    gaps = gpd.read_file(out, layer="Identified gaps")
    assert set(gaps.source.astype("int64")) | set(gaps.target.astype("int64")) <= set(contacts), "gap end not a contact point"
    utm = gaps.estimate_utm_crs()
    cand = gpd.GeoSeries(parts, crs=4326).to_crs(utm).union_all().buffer(1)
    assert gaps.to_crs(utm).geometry.within(cand).all(), "kept gap outside the candidates"
    print(f"fix stages: {len(contacts)} contact points, {len(paths)} candidate gaps, {len(edges)} street edges")
    return {
        "contacts": [rounded([G.nodes[n]["x"], G.nodes[n]["y"]]) for n in sorted(contacts)],
        "candidates": [rounded([list(c) for c in p.simplify(simplify_deg).coords]) for p in parts],
        "n": len(paths),
    }


def link_steps(work, bike, version=DEFAULT):
    """Connect's merge order, for the tour's Link step: for each edge of the protected network it was
    given (bike_network.gpkg rows), the link after which it is part of the biggest piece (0 = already
    is, None = never joined). LinkBikeNet writes this as `lcc_step` on its "Existing bike network" layer.
    Also the share of path length in the biggest piece before any link, and the number of pieces."""
    import networkx as nx

    path = bpm.find(work / tool_source(version, "link") / "results", bpm.FILES["link"][0])
    step = {(min(u, v), max(u, v)): int(s) for u, v, s in gpd.read_file(path, layer="Existing bike network")[["u", "v", "lcc_step"]].itertuples(index=False)}
    steps = [step.get((min(u, v), max(u, v))) for u, v in zip(bike["u"], bike["v"])]
    assert all(s is not None for s in steps), "protected edge missing from Link's output"
    links = gpd.read_file(path, layer="Identified links")
    pieces = nx.number_connected_components(nx.Graph(list(zip(bike["u"], bike["v"]))))
    return steps, {"share": round(100 * float(links.loc[links.ordering == 0, "lcc_share"].iloc[0]), 1), "pieces": pieces}


def rounded(c, nd=5):
    return round(c, nd) if isinstance(c, float) else [rounded(x, nd) for x in c]


def compact(fc):
    """GeoJSON FeatureCollection with coordinates rounded to ~1 m."""
    for f in fc["features"]:
        f["geometry"]["coordinates"] = rounded(f["geometry"]["coordinates"])
    return fc


def dump(obj, path):
    s = json.dumps(obj, separators=(",", ":"))
    Path(path).write_text(s)
    gz = len(gzip.compress(s.encode(), 9))
    print(f"wrote {path}: {len(s) / 1e6:.2f} MB raw, {gz / 1e6:.2f} MB gzip")


def painted_lanes(g, boundary):
    """Streets inside the city with a painted lane every way you can ride them (the lesser of the
    directions, as on the route context map), from the routing graph's classes."""
    by_street = {}
    for u, v, d in g.edges(data=True):
        by_street.setdefault((min(u, v), max(u, v), round(d["length"], 1)), []).append((u, v, d))
    rows = []
    for edges in by_street.values():
        if all(d["cls"] == "painted" for _, _, d in edges):
            u, v, d = edges[0]
            geom = d.get("geometry") or LineString([(g.nodes[u]["x"], g.nodes[u]["y"]), (g.nodes[v]["x"], g.nodes[v]["y"])])
            rows.append({"name": rt.first(d.get("name")) or "", "geometry": geom})
    lanes = gpd.GeoDataFrame(rows, crs=4326)
    return lanes[lanes.intersects(boundary)]


def network(work, g):
    differs = {v: [t for t in bpm.FILES if tool_source(v, t) != tool_source(DEFAULT, t)] for v in VERSIONS}
    out = {"versions": VERSIONS, "default": DEFAULT, "notes": NOTES, "differs": differs, "tools": {}, "geoms": []}

    fix_v1 = bpm.find(work / "v1" / "results", bpm.FILES["fix"][0])
    boundary = gpd.read_file(fix_v1, layer="City boundary").to_crs(4326).union_all()
    out["painted"] = compact(bpm.to_geojson(painted_lanes(g, boundary), ["name"]))
    nets = work / "data" / "networks"  # build_tool_networks.py: what the tools were told is protected
    bike, shared = edges_layer(nets / "bike" / "bike_network.gpkg"), edges_layer(nets / "shared" / "bike_network.gpkg")
    # s: the Connect link after which this edge is in the biggest piece (tour's Link step)
    steps, out["link_base"] = link_steps(work, bike)
    out["protected"] = compact(bpm.to_geojson(bike.assign(s=steps), ["s"]))
    in_bike = set(zip(bike["u"], bike["v"], bike["key"]))
    extra = shared[[e not in in_bike for e in zip(shared["u"], shared["v"], shared["key"])]]
    out["protected_shared"] = compact(bpm.to_geojson(extra, []))  # added on top in the "shared" runs
    # Protected length today (m) behind each baseline, for the build-order slider's context
    out["protected_m"] = {b: round(n.to_crs(26913).length.sum()) for b, n in (("bike", bike), ("shared", shared))}
    out["boundary"] = compact(bpm.to_geojson(gpd.read_file(fix_v1, layer="City boundary"), [], 5))
    streets = gpd.read_file(fix_v1, layer="Existing street network")

    # Shared geometry table: identical lines across versions/tools are stored once
    geom_id = {}
    for v in VERSIONS:
        out["tools"][v] = {}
        for tool, (pattern, layer) in bpm.FILES.items():
            src = tool_source(v, tool)
            if src is None:
                continue
            path = bpm.find(work / src / "results", pattern)
            if path is None:
                print(f"warning: no {tool} results in {src}")
                continue
            t = gpd.read_file(path, layer=layer)
            if tool == "link":  # as bpm.tool_layer, plus street names for the panel's list
                t = t[t["link_length"] > 0].copy()
                t["share_after"] = (t["lcc_share"] * 100).round(1)
                t["streets"] = bpm.street_names(t, streets)
                fc = bpm.to_geojson(t, ["ordering", "link_length", "share_after", "streets"], 0)
            else:
                fc = bpm.tool_layer(t, tool, streets)
            feats = []
            for f in fc["features"]:
                geom = {"type": f["geometry"]["type"], "coordinates": rounded(f["geometry"]["coordinates"])}
                k = json.dumps(geom, separators=(",", ":"))
                if k not in geom_id:
                    geom_id[k] = len(out["geoms"])
                    out["geoms"].append(geom)
                feats.append({**f["properties"], "g": geom_id[k]})
            out["tools"][v][tool] = {"src": src, "features": feats}
    print(f"tool geometries: {len(geom_id)} unique")

    crashes = gpd.read_file(work / "data" / "crashes_bike.gpkg")
    crashes["severity"] = crashes["Severity"].fillna("").replace(
        {"NOPN-INCAPACITATING INJURY": "Non-incapacitating injury", "POSSIBLY INJURY": "Possible injury"}
    ).str.capitalize()
    crashes["year"] = crashes["ReportedYear"].fillna(0).astype(int)
    out["crashes"] = compact(json.loads(crashes[["year", "severity", "geometry"]].to_json(drop_id=True)))
    out["seeds"] = grow_seeds(work)
    out["mesh_covered"] = mesh_covered(work)
    out["fix_stages"] = fix_stages(work)
    return out


def graph(work, simplify_deg=1.5e-5):
    g = rt.prepare(rt.load_graph(work, work / "routing"))
    for _, _, d in g.edges(data=True):  # ~1.5 m tolerance; endpoints are kept, so topology is unchanged
        if "geometry" in d:
            d["geometry"] = d["geometry"].simplify(simplify_deg)
    index = {}
    D = proto.export(g, index)
    D.update(classes=rt.CLASSES, profiles=rt.PROFILES, osm_source=g.graph.get("osm_source", ""))
    return g, D, index


def plan_edges(geoms, g, index, buffer_m=8, inside=0.7):
    """Routing-graph edges under each recommendation line (network.json `geoms`, same order), for
    route mode's "with the plan built". The tools re-index the street network, so their node ids
    don't match ours; match by geometry instead: an edge counts when >= 70% of it lies within 8 m
    of the line. Where a side path runs next to the street, both are taken (either becomes the
    protected way through)."""
    E = ox.graph_to_gdfs(g, nodes=False)[["geometry"]].to_crs(26913)
    packed = np.array([index[e] for e in E.index])
    lines = gpd.GeoSeries([shape(x) for x in geoms], crs=4326).to_crs(26913)
    out, missed = [], 0
    for line in lines:
        zone = line.buffer(buffer_m)
        near = E.iloc[E.sindex.query(zone, predicate="intersects")]
        frac = near.geometry.intersection(zone).length / near.geometry.length.clip(lower=0.1)
        hit = sorted({int(i) for i in packed[E.index.get_indexer(near.index[frac.values >= inside])]})
        missed += not hit
        out.append(hit)
    print(f"plan edges: {len(out)} lines, {sum(map(len, out))} edge refs, {missed} lines with no edge")
    return out


AGREE_TOOLS = ["grow_existing", "fix", "link"]  # from scratch ignores today's network, so it's left out


def agreement(net, D, g, index, min_m=50):
    """"Where the methods agree": street-graph edges picked by at least two of Extend / Fix / Link
    (full outputs, no slider budget), joined into connected stretches. Added to each version as an
    extra tool, "agree", so the page lists, maps and plans it like the others. Stretches where every
    method agrees come first (n = 3, or 2 for the shared versions, which have no Fix run), then the
    stretches with two. Geometries go in the shared table, with their edges appended to D["plan"]."""
    E, plan = D["e"], D["plan"]
    edge_of = {}
    for e, k in index.items():
        edge_of.setdefault(k, e)
    geom_of = lambda k: (lambda u, v, key: g.edges[u, v, key].get("geometry") or LineString(
        [(g.nodes[u]["x"], g.nodes[u]["y"]), (g.nodes[v]["x"], g.nodes[v]["y"])]))(*edge_of[k])

    def stretches(ks):
        parent = {}
        def find(x):
            while parent.setdefault(x, x) != x:
                parent[x] = parent[parent[x]]
                x = parent[x]
            return x
        for k in ks:
            parent[find(E[5 * k])] = find(E[5 * k + 1])
        groups = {}
        for k in ks:
            groups.setdefault(find(E[5 * k]), []).append(k)
        return list(groups.values())

    def feature(ks, n):
        m = sum(E[5 * k + 2] / 10 for k in ks)
        names = {}
        for k in ks:
            nm = D["names"][E[5 * k + 4]]
            if nm:
                names[nm] = names.get(nm, 0) + E[5 * k + 2] / 10
        top = sorted(names, key=names.get, reverse=True)[:2]
        geom = gpd.GeoSeries([linemerge([geom_of(k) for k in ks])], crs=4326).to_crs(26913).simplify(2).to_crs(4326)[0]
        gj = json.loads(gpd.GeoSeries([geom]).to_json())["features"][0]["geometry"]
        net["geoms"].append({"type": gj["type"], "coordinates": rounded(gj["coordinates"])})
        plan.append(sorted(ks))
        return {"g": len(net["geoms"]) - 1, "n": n, "streets": " / ".join(top) or "unnamed path", "length": round(m)}

    for v, tools in net["tools"].items():
        have = [t for t in AGREE_TOOLS if t in tools]
        count = {}
        for t in have:
            for k in {k for p in tools[t]["features"] for k in plan[p["g"]]}:
                count[k] = count.get(k, 0) + 1
        feats = []
        for n in (len(have), 2):
            ks = [k for k, c in count.items() if c >= n]
            parts = [p for p in stretches(ks) if sum(E[5 * k + 2] / 10 for k in p) >= min_m]
            feats += sorted((feature(p, n) for p in parts), key=lambda f: -f["length"])
            if n == 2:
                break
        for i, f in enumerate(feats):
            f["ordering"] = i
        tools["agree"] = {"src": v, "features": feats, "of": len(have)}
        print(f"agree {v}: {len(have)} methods, {sum(f['n'] == len(have) for f in feats)} stretches all agree, "
              f"{sum(f['n'] == 2 for f in feats)} with two")


PLACE_KEYS = ["place", "amenity", "shop", "leisure", "tourism", "office", "craft", "healthcare", "building", "landuse",
              "natural", "historic", "railway", "public_transport", "aeroway"]


SKIP_VALUES = {"bare_rock", "tree", "scrub", "grassland", "rock", "stone", "cliff", "scree", "wetland", "stop_position"}


def places(work):
    """Addresses (house number + street) and named places within the routing area. Compact:
    a = [house number, street index, lat*1e5, lon*1e5], p = [name, kind, lat*1e5, lon*1e5]."""
    import osmium
    from shapely import contains_xy
    from shapely.prepared import prep

    fix = next((work / "v1" / "results").glob("boulder-fixbikenet-gaps.gpkg"))
    area = gpd.read_file(fix, layer="City boundary").to_crs(26913).buffer(1000).to_crs(4326).iloc[0]
    inside = prep(area)
    west, south, east, north = area.bounds
    pbf = work.parent / "osm" / rt.PBF_NAME

    addrs, seen_addr, named, seen_name = [], set(), [], set()
    streets, street_i = [], {}
    # with_areas() also yields multipolygon relations (malls, big parks, campuses) as areas
    fp = osmium.FileProcessor(str(pbf), osmium.osm.NODE | osmium.osm.WAY | osmium.osm.RELATION).with_locations().with_areas()
    for o in fp:
        if o.is_area() and o.from_way():  # closed ways already come through as ways
            continue
        tags = o.tags
        has_addr = "addr:housenumber" in tags and "addr:street" in tags
        name = tags.get("name")
        kind = next((k for k in PLACE_KEYS if k in tags), None)
        if not has_addr and not (name and kind):
            continue
        if o.is_node():
            lat, lon = o.lat, o.lon
        elif o.is_way() or o.is_area():  # buildings, parks: average of the outline's nodes
            nodes = o.nodes if o.is_way() else [n for ring in o.outer_rings() for n in ring]
            pts = [(n.lat, n.lon) for n in nodes if n.location.valid()]
            if not pts:
                continue
            lat, lon = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
        else:
            continue
        if not (west <= lon <= east and south <= lat <= north) or not inside.contains(Point(lon, lat)):
            continue
        ll = [round(lat * 1e5), round(lon * 1e5)]
        if has_addr:
            num, st = tags["addr:housenumber"].strip(), tags["addr:street"].split(";")[0].strip()
            if (num, st) not in seen_addr:
                seen_addr.add((num, st))
                if st not in street_i:
                    street_i[st] = len(streets)
                    streets.append(st)
                addrs.append([num, street_i[st], *ll])
        value = tags.get(kind) if kind else None
        if name and kind and value not in SKIP_VALUES:
            label = name.lower() if kind == "public_transport" else (name, value)  # one entry per stop name
            if label not in seen_name:
                seen_name.add(label)
                named.append([name, "bus stop" if kind == "public_transport" else value.replace("_", " "), *ll])
    print(f"places: {len(addrs):,} addresses on {len(streets):,} streets, {len(named):,} named places")
    return {"streets": streets, "a": addrs, "p": named}


def main(work, out_dir):
    work, out_dir = Path(work), Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    g, D, index = graph(work)
    net = network(work, g)
    D["plan"] = plan_edges(net["geoms"], g, index)
    agreement(net, D, g, index)
    dump(net, out_dir / "network.json")
    dump(D, out_dir / "graph.json")
    dump(places(work), out_dir / "places.json")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    main(*sys.argv[1:3])
