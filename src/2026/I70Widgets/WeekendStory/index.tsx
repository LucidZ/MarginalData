import { easeCubicInOut } from "d3";
import { useCallback, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import { fmtInt } from "../../I70Crossfilter/format";
import { useContainerWidth } from "../../I70Crossfilter/useContainerWidth";
import { useData } from "../../I70Crossfilter/useData";
import "../widgets.css";
import { buildProfiles, DRIFT_WB, type Prof, type Profiles } from "../HeroCurve/heroData";
import CountLanes, { LANE_FLOW, type LanesFocus } from "./CountLanes";
import LensChart, { chartYMax } from "./LensChart";
import { buildFacts, buildHolidayProfiles, CHARTS, lensSeries, poolLabel, POOL, withoutHolidayWeekends } from "./lensData";
import { buildStorm, REF } from "./realData";
import { popGrowth, STEPS, type Ctx } from "./steps";
import { useStepProgress } from "./useStepProgress";
import WeekendFinder from "./WeekendFinder";

// Scrollyteller for "how the ski weekend outgrew the weekend": three
// charts (Saturday, Fri–Sun, Thu–Mon), 1996–98 against 2024–26, one sentence
// and at most one gold highlight per step, and one real storm weekend against
// the averages; then a finder for any real weekend. The grammar (LensChart,
// widgets.css): green fill = the average being read, dark dashed = what it's
// compared with, gold = what the sentence points at.
// Gameplan: .claude/i70-weekend-warrior-spec.md (main worktree).

// Denver International Airport passengers a year (enplaned + deplaned): 1996, its first full year
// (opened Feb 28, 1995), and 2025, the record. Airport passenger traffic reports, via flydenver.com.
const DEN_PAX = { from: 1996, then: 32.3, to: 2025, now: 82.4 };

const PHONE_QUERY = "(max-width: 720px)";
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
// Where, between one step's centre (0) and the next's (1), scroll-driven
// changes start and finish. Discrete swaps happen at 0.5, inside this gap.
const GAP_START = 0.25;
const GAP_END = 0.85;

/** Two weekday profiles eased together hour by hour (t = 0 is a, 1 is b). */
const blendProfs = (a: Prof[], b: Prof[], t: number): Prof[] =>
  a.map((p, dow) => {
    const q = b[dow];
    const mix = (u: number[] | null, v: number[] | null) => (u && v ? u.map((x, h) => x + (v[h] - x) * t) : t < 0.5 ? u : v);
    return { wb: mix(p.wb, q.wb), eb: mix(p.eb, q.eb), n: t < 0.5 ? p.n : q.n };
  });

export default function WeekendStory() {
  const { data, error } = useData();
  const ds = data?.find((d) => d.days.id === "tunnel") ?? null;
  // Every average pools three seasons (day-weighted), keyed by the middle one: 1996–98 is 1997 and
  // "today", 2024–26, is 2025. Only full windows are kept, so the scrub runs between those two.
  const pooled = useMemo(() => (ds ? buildProfiles(ds, "smooth") : null), [ds]);
  const years = pooled ? [...pooled.keys()] : [];
  const first = (years[0] ?? 1996) + (POOL - 1) / 2;
  const last = (years[years.length - 1] ?? 2026) - (POOL - 1) / 2;
  const profiles = useMemo(
    () => (pooled ? new Map([...pooled].filter(([yr]) => yr >= first && yr <= last)) : null),
    [pooled, first, last],
  );
  const holiday = useMemo(() => (ds && profiles ? buildHolidayProfiles(ds, first, last) : null), [ds, profiles, first, last]);
  // From the day-off beats on, the ordinary average leaves the holiday weekends out (they get their own beat).
  const plain = useMemo(() => {
    if (!ds) return null;
    const p = buildProfiles(withoutHolidayWeekends(ds), "smooth");
    return new Map([...p].filter(([yr]) => yr >= first && yr <= last));
  }, [ds, first, last]);
  const facts = useMemo(
    () => (profiles && holiday && plain ? buildFacts(profiles, holiday, plain, first, last) : null),
    [profiles, holiday, plain, first, last],
  );
  const storm = useMemo(() => (ds && holiday ? buildStorm(ds, holiday, last) : null), [ds, holiday, last]);
  const ctx: Ctx = { first, last, storm, label: poolLabel };
  // The holiday and storm beats keep the Thu–Mon chart's scale, so swapping profiles doesn't rescale it.
  const thuMonMax = useMemo(
    () => (profiles && plain ? Math.max(chartYMax(profiles, "thuMon"), chartYMax(plain, "thuMon")) : undefined),
    [profiles, plain],
  );
  const holName = `MLK & Presidents' Day weekends, ${poolLabel(last)}`;
  /** An ordinary average's name: "Jan–Mar 2024–26". */
  const jm = (yr: number) => `Jan–Mar ${poolLabel(yr)}`;
  const plainName = (yr: number, short = false) => (short ? `No holidays, ${poolLabel(yr)}` : `${jm(yr)}, holiday weekends left out`);

  // On phones the chart is pinned across the top, so measure steps against
  // the middle of the band below it (same as the voter-age story).
  const sectionRef = useRef<HTMLElement>(null);
  const coveredTop = useCallback(() => {
    if (!window.matchMedia(PHONE_QUERY).matches) return 0;
    const pane = sectionRef.current?.querySelector<HTMLElement>(".i70s-viz");
    return pane ? Math.min(Math.max(0, pane.getBoundingClientRect().bottom), window.innerHeight * 0.75) : 0;
  }, []);
  const { progress, activeStep, setStepRef } = useStepProgress(STEPS.length, coveredTop);
  const [vizRef, vizWidth] = useContainerWidth<HTMLDivElement>();

  // Scroll-driven changes run in the gap between two steps' text, never while
  // one is being read: a step's state holds until it has scrolled well past
  // the reading line, and the change is done before the next step arrives.
  const i = Math.floor(progress);
  const u = progress - i;
  const moving = u > GAP_START && !!STEPS[i + 1];
  const t = clamp01((u - GAP_START) / (GAP_END - GAP_START));
  // Between a scrub step and the next, the season plays from 1996 to today.
  const scrubbing = !!STEPS[i]?.scrub && moving;
  // Between a zoom step and the next, the view widens out to the next step's chart, or narrows in
  // to it when the next chart's days are a run within this one's (drawn on this chart, t running back).
  const zooming = !!STEPS[i]?.zoom && moving;
  const zoomIn = zooming && CHARTS[STEPS[i + 1].chart].dows.every((d) => CHARTS[STEPS[i].chart].dows.includes(d));
  const zoom = zooming ? (zoomIn ? { from: STEPS[i + 1].chart, t: 1 - t } : { from: STEPS[i].chart, t }) : null;
  const view = scrubbing || zoomIn ? STEPS[i] : zooming ? STEPS[i + 1] : STEPS[activeStep];
  // The holiday beats: the fill eases from today's average weekend to the average holiday weekend, today's
  // staying behind as the dashed reference. The storm beats then drop the reference and draw one real
  // weekend in over the fill, in gold. A gap that does both does them one per half, and the reverse
  // scrolling back.
  const [a, b] = [STEPS[i], STEPS[i + 1]];
  let blend = view.holiday ? 1 : 0; // 0 = today's average, 1 = the holiday average
  let reveal = view.storm ? 1 : 0; // how much of the storm line is drawn
  let morphing = false;
  if (moving && a) {
    const hIn = !a.holiday && !!b.holiday;
    const hOut = !!a.holiday && !b.holiday;
    const sIn = !a.storm && !!b.storm;
    const sOut = !!a.storm && !b.storm;
    const both = (hIn && sIn) || (hOut && sOut);
    blend = a.holiday ? 1 : 0;
    reveal = a.storm ? 1 : 0;
    if (hIn) blend = easeCubicInOut(both ? clamp01(t * 2) : t);
    if (hOut) blend = 1 - easeCubicInOut(both ? clamp01(t * 2 - 1) : t);
    if (sIn) reveal = both ? clamp01(t * 2 - 1) : t;
    if (sOut) reveal = 1 - (both ? clamp01(t * 2) : t);
    // Highlights wait until the morph has finished.
    morphing = (hIn || hOut || sIn || sOut) && t < 1;
  }
  if (!storm) reveal = 0;
  const holView = blend > 0;
  const base = view.plain ? plain : profiles;
  const holBase: Profiles | null = useMemo(() => {
    const p = base?.get(last);
    const h = holiday?.get(last);
    return holView && p && h
      ? new Map([
          [REF, blend >= 1 ? h : blendProfs(p, h, blend)],
          [last, p],
        ])
      : null;
  }, [holView, base, holiday, last, blend]);
  // The storm weekend's own hours on whichever chart is showing (Thu–Mon, or Thu–Tue once it widens).
  const stormDows = CHARTS[view.chart].dows;
  const stormLine = useMemo(
    () => (storm ? { wb: lensSeries(storm.profiles, storm.yr, stormDows, "wb"), eb: lensSeries(storm.profiles, storm.yr, stormDows, "eb") } : null),
    [storm, stormDows],
  );
  const season = holView ? REF : scrubbing ? Math.round(first + (last - first) * t) : view.season === "first" ? first : last;
  const pin = holView
    ? reveal > 0
      ? null
      : last
    : scrubbing || (view.season === "today" && !view.noThen)
      ? first
      : null;
  const hl =
    scrubbing || zooming || morphing || !facts ? null : typeof view.hl === "function" ? view.hl(facts, ctx) : view.hl;
  const phone = vizWidth > 0 && vizWidth < 560;
  const ordName = (k: number) => (view.plain ? plainName(k, phone) : jm(k));
  const fillName = (k: number) => (k === REF ? (blend < 0.5 ? ordName(last) : holName) : ordName(k));

  // The aside keeps reading its last part while it fades out.
  const lastLanes = useRef<LanesFocus>("count");
  if (view.lanes) lastLanes.current = view.lanes;
  const lanesFocus = lastLanes.current;
  // Mid-morph to the holiday average, the reference's name waits until the fill has stopped being today's.
  const showPin = pin != null && pin !== season && (!holView || blend >= 0.5);

  return (
    <div className="i70w-root i70s-root">
      <Link className="i70w-back" to="/2026/I70Widgets">
        ← All widgets
      </Link>
      <h1>How the ski weekend outgrew the weekend</h1>
      <p className="i70w-intro">
        Since {DEN_PAX.from}, the first full winter after Denver International Airport opened, CDOT has counted every
        vehicle through the Eisenhower Tunnel, hour by hour. In that time the City of Denver has grown{" "}
        {Math.round(popGrowth(DEN_PAX.from).pct * 100)}% and the airport has gone from {Math.round(DEN_PAX.then)} million
        passengers a year to {Math.round(DEN_PAX.now)} million. Here's how the drive to the ski areas changed with them.
      </p>
      {error && <p className="i70w-note">Couldn't load data: {error.message}</p>}

      <section className="i70s-scrolly" ref={sectionRef}>
        <div className="i70s-viz" ref={vizRef}>
          {/* Scroll state for tests. */}
          <span
            className="i70s-state"
            data-progress={progress.toFixed(3)}
            data-step={activeStep}
            data-season={season}
            data-chart={view.chart}
            data-hl={hl?.kind ?? ""}
            data-zoom={zoom ? zoom.t.toFixed(2) : ""}
            data-storm={holView ? `${blend.toFixed(2)}/${reveal.toFixed(2)}` : ""}
            data-pin={pin ?? ""}
            data-lanes={view.lanes ?? ""}
            hidden
          />
          {/* Chart and counter aside share one cell: both stay mounted and swap with a dip fade. */}
          <div className="i70s-stack">
            <div className={`i70s-layer${view.lanes ? "" : " is-on"}`} aria-hidden={!!view.lanes}>
              <div className="i70s-key" aria-hidden>
                <span className="i70s-key-now">
                  {holView && blend >= 0.5 && phone ? `Holiday weekends, ${poolLabel(last)}` : fillName(season)}
                </span>
                {showPin && <span className="i70s-key-then">{fillName(pin)}</span>}
                {storm && reveal > 0 && <span className="i70s-key-event">MLK weekend {storm.yr}</span>}
              </div>
              {base && (
                <LensChart
                  profiles={holBase ?? base}
                  chart={view.chart}
                  season={season}
                  pin={pin}
                  showTrail={scrubbing}
                  hl={hl}
                  zoom={zoom}
                  seasonName={fillName}
                  yMax={holView || view.plain ? thuMonMax : undefined}
                  eventLine={storm && reveal > 0 && stormLine ? { ...stormLine, reveal, name: `MLK weekend ${storm.yr}` } : null}
                  height={phone ? 270 : 420}
                />
              )}
            </div>
            <div className={`i70s-layer${view.lanes ? " is-on" : ""}`} aria-hidden={!view.lanes}>
              <div className="i70s-key" aria-hidden>
                <span className="i70s-key-plain">Every lane: {fmtInt(LANE_FLOW)} cars an hour</span>
              </div>
              <CountLanes active={!!view.lanes} focus={lanesFocus} height={phone ? 270 : 420} />
            </div>
          </div>
        </div>
        <div className="i70s-steps">
          {STEPS.map((s, k) => (
            <div className="i70s-step" key={k} ref={setStepRef(k)}>
              <p className={`i70s-step-inner${k === activeStep ? " is-active" : ""}`}>
                {facts && s.text(facts, ctx)}
              </p>
            </div>
          ))}
        </div>
      </section>

      {ds && <WeekendFinder ds={ds} />}

      <p className="i70w-note">
        Try other seasons and spans in the <Link to="/2026/I70Widgets/HeroCurve">full chart</Link>.
      </p>
      <p className="i70w-note">
        Eisenhower Tunnel (CDOT counter 000106), cars per hour averaged over the January–March days of {POOL} winters at
        a time, so one big or thin snow year doesn't decide the picture: "today" is {poolLabel(last)}, set against{" "}
        {poolLabel(first)}, and the seasons played in between are rolling {POOL}-winter windows. Days missing any hour
        and flagged closures are left out. Each chart runs 3am to 3am, so the night's last cars count with the day they
        belong to, and multi-day charts lay each weekday's average end to end: a typical weekend, not a real one.
        Holiday weekends (Thursday through Monday around MLK and Presidents' Day) are averaged over the same{" "}
        {POOL} winters; the ordinary averages include them, except from the day-off beats on, where they're left out. Counts are cars through the tunnel each hour, not travel time:
        when traffic backs up, the count stops at what the road can pass. The storm weekend ({storm ? `MLK ${storm.yr}` : "MLK 2024"})
        is drawn as recorded over the same pooled holiday average, which leaves out its closure Monday; snow is
        the {storm?.station ?? "Dillon"} co-op station's (NOAA GHCN-Daily), Friday 8am to Tuesday 8am. In the weekend
        finder, each day's typical line averages the same weekday's ordinary days that month and year (complete, no
        flagged closure, not a holiday); snow is what fell from 8am that day to 8am the next. Population: City and County of Denver,
        Census Bureau estimates via FRED, {DEN_PAX.from}–{popGrowth(DEN_PAX.from).latest}. Airport passengers: Denver International
        Airport's passenger traffic reports, {DEN_PAX.from} and {DEN_PAX.to}. *Westbound {DRIFT_WB.from}–{DRIFT_WB.to} is
        shown as recorded, but the counter's clock appears to have run up to 1¼ hours early until it was serviced in
        May 2010.
      </p>
    </div>
  );
}
