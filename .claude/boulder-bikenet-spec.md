# Boulder BikeNet — versioned BikeNetKit runs

Branch: `boulder-bikenet`. Scripts: `scripts/boulder_bikenet/`. Started 2026-11-12.

## Goal
Run BikeNetKit (GrowBikeNet, LinkBikeNet, FixBikeNet) on Boulder, CO in four versions that differ
only in the data fed in, and compare them on one preview map with a version switcher.

| Version | Data | Grow | Fix | Link |
|---|---|---|---|---|
| v0 stock | none, unpatched tags (reference only) | yes | yes | yes |
| v1 default | none | yes | yes | yes |
| v2 crashes | bike crashes as `point_data` | changes | changes | = v1 |
| v3 commutes | LODES OD as `trip_data` | changes | = v1 (no trip support) | = v1 |
| v4 both | crashes + LODES | changes | = v2 | = v1 |

Held constant across v1–v4: default grid seed points (square grid, quadrangulation, 1000 m spacing
from scratch; triangulation 1707 m + 854 m existing-network seeds when extending), city boundary =
Nominatim "Boulder, Colorado, USA", `import_data_impact` = 9 (default), trip/point balance = 0.5.
Custom/real-destination seed points are a separate later experiment.

## Data
- **Crashes**: City of Boulder open data crash dataset (Boulder PD, city only, 2017+). Filter to
  bike-involved. Output `crashes_bike.gpkg` (points, EPSG:4326, optional `num`).
- **Commutes**: LODES8 `co_od_main_JT00_<latest>.csv.gz` + `co_xwalk.csv.gz` (block lat/lon).
  Keep OD pairs with both ends within Boulder boundary (+ small buffer). Optional distance cap.
  Output `lodes_trips.csv` with `o_lat,o_lon,d_lat,d_lon,num`.
  Known blind spots: CU students (not jobs), in-commuters with origins outside the boundary
  (dropped by the 500 m snap), all modes not just bikes.

### Data as fetched (2026-11-12)
- Crashes: ArcGIS FeatureServer `services.arcgis.com/ePKBjXrBZ2vEEgWd/.../Crash/FeatureServer/0`
  (14,770 crashes, `BicyclesInvolved='YES'` = 782). 110 have no geometry in the source (mostly
  2017: only 20 of 106 geocoded), so 672 kept — effectively 2018–2024. `num` = 1 each (no
  severity weighting).
- LODES 2024: 89,843 Boulder jobs held by CO residents; 16,233 (18%) are intra-city
  (12,843 block pairs). Worker-weighted straight-line distance median 2.9 km, p90 5.9 km.
- Point-data snap set to 100 m for Grow too (Fix default is already 100 m; Grow default 500 m).

## Gotchas (verified)
- **bikenetlib tag bug**: `osm.py` does `useful_tags_way.extend(tag)` on strings, so `bicycle` /
  `cycleway` tags are lost; path/footway + bicycle=designated and cycleway=track never count as
  protected. Boulder: 95 km seen stock vs 205 km patched. Workaround in `run_bikenetkit.py`
  (append tags before importing tools). `BNK_UNPATCHED=1` reproduces stock.
- LinkBikeNet default `largest_to_closest` crashes on Boulder (`path` None in
  `get_underway_connections`); use `largest_to_second`.
- Point data snaps to nearest grown edge within 500 m by default
  (`settings.import_point_data_snap_distance`) — loose; consider 100 m.
- FixBikeNet local betweenness samples 300 random nodes (seeded, reproducible).
- Env: no conda; uv venv py3.12 in scratchpad, `pip install growbikenet linkbikenet fixbikenet`.
- CARTO basemap now needs an API key; preview uses Esri World Light Gray.

## Outputs
All in `data/boulder_bikenet/` (gitignored, ~107 MB): `v0..v4/results/*.gpkg`, `data/`
(crashes, LODES trips), `audit/` (OSM tagging audit), `boulder-versions.html` (preview map:
version switcher, "highlight changes vs v1" — new = orange, dropped = gray dashed, Grow km-budget
slider, crash + commute desire-line layers, top-10 Fix / first-10 Grow lists with street names).

## Reproduce
```
uv venv --python 3.12 <venv> && VIRTUAL_ENV=<venv> uv pip install growbikenet linkbikenet fixbikenet
W=data/boulder_bikenet
python -I scripts/boulder_bikenet/fetch_crashes.py $W/data
python -I scripts/boulder_bikenet/fetch_lodes.py <dl_dir> $W/v1/results/boulder-fixbikenet-gaps.gpkg 2024  # then copy lodes_trips.csv to $W/data
for v in v0 v1 v2 v3 v4; do (cd $W/$v && python -I ../../../scripts/boulder_bikenet/run_bikenetkit.py $v ../data); done
# OSM for our own scripts comes from a local Geofabrik extract, never public Overpass (their policy
# asks scripted clients not to). Refresh = re-download + delete the v3 graphml. BikeNetKit is fine
# as is: bikenetlib points osmnx at the toolkit's own server, overpass.bikenetkit.org.
python -I scripts/boulder_bikenet/osm_extract.py download data/osm      # Colorado .pbf, md5-checked
python -I scripts/boulder_bikenet/route_test.py $W $W/routing           # builds routing/boulder-street-graph-v4.graphml
python -I scripts/boulder_bikenet/build_commute_proto.py $W $W/routing/commute-proto.html
(cd <tmp> && python -I .../audit_osm_tagging.py $W/routing/boulder-street-graph-v4.graphml \
   $W/v1/results/boulder-fixbikenet-gaps.gpkg)                           # writes ./results -> copy to $W/audit
python -I scripts/boulder_bikenet/build_preview_map.py $W $W/audit $W/boulder-versions.html
```
(Python env for our scripts: osmnx osmium geopandas pyogrio shapely pandas scikit-learn.)
(fetch_lodes needs a v1 Fix gpkg only for the city boundary layer.) Full v0–v4 run ≈ 15 min.

## Results (2026-11-12)
- Fix: crashes change 21 of top 50 gaps, 4 of top 10 (new: Hartford Dr, Harvard Ln, 13th St,
  Valmont Rd). v2 Fix == v4 Fix exactly (deterministic).
- Grow from scratch, rank correlation of build order vs v1 (same 90 links in every version):
  crashes 0.42, commutes 0.84, both 0.71. First 25 km overlap with v1: 13/21, 20/22, 17/22.
  Crash weighting pulls early building toward downtown / Univ. Hill / N. Broadway crash cluster;
  commute weighting mostly agrees with plain betweenness (Folsom/Arapahoe/Pearl spine first).
- Grow extending: link sets differ slightly by version (97–101 of 109 shared). First 20 km
  overlap with v1: crashes 16/28, commutes 25/39, both 23/35. Its `length_cumulative` starts at
  the existing network length (~202 km); map rebases it.
- Link: 54% of 233 km protected network in largest component; ~7 km of links -> 80%.

## Roadmap (agreed with Lucas 2026-11-18)
- **MVP**: publish the current versioned map as a site route. Port preview HTML to the site's
  React/Vite stack (light mode only), shrink payload (3.8 MB inline now: simplify geometry, lazy-load
  per version), phone layout, label fixes (source typo "NOPN-INCAPACITATING" → Non-incapacitating),
  methods note (tag bug, painted lanes ignored, LODES blind spots, sources), OG card.
  **Plus Mapillary click-to-see panel** (moved up from v3, 2026-11-18): click any line/crash → nearest
  Mapillary photo in the side panel (most recent within ~25 m whose compass angle aligns with the
  street; capture date shown; "look the other way" toggle; "open in Mapillary" link). Optional
  coverage layer. Single image via Graph API, not MapillaryJS (save the full viewer for v3).
  Attribution: Mapillary, CC-BY-SA. Build it into the preview map first so Lucas can use it to
  ground-truth the top gaps, then carry into the MVP port.
  Token: `VITE_MAPILLARY_TOKEN` in `.env.local` (gitignored); Lucas creates the Mapillary dev app
  (don't sign up on Lucas's behalf). Preview builder should read the same var.
- **v1**: brief guided tutorial (3–4 steps: legend → switch to crashes version → km slider → one gap
  + its photo → explore).
- **v2**: user route. Dropped pins (no geocoding, nothing leaves the browser), client-side routing on
  a bundled Boulder street graph with a bike cost function (protected < painted < nothing, arterial
  penalty). Stats: % protected / painted / none today, and % protected if the selected version's
  first N km were built. De-risk first: validate routing against Lucas's commute + known routes.
- **v3**: ride-along walkthrough. Auto-generated stops along the route (status stretches, Fix gaps /
  early Grow links, crashes within ~30 m), scroll-driven follow camera, nearest Mapillary image per
  stop (reuses the MVP photo lookup; Lucas says Boulder coverage is good), MapillaryJS viewer here.
- Street View considered and set aside as default: Static $7/1k images after 10k free/mo, Dynamic
  $14/1k after 5k free (2026 pricing). ~10 images per walkthrough → ~1k free walkthroughs/mo; viral
  50k walkthroughs ≈ $2.9k. Possible capped fallback for stops without Mapillary coverage.

## Site page (2026-11-18, unlisted, not deployed)
`/2026/BoulderBikeNet` (registered in `src/App.tsx` outside ROUTES, like the I-70 sketches). Lucas: build
and refine, don't publish the network-only MVP; "plot your own path" likely ships in the first public
version. One page, two modes on one Leaflet map: **The network** (preview map port: versions, diff vs v1,
Grow km slider, inputs, top-10 Fix / Grow lists) and **Your route** (prototype port: pins, 3 styles,
split bar, compare table, examples). Shared Mapillary photo panel (`VITE_MAPILLARY_TOKEN`, inlined into
the page chunk at build: client token, acceptable; consider a separate site token restricted by domain).
Code: `src/2026/BoulderBikeNet/` (routing.ts = A* port, photos.ts, networkLayers.ts, routeLayers.ts).
Data: `python -I scripts/boulder_bikenet/export_site_data.py $W public/data/boulder-bikenet` (2026-11-19: audit arg dropped).
Payload (gzip, GitHub Pages compresses JSON): network.json 0.25 MB (5 versions share 758 geometries),
graph.json 0.71 MB (fetched on first route-mode open; shapes simplified 1.5e-5°), page JS 10 KB,
leaflet 42 KB, + Esri tiles and Mapillary images (~100–300 KB per photo). Smoke test:
`node tests/bikenet-page-check.mjs http://localhost:<port> <shot_dir>`.

Revisions after Lucas's first look (2026-11-18):
- 63rd St north of Jay "protected" was right: OSM maps a separate concrete sidepath (`highway=cycleway`,
  ~8 m off centerline); Mapillary Oct 2024 photos confirm. Lucas: keep side paths as protected.
- Network mode simplified: default = v1 data + "Extend today's network" (grow_existing) only. Method
  (radio, one at a time) and data versions live under a collapsed "Advanced". Panel shows that
  method's first/top 10; clicking one outlines it on the map, fades the rest, frames it, opens a photo;
  clicking a map line selects its list item. Plain names: Extend today's network / Build from scratch
  / Close the worst gaps / Connect isolated pieces. Link features now carry street names.
- Route mode: Google-Maps-style From/To search, all in-page (Lucas chose this over Nominatim to keep
  "nothing leaves your browser"): `places.json` (0.30 MB gz) = 30.1k OSM addresses + 3.4k named
  places (incl. multipolygon areas, neighbourhoods; bus stops deduped by name) from the local extract.
  Nicknames: CU, CU Boulder, 29th St Mall. Dropped/dragged pins are labelled "Near <address>".
  "Use my location" (browser geolocation), swap, A/B as fixed slots. Search ≈ 7 ms per keystroke.
- Open: the Extend list includes near-zero links (e.g. "Canal Path 0.0 km") from BikeNetKit's run.

## Status
- [x] v0–v4 runs, crash + LODES data, versioned preview map
- [x] commit scripts + spec on `boulder-bikenet`
- [x] Mapillary token in `.env.local` verified 2026-11-18 (Graph API `/images?bbox=…` works; near the
      Toedtli Dr gap: 148 images, 91 from 2025, 47 panos)
- [x] Mapillary photo panel in `build_preview_map.py` (2026-11-18, uncommitted). Token read from
      `VITE_MAPILLARY_TOKEN` env or `.env.local` and embedded in the local-only HTML (never publish it;
      the MVP must take the token from Vite env instead). Click a line / crash / empty map spot / Fix or
      Grow list item → Graph API `/images?bbox` ±25 m (falls back to ±50 m). Ranking: flat photos within
      40° of the street bearing at the click (most recent first), then 360° panos, then the rest; if
      only the opposite direction has aligned photos it starts there. ‹ › cycles candidates, "Look the
      other way" flips the wanted bearing, photo position + view direction drawn on the map. Uses
      `computed_compass_angle`/`computed_geometry` when present. All v1 top-10 gaps had a photo
      (8–128 candidates each; 7 of 10 from 2024–25). No coverage layer (needs vector tiles).
      Smoke test: `node tests/bikenet-photo-check.mjs <html> <shot_dir>` (needs network).
      Builder-only env: `uv pip install geopandas pyogrio shapely pandas numpy` is enough.
      Also fixed crash severity labels (source typos NOPN-INCAPACITATING, POSSIBLY INJURY).
- [ ] verify top gaps on the ground / imagery (use the photo panel)
- [~] **Routing de-risk** (2026-11-18, `scripts/boulder_bikenet/route_test.py` → `data/boulder_bikenet/routing/`
      route-test.html + .csv; OSM graph cached as graphml). osmnx `network_type="all"` on city + 1 km,
      motorway/trunk/steps/bicycle=no/private dropped, oneway respected + `oneway:bicycle=no` contraflow,
      largest strongly connected component (30.7k nodes). Edge classes reuse the audit `categorize()`:
      protected / painted / quiet street / busy street (primary–tertiary, no lane) / untagged path or
      sidewalk. Profiles = length multipliers: shortest (all 1), balanced (painted 1.2, painted on
      arterial 1.5, quiet 1.3, untagged path 1.6, busy 3), cautious (1.5/2.2/1.6/2.2/6).
      2026-12-21: trunk roads are no longer dropped (only motorway, and trunk with bicycle=no). In
      Boulder's OSM "trunk" includes surface arterials with bike lanes (Table Mesa Dr has
      cycleway:both=lane), and GrowBikeNet places links on them; dropping them made those links
      unroutable (plan_edges matched only cross-street stubs) and hid ~1.6 mi of painted lanes.
      Trunk counts as arterial; trunk with no lane at 45 mph+ shows as busy street but is priced
      "fast street" (direct 2, balanced 4, cautious 8), packed edge flag bit 7.
      2026-12-22: Fix and Link were still running on Nov 22 street files built from the old graph (no
      trunk: 28th St, S Broadway, Table Mesa E of Broadway, Foothills, Diagonal, 36 km). Rebuilt
      (build_tool_networks) and reran Fix (bike, bike_crashes) + Link (bike, shared); Grow not rerun
      (its own car network always had trunk; bike_network.gpkg moved +0.65 km of unnamed path).
      Fix: 23 of 50 picks kept, nearly all re-ranked; 28th St now 4 of the 50; Harvard Lane 1,594 m
      loop -> 888 m of Table Mesa W of Harvard (#4), worst detour ratio 2.6x (was 8.6x). Link: 156 of
      159 links kept, 80% after 17 links / 8.5 mi unchanged; largest_to_closest still 138 / 6.4 mi.
      Fix declustering is ~cubic in cluster size: runs took 6-8 min (most of it declustering).
      Test pairs (Lucas): from South (Table Mesa/Moorhead), North (Broadway/Violet), East
      (Arapahoe/Cherryvale) to Downtown Pearl (14th), East Pearl/Google (30th), CU (Norlin) — pins are
      my guesses, Lucas to adjust. Balanced: detour +0–17% over shortest, protected share 48–79% (vs
      2–45% on shortest), busy-street share 0% on all 9. Looks plausible on the map (Broadway path
      S→downtown, Arapahoe path E→downtown, 13th St lanes N→downtown). Sidepaths along arterials
      count as protected (driveway/intersection crossings not penalized). Lucas: "pretty good".
- [x] Client-side routing feasible (measured 2026-11-18): graph ≈ 0.5 MB gzip as packed binary
      (30.7k nodes, 44k edges, shapes), JS A* all three profiles 1.5 ms. Static site, no server needed.
- [~] **Commute prototype** `scripts/boulder_bikenet/build_commute_proto.py` →
      `data/boulder_bikenet/routing/commute-proto.html` (3.1 MB, graph inlined as JSON; MVP should ship
      packed binary). Drop/drag A-B pins, Shortest/Balanced/Cautious toggle (Lucas wants all three kept:
      riders differ), split bar, compare table, other styles as dashed ghosts, test-pair picker.
      Results match route_test.py exactly. 2026-11-18: "shortest" (pure distance) replaced by
      "direct" (busy ×1.1, arterial painted ×1.05, untagged path ×1.05, quiet ×1.03, painted ×1.02):
      pure distance took Broadway's roadway over the side path next to it on a few meters of mapping
      noise (Lucas spotted it at Broadway/Euclid). Direct adds ≤70 m (1.5%) on the 9 pairs and cuts
      busy share e.g. E→Pearl 76%→10%, S→Pearl 39%→2%; "extra" now measured vs direct. Next: Lucas tries his real commute; then "what if version X's
      first N km were built" re-labelling.
- Shared-sidewalk class tried and reverted (2026-11-18). Lucas: a curbed, bike-designated sidewalk
  counts as protected; exposure shows up at the crossings (already purple). Hanover Ave is tagged
  `highway=cycleway` "Hanover Multi-use Path", 10' (2025 Street View: wider-than-average sidewalk,
  planting strip in places) — stays protected. Graph cache is now `boulder-street-graph-v2.graphml`
  (adds `footway` tag; fresher OSM, small shifts in route numbers).
- **Direction-aware lanes + sharrow fix** (2026-11-18). Lucas spotted 17th St (curve near 40.011,
  -105.2725: climbing lane one way, sharrow the other, tagged `cycleway:left=lane` +
  `cycleway:right=shared_lane`) drawn the same as Folsom's real lanes. Two bugs in `categorize()`:
  (1) `has(..., "lane")` is a substring match, so every `shared_lane` (sharrow) counted as painted;
  (2) any side's lane counted for both directions. Now `audit_osm_tagging.py` has
  `side_level`/`direction_level`/`undirected_level`; the router classes each directed edge by its
  side (right = along the way, left = against; one-way: both sides, contraflow edges use left /
  `opposite_*`; merged edges with mixed `reversed` fall back to lesser). Maps without a direction
  (audit painted layer, proto's faint protected layer via bit 64 "mixed") show the **lesser** class.
  Same graph: painted 164 km -> 75 km + 90 km sharrows; only 8.7 km of street has a lane one way
  only — the sharrow bug was most of it. Routes barely move (≤ +90 m); painted share drops a lot
  (e.g. N->Pearl balanced 44% -> 21%), sharrow streets now count as quiet/busy. Audit can now run on
  the routing cache (`audit_osm_tagging.py <graphml> <v1 fix gpkg>`) — Overpass refused the
  scripted download that day; audit and router now share one OSM snapshot.
- **OSM from a local extract** (2026-11-18). `osm_extract.py`: Geofabrik `colorado-latest.osm.pbf`
  (389 MB, `data/osm/`, snapshot 2026-11-17T21:24Z, recorded in the graph's `osm_source`) ->
  pyosmium cut of network ways around the buffered polygon -> OSM XML -> same steps as
  `ox.graph_from_polygon(network_type="all")`. Matches the Overpass v2 graph: same tags on every
  way, 3 ways missing (added to OSM after the snapshot). One deliberate difference: simplification
  no longer merges ways whose bike tags differ (`edge_attrs_differ`). Before, merged edges stored
  tags as lists in arbitrary set order and `first()` picked one, so ~23 km of edges flipped class
  between builds (v2 vs first v3). Graph 32.7k -> 35.9k nodes; rebuilds are now byte-identical.
  Route effect vs v2: lengths within 90 m, busy share unchanged, protected share down 0–4.5 pts
  (merged half-path edges no longer count as all-protected). Audit: painted 73 km, sharrows 90,
  protected 240, untagged path 391.
  If more rigour is wanted later, without photos: (1) geometric side-path test — ~88 of 276 km of
  protected paths run within 20 m of a road centreline, stable across 60–90% thresholds (Hanover 100%);
  (2) Level of Traffic Stress (PeopleForBikes BNA rules on OSM); (3) check for a City of Boulder
  bike-facility inventory layer.
- Mapillary token handling (2026-11-18): never in HTML. Preview loads gitignored sibling
  `mapillary-token.js` written by the builder; builder refuses to write HTML containing the token.
  Token never in git history (checked all branches). MVP caveat: a `VITE_` var is bundled into the
  deployed JS (gh-pages commits) — decide: accept (it's a client token) or proxy.
- [ ] Fix gap `name` isn't stable across runs: the same 581 m gap is "Ludlow Street" in v1 and
      "Toedtli Drive" in v2 (it runs along Toedtli). Label gaps with `street_names()` like Grow does.
- [ ] MVP port to site
- [ ] next experiment: real-destination seed points (CU, Pearl, schools, transit) as a new axis
- [ ] decide whether to report the bikenetlib tag bug upstream (ask Lucas first)

## City of Boulder inventory vs OSM (2026-11-19)

Lucas asked whether the city's Bike Map (experience.arcgis.com/.../7654aa43144b4406bd803c7c332ca13a,
web map `cb1108c741a24c85b6e1fd94a40dd12b`) uses our data: no, it draws the city's own GIS
(`gis.bouldercolorado.gov/ags_svr3/rest/services/trans/`). Public, no login. Useful layers:
`BikePedALL/1` on-street inventory (FACILITYTYPE, BUFFERED/BUFFERTYPE, SNOWROUTE, ONEWAY,
NBRHDGRNWY, INSTALLDATE), `BikePedALL/0` off-street (MUP, sidewalk, ped path; BICYCLES, EBIKE,
SNOWROUTE, MATERIAL, WIDTH), `osmp/TrailsNEW/4` OSMP trails (BICYCLES/EBIKES). Also a full
`StreetCenterline` (SPEEDLIMIT, NUMLANES, ONEWAY, STREETCLASS) and `HighRiskNetwork` (HRN).
Scripts: `fetch_city_inventory.py <out>` -> `data/boulder_bikenet/city/`; `compare_city_inventory.py`
(10 m pieces, nearest aligned match within 15 m / 30 deg, city boundary) -> `city-vs-osm.gpkg` + CSVs.

City km (Active, in city boundary) -> what OSM has there:
- Multi-use path 136: OSM protected 122 (90%), untagged path 12, nothing 2.
- Protected/separated lane 9.7: OSM protected 9.0.
- Painted lane 130: OSM painted 74, OSM protected 20 (side path / track), no OSM lane ~31
  (shows as "path untagged" = nearest sidewalk, or no match), sharrow 5. OSM painted 73 -> 69 confirmed.
- Designated route 182: OSM sharrow 132; rest untagged in OSM. OSM sharrow 90 -> 80 confirmed.
- Bikeable shoulder 21: mostly nothing in OSM (no OSM equivalent in our audit).
- OSM protected with no city facility: 62 km, mostly city "Pedestrian Path" (28) or sidewalk (10)
  where OSM says path/footway + bicycle=designated/yes, plus Valmont Bike Park trails.
Reading: the two agree on the core (MUPs, protected lanes); the city adds ~55 km of painted lanes
and ~50 km of designated routes OSM lacks, plus shoulders; OSM's "protected" is looser on paths.
Winter: SNOWROUTE codes undocumented — on-street E/R/F + tier 1–3 (e.g. "E1, R1, F1"), off-street
T1–T3/TL1–TL2 (52 km of 136 km MUP tiered, 70 Unknown). The web app's winter filter uses
RP/RS/RC (small/medium/large storm), which match nothing in current data — find the key before
building a winter toggle.
- 2026-11-19 Lucas: winter toggle dropped (not MVP). Hybrid adopted: OSM stays the street graph,
  city facility types fill in what OSM leaves blank (`city_facilities.py`, called from
  `route_test.prepare(g, city_dir)`; `export_site_data.py` passes `<work>/city`). Rules: untagged
  street (or only cycleway=shoulder) along city lane/shoulder -> painted, along city protected lane
  -> protected; untagged path along city MUP / OSMP bike trail -> protected; edge needs >=50% of its
  length matched; OSM direction-specific tags win (no downgrades). Directed-edge km filled:
  busy->painted 24.5, quiet->painted 10.4, path->protected 42.9, street->protected 6.0.
  network.json painted layer = OSM painted + city-filled (1638 -> 1989 features). Test pairs: mean
  protected share +1.6–3.2 pts per profile, South Boulder routes +5–10 pts. Not changed: the
  "protected" network BikeNetKit (Grow/Link/Fix) runs on — still OSM-only.
- 2026-11-19 (later) Lucas decisions, superseding the fill-in rules above:
  - **City is the default classification** where it has data, OSM elsewhere (`city_facilities.py`
    rewritten: direction-aware — city on-street lines are one per side, ONEWAY FT = direction of
    travel; city bicycles=No removes the edge, e.g. downtown sidewalks). The city's data does record
    direction (Table Mesa: lane one way, designated route the other) — earlier claim it didn't was wrong.
  - **No riding against traffic**: contraflow edges kept only with an actual contraflow lane
    (13 of 24 kept: Pleasant St, Grove St).
  - New class **"shared path/sidewalk"** (city ped path / sidewalk with bikes allowed; OSM footway or
    non-designated path with bike access). Lucas: protected-ish but a rider preference. Route mode:
    "Where bikes may use the sidewalk, prefer: The road (default) / The sidewalk"; road prices
    shared like an untagged path, sidewalk like protected. Note under the breakdown shows km on them.
    City allows bikes on 807 km of sidewalk (all but downtown), so this matters.
  - 30th & Walnut: city has both the painted lane (per side) and the 12 ft 30th St Path (MUP,
    protected); route style picks.
  - **Tools get our network** (`build_tool_networks.py` -> `data/networks/<baseline>/`): Grow/Link
    via import_files bike_network, Fix via a street_network with tags rewritten (baseline edges ->
    highway=cycleway, others lose bike tags, living_street -> residential). Baselines: `bike`
    (protected class only, 196 km) and `shared` (+ shared path/sidewalk, 559 km).
  - **Versions replaced**: v0 (tag bug moot with imported networks), v3/v4 (commutes changed little)
    dropped. Runs = baseline x data: bike, bike_crashes, shared, shared_crashes (run dirs under
    `data/boulder_bikenet/`). Grow from scratch reuses old v1/v2 (no existing network); Link only
    per baseline. Page Advanced: "What counts as protected today" + "Data fed to the tools".
    Folsom example (why sidewalks can't be default): riders use the lane; with sidewalks counted the
    tools see the corridor as covered.
  - Shared-baseline Fix: 1.33M candidate gaps (vs ~4k) — every sidewalk end is a contact node.
- 2026-11-20 Lucas: the city bike guide says sidewalk riding is legal only in residential and park
  zones, never in the Downtown / Hill dismount zones (multi-use paths exempt). `city_facilities.py`
  now marks bikes-allowed Sidewalk / Plaza Path as no bikes when their nearest zoning within 40 m
  (by length, 10 m pieces) is B* / DT* / I* / MU* (89 km), plus any bikes-allowed walking path
  mostly inside a dismount zone (0.7 km; city already has 7.8 km of sidewalk there as bicycles=No).
  Sidewalks with no zoning within 40 m (~77 km) keep the city's flag (Lucas). Fetch layers `zoning`
  (plan/ZoningDistricts/0) and `dismount` (trans/DismountZones/0). Shared baseline now 504 km.
- 2026-11-20 Lucas: **Fix not run with the shared baseline** (~3 h per run, and gaps mean little
  when nearly every street counts as covered); sidewalks are an advanced turn-on, not a default.
  Runs: shared = link + grow_existing, shared_crashes = grow_existing. Page disables "Close the
  worst gaps" there (picking sidewalks while on Fix switches to Extend). The earlier shared
  grow_existing KeyError went away with the rebuilt network. Results 2026-11-20: bike fix 50 /
  link 162 / grow_existing 131; bike_crashes fix 50 / grow_existing 131; shared link 241 /
  grow_existing ~219 edges; shared_crashes grow_existing 117 rows. Site data regenerated, page
  test passes.
- 2026-11-20 Lucas: **OSM decides what exists, the city only labels.** Bug: Broadway Path was split
  at 13th St because a 6.6 m OSM cycleway piece matched a commercial-zone city sidewalk (no bikes)
  and was deleted, forcing routes onto Broadway. Now nothing city-derived removes an edge: no bikes
  -> new route class **"dismount"** (walk the bike, 3.5x length in every profile, brown, note with
  metres walked). OSM bicycle=no/dismount also -> dismount (were dropped). Still dropped: EXCLUDE_HW,
  access=private/no without bike permission, and bicycle=no/dismount with foot=no (foot=no alone is
  common on bikeable roads, e.g. Broadway). `foot` added to kept/simplify tags -> graph cache v4.
  Known quirk, accepted by Lucas ("people bike there anyway"): that 6.6 m piece is labelled dismount
  because short edges can match the nearest sidewalk over a 0.4 m-away MUP (piece-midpoint matching).

## OSM only (2026-11-22), supersedes the city-as-default rules above
- Trigger: 13th St downtown showed "quiet street" though it has a southbound contraflow lane. OSM
  and the city both had it (OSM: street `cycleway:left=separate` + a one-way `highway=cycleway`
  way 534549768 / 416472796; city: on-street "Contra Flow Bike Lane"). Our join compared OSM paths
  only to the city's off-street layer, so the lane matched a no-bikes downtown sidewalk -> dismount.
- Measured: only 1.9 km of street is tagged `cycleway:*=separate` (Baseline, 13th, Folsom), but
  ~31 km of OSM cycleways sit within 15 m of a city lane. Rules tried (scratch scripts, not kept):
  "city walk features never label OSM bike ways" flips 60 km shared->protected (undoes city-wins);
  "nearest city line from either layer" lets ~9 km of plain sidewalks become lanes; best was
  "city path first, then nearer of lane / sidewalk, for OSM bike ways only" (13.6 km changes).
- Lucas: no one-off judgement calls; connectivity tool, not trip planner; re-runs must stay simple.
  Chose **OSM only**; corrections go to OSM, not our pipeline. `export_site_data.py` and
  `build_tool_networks.py` call `rt.prepare(g)` with no city dir. `city_facilities.py`,
  `fetch_city_inventory.py`, `compare_city_inventory.py` kept (unused by the build; compare is the
  starting point if a city-vs-OSM disagreement list for mappers is ever wanted).
- What OSM-only loses (directed km, OSM vs city-hybrid): painted 167 vs 244, shared path/sidewalk
  120 vs 657 (OSM is silent on bikes for ~850 km of sidewalk; city zoning/dismount-zone sidewalk
  rules gone), protected 433 vs 438 (same size, ~60 km swapped each way). Tool baselines: bike
  196 -> 202 km, shared 504 -> 255 km. Attribution keeps "City of Boulder" (crash layer).
- Page: the click card (Street View) has an OSM section: "See the data" (openstreetmap.org/query
  at the spot: the ways and tags behind the class), "Leave a note" (note/new); no Edit link (the OSM page has one). `osm.ts`.
- GrowBikeNet KeyError `(u, v) not in index` (seen before on the shared network, "went away" on a
  rebuild): GrowBikeNet looks edges up as (u, v, 0), and `build_tool_networks.py` numbered parallel
  edges before filtering, so a pair whose key-0 twin wasn't in the baseline kept only key 1 (3 pairs
  OSM-only, e.g. Boulder Creek Path 388008322-12569138455). `save()` now renumbers keys from 0.

- 2026-11-23 Lucas: **commutes map layer removed** ("looks weird", and v3/v4 showed LODES commutes changed little for the tools). Dropped from the page (layer toggle, types, style) and from `export_site_data.py`; `network.json` stripped of `commutes`/`commute_total` (-35 KB). `lodes_trips.csv` and `build_commute_proto.py` (routing prototype, unrelated to LODES) stay.

## Plan-on-your-route, agreement view, US units (2026-11-23, uncommitted)
- Lucas: start from a user's route and show where the methods would change it; keep the network tab
  for exploration. Units are miles / feet everywhere (helpers `fmtLen`, `fmtMi`, `rideMin`, 10 mph).
- **Plan edges**: the tools' node ids don't match our graph (they re-index), so `export_site_data.plan_edges`
  matches by geometry: a graph edge counts when >= 70% of it is within 8 m of a recommendation line.
  Stored as `graph.json` `plan` (parallel to `network.json` `geoms`). Median matched length 1.2x the line
  (parallel side paths); 8 of 779 lines (all < 60 m) match nothing. `proto.export(g, index)` now fills
  (u, v, key) -> packed edge id.
- Route mode "Today / With the plan built": plan = the network view's method (+ slider for Grow) applied
  as protected edges (cost = min(today, protected); one-ways stay one-way). Panel shows Today vs Plan
  bars, off-road and busy-street shares, recs ridden on, and `improvesAt` = fewest recs that lower the
  route cost > 0.5% (binary search: cost only falls as recs are added). Grow: "It gets better at X mi
  of build order. Show that" jumps the slider. Map: new links green, today's route dashed black,
  plan's links faint green.
- Example rides (Extend, first 19 mi): North Boulder -> CU 60% -> 96% off road (first helps at 6.5 mi);
  South Boulder -> Pearl unchanged until 36.5 mi; East Boulder -> Pearl 85% -> 9x%.
- **Agreement** ("Where the methods agree", tool id `agree`, `export_site_data.agreement`): graph edges
  picked by >= 2 of Extend / Fix / Link (full outputs), joined into stretches >= 50 m. bike: 6 stretches
  all 3 agree (1.2 mi; 13th St / Mapleton, Kalmia / 19th, Folsom, Eisenhower...), 57 with two (~12 mi).
  Shared versions compare 2 methods (no Fix). Not made the default view (Extend still is).
- Also: top-10 rank badges on the network map, slider context ("125.7 mi today, adds 19.6 mi, +16%"),
  "Path, bike access unknown" + OSM note invite, sidewalk/dismount notes in feet with a 50 m floor,
  styles-tie note, LODES dropped from attribution, list numbers aligned on wrapped names.
- Tests: `tests/bikenet-plan-check.mjs` (new) + `tests/bikenet-page-check.mjs`, both pass, no errors.

## Guided tour (2026-11-23, `976bd6d`, pushed)
- Lucas: offer a tour for the generic Boulder redditor (offered via a button, not auto-launched), credit the BikeNetKit
  authors as the intro, explain how/why each method recommends, end on an **empty** route so people plot their own.
  Crash data stays under Advanced (not in the tour).
- `Tour.tsx` (card) + `goTour`/`endTour` in `App.tsx` (each step sets the map from scratch, so Back = same picture).
  Steps: credits → today (recs hidden: `useNetworkLayers(..., recs)`) → Extend (slider grows 0.5 → 19 mi over 2.4 s,
  skipped with reduced motion) → Fix (#3 gap Valmont @ Foothills selected + Street View card; `TOUR_FIX_RANK` — #1 Harvard Ln is a 1-mile loop at Table Mesa & Broadway whose east end is a 22 m dead-end cycleway stub, read as a quirk) → Link → agree → North Boulder → CU
  with the plan built (60% → 96% off road). "Plot your own route" = route mode, inputs empty, From focused (desktop);
  2026-12-09: the ride card shows the route panel's Today/Plan class bars + a legend reading both (today% → plan%), and
  ends on two exits like the page's tabs (Lucas: "more opened, like the visual is"): **The network** (page defaults)
  or **Your route** (empty, From focused, plan switched ON so a new ride shows the same before/after); dots hidden
  on that card to fit both buttons;
  Skip / Esc = network defaults. Graph prefetched when the tour opens. Nav row sticky (phone half sheet).
  City steps frame a fixed core box (the boundary includes outlying open space -> zoom 12).
- "How it decides" copy checked against the installed package source (growbikenet 0.17.0, fixbikenet 0.10.1,
  linkbikenet 0.10.1), since the docs say "TBA" for Fix/Link:
  - Grow: seed grid 1707 m (+ 854 m on the existing network, `existing_network_spacing="auto"`), Delaunay mesh,
    links routed with a penalty off bike infra, ranked by edge betweenness on the abstract mesh (static, computed once).
  - Fix: contact nodes (protected meets unprotected), pairs within 800 m straight-line whose shortest path is fully
    unprotected (>= 20 m); score = length-weighted mean of local edge betweenness along the gap; local betweenness =
    300 random source nodes to all nodes within 2.5 km, unprotected edges weighted 1.5x.
  - Link (`largest_to_second`): components sorted by total length; repeatedly connect largest to second largest via the
    shortest street path among the closest node-pair candidates; pieces crossed on the way join too.
- Credits: team per bikenetkit.org (Szell lead, Büth, Knepper, Pessoa, Sebastiao, Vybornova; NERDS, ITU Copenhagen);
  each method card cites the paper the tool's README asks users to cite (Grow: Szell et al. 2022 Sci Rep; Fix:
  Vybornova et al. 2023 Geogr Anal; Link: Natera Orozco et al. 2020 RSOS). The intro line links bikenetkit.org.
  Caveat line adapted from their legal page ("algorithmic outputs, not professional planning ... advice").
- Test: `node tests/bikenet-tour-check.mjs <base> <shots>` (all steps desktop + phone, Back, finish, Esc skip).
- 2026-12-08 Extend step draws GrowBikeNet's real seed points + mesh before growing: dots fade in (center outward,
  1 s), then the straight-line mesh (gray, solid so it doesn't read as the dashed city boundary), then the build order
  grows and each mesh edge's line disappears as its routed link is built. Data: `network.json` `seeds` (65 points,
  default version, from the gpkg's "Seed points" layer, `export_site_data.grow_seeds`); mesh edges need no export,
  since each Grow feature's `key` is "<seed>-<seed>" (all 120 map). Map is canvas (`preferCanvas`), so fades are JS
  tweens, not CSS. `useSeedLayer` in networkLayers.ts. Card copy now names the grid + mesh up front; How it works
  says square-ish grid ~1 mi + half-mile path points, triangle mesh, trips between every pair. Visual check:
  `node tests/bikenet-seeds-check.mjs <base> <shots>`.
  "replay the animation" link on the card (= goTour(step)). Fidelity: seeds real; mesh edges drawn straight are the
  abstract (unrouted) stage, which is straight by definition. The full Delaunay mesh has 185 edges, but Grow's output
  keeps 120: `_remove_edge_overlaps` drops links whose route adds no new path (all on today's paths or on
  earlier-built links). Those 65 are exported as `mesh_covered` (`export_site_data.mesh_covered`, scipy Delaunay in
  UTM, asserts the 120 kept pairs are inside it) and fade out together when building starts (their rank isn't in the
  output). Mostly long hull slivers. Card has a second fold, "How to improve it": grid points all weigh the same;
  real destinations as seeds (GrowBikeNet supports school/park/rail/file/tags), not tried on the page yet.
- 2026-12-08 Fix + Link tour cards get the same treatment as Extend (animation, lead tied to the map, replay link,
  How it works, How to improve it). `f355f6c`, pushed, not merged.
  - Fix animation: contact points (762 white dots, from the center out) -> streets under every candidate gap (3,270
    gaps, 203 km, gray, same style as Grow's mesh) -> the 50 picks in rank order (`limit` on useNetworkLayers) ->
    dots + gray fade -> zoom to #3. Data: `network.json` `fix_stages` {contacts, candidates (merged lines), n} from
    `export_site_data.fix_stages`, which reruns fixbikenet's own steps up to find_actual_gaps on fix_streets.gpkg
    (deterministic; asserts every kept gap's ends are contact points and it lies on the candidates). Export now
    needs fixbikenet in its env. `useFixLayer`.
  - Fix #1 Harvard Lane callout ("Its #1 is a quirk" + "Show it" -> tourShow zooms to it). Why it's #1: its ends
    are 185 m apart (223 m by the crosswalks at Broadway & Table Mesa), but the gap is a 1,594 m detour (Table Mesa
    -> Gillaspie -> Armer -> Toedtli -> Hanover -> S Lashley Ln) to a 22 m piece. Every crosswalk there is
    highway=footway (footway=crossing): our bike baseline classes footway+bicycle=designated as "shared
    path/sidewalk" (route_test.bike_class `walk`), one crossing (way 568386706) has no bicycle tag at all, and Fix's
    network is drivable streets + protected only, so the short way doesn't exist for it. Only real detour in the
    50 (8.6x straight line); #31 38th St is a small one (115 m vs 38 m by footways). Not fixed. Options: count
    footway=crossing joining two protected edges as protected (build_tool_networks; a general rule, not a one-off),
    or drop/flag gaps > ~2-3x their straight-line length. Card's improve fold says both.
    **Superseded 2026-12-22:** the loop was mostly missing trunk roads (Fix's street file predated the
    trunk fix); with them the same ends are 394 m apart by street. Quirk step dropped, example = #1.
  - Link animation: protected network drawn by piece (biggest = usual blue, other 194 pale #9db7d3; base protected
    layer hidden on this step), connections grow in order (x^2 ease over 4 s, early ones slow) and pieces turn blue
    as they join; card counter "In one network: 40% today -> X%". Data: each `protected` feature's `s` = LinkBikeNet's
    own `lcc_step` (Existing bike network layer, joined on u,v) and `link_base` {share 39.6, pieces 195}
    (`export_site_data.link_steps`; 195 = 1 + sum num_components_added; step shares match lcc_share within ~1%).
    `useLinkPieces`.
  - largest_to_closest (LinkBikeNet's default) now runs on the imported networks (crash was only on the old OSM-tag
    runs): 80% after 138 links / 6.4 mi vs largest_to_second 17 / 8.5 mi; 100% at 19.9 vs 23.8 mi. Not exported;
    quoted in the Link improve fold (hardcoded, comment in Tour.tsx).
  - Tour card body keyed by step (folds opened on one card used to stay open on the next).
  - Test: `node tests/bikenet-fixlink-check.mjs <base> <shots>`; bikenet-tour-check waits ~6.5 s on Fix/Link.

## Short tour + per-method explainers (2026-12-09, branch `bikenet-short-tour` off `boulder-bikenet`)
- Lucas: the 7-card tour was far from a 1-minute tour and overwhelming for lay people. Fix has intersection quirks
  (Harvard Ln), Link adds odd links to remote places; Grow's proposals are the most intuitive, so it's the page's
  method. Other methods stay under Advanced, each with its own explainer.
- `TOUR` = today -> extend ("Where to build next") -> ride. Credits card folded into "today" (one line naming
  GrowBikeNet + BikeNetKit/ITU, in Lucas's voice). Ride card points to Advanced for the other tools.
- `EXPLAIN` maps a method to its single card (grow_existing->extend, fix, link, agree; Build from scratch has none).
  Opened from "Show me how it works" under the method description (any method) or the "how it works" link beside
  each method in Advanced. Single-card mode: head "How it works" / Close, nav = Done only, no arrow keys.
  Done/Esc restores the panel as it was (version etc.), switched to the explained method (`beforeExplain` in App).
- Advanced method order now Grow existing, Build from scratch, Fix, Link, Agree.
- Tests: bikenet-tour-check walks the 3 steps; bikenet-fixlink-check opens Fix/Link from Advanced + Agree from the
  top link, checks Done/Esc keep the method. Both pass desktop + phone, no page errors.
- 2026-12-09 "How to improve it" folds moved out of the tool cards into a Notes view (`Notes.tsx`, "Where the tools
  fall short", one h3 per tool). Opened from each Grow/Fix/Link card ("Where it falls short: read my notes", scrolls
  to that tool's section) and from Advanced in the network panel. Notes cover the panel; Done/Esc returns to
  whatever was there (tour card or panel), state untouched. Test: `node tests/bikenet-notes-check.mjs <base> <shots>`.

## MVP cut (2026-12-11)
- Lucas: complexity is creeping; focus on the MVP, hide or drop extras. No "take action" links either
  (Boulder is small; if it gets engagement he'll talk to people directly).
- Cut from the UI, still in network.json + code paths: Build from scratch, Where the methods agree, the
  What-counts-as-protected (+ shared sidewalks) and Data-fed-to-the-tools (crashes) toggles. Advanced = Grow /
  Fix / Link (`TOOL_ORDER` in NetworkPanel, also used by the route panel's plan dropdown). Crash map layer kept.
- Route panel plan box says whose plan it is: "<GrowBikeNet|FixBikeNet|LinkBikeNet>'s suggestions, not the City
  of Boulder's plan." (`TOOL_PKG` in style.ts).
- Parked for v2: City of Boulder's plan is public GIS — `gis.bouldercolorado.gov/ags_svr3/rest/services/trans/
  TransProposedProjects/MapServer` (layer 27 Low Stress proposed network ~191 mi of upgrades on existing streets:
  Neighborhood Green Streets 82, protected lanes 43, buffered lanes 37, designated routes 16; layer 6 proposed
  MUPs ~40 mi; 124 proposed protected-intersection points; costs per segment; no phase/order field). Python urllib
  gets 403 there (requests/curl fine). Idea: city plan as the route's default plan, SortBikeNet for its order,
  inputs compared on the user's route. Also superblockify (OSM + GHS-POP, works for US cities; off-topic here).
- 2026-12-11 (later) **Tour dropped.** Lucas: "the tour is a crutch, it's not intuitive enough"; the page has to
  explain itself. `Tour.tsx` -> `Explainer.tsx`: only the Grow / Fix / Link "how it works" cards remain (animations,
  examples, folds, citations unchanged), opened from the "how it works" link beside each method in Advanced (now
  Grow too); the "Show me how it works" link under the main method description is gone. Removed: tour button,
  today / agree / ride cards, Back/Next/dots, the ride card's Today/Plan legend (`RideCompare`). Lucas's copy edits
  kept: the "only protected paths count" note now sits on Grow's card; Grow's card credits the ITU researchers.
  Tests: `bikenet-tour-check.mjs` deleted; `bikenet-seeds-check.mjs` opens Grow's card from Advanced.

## Network-first rework, phase 1: Street View only through the person (2026-12-19, branch `bikenet-network-first`)

From the first no-context user test (plan: `.claude/bikenet-feedback-plan.md`, items 2 and 4). Tag
`bikenet-route-first` = `6392f7a`, the route-first page before this rework.
- **Clicks no longer open Street View.** Map clicks only drop pins (until there are two), then do nothing. Route,
  painted-lane, crash and recommendation clicks dropped their photo call; hover tooltips stay. In ⚙ "Show every
  recommendation", line / rank-badge / list clicks still select (and the list still frames) but open no card.
  `inspect` and the `Inspect` type are gone; `useNetworkLayers` / `useRouteLayers` lost their `onInspect` param.
- **The person is the only way in** (`streetViewPeg.ts` unchanged).
- **Popup window.** `StreetViewPanel` link "Open in Google Street View ↗" calls `window.open(url, "bbn-streetview",
  "popup,width=1000,height=720")`; one named window, so a second drop + click replaces it. Line under it: "Opens in
  a new window. Close it to come back here." → "Street View is open in another window." after the click (per spot:
  a new drop resets it). If the popup is blocked the link falls back to opening as a tab. Phone / touch
  (`(pointer: coarse), (max-width: 760px)`): plain new-tab link, line "Opens in a new tab."
- About: "Drag the person (bottom right) onto a street to see it in Google Street View."
- Tests: `bikenet-photo-check.mjs` rewritten (was the dead Mapillary preview check) = popup wording, named window,
  reuse, phone new tab; Google requests stubbed. `bikenet-peg-check.mjs` now asserts route-line click and
  map-click-after-two-pins open no card and leave the pins alone. Both exit 1 on failure.

## Network-first rework, phase 2: one name for the plan (2026-12-19, branch `bikenet-network-first`)

Plan items 7 and 9. Lucas confirmed the name **"BikeNetKit's plan"**.
- `style.ts`: `PLAN_NAME`, `planName(tool)` (default Grow = "BikeNetKit's plan"; ⚙ methods add a bracket:
  "(Fix)", "(Link)", and "(From scratch)" / "(Agree)" for the hidden ones), `NEW_LINK_LABEL` = "New protected link
  (BikeNetKit's plan)" for the route/person/bar tooltips.
- "With the plan built" retired: the switch rows are "Today" / "With BikeNetKit's plan" (+ variant); About matches.
- Map key plan row: `[green] BikeNetKit's plan: next 20 mi ⓘ` (non-Grow: just the name + ⓘ). **No checkbox**: phase 3's
  switch decides whether green shows; `showSuggested` state deleted (green always drawn until then). ⓘ = `explain(tool)`,
  the ⚙ "how it works" path. Row indented 20px to line up with the checkbox rows; 12-18 nowrap / 4ch miles slot kept.
- Ride card's "<tool>'s suggestions, not the City of Boulder's plan." line kept.
- Fix: opening a "how it works" card mid grow-in used to save and later restore the half-grown miles (closing the
  card left e.g. 9.5 mi); it now restores the full `EXPLAIN_MI`. Phase 3 removes the load grow-in anyway.
- Tests: radio names updated in ghost/phone-frame/page/plan checks. `bikenet-page-check.mjs` now asserts the key text,
  no plan checkbox, ⓘ opens the card, 20 mi after closing, the switch row label, About wording, and that a ⚙ list click
  opens no Street View card (it still expected one after phase 1); exits 1 on failure. `bikenet-shell-check.mjs` was
  already stale before this phase (waits for `.bbn-list li` and a "Your route" tab that no longer exist); not touched.

## Network-first rework, phase 3: the Today / plan switch (2026-12-19, branch `bikenet-network-first`)

Plan items 1, 3 and 8.
- **3a, network number: connectedness** (Lucas picked it over protected miles). `BikeGraph.connectedShare(mask?)` =
  share of protected length (+ the plan's edges) in the biggest connected piece, union-find over the routing graph, so
  both rows use one method. Default plan: **today 43% → 70%** (slider 5 mi 58%, 10 mi 65%, 40 mi 79%; Fix 54%,
  Link 98%). Differs from `network.json.link_base` (39.6%, 195 pieces), which is LinkBikeNet's own network; the graph
  gives 42.8% / 186 pieces. Trusted the graph. Also noted: the routing graph over-counts **miles** vs the geometry
  (protected today 141 vs 126 mi; the 20-mi plan's edges sum to 26.6 new mi vs 20.3), likely parallel ways /
  sidewalk + street pairs matched to one link. That's another reason to show a ratio, not graph miles.
- **3b, switch.** `PlanSwitch` (RoutePanel.tsx) replaces `PickRows`. It sits under the title/lede, above a "How would
  your ride change?" prompt (hidden once a ride exists) and From/To. Rows show "N% connected" before a ride; with a ride
  they add the ride's class bar + "Ride N% protected" (plan row: "Same ride as today" when it doesn't change).
  `Headline` sits under the switch. `planOn` is page-wide and **defaults to true**. Today = green hidden
  (`useNetworkLayers` limit 0 in the glance) and the ride routed on today's network. Map key plan row + slider grey out
  in Today; moving the slider turns the plan back on (no grow).
- **3c, lede (Lucas OK'd):** "Blue is Boulder's protected bike network today; green is where BikeNetKit, open-source
  planning tools from Copenhagen, would build the next 20 miles." The miles follow the slider; non-Grow methods drop
  the miles. Hidden once a ride exists. The bike-friendly intro stays in ⓘ About, which also gains a **Connected**
  term and the switch-first order.
- **3d, opening scene.** The load grow-in is gone (`view.mi` starts at 20). **Grow on switch:** Today→plan draws the
  plan 0→N over 1.5 s (`growMi`, drawing only: routing and the connectedness number use `view.mi`, so no rerouting per
  frame). The key and lede count up. Skipped under reduced motion and for non-Grow methods. A slider move, pin or
  explainer stops it on the full miles.
- **3e, dashed swatch.** The "Your route today" legend line under the split table is gone. With a ride, each switch
  row has a 28px line-sample slot before its label: the picked row shows a solid sample (plan: blue+green; today:
  blue+gray), and the Today row shows the dashed sample only when the dashes are on the map (plan on + `todayShown`).
  The map's dashes "2 6" round-capped looked like "•••" at sample size, so **today's ghost line on the map is now
  "6 5" butt-capped**, and the sample matches it.
- **3f, phone.** Peek ends under the switch (with a ride, under `Headline`); From/To is in the half sheet. When a ride
  first appears the panel scrolls to the top so the switch rows show.
- **Tests.** `bikenet-plan-check.mjs`: opens on plan at 20 mi with green static (canvas green-pixel count unchanged
  over 1.5 s), numbers with no pins, Today hides green (0 px), flip back grows (mid ~6 mi, fewer px). `ghost-check`:
  dashed sample in the Today row only when the dashes show, solid sample on the picked row. `shell-check`: rewritten
  for the current shell (it was stale): switch in peek, From/To in half, panel scrollTop 0 after a ride.
  `phone-frame-check`: the toggle step now flips to Today (the page opens on the plan). All pass, no console errors.
- **Acceptance (not done):** put the page in front of someone new with no context.

## Network-first rework, phase 4: drag the route to add via points (2026-12-19, branch `bikenet-network-first`)

Plan items 5 and 6. Desktop only.
- **Routing.** `BikeGraph.routeVia(points, pref, mask?)`: one A* per leg, joined per profile (steps concatenated,
  metres/cost/class split/planned summed). `RouteResult.legs` = step index where each leg starts; `Routes.stops` = the
  snapped nodes (A, vias, B). `route(a, b)` is now `routeVia([a, b])`, and rides with no vias come out the same as
  before. A profile that can't make every leg is dropped. `improvesAt` costs every leg and sums them. Today and the plan
  are both forced through every via. `legAt(R, ll)` finds the leg of the step nearest a point (to place a new via).
- **State.** `vias: LatLng[]` in App. The ride = `[A, ...vias, B]`. Clear (both pins gone) drops the vias, as does
  "Try an example". Swap reverses them. Changing one end through search keeps them. While one end is missing the
  vias are hidden but kept.
- **Gesture.** In `useRouteLayers`, an invisible 18px hit line goes under the coloured runs, and both take mousedown.
  Pressing disables map dragging (the canvas handler runs before the map's Draggable). After a 5px move, a via is
  inserted at that leg and follows the pointer, rerouting live (rAF), like the A/B pins. On release it snaps to the
  street node the ride is routed through, so the line always passes under it. A press with no move does nothing. The
  release click is swallowed for 400 ms (same as the Street View person). Hover shows a grab cursor, and the run
  tooltip gains a second line, "Drag to change the route". Route tooltips are hidden mid-drag.
- **Via markers** (`useVias`): 14px white circles with a dark ring. Drag to move (live reroute, snaps on drop), click to
  remove. Tooltip: "Drag to move, click to remove".
- **Phone / coarse pointer:** no gesture, no hint (dragging the line pans the map).
- **Known look:** a via off the natural path makes an out-and-back spur, since the ride must touch the via's node.
  Google Maps does the same.
- **Wording sweep.** Searched for "plan built", "Suggested paths", "click any line", "Clicked spot": none left.
  Removed the "Click the purple stretch and leave a note for OpenStreetMap's mappers" sentence from the untagged-path
  ⓘ note: clicks no longer open a card, and OSM note links were dropped on 12-18. About's "Using the map" now covers
  dragging the route and removing a via. "Search or click the map" messages stay (map clicks still drop pins).
- **Tests.** New `tests/bikenet-via-check.mjs` (reads the ride lines from a dev-only `window.__bbn` hook, since the
  map is canvas). Covers: the hover tooltip; a click on the line adds no via; a drag adds one via, both routes pass
  through it (0.0 m) and both change, and no pin is dropped; dragging the via moves it; clicking it removes it and the
  ride goes back exactly; two vias, then Swap reverses them and the route still goes through both; Clear drops them;
  on a phone, dragging the line adds no via. ghost/plan/peg/photo/shell/page/phone-frame checks still pass with no
  console errors.
- **Acceptance (not done):** a new no-context user test of the whole network-first rework.

### Authors' definitions (2026-12-22)
Lucas: default to BikeNetKit's own definitions, no switch (variations reviewed, not handed to readers). New run
`authors` built from raw OSM with the authors' filters (`build_tool_networks.authors()`): PBI tag rule for
protected (256 km in city), Fix streets = CARPBI (motorways in), Link streets = osmnx all_public (steps and
motorways in), Link order = largest_to_closest (their default). Link skips 25.2 km of pieces no street in the
city reaches (their default crashes on them). Export ships only `authors`; old runs stay on disk. Page:
protected layer carries w (1 = sidewalk/path open to bikes, lighter blue) and s (Link step, null = never seen);
connectedness counts protected + sidewalk classes (61% -> 80%); sidewalk preference removed, folded into route
styles (shared path/sidewalk: direct 1.05, balanced 1.6, cautious 1). Diff-vs-default view code removed.
Full record and remaining departures: `.claude/boulder-bikenet-assumptions-audit.md`.

### Network pane, steppers and ⓘ brought in line with the route panel (2026-12-24)
- **Network pane** uses the route panel's parts: the gray switch with one row per method (miles + ranking rule, "% connected" on the
  page's own metric), then a table for the picked method with the map's rank badges. Grow has a **Trips** column (what it ranks by).
  "Where it falls short" is the last step of each method's card (Notes view dropped, text shortened); source line under the table. No Done buttons: the title icons
  are the tabs. Every row has its own "▶ How it works" (one shared link under the switch read as an afterthought and hid that each method has its own card); watching one no longer switches the plan's method.
- **Steppers:** title + one or two sentences + one map stage; fixed height so Back/Next stay put; dots jump. Grow is now points + mesh ->
  **count trips** (mesh width = trips) -> build busiest first -> first pick (233 of 1,830 trips).
- **Trip counts:** `scripts/boulder_bikenet/mesh_trips.py` reruns GrowBikeNet 0.17.1 up to its ranking (edge betweenness, unnormalized) and
  writes `trips` on each Grow link, a third item on each `mesh_covered` pair, and `mesh_trips` into network.json. All 107 kept links match the
  saved run; the busiest dropped link has 196. `export_site_data.py` calls `add_trips`, so run mesh_trips.py before a full export.
- Link's stepper share (70% -> 100%) is LinkBikeNet's own and leaves out pieces no street reaches, so it differs from the page's % connected.
- **ⓘ** cut from ~250 to ~90 words: class definitions live on their dotted terms, method limits in the network pane. **Replaced 2026-12-24, next line.**
- **ⓘ is now Lucas's note, not a manual (2026-12-24):** why it exists, "all algorithms are wrong, but some are useful", not the City's plan, may have mistakes, map data's month,
  `/about#contact` for feedback (Reddit link to add once the post exists). Icon moved to the far right: the two working views sit together. How-to text cut (hover tips and the
  person button cover it; long-press on phones is no longer explained). **Connected** is defined under the algorithm rows, **Riding time** (10 mph + stops, signals, turns) on a
  dotted term in the ride table (Lucas approved that one change to the route panel).
- **Usage counts (2026-12-24, `stats.ts`):** Umami events, names only, each at most once per page load: plotted a ride; opened info / algorithms; opened / finished Grow, Fix, Link card
  (finished = reached its last step); used Grow / Fix / Link plan; used the Street View person; stayed 30 s / 2 min / 5 min (page in view). Never places or routes. They also give Umami a
  visit length: it measures first event to last, and this page is one page view. Test: `bikenet-stats-check.mjs`.
- **Homepage card + link preview (2026-12-24):** BikeNet is in `routes.ts` (no longer unlisted). Still = `public/og/boulder-bike-net.jpg` (`PREVIEW_URL=<dev server> npm run og -- --only=/2026/BoulderBikeNet`),
  hover video = `public/og/boulder-bike-net.mp4` (`node scripts/capture-bikenet.mjs <dev server> --card`): B dragged in a loop, the still is its first frame. Without `--card` it records
  the whole page for sharing. Encoder: `scripts/frames-to-mp4.mjs` (Playwright's Chromium; no ffmpeg here). Set `date` in routes.ts to launch day.
- Non-default plan names: "BikeNetKit's plan (gaps)" / "(pieces)", without "With", so the number fits the switch row.
- **Preview, then use (Lucas's pick):** algorithm rows only preview on the map; "Use this plan" under them makes it the plan (and turns the plan on),
  leaving the pane without it goes back to the one in use (`planTool` in App). Radio dots, a prompt, and naming the pick on the route panel
  ("Algorithm: Close the gaps · Change") were tried and dropped: he wants the route panel kept clean.
- Tests: `bikenet-methods-check.mjs` replaces fixlink-check and notes-check.
- The pane opens with a lede in the route panel's style and voice ("This panel compares three algorithms from BikeNetKit ... Where should we build new paths?"), replacing the bare question (Lucas).
- **Map key (Lucas, after user tests):** ⓘ dropped (each algorithm row has its own "How it works"); "next 0 mi" instead of "none yet"; fixed width in every state;
  the plan row has a checkbox, which **is** the Today/plan switch (a ride never follows hidden green paths), locked on in the network pane. Turning the plan on
  under 5 mi (`LOW_MI`) goes back to 20, otherwise the reader's miles stay.
- **Grow's card moves (Lucas, 2026-12-24: he missed step 2's widening the first time).** `growLayer.ts` (moved out of networkLayers.ts). Today's paths stay faint for the whole card
  (`faint`; they used to darken again on step 4, for no reason), they were the loudest thing on the map. 1: points land from the middle of town with one ripple each (not a constant pulse: that reads as "click me").
  2: every one of the 1,830 trips rides the mesh once as an orange dot (one, a few, the rest, ~8 s) and each line widens as dots cross it. Ends on the
  widened lines with no riders (a trickle after it read as "still playing", Lucas).
  3 and 4 swapped (his idea): the map zooms in, holds, then the busiest line turns green and bends onto its streets (replay stays zoomed in);
  it zooms back out slowly, holds, then the rest get built. `glide.ts`: 1.5 s in, 2 s out, redrawing the lines each frame (Leaflet's flyTo only stretches the canvas). 5: still (points
  that ripple beside numbered badges look clickable, Lucas).
  Last step of all three cards renamed "Potential shortcomings". Fix and Link otherwise unchanged. Reduced motion: end states only.
- **Wait and replay (Lucas: "I can either read the explanation or look at the animation"):** each moving Grow step frames the map, holds still for 2 s (`HOLD_MS`) on the previous step's end,
  then plays. The current step's dot is both progress (its ring fills over the step's `ms`) and replay; pressed during the wait it plays now. Not looped: constant
  motion fights the text, and steps 3 and 4 would keep undoing themselves. All three cards since the Fix/Link pass below.
- **Fix and Link move too (2026-12-24):** same frame / hold / play / replay. `fixLayer.ts`, `linkLayer.ts`, shared parts in `cardAnim.ts` (out of networkLayers/growLayer).
  - Fix: 2 draws one gap (Folsom St) before the other 8,478; 3 sends out 622 of FixBikeNet's real 1.47M rides (24 from one spot, 2 from each of the other 299), streets widen by
    the square root of the rides on them, then the 50 picks come in; 4 has no black outline. Today's paths faint, as in Grow. Data: `fix_rides.py` (replaces `export_site_data.fix_stages`;
    asserts all 50 scores and starts match the saved run; ~75 s; network.json +105 KB, +32 KB gzipped).
  - Link: 1 the biggest piece turns dark; 2 it pulses, then the first 28 links (all under 20 ft); 3 up to link 142; 4 link 143 (49 ft, Norwood) alone: 8.8 mi join, 88% -> 94%.
    One framing of north Boulder shows link and payoff together, so replay never moves the map. Shortcoming is now "only sees the next closest piece" (143rd of 189).
  - **Fix's spots cluster in south Boulder, and it's real:** FixBikeNet draws spots from all intersections, driveways included. OSM has 1,395 driveways mapped around Table Mesa
    (39.970-39.990, -105.268 to -105.240) and 786 in the rest of town, so that 10% of the street length gets 82 of 300 spots, and 5 of the top 10 picks are down there (tested 2026-12-24, 2 seeds each: with driveways 14-15 of 50 picks and 5 of the top 10 are south of 39.995; with driveway edges removed 2-3 and 0, and Ludlow St is no longer #1). On Fix's last step since 2026-12-24, in place of "rides start anywhere".
  - Test: `bikenet-fix-link-card-check.mjs`. 60 fps on desktop, 51+ at phone size with the CPU slowed 4x.
- **Card layout, all three (Lucas, 2026-12-24: 4+ text styles, is Close needed, is the play button in the right place):** "‹ Grow from what's there" both names the card and
  closes it (replaces the gray label + Close); replay lives in the step dots, so it no longer slides with the title's length; one text size (13px) under the panel title.
  The header's three icons close an open card too (before, the network icon and ⓘ did nothing visible).
- **Trip lengths:** "shortest" goes by street length, so `mesh_trips.py` also exports meters per link (`mesh_m`, fourth item of `mesh_covered`). The page's replay matches Grow's
  count on 147 of 171 links; the rest are ties between equally short trips (off by 20 at most), and the lines settle on Grow's own counts.
- Test: `bikenet-grow-card-check.mjs`. 60 fps on desktop; 51+ with a phone-size screen and the CPU slowed 4x.
