import { useMemo, useRef, useState } from "react";
import { scaleBand, scaleLinear } from "d3";
import { fmtCompact, fmtInt } from "../../I70Crossfilter/format";
import { MISSING, type Dataset } from "../../I70Crossfilter/types";
import { useContainerWidth } from "../../I70Crossfilter/useContainerWidth";
import { DRIFT_WB, type Prof, type Profiles } from "../HeroCurve/heroData";
import LensChart from "./LensChart";
import { OFFSET } from "./lensData";
import { buildJumps, wbOverread } from "./realData";

// The story's closing sandbox, a crossfilter like the one the story grew out
// of, on the Wed–Tue chart. Two filters, months and years: the weeks they
// match make the green average, and each filter's bars show average daily
// traffic under the OTHER filter (pick Jan–Mar and the years become the ski
// trend; pick 2024–26 and the months become this decade's seasons). "Pin"
// freezes the current selection as the dashed line, outlined dashed on the
// bars too. Gold is one real week, picked by date, whatever the filters say.
//
// A week runs Wednesday to Tuesday (the chart's span) and belongs to its
// Saturday's month and year. Weeks with any holiday in them are left out of
// the averages and the bars; days with missing hours or a likely closure are
// left out; westbound skips the days it over-read in 2017.

const HOLIDAY_NAMES: Record<string, string> = {
  mlk: "MLK Day weekend",
  presidents: "Presidents' Day weekend",
  memorial: "Memorial Day weekend",
  july4: "Fourth of July",
  labor: "Labor Day weekend",
  thanksgiving: "Thanksgiving",
  xmas_ny: "Christmas–New Year's",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ALL_MONTHS = (1 << 12) - 1;
const maskOf = (...ms: number[]) => ms.reduce((a, m) => a | (1 << m), 0);
const has = (mask: number, m: number) => (mask >> m) & 1;
const MONTH_PRESETS = [
  { label: "Jan–Mar", mask: maskOf(0, 1, 2) },
  { label: "Jun–Aug", mask: maskOf(5, 6, 7) },
  { label: "Sep–Nov", mask: maskOf(8, 9, 10) },
  { label: "All", mask: ALL_MONTHS },
];

/** Profiles keys of the two averages. */
const GREEN = 1;
const DASHED = 2;

interface Sel {
  /** Months as a 12-bit mask, bit 0 = January. Never empty. */
  months: number;
  from: number;
  to: number;
}
const sameSel = (a: Sel | null, b: Sel | null) => !!a && !!b && a.months === b.months && a.from === b.from && a.to === b.to;

/** "Dec–Mar", "Jan, Jul–Aug", "all year": runs read round the calendar, so a winter can wrap. */
const monthsLabel = (mask: number) => {
  if (mask === ALL_MONTHS) return "All year";
  const off = MONTHS.findIndex((_, m) => !has(mask, m));
  const runs: string[] = [];
  let start = -1;
  for (let k = 1; k <= 12; k++) {
    const m = (off + k) % 12;
    const on = k < 12 && has(mask, m);
    if (on && start < 0) start = m;
    if (!on && start >= 0) {
      const end = (m + 11) % 12;
      runs.push(start === end ? MONTHS[start] : `${MONTHS[start]}–${MONTHS[end]}`);
      start = -1;
    }
  }
  return runs.join(", ");
};
/** "2024", "2024–26", "1999–2001". */
const yearsLabel = (a: number, b: number) =>
  a === b ? String(a) : Math.floor(a / 100) === Math.floor(b / 100) ? `${a}–${String(b).slice(2)}` : `${a}–${b}`;
const selLabel = (s: Sel) => `${monthsLabel(s.months)}, ${yearsLabel(s.from, s.to)}`;

const fmtDay = (d: Date, opts: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-US", { timeZone: "UTC", ...opts });
const ymd = (d: Date) => d.toISOString().slice(0, 10);
/** The day index of the Wednesday on or before day i. */
const wedOf = (ds: Dataset, i: number) => i - ((ds.dates[i].getUTCDay() - 3 + 7) % 7);

interface Week {
  wed: number;
  month: number;
  year: number;
  holiday: boolean;
}

/** A day the averages can use: every hour recorded, no likely closure. */
const usable = (ds: Dataset, i: number) => !!ds.days.complete[i] && !ds.days.closure[i];

/** The average day per weekday over the weeks a selection matches, and how many weeks that is. */
const averageOf = (ds: Dataset, weeks: Week[], sel: Sel): { prof: Prof[]; weeks: number } => {
  const acc = Array.from({ length: 7 }, () => ({ wb: new Array(24).fill(0), eb: new Array(24).fill(0), nW: 0, nE: 0 }));
  let n = 0;
  for (const w of weeks) {
    if (w.holiday || !has(sel.months, w.month) || w.year < sel.from || w.year > sel.to) continue;
    let any = false;
    for (let k = 0; k < 7; k++) {
      const i = w.wed + k;
      if (!usable(ds, i)) continue;
      any = true;
      const s = acc[ds.dates[i].getUTCDay()];
      const wb = !wbOverread(ds.dates[i]);
      for (let h = 0; h < 24; h++) {
        if (wb) s.wb[h] += ds.wb[i * 24 + h];
        s.eb[h] += ds.eb[i * 24 + h];
      }
      if (wb) s.nW++;
      s.nE++;
    }
    if (any) n++;
  }
  return {
    prof: acc.map((s) => ({ wb: s.nW ? s.wb.map((v) => v / s.nW) : null, eb: s.nE ? s.eb.map((v) => v / s.nE) : null, n: s.nE })),
    weeks: n,
  };
};

/**
 * A real week's hours on the chart: 3am Wednesday to 3am the Wednesday after,
 * read straight from the days, NaN where an hour is missing.
 */
const realSeries = (wed: number, arr: Uint16Array) =>
  Array.from({ length: 7 * 24 }, (_, k) => {
    const v = arr[wed * 24 + OFFSET + k];
    return v === MISSING ? NaN : v;
  });

// --- One filter's bars -----------------------------------------------------------

interface BarsProps {
  title: string;
  /** The readout when nothing is hovered: what the bars are under the other filter. */
  hint: string;
  labels: string[];
  /** Avg vehicles a day, null = no usable weeks. */
  values: (number | null)[];
  weeks: number[];
  on: (k: number) => boolean;
  pinned: ((k: number) => boolean) | null;
  /** The busiest month-year cell: the fixed top of the scale. */
  domainMax: number;
  /** Shorter labels when the bars are narrow ("J" for "Jan"); keys to label when thinned. */
  tick: (k: number, step: number) => string | null;
  onTap: (k: number) => void;
  onRange: (a: number, b: number) => void;
  head?: React.ReactNode;
}

const BAR_H = 120;
const BM = { top: 10, right: 4, bottom: 20, left: 36 };

function FilterBars({ title, hint, labels, values, weeks, on, pinned, domainMax, tick, onTap, onRange, head }: BarsProps) {
  const [ref, width] = useContainerWidth<HTMLDivElement>(300);
  const [hover, setHover] = useState<number | null>(null);
  const drag = useRef<{ anchor: number; moved: boolean } | null>(null);
  const innerW = Math.max(width - BM.left - BM.right, 50);
  const innerH = BAR_H - BM.top - BM.bottom;
  const keys = useMemo(() => labels.map((_, k) => k), [labels]);
  const x = useMemo(() => scaleBand<number>().domain(keys).range([0, innerW]).paddingInner(0.18).paddingOuter(0.05), [keys, innerW]);
  // The top is the busiest month-year on record, not a rounded tick, so the bars fill the height and
  // the scale stays put as the filters change; the top line is labelled with it.
  const max = Math.max(1, domainMax, ...values.map((v) => v ?? 0));
  const y = useMemo(() => scaleLinear().domain([0, max]).range([innerH, 0]), [max, innerH]);
  const ticks = y.ticks(3).filter((t) => t < domainMax * 0.85);
  const step = x.step();
  const barW = Math.min(x.bandwidth(), 26);
  const barPath = (cx: number, h: number) => {
    const r = Math.min(3, barW / 2, h);
    return `M${cx - barW / 2},${innerH}V${innerH - h + r}q0,${-r} ${r},${-r}h${barW - 2 * r}q${r},0 ${r},${r}V${innerH}Z`;
  };
  const keyAt = (clientX: number, el: SVGSVGElement) => {
    const px = clientX - el.getBoundingClientRect().left - BM.left;
    return Math.max(0, Math.min(keys.length - 1, Math.floor(px / step)));
  };
  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    drag.current = { anchor: keyAt(e.clientX, e.currentTarget), moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const k = keyAt(e.clientX, e.currentTarget);
    setHover(k);
    const d = drag.current;
    if (!d || (k === d.anchor && !d.moved)) return;
    d.moved = true;
    onRange(Math.min(d.anchor, k), Math.max(d.anchor, k));
  };
  const onUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) onTap(keyAt(e.clientX, e.currentTarget));
  };
  const v = hover == null ? null : values[hover];
  const readout =
    hover == null ? hint : v == null ? `${labels[hover]}: no complete weeks` : `${labels[hover]}: ${fmtInt(v)} a day · ${weeks[hover]} week${weeks[hover] === 1 ? "" : "s"}`;

  return (
    <div className="i70s-xf-card" ref={ref}>
      <div className="i70s-xf-head">
        <h3>{title}</h3>
        {head}
      </div>
      <div className="i70s-xf-readout">{readout}</div>
      <svg
        width={width}
        height={BAR_H}
        className="i70s-xf-bars"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => (drag.current = null)}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label={`${title}: average vehicles a day. Tap or drag to filter.`}
      >
        <g transform={`translate(${BM.left},${BM.top})`}>
          {ticks.map((t) => (
            <g key={t} transform={`translate(0,${y(t)})`}>
              <line x2={innerW} className="i70s-xf-grid" />
              <text x={-6} dy="0.32em" textAnchor="end" className="i70s-xf-tick">
                {fmtCompact(t)}
              </text>
            </g>
          ))}
          <g transform={`translate(0,${y(domainMax)})`}>
            <line x2={innerW} className="i70s-xf-max" />
            <text x={-6} dy="0.32em" textAnchor="end" className="i70s-xf-tick">
              {fmtCompact(domainMax)}
            </text>
          </g>
          {keys.map((k) => {
            const val = values[k];
            const h = val == null ? 0 : innerH - y(val);
            const cx = x(k)! + x.bandwidth() / 2;
            const label = tick(k, step);
            return (
              <g key={k}>
                {hover === k && <rect x={x(k)! - (step - x.bandwidth()) / 2} width={step} height={innerH} className="i70s-xf-hover" />}
                {h > 0 && <path className={`i70s-xf-bar${on(k) ? " is-on" : ""}`} d={barPath(cx, h)} />}
                {h > 0 && pinned?.(k) && <path className="i70s-xf-pin" d={barPath(cx, h)} />}
                {label && (
                  <text x={cx} y={innerH + 14} textAnchor="middle" className="i70s-xf-tick">
                    {label}
                  </text>
                )}
              </g>
            );
          })}
          <line x2={innerW} y1={innerH} y2={innerH} className="i70s-xf-baseline" />
        </g>
      </svg>
    </div>
  );
}

// --- The explorer ------------------------------------------------------------------

export default function WeekExplorer({ ds }: { ds: Dataset }) {
  const [wrapRef, width] = useContainerWidth<HTMLDivElement>();
  const phone = width > 0 && width < 560;
  const jumps = useMemo(() => buildJumps(ds), [ds]);

  // Every Wed–Tue week in the data, with its Saturday's month and year and whether it holds a holiday.
  const weeks = useMemo(() => {
    const out: Week[] = [];
    for (let w = wedOf(ds, 0) + (ds.dates[0].getUTCDay() === 3 ? 0 : 7); w + 6 < ds.n; w += 7) {
      let holiday = false;
      for (let k = 0; k < 7; k++) if (ds.days.holiday[w + k]) holiday = true;
      const sat = ds.dates[w + 3];
      out.push({ wed: w, month: sat.getUTCMonth(), year: sat.getUTCFullYear(), holiday });
    }
    return out;
  }, [ds]);
  const y0 = weeks[0].year;
  const y1 = weeks[weeks.length - 1].year;
  const years = useMemo(() => Array.from({ length: y1 - y0 + 1 }, (_, k) => y0 + k), [y0, y1]);

  // Each (month, year) cell's daily totals both ways, for the bars.
  const cells = useMemo(() => {
    const sum = new Float64Array(12 * years.length);
    const days = new Uint16Array(12 * years.length);
    const nWeeks = new Uint16Array(12 * years.length);
    for (const w of weeks) {
      if (w.holiday) continue;
      const c = w.month * years.length + (w.year - y0);
      let any = false;
      for (let k = 0; k < 7; k++) {
        const i = w.wed + k;
        const [a, b] = [ds.days.wbTotal[i], ds.days.ebTotal[i]];
        if (!usable(ds, i) || wbOverread(ds.dates[i]) || a == null || b == null) continue;
        sum[c] += a + b;
        days[c]++;
        any = true;
      }
      if (any) nWeeks[c]++;
    }
    // One fixed scale for both charts: a bar averages cells, so it can't pass the busiest cell (cells of a week or more).
    let max = 0;
    for (let c = 0; c < sum.length; c++) if (days[c] >= 7) max = Math.max(max, sum[c] / days[c]);
    return { sum, days, nWeeks, max };
  }, [ds, weeks, years, y0]);

  // Opens on the story's comparison: January–March today, against the same in the late 90s.
  const [sel, setSel] = useState<Sel>({ months: maskOf(0, 1, 2), from: y1 - 2, to: y1 });
  const [pin, setPin] = useState<Sel | null>({ months: maskOf(0, 1, 2), from: y0, to: y0 + 2 });
  const [wed, setWed] = useState<number | null>(null);

  const green = useMemo(() => averageOf(ds, weeks, sel), [ds, weeks, sel]);
  const ref = useMemo(() => (pin ? averageOf(ds, weeks, pin) : null), [ds, weeks, pin]);
  const profiles: Profiles = useMemo(() => {
    const out: Profiles = new Map([[GREEN, green.prof]]);
    if (ref) out.set(DASHED, ref.prof);
    return out;
  }, [green, ref]);

  // Months under the selected years; years under the selected months.
  const monthBars = useMemo(() => {
    const values: (number | null)[] = [];
    const nW: number[] = [];
    for (let m = 0; m < 12; m++) {
      let s = 0;
      let d = 0;
      let w = 0;
      for (let y = sel.from; y <= sel.to; y++) {
        const c = m * years.length + (y - y0);
        s += cells.sum[c];
        d += cells.days[c];
        w += cells.nWeeks[c];
      }
      values.push(d ? s / d : null);
      nW.push(w);
    }
    return { values, nW };
  }, [cells, sel.from, sel.to, years, y0]);
  const yearBars = useMemo(() => {
    const values: (number | null)[] = [];
    const nW: number[] = [];
    for (const y of years) {
      let s = 0;
      let d = 0;
      let w = 0;
      for (let m = 0; m < 12; m++) {
        if (!has(sel.months, m)) continue;
        const c = m * years.length + (y - y0);
        s += cells.sum[c];
        d += cells.days[c];
        w += cells.nWeeks[c];
      }
      values.push(d ? s / d : null);
      nW.push(w);
    }
    return { values, nW };
  }, [cells, sel.months, years, y0]);

  // The gold week: a usable one has all its hours' days in the data, 3am Wednesday to 3am the Wednesday after.
  const inRange = (w: number) => w >= 0 && w + 7 < ds.n;
  const firstWed = useMemo(() => {
    let w = wedOf(ds, 0);
    while (!inRange(w)) w += 7;
    return w;
  }, [ds]);
  const lastWed = useMemo(() => {
    let w = wedOf(ds, ds.n - 1);
    while (!inRange(w)) w -= 7;
    return w;
  }, [ds]);
  const go = (w: number) => inRange(w) && setWed(w);
  const onDate = (v: string) => {
    const i = ds.dates.findIndex((d) => ymd(d) === v);
    if (i >= 0) go(wedOf(ds, i));
  };
  const jump = wed == null ? null : jumps.find((j) => j.thu === wed + 1);
  const goldValue = wed == null ? "none" : jump ? `j:${jump.thu}` : "custom";
  const onGold = (v: string) => {
    if (v === "none") setWed(null);
    else if (v === "pick") setWed(lastWed);
    else if (v.startsWith("j:")) go(Number(v.slice(2)) - 1);
  };
  const goldName = wed == null ? "" : `Week of ${fmtDay(ds.dates[wed], { month: "short", day: "numeric", year: "numeric" })}`;
  const eventLine = useMemo(
    () => (wed == null ? null : { wb: realSeries(wed, ds.wb), eb: realSeries(wed, ds.eb), reveal: 1, name: goldName }),
    [ds, wed, goldName],
  );

  // One fixed hourly scale for every choice (the counter's busiest hours bar a handful of faulty
  // readings), stretched only for a real week that goes past it.
  const baseMax = useMemo(() => {
    const all: number[] = [];
    for (const arr of [ds.wb, ds.eb]) for (const v of arr) if (v !== MISSING) all.push(v);
    all.sort((a, b) => a - b);
    return all[Math.floor(all.length * 0.9999)] * 1.08;
  }, [ds]);
  const yMax = useMemo(() => {
    let mx = baseMax;
    if (wed != null)
      for (let k = 0; k <= 7; k++)
        for (let h = 0; h < 24; h++)
          for (const arr of [ds.wb, ds.eb]) {
            const v = arr[(wed + k) * 24 + h];
            if (v !== MISSING) mx = Math.max(mx, v * 1.08);
          }
    return mx;
  }, [ds, wed, baseMax]);

  // Months: tap toggles one (never the last), drag picks a run. Years: tap picks one, drag a range.
  const toggleMonth = (m: number) => {
    const next = sel.months ^ (1 << m);
    if (next) setSel({ ...sel, months: next });
  };
  const monthRun = (a: number, b: number) => setSel({ ...sel, months: maskOf(...Array.from({ length: b - a + 1 }, (_, k) => a + k)) });
  const yearRange = (a: number, b: number) => setSel({ ...sel, from: y0 + a, to: y0 + b });

  const days = wed == null ? [] : Array.from({ length: 7 }, (_, k) => wed + k);
  const range =
    wed == null
      ? ""
      : `${fmtDay(ds.dates[wed], { weekday: "short", month: "short", day: "numeric" })} – ${fmtDay(ds.dates[wed + 6], {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      })}`;
  const drift = [sel, ...(pin ? [pin] : [])].some((s) => s.from <= DRIFT_WB.to && s.to >= DRIFT_WB.from);
  const weeksTxt = (n: number) => `${n} week${n === 1 ? "" : "s"}`;
  const yearEvery = (step: number) => [1, 2, 5, 10].find((e) => e * step >= 30) ?? 10;

  return (
    <section className="i70s-finder" ref={wrapRef}>
      <h2>Compare weeks</h2>
      <p className="i70s-finder-sub">Pick months and years under the chart to set the green average, pin it to keep it as the dashed line, and add any real week in gold.</p>

      <div className="i70w-controls i70s-xf-controls">
        <button className="i70w-btn" onClick={() => setPin(sel)} disabled={sameSel(sel, pin)}>
          Pin green as dashed
        </button>
        {pin && (
          <button className="i70w-btn" onClick={() => setPin(null)}>
            Clear dashed
          </button>
        )}
        <label className="i70s-xf-gold">
          <span>Gold</span>
          <select value={goldValue} onChange={(e) => onGold(e.target.value)} aria-label="Real week">
            <option value="none">no real week</option>
            {jumps.map((j) => (
              <option key={j.label} value={`j:${j.thu}`}>
                {j.label}
              </option>
            ))}
            {goldValue === "custom" && <option value="custom">{goldName}</option>}
            <option value="pick">a week you pick…</option>
          </select>
        </label>
        {wed != null && (
          <span className="i70s-finder-nav i70s-xf-nav">
            <button className="i70w-btn" onClick={() => go(wed - 7)} disabled={!inRange(wed - 7)} aria-label="Previous week">
              ←
            </button>
            <input type="date" aria-label="Any date" value={ymd(ds.dates[wed])} min={ymd(ds.dates[firstWed])} max={ymd(ds.dates[lastWed])} onChange={(e) => onDate(e.target.value)} />
            <button className="i70w-btn" onClick={() => go(wed + 7)} disabled={!inRange(wed + 7)} aria-label="Next week">
              →
            </button>
          </span>
        )}
      </div>

      <p className="i70s-key i70s-xf-key">
        <span className="i70s-key-now">
          {selLabel(sel)} · {weeksTxt(green.weeks)}
        </span>
        {pin && ref && (
          <span className="i70s-key-then">
            {selLabel(pin)} · {weeksTxt(ref.weeks)}
          </span>
        )}
        {wed != null && <span className="i70s-xf-key-gold">{range}</span>}
      </p>

      <LensChart
        profiles={profiles}
        chart="week"
        season={GREEN}
        pin={ref ? DASHED : null}
        showTrail={false}
        hl={null}
        yMax={yMax}
        valueLabel={wed == null ? "Avg. vehicles per hour" : "Vehicles per hour"}
        seasonName={(k) => (k === GREEN ? selLabel(sel) : pin ? selLabel(pin) : "")}
        eventLine={eventLine}
        height={phone ? 300 : 420}
      />

      {days.length > 0 && (
        <ol
          className={`i70s-days${phone ? " is-tight" : ""}`}
          style={{ gridTemplateColumns: "repeat(7, minmax(0, 1fr))", paddingLeft: phone ? 54 : 68, paddingRight: phone ? 10 : 24 }}
        >
          {days.map((i) => {
            const d = ds.dates[i];
            const snow = ds.days.snowDay[i];
            const hol = ds.days.holidays[ds.days.holiday[i]];
            // Seven cards on a phone are too narrow for the notes: short tags, the full note on hover.
            const notes = [
              hol && hol !== "none" ? [HOLIDAY_NAMES[hol] ?? hol, "Hol."] : null,
              ds.days.closure[i] ? ["Likely closure", "Closed?"] : null,
              !ds.days.complete[i] ? ["Missing hours", "Gaps"] : null,
              wbOverread(d) ? ["Westbound reads ~13% high", "WB high"] : null,
            ].filter((n): n is string[] => n != null);
            return (
              <li key={i}>
                <strong>{fmtDay(d, phone ? { month: "numeric", day: "numeric" } : { month: "short", day: "numeric" })}</strong>
                <span className="i70s-day-snow">{snow == null ? "Snow n/a" : snow > 0 ? `❄ ${snow}″` : "No snow"}</span>
                {notes.map(([full, short]) => (
                  <span key={full} className="i70s-day-note" title={full}>
                    {phone ? short : full}
                  </span>
                ))}
              </li>
            );
          })}
        </ol>
      )}

      <div className="i70s-xf-filters">
        <FilterBars
          title="Months"
          hint={`Avg. vehicles a day, both ways, ${yearsLabel(sel.from, sel.to)}`}
          labels={MONTHS}
          values={monthBars.values}
          weeks={monthBars.nW}
          on={(m) => !!has(sel.months, m)}
          pinned={pin ? (m) => !!has(pin.months, m) : null}
          domainMax={cells.max}
          tick={(m, step) => (step < 24 ? MONTHS[m][0] : MONTHS[m])}
          onTap={toggleMonth}
          onRange={monthRun}
          head={
            <span className="i70s-xf-presets">
              {MONTH_PRESETS.map((p) => (
                <button key={p.label} aria-pressed={sel.months === p.mask} onClick={() => setSel({ ...sel, months: p.mask })}>
                  {p.label}
                </button>
              ))}
            </span>
          }
        />
        <FilterBars
          title="Years"
          hint={`Avg. vehicles a day, both ways, ${monthsLabel(sel.months).replace("All year", "all year")}`}
          labels={years.map(String)}
          values={yearBars.values}
          weeks={yearBars.nW}
          on={(k) => years[k] >= sel.from && years[k] <= sel.to}
          pinned={pin ? (k) => years[k] >= pin.from && years[k] <= pin.to : null}
          domainMax={cells.max}
          tick={(k, step) => (years[k] % yearEvery(step) === 0 ? String(years[k]) : null)}
          onTap={(k) => yearRange(k, k)}
          onRange={yearRange}
        />
      </div>

      <p className="i70s-cmp-note">
        {!green.weeks || (ref != null && !ref.weeks) ? "No complete weeks for one of those averages: try other months or years. " : ""}
        Weeks run Wednesday to Tuesday and count in their Saturday's month; weeks with a holiday are left out of the averages and the bars.
        {wed != null && " A quiet hour isn't always an easy one: when the road closes or backs up, fewer cars get through."}
        {drift && ` Westbound ${DRIFT_WB.from}–${String(DRIFT_WB.to).slice(2)}: the counter's clock likely ran up to 1¼ hours early.`}
      </p>
    </section>
  );
}
