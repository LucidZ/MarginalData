import type { NetworkData, ToolId } from "./types";
import { CLASS_COLOR, CRASH_COLOR, M_PER_MI, TOOLS, fmtMi, toolLength, toolName } from "./style";
import { featureKey, isGrow, planFeatures, toolFeatures, type NetworkView, type Pick } from "./networkLayers";
import { EXPLAIN } from "./Explainer";

interface Props {
  data: NetworkData;
  view: NetworkView;
  setView: (v: NetworkView) => void;
  selected: number | null;
  onPick: (pick: Pick | null) => void;
  explain: (tool: ToolId) => void; // open a method's "how it works" card
  notes: () => void; // open the Notes
  show: boolean; // every recommendation drawn on the map
  setShow: (on: boolean) => void;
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

/** Build-order slider: first N miles of a Grow run. */
export function BudgetSlider({ data, view, set }: { data: NetworkData; view: NetworkView; set: (patch: Partial<NetworkView>) => void }) {
  const max = growMax(data, view);
  const today = data.protected_m[view.version.startsWith("shared") ? "shared" : "bike"];
  const built = planFeatures(data, view).reduce((m, p) => m + ("length" in p ? p.length : 0), 0);
  const pct = (100 * built) / today;
  return (
    <>
      <div className="bbn-muted">{view.mi ? <>Show the first <b>{view.mi}</b> mi of build order</> : "Showing today's network, nothing added"}</div>
      <input type="range" min={0} max={max} step={0.5} value={Math.min(view.mi, max)} onChange={(e) => set({ mi: +e.target.value })} className="bbn-range" />
      <div className="bbn-muted bbn-small">
        Boulder has {fmtMi(today)} mi of protected path today.
        {view.mi > 0 && <> This adds {fmtMi(built)} mi (+{pct < 1 ? "<1" : Math.round(pct)}%).</>}
      </div>
    </>
  );
}

/** Advanced: which method makes "the plan", and the whole plan drawn on the map (the old network view). */
export default function NetworkPanel({ data, view, setView, selected, onPick, explain, notes, show, setShow }: Props) {
  const set = (patch: Partial<NetworkView>) => setView({ ...view, ...patch });
  const tool = TOOLS[view.tool];
  const feats = toolFeatures(data, view.version, view.tool).slice(0, 10);

  return (
    <>
      <h2>Plan method</h2>
      {TOOL_ORDER.map((t) => (
        <div className="bbn-method" key={t}>
          <label className="bbn-check">
            <input type="radio" name="bbn-tool" checked={view.tool === t} disabled={!data.tools[view.version][t]} onChange={() => set({ tool: t })} />
            <span className="bbn-sw" style={{ background: TOOLS[t].color }} />
            {TOOLS[t].label}
          </label>
          {EXPLAIN[t] && data.tools[view.version][t] && (
            <button className="bbn-link bbn-small" onClick={() => explain(t)} aria-label={`How ${TOOLS[t].label.toLowerCase()} works`}>
              how it works
            </button>
          )}
        </div>
      ))}
      <p className="bbn-muted">{tool.desc}</p>
      <p className="bbn-muted bbn-small">
        Where each tool falls short on Boulder: <button className="bbn-link bbn-small" onClick={notes}>read my notes</button>.
      </p>

      <h2>The whole network</h2>
      <label className="bbn-check">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
        Show every recommendation on the map
      </label>
      {show && (
        <>
          {/* The plan box under the route has its own copy of the slider */}
          {isGrow(view.tool) && <BudgetSlider data={data} view={view} set={set} />}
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
        </>
      )}
      <h2>Map layers</h2>
      {([
        ["protected", CLASS_COLOR.protected, "Protected paths today"],
        ["painted", CLASS_COLOR.painted, "Painted bike lanes"],
        ["crashes", CRASH_COLOR, `Bike crashes 2018–24 (${data.crashes.features.length})`],
      ] as const).map(([k, color, label]) => (
        <label className="bbn-check" key={k}>
          <input type="checkbox" checked={view.layers[k]} onChange={(e) => set({ layers: { ...view.layers, [k]: e.target.checked } })} />
          <span className={k === "crashes" ? "bbn-sw bbn-sw-dot" : k === "painted" ? "bbn-sw bbn-sw-thin" : "bbn-sw"} style={{ background: color }} />
          {label}
        </label>
      ))}
    </>
  );
}
