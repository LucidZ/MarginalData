import { Link } from "react-router-dom";
import { NOT_RECTANGLE, useFlagData, type FlagData } from "./data";
import HeatSection, { type View } from "./HeatSection";
import DistinctSection from "./DistinctSection";
import RedSteps from "./RedSteps";
import Method from "./Method";
import "./App.css";

// One short caption per map, shown under it.
const NOTES: Partial<Record<View, string>> = {
  red: "Red ends tricolors at the fly.",
  orange: "Orange is on so few flags that half the flag clears its average.",
  yellow: "Yellow runs down the center column.",
  green: "Green sinks to the bottom.",
  blue: "Blue frames the edges, not the top.",
  white: "White makes a plus: a band across the middle, a column down the center. (On this map, lighter means more.)",
  black: "Black hugs the hoist and peaks in the center.",
};

function Story({ d }: { d: FlagData }) {
  return (
    <>
      <section className="flc-section">
        <h2>Where each color is over-represented</h2>
        <p className="flc-text">Start with red.</p>
        <RedSteps d={d} />
        <p className="flc-text">
          Every color below opens the way the third map does: shaded only where it beats its own average. Pick a color, or drag
          the slider down to see every spot.
        </p>
        <HeatSection d={d} notes={NOTES} noTop />
      </section>

      <section className="flc-section">
        <h2>The most over-represented color at each spot</h2>
        <p className="flc-text">Do the same for all seven colors, and give each spot to the one furthest above its average.</p>
        <DistinctSection d={d} simple />
      </section>

      <section className="flc-section">
        <p className="flc-text">
          Green does sink, but blue doesn't rise.
        </p>
      </section>

      <Method families />

      <section className="flc-section flc-method">
        <p>
          In exploring the colors of national flags, I iterated through many different ways of visualizing them. You can see a
          lot of that raw and unedited exploration in this <Link to="/2026/FlagScratchPad">scratch pad</Link>.
        </p>
      </section>
    </>
  );
}

export default function FlagColorPropensity() {
  const { data, error } = useFlagData(NOT_RECTANGLE);
  return (
    <div className="flc-root">
      <header className="flc-header">
        <h1>Do colors gravitate to certain parts of a flag?</h1>
        <p>If you streatch 194 national flags to the same 240x160 grid and count the pixels... Does blue appear more often at the top like sky? Does green appear more often near the bottom like land?</p>
      </header>
      {error ? (
        <p className="flc-loading">Could not load the flag data. Reload to try again.</p>
      ) : data ? (
        <Story d={data} />
      ) : (
        <p className="flc-loading">Loading 194 flags…</p>
      )}
    </div>
  );
}
