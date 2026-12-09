import { useCallback, useMemo, useState } from "react";
import { FAMILIES, H, NONE, SWATCH, W, hex, pct, pixelAt, where, type Family, type FlagData } from "./data";
import { FlagList, PaintedCanvas, Seg, Stage, usePin } from "./Stage";

type View = Family | "top";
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

export function paintHeat(ctx: CanvasRenderingContext2D, d: FlagData, view: View, stretch: boolean, top: Uint8Array) {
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
    const [lo0, hi] = rangeOf(c);
    const lo = stretch ? lo0 : 0;
    const span = Math.max(1, hi - lo);
    const col = hex(SWATCH[view]);
    const b = hex(baseOf(view));
    for (let p = 0; p < W * H; p++) {
      const a = Math.min(1, Math.max(0, (c[p] - lo) / span));
      for (let k = 0; k < 3; k++) px[p * 4 + k] = b[k] + (col[k] - b[k]) * a;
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

export function ColorRows({ values, labels, sel, scale = 1, wide }: { values: number[]; labels: string[]; sel: number; scale?: number; wide?: boolean }) {
  return (
    <div className={wide ? "flc-rows is-wide" : "flc-rows"}>
      {FAMILIES.map((f, j) => (
        <div key={f} className={j === sel ? "flc-row is-sel" : "flc-row"}>
          <span className="flc-row-name">{f}</span>
          <span className="flc-track">
            <b style={{ width: `${Math.min(100, (100 * values[j]) / scale)}%`, background: SWATCH[f] }} />
          </span>
          <span className="flc-row-val">{labels[j]}</span>
        </div>
      ))}
    </div>
  );
}

export default function HeatSection({ d }: { d: FlagData }) {
  const [view, setView] = useState<View>("red");
  const [mode, setMode] = useState<"stretch" | "zero">("stretch");
  const pins = usePin({ x: 0.92, y: 0.12 });
  const top = useMemo(() => topColor(d), [d]);
  const stretch = mode === "stretch";
  const paint = useCallback((ctx: CanvasRenderingContext2D) => paintHeat(ctx, d, view, stretch, top), [d, view, stretch, top]);
  const tabPaints = useMemo(
    () => [...FAMILIES, "top" as const].map((v) => (ctx: CanvasRenderingContext2D) => paintHeat(ctx, d, v, stretch, top)),
    [d, stretch, top]
  );

  const { k, by } = atPixel(d, pixelAt(pins.pt));
  const sel = view === "top" ? k.indexOf(Math.max(...k)) : FAMILIES.indexOf(view);
  const range = view === "top" ? null : rangeOf(d.counts[FAMILIES.indexOf(view)]);

  return (
    <div className="flc-figure">
      <div className="flc-main">
        <Stage paint={paint} pins={pins} label="Heatmap of where this color appears across all flags." />
        <div className="flc-under">
          {range && view !== "top" ? (
            <div className="flc-legend">
              <span>{pct((stretch ? range[0] : 0) / d.N)}</span>
              <span className="flc-ramp" style={{ background: `linear-gradient(90deg, ${baseOf(view)}, ${SWATCH[view]})` }} />
              <span>{pct(range[1] / d.N)} of flags</span>
            </div>
          ) : (
            <div className="flc-legend">
              <span>Most common color at each spot</span>
            </div>
          )}
          <Seg
            label="Shading"
            value={mode}
            onChange={setMode}
            options={[
              ["stretch", "Stretched"],
              ["zero", "From zero"],
            ]}
          />
        </div>
        <div className="flc-tabs">
          {[...FAMILIES, "top" as const].map((v, t) => (
            <button key={v} className="flc-tab" aria-pressed={v === view} onClick={() => setView(v)}>
              <PaintedCanvas paint={tabPaints[t]} />
              <span>{v === "top" ? "Top color" : v}</span>
            </button>
          ))}
        </div>
      </div>
      <aside className="flc-panel" aria-live="polite">
        <div className="flc-where">{where(pins.pt.x, pins.pt.y)}</div>
        <p className="flc-hint">{pins.pinned ? "Pinned. Click or tap the flag to move it." : "Click to pin this spot."}</p>
        <div className="flc-stack" aria-hidden="true">
          {FAMILIES.map((f, j) => (k[j] ? <i key={f} style={{ width: `${(100 * k[j]) / d.N}%`, background: SWATCH[f] }} /> : null))}
        </div>
        <ColorRows values={k.map((v) => v / d.N)} labels={k.map((v) => pct(v / d.N))} sel={sel} />
        <h3 className="flc-who">
          {k[sel]} of {d.N} flags have {FAMILIES[sel]} here
        </h3>
        <FlagList d={d} items={by[sel].map((i) => ({ i }))} />
      </aside>
    </div>
  );
}
