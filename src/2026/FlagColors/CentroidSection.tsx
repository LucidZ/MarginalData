import { useMemo, useState } from "react";
import { FAMILIES, MIN_SHARE, SWATCH, pct, rgbStr, where, type Family, type FlagData } from "./data";
import { FlagList, Stage, usePin } from "./Stage";

const VW = 600;
const VH = 400;
const radius = (share: number) => 3 + Math.sqrt(share) * 24;

interface Dot {
  i: number;
  j: number;
  x: number;
  y: number;
  r: number;
  share: number;
  fill: string;
}

export default function CentroidSection({ d }: { d: FlagData }) {
  const [view, setView] = useState<Family | "all">("red");
  const pins = usePin({ x: 0.5, y: 0.5 });

  const dots = useMemo(() => {
    const out: Dot[] = [];
    d.flags.forEach((f, i) =>
      FAMILIES.forEach((fam, j) => {
        if (view !== "all" && fam !== view) return;
        const s = f.share[j];
        const cx = f.cx[j];
        const cy = f.cy[j];
        const rgb = f.rgb[j];
        if (s < MIN_SHARE || cx === null || cy === null || !rgb) return;
        out.push({ i, j, x: cx * VW, y: cy * VH, r: radius(s), share: s, fill: rgbStr(rgb) });
      })
    );
    return out.sort((a, b) => b.r - a.r);
  }, [d, view]);

  const px = pins.pt.x * VW;
  const py = pins.pt.y * VH;
  let hits = dots.filter((t) => Math.hypot(t.x - px, t.y - py) <= t.r + 1.5);
  if (!hits.length) {
    const near = dots
      .map((t) => ({ t, dist: Math.hypot(t.x - px, t.y - py) - t.r }))
      .filter((o) => o.dist < 10)
      .sort((a, b) => a.dist - b.dist);
    hits = near.length ? [near[0].t] : [];
  }
  hits = [...hits].reverse(); // topmost (smallest) first
  const hitSet = new Set(hits);
  const famName = view === "all" ? "colors" : view;
  const nFlags = new Set(dots.map((t) => t.i)).size;

  return (
    <div className="flc-figure">
      <div className="flc-main">
        <Stage pins={pins} label="Dots marking the average position of a color on each flag." plate="#d7dade">
          <svg viewBox={`0 0 ${VW} ${VH}`} preserveAspectRatio="none" className="flc-dots" aria-hidden="true">
            <line x1={VW / 2} x2={VW / 2} y1={0} y2={VH} className="flc-ref" />
            <line y1={VH / 2} y2={VH / 2} x1={0} x2={VW} className="flc-ref" />
            {dots.map((t) => (
              <circle
                key={`${t.i}-${t.j}`}
                cx={t.x}
                cy={t.y}
                r={t.r}
                fill={t.fill}
                stroke={hitSet.has(t) ? "#111" : t.j === 5 ? "#8a8d91" : "#fff"}
                strokeWidth={hitSet.has(t) ? 2.5 : 1}
              />
            ))}
          </svg>
        </Stage>
        <div className="flc-under">
          <div className="flc-legend">
            <span>
              One dot per flag{view === "all" ? " per color" : ""}, at the average position of its {famName}. Bigger dot = more of the flag. Dashed lines mark the center.
            </span>
          </div>
        </div>
        <div className="flc-chips" role="group" aria-label="Color">
          {[...FAMILIES, "all" as const].map((v) => (
            <button key={v} aria-pressed={v === view} onClick={() => setView(v)}>
              {v !== "all" && <i style={{ background: SWATCH[v] }} />}
              {v === "all" ? "All colors" : v}
            </button>
          ))}
        </div>
      </div>
      <aside className="flc-panel" aria-live="polite">
        <div className="flc-where">{where(pins.pt.x, pins.pt.y)}</div>
        <p className="flc-hint">
          {dots.length} dots from {nFlags} flags. {pins.pinned ? "Click or tap a dot to see whose it is." : "Click to pin."}
        </p>
        <h3 className="flc-who">
          {hits.length ? `${hits.length} ${hits.length === 1 ? "dot" : "dots"} here` : "No dot here"}
        </h3>
        <FlagList
          d={d}
          empty="Move onto a dot."
          fit
          items={hits.map((t) => ({ i: t.i, note: `${FAMILIES[t.j]} covers ${pct(t.share)} of the flag` }))}
        />
      </aside>
    </div>
  );
}
