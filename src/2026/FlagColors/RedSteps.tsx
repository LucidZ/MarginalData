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

  // Captions count flags, not percentages: "red on 59 flags" can only mean one
  // thing, "a spot is 30.1%" can't. The even-spread count is fractional (58.7),
  // so "about" rounds it; the blank-spot cutoff is the next whole flag up.
  const about = Math.round(avg);
  const need = Math.ceil(avg);
  return (
    <div className="flc-steps">
      <figure>
        <PaintedCanvas paint={paintAll} className="flc-inset" />
        <figcaption>
          <b>Where flags are red.</b> Each spot shows how many of the {d.N} flags are red there: {hi} at the darkest, {lo} at the
          palest. The faint cross in the corner is the Union Jack, from just four flags: Australia, Fiji, New Zealand and Tuvalu.
        </figcaption>
      </figure>
      <figure>
        <PaintedCanvas paint={paintEven} className="flc-inset" />
        <figcaption>
          <b>If red were spread evenly.</b> All the red on all {d.N} flags adds up to {pct(avg / d.N, 1)} of their area. Spread
          that evenly over the flag, and every spot would be red on about {about} flags.
        </figcaption>
      </figure>
      <figure>
        <PaintedCanvas paint={paintAbove} className="flc-inset" />
        <figcaption>
          <b>Where red beats that.</b> Spots red on fewer than {need} flags go blank. What's left is where red is
          over-represented: the fly end, and the Union Jack.
        </figcaption>
      </figure>
    </div>
  );
}
