import type { LatLng, RouteResult, Routes } from "./routing";
import type { BikeClass, NetworkData, ProfileId, SidewalkPref, ToolProps } from "./types";
import type { Place, PlaceIndex } from "./search";
import type { Slots } from "./routeLayers";
import { PIN_COLORS } from "./routeLayers";
import { isGrow, type NetworkView } from "./networkLayers";
import { BudgetSlider } from "./NetworkPanel";
import { CLASS_COLOR, CLASS_LABEL, M_PER_MI, PROFILES, REC_COLOR, SIDEWALK_PREFS, TOOL_PKG, fmtLen, fmtMi, rideMin } from "./style";
import type { Ref } from "react";
import SearchBox from "./SearchBox";

// Rough neighborhood points (same as scripts/boulder_bikenet/route_test.py)
export const EXAMPLES: { a: string; b: string; la: LatLng; lb: LatLng }[] = [
  { a: "South Boulder", b: "Downtown Pearl", la: [39.9868, -105.247], lb: [40.0176, -105.2795] },
  { a: "North Boulder", b: "CU campus", la: [40.045, -105.283], lb: [40.0089, -105.2706] },
  { a: "East Boulder", b: "Downtown Pearl", la: [40.0125, -105.224], lb: [40.0176, -105.2795] },
  { a: "South Boulder", b: "East Pearl", la: [39.9868, -105.247], lb: [40.0203, -105.252] },
];

export type GraphStatus = "loading" | "error" | "ready";

/** Smallest change in route cost that counts as the plan changing a ride. */
export const MIN_GAIN = 0.005;

/** "With the plan built": the network view's recommendations, applied to the street graph. */
export interface PlanInfo {
  on: boolean;
  setOn: (on: boolean) => void;
  todayShown: boolean; // today's route drawn dashed and visibly off the planned one
  data: NetworkData | null;
  view: NetworkView;
  set: (patch: Partial<NetworkView>) => void;
  today: Routes | null; // same pins, today's network
  feats: ToolProps[]; // the method's full list, in build order
  inPlan: number; // how many of them the view counts as built
  firstK: number | null; // fewest recommendations that change this ride (selected profile)
  used: { rank: number; name: string }[]; // recommendations the planned route rides on
}

interface Props {
  status: GraphStatus;
  classes: BikeClass[];
  routes: Routes | null;
  places: PlaceIndex | null;
  pins: Slots;
  labels: [string, string];
  setPin: (i: number, p: Place | null) => void;
  swap: () => void;
  locate: () => void;
  locateMsg: string;
  example: () => void; // the next example ride
  profile: ProfileId;
  plan: PlanInfo;
  fromRef?: Ref<HTMLDivElement>; // the From/To box (the phone sheet's peek height ends below it)
}

const pct = (x: number, of: number) => `${Math.round((100 * x) / of)}%`;
export const offRoad = (x: RouteResult) => x.by.protected + x.by["shared path/sidewalk"];

/** Route split by class; in plan mode, the protected share is split into today's and the plan's new links. */
export function ClassBar({ R, classes }: { R: RouteResult; classes: BikeClass[] }) {
  return (
    <div className="bbn-bar">
      {classes.map((c) =>
        c === "protected" ? (
          [
            <i key="p" style={{ width: pct(R.by.protected - R.planned, R.m), background: CLASS_COLOR.protected }} title={CLASS_LABEL.protected} />,
            <i key="n" style={{ width: pct(R.planned, R.m), background: REC_COLOR }} title="New protected link (the plan)" />,
          ]
        ) : (
          <i key={c} style={{ width: pct(R.by[c], R.m), background: CLASS_COLOR[c] }} title={CLASS_LABEL[c]} />
        ),
      )}
    </div>
  );
}

/** Plan details under the ride card: the build-order slider, what changes, which recommendations it rides on. */
function PlanDetails({ plan, R, T }: { plan: PlanInfo; R: RouteResult; T: RouteResult }) {
  const { data, view, set, feats, inPlan, firstK, used } = plan;
  if (!data) return null;
  const grow = isGrow(view.tool);
  const changed = R.cost < T.cost * (1 - MIN_GAIN);
  const kind = view.tool === "fix" ? "gap" : view.tool === "link" ? "connection" : "link";
  const miAt = (k: number) => Math.ceil((2 * (feats[k - 1] as { length_cumulative: number }).length_cumulative) / M_PER_MI) / 2;
  const dm = R.m - T.m;
  return (
    <div className="bbn-plan">
      {grow && <BudgetSlider data={data} view={view} set={set} />}
      {changed && (
        <>
          {/* Off the road is the card's headline; the rest of the change goes here */}
          {(T.by["busy street"] > 0 || Math.abs(dm) >= 30) && (
            <div className="bbn-delta">
              {T.by["busy street"] > 0 && <>Busy streets: {pct(T.by["busy street"], T.m)} → <b>{pct(R.by["busy street"], R.m)}</b></>}
              {T.by["busy street"] > 0 && Math.abs(dm) >= 30 && " · "}
              {Math.abs(dm) >= 30 && <>{fmtLen(Math.abs(dm))} {dm > 0 ? "longer" : "shorter"}</>}
            </div>
          )}
          {used.length > 0 && (
            <div className="bbn-muted">
              Rides on {kind} {used.slice(0, 4).map((u) => `#${u.rank} ${u.name}`).join(", ")}
              {used.length > 4 ? ` and ${used.length - 4} more` : ""}.
            </div>
          )}
          {grow && firstK !== null && firstK < inPlan && (
            <div className="bbn-muted bbn-small">Your ride first gets better at {miAt(firstK)} mi of build order.</div>
          )}
        </>
      )}
    </div>
  );
}

/** The one line under the bar: off-road share today, or today → with the plan. */
function Headline({ plan, R, T }: { plan: PlanInfo; R: RouteResult; T?: RouteResult }) {
  const { data, view, set, feats, firstK } = plan;
  if (!plan.on || !T || !data) return <div className="bbn-head-line"><b className="bbn-num">{pct(offRoad(R), R.m)}</b> off the road</div>;
  const grow = isGrow(view.tool);
  const miAt = (k: number) => Math.ceil((2 * (feats[k - 1] as { length_cumulative: number }).length_cumulative) / M_PER_MI) / 2;
  if (R.cost < T.cost * (1 - MIN_GAIN))
    return <div className="bbn-head-line">{pct(offRoad(T), T.m)} → <b className="bbn-num bbn-up">{pct(offRoad(R), R.m)}</b> off the road</div>;
  if (firstK === null) return <div className="bbn-head-line bbn-muted">The plan doesn't change this ride.</div>;
  if (!grow) return <div className="bbn-head-line bbn-muted">This ride doesn't change.</div>;
  return (
    <div className="bbn-head-line bbn-muted">
      {view.mi ? `The plan's first ${view.mi} mi don't change this ride.` : "Nothing is built yet."} It improves at{" "}
      <b>{miAt(firstK)} mi</b>: <button className="bbn-link" onClick={() => set({ mi: miAt(firstK) })}>show that</button>
    </div>
  );
}

export default function RoutePanel(props: Props) {
  const { status, classes, routes, places, pins, labels, setPin, swap, locate, locateMsg, example, profile, plan, fromRef } = props;
  const R = routes?.byProfile[profile];
  const T = plan.today?.byProfile[profile];
  const any = !!(pins[0] || pins[1]);
  const both = !!(pins[0] && pins[1]);
  const changed = !!(plan.on && R && T && R.cost < T.cost * (1 - MIN_GAIN));

  return (
    <>
      <div ref={fromRef} className="bbn-fromto">
        <SearchBox index={places} badge="A" color={PIN_COLORS[0]} placeholder="From: search or tap the map" value={labels[0]}
          onPick={(p) => setPin(0, p)} onClear={() => setPin(0, null)} />
        <SearchBox index={places} badge="B" color={PIN_COLORS[1]} placeholder="To: search or tap the map" value={labels[1]}
          onPick={(p) => setPin(1, p)} onClear={() => setPin(1, null)} />
        <div className="bbn-fromto-ctl">
          {!pins[0] && <button className="bbn-link" onClick={locate}>Use my location</button>}
          {!any && (
            <button className="bbn-link" onClick={example} disabled={status !== "ready"}>Try an example</button>
          )}
          {any && <button className="bbn-link" onClick={swap}>⇅ Swap</button>}
          {any && <button className="bbn-link" onClick={() => { setPin(0, null); setPin(1, null); }}>Clear</button>}
        </div>
        {locateMsg && <div className="bbn-muted bbn-small">{locateMsg}</div>}
        {status === "loading" && <div className="bbn-muted bbn-small">Loading the street network…</div>}
        {status === "error" && <div className="bbn-empty">Couldn't load the street network. Reload to try again.</div>}
        {status === "ready" && both && !R && <div className="bbn-empty">No route found between these points.</div>}
      </div>

      {R && routes && (
        <div className="bbn-ride">
          <div className="bbn-big">
            {fmtMi(R.m)} mi <small>· about {rideMin(R.m)} min</small>
          </div>
          <div className="bbn-seg">
            <button className={!plan.on ? "on" : ""} onClick={() => plan.setOn(false)}>Today</button>
            <button className={plan.on ? "on" : ""} onClick={() => plan.setOn(true)}>With the plan built</button>
          </div>
          {changed && T ? (
            <div className="bbn-bars">
              <span>Today</span>
              <ClassBar R={T} classes={classes} />
              <span>Plan</span>
              <ClassBar R={R} classes={classes} />
            </div>
          ) : (
            <ClassBar R={R} classes={classes} />
          )}
          <Headline plan={plan} R={R} T={T} />
          {plan.on && (
            <div className="bbn-muted bbn-small bbn-whose">
              {TOOL_PKG[plan.view.tool]}'s suggestions, not the City of Boulder's plan.
            </div>
          )}

          <details className="bbn-details">
            <summary>Details</summary>
            {R.via.length > 0 && <div className="bbn-muted">Mostly via {R.via.join(", ")}</div>}
            <div className="bbn-legend">
              {R.planned >= 0.005 * R.m && (
                <div>
                  <i className="bbn-sw" style={{ background: REC_COLOR }} />
                  New protected link (the plan)
                  <span className="bbn-pct">{pct(R.planned, R.m)}</span>
                </div>
              )}
              {classes.map((c) => [c, c === "protected" ? R.by[c] - R.planned : R.by[c]] as const)
                .filter(([, m]) => m >= 0.005 * R.m) // rows that would round to 0% only add noise
                .sort((a, b) => b[1] - a[1])
                .map(([c, m]) => (
                  <div key={c}>
                    <i className="bbn-sw" style={{ background: CLASS_COLOR[c] }} />
                    {CLASS_LABEL[c]}
                    <span className="bbn-pct">{pct(m, R.m)}</span>
                  </div>
                ))}
              {/* Only when it shows: on the same streets the dashes hide under the route */}
              {plan.on && plan.todayShown && (
                <div>
                  <i className="bbn-sw bbn-sw-dash" />
                  Your route today
                </div>
              )}
            </div>
            {plan.on && T && <PlanDetails plan={plan} R={R} T={T} />}
            {R.by["shared path/sidewalk"] >= 50 && (
              <p className="bbn-muted bbn-small">
                {fmtLen(R.by["shared path/sidewalk"])} is on sidewalks or walking paths where bikes are allowed: off the road, but
                shared with people on foot, so expect to slow down.
              </p>
            )}
            {R.by["path/sidewalk (untagged)"] >= 50 && (
              <p className="bbn-muted bbn-small">
                {fmtLen(R.by["path/sidewalk (untagged)"])} is on paths where OpenStreetMap doesn't say whether bikes are allowed.
                Know the answer? Click the purple stretch and leave a note for OpenStreetMap's mappers.
              </p>
            )}
            {R.by.dismount > 0 && (
              <p className="bbn-muted bbn-small">
                {fmtLen(R.by.dismount)} where riding isn't allowed (dismount zones, no-bikes paths): walk your bike there.
              </p>
            )}
          </details>
        </div>
      )}
    </>
  );
}


interface OptionsProps {
  routes: Routes | null;
  profile: ProfileId;
  setProfile: (p: ProfileId) => void;
  ghosts: boolean;
  setGhosts: (on: boolean) => void;
  sidewalkPref: SidewalkPref;
  setSidewalkPref: (p: SidewalkPref) => void;
  planOn: boolean;
}

/** Advanced: how the route is chosen (style, sidewalks) and the styles side by side. */
export function RouteOptions({ routes, profile, setProfile, ghosts, setGhosts, sidewalkPref, setSidewalkPref, planOn }: OptionsProps) {
  const R = routes?.byProfile[profile];
  const direct = routes?.byProfile.direct;
  // Other styles that find exactly this route
  const same = R && routes
    ? (Object.keys(PROFILES) as ProfileId[]).filter((p) => p !== profile && routes.byProfile[p]?.steps.join() === R.steps.join())
    : [];
  return (
    <>
      <h2>Route style</h2>
      <div className="bbn-seg bbn-seg-3">
        {(Object.keys(PROFILES) as ProfileId[]).map((p) => (
          <button key={p} className={p === profile ? "on" : ""} onClick={() => setProfile(p)}>
            <b>{PROFILES[p].name}</b>
            <span>{PROFILES[p].short}</span>
          </button>
        ))}
      </div>
      <p className="bbn-muted">
        {PROFILES[profile].desc}
        {same.length > 0 && ` On this ride, ${same.map((p) => PROFILES[p].name).join(" and ")} ${same.length > 1 ? "find" : "finds"} the same route.`}
      </p>
      {R && routes && (
        <>
          <table className="bbn-table">
            <thead>
              <tr><th>Style</th><th>mi</th><th>extra</th><th>off road</th><th>busy st.</th></tr>
            </thead>
            <tbody>
              {(Object.keys(PROFILES) as ProfileId[]).map((p) => {
                const x = routes.byProfile[p];
                if (!x) return null;
                const extra = direct ? 100 * (x.m / direct.m - 1) : 0;
                return (
                  <tr key={p} className={p === profile ? "sel" : ""} onClick={() => setProfile(p)}>
                    <td>{PROFILES[p].name}</td>
                    <td>{fmtMi(x.m)}</td>
                    <td>{extra < 0.5 ? "—" : `+${Math.round(extra)}%`}</td>
                    <td>{pct(offRoad(x), x.m)}</td>
                    <td>{pct(x.by["busy street"], x.m)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <label className="bbn-check">
            <input type="checkbox" checked={ghosts} onChange={(e) => setGhosts(e.target.checked)} />{" "}
            {planOn ? "Show today's route on the map" : "Show the other styles on the map"}
          </label>
        </>
      )}
      <h2>Where bikes may use the sidewalk, prefer</h2>
      <div className="bbn-seg">
        {(Object.keys(SIDEWALK_PREFS) as SidewalkPref[]).map((p) => (
          <button key={p} className={p === sidewalkPref ? "on" : ""} onClick={() => setSidewalkPref(p)}>
            {SIDEWALK_PREFS[p].name}
          </button>
        ))}
      </div>
      <p className="bbn-muted">{SIDEWALK_PREFS[sidewalkPref].desc}</p>
    </>
  );
}
