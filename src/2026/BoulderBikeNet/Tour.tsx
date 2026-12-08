// The guided tour: credits, then one card per BikeNetKit method with how it decides, then one ride
// with the plan built. App.tsx sets the map for each step (`TOUR` order); this renders the card.
import { useEffect, type ReactNode } from "react";
import type { FixProps, GrowProps, LinkProps, NetworkData, ToolId } from "./types";
import type { RouteResult } from "./routing";
import { toolFeatures } from "./networkLayers";
import { EXAMPLES, offRoad } from "./RoutePanel";
import { fmtLen, fmtMi, toolName } from "./style";

export const TOUR = ["credits", "today", "extend", "fix", "link", "agree", "ride"] as const;
export type TourStep = (typeof TOUR)[number];
export const TOUR_MI = 19; // Grow's build order shown in the tour (the page default)
// Example recommendation each tool card zooms to: [tool, 1-based rank]. Fix #1 Harvard Lane is a 1-mile
// loop whose east end is a 22 m dead-end cycleway stub, which reads as a data quirk; #3 (Valmont at Foothills)
// is a typical short gap. Link #1 is the connection between the two biggest pieces.
export const TOUR_EXAMPLE = {
  extend: ["grow_existing", 1],
  fix: ["fix", 3],
  link: ["link", 1],
} as const satisfies Partial<Record<TourStep, readonly [ToolId, number]>>;
export const TOUR_RIDE = 1; // EXAMPLES index: North Boulder -> CU campus

interface Paper {
  authors: string;
  title: string;
  venue: string;
  doi: string;
  tool: string;
}

const PAPERS: Partial<Record<TourStep, Paper>> = {
  extend: {
    authors: "Szell, Mimar, Perlman, Ghoshal & Sinatra",
    title: "Growing urban bicycle networks",
    venue: "Scientific Reports, 2022",
    doi: "10.1038/s41598-022-10783-y",
    tool: "GrowBikeNet",
  },
  fix: {
    authors: "Vybornova, Cunha, Gühnemann & Szell",
    title: "Automated detection of missing links in bicycle networks",
    venue: "Geographical Analysis, 2023",
    doi: "10.1111/gean.12324",
    tool: "FixBikeNet",
  },
  link: {
    authors: "Natera Orozco, Battiston, Iñiguez & Szell",
    title: "Data-driven strategies for optimal bicycle network growth",
    venue: "Royal Society Open Science, 2020",
    doi: "10.1098/rsos.201130",
    tool: "LinkBikeNet",
  },
};

const ext = { target: "_blank", rel: "noopener noreferrer" } as const;
const pct = (x: number, of: number) => `${Math.round((100 * x) / of)}%`;
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

interface Props {
  step: number;
  go: (i: number) => void;
  skip: () => void;
  finish: () => void;
  data: NetworkData;
  ride: { today: RouteResult | null; plan: RouteResult | null; loading: boolean };
}

export default function Tour({ step, go, skip, finish, data, ride }: Props) {
  const id = TOUR[step];
  const last = step === TOUR.length - 1;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, select, textarea")) return;
      if (e.key === "Escape") skip();
      else if (e.key === "ArrowRight" && !last) go(step + 1);
      else if (e.key === "ArrowLeft" && step > 0) go(step - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, last, go, skip]);

  const feats = (t: "grow_existing" | "fix" | "link" | "agree") => toolFeatures(data, "bike", t);
  let title = "";
  let ask = "";
  let body: ReactNode = null;
  switch (id) {
    case "credits":
      title = "Built on BikeNetKit";
      body = (
        <>
          <p>
            The ideas on this map come from <a href="https://bikenetkit.org" {...ext}>BikeNetKit</a>, a collection of free and open-source
            bike-network planning tools from the IT University of Copenhagen.
          </p>
          <p>
            I created this page to explore the tools' recommendations on my home city of Boulder, Colorado. 
          </p>
        </>
      );
      break;
    case "today":
      title = "Boulder today";
      body = (
        <>
          <p>
            The blue lines are Boulder's protected bike network: {fmtMi(data.protected_m.bike)} mi of off-street paths and
            separated tracks, as mapped in OpenStreetMap. That's the backbone that makes Boulder one of the best US cities to
            ride in.
          </p>
          <p className="bbn-muted bbn-small">
            Painted lanes and quiet streets help too, but the BikeNetKit tools only count protected paths.
          </p>
          <p>Each tool takes a slightly different approach to answer the same question: where should protected bike infrastructure be built?</p>
        </>
      );
      break;
    case "extend": {
      const p = feats("grow_existing")[TOUR_EXAMPLE.extend[1] - 1] as GrowProps | undefined;
      title = "Tool 1: GrowBikeNet";
      ask = "Which new paths would the most trips across town use?";
      body = (
        <>
          <p>
            It lays a grid of points over the city (the dots) and links each point to its neighbors (gray lines). Trips
            between the points use some links more than others, and the busiest links get built first, in green.
          </p>
          {p && (
            <p>
              {/* Written for link #1: its data name (Apache Road / Apache Court) is side streets it touches */}
              <b>For example:</b> the first link it would build is {fmtLen(p.length)} of new protected path along US-36.
            </p>
          )}
          <p className="bbn-muted bbn-small">
            Zoom out to see the first {TOUR_MI} mi of its build order, or{" "}
            <button className="bbn-link bbn-small" onClick={() => go(step)}>replay the animation</button>.
          </p>
          <details className="bbn-tour-how">
            <summary>How it works</summary>
            <p>
              The grid points are about a mile apart, with extra points every half mile along today's paths. GrowBikeNet joins
              neighboring points into a mesh of triangles and finds the shortest trip between every pair of points. Each link
              scores by how many of those trips use it. It's then routed on real streets, using existing paths where it can,
              and built in score order. Links that would add no new path, because they run on today's paths or on links
              built before them, drop out. Those are the gray lines that fade when building starts.
            </p>
          </details>
          <details className="bbn-tour-how">
            <summary>How to improve it</summary>
            <p>
              Every grid point counts the same, whether it lands downtown or on a cul-de-sac by open space. So a trip between
              two quiet corners of town weighs as much as a trip to CU. Placing the points where people actually go, like
              campus, Pearl Street, schools, bus hubs and grocery stores, would aim the network at real trips.
            </p>
            <p>
              GrowBikeNet can already take points like these: schools, parks or rail stations from OpenStreetMap, or your own
              list. This page doesn't try that yet.
            </p>
          </details>
        </>
      );
      break;
    }
    case "fix": {
      const g = feats("fix")[TOUR_EXAMPLE.fix[1] - 1] as FixProps | undefined;
      title = "Tool 2: FixBikeNet";
      ask = "Which gaps should we close first?";
      body = (
        <>
          {g && (
            <p>
              <b>For example:</b> {toolName(g)}, a {fmtLen(g.length)} gap between two protected paths, is number{" "}
              {TOUR_EXAMPLE.fix[1]} on its list.
            </p>
          )}
          <p className="bbn-muted bbn-small">Zoom out to see the rest of its gaps.</p>
          <details className="bbn-tour-how">
            <summary>How it works</summary>
            <p>
              FixBikeNet looks for spots where protected paths come within half a mile of each other but the street between
              them isn't protected yet. To rank those gaps, it simulates short rides, up to about 1.5 miles from 300 random
              starting spots, where an unprotected street counts as 1.5× its length. The gaps with the most of that riding
              through them come first.
            </p>
          </details>
        </>
      );
      break;
    }
    case "link": {
      const f = feats("link") as LinkProps[];
      const p = f[TOUR_EXAMPLE.link[1] - 1];
      const k = f.findIndex((q) => q.share_after >= 80);
      const km = f.slice(0, k + 1).reduce((m, q) => m + q.link_length, 0);
      title = "Tool 3: LinkBikeNet";
      ask = "How do we join up the pieces?";
      body = (
        <>
          <p>
            Boulder's protected paths come in many pieces, from long greenways like the Boulder Creek Path to short connectors.
            Joining them would make the whole network more useful.
          </p>
          {p && (
            <p>
              <b>For example:</b> its first connection, {toolName(p)} ({fmtLen(p.link_length)}), joins the two biggest pieces.
              After it, {Math.round(p.share_after)}% of the paths form one network.
            </p>
          )}
          {k >= 0 && (
            <p className="bbn-muted bbn-small">
              Zoom out to see the rest: {k + 1} connections ({fmtMi(km)} mi) get it to 80%.
            </p>
          )}
          <details className="bbn-tour-how">
            <summary>How it works</summary>
            <p>
              LinkBikeNet takes the biggest piece and the second-biggest and adds the shortest street connection between them.
              Then it repeats, joining the next-biggest piece each time, until everything connects.
            </p>
          </details>
        </>
      );
      break;
    }
    case "agree": {
      const f = feats("agree") as { n: number; length: number; streets: string }[];
      const all = f.filter((p) => p.n >= 3), two = f.length - all.length;
      const names = all.map((p) => p.streets).filter((s) => s !== "unnamed path");
      title = "Where the methods agree";
      body = (
        <>
          <p>
            Three tools, three different questions. Where they land on the same street, that's a strong candidate.
          </p>
          <p>
            All three pick {all.length} stretches ({fmtMi(all.reduce((m, p) => m + p.length, 0))} mi, dark green), including{" "}
            {list(names.slice(0, 4))}. Two of the three agree on {two} more.
          </p>
          <p className="bbn-muted bbn-small">This overlay is ours, not part of BikeNetKit.</p>
        </>
      );
      break;
    }
    case "ride": {
      const x = EXAMPLES[TOUR_RIDE];
      const { today: T, plan: R } = ride;
      title = "What it means for a ride";
      body = (
        <>
          <p>
            {x.a} to {x.b}, on the Balanced route style. The dashed black line is today's route; the solid one is the route with
            Grow's first {TOUR_MI} mi built, new path in green.
          </p>
          {T && R ? (
            <div className="bbn-delta">
              Off the road: {pct(offRoad(T), T.m)} today → <b>{pct(offRoad(R), R.m)}</b> with the plan
            </div>
          ) : (
            <div className="bbn-empty">{ride.loading ? "Loading Boulder's street network…" : "Couldn't route this ride."}</div>
          )}
          <p>Now try your own ride: pick any two places in Boulder, a route style, and any of the methods.</p>
        </>
      );
      break;
    }
  }
  const paper = PAPERS[id];

  return (
    <section className="bbn-tour" aria-label="Tour">
      <div className="bbn-tour-head">
        <span className="bbn-muted bbn-small">
          {step + 1} of {TOUR.length}
        </span>
        <button className="bbn-link bbn-small" onClick={skip}>Skip tour</button>
      </div>
      <h2>{title}</h2>
      {ask && <p className="bbn-tour-ask">{ask}</p>}
      {body}
      {paper && (
        <p className="bbn-muted bbn-small bbn-tour-cite">
          {paper.tool}, based on {paper.authors},{" "}
          <a href={`https://doi.org/${paper.doi}`} {...ext}>{paper.title}</a>, {paper.venue}.
        </p>
      )}
      {/* Stuck to the bottom of the panel, so Next stays in reach on a half-open phone sheet */}
      <div className="bbn-tour-nav">
        <button className="bbn-btn" onClick={() => go(step - 1)} disabled={step === 0}>Back</button>
        <div className="bbn-tour-dots" aria-hidden>
          {TOUR.map((s, i) => <i key={s} className={i === step ? "on" : ""} />)}
        </div>
        {last ? (
          <button className="bbn-btn bbn-btn-go" onClick={finish}>Plot your own route</button>
        ) : (
          <button className="bbn-btn bbn-btn-go" onClick={() => go(step + 1)}>Next</button>
        )}
      </div>
    </section>
  );
}
