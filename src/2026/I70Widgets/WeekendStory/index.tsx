import { easeCubicInOut } from "d3";
import { useCallback, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import { fmtInt } from "../../I70Crossfilter/format";
import { useContainerWidth } from "../../I70Crossfilter/useContainerWidth";
import { useData } from "../../I70Crossfilter/useData";
import "../widgets.css";
import { buildProfiles, DRIFT_WB, type Prof, type Profiles } from "../HeroCurve/heroData";
import CountLanes, { LANE_FLOW } from "./CountLanes";
import LensChart, { chartYMax } from "./LensChart";
import { buildFacts, buildHolidayProfiles, CHARTS, holidayLabel, HOLIDAY_POOL, lensSeries } from "./lensData";
import { buildStorm, REF } from "./realData";
import { popGrowth, STEPS, type Ctx } from "./steps";
import { useStepProgress } from "./useStepProgress";
import WeekendFinder from "./WeekendFinder";

// Scrollyteller for "the evolution of the winter weekend warrior": three
// charts (Saturday, Fri–Sun, Thu–Mon), 1996 against today, one sentence and
// at most one gold highlight per step, and one real storm weekend against the
// averages; then a finder for any real weekend.
// Gameplan: .claude/i70-weekend-warrior-spec.md (main worktree).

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
  const profiles = useMemo(() => (ds ? buildProfiles(ds, "raw") : null), [ds]);
  const years = profiles ? [...profiles.keys()] : [];
  const first = years[0] ?? 1996;
  // "Today" is the latest season on its own, weather and all.
  const last = years[years.length - 1] ?? 2026;
  const holiday = useMemo(() => (ds && profiles ? buildHolidayProfiles(ds, first, last) : null), [ds, profiles, first, last]);
  const facts = useMemo(
    () => (profiles && holiday ? buildFacts(profiles, holiday, first, last) : null),
    [profiles, holiday, first, last],
  );
  const storm = useMemo(() => (ds && holiday ? buildStorm(ds, holiday, last) : null), [ds, holiday, last]);
  const ctx: Ctx = { first, last, storm };
  // The storm beats keep the Thu–Mon chart's scale, so swapping in one real weekend doesn't rescale it.
  const thuMonMax = useMemo(() => (profiles ? chartYMax(profiles, "thuMon") : undefined), [profiles]);
  const holName = `MLK & Presidents' Day weekends, ${holidayLabel(last, first)}`;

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
  // The storm beats: green eases from today's average weekend to the average holiday weekend, then
  // the storm weekend draws in over it in gold; after the last storm beat, the same in reverse.
  // Each half of the gap does one of the two.
  const into = moving && !STEPS[i].storm && !!STEPS[i + 1]?.storm;
  const outOf = moving && !!STEPS[i].storm && !STEPS[i + 1]?.storm;
  let blend = 0; // 0 = today's average, 1 = the holiday average
  let reveal = 0; // how much of the storm line is drawn
  if (storm && into) [blend, reveal] = [easeCubicInOut(clamp01(t * 2)), clamp01(t * 2 - 1)];
  else if (storm && outOf) [blend, reveal] = [1 - easeCubicInOut(clamp01(t * 2 - 1)), 1 - clamp01(t * 2)];
  else if (storm && view.storm) [blend, reveal] = [1, 1];
  const stormView = !!storm && (blend > 0 || reveal > 0);
  // Highlights wait until the morph has finished.
  const morphing = !!storm && (into || outOf) && t < 1;
  const stormBase: Profiles | null = useMemo(() => {
    const a = profiles?.get(last);
    const b = holiday?.get(last);
    return stormView && a && b ? new Map([[REF, blend >= 1 ? b : blendProfs(a, b, blend)]]) : null;
  }, [stormView, profiles, holiday, last, blend]);
  // The storm weekend's own hours on whichever chart is showing (Thu–Mon, or Thu–Tue once it widens).
  const stormDows = CHARTS[view.chart].dows;
  const stormLine = useMemo(
    () => (storm ? { wb: lensSeries(storm.profiles, storm.yr, stormDows, "wb"), eb: lensSeries(storm.profiles, storm.yr, stormDows, "eb") } : null),
    [storm, stormDows],
  );
  const season = stormView ? REF : scrubbing ? Math.round(first + (last - first) * t) : view.season === "first" ? first : last;
  const pin = stormView ? null : scrubbing || (view.season === "today" && !view.noThen) ? first : null;
  const hl =
    scrubbing || zooming || morphing || !facts ? null : typeof view.hl === "function" ? view.hl(facts, ctx) : view.hl;

  const phone = vizWidth > 0 && vizWidth < 560;
  const showPin = pin != null && season !== first;

  return (
    <div className="i70w-root i70s-root">
      <Link className="i70w-back" to="/2026/I70Widgets">
        ← All widgets
      </Link>
      <h1>The winter weekend warrior</h1>
      <p className="i70w-intro">
        Draft. Thirty winters of traffic through the Eisenhower Tunnel, the gateway from Denver to Summit County's ski
        areas.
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
            data-storm={stormView ? `${blend.toFixed(2)}/${reveal.toFixed(2)}` : ""}
            data-pin={pin ?? ""}
            data-lanes={view.lanes ?? ""}
            hidden
          />
          {view.lanes ? (
            <div className="i70s-key" aria-hidden>
              <span className="i70s-key-plain">Every lane: {fmtInt(LANE_FLOW)} cars an hour</span>
            </div>
          ) : stormView ? (
            <div className="i70s-key" aria-hidden>
              <span className="i70s-key-now">{blend < 0.5 ? last : phone ? `Avg. holiday weekend, ${holidayLabel(last, first)}` : holName}</span>
              {reveal > 0 && <span className="i70s-key-hol">MLK weekend {storm.yr}</span>}
            </div>
          ) : (
            <div className="i70s-key" aria-hidden>
              <span className="i70s-key-now">{season}</span>
              {showPin && <span className="i70s-key-then">{first}</span>}
              {hl?.kind === "pick" && hl.holidayLine && <span className="i70s-key-hol">{holName}</span>}
            </div>
          )}
          {view.lanes ? (
            <div className="i70s-swap" key="lanes">
              <CountLanes focus={view.lanes} height={phone ? 270 : 420} />
            </div>
          ) : (
            profiles && (
              <div className="i70s-swap" key="chart">
                <LensChart
                  profiles={stormBase ?? profiles}
                  chart={view.chart}
                  season={season}
                  pin={pin}
                  showTrail={scrubbing}
                  hl={hl}
                  zoom={zoom}
                  holiday={stormView ? null : holiday}
                  holidayName={holName}
                  seasonName={stormView ? () => (blend < 0.5 ? String(last) : holName) : String}
                  yMax={stormView ? thuMonMax : undefined}
                  eventLine={stormView && stormLine ? { ...stormLine, reveal, name: `MLK weekend ${storm.yr}` } : null}
                  height={phone ? 270 : 420}
                />
              </div>
            )
          )}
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
        Eisenhower Tunnel (CDOT counter 000106), cars per hour averaged over each season's January–March days, one season
        at a time, so a big or thin snow year shows up as it was; days missing any hour and flagged closures are left
        out. "Today" is {last}. Each chart runs 3am to 3am, so the night's last cars count with the day they belong to,
        and multi-day charts lay each weekday's average end to end: a typical weekend, not a real one. Holiday weekends
        (Thursday through Monday around MLK and Presidents' Day) are too few in one season to stand alone, so they're
        averaged over {HOLIDAY_POOL} seasons: {holidayLabel(last, first)}, and {holidayLabel(first, first)} for{" "}
        {first}; the ordinary averages include them. Counts are cars through the tunnel each hour, not travel time:
        when traffic backs up, the count stops at what the road can pass. The storm weekend ({storm ? `MLK ${storm.yr}` : "MLK 2024"})
        is drawn as recorded over the same pooled holiday average, which leaves out its closure Monday; snow is
        the {storm?.station ?? "Dillon"} co-op station's (NOAA GHCN-Daily), Friday 8am to Tuesday 8am. In the weekend
        finder, each day's typical line averages the same weekday's ordinary days that month and year (complete, no
        flagged closure, not a holiday); snow is what fell from 8am that day to 8am the next. Population: City and County of Denver,
        Census Bureau estimates via FRED, {first}–{popGrowth(first).latest}. *Westbound {DRIFT_WB.from}–{DRIFT_WB.to} is
        shown as recorded, but the counter's clock appears to have run up to 1¼ hours early until it was serviced in
        May 2010.
      </p>
    </div>
  );
}
