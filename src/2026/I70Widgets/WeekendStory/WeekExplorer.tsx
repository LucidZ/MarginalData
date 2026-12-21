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
  /**
   * A tap on a bar. Without it the chart is window-only: the window is the
   * only control, and presses outside it do nothing.
   */
  onTap?: (k: number) => void;
  /**
   * The selection as one run of bars, drawn as a shaded window you can slide
   * (drag inside) or stretch (drag an edge); null when it isn't one run.
   * `start` + `len` bars; on a cyclic chart the run can wrap round the end.
   */
  win: Win | null;
  cyclic?: boolean;
  /** A new run: from a drag outside the window, a slide or a stretch. */
  onWindow: (start: number, len: number) => void;
}

interface Win {
  start: number;
  len: number;
}
type DragMode = "new" | "move" | "left" | "right";

const BAR_H = 120;
const BM = { top: 8, right: 8, bottom: 20, left: 36 };
/** The smallest round step (1, 1.5, 2, 2.5, 3, 5 x a power of ten) at least `v`. */
const niceStep = (v: number) => {
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 1.5, 2, 2.5, 3, 5, 10].find((m) => m * p >= v) ?? 10) * p;
};

function FilterBars({ title, hint, labels, values, weeks, on, pinned, domainMax, tick, onTap, win, cyclic = false, onWindow }: BarsProps) {
  const [ref, width] = useContainerWidth<HTMLDivElement>(300);
  const [hover, setHover] = useState<number | null>(null);
  const [zone, setZone] = useState<DragMode>("new");
  const drag = useRef<{ mode: DragMode; anchor: number; px0: number; win0: Win | null; last: string; moved: boolean } | null>(null);
  const [dragMode, setDragMode] = useState<DragMode | null>(null);
  const n = labels.length;
  const innerW = Math.max(width - BM.left - BM.right, 50);
  const innerH = BAR_H - BM.top - BM.bottom;
  const keys = useMemo(() => labels.map((_, k) => k), [labels]);
  const x = useMemo(() => scaleBand<number>().domain(keys).range([0, innerW]).paddingInner(0.18).paddingOuter(0.05), [keys, innerW]);
  // Three even gridlines whose top just clears the busiest month-year on record (44.1K -> 15K, 30K,
  // 45K): the bars fill the height and the scale stays put as the filters change.
  const tickStep = niceStep(Math.max(1, domainMax, ...values.map((v) => v ?? 0)) / 3);
  const y = useMemo(() => scaleLinear().domain([0, tickStep * 3]).range([innerH, 0]), [tickStep, innerH]);
  const ticks = [0, 1, 2, 3].map((k) => k * tickStep);
  const step = x.step();
  const barW = Math.min(x.bandwidth(), 26);
  const barPath = (cx: number, h: number) => {
    const r = Math.min(3, barW / 2, h);
    return `M${cx - barW / 2},${innerH}V${innerH - h + r}q0,${-r} ${r},${-r}h${barW - 2 * r}q${r},0 ${r},${r}V${innerH}Z`;
  };
  // A bar's slot runs halfway into the gaps either side: the window's edges sit in the gaps.
  const slotL = (k: number) => x(k)! - (step - x.bandwidth()) / 2;
  const slotR = (k: number) => slotL(k) + step;
  const mod = (k: number) => ((k % n) + n) % n;
  const inWin = (k: number) => !!win && mod(k - win.start) < win.len;
  const winEnd = win ? mod(win.start + win.len - 1) : 0;
  const localX = (clientX: number, el: SVGSVGElement) => clientX - el.getBoundingClientRect().left - BM.left;
  const keyAt = (px: number) => Math.max(0, Math.min(n - 1, Math.floor((px - slotL(0)) / step)));
  /** What a press here would do: grab an edge, slide the window, or start a new run. */
  const zoneAt = (px: number): DragMode => {
    if (!win) return "new";
    const tol = Math.min(8, step * 0.3);
    if (Math.abs(px - slotL(win.start)) <= tol) return "left";
    if (Math.abs(px - slotR(winEnd)) <= tol) return "right";
    return inWin(keyAt(px)) ? "move" : "new";
  };
  const emit = (start: number, len: number) => {
    const d = drag.current!;
    const key = `${start}:${len}`;
    if (key === d.last) return;
    d.last = key;
    d.moved = true;
    onWindow(start, len);
  };
  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const px = localX(e.clientX, e.currentTarget);
    const mode = zoneAt(px);
    if (mode === "new" && !onTap) return;
    drag.current = { mode, anchor: keyAt(px), px0: px, win0: win, last: win ? `${win.start}:${win.len}` : "", moved: false };
    setDragMode(mode);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const px = localX(e.clientX, e.currentTarget);
    const k = keyAt(px);
    setHover(k);
    const d = drag.current;
    if (!d) {
      setZone(zoneAt(px));
      return;
    }
    const w0 = d.win0;
    // Slides and stretches go by whole bars, counted from where the press began.
    const dk = Math.round((px - d.px0) / step);
    if (d.mode === "new" || !w0) {
      if (k === d.anchor && !d.moved) return;
      emit(Math.min(d.anchor, k), Math.abs(k - d.anchor) + 1);
    } else if (d.mode === "move") {
      if (cyclic) emit(mod(w0.start + dk), w0.len);
      else emit(Math.max(0, Math.min(n - w0.len, w0.start + dk)), w0.len);
    } else if (d.mode === "left") {
      // The far edge stays put; the near one can't cross it.
      const lo = cyclic ? w0.len - n : -w0.start;
      const t = Math.max(lo, Math.min(w0.len - 1, dk));
      emit(cyclic ? mod(w0.start + t) : w0.start + t, w0.len - t);
    } else {
      const hi = cyclic ? n - w0.len : n - w0.start - w0.len;
      const t = Math.max(1 - w0.len, Math.min(hi, dk));
      emit(w0.start, w0.len + t);
    }
  };
  const onUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    drag.current = null;
    setDragMode(null);
    if (d && !d.moved) onTap?.(keyAt(localX(e.clientX, e.currentTarget)));
  };
  // Arrow keys slide the window a bar at a time; with Shift they stretch or shrink its far edge.
  const onKey = (e: React.KeyboardEvent<SVGSVGElement>) => {
    if (!win || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    const dk = e.key === "ArrowLeft" ? -1 : 1;
    if (e.shiftKey) {
      const len = Math.max(1, Math.min(cyclic ? n : n - win.start, win.len + dk));
      if (len !== win.len) onWindow(win.start, len);
    } else if (cyclic) {
      if (win.len < n) onWindow(mod(win.start + dk), win.len);
    } else {
      const start = Math.max(0, Math.min(n - win.len, win.start + dk));
      if (start !== win.start) onWindow(start, win.len);
    }
  };
  const cursor = (() => {
    const m = dragMode ?? zone;
    if (m === "move") return dragMode ? "grabbing" : win && win.len < n ? "grab" : "pointer";
    if (m === "left" || m === "right") return "ew-resize";
    return onTap ? "pointer" : "default";
  })();
  // The window's shading, split in two where a cyclic run wraps round the end.
  const winRects: [number, number][] = !win
    ? []
    : win.start + win.len <= n
      ? [[slotL(win.start), slotR(win.start + win.len - 1)]]
      : [
        [slotL(win.start), slotR(n - 1)],
        [slotL(0), slotR(winEnd)],
      ];
  const v = hover == null ? null : values[hover];
  const readout =
    hover == null ? hint : v == null ? `${labels[hover]}: no complete weeks` : `${labels[hover]}: ${fmtInt(v)} a day · ${weeks[hover]} week${weeks[hover] === 1 ? "" : "s"}`;

  return (
    <div className="i70s-xf-card" ref={ref}>
      <div className="i70s-xf-head">
        <h3>{title}</h3>
      </div>
      <div className="i70s-xf-readout">{readout}</div>
      <svg
        width={width}
        height={BAR_H}
        className="i70s-xf-bars"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => {
          drag.current = null;
          setDragMode(null);
        }}
        onPointerLeave={() => {
          setHover(null);
          setZone("new");
        }}
        onKeyDown={onKey}
        tabIndex={0}
        style={{ cursor }}
        role="img"
        aria-label={`${title}: average vehicles a day. ${onTap ? "Tap or drag to filter; drag" : "Drag"} the shaded window or its edges, or use the arrow keys, to change it.`}
      >
        <g transform={`translate(${BM.left},${BM.top})`}>
          {winRects.map(([a, b]) => (
            <rect key={a} x={a} width={b - a} y={-BM.top} height={innerH + BM.top} className="i70s-xf-win" />
          ))}
          {ticks.map((t) => (
            <g key={t} transform={`translate(0,${y(t)})`}>
              <line x2={innerW} className="i70s-xf-grid" />
              <text x={-6} dy="0.32em" textAnchor="end" className="i70s-xf-tick">
                {fmtCompact(t)}
              </text>
            </g>
          ))}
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
          {win && (
            <g className="i70s-xf-handles">
              {[slotL(win.start), slotR(winEnd)].map((hx, j) => (
                <g key={j} transform={`translate(${hx},0)`} className={dragMode === (j ? "right" : "left") || zone === (j ? "right" : "left") ? "is-hot" : ""}>
                  <line y1={-BM.top} y2={innerH} />
                  <rect x={-2.5} y={innerH / 2 - 9} width={5} height={18} rx={2.5} />
                </g>
              ))}
            </g>
          )}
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
    () =>
      wed == null
        ? null
        : {
            wb: realSeries(wed, ds.wb),
            eb: realSeries(wed, ds.eb),
            reveal: 1,
            // The tooltip names the hovered hour's own date (an hour past midnight is the next day's).
            name: (i: number) => fmtDay(ds.dates[Math.floor((wed * 24 + OFFSET + i) / 24)], { month: "short", day: "numeric", year: "numeric" }),
          },
    [ds, wed],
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

  // Months are always one run round the calendar, moved only by its window.
  // Years: the window too, and a tap picks one year, a drag outside it a new range.
  const monthRun = (start: number, len: number) =>
    setSel((s) => ({ ...s, months: maskOf(...Array.from({ length: len }, (_, k) => (start + k) % 12)) }));
  const yearRun = (start: number, len: number) => setSel((s) => ({ ...s, from: y0 + start, to: y0 + start + len - 1 }));
  // The months as one run round the calendar ("Dec–Feb" wraps), or null if they're scattered.
  const monthWin = useMemo((): Win | null => {
    if (sel.months === ALL_MONTHS) return { start: 0, len: 12 };
    const starts = MONTHS.map((_, m) => m).filter((m) => has(sel.months, m) && !has(sel.months, (m + 11) % 12));
    if (starts.length !== 1) return null;
    let len = 0;
    while (has(sel.months, (starts[0] + len) % 12)) len++;
    return { start: starts[0], len };
  }, [sel.months]);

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
      <h2>Explore on your own</h2>
      <p className="i70s-finder-sub">Choose months and years under the chart for the green average, and drag their shaded windows to slide them. Pin a choice to keep it as the dashed line, and highlight any real week in gold.</p>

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
          <span>Highlight a week:</span>
          <select value={goldValue} onChange={(e) => onGold(e.target.value)} aria-label="Highlight a week in gold">
            <option value="none">None</option>
            {jumps.map((j) => (
              <option key={j.label} value={`j:${j.thu}`}>
                {j.label}
              </option>
            ))}
            {goldValue === "custom" && <option value="custom">{goldName}</option>}
            <option value="pick">Pick any week…</option>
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
          win={monthWin}
          cyclic
          onWindow={monthRun}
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
          onTap={(k) => yearRun(k, 1)}
          win={{ start: sel.from - y0, len: sel.to - sel.from + 1 }}
          onWindow={yearRun}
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
