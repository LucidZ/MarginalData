import { useMemo, useState } from "react";
import { COLS, H, NONE, W, pct, type FlagData } from "./data";
import { Seg, Thumb } from "./Stage";

// Every flag in grayscale (Rec. 601 luma, as in the averaged gray flag above),
// then one point per flag: how much of it is dark against how much contrast
// it has. Three ideas of contrast to switch between.
const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;
const MID = 128; // darker than middle gray counts as dark

type Y = "edge" | "spread" | "range";
const YS: Record<Y, { label: string; axis: string; max: number; note: string }> = {
  edge: {
    label: "Jump at edges",
    axis: "Average brightness jump where two colors meet",
    max: 255,
    note: "Wherever two colors touch, how far apart they are in gray, averaged over every edge. Two colors of nearly the same gray (red on green, say) barely jump.",
  },
  spread: {
    label: "Spread",
    axis: "Spread of grays (standard deviation)",
    max: 128,
    note: "Standard deviation of gray over the whole flag. Highest when the flag is half very dark and half very light, so it rises toward the middle of the x-axis.",
  },
  range: {
    label: "Lightest − darkest",
    axis: "Lightest gray minus darkest gray",
    max: 255,
    note: "Lightest gray minus darkest (ignoring the lightest and darkest 2% of pixels, so outlines and specks don't count). Most flags pair something near white with something dark, so they pile up at the top.",
  },
};

function grayPoints(d: FlagData) {
  const atlas = document.createElement("canvas");
  atlas.width = COLS * W;
  atlas.height = Math.ceil(d.N / COLS) * H;
  const ctx = atlas.getContext("2d")!;
  const pts = d.rgba.map((px, i) => {
    const img = ctx.createImageData(W, H);
    const hist = new Uint32Array(256);
    let n = 0;
    let dark = 0;
    let sum = 0;
    let sq = 0;
    for (let p = 0; p < W * H; p++) {
      const g = luma(px[p * 4], px[p * 4 + 1], px[p * 4 + 2]);
      img.data.set([g, g, g, px[p * 4 + 3]], p * 4);
      if (px[p * 4 + 3] < 128) continue;
      n++;
      if (g < MID) dark++;
      sum += g;
      sq += g * g;
      hist[Math.min(255, Math.round(g))]++;
    }
    ctx.putImageData(img, (i % COLS) * W, Math.floor(i / COLS) * H);
    const mean = sum / n;
    const q = (f: number) => {
      let c = 0;
      for (let v = 0; v < 256; v++) if ((c += hist[v]) >= f * n) return v;
      return 255;
    };
    // Edges come from the color-family map, each side taking the flag's mean
    // gray for that family, so anti-aliased edge pixels don't blur the jump.
    const fam = d.flags[i].rgb.map((c) => (c ? luma(c[0], c[1], c[2]) : NaN));
    const k = d.cls[i];
    let jump = 0;
    let edges = 0;
    const edge = (a: number, b: number) => {
      if (a === b || a === NONE || b === NONE) return;
      const j = Math.abs(fam[a] - fam[b]);
      if (Number.isNaN(j)) return;
      jump += j;
      edges++;
    };
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const p = y * W + x;
        if (x < W - 1) edge(k[p], k[p + 1]);
        if (y < H - 1) edge(k[p], k[p + W]);
      }
    return {
      dark: dark / n,
      edge: edges ? jump / edges : 0,
      spread: Math.sqrt(Math.max(0, sq / n - mean * mean)),
      range: q(0.98) - q(0.02),
    };
  });
  return { pts, url: atlas.toDataURL() };
}

const TW = 27; // marker width; flags are 3:2

function GrayMark({ url, i, tw }: { url: string; i: number; tw: number }) {
  const th = (tw * 2) / 3;
  return (
    <span
      className="flc-thumb"
      style={{
        width: tw,
        height: th,
        backgroundImage: `url(${url})`,
        backgroundSize: `${COLS * tw}px auto`,
        backgroundPosition: `-${(i % COLS) * tw}px -${Math.floor(i / COLS) * th}px`,
      }}
    />
  );
}

export default function GrayScatter({ d }: { d: FlagData }) {
  const [y, setY] = useState<Y>("edge");
  const [marks, setMarks] = useState<"gray" | "color">("gray");
  const [hover, setHover] = useState<number | null>(null);
  const [pin, setPin] = useState<number>(() => d.flags.findIndex((f) => f.code === "jp"));
  const s = useMemo(() => grayPoints(d), [d]);
  const Y = YS[y];
  const yTicks = y === "spread" ? [0, 32, 64, 96, 128] : [0, 64, 128, 192, 255];
  const at = hover ?? pin;
  const pt = s.pts[at];

  return (
    <div className="flc-pgrid">
      <div className="flc-controls">
        <Seg
          label="Contrast measure"
          value={y}
          onChange={setY}
          options={(Object.keys(YS) as Y[]).map((k) => [k, YS[k].label])}
        />
        <Seg
          label="Marks"
          value={marks}
          onChange={setMarks}
          options={[
            ["gray", "Gray flags"],
            ["color", "Real colors"],
          ]}
        />
      </div>
      <p className="flc-legend">{Y.note}</p>
      <div className="flc-pgrid-cap" aria-live="polite">
        <Thumb d={d} i={at} tw={36} />
        <GrayMark url={s.url} i={at} tw={36} />
        <p>
          <b>{d.flags[at].name}</b>: {pct(pt.dark)} darker than middle gray; {Y.label.toLowerCase()} {Math.round(pt[y])}.{" "}
          <span className="flc-mute">{hover === null ? "Hover a flag to read it; click to keep it here." : ""}</span>
        </p>
      </div>
      <div className="flc-scat-wrap">
        <div className="flc-scat-ylab">{Y.axis}</div>
        <div className="flc-scat" onMouseLeave={() => setHover(null)}>
          {yTicks.map((t) => (
            <div key={t} className="flc-scat-grid" style={{ bottom: `${(t / Y.max) * 100}%` }}>
              <span>{t}</span>
            </div>
          ))}
          {[0, 0.25, 0.5, 0.75, 1].map((t) => (
            <div key={t} className="flc-scat-xt" style={{ left: `${t * 100}%` }}>
              {pct(t)}
            </div>
          ))}
          {s.pts.map((p, i) => (
            <button
              key={d.flags[i].code}
              className="flc-scat-pt"
              aria-pressed={i === pin}
              aria-label={`${d.flags[i].name}: ${pct(p.dark)} dark, ${Y.label.toLowerCase()} ${Math.round(p[y])}`}
              style={{ left: `${p.dark * 100}%`, bottom: `${(p[y] / Y.max) * 100}%`, zIndex: i === at ? 3 : undefined }}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onClick={() => setPin(i)}
            >
              {marks === "gray" ? <GrayMark url={s.url} i={i} tw={TW} /> : <Thumb d={d} i={i} tw={TW} />}
            </button>
          ))}
        </div>
        <div className="flc-scat-xlab">Share of the flag darker than middle gray (under {MID} of 255)</div>
      </div>
    </div>
  );
}
