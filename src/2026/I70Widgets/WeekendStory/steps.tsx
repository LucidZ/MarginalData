import type { ReactNode } from "react";
import { fmtInt } from "../../I70Crossfilter/format";
import { fmtPct } from "../HeroCurve/heroData";
import { POPULATION } from "../PopVsWeekend/population";
import { clockHour, dayName, dayTotal, TM, topPeak, WK, type ChartId, type Facts, type Highlight } from "./lensData";
import type { Storm } from "./realData";
import { LANE_FLOW, type LanesFocus } from "./CountLanes";

// What the chart shows at each step and the one sentence beside it. Three
// charts (Saturday → Fri–Sun → Thu–Mon), 1996–98 against 2024–26; each step
// adds at most one gold highlight. Copy numbers come from the data (`Facts`:
// then and today on each chart, 3am to 3am), so they follow whichever pooled
// seasons `first` and `last` are in index.tsx.

/** What a step's sentence and highlight can read besides the averages. */
export interface Ctx {
  first: number;
  last: number;
  storm: Storm | null;
  /** The seasons an average keyed `yr` pools, "1996–98". */
  label: (yr: number) => string;
}

export interface Step {
  chart: ChartId;
  /** "today" keeps 1996 as the dashed reference. */
  season: "first" | "today";
  /** A function where the hours it picks out come from the data. */
  hl: Highlight | null | ((f: Facts, c: Ctx) => Highlight | null);
  /** Hides the dashed 1996 reference on a "today" step (beats that compare hours within today). */
  noThen?: boolean;
  /** The fill becomes the average holiday weekend, today's ordinary average the dashed reference. */
  holiday?: boolean;
  /** The ordinary average leaves the holiday weekends out (from the day-off beats on, which give them their own beat). */
  plain?: boolean;
  /** On a holiday step: the reference goes and the real storm weekend is drawn over the fill in gold. */
  storm?: boolean;
  /** Scrolling from this step to the next plays the seasons from 1996 to today. */
  scrub?: boolean;
  /** Swaps the chart for the counter aside (three lanes, one count), reading this part of it. */
  lanes?: LanesFocus;
  /** Scrolling from this step to the next widens this chart's days out to the next step's chart. */
  zoom?: boolean;
  text: (f: Facts, c: Ctx) => ReactNode;
}

const clock = (i: number) => {
  const h = clockHour(i);
  return h === 0 ? "midnight" : h === 12 ? "noon" : h < 12 ? `${h}am` : `${h - 12}pm`;
};
/** For prose ("30%"): no plus sign. */
const pctWord = (a: number, b: number) => fmtPct((b / a - 1) * 100).replace("+", "");
/** "26% fewer" for b against a. */
const fewer = (a: number, b: number) => `${fmtPct((1 - b / a) * 100).replace("+", "")} fewer`;
/** Growth from a to b as prose: "more than doubled", "nearly tripled", else "grew 69%". */
const grew = (a: number, b: number) => {
  const r = b / a;
  if (r >= 2.9) return `${r < 3 ? "nearly" : "more than"} tripled`;
  if (r >= 1.9) return `${r < 2 ? "nearly" : "more than"} doubled`;
  return `grew ${pctWord(a, b)}`;
};
const DAY_LONG: Record<string, string> = { Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };
/** A Fri–Sun day index as a full name. */
const dayLong = (d: number) => DAY_LONG[dayName("friSun", d)] ?? dayName("friSun", d);
const Gold = ({ children }: { children: ReactNode }) => <span className="i70s-gold">{children}</span>;
/** "1,000": to the nearest hundred, for counts quoted as "about". */
const about = (v: number) => fmtInt(Math.round(v / 100) * 100);
/** "16½ inches". */
const inches = (v: number) => `${Math.floor(v)}${v % 1 >= 0.5 ? "½" : ""} inches`;
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

// Saturday hours westbound (index 0 = 3am): 7am–5pm, the high plateau, and 6–7am, the early start.
const SAT_DAY: [number, number][] = [[4, 14]];
const SAT_EARLY: [number, number][] = [[3, 4]];
// Saturday eastbound: 10am–6pm, the day's return leaving early.
const SAT_EB_MID: [number, number][] = [[7, 15]];
// Thu–Mon: the two weekdays either side of the weekend, 3am to 3am.
// Wed–Tue: the weekdays, Monday to Thursday (Wed and Thu at the start, Mon and Tue at the end).
const WK_WEEKDAYS: [number, number][] = [
  [WK.wed * 24, (WK.thu + 1) * 24],
  [WK.mon * 24, (WK.tue + 1) * 24],
];
/** Vehicles both ways over some of a chart's days. */
const daysTotal = (s: Facts["week"]["now"], days: number[]) => days.reduce((a, d) => a + s.dayDir.wb[d] + s.dayDir.eb[d], 0);

/** City of Denver, the one population series that reaches back to 1996. */
export const popGrowth = (first: number) => {
  const city = POPULATION.city;
  const latest = Math.max(...Object.keys(city).map(Number));
  return { pct: city[latest] / city[first] - 1, latest };
};

export const STEPS: Step[] = [
  {
    chart: "sat",
    season: "first",
    hl: null,
    text: () => (
      <>
        This was the average winter Saturday at the Eisenhower Tunnel, the primary gateway into Colorado's ski country,
        back in the late 90s. Traffic toward the mountains is in the top half. Traffic toward Denver in the bottom half.
      </>
    ),
  },
  {
    chart: "sat",
    season: "first",
    hl: { kind: "peak", dirs: ["wb", "eb"] },
    text: (f) => (
      <>
        It reflects the classic weekend warrior driving up in the morning (peak traffic at{" "}
        <Gold>{clock(topPeak(f.sat.then, "wb").i)}</Gold>), skiing, and driving home in the afternoon (peak traffic at{" "}
        <Gold>{clock(topPeak(f.sat.then, "eb").i)}</Gold>).
      </>
    ),
  },
  {
    chart: "sat",
    season: "first",
    hl: null,
    scrub: true,
    text: (f, { first }) => (
      <>
        Over the next three decades, as the City of Denver grew {Math.round(popGrowth(first).pct * 100)}%, Saturday
        traffic grew by <Gold>{pctWord(f.sat.then.total, f.sat.now.total)}</Gold>.
      </>
    ),
  },
  {
    chart: "sat",
    season: "today",
    hl: null,
    text: () => (
      <>
        ...but the shape of that traffic changed as well.
      </>
    ),
  },
  {
    chart: "sat",
    season: "today",
    hl: { kind: "gap", dirs: ["wb"], ranges: SAT_DAY, shade: false },
    text: () => (
      <>
        Instead of a defined peak early in the morning, westbound traffic stays consistently high through most of the
        day.
      </>
    ),
  },
  {
    chart: "sat",
    season: "today",
    hl: { kind: "gap", dirs: ["wb"], ranges: SAT_EARLY, shade: false },
    text: (f) => {
      // The 6am hour, westbound.
      const r = f.sat.now.wb[3] / f.sat.then.wb[3];
      return (
        <>
          And more early birds are trying to beat traffic: by 7am there are already{" "}
          <Gold>{r >= 1.95 ? `${Math.round(r)} times` : `${pctWord(1, r)} more`}</Gold> {r >= 1.95 ? "as many vehicles" : "vehicles"}{" "}
          going through the tunnel.
        </>
      );
    },
  },
  {
    chart: "sat",
    season: "today",
    hl: { kind: "gap", dirs: ["eb"], ranges: SAT_EB_MID, shade: false },
    zoom: true,
    text: () => (
      <>
        Curiously, traffic away from the mountains also begins peaking by mid morning, suggesting traffic going up and
        staying in the mountains has started overshadowing single-day trippers.
      </>
    ),
  },
  {
    chart: "friSun",
    season: "today",
    hl: null,
    text: () => <>We can see more evidence of this when we expand our look to the whole weekend.</>,
  },
  {
    chart: "friSun",
    season: "today",
    hl: { kind: "peak", dirs: ["wb"], top: true },
    text: (f, { first, label }) => {
      const [t, n] = [topPeak(f.friSun.then, "wb"), topPeak(f.friSun.now, "wb")];
      return (
        <>
          In {label(first)}, the busiest hour heading up was {dayLong(t.day)} at {clock(t.i)}. Today it's{" "}
          <Gold>
            {dayLong(n.day)} at {clock(n.i)}
          </Gold>
          : the weekend now starts right after work.
        </>
      );
    },
  },
  {
    chart: "friSun",
    season: "today",
    hl: { kind: "peak", dirs: ["eb"], top: true },
    zoom: true,
    text: (f) => {
      const [t, n] = [topPeak(f.friSun.then, "eb"), topPeak(f.friSun.now, "eb")];
      return (
        <>
          The busiest hour heading home used to be {dayLong(t.day)} at {clock(t.i)}, after a last day on the slopes.
          Today it's{" "}
          <Gold>
            {dayLong(n.day)} at {clock(n.i)}
          </Gold>
          , as weekenders head down before the rush, or perhaps out-of-staters heading back to catch flights home.
        </>
      );
    },
  },
  {
    chart: "week",
    season: "today",
    hl: { kind: "gap", dirs: ["wb", "eb"], ranges: WK_WEEKDAYS, shade: false },
    zoom: true,
    text: (f, { first, label }) => {
      const [t, n] = [f.week.then, f.week.now];
      const weekdays = [WK.mon, WK.tue, WK.wed, WK.thu];
      // A Wednesday today against a Friday then.
      const wed = n.dayDir.wb[WK.wed] + n.dayDir.eb[WK.wed];
      const fri = t.dayDir.wb[WK.fri] + t.dayDir.eb[WK.fri];
      const likeFri = Math.abs(wed / fri - 1) < 0.08;
      return (
        <>
          Over the whole week, Monday to Thursday traffic <Gold>{grew(daysTotal(t, weekdays), daysTotal(n, weekdays))}</Gold>
          {likeFri ? `: a winter Wednesday now carries about as many cars as a Friday did in ${label(first)}.` : "."}
        </>
      );
    },
  },
  {
    chart: "thuMon",
    season: "today",
    noThen: true,
    hl: null,
    text: () => (
      <>
        Plenty of skiers stretch the weekend with a day off. So which day should you take: Friday or Monday?
      </>
    ),
  },
  // An aside before the answer: the counter sees how many cars pass, not how fast.
  {
    chart: "thuMon",
    season: "today",
    noThen: true,
    hl: null,
    lanes: "count",
    text: () => (
      <>
        Honestly, this data can't really answer that. The tunnel's counter tallies cars as they pass; it can't see how
        fast they were moving.
      </>
    ),
  },
  {
    chart: "thuMon",
    season: "today",
    noThen: true,
    hl: null,
    lanes: "tally",
    text: () => (
      <>
        Each of these lanes passes {fmtInt(LANE_FLOW)} cars an hour, about what one tunnel lane carries on a winter
        weekend. The counter logs <Gold>the same number</Gold> in all three.
      </>
    ),
  },
  {
    chart: "thuMon",
    season: "today",
    noThen: true,
    hl: null,
    lanes: "time",
    text: () => (
      <>
        But at 10 mph, ten miles take <Gold>60 minutes</Gold> instead of 10. A busy road and a jammed one can
        count the same.
      </>
    ),
  },
  {
    chart: "thuMon",
    season: "today",
    noThen: true,
    plain: true,
    hl: null,
    text: () => (
      <>
        So the counts can't tell you how long you'll sit in traffic. What they can tell you is how many people pick the
        same day you do. (Holiday weekends aside, for now.)
      </>
    ),
  },
  // Thursday's whole day laid over Friday's, heading up: gold = the cars Friday adds.
  {
    chart: "thuMon",
    season: "today",
    noThen: true,
    plain: true,
    hl: { kind: "diff", dir: "wb", day: TM.fri, refDay: TM.thu, ref: "fill", label: "Thursday" },
    text: (f) => {
      const s = f.plain.now;
      return (
        <>
          Take Friday off and head up on Thursday: over the whole day,{" "}
          <Gold>{fewer(dayTotal(s, "wb", TM.fri), dayTotal(s, "wb", TM.thu))}</Gold> cars make the trip than on Friday.
        </>
      );
    },
  },
  // Monday's whole day laid over Sunday's, heading home: gold = the cars Sunday adds.
  {
    chart: "thuMon",
    season: "today",
    noThen: true,
    plain: true,
    hl: { kind: "diff", dir: "eb", day: TM.sun, refDay: TM.mon, ref: "fill", label: "Monday" },
    text: (f) => {
      const s = f.plain.now;
      const up = 1 - dayTotal(s, "wb", TM.thu) / dayTotal(s, "wb", TM.fri);
      const home = 1 - dayTotal(s, "eb", TM.mon) / dayTotal(s, "eb", TM.sun);
      return (
        <>
          Take Monday off and you skip Sunday's rush home:{" "}
          <Gold>{fewer(dayTotal(s, "eb", TM.sun), dayTotal(s, "eb", TM.mon))}</Gold> cars head home than on Sunday
          {home - up > 0.03 ? ", the bigger of the two savings." : up - home > 0.03 ? "." : ", about the same saving."}
        </>
      );
    },
  },
  // The fill turns into the average holiday weekend; the ordinary one stays as the dashed reference.
  // Gold = the cars a holiday Monday adds over an ordinary one.
  {
    chart: "thuMon",
    season: "today",
    holiday: true,
    plain: true,
    hl: { kind: "diff", dir: "eb", day: TM.mon, refDay: TM.mon, ref: "pin" },
    text: (f) => {
      const hol = dayTotal(f.holiday.now, "eb", TM.mon);
      const mon = dayTotal(f.plain.now, "eb", TM.mon);
      const sun = dayTotal(f.plain.now, "eb", TM.sun);
      const r = hol / sun;
      return (
        <>
          Unless everyone has the same idea. On MLK and Presidents' Day weekends, Monday brings{" "}
          <Gold>{about(hol - mon)} more</Gold> cars home than an ordinary Monday,{" "}
          {Math.abs(r - 1) < 0.08 ? "about as many as an ordinary Sunday." : `${Math.round(r * 100)}% of an ordinary Sunday.`}
        </>
      );
    },
  },
  {
    chart: "thuMon",
    season: "today",
    holiday: true,
    plain: true,
    storm: true,
    hl: null,
    text: (_, { storm }) =>
      storm && (
        <>
          But averages hide the weekends that go wrong. On MLK weekend {storm.yr}, {inches(storm.snow)} of snow fell in{" "}
          {storm.station}.
        </>
      ),
  },
  {
    chart: "thuMon",
    season: "today",
    holiday: true,
    plain: true,
    storm: true,
    zoom: true,
    hl: (_, { storm }) => (storm?.shut ? { kind: "window", windows: [storm.shut] } : null),
    text: (_, { storm }) => {
      if (!storm) return null;
      const n = storm.shut ? storm.shut[1] - storm.shut[0] : 0;
      return (
        <>
          Over Sunday and Monday, <Gold>{fewer(storm.sunMon.usual, storm.sunMon.storm)}</Gold> cars made it through the
          tunnel toward Denver
          {n > 0 ? <>, a mix of severe weather and the tunnel closing for {WORDS[n] ?? n} hours on Monday.</> : "."}
        </>
      );
    },
  },
  {
    chart: "thuTue",
    season: "today",
    holiday: true,
    plain: true,
    storm: true,
    hl: { kind: "window", windows: [[TM.tue * 24, (TM.tue + 1) * 24]] },
    text: (_, { storm }) => {
      if (!storm) return null;
      const r = storm.tue.storm / storm.tue.holMon;
      return (
        <>
          Many waited it out. On Tuesday, <Gold>{about(storm.tue.storm)}</Gold> cars headed home,{" "}
          {Math.abs(r - 1) < 0.08 ? "about as many as on a typical holiday Monday." : `${Math.round(r * 100)}% of a typical holiday Monday.`}
        </>
      );
    },
  },
];
