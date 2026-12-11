// "How it works" cards, one per method, opened from Advanced in the network panel. Each animates how its tool
// reaches its picks; App.tsx sets the map, this renders the card. (The guided tour these came from was dropped
// 2026-12-11: Lucas found it a crutch for a page that should explain itself.)
import { Fragment, useEffect, type ReactNode } from "react";
import type { FixProps, GrowProps, LinkProps, NetworkData, ToolId } from "./types";
import { toolFeatures } from "./networkLayers";
import { TOOLS, fmtLen, fmtMi, toolName } from "./style";
import type { NoteId } from "./Notes";

export type ExplainStep = "extend" | "fix" | "link";
export const EXPLAIN: Partial<Record<ToolId, ExplainStep>> = { grow_existing: "extend", fix: "fix", link: "link" };
export const EXPLAIN_MI = 19; // Grow's build order the card grows to (the page default)
// Example recommendation each tool card zooms to: [tool, 1-based rank]. Fix #1 Harvard Lane is a 1-mile
// loop whose east end is a 22 m dead-end cycleway stub, which reads as a data quirk; #3 (Valmont at Foothills)
// is a typical short gap; the card calls #1 out as a quirk instead. Link #1 is the connection between the two
// biggest pieces.
export const EXPLAIN_EXAMPLE = {
  extend: ["grow_existing", 1],
  fix: ["fix", 3],
  link: ["link", 1],
} as const satisfies Record<ExplainStep, readonly [ToolId, number]>;

interface Paper {
  authors: string;
  title: string;
  venue: string;
  doi: string;
  tool: string;
}

const PAPERS: Record<ExplainStep, Paper> = {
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
interface Props {
  id: ExplainStep;
  replay: () => void; // restart the card's animation
  show: (tool: ToolId, rank: number) => void; // zoom to one recommendation
  n: number | null; // Fix/Link animation: recommendations drawn so far (null = all)
  close: () => void;
  notes: (id: NoteId) => void; // open the Notes at a tool's section
  data: NetworkData;
}

export default function Explainer({ id, replay, show, n, close, notes, data }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, select, textarea")) return;
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const feats = (t: "grow_existing" | "fix" | "link") => toolFeatures(data, "bike", t);
  let title = "";
  let ask = "";
  let body: ReactNode = null;
  switch (id) {
    case "extend": {
      const p = feats("grow_existing")[EXPLAIN_EXAMPLE.extend[1] - 1] as GrowProps | undefined;
      title = "Where to build next";
      ask = "Which new paths would the most trips across town use?";
      body = (
        <>
          <p>
            GrowBikeNet, one of the BikeNetKit tools from researchers at the IT University of Copenhagen, lays a grid of
            points over the city (the dots) and links each point to its neighbors (gray lines). Trips
            between the points use some links more than others, and the busiest links get built first, in green.
          </p>
          {p && (
            <p>
              {/* Written for link #1: its data name (Apache Road / Apache Court) is side streets it touches */}
              <b>For example:</b> the first link it would build is {fmtLen(p.length)} of new protected path along US-36.
            </p>
          )}
          <p className="bbn-muted bbn-small">
            Zoom out to see the first {EXPLAIN_MI} mi of its build order, or{" "}
            <button className="bbn-link bbn-small" onClick={replay}>replay the animation</button>.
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
          <p className="bbn-muted bbn-small">
            Note: painted lanes and quiet streets help too, but these tools only count protected paths.
          </p>
        </>
      );
      break;
    }
    case "fix": {
      const f = feats("fix") as FixProps[];
      const g = f[EXPLAIN_EXAMPLE.fix[1] - 1];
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
              {EXPLAIN_EXAMPLE.fix[1]} on its list.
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
            <button className="bbn-link bbn-small" onClick={replay}>replay the animation</button>.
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
        </>
      );
      break;
    }
    case "link": {
      const f = feats("link") as LinkProps[];
      const p = f[EXPLAIN_EXAMPLE.link[1] - 1];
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
            <button className="bbn-link bbn-small" onClick={replay}>Replay the animation</button>.
          </p>
          <details className="bbn-tour-how">
            <summary>How it works</summary>
            <p>
              LinkBikeNet sorts the pieces by total length. It finds the closest points between the biggest piece and the
              second-biggest and adds the shortest street route between them, on any street, busy or quiet. Pieces that
              route crosses join too. Then it repeats with the new biggest piece and the next one in line.
            </p>
          </details>
        </>
      );
      break;
    }
  }
  const paper = PAPERS[id];
  const note: NoteId = id === "extend" ? "grow" : id;

  return (
    <section className="bbn-tour" aria-label="How it works">
      <div className="bbn-tour-head">
        <span className="bbn-muted bbn-small">How it works</span>
        <button className="bbn-link bbn-small" onClick={close}>Close</button>
      </div>
      <h2>{title}</h2>
      {ask && <p className="bbn-tour-ask">{ask}</p>}
      {/* Keyed by card, so folds opened on one start closed on the next */}
      <Fragment key={id}>{body}</Fragment>
      <p className="bbn-muted bbn-small">
        Where it falls short: <button className="bbn-link bbn-small" onClick={() => notes(note)}>read my notes</button>.
      </p>
      <p className="bbn-muted bbn-small bbn-tour-cite">
        {paper.tool}, based on {paper.authors},{" "}
        <a href={`https://doi.org/${paper.doi}`} {...ext}>{paper.title}</a>, {paper.venue}.
      </p>
      {/* Stuck to the bottom of the panel, so Done stays in reach on a half-open phone sheet */}
      <div className="bbn-tour-nav">
        <span />
        <button className="bbn-btn bbn-btn-go" onClick={close}>Done</button>
      </div>
    </section>
  );
}
