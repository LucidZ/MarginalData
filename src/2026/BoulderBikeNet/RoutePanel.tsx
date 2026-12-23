import type { RouteResult, Routes } from "./routing";
import { PREFERENCES, type BikeClass, type NetworkData, type ProfileId } from "./types";
import type { Place, PlaceIndex } from "./search";
import type { Slots } from "./routeLayers";
import { PIN_COLORS } from "./routeLayers";
import { type NetworkView } from "./networkLayers";
import { CLASS_COLOR, CLASS_LABEL, PREFERENCE_LABEL, PROFILES, REC_COLOR, NEW_LINK_LABEL, TOOL_PKG, fmtLen, planName, fmtMi, rideMin } from "./style";
import { useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode, type Ref } from "react";
import SearchBox from "./SearchBox";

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
  share: { today: number; plan: number } | null; // protected path in the biggest connected piece, 0–1
}

/** Stops between A and B (via points), listed in order like a maps app's directions. */
export interface StopsInfo {
  labels: string[]; // one per via, nearest address
  move: (i: number, p: Place) => void;
  remove: (i: number) => void;
  adding: boolean; // an empty stop row is waiting for a search or a map tap
  setAdding: (on: boolean) => void;
  add: (p: Place) => void; // fills the empty row: inserted into the stretch of the ride nearest it
  max: number;
  reorder: (from: number, to: number) => void; // indices in the whole list: 0 = From, last = To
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
  profile: ProfileId;
  plan: PlanInfo;
  setProfile: (p: ProfileId) => void;
  fromRef?: Ref<HTMLDivElement>; // the From/To box (the phone sheet's peek height ends below it)
  stops: StopsInfo;
  opts: boolean; // ride options open
  setOpts: (on: boolean) => void;
  optionRoutes: Routes | null; // every preference on this ride, routed only while the options are open
  touch: boolean; // coarse pointer: no autofocus (the keyboard would cover the map you might tap)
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
  "shared path/sidewalk": "BikeNetKit counts these as protected, but they're shared with people on foot, so expect to slow down. Fastest and Painted Lanes stay on the road; Protected Paths takes these over painted lanes on big streets.",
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
      </tbody>
    </table>
  );
}

/** Today's route as the map draws it under the plan's: dashed (matches routeLayers' ghost: #111, weight 3,
 *  "6 5" butt caps). Beside the Today label only while that dashed line is on the map: its only key. */
function DashSample() {
  return (
    <svg className="bbn-linesample" width="24" height="8" viewBox="0 0 24 8" aria-hidden="true">
      <line x1="0" y1="4" x2="24" y2="4" stroke="#111" strokeWidth="3" strokeOpacity="0.75" strokeDasharray="6 5" />
    </svg>
  );
}

/** The page's switch: Today or with the plan, above From/To. Before a ride each row shows how connected
 *  the protected network is; with a ride, also the ride's bar and protected share. The plan row shows its
 *  gain before it's picked, so it reads as the thing to try. */
function PlanSwitch({ plan, T, P, gains, classes }: { plan: PlanInfo; T?: RouteResult; P?: RouteResult; gains: boolean; classes: BikeClass[] }) {
  const ride = !!T;
  const row = (on: boolean, label: string, R: RouteResult | undefined, share: number | undefined, up: boolean) => {
    const dash = ride && !on && plan.on && plan.todayShown;
    const netUp = on && share !== undefined && plan.share && share > plan.share.today + 0.005;
    return (
      <button role="radio" aria-checked={plan.on === on} className={`bbn-pick-row${plan.on === on ? " on" : ""}`}
        onClick={() => plan.setOn(on)}>
        <span className="bbn-pick-head">
          <span className="bbn-pick-label">
            {label}
            {dash && <DashSample />}
          </span>
          {share !== undefined && (
            <span className="bbn-pick-net" title="Share of the protected paths that join up into one network">
              <b className={on ? (netUp ? "bbn-up" : undefined) : "bbn-blue"}>{Math.round(100 * share)}%</b> connected
            </span>
          )}
        </span>
        {/* Both rows always show their bar: when the plan doesn't change the ride, matching bars say so */}
        {ride && (R ? (
          <span className="bbn-pick-ride">
            <ClassBar R={R} classes={classes} />
            <span className="bbn-pick-num">
              {/* Fixed slot (a hidden "100%" sets its width), so both rows' bars come out the same length */}
              Ride <b className={`bbn-pct-slot${up ? " bbn-up" : ""}`}>
                <span aria-hidden="true">100%</span>
                <span>{pct(offRoad(R), R.m)}</span>
              </b> protected
            </span>
          </span>
        ) : (
          <span className="bbn-pick-ride bbn-muted">…</span>
        ))}
      </button>
    );
  };
  return (
    <div className="bbn-pick" role="radiogroup" aria-label="Which network">
      {row(false, "Today's Bike Network", T, plan.share?.today, false)}
      {plan.data && row(true, `With ${planName(plan.view.tool)}`, P, plan.share?.plan, gains)}
    </div>
  );
}

export default function RoutePanel(props: Props) {
  const { status, classes, routes, places, pins, labels, setPin, swap, locate, locateMsg, profile, plan, fromRef, stops, opts, setOpts } = props;
  const R = routes?.byProfile[profile];
  const T = plan.today?.byProfile[profile];
  const P = plan.planned?.byProfile[profile];
  const any = !!(pins[0] || pins[1]);
  const both = !!(pins[0] && pins[1]);
  // The plan changes this ride: a cheaper route, or a different one. A longer, mostly protected
  // route can cost about the same as today's, and the map still draws it, so the card must agree.
  const gains = !!(P && T && (P.cost < T.cost * (1 - MIN_GAIN) || plan.differs));
  const changed = plan.on && gains;
  // The ride's length lives in the headline only; with the plan changing it, say how it compares to today's
  const dMi = changed && R && T ? +fmtMi(R.m) - +fmtMi(T.m) : 0;
  const lenVsToday = Math.abs(dMi) >= 0.1 ? ` · ${Math.abs(dMi).toFixed(1)} mi ${dMi > 0 ? "longer" : "shorter"} than today` : "";

  return (
    <>
      <PlanSwitch plan={plan} T={T} P={P} gains={gains} classes={classes} />
      {!both && <p className="bbn-prompt">How would your ride change?</p>}
      <div ref={fromRef} className="bbn-fromto">
        <StopList enabled={both && stops.labels.length > 0 && !stops.adding} reorder={stops.reorder} extra={stops.adding && (
          <SearchBox index={places} badge={<i className="bbn-via bbn-via-new" />} placeholder="Add stop: search or tap the map" value=""
            onPick={stops.add} onClear={() => {}} onRemove={() => stops.setAdding(false)} removeLabel="Cancel" autoFocus={!props.touch} />
        )}>
          {(grip) => [
            <SearchBox key="a" index={places} badge="A" color={PIN_COLORS[0]} placeholder="From: search or tap the map" value={labels[0]}
              onPick={(p) => setPin(0, p)} onClear={() => setPin(0, null)} grip={grip(0)} />,
            ...stops.labels.map((label, i) => (
              <SearchBox key={i} index={places} badge={<i className="bbn-via" />} placeholder="Stop: search or tap the map" value={label}
                onPick={(p) => stops.move(i, p)} onClear={() => stops.remove(i)} onRemove={() => stops.remove(i)} removeLabel="Remove this stop"
                grip={grip(i + 1)} />
            )),
            <SearchBox key="b" index={places} badge="B" color={PIN_COLORS[1]} placeholder="To: search or tap the map" value={labels[1]}
              onPick={(p) => setPin(1, p)} onClear={() => setPin(1, null)} grip={grip(stops.labels.length + 1)} />,
          ]}
        </StopList>
        <div className="bbn-fromto-ctl">
          {!pins[0] && <button className="bbn-link" onClick={locate}>Use my location</button>}
          {both && !stops.adding && stops.labels.length < stops.max && (
            <button className="bbn-link" onClick={() => stops.setAdding(true)}>+ Add stop</button>
          )}
          {any && <button className="bbn-link" onClick={swap}>⇅ Swap</button>}
          {any && <button className="bbn-link" onClick={() => { setPin(0, null); setPin(1, null); }}>Clear</button>}
          {both && (
            <button className="bbn-link" aria-expanded={opts} onClick={() => setOpts(!opts)}>
              Options {opts ? "▴" : "▾"}
            </button>
          )}
        </div>
        {locateMsg && <div className="bbn-muted bbn-small">{locateMsg}</div>}
        {status === "loading" && <div className="bbn-muted bbn-small">Loading the street network…</div>}
        {status === "error" && <div className="bbn-empty">Couldn't load the street network. Reload to try again.</div>}
        {status === "ready" && both && !R && <div className="bbn-empty">No route found between these points.</div>}
      </div>
      {R && <PreferenceRow profile={profile} setProfile={props.setProfile} />}
      {both && opts && (
        <div className="bbn-opts">
          <RouteOptions routes={props.optionRoutes} profile={profile} setProfile={props.setProfile} />
          <button className="bbn-link bbn-small" onClick={() => setOpts(false)}>Done</button>
        </div>
      )}

      {R && routes && (
        <div className="bbn-ride">
          <div className="bbn-big">
            {fmtMi(R.m)} mi <small>· about {rideMin(R.sec)} min{lenVsToday}</small>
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
}

interface StopListProps {
  enabled: boolean; // there are stops to reorder (A and B alone have ⇅ Swap)
  reorder: (from: number, to: number) => void;
  extra: ReactNode; // the empty "add stop" row, just above the last row, not draggable
  children: (grip: (i: number) => ReactNode) => ReactNode[];
}

/** From, the stops and To as one list, reordered like a maps app: drag a row's handle (mouse or touch;
 *  the other rows slide out of the way) or focus it and press the up/down arrows. */
function StopList({ enabled, reorder, extra, children }: StopListProps) {
  const rowsRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ i: number; dy: number; to: number } | null>(null);
  const geo = useRef<{ y0: number; mids: number[]; pitch: number }>({ y0: 0, mids: [], pitch: 0 });
  const rows = () => Array.from(rowsRef.current?.children ?? []).filter((el) => (el as HTMLElement).dataset.row !== undefined) as HTMLElement[];

  const down = (i: number) => (e: RPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rects = rows().map((el) => el.getBoundingClientRect());
    geo.current = { y0: e.clientY, mids: rects.map((r) => r.top + r.height / 2), pitch: rects.length > 1 ? rects[1].top - rects[0].top : 0 };
    setDrag({ i, dy: 0, to: i });
  };
  const move = (e: RPointerEvent<HTMLButtonElement>) => {
    if (!drag) return;
    const { y0, mids } = geo.current, dy = e.clientY - y0, mid = mids[drag.i] + dy;
    const to = mids.filter((m, j) => j !== drag.i && m < mid).length;
    setDrag({ ...drag, dy, to });
  };
  const up = () => {
    if (drag && drag.to !== drag.i) reorder(drag.i, drag.to);
    setDrag(null);
  };
  const key = (i: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const to = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : -1;
    if (to < 0 || to >= rows().length) return;
    e.preventDefault();
    reorder(i, to);
    // keep the focus on the moved row's handle
    requestAnimationFrame(() => rows()[to]?.querySelector<HTMLButtonElement>(".bbn-grip")?.focus());
  };
  const grip = (i: number) =>
    enabled ? (
      <button className="bbn-grip" aria-label="Drag to reorder, or press the up and down arrows" title="Drag to reorder"
        onPointerDown={down(i)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)} onKeyDown={key(i)}>
        <svg width="10" height="14" viewBox="0 0 10 14" aria-hidden="true">
          {[2, 7, 12].flatMap((y) => [<circle key={`l${y}`} cx="2.5" cy={y} r="1.4" />, <circle key={`r${y}`} cx="7.5" cy={y} r="1.4" />])}
        </svg>
      </button>
    ) : null;

  // While dragging: the held row follows the pointer, the rows it passes slide one row the other way
  const shift = (j: number) => {
    if (!drag) return 0;
    const { i, dy, to } = drag, p = geo.current.pitch;
    if (j === i) return dy;
    if (i < to && j > i && j <= to) return -p;
    if (to < i && j >= to && j < i) return p;
    return 0;
  };
  const items = children(grip);
  return (
    <div ref={rowsRef} className={`bbn-stoplist${drag ? " dragging" : ""}${enabled ? " reorderable" : ""}`}>
      {items.map((item, j) => [
        j === items.length - 1 && extra ? <div key="extra">{extra}</div> : null,
        <div key={`row${j}`} data-row={j} className={drag?.i === j ? "held" : undefined}
          style={drag ? { transform: `translateY(${shift(j)}px)` } : undefined}>
          {item}
        </div>,
      ])}
    </div>
  );
}

interface PreferenceProps {
  profile: ProfileId;
  setProfile: (p: ProfileId) => void;
}

/** Rider preference stops, displayed left to right: most protected first. */
const PREFS_LTR = [...PREFERENCES].reverse();

/** Rider preference: one row, shown once there's a route, set once and kept. Fixed stops from most protected to most direct;
 * the route on the map shows what a stop does. Tap anywhere on the track, or drag along it, and the
 * nearest stop is picked. Hovering a stop previews its name. */
export function PreferenceRow({ profile, setProfile }: PreferenceProps) {
  const [hover, setHover] = useState<ProfileId | null>(null);
  const [dragging, setDragging] = useState(false);
  const i = PREFS_LTR.indexOf(profile);
  const n = PREFS_LTR.length;
  // Nearest stop to a pointer x: stops sit at the centres of n equal columns
  const pick = (el: HTMLElement, x: number) => {
    const r = el.getBoundingClientRect();
    const k = Math.max(0, Math.min(n - 1, Math.floor(((x - r.left) / r.width) * n)));
    if (PREFS_LTR[k] !== profile) setProfile(PREFS_LTR[k]);
  };
  const step = (e: KeyboardEvent<HTMLDivElement>) => {
    const k = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!k) return;
    e.preventDefault();
    const p = PREFS_LTR[Math.max(0, Math.min(n - 1, i + k))];
    setProfile(p);
    (e.currentTarget.querySelector(`[data-p="${p}"]`) as HTMLElement | null)?.focus();
  };
  return (
    <div className="bbn-pref">
      <div className="bbn-pref-head">
        <span>{PREFERENCE_LABEL}</span>
        <span className={"bbn-pref-read" + (hover && hover !== profile && !dragging ? " peek" : "")}>
          {PROFILES[(!dragging && hover) || profile].name}
        </span>
      </div>
      <div className="bbn-pref-row">
        <span className="bbn-pref-end">Protected</span>
        <div
          className={"bbn-pref-track" + (dragging ? " dragging" : "")}
          role="radiogroup"
          aria-label={PREFERENCE_LABEL}
          onKeyDown={step}
          onMouseLeave={() => setHover(null)}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            setDragging(true);
            pick(e.currentTarget, e.clientX);
          }}
          onPointerMove={(e) => dragging && pick(e.currentTarget, e.clientX)}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
        >
          <span className="bbn-pref-line" />
          {PREFS_LTR.map((p) => (
            <button
              key={p}
              data-p={p}
              role="radio"
              aria-checked={p === profile}
              aria-label={PROFILES[p].name}
              tabIndex={p === profile ? 0 : -1}
              className={"bbn-pref-stop" + (p === profile ? " on" : "")}
              onClick={() => setProfile(p)}
              onMouseEnter={() => setHover(p)}
            >
              <i />
            </button>
          ))}
        </div>
        <span className="bbn-pref-end">Direct</span>
      </div>
    </div>
  );
}

/** Ride options: what the rider preference does, and every preference side by side on this ride. */
export function RouteOptions({ routes, profile, setProfile }: OptionsProps) {
  const R = routes?.byProfile[profile];
  // Other preferences that find exactly this route
  const same = R && routes
    ? PREFERENCES.filter((p) => p !== profile && routes.byProfile[p]?.steps.join() === R.steps.join())
    : [];
  return (
    <>
      <h2>{PROFILES[profile].name}</h2>
      <p className="bbn-muted">
        {PROFILES[profile].desc}
        {same.length > 0 && ` On this ride, ${same.map((p) => PROFILES[p].name).join(" and ")} ${same.length > 1 ? "find" : "finds"} the same route.`}
      </p>
      {!routes && <p className="bbn-muted bbn-small">Comparing preferences…</p>}
      {R && routes && (
        <table className="bbn-table">
          <thead>
            <tr><th>Preference</th><th>mi</th><th>min</th><th>protected</th><th>busy st.</th></tr>
          </thead>
          <tbody>
            {PREFERENCES.map((p) => {
              const x = routes.byProfile[p];
              if (!x) return null;
              return (
                <tr key={p} className={p === profile ? "sel" : ""} onClick={() => setProfile(p)}>
                  <td>{PROFILES[p].name}</td>
                  <td>{fmtMi(x.m)}</td>
                  <td>{rideMin(x.sec)}</td>
                  <td>{pct(offRoad(x), x.m)}</td>
                  <td>{pct(x.by["busy street"], x.m)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}
