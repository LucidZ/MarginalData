import type { LatLng, RouteResult, Routes } from "./routing";
import type { BikeClass, NetworkData, ProfileId, SidewalkPref, ToolProps } from "./types";
import type { Place, PlaceIndex } from "./search";
import type { Slots } from "./routeLayers";
import { PIN_COLORS } from "./routeLayers";
import { isGrow, type NetworkView } from "./networkLayers";
import { CLASS_COLOR, CLASS_LABEL, M_PER_MI, PROFILES, REC_COLOR, SIDEWALK_PREFS, NEW_LINK_LABEL, TOOL_PKG, fmtLen, planName, fmtMi, rideMin } from "./style";
import { useState, type Ref } from "react";
import SearchBox from "./SearchBox";

// Rides the plan changes a lot, school trips first. Notes = protected share today -> with the plan
// (balanced, 20 mi). Home ends are OSM addresses; school ends are the schools' points in places.json.
export const EXAMPLES: { a: string; b: string; la: LatLng; lb: LatLng }[] = [
  { a: "Near 2755 15th Street", b: "Boulder High School", la: [40.02638, -105.27693], lb: [40.01344, -105.27581] }, // 6% -> 73%
  { a: "Near 2170 Floral Drive", b: "Centennial Middle School", la: [40.03026, -105.26853], lb: [40.04522, -105.26705] }, // 0% -> 72%
  { a: "Near 1645 Conestoga Street", b: "Manhattan Middle School", la: [40.01568, -105.22876], lb: [39.99435, -105.22912] }, // 16% -> 85%
  { a: "North Boulder", b: "CU campus", la: [40.045, -105.283], lb: [40.0089, -105.2706] }, // 60% -> 96%
];

export type GraphStatus = "loading" | "error" | "ready";

/** Smallest change in route cost that counts as the plan changing a ride. */
export const MIN_GAIN = 0.005;

/** "With BikeNetKit's plan": the network view's recommendations, applied to the street graph. */
export interface PlanInfo {
  on: boolean;
  setOn: (on: boolean) => void;
  todayShown: boolean; // today's route drawn dashed and visibly off the planned one
  differs: boolean; // the planned route leaves today's for about a block or more (selected profile)
  data: NetworkData | null;
  view: NetworkView;
  set: (patch: Partial<NetworkView>) => void;
  today: Routes | null; // same pins, today's network
  planned: Routes | null; // same pins, with the plan (routed whether or not it's shown)
  feats: ToolProps[]; // the method's full list, in build order
  firstK: number | null; // fewest recommendations that change this ride (selected profile)
  share: { today: number; plan: number } | null; // protected path in the biggest connected piece, 0–1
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
    <span className="bbn-bar">
      {classes.map((c) =>
        c === "protected" ? (
          [
            <i key="p" style={{ width: pct(R.by.protected - R.planned, R.m), background: CLASS_COLOR.protected }} title={CLASS_LABEL.protected} />,
            <i key="n" style={{ width: pct(R.planned, R.m), background: REC_COLOR }} title={NEW_LINK_LABEL} />,
          ]
        ) : (
          <i key={c} style={{ width: pct(R.by[c], R.m), background: CLASS_COLOR[c] }} title={CLASS_LABEL[c]} />
        ),
      )}
    </span>
  );
}

/** Small print behind a row's ⓘ: only the classes that need explaining. */
const NOTE: Partial<Record<BikeClass, string>> = {
  "shared path/sidewalk": "Usually short bits: crosswalks, driveway crossings and sidewalk links between paths. Shared with people on foot, so expect to slow down.",
  "path/sidewalk (untagged)":
    "OpenStreetMap doesn't say whether bikes are allowed here.",
  dismount: "Dismount zones and no-bikes paths: walk your bike there.",
};

/** The route's split by class, in the bar's order (new protected links right after protected);
 *  with the plan changing the ride, today and the plan side by side. */
function SplitTable({ R, T, classes }: { R: RouteResult; T?: RouteResult; classes: BikeClass[] }) {
  const [open, setOpen] = useState<BikeClass | null>(null);
  const share = (x: RouteResult, key: BikeClass | "new") =>
    key === "new" ? x.planned : key === "protected" ? x.by.protected - x.planned : x.by[key];
  const keys = classes.flatMap((c) => (c === "protected" ? ["protected", "new"] : [c]) as (BikeClass | "new")[]);
  // Rows that would round to 0% only add noise
  const rows = keys.filter((k) => [R, T].some((x) => x && share(x, k) >= 0.005 * x.m));
  const cols = T ? [T, R] : [R];
  return (
    <table className="bbn-split">
      {T && (
        <thead>
          <tr><th /><th>Today</th><th>Plan</th></tr>
        </thead>
      )}
      <tbody>
        {rows.map((k) => {
          const note = k !== "new" ? NOTE[k] : undefined;
          const label = k === "new" ? "New protected link" : CLASS_LABEL[k];
          const cut = label.lastIndexOf(" ") + 1;
          return [
            <tr key={k}>
              <td>
                <div className="bbn-split-label">
                  <i className="bbn-sw" style={{ background: k === "new" ? REC_COLOR : CLASS_COLOR[k] }} />
                  <span>
                    {note ? (
                      <>
                        {/* The last word and the ⓘ wrap together, so the ⓘ never sits on a line alone */}
                        {label.slice(0, cut)}
                        <span className="bbn-nowrap">
                          {label.slice(cut)}
                          <button className="bbn-info" aria-expanded={open === k} aria-label="What this means"
                            onClick={() => setOpen(open === k ? null : (k as BikeClass))}>ⓘ</button>
                        </span>
                      </>
                    ) : label}
                  </span>
                </div>
              </td>
              {cols.map((x, i) => {
                const m = share(x, k);
                return <td key={i} className={T && i === 1 ? "bbn-plan-col" : undefined}>{m >= 0.005 * x.m ? pct(m, x.m) : "–"}</td>;
              })}
            </tr>,
            open === k && note && (
              <tr key={`${k}-note`} className="bbn-split-note">
                <td colSpan={cols.length + 1}>
                  {share(R, k) >= 50 && <>{fmtLen(share(R, k))} on this ride. </>}
                  {note}
                </td>
              </tr>
            ),
          ];
        })}
        {T && (
          <tr className="bbn-split-total">
            <td>Length</td>
            <td>{fmtMi(T.m)} mi</td>
            <td className="bbn-plan-col">{fmtMi(R.m)} mi</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

/** A short piece of the route's line on the map, so the switch doubles as the route's key: today's
 *  route dashed (matches routeLayers' ghost: #111, weight 3, "6 5" butt caps) or solid route colours. */
function LineSample({ kind }: { kind: "dash" | "today" | "plan" }) {
  return (
    <svg width="28" height="8" viewBox="0 0 28 8" aria-hidden="true">
      {kind === "dash" ? (
        <line x1="0" y1="4" x2="28" y2="4" stroke="#111" strokeWidth="3" strokeOpacity="0.75" strokeDasharray="6 5" />
      ) : (
        <>
          <line x1="0" y1="4" x2="14" y2="4" stroke={CLASS_COLOR.protected} strokeWidth="6" />
          <line x1="14" y1="4" x2="28" y2="4" stroke={kind === "plan" ? REC_COLOR : CLASS_COLOR["quiet street"]} strokeWidth="6" />
        </>
      )}
    </svg>
  );
}

/** The page's switch: Today or with the plan, above From/To. Before a ride each row shows how connected
 *  the protected network is; with a ride, also the ride's bar and protected share. The plan row shows its
 *  gain before it's picked, so it reads as the thing to try. */
function PlanSwitch({ plan, T, P, gains, classes }: { plan: PlanInfo; T?: RouteResult; P?: RouteResult; gains: boolean; classes: BikeClass[] }) {
  const ride = !!T;
  const row = (on: boolean, label: string, R: RouteResult | undefined, share: number | undefined, up: boolean) => {
    // Line sample: the picked row's route is the solid one; today's dashes only when they show on the map
    const sample = !ride ? null : plan.on === on ? (on ? "plan" : "today") : !on && plan.todayShown ? "dash" : null;
    const netUp = on && share !== undefined && plan.share && share > plan.share.today + 0.005;
    return (
      <button role="radio" aria-checked={plan.on === on} className={`bbn-pick-row${plan.on === on ? " on" : ""}`}
        onClick={() => plan.setOn(on)}>
        <span className="bbn-pick-head">
          <span className="bbn-pick-label">
            {/* A fixed slot once there's a ride, so both labels line up whether or not a sample shows */}
            {ride && <span className="bbn-linesample">{sample && <LineSample kind={sample} />}</span>}
            {label}
          </span>
          {share !== undefined && (
            <span className="bbn-pick-net" title="Share of the protected paths that join up into one network">
              <b className={on ? (netUp ? "bbn-up" : undefined) : "bbn-blue"}>{Math.round(100 * share)}%</b> connected
            </span>
          )}
        </span>
        {ride && (R && (up || !on) ? (
          <span className="bbn-pick-ride">
            <ClassBar R={R} classes={classes} />
            <span className="bbn-pick-num">
              Ride <b className={up ? "bbn-up" : undefined}>{pct(offRoad(R), R.m)}{up && " ↑"}</b> protected
            </span>
          </span>
        ) : (
          <span className="bbn-pick-ride bbn-muted">{R ? "Same ride as today" : "…"}</span>
        ))}
      </button>
    );
  };
  return (
    <div className="bbn-pick" role="radiogroup" aria-label="Which network">
      {row(false, "Today", T, plan.share?.today, false)}
      {plan.data && row(true, `With ${planName(plan.view.tool)}`, P, plan.share?.plan, gains)}
    </div>
  );
}

/** Under the rows, with the plan picked but not changing this ride: when it would. */
function Headline({ plan, T, gains }: { plan: PlanInfo; T?: RouteResult; gains: boolean }) {
  const { data, view, set, feats, firstK } = plan;
  if (!plan.on || !T || !data || gains) return null;
  const grow = isGrow(view.tool);
  const miAt = (k: number) => Math.ceil((2 * (feats[k - 1] as { length_cumulative: number }).length_cumulative) / M_PER_MI) / 2;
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
  const P = plan.planned?.byProfile[profile];
  const any = !!(pins[0] || pins[1]);
  const both = !!(pins[0] && pins[1]);
  // The plan changes this ride: a cheaper route, or a different one. A longer, mostly protected
  // route can cost about the same as today's, and the map still draws it, so the card must agree.
  const gains = !!(P && T && (P.cost < T.cost * (1 - MIN_GAIN) || plan.differs));
  const changed = plan.on && gains;

  return (
    <>
      <PlanSwitch plan={plan} T={T} P={P} gains={gains} classes={classes} />
      {R && <Headline plan={plan} T={T} gains={gains} />}
      {!both && <p className="bbn-prompt">How would your ride change?</p>}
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
          {plan.on && (
            <div className="bbn-muted bbn-small bbn-whose">
              {TOOL_PKG[plan.view.tool]}'s suggestions, not the City of Boulder's plan.
            </div>
          )}
          <SplitTable R={R} T={changed ? T : undefined} classes={classes} />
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
              <tr><th>Style</th><th>mi</th><th>extra</th><th>protected</th><th>busy st.</th></tr>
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
