import { Link } from "react-router-dom";

// The three flag-color pages link to each other from a strip above the title.
const PAGES = [
  ["/2026/FlagColorPropensity", "Where colors sit"],
  ["/2026/FlagColorPalettes", "Every flag's palette"],
  ["/2026/FlagScratchPad", "Scratch pad"],
] as const;

export default function FlagNav({ here }: { here: (typeof PAGES)[number][0] }) {
  return (
    <nav className="flc-nav" aria-label="Flag color pages">
      <span>Flag colors:</span>
      {PAGES.map(([to, text]) =>
        to === here ? (
          <b key={to} aria-current="page">
            {text}
          </b>
        ) : (
          <Link key={to} to={to}>
            {text}
          </Link>
        )
      )}
    </nav>
  );
}
