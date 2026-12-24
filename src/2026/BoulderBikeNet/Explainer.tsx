// "How it works" cards, one per method, opened from the network pane or the map key's ⓘ. Each is a short stepper:
// a title, a sentence or two and one map stage per step (Next plays it, Back and the dots jump). App.tsx sets the
// map from explainSteps(), this renders the card. Every card runs from what the method counts, to its
// first pick, to where it falls short on Boulder. Sources are in the network pane.
import { useEffect, type ReactNode } from "react";
import { DEFAULT_VERSION, type FixProps, type GrowProps, type LinkProps, type NetworkData, type ToolId } from "./types";
import { toolFeatures, type FixStage, type SeedStage } from "./networkLayers";
import { TOOLS, fmtLen, fmtMi, toolName } from "./style";

export type ExplainStep = "extend" | "fix" | "link";
export const EXPLAIN: Partial<Record<ToolId, ExplainStep>> = { grow_existing: "extend", fix: "fix", link: "link" };
export const EXPLAIN_MI = 20; // Grow's build order the card grows to (the page default)
export const EXPLAIN_TOOL: Record<ExplainStep, ToolId> = { extend: "grow_existing", fix: "fix", link: "link" };

/**
 * One step of a card: the map it ends on. App.tsx sets it; Next plays `play` from the previous step's end (Grow's
 * miles or Fix/Link's picks counting up), Back, the dots and reduced motion jump straight to the end.
 */
export interface ExStep {
  id: string; // which text to show
  seed: SeedStage; // Grow: its points and mesh, then the mesh weighted by trips
  fix: FixStage; // Fix: contact points, then candidate gaps, then fade
  mi: number; // Grow: build order shown
  n: number | null; // Fix/Link: recommendations drawn (null = all)
  play?: { ms: number; ease?: (x: number) => number };
  at?: number; // zoom to this recommendation (1-based rank in the card's tool), else the whole city
}

const S = { seed: 0, fix: 0, mi: EXPLAIN_MI, n: null } as const;
/* Fix's example is its #1 gap. (Until 2026-12-22 #1 was Harvard Lane, a 1-mile loop that only existed because
   Fix's street network lacked trunk roads; the example was #3 and the loop had its own step.) Link #1 is the
   connection between the two biggest pieces. */
export function explainSteps(card: ExplainStep): ExStep[] {
  switch (card) {
    case "extend":
      return [
        { ...S, id: "points", seed: 1, mi: 0 },
        { ...S, id: "trips", seed: 2, mi: 0 },
        { ...S, id: "build", seed: 2, play: { ms: 2400 } },
        { ...S, id: "first", seed: 2, at: 1 },
        { ...S, id: "short", seed: 1 }, // even lines again: every point counts the same
      ];
    case "fix":
      return [
        { ...S, id: "dots", fix: 1, n: 0 },
        { ...S, id: "gaps", fix: 2, n: 0 },
        { ...S, id: "picks", fix: 2, play: { ms: 2400 } },
        { ...S, id: "first", fix: 3, at: 1 },
        { ...S, id: "short", fix: 3 },
      ];
    case "link":
      // Connections slow at first: the early ones join the most path
      return [
        { ...S, id: "pieces", n: 0 },
        { ...S, id: "first", n: 1, at: 1 },
        { ...S, id: "repeat", play: { ms: 4000, ease: (x) => x * x } },
        { ...S, id: "short" },
      ];
  }
}

export interface Paper {
  authors: string;
  short: string;
  title: string;
  venue: string;
  doi: string;
  tool: string;
}

export const PAPERS: Record<ExplainStep, Paper> = {
  extend: {
    authors: "Szell, Mimar, Perlman, Ghoshal & Sinatra",
    short: "Szell et al. 2022",
    title: "Growing urban bicycle networks",
    venue: "Scientific Reports, 2022",
    doi: "10.1038/s41598-022-10783-y",
    tool: "GrowBikeNet",
  },
  fix: {
    authors: "Vybornova, Cunha, Gühnemann & Szell",
    short: "Vybornova et al. 2023",
    title: "Automated detection of missing links in bicycle networks",
    venue: "Geographical Analysis, 2023",
    doi: "10.1111/gean.12324",
    tool: "FixBikeNet",
  },
  link: {
    authors: "Natera Orozco, Battiston, Iñiguez & Szell",
    short: "Natera Orozco et al. 2020",
    title: "Data-driven strategies for optimal bicycle network growth",
    venue: "Royal Society Open Science, 2020",
    doi: "10.1098/rsos.201130",
    tool: "LinkBikeNet",
  },
};

const SHORT = "Where it falls short";
type StepText = { title: string; body: ReactNode };

/** The words for one step. `n`: Link's connections drawn so far (null = all). */
function stepText(card: ExplainStep, sid: string, data: NetworkData, n: number | null): StepText | undefined {
  const feats = toolFeatures(data, DEFAULT_VERSION, EXPLAIN_TOOL[card]);
  if (card === "extend") {
    const p = feats[0] as GrowProps | undefined;
    const trips = data.mesh_trips.toLocaleString();
    return ({
      points: {
        title: "Lay out points",
        body: `GrowBikeNet spreads ${Object.keys(data.seeds).length} points over town, about a mile apart and closer along today's paths, and links each to its neighbors.`,
      },
      trips: {
        title: "Count the trips",
        body: `It takes the shortest trip between every two points, ${trips} in all, and counts how many use each link. Thicker lines carry more trips.`,
      },
      build: {
        title: "Build the busiest first",
        body: "Links get built in order of trips, in green, along real streets. A link that would add no new path is skipped.",
      },
      first: {
        title: "Its first pick",
        body: p && `${toolName(p)}, ${fmtLen(p.length)} of new path. ${p.trips} of the ${trips} trips use it, more than any other link.`,
      },
      short: {
        title: SHORT,
        body: "Every point counts the same, so a trip between two quiet corners of town weighs as much as a trip to CU. Points at campus, Pearl Street and schools would aim it at real trips.",
      },
    } as Record<string, StepText>)[sid];
  }
  if (card === "fix") {
    const f = feats as FixProps[], g = f[0];
    return ({
      dots: { title: "Find where paths meet streets", body: "FixBikeNet marks every spot where a protected path meets a street." },
      gaps: {
        title: "Find the gaps",
        body: `It follows the shortest street route between spots less than half a mile apart. If none of it is protected, that's a gap: ${data.fix_stages.n.toLocaleString()} of them, in gray.`,
      },
      picks: {
        title: "Count the rides",
        body: `It simulates short rides from 300 random spots and counts how many run along each gap. The ${f.length} busiest are its picks, in green.`,
      },
      first: { title: "Its first pick", body: g && `${toolName(g)}, a ${fmtLen(g.length)} gap between two protected paths, carries the most of those rides.` },
      short: {
        title: SHORT,
        body: "It only upgrades streets cars can drive, so it never suggests a new crossing, like the tunnel under Broadway. Its rides also start anywhere, not where people really ride from.",
      },
    } as Record<string, StepText>)[sid];
  }
  const f = feats as LinkProps[], p = f[0], base = data.link_base;
  const k = f.findIndex((q) => q.share_after >= 80);
  const km = f.slice(0, k + 1).reduce((m, q) => m + q.link_length, 0);
  const shown = n ?? f.length; // connections drawn so far
  // LinkBikeNet's own share: it leaves out pieces no street reaches, so it runs higher than the page's "% connected"
  const share = shown === 0 ? base.share : (f[shown - 1]?.share_after ?? base.share);
  const count = (
    <span className="bbn-delta" aria-live="off">
      <b>{Math.round(share)}%</b> of that length joined after {shown} link{shown === 1 ? "" : "s"}
    </span>
  );
  return ({
    pieces: {
      title: "Find the pieces",
      body: `LinkBikeNet finds ${base.pieces} separate pieces of protected path that streets could join. The biggest, in dark blue, holds ${Math.round(base.share)}% of their length.`,
    },
    first: {
      title: "Join the closest",
      body: (
        <>
          It joins the biggest piece to whichever is closest, by the shortest street route.
          {p && ` Its first link is only ${fmtLen(p.link_length)}: two mapped paths that almost touch.`}
        </>
      ),
    },
    repeat: {
      title: "Repeat",
      body: (
        <>
          Then it joins the next closest, and the next.{k >= 0 && ` ${k + 1} links, ${fmtMi(km)} mi in all, get it to 80%.`}
          {count}
        </>
      ),
    },
    short: {
      title: SHORT,
      body: `It goes by distance, not by the trips a link would serve. ${f.filter((q) => q.link_length < 10).length} of its ${f.length} links are under 33 ft, which can be a seam in the map rather than a gap on the ground.`,
    },
  } as Record<string, StepText>)[sid];
}

interface Props {
  id: ExplainStep;
  step: number;
  steps: ExStep[];
  go: (step: number) => void; // Back / Next / a dot
  n: number | null; // Fix/Link animation: recommendations drawn so far (null = all)
  close: () => void;
  data: NetworkData;
}

export default function Explainer({ id, step, steps, go, n, close, data }: Props) {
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

  const sid = steps[step]?.id ?? "";
  const text = stepText(id, sid, data, n);

  return (
    <section className="bbn-tour" aria-label="How it works">
      <div className="bbn-tour-head">
        <span className="bbn-muted bbn-small">How it works: {TOOLS[EXPLAIN_TOOL[id]].label}</span>
        <button className="bbn-link bbn-small" onClick={close}>Close</button>
      </div>
      {/* A fixed height, so Back and Next stay put from step to step */}
      <div className="bbn-tour-step" key={`${id}-${sid}`}>
        <h2>{text?.title}</h2>
        <p>{text?.body}</p>
      </div>
      {/* Stuck to the bottom of the panel, so Back/Next stay in reach on a half-open phone sheet */}
      <div className="bbn-tour-nav">
        <button className="bbn-btn" onClick={() => go(step - 1)} disabled={step === 0}>Back</button>
        <span className="bbn-tour-dots">
          {steps.map((s, i) => (
            <button key={s.id} className={i === step ? "on" : undefined} aria-label={`Step ${i + 1}`} aria-current={i === step ? "step" : undefined}
              onClick={() => i !== step && go(i)}>
              <i />
            </button>
          ))}
        </span>
        <span className="bbn-tour-count" aria-live="polite">{step + 1} of {steps.length}</span>
        {last ? (
          <button className="bbn-btn bbn-btn-go" onClick={close}>Done</button>
        ) : (
          <button className="bbn-btn bbn-btn-go" onClick={() => go(step + 1)}>Next</button>
        )}
      </div>
    </section>
  );
}
