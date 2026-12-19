import type { Dataset } from "../../I70Crossfilter/types";
import { DOW_SHORT, sum, type Dir, type Prof, type Profiles } from "../HeroCurve/heroData";

// The story's charts (Saturday, Fri–Sun, Thu–Mon) and the gold highlights a
// step can lay over them. Every chart runs 3am to 3am, so the night's
// stragglers count with the day they belong to.

export type ChartId = "sat" | "friSun" | "thuMon" | "thuTue" | "week";

/**
 * One hour's bar picked out: a departure. Gold, read from the filled average,
 * unless `ref`: then it reads the dashed reference and is drawn like it (a
 * dashed outline), the value the gold one is compared with. `holiday` only
 * labels it ("Holiday Mon 4pm") when the fill is the holiday average.
 */
export interface Pick {
  dir: Dir;
  i: number;
  ref?: boolean;
  holiday?: boolean;
}

/**
 * One step's gold layer. peak: each day's busiest-hour bar, or with `top`
 * just the chart's busiest hour for today and 1996. gap: the cars today adds
 * over 1996, limited to `ranges` (series hours [from, to)) when given (over a
 * shaded window unless `shade` is false, or over its own `windows`). pick: whole bars at chosen hours,
 * with the reference's bar at the same hour behind each when `then`. window: shaded hours only
 * (when the gold is a real weekend's line). extra: gold from the dashed
 * reference up to the fill wherever the fill is higher, every hour (the cars
 * the fill adds over the reference).
 */
export type Highlight =
  | { kind: "peak"; dirs: Dir[]; top?: boolean }
  | { kind: "gap"; dirs: Dir[]; ranges?: [number, number][]; shade?: boolean; windows?: [number, number][] }
  | { kind: "pick"; picks: Pick[]; then?: boolean }
  | { kind: "window"; windows: [number, number][] }
  | { kind: "extra"; dirs: Dir[] }
  | Diff;

/**
 * One day's whole day against a reference day, one direction: the reference
 * drawn as a dashed step over this day's slot, gold from it up to the fill
 * wherever the fill is higher (the extra cars). `ref: "fill"` takes the
 * reference from the fill's own `refDay` (another day laid over this one,
 * named by `label` on the chart); `"pin"` is the dashed reference's same day,
 * already drawn, so only the gold is added.
 */
export interface Diff {
  kind: "diff";
  dir: Dir;
  day: number;
  refDay: number;
  ref: "fill" | "pin";
  label?: string;
}

/** Hours each chart starts after midnight. */
export const OFFSET = 3;

// getUTCDay() order: 0 = Sunday.
export const CHARTS: Record<ChartId, { label: string; dows: number[] }> = {
  sat: { label: "Saturday", dows: [6] },
  friSun: { label: "Fri–Sun", dows: [5, 6, 0] },
  thuMon: { label: "Thu–Mon", dows: [4, 5, 6, 0, 1] },
  // The storm weekend's trip home ran into Tuesday.
  thuTue: { label: "Thu–Tue", dows: [4, 5, 6, 0, 1, 2] },
  // The whole week, Wednesday to Tuesday so the weekend sits in the middle (its last night runs into
  // Wednesday's early hours, read from the same average Wednesday).
  week: { label: "Wed–Tue", dows: [3, 4, 5, 6, 0, 1, 2] },
};
export type StoryChart = ChartId;
export const CHART_IDS: StoryChart[] = ["sat", "friSun", "thuMon", "thuTue", "week"];

/** Clock hour (0–23) of an index into a chart's series. */
export const clockHour = (i: number) => (i + OFFSET) % 24;

/** The series index of a clock hour on one of the chart's days (hours before 3am belong to the day before). */
export const hourIndex = (day: number, clock: number) => day * 24 + ((clock - OFFSET + 24) % 24);

/** The chart's hours, 3am of its first day to 3am after its last, or null where a day isn't usable. */
export const lensSeries = (profiles: Profiles, yr: number, dows: number[], dir: Dir) => {
  const p = profiles.get(yr);
  if (!p) return null;
  const days = [...dows, (dows[dows.length - 1] + 1) % 7];
  const out: number[] = [];
  for (const dow of days) {
    const v = p[dow]?.[dir];
    if (!v) return null;
    out.push(...v);
  }
  return out.slice(OFFSET, OFFSET + dows.length * 24);
};

export interface Peak {
  day: number; // index into the chart's days
  dir: Dir;
  i: number; // index into the series
  v: number;
}

export interface Season {
  yr: number;
  wb: number[];
  eb: number[];
  /** Each day's total one way, 3am to 3am. */
  dayDir: Record<Dir, number[]>;
  /** Busiest hour per day and direction. */
  peaks: Peak[];
  total: number;
}

export const season = (profiles: Profiles, yr: number, chart: ChartId): Season | null => {
  const { dows } = CHARTS[chart];
  const wb = lensSeries(profiles, yr, dows, "wb");
  const eb = lensSeries(profiles, yr, dows, "eb");
  if (!wb || !eb) return null;
  const peaks: Peak[] = [];
  dows.forEach((_, d) => {
    for (const [dir, vals] of [["wb", wb], ["eb", eb]] as const) {
      let i = d * 24;
      for (let h = d * 24; h < (d + 1) * 24; h++) if (vals[h] > vals[i]) i = h;
      peaks.push({ day: d, dir, i, v: vals[i] });
    }
  });
  const daySum = (vals: number[], d: number) => vals.slice(d * 24, (d + 1) * 24).reduce((s, v) => s + v, 0);
  return {
    yr,
    wb,
    eb,
    dayDir: { wb: dows.map((_, d) => daySum(wb, d)), eb: dows.map((_, d) => daySum(eb, d)) },
    peaks,
    total: (sum(wb) ?? 0) + (sum(eb) ?? 0),
  };
};

/** Busiest hour over the whole chart in one direction. */
export const topPeak = (s: Season, dir: Dir) =>
  s.peaks.filter((p) => p.dir === dir).reduce((a, b) => (b.v > a.v ? b : a));

/** Busiest hour of one day in one direction. */
export const dayTop = (s: Season, day: number, dir: Dir) => s.peaks.find((p) => p.day === day && p.dir === dir)!;

export const dayName = (chart: ChartId, day: number) => DOW_SHORT[CHARTS[chart].dows[day]];

// --- Holiday weekends -------------------------------------------------------

/** Seasons every average pools (the plain ones and the holiday weekends), centred on its key. */
export const POOL = 3;
// days.json holiday codes for the two January–March Monday holidays.
const MLK = 1;
const PRESIDENTS = 2;

/**
 * The average MLK and Presidents' Day weekend, the Wednesday before through
 * the Tuesday after, stored by weekday like a season's profile so the charts
 * read it the same way (the week chart's Tuesday spills past 3am into the
 * Wednesday before, a few hundred night-time cars). Keyed like the plain
 * profiles, by the middle season of the three it pools: `first` (1996–98) and
 * `last` (2024–26).
 */
export const buildHolidayProfiles = (ds: Dataset, first: number, last: number): Profiles => {
  const pool = (years: number[]) => {
    const acc = new Map<number, { wb: number[]; eb: number[]; n: number }>();
    for (let i = 0; i < ds.n; i++) {
      const d = ds.dates[i];
      const h = ds.days.holiday[i];
      if ((h !== MLK && h !== PRESIDENTS) || d.getUTCDay() !== 1 || !years.includes(d.getUTCFullYear())) continue;
      for (let off = -5; off <= 1; off++) {
        const k = i + off;
        if (k < 0 || k >= ds.n || !ds.days.complete[k] || ds.days.closure[k]) continue;
        const dow = ds.dates[k].getUTCDay();
        let s = acc.get(dow);
        if (!s) acc.set(dow, (s = { wb: new Array(24).fill(0), eb: new Array(24).fill(0), n: 0 }));
        for (let hr = 0; hr < 24; hr++) {
          s.wb[hr] += ds.wb[k * 24 + hr];
          s.eb[hr] += ds.eb[k * 24 + hr];
        }
        s.n++;
      }
    }
    return Array.from({ length: 7 }, (_, dow): Prof => {
      const s = acc.get(dow);
      if (!s?.n) return { wb: null, eb: null, n: 0 };
      return { wb: s.wb.map((v) => v / s.n), eb: s.eb.map((v) => v / s.n), n: s.n };
    });
  };
  const span = (mid: number) => Array.from({ length: POOL }, (_, k) => mid - (POOL - 1) / 2 + k);
  return new Map([
    [first, pool(span(first))],
    [last, pool(span(last))],
  ]);
};

/**
 * The dataset with every MLK and Presidents' Day weekend (Wednesday before to
 * Tuesday after, the days the holiday average pools) marked unusable, so
 * buildProfiles averages ordinary weekends only. The day-off beats compare
 * these against the holiday average instead of counting holidays twice.
 */
export const withoutHolidayWeekends = (ds: Dataset): Dataset => {
  const closure = [...ds.days.closure];
  for (let i = 0; i < ds.n; i++) {
    const h = ds.days.holiday[i];
    if ((h !== MLK && h !== PRESIDENTS) || ds.dates[i].getUTCDay() !== 1) continue;
    for (let off = -5; off <= 1; off++) if (i + off >= 0 && i + off < ds.n) closure[i + off] = 1;
  }
  return { ...ds, days: { ...ds.days, closure } };
};

/** "2024–26": the seasons the average keyed `yr` pools. */
export const poolLabel = (yr: number) => {
  const h = (POOL - 1) / 2;
  return `${yr - h}–${String(yr + h).slice(2)}`;
};

// --- What the copy quotes ----------------------------------------------------

/** 1996 and today on each chart, the holiday weekend's Thu–Mon, and the ordinary (holidays left out) Thu–Mon. */
export type Facts = Record<StoryChart | "holiday" | "plain", { then: Season; now: Season }>;

export const buildFacts = (profiles: Profiles, holiday: Profiles, plain: Profiles, first: number, last: number): Facts | null => {
  const out = {} as Facts;
  for (const [id, src, chart] of [
    ...CHART_IDS.map((c) => [c, profiles, c] as const),
    ["holiday", holiday, "thuMon"] as const,
    ["plain", plain, "thuMon"] as const,
  ]) {
    const then = season(src, first, chart);
    const now = season(src, last, chart);
    if (!then || !now) return null;
    out[id] = { then, now };
  }
  return out;
};

// Thu–Mon days.
export const TM = { thu: 0, fri: 1, sat: 2, sun: 3, mon: 4, tue: 5 };
// Wed–Tue days.
export const WK = { wed: 0, thu: 1, fri: 2, sat: 3, sun: 4, mon: 5, tue: 6 };

/** One day's whole-day total one way, 3am to 3am. */
export const dayTotal = (s: Season, dir: Dir, day: number) => s.dayDir[dir][day];
