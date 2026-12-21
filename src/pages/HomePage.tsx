import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ROUTES, type RouteEntry } from "../routes";
import "./HomePage.css";

const GROUP_ORDER = [
  "Government & Politics",
  "Environment",
  "Personal Finance",
  "Soccer Analytics",
  "Decision-Making",
  "Everyday Comparisons",
  "Explorers & Simulators",
];

// Reverse-chron is close to quality order for this site (see
// project_public_launch_plan.md §2) — newest first, oldest last.
const FEED: RouteEntry[] = [...ROUTES].sort((a, b) =>
  b.date.localeCompare(a.date)
);

function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export default function Home() {
  const [activeGroup, setActiveGroup] = useState<string | null>(null);

  const visible = useMemo(
    () =>
      activeGroup ? FEED.filter((route) => route.group === activeGroup) : FEED,
    [activeGroup]
  );

  return (
    <div className="blog-layout">
      <h1>Marginal Data</h1>

      <nav className="home-filters" aria-label="Filter by topic">
        <button
          type="button"
          className={activeGroup === null ? "home-filter is-active" : "home-filter"}
          onClick={() => setActiveGroup(null)}
        >
          All
        </button>
        {GROUP_ORDER.map((group) => (
          <button
            key={group}
            type="button"
            className={
              activeGroup === group ? "home-filter is-active" : "home-filter"
            }
            onClick={() => setActiveGroup(group)}
          >
            {group}
          </button>
        ))}
      </nav>

      <ul className="home-feed">
        {visible.map((route) => (
          <FeedCard key={route.path} route={route} />
        ))}
      </ul>
    </div>
  );
}

// Cards with a `video` play it on hover (desktop only; phones keep the
// still). The video starts on the same frame as the still and fades in over
// it, so the only visible change is the title band lifting away.
function FeedCard({ route }: { route: RouteEntry }) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const play = () => {
    const v = video.current;
    if (!v || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    v.play().catch(() => {});
  };
  const stop = () => {
    const v = video.current;
    if (!v) return;
    v.pause();
    v.currentTime = 0;
    setPlaying(false);
  };

  return (
    <li
      className="home-card"
      onMouseEnter={route.video ? play : undefined}
      onMouseLeave={route.video ? stop : undefined}
    >
      <Link to={route.path} className="home-card-thumb-link">
        {route.image ? (
          <img className="home-card-thumb" src={route.image} alt="" loading="lazy" />
        ) : (
          <span className="home-card-thumb home-card-thumb-placeholder" aria-hidden="true">
            {route.title.charAt(0)}
          </span>
        )}
        {route.video && (
          <video
            ref={video}
            className={playing ? "home-card-thumb home-card-video is-playing" : "home-card-thumb home-card-video"}
            src={route.video}
            muted
            loop
            playsInline
            preload="none"
            aria-hidden="true"
            onPlaying={() => setPlaying(true)}
          />
        )}
      </Link>
      <div className="home-card-body">
        <div className="home-card-meta">
          <time dateTime={route.date}>{formatDate(route.date)}</time>
          <span className="home-card-group">{route.group}</span>
        </div>
        <h2 className="home-card-title">
          <Link to={route.path}>{route.title.split(" — ")[0]}</Link>
        </h2>
        <p className="home-card-note">{route.note}</p>
      </div>
    </li>
  );
}
