# BoulderBikeNet: assumptions audit (2026-12-22)

Where the page departs from what the BikeNetKit authors (ITU Copenhagen) built, and what each departure moves.
Every claim is tagged with how it was checked:

- **[code]** read in the source this session (file:line given)
- **[measured]** computed this session on the current data (OSM extract + Dec 22 rebuild)
- **[notes]** from earlier session notes, NOT re-checked: treat as unverified

The reference point is the authors' own definitions: `bikenetlib/osm.py` (`PBI_CUSTOM_FILTER`, `PBI_DICT`,
`PBI_DICT_SUB`) and each tool's default parameters, as installed (growbikenet, linkbikenet, fixbikenet from PyPI).

---

## Status (2026-12-22, later): the page now uses the authors' definitions

Lucas decided: default to the authors, **no switch** (variations get reviewed, not handed to readers).
Built as run `authors` (`build_tool_networks.authors()`, `run_bikenetkit.py authors`); the old runs are no
longer exported.

| Decision | Done |
|---|---|
| 1. Definition of protected | Authors' tag rule, tested on raw OSM (not our routing classes). Map, tools, connectedness and ride card all use it. Sidewalks/paths open to bikes drawn lighter blue, own row in the key and ride table. No switch. |
| 2. Ride card "% protected" | Now counts the same classes as the map and connectedness. |
| 3. Link order | Authors' default `largest_to_closest`. |
| 4. Motorways | In Fix's and Link's street networks (Fix: CARPBI filter; Link: osmnx `all_public`, steps included). |
| 5. Class label | "Sidewalk or path open to bikes" (was "Sidewalk, bikes allowed"). |
| Sidewalk route preference | Removed; folded into the rider preference ladder (2026-12-22): sidewalks open to bikes cost 1.3× at Any street falling to 1.0× at Paths at all costs, while painted lanes get dearer, so a route moves lane → sidewalk once and never back. |
| Multi-use paths (routing only) | Protected paths shared with people on foot (any cycleway/path unless OSM says foot=no or segregated=yes: 87% of protected length) stay protected on the map and in every count, but cost 1.1× at Any street falling to 1.0× at Paths first, so quick riders take a painted lane running beside one (30th St). Flag = bit 8 of graph.json edge flags (`route_test.shared_with_foot`). A cycleway with no foot tag counts as shared. |

Departures that remain, all forced or tiny:

| Departure | Why | Size | Source |
|---|---|---|---|
| Link skips pieces no street inside the city reaches | LinkBikeNet's default order crashes on them (`get_underway_connections`, path None) instead of dropping them as it does pieces with no candidates | 25.2 km of 256, mostly open-space trails N/NE of town (Eagle Trail, LOBO Trail, Boulder Reservoir) | [measured] |
| Fix and Grow see 225 of 256 km | Not ours: their own downloads keep only the largest connected piece inside the city boundary (`retain_all=False`) | 31 km | [code `fixbikenet/utils.py:142`, measured] |
| CARPBI's `motor_vehicle!=no` / `motorcar!=no` not applied | The OSM graph cache doesn't keep those tags | not sized; few roads expected | [code] |
| "In the city" = way touches the boundary | osmnx clips by node | edge-of-city ways only | [code] |
| Connectedness counts our routing classes protected + sidewalk | Same ways as the authors' rule except 0.3 km of cycleway tagged `bicycle=dismount` | 0.3 km | [measured] |

Results on the authors' network [measured]: protected 256 km in the city; connected today 61% → 80% with Grow's
20 mi (page); Link starts at 69.8%, 189 connections, 80% after 109 (1.8 mi), 56 of them under 10 m (paths that
almost touch); Fix top 3 Ludlow St, Tantra Dr, Arapahoe Ave, worst detour 2.2× straight line; Grow's first link
13th St / High St, 0.7 mi.

The sections below describe the page **before** this change and are kept for the record.

---

## The short version

1. **Our default network is not the authors' network.** Their definition of protected counts any footway, path or
   pedestrian way tagged `bicycle=designated|yes|permissive`. Ours drops those to "Sidewalk, bikes allowed". That's
   53 km, a fifth of what they'd count (stock 256 km, ours 203 km). Our "+ shared sidewalks" setting (256 km) is
   effectively their definition, and it's the one we hid. [code, measured]
2. **The ride card's "% protected" counts sidewalks; the map, the tools and the connectedness number don't.** So the
   page uses two definitions at once, and the label hides it. [code]
3. **Link runs a non-default order** (`largest_to_second`; the authors' default is `largest_to_closest`). [code]
4. Several smaller departures (motorway left out of Fix's and Link's streets, cycleways marked dismount, our own
   connectedness number) are listed below. Most move little; each is sized where I could.

---

## 1. What counts as protected

Authors: `highway=cycleway|living_street`; `highway=path|pedestrian|footway` + `bicycle=designated|yes|permissive`
(not `access=private`); `cyclestreet=yes`; `bicycle_road=yes`; any `cycleway*=track|opposite_track`.
[code: `bikenetlib/osm.py:54-75`]

Ours ("bike" baseline, the page default): same tag test (`audit_osm_tagging.categorize`), then footways and
pedestrian ways, and paths not tagged `bicycle=designated`, become "shared path/sidewalk" and are left out.
[code: `scripts/boulder_bikenet/route_test.py:129`, `build_tool_networks.py:37`]

| What the authors count and we don't | km in city | Example (OSM) | Source |
|---|---|---|---|
| Footway (sidewalk/walkway), `bicycle=yes` | 20.2 | [way 211160374](https://www.openstreetmap.org/way/211160374) | [measured] |
| Footway, `bicycle=designated` | 16.4 | [way 1559358713](https://www.openstreetmap.org/way/1559358713) | [measured] |
| Path, `bicycle=yes` | 10.4 | [way 33869596](https://www.openstreetmap.org/way/33869596) | [measured] |
| Path, `bicycle=permissive` | 2.2 | [way 130038286](https://www.openstreetmap.org/way/130038286) | [measured] |
| Crosswalk drawn as its own way, `bicycle=designated` | 1.8 | [way 1428450618](https://www.openstreetmap.org/way/1428450618) (Link #6) | [measured] |
| Crosswalk drawn as its own way, `bicycle=yes` | 1.4 | [way 1013958207](https://www.openstreetmap.org/way/1013958207) | [measured] |
| Footway, `bicycle=permissive` | 0.8 | [way 129842884](https://www.openstreetmap.org/way/129842884) | [measured] |
| Cycleway tagged `bicycle=dismount` (we class it "dismount") | 0.3 | [way 73680838](https://www.openstreetmap.org/way/73680838) | [measured] |
| **Total** | **53.4** | stock 256.0 km vs ours 202.6 km; our "shared" 255.7 km | [measured] |

Other rules in this layer:

| Rule | Authors | Ours | Effect in Boulder | Source |
|---|---|---|---|---|
| Street with a cycle track in one direction only | Whole street counts | Counts only if every rideable direction is protected | 0 km | [code `build_tool_networks.py:73`, measured] |
| `living_street` | Protected | Protected (same) | none | [code] |
| Crosswalk drawn as a point on a cycleway | Path continues | Path continues (same) | 343 such crossings, 278 unsignalled | [measured] |
| Crosswalk drawn as its own footway way | Protected if tagged for bikes (25 of the 59 that join two paths) | Breaks the path (all 59) | 17 of Link's 159 picks; 9 of Fix's 50 gaps | [measured] |

Also a labelling problem: the page calls the whole "shared path/sidewalk" class "Sidewalk, bikes allowed"
(`style.ts:15`), but 12.6 km of it is paths (`highway=path`), not sidewalks. I haven't checked what those
paths are on the ground. [code, measured]

**Effect on the tools, measured on the runs we have:** Link's own "in one network" starting share is 39.6% on our
network vs 63.0% on the shared (≈ authors') network. [measured, Link output `lcc_share`] Fix was never run on the
shared network (earlier notes say it took ~3 h a run [notes]).

## 2. Tool settings vs the authors' defaults

| Tool | Setting | Default | Ours | Why we changed it | Source |
|---|---|---|---|---|---|
| Link | `link_strategy` | `largest_to_closest` | `largest_to_second` | Default crashed on the old OSM-tag networks; it runs now (80% after 138 links / 6.4 mi vs 17 / 8.5 mi) but the page kept the old one | [code `run_bikenetkit.py:71`, `linkbikenet.py:47`; measured] |
| Grow | `existing_network_spacing` | `None` (grow from scratch) | `"auto"` (grow from existing paths) | A documented option of theirs, not a default; it's what "Grow from what's there" means | [code `run_bikenetkit.py:63`, `growbikenet.py:35`] |
| Grow | crash snap distance | 500 m | 100 m | Matches Fix's 100 m; affects only the hidden crash runs | [code `run_bikenetkit.py:54`] |
| Fix | gap length 20–800 m, 50 gaps, radius 2500 m, 300 random nodes | — | all default | — | [code `fixbikenet.py:48-52`, `settings.py:30`] |
| all | bikenetlib tag bug (`extend` on a string drops bike tags) | bug present | patched | Without it the tools saw 95 of ~205 km of protected path [notes] | [code `run_bikenetkit.py:33`] |

## 3. The street network we hand the tools

Fix and Link get our own street files instead of their OSM download; Grow gets our protected network but downloads
its own streets. [code `run_bikenetkit.py:60-77`]

| Rule | Authors' download | Ours | Effect | Source |
|---|---|---|---|---|
| Motorways | In the car network | Dropped (also `steps`, `construction`…) | 11.7 km (Denver–Boulder Turnpike) missing from Fix/Link streets | [code `route_test.py:46`, measured] |
| Trunk roads | In | In since today; dropped until Dec 21 | Was the Harvard Lane loop | [measured] |
| Trunk with `bicycle=no` | In | Dropped | not sized | [code `route_test.py:155`] |
| Riding against one-way traffic | Graph made undirected | Allowed only with a contraflow lane (13 of 24 edges) | small | [code `route_test.py:163-181`] |
| Area | Their city boundary query | City boundary + 1 km, biggest connected piece | not sized | [code `build_tool_networks.py:93-97`] |

## 4. Numbers and labels on the page

| On the page | What it counts | Matches the tools? | Source |
|---|---|---|---|
| Map "Protected paths today" | Our "bike" baseline (no sidewalks) | Yes | [code `export_site_data.py:202`] |
| Ride card "Ride X% protected" + table column | Protected **plus** "Sidewalk, bikes allowed" | **No**: the only place sidewalks count | [code `RoutePanel.tsx:52,194,336`] |
| Today → plan "connected" (43% → 70%) | Protected class only, union-find on our routing graph | Same classes, but our own metric; Link's own number for today is 39.6% | [code `routing.ts:255`] |
| Green plan on a ride | Tool picks matched to our edges: ≥70% of an edge within 8 m | Approximation; 8 of 783 picks match no edge | [code `export_site_data.py:268`, measured at export] |
| Sidewalk preference (Road / Sidewalk) | Route cost only | Tools never see it | [code `routing.ts:97`] |
| Rider preference (5 stops: Any street, Bike lanes, Quiet streets, Paths first, Paths at all costs; replaced direct / balanced / cautious, then a one-dial formula, 2026-12-22) | Our own cost multipliers, one column per stop from a rule of thumb; more stressful classes rise at least as much as calmer ones each step (asserted) | BikeNetKit has no router: entirely ours. "Big street" (primary–tertiary, trunk) stands in for busy/fast: OSM rarely has speed limits | [code `route_test.py` LADDER/STRESS] |
| Budgets: Grow 20 mi, Fix 50, Link all | Presentation choices | — | [code] |

---

## Decisions for Lucas

1. **Default definition of protected.** Closest to the authors: use theirs (count bike-tagged sidewalks, paths and
   crosswalks), with a switch to the strict reading. Or keep ours as the default and offer theirs as the switch.
   Either way the switch should drive the map, the tools' plans, the connectedness number **and** the ride card
   together, so there's one definition on screen at a time. Costs: Fix on the authors' network has never been run
   (~3 h a run [notes]); Grow and Link runs already exist.
2. **The ride card's "% protected".** Whatever decision 1 says, it should count the same classes as the map.
3. **Link order.** Switch to the authors' default (`largest_to_closest`), or keep `largest_to_second` and say why.
4. **Motorways in Fix/Link streets.** Put them back to match the authors (Fix could then propose gaps along the
   turnpike), or keep them out and note it.
5. **"Sidewalk, bikes allowed" label** covers 12.6 km of paths. Rename the class or split it.

Suggested rule for future switches: one switch per assumption that changes the tools' input (sidewalks is the only
one that moves more than a few km today), defaults matching the authors, everything else fixed and documented here.
