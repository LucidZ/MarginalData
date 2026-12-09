// The guided tour (`TOUR`): Boulder today, GrowBikeNet's build order, then one ride with it built. The other
// methods aren't in it: each has a one-card explainer (`EXPLAIN`) opened from the network panel. App.tsx sets the
// map for each step; this renders the card.
import { Fragment, useEffect, type ReactNode } from "react";
import type { FixProps, GrowProps, LinkProps, NetworkData, ToolId } from "./types";
import type { RouteResult } from "./routing";
import { toolFeatures } from "./networkLayers";
import { EXAMPLES, offRoad } from "./RoutePanel";
import { TOOLS, fmtLen, fmtMi, toolName } from "./style";

export type TourStep = "today" | "extend" | "fix" | "link" | "agree" | "ride";
export const TOUR: readonly TourStep[] = ["today", "extend", "ride"];
// "Show me how it works" for a method: its card on its own
export const EXPLAIN: Partial<Record<ToolId, TourStep>> = { grow_existing: "extend", fix: "fix", link: "link", agree: "agree" };
export const TOUR_MI = 19; // Grow's build order shown in the tour (the page default)
// Example recommendation each tool card zooms to: [tool, 1-based rank]. Fix #1 Harvard Lane is a 1-mile
// loop whose east end is a 22 m dead-end cycleway stub, which reads as a data quirk; #3 (Valmont at Foothills)
// is a typical short gap; the card calls #1 out as a quirk instead. Link #1 is the connection between the two
// biggest pieces.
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
  steps: readonly TourStep[]; // the whole tour, or one method's explainer
  step: number;
  go: (i: number) => void;
  show: (tool: ToolId, rank: number) => void; // zoom to one recommendation
  n: number | null; // Fix/Link animation: recommendations drawn so far (null = all)
  skip: () => void;
  finish: () => void;
  data: NetworkData;
  ride: { today: RouteResult | null; plan: RouteResult | null; loading: boolean };
}

export default function Tour({ steps, step, go, show, n, skip, finish, data, ride }: Props) {
  const id = steps[step];
  const single = steps.length === 1;
  const last = step === steps.length - 1;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, select, textarea")) return;
      if (e.key === "Escape") skip();
      else if (single) return;
      else if (e.key === "ArrowRight" && !last) go(step + 1);
      else if (e.key === "ArrowLeft" && step > 0) go(step - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, single, last, go, skip]);

  const feats = (t: "grow_existing" | "fix" | "link" | "agree") => toolFeatures(data, "bike", t);
  let title = "";
  let ask = "";
  let body: ReactNode = null;
  switch (id) {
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
            Painted lanes and quiet streets help too, but the planning tool only counts protected paths.
          </p>
          <p>
            So where should Boulder build next? I asked GrowBikeNet, one of the free, open-source planning tools in{" "}
            <a href="https://bikenetkit.org" {...ext}>BikeNetKit</a>, from the IT University of Copenhagen.
          </p>
        </>
      );
      break;
    case "extend": {
      const p = feats("grow_existing")[TOUR_EXAMPLE.extend[1] - 1] as GrowProps | undefined;
      title = "Where to build next";
      ask = "Which new paths would the most trips across town use?";
      body = (
        <>
          <p>
            GrowBikeNet lays a grid of points over the city (the dots) and links each point to its neighbors (gray lines). Trips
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
      const f = feats("fix") as FixProps[];
      const g = f[TOUR_EXAMPLE.fix[1] - 1];
      title = TOOLS.fix.label;
      ask = "Which gaps between paths would the most short rides use?";
      body = (
        <>
          <p>
            FixBikeNet marks every spot where a protected path meets a street (the dots), then follows the street between any two
            dots less than half a mile apart. Where none of that street is protected, it's a gap: {data.fix_stages.n.toLocaleString()} of
            them, in gray. Simulated short rides use some gaps more than others, and the {f.length} busiest are its picks, in green.
          </p>
          {g && (
            <p>
              <b>For example:</b> {toolName(g)}, a {fmtLen(g.length)} gap between two protected paths, is number{" "}
              {TOUR_EXAMPLE.fix[1]} on its list.
            </p>
          )}
          {/* Written for gap #1 (Harvard Lane, 1594 m; its ends are 185 m apart, 223 m by the crosswalks at
              Broadway & Table Mesa; the far end is a 22 m piece). See the spec, "Guided tour". */}
          {f[0]?.name === "Harvard Lane" && (
            <p>
              <b>Its #1 is a quirk.</b> Harvard Lane is a mile-long detour, mostly on neighborhood streets, to reach a
              70 ft scrap of path that's about 700 ft away by crosswalk, across the Broadway and Table Mesa intersection.{" "}
              <button className="bbn-link" onClick={() => show("fix", 1)}>Show it</button>
            </p>
          )}
          <p className="bbn-muted bbn-small">
            Zoom out to see the rest of its gaps, or{" "}
            <button className="bbn-link bbn-small" onClick={() => go(step)}>replay the animation</button>.
          </p>
          <details className="bbn-tour-how">
            <summary>How it works</summary>
            <p>
              A dot is a spot where a protected path meets a street. For every two dots less than half a mile apart in a
              straight line, FixBikeNet takes the shortest street route between them. If none of it is protected and it's at
              least 65 ft long, that's a gap. To rank the gaps, it simulates short rides, up to about 1.5 miles from 300
              random starting spots, where an unprotected street counts as 1.5× its length. A gap scores by how much of that
              riding runs along it, on average. Overlapping gaps are merged so the list doesn't repeat a street, and the top{" "}
              {f.length} are kept.
            </p>
          </details>
          <details className="bbn-tour-how">
            <summary>How to improve it</summary>
            <p>
              FixBikeNet only sees protected paths and streets cars can drive. The crosswalks at Broadway and Table Mesa are
              mapped as sidewalks, so to the tool the path stops at the curb, and the shortest way to the other side is a
              mile around. Counting crosswalks that join two paths as part of the path, or flagging gaps far longer than the
              straight line between their ends (Harvard Lane's is 8 times longer), would catch it.
            </p>
            <p>
              Like GrowBikeNet's grid, the simulated rides start anywhere, a busy corner or a quiet cul-de-sac. Starting
              them where people actually go would rank the gaps by real trips. FixBikeNet can also rank gaps by crash
              reports, one of the Advanced options on this page.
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
      const base = data.link_base;
      const shown = n ?? f.length; // connections drawn so far
      const share = shown === 0 ? base.share : (f[shown - 1]?.share_after ?? base.share);
      title = TOOLS.link.label;
      ask = "What's the shortest way to join Boulder's paths into one network?";
      body = (
        <>
          <p>
            Boulder's protected paths come in {base.pieces} separate pieces. The biggest (dark blue) holds {Math.round(base.share)}% of
            the path; the rest are pale blue. LinkBikeNet joins the biggest piece to the next-biggest by the shortest street
            connection (green), then repeats until every piece is joined.
          </p>
          <div className="bbn-delta" aria-live="off">
            In one network: {Math.round(base.share)}% today → <b>{Math.round(share)}%</b>
            {shown > 0 && ` after ${shown} connection${shown > 1 ? "s" : ""}`}
          </div>
          {p && (
            <p>
              <b>For example:</b> its first connection, {toolName(p)} ({fmtLen(p.link_length)}), joins the two biggest pieces.
              After it, {Math.round(p.share_after)}% of the paths form one network.
            </p>
          )}
          <p className="bbn-muted bbn-small">
            {k >= 0 && `Zoom out to see the rest: ${k + 1} connections (${fmtMi(km)} mi) get it to 80%. `}
            <button className="bbn-link bbn-small" onClick={() => go(step)}>Replay the animation</button>.
          </p>
          <details className="bbn-tour-how">
            <summary>How it works</summary>
            <p>
              LinkBikeNet sorts the pieces by total length. It finds the closest points between the biggest piece and the
              second-biggest and adds the shortest street route between them, on any street, busy or quiet. Pieces that
              route crosses join too. Then it repeats with the new biggest piece and the next one in line.
            </p>
          </details>
          <details className="bbn-tour-how">
            <summary>How to improve it</summary>
            <p>
              Pieces join in order of size, and a connection's only cost is its length. So the first one runs{" "}
              {p ? fmtLen(p.link_length) : "a long way"} to reach the second-biggest piece, whether or not people would ride
              it. Weighing connections by the trips they'd serve, as the other two tools do, would put the most useful
              ones first.
            </p>
            {/* largest_to_closest run 2026-12-08 on the same networks, not exported: 80% after 138 links, 6.4 mi */}
            <p>
              LinkBikeNet can also join whichever piece is closest to the network next. On Boulder that reaches 80% with
              less new path (6.4 mi instead of {fmtMi(km)}), but in 138 small steps instead of {k + 1}. Neither order asks
              where people ride.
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
      title = TOOLS.agree.label;
      body = (
        <>
          <p>
            GrowBikeNet, FixBikeNet and LinkBikeNet each ask a different question. Where they land on the same street,
            that's a strong candidate.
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
          <p>Now try your own ride: pick any two places in Boulder and a route style.</p>
          <p className="bbn-muted bbn-small">
            BikeNetKit has more tools, for closing gaps between paths and joining stranded ones. They're under Advanced on
            The network tab, each with a walkthrough of how it works.
          </p>
        </>
      );
      break;
    }
  }
  const paper = PAPERS[id];

  return (
    <section className="bbn-tour" aria-label="Tour">
      <div className="bbn-tour-head">
        <span className="bbn-muted bbn-small">{single ? "How it works" : `${step + 1} of ${steps.length}`}</span>
        <button className="bbn-link bbn-small" onClick={skip}>{single ? "Close" : "Skip tour"}</button>
      </div>
      <h2>{title}</h2>
      {ask && <p className="bbn-tour-ask">{ask}</p>}
      {/* Keyed by step, so folds opened on one card start closed on the next */}
      <Fragment key={id}>{body}</Fragment>
      {paper && (
        <p className="bbn-muted bbn-small bbn-tour-cite">
          {paper.tool}, based on {paper.authors},{" "}
          <a href={`https://doi.org/${paper.doi}`} {...ext}>{paper.title}</a>, {paper.venue}.
        </p>
      )}
      {/* Stuck to the bottom of the panel, so Next stays in reach on a half-open phone sheet */}
      <div className="bbn-tour-nav">
        {single ? (
          <span />
        ) : (
          <>
            <button className="bbn-btn" onClick={() => go(step - 1)} disabled={step === 0}>Back</button>
            <div className="bbn-tour-dots" aria-hidden>
              {steps.map((s, i) => <i key={s} className={i === step ? "on" : ""} />)}
            </div>
          </>
        )}
        {single ? (
          <button className="bbn-btn bbn-btn-go" onClick={skip}>Done</button>
        ) : last ? (
          <button className="bbn-btn bbn-btn-go" onClick={finish}>Plot your own route</button>
        ) : (
          <button className="bbn-btn bbn-btn-go" onClick={() => go(step + 1)}>Next</button>
        )}
      </div>
    </section>
  );
}
