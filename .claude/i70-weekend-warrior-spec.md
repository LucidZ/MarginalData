# I-70: "The evolution of the winter weekend warrior" — scrollyteller gameplan (v3: 3 charts × 3 lenses)

Rewritten 2026-11-12 for a fresh context. History: v1 (2026-11-09) = five beats with separate charts; v2
(same day) = one hero chart played back by season with highlights; **v3 (2026-11-12, Lucas) = the same
three lenses repeated over three charts**, so the reader learns the pattern once and the story is easy to
follow. Transitions between steps are deliberately NOT designed yet: get the beats right first.

## Where things are

- Branch `i70-widgets`, worktree `../MarginalData-i70-widgets`, dev server :5173 (node_modules symlinked).
  Don't merge or deploy without asking. v3 is **uncommitted** as of 2026-11-12 (Lucas hasn't asked for a commit).
- Story route (unlisted): `/2026/I70Widgets/WeekendStory`. Files in `src/2026/I70Widgets/WeekendStory/`:
  - `lensData.ts`: charts, lenses, 3am→3am series, per-season facts (`season()`, `buildFacts()`).
  - `LensChart.tsx`: the story's chart (HeroChart stays as-is for the HeroCurve widget).
  - `steps.tsx`: step list + copy. Copy numbers are computed from `Facts`, so they follow `last`.
    Also `cellText()` (one line per 3×3 cell) and the closing `SummaryTable`.
  - `index.tsx`: shell, 3×3 tracker above the chart, readout, key, footnote.
  - `useStepProgress.ts`: copied from VoterAge.
- Styles: `widgets.css`, `.i70s-*` (v3 tokens on `.i70s-root`: `--now #0f8a5f`, `--then #7cc9a8`,
  `--gold #e0a11c`, `--gold-ink #a97407`; greens/gold borrowed from Shape of the Electorate).
- Smoke test: `BASE_URL=http://localhost:5173 node tests/i70-weekend-story-smoke.mjs` (checks every step's
  season/chart/lens, that only that lens's gold layer draws, the tracker cell, the scrub, drift note, no
  h-scroll, no console errors; screenshots in `tests/screenshots/`). Passing 2026-11-12.
- Data: `public/data/i70-crossfilter/{days.json, hours.bin}` via `src/2026/I70Crossfilter/useData.ts`;
  profiles from `HeroCurve/heroData.ts` `buildProfiles(ds, "raw")` (single seasons, no smoothing).

## Rules carried over

- Eisenhower Tunnel (000106) only. Jan–Mar, `complete`, not `closure`, holiday not in mlk / presidents /
  xmas_ny. WB above the axis, EB below.
- **"Today" = the latest season on its own (2026, a thin-snow year), "1996" = 1996 alone.** Lucas's
  uncommitted change before v3 switched from the 3-season smooth to raw. 2025 gives the same findings
  (checked); if "today" changes, copy numbers update by themselves, but re-read the qualitative claims.
- No capacity band anywhere in the story (Lucas, 2026-11-09).
- Saturday DID grow; the story is "grew AND spread", never "didn't grow".
- At most 1996 + today on screen during the lenses; trail only during the one scrub.

## The structure

Three charts, each read through the same three lenses, gold marking the lens being read:

| | Busiest hour | Total cars | Net up the hill |
|---|---|---|---|
| **Saturday** | gold dots per direction | gold fill between 1996 and today | gold running WB − EB from 3am |
| **Fri–Sun** | same, per day | same + per-day % row | same + per-day net row |
| **Wed–Tue** | same, per day | same + per-day % row | same + per-day net row (today only) |

- **Every chart runs 3am to 3am** (Saturday = Sat 3am → Sun 3am; Wed–Tue = Wed 3am → next Wed 3am).
  A day's net = change of the running line over its own window; night stragglers count with their day.
  Day separators sit at 3am. Totals are 3am→3am too, so they differ by a few hundred from midnight totals.
- Encodings: today solid dark green 2.5 px, 1996 dashed pale green. Peak: filled gold dot today, hollow
  1996; labels on today's dots (phones / multi-day: only each direction's top) and 1996's top per direction.
  Total: gold fill where today > 1996, pale gold where lower. Net: right-hand gold scale fitted to the two
  seasons shown (a scale fixed over all seasons got flattened by 2017's WB over-read).
- 3×3 tracker above the chart (desktop only): current cell outlined gold, reached cells show `cellText`.
  The last step repeats it as a table in the step card.

## Steps (12)

0. One winter Saturday: today alone. 1. Rewind to 1996, scrub 1996 → today with trail.
2–4. Saturday · peak / total / net (step 2 opens with the one-paragraph "three ways" how-to).
5–7. Fri–Sun · peak / total / net. 8–10. Wed–Tue · peak / total / net (step 10 notes the line ends
~+2.7k instead of 0 because of the WB lean). 11. Summary table + link to HeroCurve.

## Verified numbers (1996 vs 2026, single seasons, 3am→3am, as the story computes them)

From the query script (session scratchpad `three_lenses.py`, not kept; same filter, midnight-based days,
so totals differ slightly from the chart's):

- **Saturday.** Total 33.1k → 43.2k (+30%). WB busiest hour 1,909 at 8am → 1,663 at 11am (lower; the WB
  peak is a flat plateau, so its hour jumps between seasons: 7am in 2019/2025, 11am in 2026). EB busiest
  4pm 1,949 → 2pm 2,085 (+7%). Net +1,652 → −683: Saturday used to add people to the mountains, now
  more go home than up. (Saturday EB includes Friday arrivals going home, so this is NOT "% of Saturday
  visitors who stay"; say "added to the mountains that day".)
- **Fri–Sun.** Total +37%: Fri +48%, Sun +34%, Sat +30%. WB busiest hour moved from **Sat 8am (1,909)**
  to **Fri 4pm (1,894)**; Friday's WB peak was 1,258 in 1996. Net: Friday +3,679 → +6,702.
- **Wed–Tue.** Week +48% (164k → 243k). **Mon–Thu +61% (+44.7k/week) vs Fri–Sun +37% (+33.6k)**: the
  midweek added more cars than the weekend. A Wednesday today (≈28.4k) ≈ a 1996 Friday (≈27.5k).
  Busiest hour per day: Sat +7%, Sun +8%; Mon–Thu +28–40%. Net: Thu +911 → +3,825, Fri +3,679 → +6,702,
  Sat +1,652 → −683, Sun ≈ −5.9k → −6.3k, Mon ≈ −1.2k both years (2025: −1.9k; 2019: −3.7k).
- Pooled 1996–97 vs 2024–26 tells the same story (Sat +28%, week +52%, Mon–Thu +65% vs Fri–Sun +40%).

## Known data caveats

- **WB lean:** a full week should net ~0 but ends +2.7k (2026), +2.8k (2025), −1.4k (1996): Tunnel WB
  reads ~2% above EB since ~2014. Per-day nets are biased ~+400/day. Saturday's flip is bigger than that;
  single-digit-% net claims are not. Lucas said "don't do anything" about balancing on 2026-11-10; now that
  net is a third of the story, it's worth asking again (option: scale each week so it nets to 0).
- 2017 Feb 1–Apr 20 Tunnel WB over-reads ~13% (only matters in the scrub).
- 2006–2010 WB clock drift: drawn during the scrub with an asterisk note.

## Open questions for Lucas

- **Title/framing:** midweek grew faster than the weekend. Still "weekend warrior", or "every day is
  becoming a weekend"?
- Spring break (mid-March weekdays) in or out? It matters more now that the Wed–Tue total is a headline.
- Sunday EB busiest hour moved from 3–4pm to **10–11am** in 2019, 2022–23, 2024–26 (2,316 in 2026). Visible
  as a gold dot on Fri–Sun / Wed–Tue. Not yet checked against Twin Tunnels; verify before copy mentions it.
- Balance the WB lean for the net lens? (see caveats)
- Peak lens readout still shows totals; give it its own readout?
- Phones: tracker hidden; the chart is 270 px high; Wed–Tue peak labels are only the tops. Review.
- Transitions (later): e.g. lens layers fading in, span widening in place.

## 2026-11-13 decisions (`08c22eb`, pushed on `i70-widgets`)
- **Holidays kept.** Profiles now average every complete, closure-free Jan–Mar day, holiday weekends included (MLK, Presidents', Jan 1–2 were skipped before). Shared `heroData.ts`, so HeroCurve changes too. Effect: Wed–Tue weekend peak +8% → +3%, Mon–Thu +40% → +36%; Sat net 1996 +1,929 → 2026 −177; Fri +4,014 → +6,278; Mon 2026 −1.2k → −2.2k. No conclusion flips. Step 1 copy now says "January to March".
- **Net is daily on both Fri–Sun and Wed–Tue.** A whole-week running net was tried (`?net=week`): 2026 peaks ~+15k Sat midday vs ~+8k 1996, but the week ends at +2.7k (2026) / −1.4k (1996), so ~4k of the peak gap could be drift. Rejected. Fri–Sun net copy now introduces the 3am reset; the Wed–Tue copy just says it still resets. Readout "filled by" lists only days with a positive net.

## 2026-11-23: net cut, "Friday or Monday off?" section + two-trip sandbox (`d204a56`, pushed on `i70-widgets`, not merged)
- **Cut:** all net-up-the-hill machinery (hourly net / stacked waterfall / Friday net step / Wed–Tue net) and the two Wed–Tue "weekend grew X% vs rest of week Y%" steps. Lucas: net and cumulative numbers add noise, don't explain the story. `flow`/`play`, `netSeries`, `dayNet`, the Wed–Tue chart and the right-hand net scale are gone from LensChart/lensData. HeroCurve's own net toggle is untouched.
- **Kept as is:** steps 0–9 (1996 Saturday through "busiest hour home is now Sunday 11am"). That step now zooms Fri–Sun → Thu–Mon.
- **New beats (Thu–Mon chart, hours taken from the data):** 10 "which day should you take off?"; 11 Thu vs Fri at Friday's busiest westbound hour (2026: 4pm, 1,400 vs 1,892, 26% fewer); 12 Sun vs Mon at Sunday's busiest eastbound hour (11am, 2,212 vs 1,371, 38% fewer, "the bigger of the two savings"); 13 holiday Monday 11am = 2,212, about as many as an ordinary Sunday (gold holiday line over Sun+Mon, legend entry); 14 since 1996 Thu 4pm 655→1,400 (more than doubled), Mon 11am 810→1,371 (+69%), 1996 pale bars.
- **Holiday weekends:** MLK + Presidents' Day, Thu before → Tue after, pooled over 3 seasons (2024–26; 1996–98 for 1996) because 2 a season is too thin. Ordinary averages still include holidays (same profiles as the rest of the story).
- **Sandbox `TripCompare`:** trip A (gold) / trip B (blue `--b`), each up day Thu/Fri/Sat + hour, home day Sun/Mon + hour (5am–10pm), toggles Ordinary / MLK-Presidents' weekend and 2026 / 1996; verdict line per direction ("A meets 38% fewer"). Defaults A = Thu 4pm / Mon 11am, B = Fri 4pm / Sun 11am. Holiday mode flips it: Sunday 11am 1,780 beats holiday Monday 2,212.
- **No CDOT slowdown/capacity line**, on purpose: those thresholds don't match how drivers experience it (the jam forms at the downstream 3→2 lane drops, and the tunnel count tops out at what gets through). All comparisons are relative between hours; the footnote says counts ≠ travel time and the hour = reaching the tunnel.
- Smoke test `tests/i70-weekend-story-smoke.mjs` rewritten (15 steps, 2 zooms, sandbox checks); passes at 1000px and 390px.

## 2026-12-04: storm beats + weekend finder replace TripCompare (`aa285b3`, pushed on `i70-widgets`, not merged)
- **Why:** averages hide the chaos of specific events. Lucas: one more real example beyond MLK, then let readers look up real days instead of averages; the finder replaces the trip planner.
- **Two storm beats after the holiday-Monday step (now 14–15; "quiet days" is 16, opening "Back to the averages:").** MLK weekend 2024 (Thu Jan 11, constant `STORM_THU` in `realData.ts`), drawn as recorded (green) against the pooled 2024–26 holiday weekend (dashed), Thu–Mon scale held at the story's. 14: 16½" at Dillon Fri 8am → Tue 8am; Sunday 10am–3pm eastbound about 1,000/hr against 1,800 on a typical holiday Sunday (gold bars). 15: Monday shut hours shaded (hours with < 50/hr both ways = 1–4pm, three hours), then 5–10pm eastbound 55% more than a typical holiday Monday (gold bars). Hour ranges are constants; every number is computed. Pooled holiday average drops the closure Monday itself (closure flag).
- **Rejected angle:** "Sunday never peaked": the pooled holiday Sunday is a ~1,800/hr plateau 10am–4pm, so it has no sharp peak either. Also rejected quoting single hours (9pm 1,244 vs 306 = 4×) as cherry-picking; copy uses means over hour ranges.
- **`WeekendFinder` (replaces `TripCompare` + `ClockPanel`, both deleted with their CSS):** any real Thu–Mon, all year (whole year fine; baseline handles season), green = the weekend, dashed = typical day of the same weekday/month/year (complete, no closure flag, holiday code 0). Shortcuts computed from data: busiest on record (Jun 29–Jul 3 2017), snowiest (Dec 21–25 2017, 23"), MLK 2024 storm, latest New Year's, latest Fourth of July, latest closure. Previous/next week, date input snaps to Thursday on/before. Fixed y-scale = 99.99th pct hourly × 1.08 (2017-03-31 EB has a bogus 5,625), stretched only for a weekend past it. Day cards under each day: snow 8am→8am, holiday name, "Likely closure", "Missing hours", "Westbound reads ~13% high" (Feb 1–Apr 20 2017). No totals or % in the finder (counts ≠ time in traffic).
- **LensChart:** missing hours (NaN) break the step line/bars; `valueLabel` prop; gap highlight `windows` (shaded separately from gold ranges); `chartYMax` exported. Window style now dark 10% (was gold 8%, unused elsewhere).
- Smoke test updated (17 steps; storm steps season 2024, step 15 one window; finder shortcuts/next/date/gaps no NaN); passes at 1000px and 390px.
- **Backup example if a second is wanted:** Sun Mar 3 2019 (WB 1,816 at 7am → 6/1/8 cars 11am–1pm → 1,315 at 6pm), or Christmas 2017 storm (finder's snowiest).
- **1996 dashed line dropped on the day-off beats (10–13)** via step flag `noThen`: they compare hours within today, so 1996 only competed with the gold bars. It comes back at 16 ("since 1996"); it disappears as the Fri–Sun → Thu–Mon zoom starts. Test checks `data-pin`.
- **Storm beats re-encoded (Lucas: 13→14 felt abrupt):** green stays "an average" (now the pooled holiday weekend, which step 13 had just introduced as the gold line), gold = the real storm weekend as a line (`eventLine` in LensChart). Highlights on the storm steps are shaded windows only (`kind: "window"`): 14 = Sun 10am–3pm, 15 = shut hours + Mon 5–10pm. Gap morph: 13→14 first half eases green ordinary-2026 → holiday avg, second half draws the storm line left to right; 15→16 reversed, then 1996 + step-16 picks return. Highlights off only while the morph runs (t < 1). Not built (offered): step 14 draws the storm only through Sunday, step 15 adds Monday.
- **Final "quiet days filling up" beat dropped** (Lucas: don't go back to averages at the end); the story now ends on the storm closure beat, then the finder. The 15→16 storm morph-out code stays (generic) but no longer runs.
- **New beat 10 (after the Fri–Sun → Thu–Mon zoom, before "Plenty of skiers…"):** "And the weekend is spilling over. Since 1996, Friday to Sunday traffic grew 35%, but Thursday and Monday grew 63%" (both ways, 3am–3am day totals, 2026 vs 1996; gold = today's Thu + Mon bars, 1996 dashed still on). 1996 now drops at step 11, not mid-zoom. Story is 17 steps (0–16); storm = 15–16.
- **New beat 11 on Wed–Tue (`week` chart back in the story):** step 10 zooms Thu–Mon → Wed–Tue; 11 = "Over the whole week, Monday to Thursday traffic grew 58%: a winter Wednesday now carries about as many cars as a Friday did in 1996" (Wed-today vs Fri-1996 clause only printed when within 8%; gold = Mon–Thu bars, 1996 dashed); 11 zooms back in to Thu–Mon (new zoom-in: drawn on the wider chart with t running 1 → 0; day names outside the target fade). 1996 drops at step 12 ("Plenty of skiers…"). Story = 18 steps (0–17); storm = 16–17. Week's last night (Tue→Wed 0–3am) reads the average Wednesday's early hours.
- **Storm beats rewritten as three short ones (Lucas: wordy, not interesting; asked about totals / fewer cars ≠ better).** Eastbound 3am–3am totals vs pooled holiday avg: Sun+Mon 28.8k vs 45.2k (36% fewer); Mon 12.3k vs 24.5k; **Tue 23.6k vs 15.9k holiday Tue ≈ 24.5k holiday Mon** ("Tuesday became the holiday Monday"); Sun–Tue still ~14% short overall, so copy says "many waited it out", not "all". Beats: 16 snow only (gold line draws in, no other highlight); 17 "Over Sunday and Monday, 36% fewer cars headed home. Not because the drive was easy: on Monday the tunnel closed for three hours." (shut hours shaded); 17 zooms Thu–Mon → new `thuTue` chart; 18 "Many waited it out. On Tuesday, 23,600 cars headed home, about as many as on a typical holiday Monday." (Tuesday shaded). Dropped: Sunday-midday 1,000 vs 1,800 and Mon 5–10pm +55%. `realWeekend` now reads Thu–Wed (7 days); LensChart `yMax` now fixes every chart incl. mid-zoom. Story = 19 steps (0–18).

## 2026-12-08: counter aside after "which day should you take?" (`06f4cd3`, pushed on `i70-widgets`, not merged)
- **Why:** the day-off beats read counts as "an easier drive"; Lucas wanted the question asked first, then an honest "this isn't the data set for that" interjection.
- **Four new steps after step 12 (story = 23 steps, 0–22; picks now 17–19, storm 20–22):** 13–15 swap the pinned chart for `CountLanes.tsx` (FlowVsSpeed cut down to 60/30/10 mph lanes, story palette: green cars, dark counter line, gold on what's being read), step flag `lanes: "count" | "tally" | "time"`; 16 back on the Thu–Mon chart, no highlight, bridge line ("What they can tell you is how many people pick the same hour you do"). Lane flow = CDOT tunnel winter-weekend capacity / 2 lanes = 1,200 (from `I70Crossfilter/capacity.ts`). Sim runs at 2x; tally restarts when the aside mounts. Chart/lanes swap = 300ms fade (`.i70s-swap`).
- Smoke test: EXPECT gains a lanes column + canvas-drawn check; ZOOMS 17→21, STORM_IN 15→19. Passes at 1000px and 390px.

## 2026-12-08: one visual grammar + "today" = 2024–26 (`2c7b418`, pushed on `i70-widgets`, not merged)
Lucas found colors meant different things per section (green = 2026, then holiday avg; gold = callout, then holiday avg line, then one weekend) and the dark green outline + gold line read as spaghetti. Decided grammar, now in LensChart/widgets.css header comments:
- **Light green fill, no outline** = the average being read. `--now-fill` darkened to `#b8dfca`; key swatch is a filled block.
- **Dark dashed step** = what it's compared with (1996–98; on the holiday beat, the ordinary 2024–26 weekend). Reference bars (`is-then`: 1996's top hour, a `ref` pick) = plain grey fill, no outline (a dashed outline doubled the dashed line into a fake spike).
- **Gold** = only what the sentence points at: hour bars, or one real weekend as a line (storm beats, weekend finder).
- Grey = context (shaded windows, scrub trail). Blue trip-B tone and the gold holiday line removed.
- Holiday beat: the fill morphs ordinary → holiday avg on the way IN to it; ordinary stays as the dashed reference; picks = grey ref Sunday bar + gold holiday Monday bar. Storm beats: reference dropped, gold storm line draws in. Finder: fill = typical month, gold line = the picked weekend.
- "Today" = 2024–26 everywhere (Lucas's call): story uses `buildProfiles(ds, "smooth")` (centered 3-season, day-weighted), keys 1997 (1996–98) and 2025 (2024–26), filtered to full windows so the scrub plays rolling windows. Holiday pool centered the same way (`POOL`, `poolLabel` in lensData). Key labels "Jan–Mar 2024–26". Copy changes: Sat growth 26→25%, 7am 3×→4×, Sunday home peak 11am→10am, holiday Mon 2,366; storm numbers unchanged. Smoke test updated, passes.
- Known nit (pre-existing): on phones the "Sun 10a" / "Hol. Mon 10a" pick labels touch.

## 2026-12-11: day-off beats = whole days, holiday weekends left out (`0506e43`, pushed on `i70-widgets`, not merged; revert = `85bb085`)
- **Why:** point hours were biased. Each beat quoted the busy day's peak hour (Fri 4pm, Sun 10am), near where the gap is widest. Thu vs Fri is flat by hour (20–34% fewer 6am–9pm), so 4pm was fine; Mon vs Sun swings: 10am 37%, 3pm 15%, 7pm 51%, and Mon 5–7am is *busier* than Sun (commuters). Whole day (3am–3am, all days in the average): Thu 24% fewer, Mon 27%; peak vs peak 27% / 32%.
- **Holidays double-counted:** ordinary averages included MLK/Presidents' weekends (~1 in 6 Mondays is a holiday Monday ≈ a Sunday). Without them, whole day: Thu 24%, **Mon 32%**; so "bigger of the two savings" holds only once they're out.
- **Built:** new LensChart highlight `diff` (`{ dir, day, refDay, ref: "fill" | "pin", label }`): the reference day's 24h drawn as a dashed step over the day's slot (named in-chart, "- - Thursday"), gold from it up to the fill where the fill is higher. Step 16 = Thursday over Friday (WB), 17 = Monday over Sunday (EB), copy quotes whole-day % fewer ("bigger" only if > 3 pts ahead, else "about the same"). Holiday step 18 = same-day: holiday Monday fill vs ordinary Monday dashed (pin), gold = 7,400 extra, "about as many as an ordinary Sunday" (holiday Mon 24.5k vs ordinary Sun ~25.1k). Picks no longer used in the story.
- **`plain` step flag** (bridge step 15 through storm): ordinary average = `withoutHolidayWeekends(ds)` (Wed before → Tue after marked unusable). The swap happens while the counter aside hides the chart. Key "Jan–Mar 2024–26, holiday weekends left out" (phone "No holidays, 2024–26"). Bridge line now "same day you do. (Holiday weekends aside, for now.)" Methods note updated. Facts gain `plain` (Thu–Mon). `departures()` removed.
- **Lucas is unsure the Thu/Mon story is worth the day-on-day grammar detour** (dashed = another day, not another era). If cut, the holiday step's same-day diff still works alone.
- Possible extra (not built): holiday weekends, Thursday still 24% lighter than Friday, Monday 18% busier than the holiday Sunday → "on a holiday weekend, take Friday."
