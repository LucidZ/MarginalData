import { useMemo, useState } from "react";
import { MISSING, type Dataset } from "../../I70Crossfilter/types";
import { useContainerWidth } from "../../I70Crossfilter/useContainerWidth";
import type { Profiles } from "../HeroCurve/heroData";
import LensChart from "./LensChart";
import { CHARTS, lensSeries } from "./lensData";
import { DRIFT_WB } from "../HeroCurve/heroData";
import {
  buildAverage,
  buildJumps,
  buildOrdinaryIndex,
  inRange,
  MONTH_SETS,
  realWeekend,
  REF,
  thursdayOf,
  typicalWeekend,
  wbOverread,
  type Jump,
} from "./realData";

// The story's closing sandbox, in the story's grammar: the green fill is an
// average, and what it's compared with follows from what the reader picks.
// Two averages: the reader sets the green's months and years and the dashed
// one's years (same months, so it's never a mismatched season); gold, when
// on, is the cars the green adds over the dashed. One real weekend: any
// Thursday-to-Monday as a gold line over a typical day of the same weekday,
// month and year, with shortcuts, previous / next or any date, and a card a
// day under the chart (snow, holidays, anything off about the data).

const HOLIDAY_NAMES: Record<string, string> = {
  mlk: "MLK Day weekend",
  presidents: "Presidents' Day weekend",
  memorial: "Memorial Day weekend",
  july4: "Fourth of July",
  labor: "Labor Day weekend",
  thanksgiving: "Thanksgiving",
  xmas_ny: "Christmas–New Year's",
};
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const fmtDay = (d: Date, opts: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-US", { timeZone: "UTC", ...opts });
const ymd = (d: Date) => d.toISOString().slice(0, 10);

type Mode = "avg" | "weekend";
/** Profiles keys of the two averages. */
const GREEN = 1;
const DASHED = 2;
/** "2024–26", "2017–2021" across a decade, "2024" for one year. */
const yearsLabel = (a: number, b: number) =>
  a === b ? String(a) : Math.floor(a / 100) === Math.floor(b / 100) ? `${a}–${String(b).slice(2)}` : `${a}–${b}`;

interface Avgs {
  months: string;
  green: [number, number];
  dashed: [number, number];
}
/** Two averages worth a look; "today" is the story's 2024–26. On phones, two short lines (the key says the rest). */
const PRESETS: (Avgs & { label: string; phone: [string, string] })[] = [
  { label: "Ski season, 1996–98 vs today", phone: ["Ski season", "vs 1996–98"], months: "ski", green: [2024, 2026], dashed: [1996, 1998] },
  { label: "Summer, 1996–98 vs today", phone: ["Summer", "vs 1996–98"], months: "summer", green: [2024, 2026], dashed: [1996, 1998] },
  { label: "Before COVID vs today", phone: ["Ski season", "vs pre-COVID"], months: "ski", green: [2024, 2026], dashed: [2017, 2019] },
];

/** A from–to pair of year menus; moving one past the other drags it along. */
function YearRange({ years, value, onChange, label }: { years: number[]; value: [number, number]; onChange: (v: [number, number]) => void; label: string }) {
  const [a, b] = value;
  return (
    <span className="i70s-cmp-years">
      <select aria-label={`${label}, from`} value={a} onChange={(e) => onChange([Number(e.target.value), Math.max(b, Number(e.target.value))])}>
        {years.map((y) => (
          <option key={y}>{y}</option>
        ))}
      </select>
      –
      <select aria-label={`${label}, to`} value={b} onChange={(e) => onChange([Math.min(a, Number(e.target.value)), Number(e.target.value)])}>
        {years.map((y) => (
          <option key={y}>{y}</option>
        ))}
      </select>
    </span>
  );
}

interface Props {
  ds: Dataset;
}

export default function WeekendFinder({ ds }: Props) {
  const ord = useMemo(() => buildOrdinaryIndex(ds), [ds]);
  const jumps = useMemo(() => buildJumps(ds), [ds]);
  const [thu, setThu] = useState<number>(() => jumps[0]?.thu ?? thursdayOf(ds, ds.n - 6));
  const [wrapRef, width] = useContainerWidth<HTMLDivElement>();
  const phone = width > 0 && width < 560;

  const [mode, setMode] = useState<Mode>("avg");
  const [avgs, setAvgs] = useState<Avgs>(PRESETS[0]);
  const [holidays, setHolidays] = useState(false);
  const [extra, setExtra] = useState(false);
  const allYears = useMemo(() => {
    const [a, b] = [ds.dates[0].getUTCFullYear(), ds.dates[ds.n - 1].getUTCFullYear()];
    return Array.from({ length: b - a + 1 }, (_, k) => a + k);
  }, [ds]);
  const monthSet = MONTH_SETS.find((m) => m.id === avgs.months) ?? MONTH_SETS[0];
  const green = useMemo(() => buildAverage(ds, ...avgs.green, monthSet.months, holidays), [ds, avgs.green, monthSet, holidays]);
  const dashed = useMemo(() => buildAverage(ds, ...avgs.dashed, monthSet.months, holidays), [ds, avgs.dashed, monthSet, holidays]);
  const avgProfiles: Profiles = useMemo(
    () =>
      new Map([
        [GREEN, green.prof],
        [DASHED, dashed.prof],
      ]),
    [green, dashed],
  );
  const greenName = `${monthSet.short} ${yearsLabel(...avgs.green)}`;
  const dashedName = `${monthSet.short} ${yearsLabel(...avgs.dashed)}`;
  const avgName = (k: number) => (k === GREEN ? greenName : dashedName);
  const drift = [avgs.green, avgs.dashed].some(([a, b]) => a <= DRIFT_WB.to && b >= DRIFT_WB.from);
  const presetOn = (p: Avgs) => p.months === avgs.months && p.green.join() === avgs.green.join() && p.dashed.join() === avgs.dashed.join();

  // One fixed hourly scale for every weekend, so stepping through them compares like with like: the
  // counter's busiest hours bar a handful of faulty readings (the 99.99th percentile), stretched
  // only for a weekend that goes past it.
  const baseMax = useMemo(() => {
    const all: number[] = [];
    for (const arr of [ds.wb, ds.eb]) for (const v of arr) if (v !== MISSING) all.push(v);
    all.sort((a, b) => a - b);
    return all[Math.floor(all.length * 0.9999)] * 1.08;
  }, [ds]);

  const yr = ds.dates[thu].getUTCFullYear();
  const profiles: Profiles = useMemo(
    () =>
      new Map([
        [yr, realWeekend(ds, thu)],
        [REF, typicalWeekend(ds, ord, thu)],
      ]),
    [ds, ord, thu, yr],
  );
  const eventLine = useMemo(() => {
    const dows = CHARTS.thuMon.dows;
    return { wb: lensSeries(profiles, yr, dows, "wb"), eb: lensSeries(profiles, yr, dows, "eb"), reveal: 1, name: "This weekend" };
  }, [profiles, yr]);
  const yMax = useMemo(() => {
    let mx = baseMax;
    for (let k = 0; k < 6; k++)
      for (let h = 0; h < 24; h++)
        for (const arr of [ds.wb, ds.eb]) {
          const v = arr[(thu + k) * 24 + h];
          if (v !== MISSING) mx = Math.max(mx, v * 1.08);
        }
    return mx;
  }, [ds, thu, baseMax]);

  const days = Array.from({ length: 5 }, (_, k) => thu + k);
  const mon = days[4];
  const months = [...new Set(days.map((i) => ds.dates[i].getUTCMonth()))];
  const typicalName = `Typical ${months.map((m) => MONTHS[m]).join("/")} ${yr} days`;
  const range = `${fmtDay(ds.dates[thu], { weekday: "short", month: "short", day: "numeric" })} – ${fmtDay(ds.dates[mon], {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  })}`;

  const go = (t: number) => inRange(ds, t) && setThu(t);
  const onDate = (v: string) => {
    const i = ds.dates.findIndex((d) => ymd(d) === v);
    if (i >= 0) go(thursdayOf(ds, i));
  };

  const weekendView = (
    <>
      <div className="i70w-controls i70s-finder-jumps" role="group" aria-label="Weekends worth a look">
        {jumps.map((j: Jump) => (
          <button key={j.label} className="i70w-btn" aria-pressed={j.thu === thu} onClick={() => setThu(j.thu)}>
            {j.label}
          </button>
        ))}
      </div>
      <div className="i70w-controls i70s-finder-nav">
        <button className="i70w-btn" onClick={() => go(thu - 7)} disabled={!inRange(ds, thu - 7)} aria-label="Previous weekend">
          ← {phone ? "" : "Previous"}
        </button>
        <input
          type="date"
          aria-label="Any date"
          value={ymd(ds.dates[thu])}
          min={ymd(ds.dates[0])}
          max={ymd(ds.dates[ds.n - 6])}
          onChange={(e) => onDate(e.target.value)}
        />
        <button className="i70w-btn" onClick={() => go(thu + 7)} disabled={!inRange(ds, thu + 7)} aria-label="Next weekend">
          {phone ? "" : "Next"} →
        </button>
        <strong className="i70s-finder-range">{range}</strong>
      </div>

      <div className="i70s-key" aria-hidden>
        <span className="i70s-key-now">{typicalName}</span>
        <span className="i70s-key-event">This weekend</span>
      </div>
      <LensChart
        profiles={profiles}
        chart="thuMon"
        season={REF}
        pin={null}
        showTrail={false}
        hl={null}
        yMax={yMax}
        valueLabel="Vehicles per hour"
        seasonName={() => typicalName}
        eventLine={eventLine}
        height={phone ? 300 : 420}
      />

      <ol className="i70s-days" style={{ paddingLeft: phone ? 54 : 68, paddingRight: phone ? 10 : 24 }}>
        {days.map((i) => {
          const d = ds.dates[i];
          const snow = ds.days.snowDay[i];
          const hol = ds.days.holidays[ds.days.holiday[i]];
          const notes = [
            hol && hol !== "none" ? HOLIDAY_NAMES[hol] ?? hol : null,
            ds.days.closure[i] ? "Likely closure" : null,
            !ds.days.complete[i] ? "Missing hours" : null,
            wbOverread(d) ? "Westbound reads ~13% high" : null,
          ].filter(Boolean);
          return (
            <li key={i}>
              <strong>{fmtDay(d, phone ? { month: "numeric", day: "numeric" } : { month: "short", day: "numeric" })}</strong>
              <span className="i70s-day-snow">{snow == null ? "Snow n/a" : snow > 0 ? `❄ ${snow}″` : "No snow"}</span>
              {notes.map((n) => (
                <span key={n} className="i70s-day-note">
                  {n}
                </span>
              ))}
            </li>
          );
        })}
      </ol>
    </>
  );

  const empty = !green.weekends || !dashed.weekends;
  const avgView = (
    <>
      <div className="i70w-controls i70s-finder-jumps i70s-cmp-presets" role="group" aria-label="Averages worth a look">
        {PRESETS.map((p) => (
          <button key={p.label} className="i70w-btn" aria-label={p.label} aria-pressed={presetOn(p)} onClick={() => setAvgs(p)}>
            {phone ? p.phone.map((l) => <span key={l}>{l}</span>) : p.label}
          </button>
        ))}
      </div>
      <div className="i70w-controls i70s-cmp-row">
        <span className="i70s-cmp-label is-now">Average</span>
        <select aria-label="Months" value={avgs.months} onChange={(e) => setAvgs({ ...avgs, months: e.target.value })}>
          {MONTH_SETS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
        <YearRange years={allYears} value={avgs.green} label="Average's years" onChange={(v) => setAvgs({ ...avgs, green: v })} />
        <label className="i70s-cmp-check">
          <input type="checkbox" checked={holidays} onChange={(e) => setHolidays(e.target.checked)} /> Include holiday weekends
        </label>
      </div>
      <div className="i70w-controls i70s-cmp-row">
        <span className="i70s-cmp-label is-then">Compared with</span>
        <YearRange years={allYears} value={avgs.dashed} label="Compared years" onChange={(v) => setAvgs({ ...avgs, dashed: v })} />
        <span className="i70s-cmp-same">same months</span>
        <label className="i70s-cmp-check">
          <input type="checkbox" checked={extra} onChange={(e) => setExtra(e.target.checked)} /> Show extra cars in gold
        </label>
      </div>

      <div className="i70s-key" aria-hidden>
        <span className="i70s-key-now">{greenName}</span>
        <span className="i70s-key-then">{dashedName}</span>
        {extra && <span className="i70s-key-gold">Extra cars</span>}
      </div>
      <LensChart
        profiles={avgProfiles}
        chart="thuMon"
        season={GREEN}
        pin={DASHED}
        showTrail={false}
        hl={extra ? { kind: "extra", dirs: ["wb", "eb"] } : null}
        yMax={baseMax}
        seasonName={avgName}
        height={phone ? 300 : 420}
      />
      <p className="i70s-cmp-note">
        {empty
          ? "No complete weekends in those months and years: try a wider span."
          : `Averages of ${green.weekends} and ${dashed.weekends} weekends${holidays ? "" : ", holiday weekends left out"}.`}
        {drift && ` Westbound ${DRIFT_WB.from}–${String(DRIFT_WB.to).slice(2)}: the counter's clock likely ran up to 1¼ hours early.`}
      </p>
    </>
  );

  return (
    <section className="i70s-finder" ref={wrapRef}>
      <h2>Compare weekends</h2>
      <p className="i70s-finder-sub">
        Set any months and years as the green average, then compare it with other years (dashed) or with one real
        weekend (gold).
        {mode === "weekend" && " A quiet hour isn't always an easy one: when the road closes or backs up, fewer cars get through."}
      </p>
      <div className="i70w-controls">
        <span className="i70w-seg" role="group" aria-label="Compare with">
          <button aria-pressed={mode === "avg"} onClick={() => setMode("avg")}>
            Two averages
          </button>
          <button aria-pressed={mode === "weekend"} onClick={() => setMode("weekend")}>
            One real weekend
          </button>
        </span>
      </div>
      {mode === "avg" ? avgView : weekendView}
    </section>
  );
}
