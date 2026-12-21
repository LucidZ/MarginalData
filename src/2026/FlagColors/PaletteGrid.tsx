import { useMemo, useState } from "react";
import { FAMILIES, SWATCH, hex, pct, type FlagData, type FlagRec } from "./data";
import { hueOrder } from "./PaletteSection";
import { Seg, Thumb } from "./Stage";

// A family counts toward a flag's color set above 1% of the flag, the same
// line "Flags using it" draws on the scratch pad.
export const SET_MIN = 0.01;
export const familySet = (f: FlagRec) => FAMILIES.filter((_, j) => f.share[j] > SET_MIN);

// How far apart two exact palettes look: each color's distance (RGB) to the
// nearest color in the other palette, weighted by its area, both ways.
export function paletteDist(a: FlagRec, b: FlagRec): number {
  const one = (p: FlagRec, q: FlagRec) => {
    const qc = q.palette.map(([h]) => hex(h));
    let tot = 0;
    for (const [h, s] of p.palette) {
      const c = hex(h);
      let best = Infinity;
      for (const o of qc) best = Math.min(best, Math.hypot(c[0] - o[0], c[1] - o[1], c[2] - o[2]));
      tot += s * best;
    }
    return tot;
  };
  return (one(a, b) + one(b, a)) / 2;
}

export type Widths = "area" | "equal";

// A palette drawn as vertical stripes, sorted by hue; widths by area or equal.
export function Stripes({ f, widths, className }: { f: FlagRec; widths: Widths; className?: string }) {
  const order = useMemo(() => hueOrder(f.palette), [f]);
  return (
    <span className={className ?? "flc-pstripes"}>
      {order.map((i) => (
        <i key={i} style={{ flexGrow: widths === "equal" ? 1 : f.palette[i][1], background: f.palette[i][0] }} />
      ))}
    </span>
  );
}

type GroupBy = "set" | "count";
interface Group {
  key: string;
  title: string;
  fams?: string[];
  items: number[];
}

function groups(d: FlagData, by: GroupBy): Group[] {
  const byName = (a: number, b: number) => d.flags[a].name.localeCompare(d.flags[b].name);
  if (by === "count") {
    const bins: [string, (n: number) => boolean][] = [
      ["2 colors", (n) => n <= 2],
      ["3 colors", (n) => n === 3],
      ["4 colors", (n) => n === 4],
      ["5 colors", (n) => n === 5],
      ["6 to 9 colors", (n) => n >= 6 && n <= 9],
      ["10 or more colors", (n) => n >= 10],
    ];
    return bins.map(([title, test]) => ({
      key: title,
      title,
      items: d.flags
        .map((_, i) => i)
        .filter((i) => test(d.flags[i].palette.length))
        .sort((a, b) => d.flags[a].palette.length - d.flags[b].palette.length || byName(a, b)),
    }));
  }
  // Within a color set, flags sit by their biggest color, then how much of it,
  // so the tiles run in gradients rather than alphabetically.
  const big = (i: number) => d.flags[i].share.indexOf(Math.max(...d.flags[i].share));
  const byLook = (a: number, b: number) => big(a) - big(b) || d.flags[b].share[big(b)] - d.flags[a].share[big(a)];
  const m = new Map<string, number[]>();
  d.flags.forEach((f, i) => {
    const k = familySet(f).join("-");
    m.set(k, [...(m.get(k) ?? []), i]);
  });
  const shared = [...m.entries()].filter(([, v]) => v.length > 1).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const lone = [...m.entries()].filter(([, v]) => v.length === 1).map(([, v]) => v[0]);
  return [
    ...shared.map(([k, v]) => ({ key: k, title: k
        .split("-")
        .map((w) => w[0].toUpperCase() + w.slice(1))
        .join(" · "), fams: k.split("-"), items: v.sort(byLook) })),
    { key: "lone", title: "A color set no other flag has", items: lone.sort(byLook) },
  ];
}

export default function PaletteGrid({
  d,
  picked,
  onPick,
  onOpen,
}: {
  d: FlagData;
  picked: string;
  onPick: (code: string) => void;
  onOpen: () => void;
}) {
  const [by, setBy] = useState<GroupBy>("set");
  const [widths, setWidths] = useState<Widths>("area");
  const [show, setShow] = useState<"palette" | "flag">("palette");
  const [hover, setHover] = useState<number | null>(null);
  const gs = useMemo(() => groups(d, by), [d, by]);
  const cap = hover === null ? d.flags.find((f) => f.code === picked)! : d.flags[hover];

  return (
    <div className="flc-pgrid">
      <div className="flc-controls">
        <Seg
          label="Group by"
          value={by}
          onChange={setBy}
          options={[
            ["set", "By color set"],
            ["count", "By number of colors"],
          ]}
        />
        <Seg
          label="Stripe width"
          value={widths}
          onChange={setWidths}
          options={[
            ["area", "Stripes by area"],
            ["equal", "Equal stripes"],
          ]}
        />
        <Seg
          label="Tiles show"
          value={show}
          onChange={setShow}
          options={[
            ["palette", "Palettes"],
            ["flag", "Flags"],
          ]}
        />
      </div>
      <div className="flc-pgrid-cap" aria-live="polite">
        <Thumb d={d} i={d.flags.indexOf(cap)} tw={36} />
        <p>
          <b>{cap.name}</b>: {cap.palette.length} {cap.palette.length === 1 ? "color" : "colors"}
          {cap.palette.length > 3 && `; the biggest 3 cover ${pct(cap.palette.slice(0, 3).reduce((a, [, s]) => a + s, 0))}`}.{" "}
          <span className="flc-mute">{hover === null ? "Hover or tap a tile to see whose palette it is." : "Click to pick it."}</span>
        </p>
        <button
          className="flc-btn"
          onClick={() => {
            onPick(cap.code);
            onOpen();
          }}
        >
          Every shade ↓
        </button>
      </div>
      <div onMouseLeave={() => setHover(null)}>
        {gs.map((g) => (
          <section key={g.key} className="flc-pgroup">
            <h3>
              {g.fams && (
                <span className="flc-swatches">
                  {g.fams.map((f) => (
                    <i key={f} style={{ background: SWATCH[f as keyof typeof SWATCH] }} />
                  ))}
                </span>
              )}
              {g.title}
              <span className="flc-pgroup-n">{g.items.length}</span>
            </h3>
            <div className="flc-ptiles">
              {g.items.map((i) => {
                const f = d.flags[i];
                return (
                  <button
                    key={f.code}
                    className={show === "flag" ? "flc-ptile is-flag" : "flc-ptile"}
                    aria-pressed={f.code === picked}
                    aria-label={`${f.name}, ${f.palette.length} colors`}
                    onMouseEnter={() => setHover(i)}
                    onFocus={() => setHover(i)}
                    onClick={() => onPick(f.code)}
                    title={f.name}
                  >
                    <Stripes f={f} widths={widths} />
                    <Thumb d={d} i={i} tw={66} className="flc-ptile-flag" />
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
