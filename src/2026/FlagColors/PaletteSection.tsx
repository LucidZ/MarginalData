import { useEffect, useMemo, useRef, useState } from "react";
import { fullUrl, hex, pct, type FlagData } from "./data";
import { Seg } from "./Stage";

interface Loaded {
  code: string;
  w: number;
  h: number;
  data: ImageData;
  idx: Uint8Array; // nearest palette color per pixel, 255 = transparent
  bbox: [number, number, number, number][]; // per palette color: x0, y0, x1, y1
}

function hsl([r, g, b]: [number, number, number]) {
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const mx = Math.max(R, G, B);
  const mn = Math.min(R, G, B);
  const l = (mx + mn) / 2;
  const dd = mx - mn;
  const s = dd === 0 ? 0 : dd / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (dd) h = mx === R ? ((G - B) / dd) % 6 : mx === G ? (B - R) / dd + 2 : (R - G) / dd + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}

// Chromatic colors by hue (starting at red), then grays from white to black.
export function hueOrder(palette: [string, number][]): number[] {
  const keyed = palette.map(([h], i) => ({ i, ...hsl(hex(h)) }));
  const neutral = (c: { s: number; l: number }) => c.s < 0.12 || c.l < 0.08 || c.l > 0.95;
  const chroma = keyed.filter((c) => !neutral(c)).sort((a, b) => ((a.h + 345) % 360) - ((b.h + 345) % 360));
  const grays = keyed.filter(neutral).sort((a, b) => b.l - a.l);
  return [...chroma, ...grays].map((c) => c.i);
}

async function loadFlag(code: string, palette: [string, number][]): Promise<Loaded> {
  const img = new Image();
  img.src = fullUrl(code);
  await img.decode();
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  const pal = palette.map(([h]) => hex(h));
  const idx = new Uint8Array(c.width * c.height);
  const bbox = pal.map((): [number, number, number, number] => [Infinity, Infinity, -1, -1]);
  for (let p = 0; p < idx.length; p++) {
    if (data.data[p * 4 + 3] < 128) {
      idx[p] = 255;
      continue;
    }
    let best = 0;
    let bd = Infinity;
    for (let k = 0; k < pal.length; k++) {
      const dr = data.data[p * 4] - pal[k][0];
      const dg = data.data[p * 4 + 1] - pal[k][1];
      const db = data.data[p * 4 + 2] - pal[k][2];
      const dist = dr * dr + dg * dg + db * db;
      if (dist < bd) {
        bd = dist;
        best = k;
      }
    }
    idx[p] = best;
    const x = p % c.width;
    const y = Math.floor(p / c.width);
    const b = bbox[best];
    b[0] = Math.min(b[0], x);
    b[1] = Math.min(b[1], y);
    b[2] = Math.max(b[2], x);
    b[3] = Math.max(b[3], y);
  }
  return { code, w: c.width, h: c.height, data, idx, bbox };
}

// Pass code + onCode to drive the picked flag from outside (the palette grid).
export default function PaletteSection({ d, code: outer, onCode }: { d: FlagData; code?: string; onCode?: (code: string) => void }) {
  const [own, setOwn] = useState("mx");
  const code = outer ?? own;
  const setCode = onCode ?? setOwn;
  const [stripes, setStripes] = useState<"equal" | "area">("equal");
  const [hover, setHover] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const flagRef = useRef<HTMLCanvasElement>(null);
  const stripeRef = useRef<HTMLCanvasElement>(null);

  const f = d.flags.find((r) => r.code === code)!;
  const palette = f.palette;
  const order = useMemo(() => hueOrder(palette), [palette]);
  const byName = useMemo(() => [...d.flags].sort((a, b) => a.name.localeCompare(b.name)), [d]);
  const richest = useMemo(() => [...d.flags].sort((a, b) => b.palette.length - a.palette.length).slice(0, 9), [d]);
  const hl = hover ?? picked;

  useEffect(() => {
    let live = true;
    setFailed(false);
    loadFlag(code, palette).then(
      (l) => live && setLoaded(l),
      () => live && setFailed(true)
    );
    return () => {
      live = false;
    };
  }, [code, palette]);

  // The flag itself; a highlighted color keeps its pixels and fades the rest.
  useEffect(() => {
    const cv = flagRef.current;
    if (!cv || !loaded || loaded.code !== code) return;
    cv.width = loaded.w;
    cv.height = loaded.h;
    const ctx = cv.getContext("2d")!;
    if (hl === null) {
      ctx.putImageData(loaded.data, 0, 0);
      return;
    }
    const out = new ImageData(new Uint8ClampedArray(loaded.data.data), loaded.w, loaded.h);
    for (let p = 0; p < loaded.idx.length; p++) {
      if (loaded.idx[p] === hl || loaded.idx[p] === 255) continue;
      for (let k = 0; k < 3; k++) out.data[p * 4 + k] = out.data[p * 4 + k] * 0.12 + 236 * 0.88;
    }
    ctx.putImageData(out, 0, 0);
    if (palette[hl][1] < 0.02) {
      const [x0, y0, x1, y1] = loaded.bbox[hl];
      if (x1 >= 0) {
        const pad = Math.max(6, loaded.w * 0.012);
        ctx.strokeStyle = "#111";
        ctx.lineWidth = Math.max(2, loaded.w / 240);
        ctx.setLineDash([8, 6]);
        ctx.strokeRect(x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad);
      }
    }
  }, [loaded, hl, code, palette]);

  // The palette as a flag of vertical stripes, sorted by hue.
  useEffect(() => {
    const cv = stripeRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d")!;
    const total = order.reduce((a, i) => a + (stripes === "equal" ? 1 : palette[i][1]), 0);
    let x = 0;
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const i of order) {
      const w = ((stripes === "equal" ? 1 : palette[i][1]) / total) * cv.width;
      ctx.fillStyle = palette[i][0];
      ctx.fillRect(Math.floor(x), 0, Math.ceil(w) + 1, cv.height);
      x += w;
    }
    if (hl !== null) {
      let x0 = 0;
      for (const i of order) {
        const w = ((stripes === "equal" ? 1 : palette[i][1]) / total) * cv.width;
        if (i === hl) {
          ctx.strokeStyle = "#111";
          ctx.lineWidth = 4;
          ctx.setLineDash([]);
          ctx.strokeRect(x0 + 2, 2, Math.max(w, 4) - 4, cv.height - 4);
        }
        x0 += w;
      }
    }
  }, [order, palette, stripes, hl]);

  const pick = (c: string) => {
    setCode(c);
    setHover(null);
    setPicked(null);
  };
  const nTop = Math.min(3, palette.length);
  const topShare = palette.slice(0, nTop).reduce((a, [, s]) => a + s, 0);

  return (
    <div className="flc-palette">
      <div className="flc-picker">
        <label>
          <span>Flag</span>
          <select value={code} onChange={(e) => pick(e.target.value)}>
            {byName.map((r) => (
              <option key={r.code} value={r.code}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <button className="flc-btn" onClick={() => pick(d.flags[Math.floor(Math.random() * d.N)].code)}>
          Random flag
        </button>
        <div className="flc-chips" role="group" aria-label="Flags with the most colors">
          <span className="flc-chips-label">Most colors:</span>
          {richest.map((r) => (
            <button key={r.code} aria-pressed={r.code === code} onClick={() => pick(r.code)}>
              {r.name} {r.palette.length}
            </button>
          ))}
        </div>
      </div>

      <div className="flc-pair">
        <figure>
          <div className="flc-flagbox" style={{ aspectRatio: `${f.aspect}`, width: `min(100%, ${Math.round(340 * f.aspect)}px)` }}>
            <canvas ref={flagRef} aria-label={`Flag of ${f.name}`} />
            {failed && <p className="flc-empty">Could not load this flag.</p>}
          </div>
          <figcaption>
            <b>{f.name}</b>: {palette.length} {palette.length === 1 ? "color" : "colors"}.{" "}
            {palette.length > nTop
              ? `The biggest ${nTop} cover ${pct(topShare)}; the other ${palette.length - nTop} share ${pct(1 - topShare, 1)}.`
              : "No hidden shades."}
          </figcaption>
        </figure>
        <figure>
          <canvas ref={stripeRef} width={600} height={400} className="flc-stripes" aria-label={`${f.name}'s palette as stripes`} />
          <figcaption className="flc-under">
            <span>Every color as a stripe, sorted by hue</span>
            <Seg
              label="Stripe width"
              value={stripes}
              onChange={setStripes}
              options={[
                ["equal", "Equal"],
                ["area", "By area"],
              ]}
            />
          </figcaption>
        </figure>
      </div>

      <div className="flc-swatchgrid" onMouseLeave={() => setHover(null)}>
        {palette.map(([h, s], i) => (
          <button
            key={h}
            className="flc-chip"
            aria-pressed={picked === i}
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
            onClick={() => setPicked(picked === i ? null : i)}
          >
            <i style={{ background: h }} />
            <span className="flc-chip-hex">{h}</span>
            <span className="flc-chip-share">{pct(s, s < 0.1 ? 1 : 0)}</span>
          </button>
        ))}
      </div>
      <p className="flc-small">Hover or tap a chip to see where that color is. Colors under 2% of the flag get a dashed box.</p>
    </div>
  );
}
