import { useCallback, useMemo } from "react";
import { H, W, pct, type FlagData } from "./data";
import { averages, paintHeat, rangeOf, shadeAt } from "./HeatSection";
import { PaintedCanvas } from "./Stage";

// Three static red maps that teach the explorer below before the reader touches it:
//   1. every spot, shaded by how many flags have red there (no cutoff)
//   2. red spread evenly: one flat fill at its average, on the same shade ramp
//   3. only the spots where 1 beats 2 (cutoff at the average, as the explorer opens)
// All three use the explorer's own paintHeat / shade ramp, so they match it exactly.
const NO_TOP = new Uint8Array(0); // paintHeat only reads this for the "top" view

export default function RedSteps({ d }: { d: FlagData }) {
  const red = d.counts[0];
  const [lo, hi] = useMemo(() => rangeOf(red), [red]);
  const avg = useMemo(() => averages(d)[0], [d]);

  const paintAll = useCallback((ctx: CanvasRenderingContext2D) => paintHeat(ctx, d, "red", 0, NO_TOP), [d]);
  const paintEven = useCallback(
    (ctx: CanvasRenderingContext2D) => {
      const [r, g, b] = shadeAt("red", (avg - lo) / Math.max(1, hi - lo));
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.fillRect(0, 0, W, H);
    },
    [avg, lo, hi]
  );
  const paintAbove = useCallback((ctx: CanvasRenderingContext2D) => paintHeat(ctx, d, "red", avg, NO_TOP), [d, avg]);

  const a = pct(avg / d.N, 1);
  return (
    <div className="flc-steps">
      <figure>
        <PaintedCanvas paint={paintAll} className="flc-inset" />
        <figcaption>
          <b>Where flags are red.</b> The darker the spot, the more flags: {pct(hi / d.N, 1)} at the darkest, {pct(lo / d.N, 1)} at the
          palest. The faint cross in the corner is the Union Jack, from just four flags: Australia, Fiji, New Zealand and Tuvalu.
        </figcaption>
      </figure>
      <figure>
        <PaintedCanvas paint={paintEven} className="flc-inset" />
        <figcaption>
          <b>If red were spread evenly.</b> Red is the most common flag color, covering {a} of all flag area. Spread evenly,
          every spot would be {a}.
        </figcaption>
      </figure>
      <figure>
        <PaintedCanvas paint={paintAbove} className="flc-inset" />
        <figcaption>
          <b>Where red beats that.</b> Spots below {a} go blank. What's left is where red gathers: the fly end, and the Union
          Jack.
        </figcaption>
      </figure>
    </div>
  );
}
