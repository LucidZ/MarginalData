import { useMemo, useState } from "react";
import { MISSING, type Dataset } from "../../I70Crossfilter/types";
import { useContainerWidth } from "../../I70Crossfilter/useContainerWidth";
import type { Profiles } from "../HeroCurve/heroData";
import LensChart from "./LensChart";
import { CHARTS, lensSeries } from "./lensData";
import { buildJumps, buildOrdinaryIndex, inRange, realWeekend, REF, thursdayOf, typicalWeekend, wbOverread, type Jump } from "./realData";

// The story's closing sandbox: any real Thursday-to-Monday at the tunnel,
// hour by hour, against a typical day of the same weekday, month and year.
// Same grammar as the storm beats: the typical days are the green fill, the
// real weekend the gold line over it.
// Shortcuts to weekends worth a look, previous / next, or any date. Under the
// chart, a card a day: snow, holidays and anything off about the data.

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

interface Props {
  ds: Dataset;
}

export default function WeekendFinder({ ds }: Props) {
  const ord = useMemo(() => buildOrdinaryIndex(ds), [ds]);
  const jumps = useMemo(() => buildJumps(ds), [ds]);
  const [thu, setThu] = useState<number>(() => jumps[0]?.thu ?? thursdayOf(ds, ds.n - 6));
  const [wrapRef, width] = useContainerWidth<HTMLDivElement>();
  const phone = width > 0 && width < 560;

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

  return (
    <section className="i70s-finder" ref={wrapRef}>
      <h2>Find a weekend</h2>
      <p className="i70s-finder-sub">
        The story's charts are averages, and averages smooth over storms, closures and holiday rushes. Here is any real
        Thursday to Monday since {ds.dates[0].getUTCFullYear()}, hour by hour, against a typical day of the same month.
        A quiet hour isn't always an easy one: when the road closes or backs up, fewer cars get through.
      </p>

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
    </section>
  );
}
