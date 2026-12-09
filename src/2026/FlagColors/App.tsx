import { useMemo } from "react";
import { FAMILIES, H, SWATCH, W, pct, where, useFlagData, type FlagData } from "./data";
import HeatSection from "./HeatSection";
import DistinctSection from "./DistinctSection";
import CentroidSection from "./CentroidSection";
import AccentSection from "./AccentSection";
import PaletteSection from "./PaletteSection";
import HistorySection from "./HistorySection";
import CommitteeSection from "./CommitteeSection";
import "./App.css";

const SRC = "https://github.com/LucidZ/MarginalData/blob/main/scripts";

function familyStats(d: FlagData) {
  return FAMILIES.map((f, j) => {
    const c = d.counts[j];
    let tot = 0;
    let topHalf = 0;
    let hoist = 0;
    let peak = 0;
    let peakAt = 0;
    for (let p = 0; p < W * H; p++) {
      const v = c[p];
      tot += v;
      if (p < (W * H) / 2) topHalf += v;
      if (p % W < W / 2) hoist += v;
      if (v > peak) {
        peak = v;
        peakAt = p;
      }
    }
    return {
      f,
      area: tot / (d.N * W * H),
      flags: d.flags.filter((r) => r.share[j] > 0.01).length,
      top: topHalf / tot,
      hoist: hoist / tot,
      peak: peak / d.N,
      peakWhere: where(((peakAt % W) + 0.5) / W, (Math.floor(peakAt / W) + 0.5) / H),
    };
  });
}

function Story({ d }: { d: FlagData }) {
  const stats = useMemo(() => familyStats(d), [d]);
  const s = Object.fromEntries(stats.map((r) => [r.f, r])) as Record<(typeof FAMILIES)[number], (typeof stats)[number]>;
  const median = useMemo(() => {
    const n = d.flags.map((r) => r.palette.length).sort((a, b) => a - b);
    return n[Math.floor(n.length / 2)];
  }, [d]);

  return (
    <>
      <section className="flc-section">
        <h2>Where each color piles up</h2>
        <p className="flc-text">
          Each map shows one color across all {d.N} flags. The deeper the shade, the more flags have that color at that spot.
          The slider grays out spots below a cutoff. It starts at the color's average share of all flag area, so what stays
          colored is where that color is more common than usual. Hover or tap anywhere to see which flags they are.
        </p>
        <HeatSection d={d} />
        <div className="flc-finds">
          <p>
            <i style={{ background: SWATCH.red }} />
            <b>Red is everywhere</b>: {pct(s.red.area)} of all flag area, on {s.red.flags} of {d.N} flags. Above its average it
            fills the fly third, where tricolors like Italy, Mexico, Belgium, Senegal and Mali end in red, and runs along the top
            and bottom edges. The Union Jack's red crosses show in the top-left corner. The middle of the hoist side stays gray.
          </p>
          <p>
            <i style={{ background: SWATCH.orange }} />
            <b>Orange needs three flags</b> to beat its average of {pct(s.orange.area, 1)}, so about half the flag clears it: the
            top stripe of India and Niger, the side stripes of Côte d'Ivoire and Ireland, Bhutan's diagonal. Drag the cutoff up
            and most of it drops away.
          </p>
          <p>
            <i style={{ background: SWATCH.yellow }} />
            <b>Yellow is the center column</b>, top to bottom: the middle stripe of Belgium, Chad, Romania, Senegal, Mali and
            Andorra, plus emblems sitting in the center. It barely reaches an edge.
          </p>
          <p>
            <i style={{ background: SWATCH.green }} />
            <b>Green sinks</b>: {pct(1 - s.green.top)} of it sits in the bottom half, and above its average it fills the bottom
            band edge to edge. Its one spot higher up is the hoist, the first stripe of Italy, Mexico, Ireland and Algeria. That
            fits "green is land", but stripe order is the likelier reason.
          </p>
          <p>
            <i style={{ background: SWATCH.blue }} />
            <b>Blue frames the flag</b>: it clears its average along the hoist and the top and bottom edges, and almost nowhere
            in the middle. It shows no sky either: it splits {pct(s.blue.top)} / {pct(1 - s.blue.top)} top to bottom, and its
            bottom edge is as blue as its top.
          </p>
          <p>
            <i style={{ background: SWATCH.white }} />
            <b>White is the middle stripe</b>: the whole band across the middle (Austria, India, Egypt, Iraq), plus a shorter
            column down the center (Peru, Canada, France). Together they make a plus.
          </p>
          <p>
            <i style={{ background: SWATCH.black }} />
            <b>Black hugs the hoist</b>: the first stripe of Afghanistan and Belgium, the wedges of the Bahamas, Kuwait and South
            Africa, and stripes that run to the edge (Estonia, Libya, Uganda). There is a smudge in the center too, partly the
            outlines of coats of arms. The pan-Arab band along the bottom (Egypt, Iraq, Syria, Yemen) is only 9 flags deep, short
            of black's average; drag the cutoff down to see it.
          </p>
        </div>
      </section>

      <section className="flc-section">
        <h2>The most distinctive color at each spot</h2>
        <p className="flc-text">
          Red is on so many flags that it is the most common color nearly everywhere. A fairer question is which color is
          unusually common at each spot, compared with its share of all flag area. Mapped as points above that usual share,
          the stack of 195 flags turns into a flag of its own: a blue canton in the top left, red in the top fly corner, a white
          band across the middle, yellow in the center column above and below it, and green along the bottom. Switch to "Times usual" and the rare
          colors take over: orange and black win wherever even a few flags use them.
        </p>
        <DistinctSection d={d} />
      </section>

      <section className="flc-section">
        <h2>Each flag's color, as one dot</h2>
        <p className="flc-text">
          Here every flag is boiled down to one point per color: the average position of all its red, say. A flag with red on
          the fly lands right of center. A flag with red top and bottom (Austria) or on both sides (Canada) lands dead center.
          So red's dots form a cross: flags with horizontal stripes line up on the vertical line, flags with vertical stripes on
          the horizontal one.
        </p>
        <CentroidSection d={d} />
      </section>

      <section className="flc-section">
        <h2>Accents only</h2>
        <p className="flc-text">
          Most flags have one or two big fields and a small accent: a star, a crest, a thin stripe. Keep only each flag's
          smallest color, paste them all onto one flag in their real artwork, and you get something close to the star poster
          that started this: emblems piled up in the center, stars and stripes scattered around them. Switch to "Every color
          under…" to keep every color below a share you pick.
        </p>
        <AccentSection d={d} />
      </section>

      <section className="flc-section">
        <h2>One flag, every shade</h2>
        <p className="flc-text">
          The seven color families hide a lot. Read the exact colors out of the flag artwork and most flags really are simple
          (the median flag uses {median}), but flags with coats of arms use a dozen or more, and Ecuador uses 41. Eight of the
          nine flags with the most colors are in the Americas, most of them former Spanish colonies, whose arms carry painted
          landscapes, eagles and shields in browns, golds and blues. The ninth is San Marino.
        </p>
        <PaletteSection d={d} />
      </section>

      <section className="flc-section">
        <h2>San Marino, through time</h2>
        <p className="flc-text">
          San Marino's flag looks newer than most, and in a way it is. White over blue goes back to at least 1829 and the arms
          to 1862 or earlier, but nothing said how to draw the arms until a 2011 law, which came with a new drawing of its own.
          Its 13 colors are mostly light-to-dark steps: three golds, three greens, three blues. The older drawing also doubles up
          some colors, but as near-twins (two yellows you can barely tell apart), and it has red.
        </p>
        <p className="flc-text">
          These are drawings from Wikimedia Commons, not photos of real old flags, and the 1465 ones are guesses from a written
          order.
        </p>
        <HistorySection />
      </section>

      <section className="flc-section">
        <h2>A flag by committee</h2>
        <p className="flc-text">
          Last, what if all {d.N} flags had to agree on one? The committee works under two rules. Every color gets its fair
          share: red covers {pct(s.red.area)} of all flag area, so it gets {pct(s.red.area)} of the committee flag, and orange
          gets its {pct(s.orange.area, 1)}. And every flag votes, spot by spot, for the color it has there. The committee then
          places the colors so that as many votes as possible land on their own color.
        </p>
        <p className="flc-text">
          Counted pixel by pixel, the votes give a smear ("Pixel vote"). So the committee zones: a vote for a spot counts a little
          for the spots around it, and each color gets a bonus for sitting next to more of itself. That pulls every color into
          one place, except yellow, which ends up in two: a blue canton, a red fly, a white band across the middle with yellow
          above and below it, black and a patch of orange near the hoist, and green along the bottom. Zoning costs almost
          nothing, since the average flag matches about as much of the zoned flag as of the smear. "Stripes only" tries every
          order of the seven colors, across and down, and keeps the one that matches the most flag pixels.
        </p>
        <p className="flc-text">
          No one is very happy. The average flag matches about a quarter of the committee flag. A real flag does better: Tunisia's
          red field and white disc match 30% of the average flag, the best of any real flag, because the fair-share rule
          forces the committee to spend area on colors most flags don't use.
        </p>
        <CommitteeSection d={d} />
      </section>

      <section className="flc-section">
        <h2>Each color at a glance</h2>
        <div className="flc-scroll">
          <table className="flc-table">
            <thead>
              <tr>
                <th>Color</th>
                <th className="n">Share of all flag area</th>
                <th className="n">Flags using it</th>
                <th className="n">In top half</th>
                <th className="n">On hoist half</th>
                <th>Peak</th>
              </tr>
            </thead>
            <tbody>
              {stats.map((r) => (
                <tr key={r.f}>
                  <td>
                    <i style={{ background: SWATCH[r.f] }} />
                    {r.f}
                  </td>
                  <td className="n">{pct(r.area, 1)}</td>
                  <td className="n">{r.flags}</td>
                  <td className="n">{pct(r.top)}</td>
                  <td className="n">{pct(r.hoist)}</td>
                  <td>
                    {pct(r.peak)} of flags, {r.peakWhere.toLowerCase()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="flc-small">
          "Flags using it" counts a flag if the color covers more than 1% of it. The half columns are the share of that color's
          pixels on that side, so 50% means no lean.
        </p>
      </section>

      <section className="flc-section flc-method">
        <h2>How this was made</h2>
        <p>
          Flag artwork is the public-domain SVG set from{" "}
          <a href="https://flagcdn.com" target="_blank" rel="noreferrer">
            flagcdn.com
          </a>
          , rendered in a browser. Every flag is stretched to 3:2 at 240 × 160 pixels, so square flags (Switzerland, Vatican
          City) get distorted, and Nepal's empty corners count as no color.
        </p>
        <p>
          Each pixel goes to the nearest of seven color families, measured in CIELAB. Maroon counts as red, sky blue and navy
          as one blue, gold as yellow. Each flag counts once, so Tuvalu weighs as much as China.
        </p>
        <p>
          Exact palettes come from a separate 1,500-pixel render. Edge pixels where two colors blend are snapped back to the
          nearest color the flag's file actually declares (plus any undeclared color that fills a solid area, as translucent
          overlays and gradients do). Shades too close to tell apart (CIELAB distance under 4) are merged and specks under
          0.005% of the flag are dropped, so a flag drawn with gradients gets an approximate count.
        </p>
        <p>
          Code:{" "}
          <a href={`${SRC}/render-flag-colors.mjs`} target="_blank" rel="noreferrer">
            render
          </a>
          ,{" "}
          <a href={`${SRC}/generate_flag_colors_data.py`} target="_blank" rel="noreferrer">
            analysis
          </a>
          .
        </p>
      </section>
    </>
  );
}

export default function FlagColors() {
  const { data, error } = useFlagData();
  return (
    <div className="flc-root">
      <header className="flc-header">
        <h1>Where the Colors Sit on 195 National Flags</h1>
        <p>
          I saw a poster that plotted every star from every national flag onto one flag, and wondered what the same trick would
          show for color. If you stacked every flag on top of each other, would red pile up somewhere? Would blue float to the
          top like sky, and green sink to the bottom like land?
        </p>
        <p>
          So I took all 195 national flags (the 193 UN members plus Vatican City and Palestine), stretched each one to the same
          3:2 shape, and sorted every pixel into one of seven colors. The colors aren't random, but they follow design habits
          more than geography.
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
