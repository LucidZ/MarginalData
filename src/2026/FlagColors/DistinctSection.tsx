import { useCallback, useMemo, useState } from "react";
import { FAMILIES, H, SWATCH, W, hex, pixelAt, where, type FlagData } from "./data";
import { ColorRows, atPixel, averages, barScale } from "./HeatSection";
import { FlagList, PaintedCanvas, Seg, Stage, usePin } from "./Stage";

// Two ways to ask "which color is unusually common here?", both against each
// color's average share over all spots (red 30%, orange 1.3%):
//   points: share here minus its average. Red at 42% where it averages 30%
//           is +12 points. Needs many flags to win, so it draws clean fields.
//   times:  share here divided by its average. Orange at 5% is ~4x, so rare
//           colors win wherever a handful of flags use them.
type Measure = "points" | "times";
function distinctMaps(d: FlagData) {
  const global = averages(d).map((v) => v / d.N);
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
  // Shown in flags, not percentage points: the average rounded to a whole flag,
  // and the extra counted from that rounded number, so "50, +10 over 40" adds up.
  // (The winner is still picked on exact values; the ranking is the same.)
  const avgFlags = L.global.map((g) => Math.round(g * d.N));
  const extra = k.map((v, j) => v - avgFlags[j]);
  const sel = L.win[mode][px];
  const signed = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "±0");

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
                  ? "Color furthest above its average"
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
              ? `on ${k[sel]} flags here, ${Math.abs(extra[sel])} ${extra[sel] >= 0 ? "above" : "below"} its average of ${avgFlags[sel]}.`
              : `${lifts[sel].toFixed(1)}× its average.`}
          </p>
          <ColorRows
            values={local}
            labels={k.map((v, j) => `${v} · ${mode === "points" ? signed(extra[j]) : `${lifts[j].toFixed(1)}×`}`)}
            sel={sel}
            scale={scale}
            avg={L.global}
            wide
          />
          <p className="flc-small">
            Bars: flags with that color here, 0 to {Math.round(scale * d.N)}. Tick: its average over all spots.{" "}
            {mode === "points" ? "+/−: flags above or below that average." : "×: the bar divided by the tick."}
          </p>
          <h3 className="flc-who">
            {k[sel]} of {d.N} flags have {FAMILIES[sel]} here
          </h3>
          <FlagList d={d} items={by[sel].map((i) => ({ i }))} fit />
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
