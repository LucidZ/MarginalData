import { useMemo, useState } from "react";
import { COLS, H, NONE, W, pct, type FlagData } from "./data";
import { Seg, Thumb } from "./Stage";

// Berlin & Kay's Stage I: a language with only two color words, one for dark
// and cool (black, blue, green) and one for light and warm (white, red,
// yellow, orange). Every flag redrawn in just those two, from the seven
// color families (so a dark red still counts as warm, as it would in Stage I).
const DARK_COOL = new Set([3, 4, 6]); // green, blue, black
const INK = [31, 42, 54]; // dark-cool tone
const PAPER = [244, 228, 193]; // light-warm tone

// Lookalikes are compared on a coarse 24x16 grid of dark-cool shares, so a
// thin outline or a small emblem does not keep two flags apart.
const GW = 24;
const GH = 16;
const NEAR = 0.03; // mean difference per cell below which two flags read the same

function twoWords(d: FlagData) {
  const atlas = document.createElement("canvas");
  atlas.width = COLS * W;
  atlas.height = Math.ceil(d.N / COLS) * H;
  const ctx = atlas.getContext("2d")!;
  const share: number[] = [];
  const coarse: Float32Array[] = [];
  d.cls.forEach((k, i) => {
    const img = ctx.createImageData(W, H);
    const g = new Float32Array(GW * GH);
    let dc = 0;
    let n = 0;
    for (let p = 0; p < W * H; p++) {
      const c = k[p];
      if (c === NONE) continue;
      const dark = DARK_COOL.has(c);
      const t = dark ? INK : PAPER;
      img.data.set([t[0], t[1], t[2], 255], p * 4);
      n++;
      if (dark) {
        dc++;
        g[Math.floor(Math.floor(p / W) / (H / GH)) * GW + Math.floor((p % W) / (W / GW))]++;
      }
    }
    ctx.putImageData(img, (i % COLS) * W, Math.floor(i / COLS) * H);
    share.push(n ? dc / n : 0);
    const cell = (W / GW) * (H / GH);
    for (let c = 0; c < g.length; c++) g[c] /= cell;
    coarse.push(g);
  });

  // Group lookalikes: repeatedly take the flag with the most unclaimed
  // neighbours and claim them, so no flag lands in two groups.
  const dist = (a: Float32Array, b: Float32Array) => {
    let s = 0;
    for (let c = 0; c < a.length; c++) s += Math.abs(a[c] - b[c]);
    return s / a.length;
  };
  const near = coarse.map((a) => coarse.map((b, j) => [j, dist(a, b)] as const).filter(([, v]) => v < NEAR).map(([j]) => j));
  const free = new Set(d.flags.map((_, i) => i));
  const looks: number[][] = [];
  for (;;) {
    let best = -1;
    let bestN = 1;
    for (const i of free) {
      const m = near[i].filter((j) => free.has(j)).length;
      if (m > bestN) {
        best = i;
        bestN = m;
      }
    }
    if (best < 0) break;
    const g = near[best].filter((j) => free.has(j));
    g.forEach((j) => free.delete(j));
    looks.push(g);
  }
  return { url: atlas.toDataURL(), share, looks, unique: [...free] };
}

function Tile({ url, i, tw }: { url: string; i: number; tw: number }) {
  const th = (tw * 2) / 3;
  return (
    <span
      className="flc-ptile-two"
      style={{
        backgroundImage: `url(${url})`,
        backgroundSize: `${COLS * tw}px auto`,
        backgroundPosition: `-${(i % COLS) * tw}px -${Math.floor(i / COLS) * th}px`,
      }}
    />
  );
}

type By = "look" | "share";

export default function TwoWordSection({ d }: { d: FlagData }) {
  const [by, setBy] = useState<By>("look");
  const [show, setShow] = useState<"two" | "flag">("two");
  const [hover, setHover] = useState<number | null>(null);
  const s = useMemo(() => twoWords(d), [d]);

  const groups = useMemo(() => {
    const byShare = (a: number, b: number) => s.share[a] - s.share[b] || d.flags[a].name.localeCompare(d.flags[b].name);
    if (by === "share") {
      const bins: [string, number, number][] = [
        ["All light-warm", -1, 0.02],
        ["Under a quarter dark-cool", 0.02, 0.25],
        ["A quarter to half", 0.25, 0.5],
        ["Half to three quarters", 0.5, 0.75],
        ["Over three quarters", 0.75, 2],
      ];
      return bins.map(([title, lo, hi]) => ({
        title,
        items: d.flags.map((_, i) => i).filter((i) => s.share[i] > lo && s.share[i] <= hi).sort(byShare),
      }));
    }
    // The group of flags that are (nearly) all light-warm: most of it under 2%.
    const lone = s.looks.find((g) => g.filter((i) => s.share[i] < 0.02).length > g.length / 2);
    return [
      ...(lone ? [{ title: "One word for (nearly) the whole flag", items: lone.sort(byShare) }] : []),
      ...s.looks
        .filter((g) => g !== lone)
        .sort((a, b) => b.length - a.length)
        .map((g, k) => ({ title: `Lookalikes ${String.fromCharCode(65 + k)}`, items: g.sort(byShare) })),
      { title: "Still one of a kind", items: s.unique.sort(byShare) },
    ];
  }, [by, s, d]);

  const allLight = s.share.filter((v) => v < 0.02).length;
  const mean = s.share.reduce((a, b) => a + b, 0) / d.N;
  const inLooks = s.looks.reduce((a, g) => a + g.length, 0);
  const cap = hover ?? null;

  return (
    <div className="flc-pgrid">
      <div className="flc-controls">
        <Seg
          label="Group by"
          value={by}
          onChange={setBy}
          options={[
            ["look", "Lookalikes"],
            ["share", "Share dark-cool"],
          ]}
        />
        <Seg
          label="Tiles show"
          value={show}
          onChange={setShow}
          options={[
            ["two", "Two words"],
            ["flag", "Real flags"],
          ]}
        />
      </div>
      <p className="flc-legend flc-chips" style={{ gap: "4px 18px" }}>
        <span>
          <i style={{ background: `rgb(${INK})`, verticalAlign: -2, marginRight: 4 }} /> Dark-cool: black, blue, green
        </span>
        <span>
          <i style={{ background: `rgb(${PAPER})`, verticalAlign: -2, marginRight: 4 }} /> Light-warm: white, red, yellow, orange
        </span>
      </p>
      <p className="flc-legend">
        The average flag is {pct(mean)} dark-cool; {allLight} flags are all
        light-warm and none is all dark-cool. {inLooks} of {d.N} flags share their two-word drawing with another flag.
      </p>
      <div className="flc-pgrid-cap" aria-live="polite">
        {cap === null ? (
          <p className="flc-mute">Hover or tap a tile to see whose flag it is.</p>
        ) : (
          <>
            <Thumb d={d} i={cap} tw={36} />
            <p>
              <b>{d.flags[cap].name}</b>: {pct(s.share[cap])} dark-cool.
            </p>
          </>
        )}
      </div>
      <div onMouseLeave={() => setHover(null)}>
        {groups.map((g) => (
          <section key={g.title} className="flc-pgroup">
            <h3>
              {g.title}
              <span className="flc-pgroup-n">{g.items.length}</span>
            </h3>
            <div className="flc-ptiles">
              {g.items.map((i) => (
                <button
                  key={d.flags[i].code}
                  className={show === "flag" ? "flc-ptile is-flag" : "flc-ptile"}
                  aria-label={`${d.flags[i].name}, ${pct(s.share[i])} dark-cool`}
                  title={d.flags[i].name}
                  onMouseEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  onClick={() => setHover(i)}
                >
                  <Tile url={s.url} i={i} tw={66} />
                  <Thumb d={d} i={i} tw={66} className="flc-ptile-flag" />
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
