import { useMemo } from "react";
import { Link } from "react-router-dom";
import { FAMILIES, familyStats, pct, useFlagData, type FamilyStat, type FlagData } from "./data";
import HeatSection, { type View } from "./HeatSection";
import DistinctSection from "./DistinctSection";
import FlagNav from "./Nav";
import Method from "./Method";
import "./App.css";

function notesFor(d: FlagData, s: Record<(typeof FAMILIES)[number], FamilyStat>): Partial<Record<View, React.ReactNode>> {
  return {
    red: (
      <>
        <b>Red is everywhere</b>: {pct(s.red.area)} of all flag area, on {s.red.flags} of {d.N} flags. Above its average it
        fills the fly third, where tricolors like Italy, Mexico, Belgium, Senegal and Mali end in red, and runs along the top
        and bottom edges. The Union Jack's red crosses show in the top-left corner.
      </>
    ),
    orange: (
      <>
        <b>Orange needs three flags</b> to beat its average of {pct(s.orange.area, 1)}, so about half the flag clears it: the
        top stripe of India and Niger, the side stripes of Côte d'Ivoire and Ireland, Bhutan's diagonal. Drag the cutoff up and
        most of it drops away.
      </>
    ),
    yellow: (
      <>
        <b>Yellow is the center column</b>, top to bottom: the middle stripe of Belgium, Chad, Romania, Senegal, Mali and
        Andorra, plus emblems sitting in the center. It barely reaches an edge.
      </>
    ),
    green: (
      <>
        <b>Green sinks</b>: {pct(1 - s.green.top)} of it sits in the bottom half, and above its average it fills the bottom
        band edge to edge. Its one spot higher up is the hoist, the first stripe of Italy, Mexico, Ireland and Algeria.
      </>
    ),
    blue: (
      <>
        <b>Blue frames the flag</b>: it clears its average along the hoist and the top and bottom edges, and almost nowhere in
        the middle. It is no sky: it splits {pct(s.blue.top)} / {pct(1 - s.blue.top)} top to bottom.
      </>
    ),
    white: (
      <>
        <b>White is the middle stripe</b>: the whole band across the middle (Austria, India, Egypt, Iraq), plus a shorter
        column down the center (Peru, Canada, France). Together they make a plus.
      </>
    ),
    black: (
      <>
        <b>Black hugs the hoist</b>: the first stripe of Afghanistan and Belgium, the wedges of the Bahamas, Kuwait and South
        Africa. The pan-Arab band along the bottom (Egypt, Iraq, Syria, Yemen) is only 9 flags deep, short of black's
        average; drag the cutoff down to see it.
      </>
    ),
    top: (
      <>
        <b>Red wins nearly everywhere.</b> White takes a band across the middle that stops short of the fly, and blue only a few
        Union Jack diagonals in the top left. The most common color mostly tells you red is common, which is why the next map
        compares each color with its own average.
      </>
    ),
  };
}

function Story({ d }: { d: FlagData }) {
  const stats = useMemo(() => familyStats(d), [d]);
  const s = Object.fromEntries(stats.map((r) => [r.f, r])) as Record<(typeof FAMILIES)[number], FamilyStat>;
  const notes = useMemo(() => notesFor(d, s), [d, s]);

  return (
    <>
      <section className="flc-section">
        <h2>Where each color piles up</h2>
        <p className="flc-text">
          Each map is one color across all {d.N} flags: the deeper the shade, the more flags have that color at that spot. Spots
          where the color is rarer than its average share of all flag area are grayed out, so what stays colored is where that
          color is more common than usual. Pick a color below the map, drag the cutoff, and hover or tap anywhere to see which
          flags are there.
        </p>
        <HeatSection d={d} notes={notes} />
      </section>

      <section className="flc-section">
        <h2>The most distinctive color at each spot</h2>
        <p className="flc-text">
          Red is on so many flags that it is the most common color nearly everywhere. A fairer question is which color is
          unusually common at each spot, compared with its usual share. Mapped as points above that share, the stack of {d.N}{" "}
          flags turns into a flag of its own: a blue canton in the top left, red in the top fly corner, a white band across the
          middle, yellow in the center column above and below it, and green along the bottom.
        </p>
        <DistinctSection d={d} />
        <p className="flc-text">
          Switch to "Times usual" and the rare colors take over: orange and black win wherever even a few flags use them.
        </p>
      </section>

      <section className="flc-section">
        <h2>Sky and land?</h2>
        <p className="flc-text">
          Half right. Green does sink: of the 81 flags with a real patch of green, 29 keep it low on the flag (Hungary, India,
          Kenya) and only 13 high (Iran, Ethiopia, Sierra Leone). Blue doesn't rise: 20 flags keep it high and 15 low, and above
          its average it hugs the edges rather than the top. The rest is stripe habits more than geography: tricolors put white
          or yellow in the middle and end on red at the fly.
        </p>
        <p className="flc-text">
          Next: <Link to="/2026/FlagColorPalettes">every flag's exact palette</Link>, grouped by its set of colors, with a
          guessing game.
        </p>
      </section>

      <Method families />
    </>
  );
}

export default function FlagColorPropensity() {
  const { data, error } = useFlagData();
  return (
    <div className="flc-root">
      <FlagNav here="/2026/FlagColorPropensity" />
      <header className="flc-header">
        <h1>Where the Colors Sit on 195 National Flags</h1>
        <p>
          I saw a poster that plotted every star from every national flag onto one flag, and wondered what the same trick would
          show for color. If you stacked every flag on top of each other, would red pile up somewhere? Would blue float to the
          top like sky, and green sink to the bottom like land?
        </p>
        <p>
          So I took all 195 national flags (the 193 UN members plus Vatican City and Palestine), stretched each one to the same
          3:2 shape, and sorted every pixel into one of seven colors.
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
