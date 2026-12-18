import { useCallback, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { FAMILIES, H, NONE, SWATCH, W, hex, pct, pixelAt, where, type Family, type FlagData } from "./data";
import { FlagList, PaintedCanvas, Stage, usePin, type Pt } from "./Stage";

export type View = Family | "top";
const BASE: Partial<Record<Family, string>> = { white: "#6d7177" };
const baseOf = (f: Family) => BASE[f] ?? "#ececec";

export function rangeOf(c: Uint16Array): [number, number] {
  let lo = Infinity;
  let hi = 0;
  for (const v of c) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}

// Spots below the cutoff go flat: plain white, like empty space. The white map's
// ramp runs from a dark base up to white, so its "below" is charcoal instead.
const BELOW: Partial<Record<Family, string>> = { white: "#34373c" };
const belowOf = (f: Family) => BELOW[f] ?? "#ffffff";

// Shading is always stretched over the color's own min..max, whatever the
// cutoff, so moving the slider changes only which spots count, not their shade.
export function shadeAt(view: Family, a: number): [number, number, number] {
  const col = hex(SWATCH[view]);
  const b = hex(baseOf(view));
  return [0, 1, 2].map((k) => Math.round(b[k] + (col[k] - b[k]) * a)) as [number, number, number];
}
const css = ([r, g, b]: number[]) => `rgb(${r}, ${g}, ${b})`;

// Each color's average over all spots: how many flags have it at a spot, averaged
// across the map (same baseline as the over-represented-color section). This is
// also its share of all flag area, give or take empty pixels (Nepal's corners).
export function averages(d: FlagData): number[] {
  return d.counts.map((c) => c.reduce((a, b) => a + b, 0) / (W * H));
}

// Where each color is strongest: the spot with the most flags having it,
// averaged over a small square so a lone edge pixel can't win, and kept a few
// pixels in from the border so the pin sits fully on the flag.
const PEAK_R = 4;
const PEAK_EDGE = 8;
export function peakSpots(d: FlagData): Pt[] {
  return d.counts.map((c) => {
    // Summed-area table, (W+1) x (H+1).
    const S = new Float64Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        S[(y + 1) * (W + 1) + x + 1] = c[y * W + x] + S[y * (W + 1) + x + 1] + S[(y + 1) * (W + 1) + x] - S[y * (W + 1) + x];
    const box = (x0: number, y0: number, x1: number, y1: number) =>
      S[y1 * (W + 1) + x1] - S[y0 * (W + 1) + x1] - S[y1 * (W + 1) + x0] + S[y0 * (W + 1) + x0];
    let best = -1;
    let bx = W / 2;
    let by = H / 2;
    for (let y = PEAK_EDGE; y < H - PEAK_EDGE; y++)
      for (let x = PEAK_EDGE; x < W - PEAK_EDGE; x++) {
        const v = box(x - PEAK_R, y - PEAK_R, x + PEAK_R + 1, y + PEAK_R + 1);
        if (v > best) {
          best = v;
          bx = x;
          by = y;
        }
      }
    return { x: (bx + 0.5) / W, y: (by + 0.5) / H };
  });
}

export function paintHeat(ctx: CanvasRenderingContext2D, d: FlagData, view: View, cut: number, top: Uint8Array) {
  const img = ctx.createImageData(W, H);
  const px = img.data;
  if (view === "top") {
    const rgb = FAMILIES.map((f) => hex(SWATCH[f]));
    for (let p = 0; p < W * H; p++) {
      px.set(rgb[top[p]], p * 4);
      px[p * 4 + 3] = 255;
    }
  } else {
    const c = d.counts[FAMILIES.indexOf(view)];
    const [lo, hi] = rangeOf(c);
    const span = Math.max(1, hi - lo);
    const col = hex(SWATCH[view]);
    const b = hex(baseOf(view));
    const off = hex(belowOf(view));
    for (let p = 0; p < W * H; p++) {
      if (c[p] < cut) px.set(off, p * 4);
      else {
        const a = Math.min(1, Math.max(0, (c[p] - lo) / span));
        for (let k = 0; k < 3; k++) px[p * 4 + k] = b[k] + (col[k] - b[k]) * a;
      }
      px[p * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

export function topColor(d: FlagData): Uint8Array {
  const top = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) {
    let b = 0;
    for (let j = 1; j < 7; j++) if (d.counts[j][p] > d.counts[b][p]) b = j;
    top[p] = b;
  }
  return top;
}

// How many flags have each family at one pixel, and which flags they are.
export function atPixel(d: FlagData, p: number) {
  const k = FAMILIES.map(() => 0);
  const by: number[][] = FAMILIES.map(() => []);
  d.cls.forEach((c, i) => {
    const v = c[p];
    if (v < NONE) {
      k[v]++;
      by[v].push(i);
    }
  });
  return { k, by };
}

// Where the per-spot bars top out: the highest share any color reaches at any
// spot, rounded up to the next 10% (red's 41.5% -> 50%), so the bars move
// visibly as the pin moves instead of all sitting in the left half.
export function barScale(d: FlagData): number {
  let hi = 0;
  for (const c of d.counts) hi = Math.max(hi, rangeOf(c)[1]);
  return Math.ceil((10 * hi) / d.N) / 10;
}

// avg: optional tick per color (its share of all flag area), on the same scale.
export function ColorRows({ values, labels, sel, scale = 1, avg, wide }: { values: number[]; labels: string[]; sel: number; scale?: number; avg?: number[]; wide?: boolean }) {
  const at = (v: number) => `${Math.min(100, (100 * v) / scale)}%`;
  return (
    <div className={wide ? "flc-rows is-wide" : "flc-rows"}>
      {FAMILIES.map((f, j) => (
        <div key={f} className={j === sel ? "flc-row is-sel" : "flc-row"}>
          <span className="flc-row-name">{f}</span>
          <span className="flc-track">
            <b style={{ width: at(values[j]), background: SWATCH[f] }} />
            {avg && <i className="flc-track-avg" style={{ left: at(avg[j]) }} />}
          </span>
          <span className="flc-row-val">{labels[j]}</span>
        </div>
      ))}
    </div>
  );
}

// Cutoff slider for one color. Track runs 0..max share; it is painted the way
// the map is (flat below the cutoff, the stretched ramp above), with min /
// average / max ticks that snap the cutoff when clicked. The cutoff moves one
// flag at a time, except that it can sit exactly on the (fractional) average:
// "at least 35.1 flags" paints the same map as "at least 36", but the thumb and
// label then line up with the avg tick.
function CutSlider({ d, view, cut, avg, onChange }: { d: FlagData; view: Family; cut: number; avg: number; onChange: (v: number) => void }) {
  const c = d.counts[FAMILIES.indexOf(view)];
  const [lo, hi] = rangeOf(c);
  const at = (v: number) => `${(100 * v) / hi}%`;
  const ramp = (v: number) => css(shadeAt(view, Math.min(1, Math.max(0, (v - lo) / Math.max(1, hi - lo)))));
  const edge = Math.max(cut, lo);
  const track = `linear-gradient(90deg, ${belowOf(view)} 0%, ${belowOf(view)} ${at(edge)}, ${ramp(edge)} ${at(edge)}, ${ramp(hi)} 100%)`;
  let shown = 0;
  for (const v of c) if (v >= cut) shown++;
  const need = Math.ceil(cut);
  const onAvg = cut === avg && !Number.isInteger(avg);
  // Native step="any" so the thumb can rest on the average; drags and keys
  // still land on whole flags.
  const stepTo = (v: number) => onChange(Math.min(hi, Math.max(0, v)));
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    const up = e.key === "ArrowRight" || e.key === "ArrowUp";
    const down = e.key === "ArrowLeft" || e.key === "ArrowDown";
    if (!up && !down) return;
    e.preventDefault();
    stepTo(Math.ceil(cut) + (up ? 1 : -1));
  };
  const ticks: [string, number, number][] = [
    ["min", lo, lo],
    ["average", avg, avg],
    ["max", hi, hi],
  ];
  return (
    <div className="flc-cut">
      <label className="flc-cut-label" htmlFor="flc-cut-input">
        {need <= lo ? (
          <>
            Every spot shaded: {view} is on at least <b>{lo} of {d.N} flags</b> everywhere ({pct(lo / d.N, 1)})
          </>
        ) : (
          <>
            Colored where at least <b>{need} of {d.N} flags</b> have {view}{" "}
            ({onAvg ? `more than the ${pct(avg / d.N, 1)} average` : pct(need / d.N, 1)})
            <span className="flc-cut-area"> · {pct(shown / (W * H))} of the flag</span>
          </>
        )}
      </label>
      <div className="flc-cut-body">
        <div className="flc-cut-track" style={{ background: track }} />
        <input
          id="flc-cut-input"
          type="range"
          min={0}
          max={hi}
          step="any"
          value={cut}
          onChange={(e) => stepTo(Math.round(+e.target.value))}
          onKeyDown={onKey}
          aria-valuetext={`at least ${need} of ${d.N} flags`}
        />
        <div className="flc-cut-ticks">
          {ticks.map(([name, v, snap]) => (
            <button
              key={name}
              type="button"
              className={["flc-cut-tick", snap === cut && "is-on", v / hi < 0.12 && "is-start", v / hi > 0.88 && "is-end"].filter(Boolean).join(" ")}
              style={{ left: at(v) }}
              onClick={() => onChange(snap)}
              title={`Set the cutoff to the ${name}`}
            >
              <span>{name === "average" ? "avg" : name}</span>
              <b>{pct(v / d.N, 1)}</b>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// notes: an optional caption per view, shown under the map for the view picked.
// noTop: hide the "Top color" tab (raw counts, no comparison with the average).
export default function HeatSection({ d, notes, noTop }: { d: FlagData; notes?: Partial<Record<View, ReactNode>>; noTop?: boolean }) {
  const [view, setView] = useState<View>("red");
  const avg = useMemo(() => averages(d), [d]);
  const scale = useMemo(() => barScale(d), [d]);
  // One cutoff per color, each starting at that color's average.
  const [cuts, setCuts] = useState<number[]>(() => [...avg]);
  const peaks = useMemo(() => peakSpots(d), [d]);
  // The pin starts on red's hot spot and jumps to each color's own hot spot
  // whenever the tab changes (Top color keeps wherever it was).
  const pins = usePin(peaks[0]);
  const pick = (v: View) => {
    setView(v);
    if (v !== "top") {
      pins.setPin(peaks[FAMILIES.indexOf(v)]);
      pins.setHover(null);
    }
  };
  const top = useMemo(() => topColor(d), [d]);
  const vi = view === "top" ? -1 : FAMILIES.indexOf(view);
  const cut = vi < 0 ? 0 : cuts[vi];
  const paint = useCallback((ctx: CanvasRenderingContext2D) => paintHeat(ctx, d, view, cut, top), [d, view, cut, top]);
  // Thumbnails stay at each color's own average whatever the slider says, so
  // the seven always compare like for like.
  const tabPaints = useMemo(
    () => [...FAMILIES, "top" as const].map((v, t) => (ctx: CanvasRenderingContext2D) => paintHeat(ctx, d, v, t < 7 ? avg[t] : 0, top)),
    [d, avg, top]
  );
  const setCut = (v: number) => setCuts((cs) => cs.map((c, j) => (j === vi ? v : c)));

  const { k, by } = atPixel(d, pixelAt(pins.pt));
  const sel = view === "top" ? k.indexOf(Math.max(...k)) : vi;

  return (
    <>
      <div className="flc-figure">
        <div className="flc-main is-controls-first">
          <div className="flc-tabs">
            {[...FAMILIES, "top" as const].map((v, t) => noTop && v === "top" ? null : (
              <button key={v} className="flc-tab" aria-pressed={v === view} onClick={() => pick(v)}>
                <PaintedCanvas paint={tabPaints[t]} />
                <span>{v === "top" ? "Top color" : v}</span>
              </button>
            ))}
          </div>
          <div className="flc-under">
            {view !== "top" ? (
              <CutSlider d={d} view={view} cut={cut} avg={avg[vi]} onChange={setCut} />
            ) : (
              <div className="flc-legend">
                <span>Most common color at each spot</span>
              </div>
            )}
          </div>
          <Stage paint={paint} pins={pins} label="Heatmap of where this color appears across all flags." />
          {notes?.[view] && (
            <p className="flc-note" aria-live="polite">
              {notes[view]}
            </p>
          )}
        </div>
        <aside className="flc-panel" aria-live="polite">
          <div className="flc-where">{where(pins.pt.x, pins.pt.y)}</div>
          <p className="flc-hint">{pins.pinned ? "Pinned. Click or tap the flag to move it." : "Click to pin this spot."}</p>
          <div className="flc-stack" aria-hidden="true">
            {FAMILIES.map((f, j) => (k[j] ? <i key={f} style={{ width: `${(100 * k[j]) / d.N}%`, background: SWATCH[f] }} /> : null))}
          </div>
          <ColorRows values={k.map((v) => v / d.N)} labels={k.map(String)} sel={sel} scale={scale} avg={avg.map((v) => v / d.N)} />
          <p className="flc-small">Bars: flags with that color here, 0 to {Math.round(scale * d.N)}. Tick: that color's average over all spots.</p>
          <h3 className="flc-who">
            {k[sel]} of {d.N} flags have {FAMILIES[sel]} here
          </h3>
          <FlagList d={d} items={by[sel].map((i) => ({ i }))} fit />
        </aside>
      </div>
    </>
  );
}
