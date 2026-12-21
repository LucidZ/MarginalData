import { useCallback, useDeferredValue, useMemo, useState } from "react";
import { FAMILIES, H, MIN_SHARE, W, pct, pixelAt, where, type FlagData } from "./data";
import { FlagList, Seg, Stage, usePin } from "./Stage";

interface Item {
  i: number;
  j: number;
  share: number;
}

// Each flag contributes only its accent colors, pasted in its real artwork.
// Biggest shapes go down first so small details stay on top.
function accents(d: FlagData, mode: "smallest" | "under", limit: number): Item[] {
  const out: Item[] = [];
  d.flags.forEach((f, i) => {
    const used = FAMILIES.map((_, j) => j).filter((j) => f.share[j] >= MIN_SHARE);
    if (used.length < 2) return;
    if (mode === "smallest") {
      const j = used.reduce((a, b) => (f.share[b] < f.share[a] ? b : a));
      out.push({ i, j, share: f.share[j] });
    } else {
      for (const j of used) if (f.share[j] < limit) out.push({ i, j, share: f.share[j] });
    }
  });
  return out.sort((a, b) => b.share - a.share);
}

export default function AccentSection({ d }: { d: FlagData }) {
  const [mode, setMode] = useState<"smallest" | "under">("smallest");
  const [limit, setLimit] = useState(10);
  const deferredLimit = useDeferredValue(limit);
  const pins = usePin({ x: 0.5, y: 0.5 });
  const items = useMemo(() => accents(d, mode, deferredLimit / 100), [d, mode, deferredLimit]);

  const paint = useCallback(
    (ctx: CanvasRenderingContext2D) => {
      const img = ctx.createImageData(W, H);
      const px = img.data;
      for (let p = 0; p < W * H; p++) {
        px[p * 4] = 201;
        px[p * 4 + 1] = 204;
        px[p * 4 + 2] = 208;
        px[p * 4 + 3] = 255;
      }
      for (const { i, j } of items) {
        const c = d.cls[i];
        const src = d.rgba[i];
        for (let p = 0; p < W * H; p++) {
          if (c[p] !== j) continue;
          const a = src[p * 4 + 3] / 255;
          for (let k = 0; k < 3; k++) px[p * 4 + k] = px[p * 4 + k] * (1 - a) + src[p * 4 + k] * a;
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    [d, items]
  );

  const p = pixelAt(pins.pt);
  const here = items.filter((t) => d.cls[t.i][p] === t.j).reverse();
  const nFlags = new Set(items.map((t) => t.i)).size;

  return (
    <div className="flc-figure">
      <div className="flc-main">
        <Stage paint={paint} pins={pins} label="Collage of every flag's accent colors, layered." />
        <div className="flc-under flc-controls">
          <Seg
            label="Which colors count as accents"
            value={mode}
            onChange={setMode}
            options={[
              ["smallest", "Each flag's smallest color"],
              ["under", "Every color under…"],
            ]}
          />
          {mode === "under" && (
            <label className="flc-slider">
              <input type="range" min={2} max={30} step={1} value={limit} onChange={(e) => setLimit(+e.target.value)} />
              <span>{limit}% of its flag</span>
            </label>
          )}
        </div>
        <p className="flc-legend">
          {items.length} shapes from {nFlags} flags, in each flag's real colors. Gray = no accent there.
        </p>
      </div>
      <aside className="flc-panel" aria-live="polite">
        <div className="flc-where">{where(pins.pt.x, pins.pt.y)}</div>
        <p className="flc-hint">{pins.pinned ? "Pinned. Click or tap to move it." : "Click to pin this spot."}</p>
        <h3 className="flc-who">
          {here.length ? `${here.length} ${here.length === 1 ? "accent" : "accents"} overlap here` : "No accent here"}
        </h3>
        <p className="flc-small">Top layer first.</p>
        <FlagList d={d} fit items={here.map((t) => ({ i: t.i, note: `${FAMILIES[t.j]}, ${pct(t.share, 1)} of its flag` }))} />
      </aside>
    </div>
  );
}
