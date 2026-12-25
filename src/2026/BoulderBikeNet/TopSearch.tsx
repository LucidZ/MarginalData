import { FromTo, type FromToProps } from "./RoutePanel";
import { PIN_COLORS } from "./routeLayers";

interface Props extends FromToProps {
  open: boolean; // the From/To card, else the one-line bar
  show: () => void;
  close: () => void;
  clear: () => void; // drops the whole ride
}

const SearchIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="m15.5 15.5 5 5" />
  </svg>
);

/** Phone only: the search over the top of the map, the way maps apps do it. One line until it's tapped
 *  ("Where are you riding?", then the ride's two ends); tapped, it opens into the desktop card's From/To.
 *  The map stays in view under it, so a tap on the map still sets an end. */
export default function TopSearch({ open, show, close, clear, ...ride }: Props) {
  const { pins, labels, stops } = ride;
  if (open)
    return (
      <div className="bbn-top bbn-top-open">
        <FromTo {...ride} quiet />
        <button className="bbn-link bbn-top-done" onClick={close}>Done</button>
      </div>
    );
  const end = (i: 0 | 1, empty: string) => (
    <span className={`bbn-top-end${pins[i] ? "" : " bbn-muted"}`}>
      <span className="bbn-pin bbn-pin-inline" style={{ background: PIN_COLORS[i] }}>{i ? "B" : "A"}</span>
      {/* The full label ("Near …") is in the open card */}
      <span>{labels[i].replace(/^Near /, "") || empty}</span>
    </span>
  );
  const any = !!(pins[0] || pins[1]);
  return (
    <div className="bbn-top">
      <button className="bbn-top-bar" onClick={show}
        aria-label={any ? `Edit your ride: from ${labels[0] || "not set"} to ${labels[1] || "not set"}` : undefined}>
        {any ? (
          <>
            {end(0, "Where from?")}
            {stops.labels.length > 0 ? <i className="bbn-via" /> : <span className="bbn-muted" aria-hidden="true">→</span>}
            {end(1, "Where to?")}
          </>
        ) : (
          <>
            <SearchIcon />
            <span className="bbn-muted">Where are you riding?</span>
          </>
        )}
      </button>
      {any && <button className="bbn-stop-x" aria-label="Clear the ride" onClick={clear}>✕</button>}
    </div>
  );
}
