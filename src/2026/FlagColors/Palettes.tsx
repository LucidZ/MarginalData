import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useFlagData, type FlagData } from "./data";
import PaletteGrid, { familySet } from "./PaletteGrid";
import PaletteSection from "./PaletteSection";
import PaletteGame from "./PaletteGame";
import FlagNav from "./Nav";
import Method from "./Method";
import "./App.css";

function setCounts(d: FlagData) {
  const m = new Map<string, number>();
  for (const f of d.flags) {
    const k = familySet(f).join(", ");
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  const sorted = [...m.entries()].sort((a, b) => b[1] - a[1]);
  return { sets: m.size, lone: sorted.filter(([, n]) => n === 1).length, top: sorted.slice(0, 3) };
}

function Story({ d }: { d: FlagData }) {
  const [code, setCode] = useState("mx");
  const detail = useRef<HTMLElement>(null);
  const sc = useMemo(() => setCounts(d), [d]);
  const n = useMemo(() => d.flags.map((r) => r.palette.length).sort((a, b) => a - b), [d]);
  const median = n[Math.floor(n.length / 2)];
  const most = useMemo(() => [...d.flags].sort((a, b) => b.palette.length - a.palette.length)[0], [d]);
  const name = (k: string) => k.replace(/, ([^,]+)$/, " and $1");

  return (
    <>
      <section className="flc-section">
        <h2>Every flag, as its colors</h2>
        <p className="flc-text">
          Each tile is one flag with the shapes taken away: its exact colors as stripes, sorted by hue, each as wide as its share
          of the flag. Grouped by which of the seven basic colors they use, the {d.N} flags fall into {sc.sets} color sets. The
          most common by far is {name(sc.top[0][0])} ({sc.top[0][1]} flags), then {name(sc.top[1][0])} ({sc.top[1][1]}) and{" "}
          {name(sc.top[2][0])} ({sc.top[2][1]}). {sc.lone} flags have a set of their own.
        </p>
        <PaletteGrid
          d={d}
          picked={code}
          onPick={setCode}
          onOpen={() => requestAnimationFrame(() => detail.current?.scrollIntoView({ behavior: "smooth", block: "start" }))}
        />
      </section>

      <section className="flc-section">
        <h2>Name that flag</h2>
        <p className="flc-text">
          Ten palettes, four names each. The wrong answers are flags that look alike: the same color set where possible, then the
          nearest palette. Proportions and exact shades are the giveaways: the reds and blues differ from flag to flag more than
          you'd think.
        </p>
        <PaletteGame d={d} />
      </section>

      <section className="flc-section" ref={detail}>
        <h2>One flag, every shade</h2>
        <p className="flc-text">
          Most flags really are simple: the median flag uses {median} colors. Flags with coats of arms use a dozen or more, and{" "}
          {most.name} uses {most.palette.length}. Eight of the nine flags with the most colors are in the Americas, most of them
          former Spanish colonies, whose arms carry painted landscapes, eagles and shields in browns, golds and blues. The ninth
          is San Marino. Pick any flag here or click a tile above.
        </p>
        <PaletteSection d={d} code={code} onCode={setCode} />
      </section>

      <section className="flc-section">
        <p className="flc-text">
          Where those colors sit on the flag is its own story: <Link to="/2026/FlagColorPropensity">stack all {d.N} flags</Link>{" "}
          and see where red, blue and green pile up.
        </p>
      </section>

      <Method palettes />
    </>
  );
}

export default function FlagColorPalettes() {
  const { data, error } = useFlagData();
  return (
    <div className="flc-root">
      <FlagNav here="/2026/FlagColorPalettes" />
      <header className="flc-header">
        <h1>Every National Flag, by Its Palette</h1>
        <p>
          Take away the stripes, stars and crests, and a flag is a handful of colors in some proportion. Here are all 195
          national flags that way, read straight out of the flag artwork. How many can you still recognize?
        </p>
      </header>
      {error ? (
        <p className="flc-loading">Could not load the flag data. Reload to try again.</p>
      ) : data ? (
        <Story d={data} />
      ) : (
        <p className="flc-loading">Loading 195 flags…</p>
      )}
    </div>
  );
}
