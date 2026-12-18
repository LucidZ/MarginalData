import { useCallback, useMemo, useState } from "react";
import { FAMILIES, H, SWATCH, W, hex, pct, pixelAt, where, type FlagData } from "./data";
import { ColorRows, atPixel } from "./HeatSection";
import { FlagList, Seg, Stage, usePin } from "./Stage";

// The maps come from scripts/generate_flag_committee.py, in this order.
const RULES = [
  ["zoned", "Zoned vote"],
  ["pixel", "Pixel vote"],
  ["stripes", "Stripes only"],
] as const;
type Rule = (typeof RULES)[number][0];
const RULE_IDX: Record<Rule, number> = { zoned: 0, pixel: 1, stripes: 2 };

// Share of each flag's pixels that match the committee flag.
function agreement(d: FlagData, m: Uint8Array): number[] {
  return d.cls.map((c) => {
    let a = 0;
    for (let p = 0; p < W * H; p++) if (c[p] === m[p]) a++;
    return a / (W * H);
  });
}

export default function CommitteeSection({ d }: { d: FlagData }) {
  const [rule, setRule] = useState<Rule>("zoned");
  const pins = usePin({ x: 0.5, y: 0.9 });
  const rgb = useMemo(() => FAMILIES.map((f) => hex(SWATCH[f])), []);
  const m = d.committee[RULE_IDX[rule]];

  const share = useMemo(() => {
    const t = d.counts.map((c) => c.reduce((a, b) => a + b, 0));
    const all = t.reduce((a, b) => a + b, 0);
    return t.map((v) => v / all);
  }, [d]);
  const agree = useMemo(() => d.committee.map((mm) => agreement(d, mm)), [d]);
  const mean = agree.map((a) => a.reduce((s, v) => s + v, 0) / a.length);
  const ranked = useMemo(() => {
    const a = agree[RULE_IDX[rule]];
    return a.map((v, i) => ({ i, v })).sort((x, y) => y.v - x.v);
  }, [agree, rule]);

  const paint = useCallback(
    (ctx: CanvasRenderingContext2D) => {
      const img = ctx.createImageData(W, H);
      for (let p = 0; p < W * H; p++) {
        img.data.set(rgb[m[p]], p * 4);
        img.data[p * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    },
    [m, rgb]
  );

  const px = pixelAt(pins.pt);
  const { k, by } = atPixel(d, px);
  const sel = m[px];
  const most = k.indexOf(Math.max(...k));
  const bySize = FAMILIES.map((_, j) => j).sort((a, b) => share[b] - share[a]);

  return (
    <>
      <div className="flc-figure">
        <div className="flc-main">
          <Stage paint={paint} pins={pins} label="The flag by committee." />
          <div className="flc-under">
            <div className="flc-legend">
              <span className="flc-quota" aria-label="Each color's share of the committee flag">
                {bySize.map((j) => (
                  <span key={j}>
                    <i style={{ background: SWATCH[FAMILIES[j]] }} />
                    {pct(share[j], share[j] < 0.02 ? 1 : 0)}
                  </span>
                ))}
              </span>
            </div>
            <Seg label="Voting rule" value={rule} onChange={setRule} options={RULES.map(([v, t]) => [v, t] as [Rule, string])} />
          </div>
        </div>
        <aside className="flc-panel" aria-live="polite">
          <div className="flc-where">{where(pins.pt.x, pins.pt.y)}</div>
          <p className="flc-hint">
            The committee put <b>{FAMILIES[sel]}</b> here, the color {k[sel]} of {d.N} flags have at this spot.
            {sel !== most && (
              <>
                {" "}
                More flags have {FAMILIES[most]} here ({k[most]}), but{" "}
                {rule === "stripes"
                  ? `${FAMILIES[most]}'s stripe matches more flags where it is.`
                  : `${FAMILIES[most]}'s ${pct(share[most])} went to spots where it had even more support.`}
              </>
            )}
          </p>
          <ColorRows values={k.map((v) => v / d.N)} labels={k.map((v) => `${v} ${v === 1 ? "flag" : "flags"}`)} sel={sel} wide />
          <h3 className="flc-who">
            {k[sel]} flags got their way here
          </h3>
          <FlagList d={d} items={by[sel].map((i) => ({ i }))} fit />
        </aside>
      </div>
      <div className="flc-verdict">
        <div>
          <h3 className="flc-who">Got their way most</h3>
          <FlagList d={d} items={ranked.slice(0, 8).map(({ i, v }) => ({ i, note: `${pct(v)} of the flag matches` }))} />
        </div>
        <div>
          <h3 className="flc-who">Got their way least</h3>
          <FlagList d={d} items={ranked.slice(-4).map(({ i, v }) => ({ i, note: `${pct(v, 1)} of the flag matches` }))} />
        </div>
        <p className="flc-small">
          On average a flag matches {pct(mean[RULE_IDX[rule]], 1)} of this committee flag
          {rule === "zoned" ? ` (${pct(mean[1], 1)} for the pixel vote, ${pct(mean[2], 1)} for stripes)` : ""}.
        </p>
      </div>
    </>
  );
}
