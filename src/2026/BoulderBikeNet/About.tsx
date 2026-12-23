import { SPEED_MPH } from "./style";

/** The ⓘ view: what the page is, how to use it, what the terms mean. Kept off the main card. */
export default function About({ notes }: { notes: () => void }) {
  return (
    <div className="bbn-about">
      <p>
        Boulder is consistently ranked among the most bike-friendly cities in the US. How does your ride look today, and how
        would it change if the city built where{" "}
        <a href="https://bikenetkit.org" target="_blank" rel="noopener noreferrer">BikeNetKit</a>, open-source planning tools
        from Copenhagen, suggest?
      </p>
      <h2>Using the map</h2>
      <ul>
        <li>Flip between <b>Today</b> and <b>With BikeNetKit's plan</b> to see the network change.</li>
        <li>Search for two places or tap the map twice to plot a ride, then flip again to see how your ride changes. Drag the pins to adjust it. To send it through a spot, add a stop, drag the route, or long-press the map on a phone.</li>
        <li>Drag the person (bottom right) onto a street to see it in Google Street View.</li>
        <li>Under your ride, <b>Rider preference</b> sets how it's chosen: Fastest, Painted Lanes or Protected Paths.</li>
      </ul>
      <h2>Terms</h2>
      <p className="bbn-small">
        <b>Protected</b> = separated paths and cycle tracks, plus sidewalks and paths OpenStreetMap marks as open to bikes
        (lighter blue), as BikeNetKit defines it. <b>Painted</b> = on-street bike lanes. <b>Busy street</b> =
        arterial with no bike lane. <b>Connected</b> = the share of protected paths that join up into one network, so you can
        ride between any two of them without leaving it. Lanes count
        per direction of travel. The plan treats each recommended link as a protected path; one-way streets stay one-way.
        Ride times assume {SPEED_MPH} mph, plus time lost at stops, signals and turns.
      </p>
      <h2>Privacy</h2>
      <p className="bbn-small">Search and routing run in your browser. Nothing you type or click is sent anywhere.</p>
      <p className="bbn-small">
        Where each tool falls short on Boulder: <button className="bbn-link bbn-small" onClick={notes}>read my notes</button>.
      </p>
    </div>
  );
}
