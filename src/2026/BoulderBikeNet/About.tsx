import { SPEED_MPH } from "./style";

/** The ⓘ view: only what the page can't show where it's needed. Classes explain themselves (Term), and each
 *  method's workings and limits are in the network pane. */
export default function About() {
  return (
    <div className="bbn-about">
      <p>
        How would your ride change if Boulder built the paths suggested by{" "}
        <a href="https://bikenetkit.org" target="_blank" rel="noopener noreferrer">BikeNetKit</a>, open-source planning tools
        from Copenhagen?
      </p>
      <h2>On the map</h2>
      <p>To send your ride another way, drag its line, or long-press the map on a phone.</p>
      <p>Drag the person at the bottom right onto a street to see it in Street View.</p>
      <h2>The numbers</h2>
      <p><b>Connected</b> is the share of protected paths that join into one network. Painted lanes don't count.</p>
      <p><b>Riding time</b> assumes {SPEED_MPH} mph, plus time lost at stops, signals and turns.</p>
      <p className="bbn-muted bbn-small">Your searches and routes stay in your browser.</p>
    </div>
  );
}
