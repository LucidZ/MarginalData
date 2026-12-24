import type { ReactNode } from "react";
import type { LinkProps, NetworkData, ToolId } from "./types";
import { M_PER_MI, TOOLS, toolLength, toolName } from "./style";
import { featureKey, toolFeatures, type NetworkView, type Pick } from "./networkLayers";
import { EXPLAIN, PAPERS } from "./Explainer";
import Term from "./Term";

/** What a method's plan adds up to: new miles, and the share of protected paths it joins into one network (0–1). */
export interface MethodStats {
  mi: number;
  share: number | null; // null until the street graph has loaded
}

interface Props {
  data: NetworkData;
  view: NetworkView;
  setView: (v: NetworkView) => void;
  stats: Partial<Record<ToolId, MethodStats>>;
  selected: number | null;
  onPick: (pick: Pick | null) => void;
  explain: (tool: ToolId) => void; // open a method's "how it works" card
}

// Grow from what's there is the page's method; the other two are for people who want to compare.
// Cut for the MVP (2026-12-11), still in the data: Build from scratch, Where the methods agree, and the
// shared-sidewalk / crash-fed versions.
export const TOOL_ORDER: ToolId[] = ["grow_existing", "fix", "link"];

/** A Grow run's whole build order, in miles (rounded up to the slider's half-mile step). */
export function growMax(data: NetworkData, view: NetworkView) {
  const all = toolFeatures(data, view.version, view.tool);
  return all.length ? Math.ceil((2 * (all[all.length - 1] as { length_cumulative: number }).length_cumulative) / M_PER_MI) / 2 : 70;
}

/** Where a method's picks go wrong on Boulder. */
function fallsShort(data: NetworkData, tool: ToolId): ReactNode {
  if (tool === "fix")
    return "It only upgrades streets cars can drive, so it never suggests a new crossing, like the tunnel under Broadway north of Table Mesa. Its simulated rides also start anywhere, not where people actually ride from.";
  if (tool === "link") {
    const f = toolFeatures(data, "authors", "link") as LinkProps[];
    return `It joins pieces by distance, not by the trips a link would serve. ${f.filter((q) => q.link_length < 10).length} of its ${f.length} links are under 33 ft, which can be a seam in the map rather than a gap on the ground.`;
  }
  return "Every point counts the same, so a trip between two quiet corners of town weighs as much as a trip to CU. Placing the points where people go, like campus, Pearl Street and schools, would aim it at real trips.";
}

/**
 * The network pane (header's network icon): how the green paths get picked. Built like the route panel: the same
 * switch, one row per method with its headline number, then a table about the picked one. The whole plan is on
 * the map, interactive, while this is open. Miles are set by the map key's slider.
 */
export default function NetworkPanel({ data, view, setView, stats, selected, onPick, explain }: Props) {
  const tool = view.tool;
  const feats = toolFeatures(data, view.version, tool).slice(0, 10);
  const ex = EXPLAIN[tool];
  const paper = ex && PAPERS[ex];

  return (
    <>
      <p className="bbn-prompt">How should the new paths be picked?</p>
      <div className="bbn-pick" role="radiogroup" aria-label="Plan method">
        {TOOL_ORDER.filter((t) => data.tools[view.version][t]).map((t) => {
          const on = t === tool, s = stats[t];
          return (
            <button key={t} role="radio" aria-checked={on} className={`bbn-pick-row${on ? " on" : ""}`}
              onClick={() => !on && setView({ ...view, tool: t })}>
              <span className="bbn-pick-head">
                <span className="bbn-pick-label">{TOOLS[t].label}</span>
                {s && s.share !== null && (
                  <span className="bbn-pick-net" title="Share of the protected paths that join up into one network">
                    <b className="bbn-up">{Math.round(100 * s.share)}%</b> connected
                  </span>
                )}
              </span>
              <span className="bbn-pick-desc">{s && `${Math.round(s.mi)} mi, `}{TOOLS[t].desc}</span>
            </button>
          );
        })}
      </div>
      {ex && (
        <button className="bbn-link bbn-watch" onClick={() => explain(tool)} aria-label={`Watch how ${TOOLS[tool].label.toLowerCase()} works`}>
          ▶ Watch how it works
        </button>
      )}

      <table className="bbn-split bbn-picks">
        <thead>
          <tr>
            <th>{TOOLS[tool].listTitle}</th>
            {/* The number Grow ranks by. Link goes by length; Fix's score has no plain unit. */}
            {tool === "grow_existing" && (
              <th>
                <Term def={{ text: `How many of the ${data.mesh_trips.toLocaleString()} trips GrowBikeNet tests use this link. The most used gets built first.` }}>
                  Trips
                </Term>
              </th>
            )}
            <th>Length</th>
          </tr>
        </thead>
        <tbody>
          {feats.map((p, i) => {
            const on = p.g === selected;
            return (
              <tr key={featureKey(p)} className={on ? "on" : undefined}>
                <td>
                  <span className="bbn-picks-label">
                    <i className={`bbn-rank${on ? " on" : ""}`}>{i + 1}</i>
                    <button className="bbn-link" aria-pressed={on} onClick={() => onPick(on ? null : { tool, p, rank: i + 1 })}>
                      {toolName(p)}
                    </button>
                  </span>
                </td>
                {"trips" in p && <td>{p.trips}</td>}
                <td>{toolLength(p)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <details className="bbn-short" key={tool}>
        <summary>Where it falls short</summary>
        <p>{fallsShort(data, tool)}</p>
        <p>Like the other two, it counts only protected paths, though painted lanes and quiet streets help too.</p>
      </details>
      {paper && (
        <p className="bbn-muted bbn-small bbn-cite">
          {paper.tool}, based on{" "}
          <a href={`https://doi.org/${paper.doi}`} target="_blank" rel="noopener noreferrer" title={`${paper.authors}, ${paper.title}, ${paper.venue}`}>
            {paper.short}
          </a>
        </p>
      )}
    </>
  );
}

