# I-70: CDOT capacity band — gameplan

Written 2026-11-04 for a fresh context. Branch `i70-widgets` (worktree `../MarginalData-i70-widgets`,
dev server :5173). That worktree has other uncommitted work (BrakeWave, PopVsWeekend, a FlowVsSpeed
edit): don't commit it along with this change unless Lucas says to.

## Goal

Give readers a "the road is full here" reference on charts with a vehicles-per-hour axis. Keep it
simple: **one red region per counter and direction**, using CDOT's own published capacity numbers. Don't
re-derive anything from our data, and draw no yellow/orange free-flow or LOS bands.

## Source

I-70 Mountain Corridor PEIS, Travel Demand Technical Report (Aug 2010), Appendix A, Tables A-21–A-26,
"Existing (2000) Capacity". URL:
https://www.codot.gov/projects/i70mountaincorridor/2010-revised-draft-peis/TechnicalReports/Volume%201/V101Travel_Demand-CD.pdf

CDOT's definition (p. A-45): capacity = the LOS E/F boundary, "the greatest number of vehicles
consistently able to use a roadway segment in 1 hour. Traffic volumes greater than this value should be
expected to be unstable; stop-and-go conditions can occur at any time." Values are vehicles per hour,
all through lanes, one direction. They already include trucks/RVs, grade, tunnel shoulders, weekend
(unfamiliar) drivers and winter weather. The units match the OTIS hourly counts, so no conversion is
needed.

## Numbers

**Selection rule:** use the lowest CDOT capacity between the counter and the last on-ramp upstream of it
(in the direction of travel). Traffic can't join after that point, so this is the most the counter can see
sustained. For Twin and Genesee it's just the stretch the counter sits in. For the Tunnel EB, CDOT itself
ties the EJMT counter to this row (Table A-19: "the two-lane section just east of merge controls
capacity").

Each band runs from the lowest to the highest of CDOT's three day types (winter weekend / summer weekend /
summer weekday).

| Counter (OTIS id, location) | Dir | PEIS row | Winter wknd | Summer wknd | Summer wkdy | Band |
|---|---|---|---|---|---|---|
| Tunnel 000106, at EJMT | EB | Lane Drop–EJMT, MP 213 | 2,400 | 2,850 | 2,700 | 2,400–2,850 |
| Tunnel 000106 | WB | Loveland Pass–EJMT, MP 216 | 2,430 | 2,630 | 2,440 | 2,430–2,630 |
| Twin Tunnels 000120, E of exit 241 | EB | Twin Tunnels, MP 242 | 3,420 | 3,430 | 3,570 | 3,420–3,570 |
| Twin Tunnels 000120 | WB | Twin Tunnels, MP 242 | 3,420 | 3,430 | 3,570 | 3,420–3,570 |
| Genesee 000107, E of exit 254 | EB | Genesee–Lookout Mtn, MP 255 | 5,380 | 5,400 | 5,360 | 5,360–5,400 |
| Genesee 000107 | WB | Lookout Mtn–Genesee, MP 255 | 4,720 | 4,490 | 4,200 | 4,200–4,720 |
| Berthoud 000223 (US-40) | both | none (US-40 is not in the PEIS) | — | — | — | **no band** |

Correction: an earlier chat reply gave Genesee as 4,900 / 5,860. Those come from the Chief Hosa
segment (MP 253), which is west of the counter. The table above is the right one.

Sanity check against the observed hourly ceilings (in memory): Tunnel WB ~2,300–2,450 (band 2,430–2,630 ✓),
Tunnel EB ~2,900–3,000 (just above the band; the PEIS's own 2000 high was 2,869), Twin pre-2015 30th-highest
hour ~3,437 ✓, Twin EB 2016+ ~4,000–4,300 (above the band: that's the express lane, see the note),
Genesee WB 6am spike 4,494 ✓.

## Lane changes: Lucas's call

Use the 2000 numbers for every year and say plainly that they're general guidance. As far as we know, only
Twin Tunnels changed: tunnels widened ~2013–14, the EB peak-period express lane opened 2015-12-12 and the
WB one in July 2021 (the WB lane runs MP 243 → exit 232, so it passes the counter). Tunnel and Genesee
have no known changes. So the caveat can name Twin specifically.

Draft note text (one line under each chart that shows the band):

> Red: CDOT's estimated capacity for this stretch, the most vehicles an hour it can carry before
> stop-and-go traffic becomes likely (I-70 Mountain Corridor PEIS, 2010, from 2000 conditions; the
> range covers winter weekends, summer weekends and summer weekdays). General guidance only: at Twin
> Tunnels, a tunnel widening and peak-period express lanes (eastbound 2015, westbound 2021) have
> added room since.

For Berthoud, swap in: "CDOT hasn't published a capacity for US-40 here, so there's no red band."

## Implementation

1. **`src/2026/I70Crossfilter/capacity.ts`**: the table above as data,
   `CAPACITY: Partial<Record<CounterId, Record<Direction, { lo: number; hi: number }>>>`, with a short
   source comment and the selection rule. Put it in `I70Crossfilter/` because the widgets already import
   their types and data from there.
2. **Crossfilter hero `HourChart.tsx`** (y = average vehicles/hour by hour of day): add a `capacity` prop.
   Draw one `<rect>` from y(lo) to y(hi), plus a lighter tint from y(hi) to the plot top, so anything above
   the band also reads as over capacity. Draw it behind the curves with a small right-aligned label
   ("CDOT capacity 3,420–3,570").
   - **Y-domain (decided 2026-11-04):** a stable axis per counter that doesn't move with filters or
     the direction toggle, which Lucas sees as a plus for comparisons. Top = the larger of the two
     directions' `hi` × ~1.15, rounded with `.nice()`, so the band sits just under the top. Grow only
     if a drawn curve would go above it (rare for averages; check Twin EB 2016+ busy-day groupings).
     Berthoud (no band): fall back to a fixed top from its unfiltered max. Quiet filters sitting
     low and flat is accepted.
3. **DailyVsPeak** (x = busiest hour): same band, vertical. Hide it for "Both ways" (CDOT's capacities
   are per direction; the two peaks happen at different times, so summing them means nothing) and say
   so in the note. Keep the x-cap at the 99.95th percentile, but extend it to at least hi × 1.15
   (same rule as the hero) so the band fits.
4. **Note line**: shared component or string in `capacity.ts`, rendered under each chart, with a
   counter-specific variant (Twin gets the lane sentence, Berthoud gets the "no band" sentence).
5. **Tokens**: one red in the shared token set (`widgets.css` / crossfilter `App.css`), light mode only
   (memory: no dark-mode CSS). Fill at ~0.18 alpha for the band and ~0.08 for the area above it. Check
   it doesn't clash with the direction hues; check with the dataviz skill's validator.
6. **Smoke test**: extend the existing crossfilter/widgets Playwright smoke tests (see the `tests/`
   scaffold, memory `feedback_playwright_testing`). Check the band renders for Tunnel/Twin/Genesee, is
   absent for Berthoud, and is hidden for "Both ways" in DailyVsPeak.

## Out of scope (for now)

- Yellow/orange LOS or free-flow bands (Lucas: keep it simple).
- Per-era capacities measured from our own counts.
- PoC `I70Traffic/DailyCurves` (four counters on one chart, so four bands would clutter it), RoadStrip,
  TravelTime, PopVsWeekend (daily totals), and the synthetic lane widgets (FlowVsSpeed, TwoCounters,
  BrakeWave). Could revisit: BrakeWave could show Twin's per-lane ~1,710–1,785.
- Copper Mountain (PoC only): we didn't pull its PEIS row (Vail Pass stretch).
