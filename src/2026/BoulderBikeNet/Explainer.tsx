// "How it works" cards, one per method, opened from the network pane or the map key's ⓘ. Each is a short stepper:
// one or two sentences per step, each step one stage of how its tool reaches its picks on the map (Next plays it,
// Back jumps). App.tsx sets the map from explainSteps(), this renders the card. (The guided tour these came from was dropped
// 2026-12-11: Lucas found it a crutch for a page that should explain itself.)
import { useEffect, type ReactNode } from "react";
import type { FixProps, GrowProps, LinkProps, NetworkData, ToolId } from "./types";
import { toolFeatures, type FixStage } from "./networkLayers";
import { TOOLS, fmtLen, fmtMi, toolName } from "./style";
import type { NoteId } from "./Notes";

export type ExplainStep = "extend" | "fix" | "link";
export const EXPLAIN: Partial<Record<ToolId, ExplainStep>> = { grow_existing: "extend", fix: "fix", link: "link" };
export const EXPLAIN_MI = 20; // Grow's build order the card grows to (the page default)
export const EXPLAIN_TOOL: Record<ExplainStep, ToolId> = { extend: "grow_existing", fix: "fix", link: "link" };

/**
 * One step of a card: the map it ends on. App.tsx sets it; Next plays `play` from the previous step's end (Grow's
 * miles or Fix/Link's picks counting up), Back and reduced motion jump straight to the end.
 */
export interface ExStep {
  id: string; // which text to show
  seed: 0 | 1 | 2; // Grow: its seed points, then its mesh
  fix: FixStage; // Fix: contact points, then candidate gaps, then fade
  mi: number; // Grow: build order shown
  n: number | null; // Fix/Link: recommendations drawn (null = all)
  play?: { ms: number; ease?: (x: number) => number };
  at?: number; // zoom to this recommendation (1-based rank in the card's tool), else the whole city
}

const S = { seed: 0, fix: 0, mi: EXPLAIN_MI, n: null } as const;
/* Fix #1 Harvard Lane is a 1-mile loop whose east end is a 22 m dead-end cycleway stub, which reads as a data
   quirk, so the example is #3 (Valmont at Foothills, a typical short gap) and #1 gets its own step. Link #1 is the
   connection between the two biggest pieces. */
export function explainSteps(card: ExplainStep, data: NetworkData): ExStep[] {
  switch (card) {
    case "extend":
      return [
        { ...S, id: "dots", seed: 1, mi: 0 },
        { ...S, id: "mesh", seed: 2, mi: 0 },
        { ...S, id: "build", seed: 2, play: { ms: 2400 } },
        { ...S, id: "example", seed: 2, at: 1 },
      ];
    case "fix": {
      const quirk = (toolFeatures(data, "bike", "fix")[0] as FixProps | undefined)?.name === "Harvard Lane";
      return [
        { ...S, id: "dots", fix: 1, n: 0 },
        { ...S, id: "gaps", fix: 2, n: 0 },
        { ...S, id: "picks", fix: 2, play: { ms: 2400 } },
        { ...S, id: "example", fix: 3, at: 3 },
        ...(quirk ? [{ ...S, id: "quirk", fix: 3 as const, at: 1 }] : []),
      ];
    }
    case "link":
      // Connections slow at first: the early ones join the most path
      return [
        { ...S, id: "pieces", n: 0 },
        { ...S, id: "first", n: 1, at: 1 },
        { ...S, id: "repeat", play: { ms: 4000, ease: (x) => x * x } },
      ];
  }
}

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
  step: number;
  steps: ExStep[];
  go: (step: number) => void; // Back / Next
  n: number | null; // Fix/Link animation: recommendations drawn so far (null = all)
  close: () => void;
  notes: (id: NoteId) => void; // open the Notes at a tool's section
  data: NetworkData;
}

export default function Explainer({ id, step, steps, go, n, close, notes, data }: Props) {
  const last = step === steps.length - 1;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The map pans with the arrow keys when it has focus
      if ((e.target as HTMLElement).closest("input, select, textarea, .leaflet-container")) return;
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight" && !last) go(step + 1);
      else if (e.key === "ArrowLeft" && step > 0) go(step - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, go, step, last]);

  const feats = (t: "grow_existing" | "fix" | "link") => toolFeatures(data, "bike", t);
  const sid = steps[step]?.id ?? "";
  const byStep = (o: Record<string, ReactNode>) => o[sid];
  let title = "";
  let ask = "";
  let body: ReactNode = null;
  switch (id) {
    case "extend": {
      const p = feats("grow_existing")[0] as GrowProps | undefined;
      title = "Where to build next";
      ask = "Which new paths would the most trips across town use?";
      body = byStep({
        dots: (
          <p>
            GrowBikeNet starts with a grid of points over town (the dots), about a mile apart, plus one every half mile along
            today's paths.
          </p>
        ),
        mesh: <p>It links each point to its neighbors (gray lines), so a trip between any two points can follow the links.</p>,
        build: (
          <>
            <p>
              It finds the shortest trip between every pair of points. The links those trips use most get built first, in green,
              routed on real streets. Links that would add no new path fade away.
            </p>
            <p className="bbn-muted bbn-small">The first {EXPLAIN_MI} mi of its build order.</p>
          </>
        ),
        example: (
          <>
            {p && (
              <p>
                {/* Written for link #1: its data name (Apache Road / Apache Court) is side streets it touches */}
                <b>For example:</b> the first link it would build is {fmtLen(p.length)} of new protected path along US-36.
              </p>
            )}
            <p className="bbn-muted bbn-small">
              Note: painted lanes and quiet streets help too, but these tools only count protected paths.
            </p>
          </>
        ),
      });
      break;
    }
    case "fix": {
      const f = feats("fix") as FixProps[];
      const g = f[2];
      title = TOOLS.fix.label;
      ask = "Which gaps between paths would the most short rides use?";
      body = byStep({
        dots: <p>FixBikeNet puts a dot everywhere a protected path meets a street.</p>,
        gaps: (
          <p>
            For any two dots less than half a mile apart, it follows the street between them. Where none of that street is
            protected, it's a gap: {data.fix_stages.n.toLocaleString()} of them, in gray.
          </p>
        ),
        picks: (
          <p>
            It simulates short rides, up to about 1.5 miles from 300 random spots, and ranks the gaps by how much of that riding
            runs along them. The {f.length} busiest are its picks, in green.
          </p>
        ),
        example: g && (
          <p>
            <b>For example:</b> {toolName(g)}, a {fmtLen(g.length)} gap between two protected paths, is number 3 on its list.
          </p>
        ),
        // Written for gap #1 (Harvard Lane, 1594 m; its ends are 185 m apart, 223 m by the crosswalks at
        // Broadway & Table Mesa; the far end is a 22 m piece). See the spec, "Guided tour".
        quirk: (
          <p>
            <b>Its #1 is a quirk.</b> Harvard Lane is a mile-long detour, mostly on neighborhood streets, to reach a 70 ft scrap
            of path that's about 700 ft away by crosswalk, across the Broadway and Table Mesa intersection.
          </p>
        ),
      });
      break;
    }
    case "link": {
      const f = feats("link") as LinkProps[];
      const p = f[0];
      const k = f.findIndex((q) => q.share_after >= 80);
      const km = f.slice(0, k + 1).reduce((m, q) => m + q.link_length, 0);
      const base = data.link_base;
      const shown = n ?? f.length; // connections drawn so far
      const share = shown === 0 ? base.share : (f[shown - 1]?.share_after ?? base.share);
      const delta = (
        <div className="bbn-delta" aria-live="off">
          In one network: {Math.round(base.share)}% today → <b>{Math.round(share)}%</b>
          {shown > 0 && ` after ${shown} connection${shown > 1 ? "s" : ""}`}
        </div>
      );
      title = TOOLS.link.label;
      ask = "What's the shortest way to join Boulder's paths into one network?";
      body = byStep({
        pieces: (
          <p>
            Boulder's protected paths come in {base.pieces} separate pieces. The biggest (dark blue) holds {Math.round(base.share)}%
            of the path; the rest are pale blue.
          </p>
        ),
        first: (
          <>
            <p>
              LinkBikeNet joins the biggest piece to the next-biggest by the shortest street route between them, busy or quiet.
              {p && ` Its first connection is ${toolName(p)} (${fmtLen(p.link_length)}).`}
            </p>
            {delta}
          </>
        ),
        repeat: (
          <>
            <p>
              Then it repeats with the new biggest piece and the next one in line. Any piece a connection crosses joins too.
              {k >= 0 && ` ${k + 1} connections (${fmtMi(km)} mi) get it to 80%.`}
            </p>
            {delta}
          </>
        ),
      });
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
      {/* The question opens the card; the notes link and the source close it */}
      {step === 0 && <p className="bbn-tour-ask">{ask}</p>}
      <div className="bbn-tour-step" key={`${id}-${sid}`}>{body}</div>
      {last && (
        <>
          <p className="bbn-muted bbn-small">
            Where it falls short: <button className="bbn-link bbn-small" onClick={() => notes(note)}>read my notes</button>.
          </p>
          <p className="bbn-muted bbn-small bbn-tour-cite">
            {paper.tool}, from BikeNetKit (IT University of Copenhagen), based on {paper.authors},{" "}
            <a href={`https://doi.org/${paper.doi}`} {...ext}>{paper.title}</a>, {paper.venue}.
          </p>
        </>
      )}
      {/* Stuck to the bottom of the panel, so Back/Next stay in reach on a half-open phone sheet */}
      <div className="bbn-tour-nav">
        <button className="bbn-btn" onClick={() => go(step - 1)} disabled={step === 0}>Back</button>
        <span className="bbn-muted bbn-small bbn-tour-count" aria-live="polite">{step + 1} of {steps.length}</span>
        {last ? (
          <button className="bbn-btn bbn-btn-go" onClick={close}>Done</button>
        ) : (
          <button className="bbn-btn bbn-btn-go" onClick={() => go(step + 1)}>Next</button>
        )}
      </div>
    </section>
  );
}
