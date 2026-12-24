import { useCallback, useMemo, useState } from "react";
import { H, W, pct, pixelAt, where, type FlagData } from "./data";
import { Seg, Stage, usePin } from "./Stage";

// Each flag turned to grayscale (Rec. 601 luma on the sRGB values, the usual
// "desaturate"), then every pixel averaged over all flags. Transparent pixels
// (Nepal's corners) sit out of the average rather than counting as white.
const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;
const DARK = 85; // below this a flag is "dark" at a spot
const LIGHT = 170; // above this, "light"

function grayStats(d: FlagData) {
  const mean = new Float32Array(W * H);
  const dark = new Uint16Array(W * H);
  const light = new Uint16Array(W * H);
  const n = new Uint16Array(W * H);
  const wsum = new Float32Array(W * H);
  for (const px of d.rgba) {
    for (let p = 0; p < W * H; p++) {
      const a = px[p * 4 + 3] / 255;
      if (a === 0) continue;
      const g = luma(px[p * 4], px[p * 4 + 1], px[p * 4 + 2]);
      mean[p] += a * g;
      wsum[p] += a;
      if (a >= 0.5) {
        n[p]++;
        if (g < DARK) dark[p]++;
        else if (g > LIGHT) light[p]++;
      }
    }
  }
  let lo = 255;
  let hi = 0;
  let all = 0;
  for (let p = 0; p < W * H; p++) {
    mean[p] = wsum[p] ? mean[p] / wsum[p] : 255;
    lo = Math.min(lo, mean[p]);
    hi = Math.max(hi, mean[p]);
    all += mean[p];
  }
  return { mean, dark, light, n, lo, hi, avg: all / (W * H) };
}

export default function GraySection({ d }: { d: FlagData }) {
  const [scale, setScale] = useState<"plain" | "stretched">("plain");
  const pins = usePin({ x: 0.5, y: 0.5 });
  const s = useMemo(() => grayStats(d), [d]);

  const shade = useCallback(
    (g: number) => (scale === "plain" ? g : ((g - s.lo) / (s.hi - s.lo || 1)) * 255),
    [scale, s]
  );

  const paint = useCallback(
    (ctx: CanvasRenderingContext2D) => {
      const img = ctx.createImageData(W, H);
      for (let p = 0; p < W * H; p++) {
        const v = shade(s.mean[p]);
        img.data[p * 4] = v;
        img.data[p * 4 + 1] = v;
        img.data[p * 4 + 2] = v;
        img.data[p * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    },
    [s, shade]
  );

  const p = pixelAt(pins.pt);
  const g = s.mean[p];
  const n = s.n[p] || 1;
  const v = Math.round(shade(g));

  return (
    <div className="flc-figure">
      <div className="flc-main">
        <Stage paint={paint} pins={pins} label="Every flag in grayscale, averaged into one." />
        <div className="flc-under flc-controls">
          <Seg
            label="Gray scale"
            value={scale}
            onChange={setScale}
            options={[
              ["plain", "Plain average"],
              ["stretched", "Contrast stretched"],
            ]}
          />
        </div>
        <p className="flc-legend">
          {scale === "plain"
            ? `Black = 0, white = 255. Averages run from ${Math.round(s.lo)} to ${Math.round(s.hi)}; the whole flag averages ${Math.round(s.avg)}.`
            : `Darkest average spot (${Math.round(s.lo)}) drawn black, lightest (${Math.round(s.hi)}) drawn white.`}
        </p>
      </div>
      <aside className="flc-panel" aria-live="polite">
        <div className="flc-where">{where(pins.pt.x, pins.pt.y)}</div>
        <p className="flc-hint">{pins.pinned ? "Pinned. Click or tap to move it." : "Click to pin this spot."}</p>
        <h3 className="flc-who">
          <i style={{ display: "inline-block", width: 13, height: 13, marginRight: 6, verticalAlign: -1, boxShadow: "0 0 0 1px rgba(0,0,0,0.25)", background: `rgb(${v},${v},${v})` }} /> Average gray {Math.round(g)} of 255
        </h3>
        <table className="flc-table flc-gray-table">
          <tbody>
            <tr>
              <td>Light here (over {LIGHT})</td>
              <td className="n">{pct(s.light[p] / n)}</td>
            </tr>
            <tr>
              <td>Mid-tone</td>
              <td className="n">{pct((n - s.light[p] - s.dark[p]) / n)}</td>
            </tr>
            <tr>
              <td>Dark here (under {DARK})</td>
              <td className="n">{pct(s.dark[p] / n)}</td>
            </tr>
          </tbody>
        </table>
        <p className="flc-small">Share of the {s.n[p]} flags with paint at this spot.</p>
      </aside>
    </div>
  );
}
