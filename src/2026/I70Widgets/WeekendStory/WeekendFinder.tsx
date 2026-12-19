import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MISSING, type Dataset } from "../../I70Crossfilter/types";
import { useContainerWidth } from "../../I70Crossfilter/useContainerWidth";
import { DRIFT_WB, type Profiles } from "../HeroCurve/heroData";
import LensChart from "./LensChart";
import { OFFSET, type ChartId } from "./lensData";
import { buildAverage, buildJumps, inRange as inData, seasonById, seasonOfWeekend, SEASONS, thursdayOf, wbOverread, type SeasonId } from "./realData";

// The story's closing sandbox, built as one sentence whose blanks are the
// chart's layers, in the story's grammar: "Average [ski-season] weekends in
// [2024–26] against [the same in 1996–98], plus [no real weekend]." Green
// fill = an average (a kind of weekend over three years), dark dashed = what
// it's compared with (the same kind in other years, or another kind in the
// same years), gold = one real weekend as a line. Tabs pick the days
// (Saturday, Fri–Sun, Thu–Mon, Wed–Tue). Picking a weekend sets the green to
// its kind and years, and brings previous / next / any date and a card a day under the
// chart (snow, holidays, anything off about the data).

const HOLIDAY_NAMES: Record<string, string> = {
  mlk: "MLK Day weekend",
  presidents: "Presidents' Day weekend",
  memorial: "Memorial Day weekend",
  july4: "Fourth of July",
  labor: "Labor Day weekend",
  thanksgiving: "Thanksgiving",
  xmas_ny: "Christmas–New Year's",
};

const fmtDay = (d: Date, opts: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-US", { timeZone: "UTC", ...opts });
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Every average pools three years, like the story's. */
const POOL = 3;
/** Profiles keys of the two averages. */
const GREEN = 1;
const DASHED = 2;
/** "2024–26", "1999–2001" across a century. */
const yearsLabel = (a: number) => {
  const b = a + POOL - 1;
  return Math.floor(a / 100) === Math.floor(b / 100) ? `${a}–${String(b).slice(2)}` : `${a}–${b}`;
};
const TABS: { id: ChartId; label: string }[] = [
  { id: "sat", label: "Saturday" },
  { id: "friSun", label: "Fri–Sun" },
  { id: "thuMon", label: "Thu–Mon" },
  { id: "week", label: "Wed–Tue" },
];
/** Each chart's days, as days after the weekend's Thursday (Wed–Tue starts the day before it). */
const DAY_OFFSETS: Partial<Record<ChartId, number[]>> = {
  sat: [2],
  friSun: [1, 2, 3],
  thuMon: [0, 1, 2, 3, 4],
  week: [-1, 0, 1, 2, 3, 4, 5],
};
/** How the dashed blank names another kind of weekend in the same years. */
const OTHER_KIND: Record<SeasonId, string> = {
  ski: "ordinary ski-season weekends",
  skiHol: "MLK & Presidents' Day weekends",
  summer: "summer weekends",
  fall: "fall weekends",
  all: "all weekends",
};
const title = (id: SeasonId) => {
  const n = seasonById(id).name;
  return `${n.charAt(0).toUpperCase()}${n.slice(1)}${id === "all" ? " weekends" : ""}`;
};

/**
 * One blank of the sentence: a menu as wide as its chosen option (a native
 * select is as wide as its longest one), by laying it over a hidden copy of
 * that option's text, which sets the size.
 */
function Blank({ role, label, value, onChange, children }: { role: "now" | "then" | "gold"; label: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLSelectElement>(null);
  useLayoutEffect(() => setText(ref.current?.selectedOptions[0]?.text ?? ""));
  return (
    <span className={`i70s-blank i70s-mad-${role}`}>
      <span className="i70s-blank-size" aria-hidden>
        {text}
      </span>
      <select ref={ref} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
    </span>
  );
}

/**
 * A real weekend's hours on a chart: 3am of its first day to 3am after its
 * last, read straight from the days (the Wed–Tue chart's two Wednesdays are
 * different days), NaN where an hour is missing.
 */
const realSeries = (first: number, n: number, arr: Uint16Array) =>
  Array.from({ length: n * 24 }, (_, k) => {
    const v = arr[first * 24 + OFFSET + k];
    return v === MISSING ? NaN : v;
  });

type Dashed = { kind: "none" } | { kind: "years"; start: number } | { kind: "season"; id: SeasonId };

interface Props {
  ds: Dataset;
}

export default function WeekendFinder({ ds }: Props) {
  const jumps = useMemo(() => buildJumps(ds), [ds]);
  const [wrapRef, width] = useContainerWidth<HTMLDivElement>();
  const phone = width > 0 && width < 560;
  // A weekend is usable when every chart's days are in the data: the Wednesday before through the Wednesday after.
  const inRange = (t: number) => t >= 1 && inData(ds, t);

  // The year windows on offer: every three-year run in the data.
  const starts = useMemo(() => {
    const [a, b] = [ds.dates[0].getUTCFullYear(), ds.dates[ds.n - 1].getUTCFullYear()];
    return Array.from({ length: b - a - POOL + 2 }, (_, k) => a + k);
  }, [ds]);
  const lastStart = starts[starts.length - 1];

  // Opens on the story's comparison: ski-season weekends today against 1996–98, Thu–Mon.
  const [chart, setChart] = useState<ChartId>("thuMon");
  const [season, setSeason] = useState<SeasonId>("ski");
  const [start, setStart] = useState(lastStart);
  const [dashed, setDashed] = useState<Dashed>({ kind: "years", start: starts[0] });
  const [thu, setThu] = useState<number | null>(null);

  const green = useMemo(() => buildAverage(ds, start, start + POOL - 1, season), [ds, start, season]);
  const ref = useMemo(
    () =>
      dashed.kind === "years"
        ? buildAverage(ds, dashed.start, dashed.start + POOL - 1, season)
        : dashed.kind === "season"
          ? buildAverage(ds, start, start + POOL - 1, dashed.id)
          : null,
    [ds, dashed, start, season],
  );
  const greenName = `${title(season)}, ${yearsLabel(start)}`;
  const dashedName =
    dashed.kind === "years" ? `${title(season)}, ${yearsLabel(dashed.start)}` : dashed.kind === "season" ? `${title(dashed.id)}, ${yearsLabel(start)}` : "";
  const goldName = thu == null ? "" : `Weekend of ${fmtDay(ds.dates[thu], { month: "short", day: "numeric", year: "numeric" })}`;

  const profiles: Profiles = useMemo(() => {
    const out: Profiles = new Map([[GREEN, green.prof]]);
    if (ref) out.set(DASHED, ref.prof);
    return out;
  }, [green, ref]);
  const offsets = DAY_OFFSETS[chart] ?? [];
  const eventLine = useMemo(() => {
    if (thu == null) return null;
    const first = thu + offsets[0];
    return { wb: realSeries(first, offsets.length, ds.wb), eb: realSeries(first, offsets.length, ds.eb), reveal: 1, name: goldName };
  }, [ds, thu, offsets, goldName]);

  // One fixed hourly scale for every choice, so switching compares like with like: the counter's
  // busiest hours bar a handful of faulty readings (the 99.99th percentile), stretched only for a
  // real weekend that goes past it.
  const baseMax = useMemo(() => {
    const all: number[] = [];
    for (const arr of [ds.wb, ds.eb]) for (const v of arr) if (v !== MISSING) all.push(v);
    all.sort((a, b) => a - b);
    return all[Math.floor(all.length * 0.9999)] * 1.08;
  }, [ds]);
  const yMax = useMemo(() => {
    let mx = baseMax;
    if (thu != null)
      for (let k = -1; k < 7; k++)
        for (let h = 0; h < 24; h++)
          for (const arr of [ds.wb, ds.eb]) {
            const v = arr[(thu + k) * 24 + h];
            if (v !== MISSING) mx = Math.max(mx, v * 1.08);
          }
    return mx;
  }, [ds, thu, baseMax]);

  // A weekend picked from the menu or by date sets the green to its kind and years (previous / next
  // leave it). The dashed one stays, unless it would now be the green over again.
  const pickWeekend = (t: number) => {
    const id = seasonOfWeekend(ds, t);
    const s = Math.max(starts[0], Math.min(lastStart, ds.dates[t].getUTCFullYear() - 1));
    setThu(t);
    setSeason(id);
    setStart(s);
    if ((dashed.kind === "season" && dashed.id === id) || (dashed.kind === "years" && dashed.start === s)) setDashed({ kind: "none" });
  };
  const firstThu = useMemo(() => {
    let t = thursdayOf(ds, 0);
    while (!inRange(t)) t += 7;
    return t;
  }, [ds]);
  const lastThu = useMemo(() => {
    let t = thursdayOf(ds, ds.n - 1);
    while (!inRange(t)) t -= 7;
    return t;
  }, [ds]);
  const go = (t: number) => inRange(t) && setThu(t);
  const onDate = (v: string) => {
    const i = ds.dates.findIndex((d) => ymd(d) === v);
    if (i >= 0 && inRange(thursdayOf(ds, i))) pickWeekend(thursdayOf(ds, i));
  };

  const jump = thu == null ? null : jumps.find((j) => j.thu === thu);
  const goldValue = thu == null ? "none" : jump ? `j:${thu}` : "custom";
  const onGold = (v: string) => {
    if (v === "none") setThu(null);
    else if (v === "pick") pickWeekend(lastThu);
    else if (v.startsWith("j:")) pickWeekend(Number(v.slice(2)));
  };
  const dashedValue = dashed.kind === "none" ? "none" : dashed.kind === "years" ? `y:${dashed.start}` : `s:${dashed.id}`;
  const onDashed = (v: string) =>
    setDashed(v === "none" ? { kind: "none" } : v.startsWith("y:") ? { kind: "years", start: Number(v.slice(2)) } : { kind: "season", id: v.slice(2) as SeasonId });
  // Changing the green's kind or years to what the dashed one shows leaves nothing to compare.
  const onSeason = (id: SeasonId) => {
    setSeason(id);
    if (dashed.kind === "season" && dashed.id === id) setDashed({ kind: "none" });
  };
  const onStart = (s: number) => {
    setStart(s);
    if (dashed.kind === "years" && dashed.start === s) setDashed({ kind: "none" });
  };

  const days = thu == null ? [] : offsets.map((k) => thu + k);
  const tight = phone && days.length > 5;
  const range =
    thu == null
      ? ""
      : days.length === 1
        ? fmtDay(ds.dates[days[0]], { weekday: "short", month: "short", day: "numeric", year: "numeric" })
        : `${fmtDay(ds.dates[days[0]], { weekday: "short", month: "short", day: "numeric" })} – ${fmtDay(ds.dates[days[days.length - 1]], {
          weekday: "short",
          month: "short",
          day: "numeric",
          year: "numeric",
        })}`;
  const drift = [start, ...(dashed.kind === "years" ? [dashed.start] : [])].some((s) => s <= DRIFT_WB.to && s + POOL - 1 >= DRIFT_WB.from);
  const empty = !green.weekends || (ref != null && !ref.weekends);

  return (
    <section className="i70s-finder" ref={wrapRef}>
      <h2>Compare weekends</h2>
      <p className="i70s-finder-sub">Each blank below sets one layer of the chart: the green average, the dashed comparison and one real weekend in gold.</p>

      <div className="i70w-controls">
        <span className="i70w-seg" role="group" aria-label="Days">
          {TABS.map((t) => (
            <button key={t.id} aria-pressed={chart === t.id} onClick={() => setChart(t.id)}>
              {t.label}
            </button>
          ))}
        </span>
      </div>

      <p className="i70s-mad">
        Average{" "}
        <Blank role="now" label="Kind of weekend" value={season} onChange={(v) => onSeason(v as SeasonId)}>
          {SEASONS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Blank>{" "}
        weekends in{" "}
        <Blank role="now" label="Years" value={String(start)} onChange={(v) => onStart(Number(v))}>
          {starts.map((s) => (
            <option key={s} value={s}>
              {yearsLabel(s)}
            </option>
          ))}
        </Blank>{" "}
        against{" "}
        <Blank role="then" label="Compared with" value={dashedValue} onChange={onDashed}>
          <option value="none">nothing</option>
          <optgroup label="Other years">
            {starts
              .filter((s) => s !== start)
              .map((s) => (
                <option key={s} value={`y:${s}`}>
                  the same in {yearsLabel(s)}
                </option>
              ))}
          </optgroup>
          <optgroup label={`Other weekends, ${yearsLabel(start)}`}>
            {SEASONS.filter((s) => s.id !== season).map((s) => (
              <option key={s.id} value={`s:${s.id}`}>
                {OTHER_KIND[s.id]}
              </option>
            ))}
          </optgroup>
        </Blank>
        , plus{" "}
        <Blank role="gold" label="Real weekend" value={goldValue} onChange={onGold}>
          <option value="none">no real weekend</option>
          {jumps.map((j) => (
            <option key={j.label} value={`j:${j.thu}`}>
              {j.phrase}
            </option>
          ))}
          {goldValue === "custom" && <option value="custom">{goldName.replace("Weekend", "the weekend")}</option>}
          <option value="pick">a weekend you pick…</option>
        </Blank>
        .
      </p>

      {thu != null && (
        <div className="i70w-controls i70s-finder-nav">
          <button className="i70w-btn" onClick={() => go(thu - 7)} disabled={!inRange(thu - 7)} aria-label="Previous weekend">
            ← {phone ? "" : "Previous"}
          </button>
          <input type="date" aria-label="Any date" value={ymd(ds.dates[thu])} min={ymd(ds.dates[firstThu])} max={ymd(ds.dates[lastThu])} onChange={(e) => onDate(e.target.value)} />
          <button className="i70w-btn" onClick={() => go(thu + 7)} disabled={!inRange(thu + 7)} aria-label="Next weekend">
            {phone ? "" : "Next"} →
          </button>
          <strong className="i70s-finder-range">{range}</strong>
        </div>
      )}

      <LensChart
        profiles={profiles}
        chart={chart}
        season={GREEN}
        pin={ref ? DASHED : null}
        showTrail={false}
        hl={null}
        yMax={yMax}
        valueLabel={thu == null ? "Avg. vehicles per hour" : "Vehicles per hour"}
        seasonName={(k) => (k === GREEN ? greenName : dashedName)}
        eventLine={eventLine}
        height={phone ? 300 : 420}
      />

      {days.length > 0 && (
        <ol
          className={`i70s-days${tight ? " is-tight" : ""}`}
          style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`, paddingLeft: phone ? 54 : 68, paddingRight: phone ? 10 : 24 }}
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
                    {tight ? short : full}
                  </span>
                ))}
              </li>
            );
          })}
        </ol>
      )}

      <p className="i70s-cmp-note">
        {empty
          ? "No complete weekends for one of those averages: try other years."
          : `Green averages ${green.weekends} weekends${ref ? `, dashed ${ref.weekends}` : ""} (${seasonById(season).long}).`}
        {thu != null && " A quiet hour isn't always an easy one: when the road closes or backs up, fewer cars get through."}
        {drift && ` Westbound ${DRIFT_WB.from}–${String(DRIFT_WB.to).slice(2)}: the counter's clock likely ran up to 1¼ hours early.`}
      </p>
    </section>
  );
}
