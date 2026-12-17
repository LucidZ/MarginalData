import { useCallback, useMemo, useState } from "react";
import { FAMILIES, H, SWATCH, W, hex, pct, pixelAt, where, type FlagData } from "./data";
import { ColorRows, atPixel, barScale } from "./HeatSection";
import { FlagList, PaintedCanvas, Seg, Stage, usePin } from "./Stage";

// Two ways to ask "which color is unusually common here?", both against each
// color's share of all flag area (red 30%, orange 1.3%):
//   points: share here minus usual share. Red at 42% where it usually has 30%
//           is +12 points. Needs many flags to win, so it draws clean fields.
//   times:  share here divided by usual share. Orange at 5% is ~4x, so rare
//           colors win wherever a handful of flags use them.
type Measure = "points" | "times";
function distinctMaps(d: FlagData) {
  const tot = d.counts.map((c) => c.reduce((a, b) => a + b, 0));
  const all = tot.reduce((a, b) => a + b, 0);
  const global = tot.map((t) => t / all);
  const win: Record<Measure, Uint8Array> = { points: new Uint8Array(W * H), times: new Uint8Array(W * H) };
  const rarest = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) {
    let bp = 0;
    let bt = 0;
    let r = 0;
    let rc = Infinity;
    for (let j = 0; j < 7; j++) {
      const c = d.counts[j][p];
      const here = c / d.N;
      if (here - global[j] > d.counts[bp][p] / d.N - global[bp]) bp = j;
      if (here / global[j] > d.counts[bt][p] / d.N / global[bt]) bt = j;
      if (c > 0 && c < rc) {
        rc = c;
        r = j;
      }
    }
    win.points[p] = bp;
    win.times[p] = bt;
    rarest[p] = r;
  }
  return { global, win, rarest };
}

// simple: points only, no measure toggle and no rarest-color inset.
export default function DistinctSection({ d, simple }: { d: FlagData; simple?: boolean }) {
  const L = useMemo(() => distinctMaps(d), [d]);
  const scale = useMemo(() => barScale(d), [d]);
  const [mode, setMode] = useState<Measure>("points");
  const pins = usePin({ x: 0.1, y: 0.12 });
  const rgb = useMemo(() => FAMILIES.map((f) => hex(SWATCH[f])), []);

  const paint = useCallback(
    (ctx: CanvasRenderingContext2D) => {
      const img = ctx.createImageData(W, H);
      const win = L.win[mode];
      for (let p = 0; p < W * H; p++) {
        img.data.set(rgb[win[p]], p * 4);
        img.data[p * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    },
    [L, mode, rgb],
  );
  const paintRarest = useCallback(
    (ctx: CanvasRenderingContext2D) => {
      const img = ctx.createImageData(W, H);
      for (let p = 0; p < W * H; p++) {
        img.data.set(rgb[L.rarest[p]], p * 4);
        img.data[p * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    },
    [L, rgb],
  );

  const px = pixelAt(pins.pt);
  const { k, by } = atPixel(d, px);
  const local = k.map((v) => v / d.N);
  const lifts = local.map((v, j) => v / L.global[j]);
  const points = local.map((v, j) => 100 * (v - L.global[j]));
  const sel = L.win[mode][px];
  const signed = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(0)}`;

  return (
    <>
      <div className="flc-figure">
        <div className="flc-main">
          <Stage paint={paint} pins={pins} label="Map of the most over-represented color at each spot." />
          <div className="flc-under">
            <div className="flc-legend">
              <span className="flc-swatches">
                {FAMILIES.map((f) => (
                  <i key={f} title={f} style={{ background: SWATCH[f] }} />
                ))}
              </span>
              <span>
                {mode === "points"
                  ? "Color furthest above its even spread"
                  : "Color with the highest multiple of its usual share"}
              </span>
            </div>
            {!simple && (
              <Seg
                label="Measure"
                value={mode}
                onChange={setMode}
                options={[
                  ["points", "Points above usual"],
                  ["times", "Times usual"],
                ]}
              />
            )}
          </div>
        </div>
        <aside className="flc-panel" aria-live="polite">
          <div className="flc-where">{where(pins.pt.x, pins.pt.y)}</div>
          <p className="flc-hint">
            <b style={{ textTransform: "capitalize" }}>{FAMILIES[sel]}</b>:{" "}
            {mode === "points"
              ? `${pct(local[sel])} of flags here vs ${pct(L.global[sel])} of all flag area, ${signed(points[sel])} points.`
              : `${lifts[sel].toFixed(1)}× its share of all flag area.`}
          </p>
          <ColorRows
            values={local}
            labels={local.map((v, j) => `${pct(v)} · ${mode === "points" ? signed(points[j]) : `${lifts[j].toFixed(1)}×`}`)}
            sel={sel}
            scale={scale}
            avg={L.global}
            wide
          />
          <p className="flc-small">
            Bars: share of flags with that color here, 0 to {pct(scale)}. Tick: its share of all flag area.{" "}
            {mode === "points" ? "Points: how far the bar ends past the tick." : "×: the bar divided by the tick."}
          </p>
          <h3 className="flc-who">
            {k[sel]} flags have {FAMILIES[sel]} here
          </h3>
          <FlagList d={d} items={by[sel].map((i) => ({ i }))} />
        </aside>
      </div>
      {!simple && (
        <div className="flc-aside-note">
          <PaintedCanvas paint={paintRarest} className="flc-inset" />
          <p>
            Taken literally, "the rarest color at each spot" is just this: orange nearly everywhere. Orange is on so few flags (
            {d.flags.filter((f) => f.share[1] > 0.01).length} of {d.N}) that it is the least common color almost anywhere it shows
            up at all. Comparing each color with its usual share, as above, asks the fairer question: which color is unusually
            common <em>here</em>?
          </p>
        </div>
      )}
    </>
  );
}
