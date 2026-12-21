import { useMemo } from "react";
import { Link } from "react-router-dom";
import { SWATCH, familyStats, pct, useFlagData, type FlagData } from "./data";
import HeatSection from "./HeatSection";
import DistinctSection from "./DistinctSection";
import CentroidSection from "./CentroidSection";
import AccentSection from "./AccentSection";
import PaletteSection from "./PaletteSection";
import HistorySection from "./HistorySection";
import CommitteeSection from "./CommitteeSection";
import GraySection from "./GraySection";
import TwoWordSection from "./TwoWordSection";
import GrayScatter from "./GrayScatter";
import "./App.css";

// Every flag-color experiment on one page, with one line on the idea behind
// each. The cleaned-up versions live on the Propensity and Palettes pages.

function Idea({ children }: { children: React.ReactNode }) {
  return <p className="flc-text flc-idea">{children}</p>;
}

function Pad({ d }: { d: FlagData }) {
  const stats = useMemo(() => familyStats(d), [d]);

  return (
    <>
      <section className="flc-section">
        <h2>Heatmaps, one per color</h2>
        <Idea>Stack all {d.N} flags and count, at every pixel, how many have each color there; the slider hides spots below a cutoff (default: the color's average).</Idea>
        <HeatSection d={d} />
      </section>

      <section className="flc-section">
        <h2>Most distinctive color</h2>
        <Idea>Red wins "most common" almost everywhere, so instead color each spot by whichever color is furthest above its usual share.</Idea>
        <DistinctSection d={d} />
      </section>

      <section className="flc-section">
        <h2>Centroid dots</h2>
        <Idea>Boil each flag down to one dot per color, at the average position of that color's pixels.</Idea>
        <CentroidSection d={d} />
      </section>

      <section className="flc-section">
        <h2>Accents only</h2>
        <Idea>Keep only each flag's smallest color (or every color under a share) and paste them all onto one flag, like the star poster that started this.</Idea>
        <AccentSection d={d} />
      </section>

      <section className="flc-section">
        <h2>One flag, every shade</h2>
        <Idea>Read the exact colors out of one flag's artwork instead of sorting them into seven families.</Idea>
        <PaletteSection d={d} />
      </section>

      <section className="flc-section">
        <h2>San Marino, through time</h2>
        <Idea>The same exact-palette read on five drawings of San Marino's flag, 1465 to 2011.</Idea>
        <HistorySection />
      </section>

      <section className="flc-section">
        <h2>Flag by committee</h2>
        <Idea>Every color gets its fair share of area and every flag votes per pixel; place the colors so the most votes land on their own color.</Idea>
        <CommitteeSection d={d} />
      </section>

      <section className="flc-section">
        <h2>Every flag in grayscale, averaged</h2>
        <Idea>Desaturate all {d.N} flags (in their real colors, not the seven families) and average them into one gray flag.</Idea>
        <GraySection d={d} />
      </section>

      <section className="flc-section">
        <h2>Grayscale: how dark vs. how much contrast</h2>
        <Idea>Turn each flag gray and plot it: across, how much of it is darker than middle gray; up, how much contrast it has.</Idea>
        <GrayScatter d={d} />
      </section>

      <section className="flc-section">
        <h2>Only two color words</h2>
        <Idea>
          In Berlin and Kay's Stage I, a language has just two color words: one for dark and cool (black, blue, green), one
          for light and warm (white, red, yellow, orange). Redraw every flag in those two and see which ones vanish or merge.
        </Idea>
        <TwoWordSection d={d} />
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
    </>
  );
}

export default function FlagScratchPad() {
  const { data, error } = useFlagData();
  return (
    <div className="flc-root">
      <header className="flc-header">
        <h1>Flag Colors: Scratch Pad</h1>
        <p>
          In exploring the colors of national flags, I iterated through many different ways of visualizing them. This page is
          that raw and unedited exploration; the finished piece is{" "}
          <Link to="/2026/FlagColorPropensity">Do colors gravitate to certain parts of a flag?</Link>
        </p>
        <p>
          Every experiment from stacking the colors of all 195 national flags, unpolished. Each flag is stretched to 3:2 and
          every pixel is sorted into one of seven colors.
        </p>
      </header>
      {error ? (
        <p className="flc-loading">Could not load the flag data. Reload to try again.</p>
      ) : data ? (
        <Pad d={data} />
      ) : (
        <p className="flc-loading">Loading 195 flags…</p>
      )}
    </div>
  );
}
