import { MISSING, type Dataset } from "../../I70Crossfilter/types";
import type { Dir, Prof, Profiles } from "../HeroCurve/heroData";
import { CHARTS, lensSeries, TM } from "./lensData";

// Real weekends, not averages: one Thursday-to-Monday's own hours, stored by
// weekday like a season's profile so LensChart draws it the same way, over
// the averages. Used by the storm beats and the closing comparison, which
// also builds its own averages here. Missing hours are NaN and draw as gaps.

/** Days read: Thursday through Wednesday (a Thu–Mon or Thu–Tue chart's last night runs past midnight to 3am). */
const SPAN_DAYS = 7;

/** One day's hours as recorded, NaN where an hour is missing. */
const dayProf = (ds: Dataset, i: number): Prof => {
  const read = (arr: Uint16Array) => Array.from({ length: 24 }, (_, h) => (arr[i * 24 + h] === MISSING ? NaN : arr[i * 24 + h]));
  return { wb: read(ds.wb), eb: read(ds.eb), n: 1 };
};

const emptyWeek = (): Prof[] => Array.from({ length: 7 }, () => ({ wb: null, eb: null, n: 0 }));

/** The day index of the Thursday on or before day i (Tuesday and Wednesday belong to the weekend before). */
export const thursdayOf = (ds: Dataset, i: number) => i - ((ds.dates[i].getUTCDay() - 4 + 7) % 7);

/** Whether a Thursday's whole span (Thu–Tue) is inside the data. */
export const inRange = (ds: Dataset, thu: number) => thu >= 0 && thu + SPAN_DAYS - 1 < ds.n;

/** The real Thu–Mon starting at day `thu`, by weekday. */
export const realWeekend = (ds: Dataset, thu: number): Prof[] => {
  const out = emptyWeek();
  for (let k = 0; k < SPAN_DAYS; k++) out[ds.dates[thu + k].getUTCDay()] = dayProf(ds, thu + k);
  return out;
};

/** Profiles key the reference line is stored under, beside the real weekend's year. */
export const REF = 0;

// --- The storm beats ------------------------------------------------------------

/** MLK weekend 2024: Thursday January 11. A storm through Sunday, the tunnel shut Monday afternoon. */
const STORM_THU = "2024-01-11";
/** Fewer than this many cars an hour both ways counts as shut. */
const SHUT = 50;

export interface Storm {
  yr: number;
  /** The storm weekend under its year, the average holiday weekend under REF. */
  profiles: Profiles;
  /** Snow at the weather station, Friday 8am to Tuesday 8am, inches. */
  snow: number;
  /** The weather station's name ("Dillon"). */
  station: string;
  /** Monday's longest run of shut hours, as a range on the Thu–Mon / Thu–Tue charts. */
  shut: [number, number] | null;
  /** Eastbound, 3am to 3am: Sunday + Monday in the storm and on the average holiday weekend. */
  sunMon: { storm: number; usual: number };
  /** Eastbound Tuesday in the storm, the average holiday Tuesday, and the average holiday Monday. */
  tue: { storm: number; usual: number; holMon: number };
}

/** The storm weekend against the average MLK and Presidents' Day weekend of `holiday`'s pool keyed `pool`. */
export const buildStorm = (ds: Dataset, holiday: Profiles, pool: number): Storm | null => {
  const thu = ds.dates.findIndex((d) => d.toISOString().slice(0, 10) === STORM_THU);
  const hol = holiday.get(pool);
  if (thu < 0 || !inRange(ds, thu) || !hol) return null;
  const yr = ds.dates[thu].getUTCFullYear();
  const profiles: Profiles = new Map([
    [yr, realWeekend(ds, thu)],
    [REF, hol],
  ]);
  const { dows } = CHARTS.thuTue;
  const series = (key: number, dir: Dir) => lensSeries(profiles, key, dows, dir);
  const [sEb, uEb, sWb] = [series(yr, "eb"), series(REF, "eb"), series(yr, "wb")];
  if (!sEb || !uEb || !sWb) return null;
  const day = (vals: number[], d: number) => vals.slice(d * 24, (d + 1) * 24).reduce((a, v) => a + v, 0);

  let snow = 0;
  for (let k = 1; k <= 4; k++) snow += ds.days.snowDay[thu + k] ?? 0;
  const stn = ds.days.wxStations[ds.days.wxStation[thu + 1]] ?? "";

  // The longest run of Monday hours with next to nothing either way.
  let shut: [number, number] | null = null;
  for (let i = TM.mon * 24, start = -1; i <= (TM.mon + 1) * 24; i++) {
    const quiet = i < (TM.mon + 1) * 24 && sWb[i] < SHUT && sEb[i] < SHUT;
    if (quiet && start < 0) start = i;
    if (!quiet && start >= 0) {
      if (!shut || i - start > shut[1] - shut[0]) shut = [start, i];
      start = -1;
    }
  }
  return {
    yr,
    profiles,
    snow,
    station: stn.charAt(0).toUpperCase() + stn.slice(1),
    shut,
    sunMon: { storm: day(sEb, TM.sun) + day(sEb, TM.mon), usual: day(uEb, TM.sun) + day(uEb, TM.mon) },
    tue: { storm: day(sEb, TM.tue), usual: day(uEb, TM.tue), holMon: day(uEb, TM.mon) },
  };
};

// --- The weekend finder's shortcuts ----------------------------------------------

export interface Jump {
  label: string;
  /** How the comparison's sentence names it ("the snowiest (2017, 23″)"). */
  phrase: string;
  thu: number;
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Weekends worth a look: the record busiest and snowiest, the story's storm, the latest New Year's and Fourth of July, the latest closure. */
export const buildJumps = (ds: Dataset): Jump[] => {
  const out: Jump[] = [];
  const thus: number[] = [];
  for (let i = 0; i < ds.n; i++) if (ds.dates[i].getUTCDay() === 4 && inRange(ds, i)) thus.push(i);

  const total = (thu: number) => {
    let s = 0;
    for (let k = 0; k < 5; k++) {
      if (!ds.days.complete[thu + k]) return -1;
      s += (ds.days.wbTotal[thu + k] ?? 0) + (ds.days.ebTotal[thu + k] ?? 0);
    }
    return s;
  };
  const busiest = thus.reduce((a, b) => (total(b) > total(a) ? b : a));
  out.push({ label: `Busiest on record (${ds.dates[busiest].getUTCFullYear()})`, phrase: `the busiest on record (${ds.dates[busiest].getUTCFullYear()})`, thu: busiest });

  // Snow from Thursday 8am to Tuesday 8am, on weekends the counter recorded.
  const snow = (thu: number) => {
    let s = 0;
    for (let k = 0; k < 5; k++) {
      if (ds.days.wbTotal[thu + k] == null && ds.days.ebTotal[thu + k] == null) return -1;
      s += ds.days.snowDay[thu + k] ?? 0;
    }
    return s;
  };
  const snowiest = thus.reduce((a, b) => (snow(b) > snow(a) ? b : a));
  const snowName = `(${ds.dates[snowiest].getUTCFullYear()}, ${Math.round(snow(snowiest))}″)`;
  out.push({ label: `Snowiest ${snowName}`, phrase: `the snowiest ${snowName}`, thu: snowiest });

  const storm = ds.dates.findIndex((d) => ymd(d) === STORM_THU);
  if (storm >= 0) out.push({ label: "MLK 2024 storm", phrase: "the MLK 2024 storm", thu: storm });

  // The latest New Year's Day and Fourth of July with their whole weekend in the data.
  for (const [md, name] of [
    ["01-01", "New Year's"],
    ["07-04", "Fourth of July"],
  ] as const)
    for (let i = ds.n - 1; i >= 0; i--) {
      if (ymd(ds.dates[i]).slice(5) !== md) continue;
      const thu = thursdayOf(ds, i);
      if (!inRange(ds, thu)) continue;
      out.push({ label: `${name} ${ds.dates[i].getUTCFullYear()}`, phrase: `${name} ${ds.dates[i].getUTCFullYear()}`, thu });
      break;
    }

  for (let i = ds.n - 1; i >= 0; i--) {
    const dow = ds.dates[i].getUTCDay();
    if (!ds.days.closure[i] || dow === 2 || dow === 3) continue;
    const thu = thursdayOf(ds, i);
    if (!inRange(ds, thu)) continue;
    out.push({ label: `Latest closure (${ds.dates[i].getUTCFullYear()})`, phrase: `the latest closure (${ds.dates[i].getUTCFullYear()})`, thu });
    break;
  }
  return out;
};

/** Westbound over-read about 13% from February 1 to April 20, 2017 (counter fault, left as recorded). */
const OVERREAD_2017 = ["2017-02-01", "2017-04-20"];
export const wbOverread = (d: Date) => {
  const s = ymd(d);
  return s >= OVERREAD_2017[0] && s <= OVERREAD_2017[1];
};

// --- The comparison's own averages ----------------------------------------------

/** MLK and Presidents' Day, days.json holiday codes. */
const SKI_HOLIDAYS = [1, 2];

/**
 * The kinds of weekend an average can pool. Ordinary kinds leave out any
 * Thursday-to-Wednesday span with a holiday in it; the holiday kind takes
 * only the spans around MLK and Presidents' Day. `name` reads in the
 * comparison's sentence ("… ski-season weekends in 2024–26").
 */
export const SEASONS = [
  { id: "ski", name: "ski-season", long: "January–March, holiday weekends left out", months: [0, 1, 2], holidays: "skip" },
  { id: "skiHol", name: "MLK & Presidents' Day", long: "MLK and Presidents' Day weekends", months: [0, 1, 2], holidays: "only" },
  { id: "summer", name: "summer", long: "June–August, holiday weekends left out", months: [5, 6, 7], holidays: "skip" },
  { id: "fall", name: "fall", long: "September–November, holiday weekends left out", months: [8, 9, 10], holidays: "skip" },
  { id: "all", name: "all", long: "all year, holiday weekends left out", months: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], holidays: "skip" },
] as const;
export type SeasonId = (typeof SEASONS)[number]["id"];
export const seasonById = (id: SeasonId) => SEASONS.find((s) => s.id === id)!;

/** The kind of weekend a real one is: a ski holiday, else its Saturday's season. */
export const seasonOfWeekend = (ds: Dataset, thu: number): SeasonId => {
  for (let k = 0; k < 5; k++) if (SKI_HOLIDAYS.includes(ds.days.holiday[thu + k])) return "skiHol";
  const m = ds.dates[thu + 2].getUTCMonth();
  return m <= 2 ? "ski" : m >= 5 && m <= 7 ? "summer" : m >= 8 && m <= 10 ? "fall" : "all";
};

export interface Avg {
  /** Each weekday's average hours, stored by weekday like a season's profile. */
  prof: Prof[];
  /** Saturdays in it, the number of weekends it averages. */
  weekends: number;
}

/**
 * The average day per weekday of one kind of weekend over years [from, to]:
 * complete days without a flagged closure. Westbound leaves out the days it
 * over-read in 2017.
 */
export const buildAverage = (ds: Dataset, from: number, to: number, season: SeasonId): Avg => {
  const { months, holidays } = seasonById(season);
  // Each Thursday-to-Wednesday span's holidays: any, and whether it's a ski holiday's.
  const anyHol = new Set<number>();
  const skiHol = new Set<number>();
  for (let i = 0; i < ds.n; i++) {
    const h = ds.days.holiday[i];
    if (!h) continue;
    anyHol.add(thursdayOf(ds, i));
    if (SKI_HOLIDAYS.includes(h)) skiHol.add(thursdayOf(ds, i));
  }
  const acc = Array.from({ length: 7 }, () => ({ wb: new Array(24).fill(0), eb: new Array(24).fill(0), nW: 0, nE: 0 }));
  for (let i = 0; i < ds.n; i++) {
    const d = ds.dates[i];
    const yr = d.getUTCFullYear();
    if (yr < from || yr > to || !(months as readonly number[]).includes(d.getUTCMonth())) continue;
    if (!ds.days.complete[i] || ds.days.closure[i]) continue;
    const thu = thursdayOf(ds, i);
    if (holidays === "skip" ? anyHol.has(thu) : !skiHol.has(thu)) continue;
    const s = acc[d.getUTCDay()];
    const wb = !wbOverread(d);
    for (let h = 0; h < 24; h++) {
      if (wb) s.wb[h] += ds.wb[i * 24 + h];
      s.eb[h] += ds.eb[i * 24 + h];
    }
    if (wb) s.nW++;
    s.nE++;
  }
  return {
    prof: acc.map((s) => ({
      wb: s.nW ? s.wb.map((v) => v / s.nW) : null,
      eb: s.nE ? s.eb.map((v) => v / s.nE) : null,
      n: s.nE,
    })),
    weekends: acc[6].nE,
  };
};
