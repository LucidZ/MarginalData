import type { NetworkData, ToolId } from "./types";
import { M_PER_MI, TOOLS, toolLength, toolName } from "./style";
import { featureKey, toolFeatures, type NetworkView, type Pick } from "./networkLayers";
import { EXPLAIN } from "./Explainer";

interface Props {
  data: NetworkData;
  view: NetworkView;
  setView: (v: NetworkView) => void;
  selected: number | null;
  onPick: (pick: Pick | null) => void;
  explain: (tool: ToolId) => void; // open a method's "how it works" card
  notes: () => void; // open the Notes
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
 * The network pane (header's network icon): how the green paths get picked. One card per method (tap to
 * make it the plan, watch its explainer); the whole plan is on the map, interactive, while this is open,
 * and its first 10 picks are listed. Miles are set by the map key's slider.
 */
export default function NetworkPanel({ data, view, setView, selected, onPick, explain, notes }: Props) {
  const tool = TOOLS[view.tool];
  const feats = toolFeatures(data, view.version, view.tool).slice(0, 10);

  return (
    <>
      <h2>How the green paths are picked</h2>
      <div className="bbn-methods" role="radiogroup" aria-label="Plan method">
        {TOOL_ORDER.map((t) => {
          const ok = !!data.tools[view.version][t];
          const on = view.tool === t;
          return (
            <div className={`bbn-method${on ? " on" : ""}`} key={t}>
              <label className="bbn-check bbn-method-pick">
                <input type="radio" name="bbn-tool" checked={on} disabled={!ok} onChange={() => setView({ ...view, tool: t })} />
                <span className="bbn-sw" style={{ background: TOOLS[t].color }} />
                <b>{TOOLS[t].label}</b>
              </label>
              <p className="bbn-muted bbn-small">{TOOLS[t].desc}</p>
              {EXPLAIN[t] && ok && (
                <button className="bbn-link bbn-small" onClick={() => explain(t)} aria-label={`Watch how ${TOOLS[t].label.toLowerCase()} works`}>
                  ▶ Watch how it works
                </button>
              )}
            </div>
          );
        })}
      </div>

      <h2>{tool.listTitle}</h2>
      <ol className="bbn-list">
        {feats.map((p, i) => {
          const isSel = p.g === selected;
          return (
            <li key={featureKey(p)} className={isSel ? "bbn-sel" : ""}>
              <button className="bbn-link" aria-pressed={isSel} onClick={() => onPick(isSel ? null : { tool: view.tool, p, rank: i + 1 })}>
                {toolName(p)}
              </button>{" "}
              <span className="bbn-muted bbn-nowrap">{toolLength(p)}</span>
            </li>
          );
        })}
      </ol>
      <p className="bbn-muted bbn-small">
        Where each method falls short on Boulder: <button className="bbn-link bbn-small" onClick={notes}>read my notes</button>.
      </p>
    </>
  );
}
