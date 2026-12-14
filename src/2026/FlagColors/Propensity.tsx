import { Link } from "react-router-dom";
import { useFlagData, type FlagData } from "./data";
import HeatSection, { type View } from "./HeatSection";
import DistinctSection from "./DistinctSection";
import FlagNav from "./Nav";
import Method from "./Method";
import "./App.css";

// One short caption per map, shown under it.
const NOTES: Partial<Record<View, string>> = {
  red: "Red ends tricolors at the fly.",
  orange: "Orange is on so few flags that half the flag clears its average.",
  yellow: "Yellow runs down the center column.",
  green: "Green sinks to the bottom.",
  blue: "Blue frames the edges, not the top.",
  white: "White makes a plus: a band across the middle, a column down the center.",
  black: "Black hugs the hoist.",
  top: "Red is the most common color nearly everywhere.",
};

function Story({ d }: { d: FlagData }) {
  return (
    <>
      <section className="flc-section">
        <h2>Where each color piles up</h2>
        <p className="flc-text">Darker means more flags have that color there; gray means less than that color's average.</p>
        <HeatSection d={d} notes={NOTES} />
      </section>

      <section className="flc-section">
        <h2>The most distinctive color at each spot</h2>
        <p className="flc-text">Each spot takes the color most above its usual share, and the stack becomes a flag of its own.</p>
        <DistinctSection d={d} simple />
      </section>

      <section className="flc-section">
        <p className="flc-text">
          Green does sink, but blue doesn't rise. Next: <Link to="/2026/FlagColorPalettes">every flag's exact palette</Link>.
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
        <p>Stack every national flag on top of each other. Does blue float to the top like sky, and green sink like land?</p>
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
