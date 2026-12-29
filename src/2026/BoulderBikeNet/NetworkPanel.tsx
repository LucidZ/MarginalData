import type { NetworkData, ToolId } from "./types";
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
  phone: boolean; // a shorter opening line, so all three methods fit in the sheet as it opens
  data: NetworkData;
  view: NetworkView;
  setView: (v: NetworkView) => void;
  stats: Partial<Record<ToolId, MethodStats>>;
  selected: number | null;
  onPick: (pick: Pick | null) => void;
  explain: (tool: ToolId) => void; // open a method's "how it works" card
  inUse: boolean; // the method shown is the plan's, not just a preview
  use: () => void; // make it the plan's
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

/**
 * The network pane (header's network icon): how the green paths get picked. Built like the route panel: the same
 * switch, one row per method with its headline number, then a table about the picked one. The whole plan is on
 * the map, interactive, while this is open. Picking a row previews it; "Use this plan" keeps it for the ride. Miles are set by the map key's slider.
 */
export default function NetworkPanel({ phone, data, view, setView, stats, selected, onPick, explain, inUse, use }: Props) {
  const tool = view.tool;
  const feats = toolFeatures(data, view.version, tool).slice(0, 10);
  const ex = EXPLAIN[tool];
  const paper = ex && PAPERS[ex];
  const key = <p className="bbn-muted bbn-small"><b>Connected</b>: share of protected paths that join up.</p>;

  return (
    <>
      {/* Same voice and look as the route panel's opening text (App) */}
      {phone ? (
        <p className="bbn-lede">Three ways to choose where <b className="bbn-green">new paths</b> go.</p>
      ) : (
        <p className="bbn-lede">
          This panel compares three algorithms from{" "}
          <a href="https://bikenetkit.org" target="_blank" rel="noopener noreferrer">BikeNetKit</a>, open-source planning tools
          from Copenhagen. Each gives an alternative answer to the question "Where should we build{" "}
          <b className="bbn-green">new paths</b>?"
        </p>
      )}
      <div className="bbn-pick" role="radiogroup" aria-label="Plan method">
        {TOOL_ORDER.filter((t) => data.tools[view.version][t]).map((t) => {
          const on = t === tool, s = stats[t];
          return (
            <div key={t} className="bbn-pick-item">
              <button role="radio" aria-checked={on} className={`bbn-pick-row${on ? " on" : ""}`}
                onClick={() => !on && setView({ ...view, tool: t })}>
                <span className="bbn-pick-head">
                  <span className="bbn-pick-label">{TOOLS[t].label}</span>
                </span>
                <span className="bbn-pick-desc">{TOOLS[t].desc}</span>
                {/* What it builds, then what that gets */}
                {s && (
                  <span className="bbn-pick-desc">
                    {Math.round(s.mi)} mi
                    {s.share !== null && (
                      <span className="bbn-pick-net" title="Share of the protected paths that join up into one network">
                        {" → "}<b className="bbn-up">{Math.round(100 * s.share)}%</b> connected
                      </span>
                    )}
                  </span>
                )}
              </button>
              {/* In every row, over its right end (a button can't hold a button): each method has its own card, and
                  watching one picks its row too */}
              {EXPLAIN[t] && (
                <button className="bbn-how" onClick={() => explain(t)} aria-label={`How it works: ${TOOLS[t].label}`}>
                  <span className="bbn-how-play" aria-hidden="true">
                    <svg viewBox="0 0 16 16" width="16" height="16"><path d="M4.5 2.2v11.6a.6.6 0 0 0 .92.5l9-5.8a.6.6 0 0 0 0-1l-9-5.8a.6.6 0 0 0-.92.5z" fill="currentColor" /></svg>
                  </span>
                  How it works
                </button>
              )}
            </div>
          );
        })}
      </div>
      {!phone && key}

      {/* The rows only preview. One slot, same size either way, so nothing moves; aria-disabled keeps the focus */}
      <div className={`bbn-use${inUse ? " in-use" : ""}`}>
        <button className={`bbn-btn${inUse ? "" : " bbn-btn-go"}`} aria-disabled={inUse} onClick={() => !inUse && use()}>
          {inUse ? "✓ Plan in use" : "Use this plan"}
        </button>
      </div>
      {/* Phone: the button's slot comes right under the rows, where the sheet's edge pins it, so it never covers one */}
      {phone && key}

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

