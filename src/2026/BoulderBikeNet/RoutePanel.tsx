import type { RouteResult, Routes } from "./routing";
import { PREFERENCES, type BikeClass, type NetworkData, type ProfileId } from "./types";
import type { Place, PlaceIndex } from "./search";
import type { Slots } from "./routeLayers";
import { PIN_COLORS } from "./routeLayers";
import { type NetworkView } from "./networkLayers";
import { CLASS_COLOR, CLASS_LABEL, PREFERENCE_LABEL, PROFILES, REC_COLOR, NEW_LINK_LABEL, fmtLen, planName, fmtMi, rideMin } from "./style";
import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent, type MutableRefObject, type PointerEvent as RPointerEvent, type ReactNode, type Ref } from "react";
import SearchBox from "./SearchBox";

export type GraphStatus = "loading" | "error" | "ready";

/** "With BikeNetKit's plan": the network view's recommendations, applied to the street graph. */
export interface PlanInfo {
  on: boolean;
  setOn: (on: boolean) => void;
  todayShown: boolean; // today's route drawn dashed and visibly off the planned one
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
  touch: boolean; // coarse pointer: no autofocus (the keyboard would cover the map you might tap)
}

const pct = (x: number, of: number) => `${Math.round((100 * x) / of)}%`;
/** The ride's "protected" share: protected paths (new links included) plus sidewalks open to bikes. */
const offRoad = (x: RouteResult) => x.by.protected + x.by["shared path/sidewalk"];
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The ride split by class, in the table's order: protected, then the plan's new links, then the rest. */
function ClassBar({ R, classes }: { R: RouteResult; classes: BikeClass[] }) {
  return (
    <span className="bbn-bar" aria-hidden="true">
      {classes.map((c) =>
        c === "protected" ? (
          [
            <i key="p" style={{ flexGrow: R.by.protected - R.planned, background: CLASS_COLOR.protected }} title={CLASS_LABEL.protected} />,
            <i key="n" style={{ flexGrow: R.planned, background: REC_COLOR }} title={NEW_LINK_LABEL} />,
          ]
        ) : (
          <i key={c} style={{ flexGrow: R.by[c], background: CLASS_COLOR[c] }} title={CLASS_LABEL[c]} />
        ),
      )}
    </span>
  );
}
/** Small print behind a row's ⓘ: only the classes that need explaining. */
const NOTE: Partial<Record<BikeClass, string>> = {
  "shared path/sidewalk": "BikeNetKit counts these as protected, but they're shared with people on foot and cross driveways and crosswalks, so expect to slow down.",
  "path/sidewalk (untagged)":
    "OpenStreetMap doesn't say whether bikes are allowed here.",
  dismount: "Dismount zones and no-bikes paths: walk your bike there.",
};

/** The ride's distance, time and split by class, in the bar's order (new protected links right after
 *  protected). Once the plan is loaded, always today and the plan side by side; the network picked in the
 *  switch above is the bold column. The switch is the only control: the columns don't pick. */
function SplitTable({ R, T, P, on, classes }: {
  R: RouteResult; T?: RouteResult; P?: RouteResult; on: boolean; classes: BikeClass[];
}) {
  const [open, setOpen] = useState<BikeClass | null>(null);
  const share = (x: RouteResult, key: BikeClass | "new") =>
    key === "new" ? x.planned : key === "protected" ? x.by.protected - x.planned : x.by[key];
  const keys = classes.flatMap((c) => (c === "protected" ? ["protected", "new"] : [c]) as (BikeClass | "new")[]);
  const two = !!(T && P);
  const cols = two ? [T!, P!] : [R];
  const sel = two && on ? 1 : 0;
  const S = cols[sel];
  // Rows that would round to 0% only add noise
  const rows = keys.filter((k) => cols.some((x) => share(x, k) >= 0.005 * x.m));
  const cells = (f: (x: RouteResult) => ReactNode) =>
    cols.map((x, i) => (
      <td key={i} className={two ? (i === sel ? "bbn-col sel" : "bbn-col") : undefined}>
        {f(x)}
      </td>
    ));
  return (
    <table className={`bbn-split${two ? " bbn-split-two" : ""}`}>
      {two && (
        <thead>
          <tr>
            <th />
            {["Today", "Plan"].map((h, i) => (
              <th key={h} className={i === sel ? "bbn-col sel" : "bbn-col"}>{h}</th>
            ))}
          </tr>
        </thead>
      )}
      <tbody>
        {/* Distance and time head the split: the shares below are shares of the distance */}
        <tr className="bbn-split-dist">
          <td>Distance</td>
          {cells((x) => `${fmtMi(x.m)} mi`)}
        </tr>
        <tr className="bbn-split-time">
          <td>Riding time</td>
          {cells((x) => `${rideMin(x.sec)} min`)}
        </tr>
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
              {cells((x) => {
                const m = share(x, k);
                return m >= 0.005 * x.m ? pct(m, x.m) : "–";
              })}
            </tr>,
            open === k && note && (
              // The note sits under the label only, beside the two number columns
              <tr key={`${k}-note`} className="bbn-split-note">
                <td colSpan={two ? 1 : 2}>
                  {share(S, k) >= 50 && <>{fmtLen(share(S, k))} on this ride. </>}
                  {note}
                </td>
                {two && cells(() => null)}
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

/** The page's switch: Today or with the plan. It's the only control for which network the map shows.
 *  Before a ride it sits above From/To and shows each network's connectedness (a network question);
 *  with a ride it slides below the ride's settings and shows the ride instead: its class bar and
 *  protected share on each network (the table under it has the details). */
function PlanSwitch({ plan, T, P, classes, pickRef }: {
  plan: PlanInfo; T?: RouteResult; P?: RouteResult; classes: BikeClass[]; pickRef: Ref<HTMLDivElement>;
}) {
  const ride = !!T;
  const row = (on: boolean, label: string, R: RouteResult | undefined, share: number | undefined) => {
    const dash = ride && !on && plan.on && plan.todayShown;
    let stat: ReactNode = null;
    if (ride && R) {
      const up = on && T && offRoad(R) / R.m > offRoad(T) / T.m + 0.005;
      stat = (
        <span className="bbn-pick-net" title="Share of this ride on protected paths, new links and sidewalks open to bikes">
          <b className={on ? (up ? "bbn-up" : undefined) : "bbn-blue"}>{pct(offRoad(R), R.m)}</b> protected
        </span>
      );
    } else if (!ride && share !== undefined) {
      const up = on && plan.share && share > plan.share.today + 0.005;
      stat = (
        <span className="bbn-pick-net" title="Share of the protected paths that join up into one network">
          <b className={on ? (up ? "bbn-up" : undefined) : "bbn-blue"}>{Math.round(100 * share)}%</b> connected
        </span>
      );
    }
    return (
      <button role="radio" aria-checked={plan.on === on} className={`bbn-pick-row${plan.on === on ? " on" : ""}`}
        onClick={() => plan.setOn(on)}>
        <span className="bbn-pick-head">
          <span className="bbn-pick-label">
            {label}
            {dash && <DashSample />}
          </span>
          {stat}
        </span>
        {/* Both rows always show their bar: when the plan doesn't change the ride, matching bars say so */}
        {ride && R && <ClassBar R={R} classes={classes} />}
      </button>
    );
  };
  return (
    <div ref={pickRef} className="bbn-pick" role="radiogroup" aria-label="Which network the map shows">
      {row(false, "Today's Bike Network", T, plan.share?.today)}
      {plan.data && row(true, `With ${planName(plan.view.tool)}`, P, plan.share?.plan)}
    </div>
  );
}

/** Where an element sits in the page's layout, ignoring scrolling and transforms (so a scroll between
 *  two renders, or a slide still running, doesn't throw off the next slide). */
function layoutTop(el: HTMLElement | null): number | undefined {
  if (!el) return undefined;
  let y = 0;
  for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) y += e.offsetTop;
  return y;
}

export default function RoutePanel(props: Props) {
  const { status, classes, routes, places, pins, labels, setPin, swap, locate, locateMsg, profile, plan, fromRef, stops } = props;
  const R = routes?.byProfile[profile];
  const T = plan.today?.byProfile[profile];
  const P = plan.planned?.byProfile[profile];
  const any = !!(pins[0] || pins[1]);
  const both = !!(pins[0] && pins[1]);
  const rideMode = !!R;
  const switchProps = { plan, T, P: plan.data ? P : undefined, classes };

  // The switch moves when a ride appears or goes: slide it (and From/To, which it leaves or rejoins)
  // from where it was to where it lands, instead of jumping
  const pickRef = useRef<HTMLDivElement>(null);
  const fromEl = useRef<HTMLDivElement | null>(null);
  const setFrom = useCallback((el: HTMLDivElement | null) => {
    fromEl.current = el;
    if (typeof fromRef === "function") fromRef(el);
    else if (fromRef) (fromRef as MutableRefObject<HTMLDivElement | null>).current = el;
  }, [fromRef]);
  const tops = useRef<{ pick?: number; from?: number }>({});
  const lastMode = useRef(rideMode);
  useLayoutEffect(() => {
    const was = tops.current;
    const now = { pick: layoutTop(pickRef.current), from: layoutTop(fromEl.current) };
    tops.current = now;
    if (lastMode.current === rideMode) return;
    lastMode.current = rideMode;
    if (reducedMotion()) return;
    const slide = (el: HTMLElement | null, a?: number, b?: number) => {
      if (el && a !== undefined && b !== undefined && a !== b)
        el.animate([{ transform: `translateY(${a - b}px)` }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
    };
    slide(pickRef.current, was.pick, now.pick);
    // The rider preference row appears right under From/To: it rides along with it, so the two never overlap
    const pref = fromEl.current?.nextElementSibling as HTMLElement | null;
    for (const el of [fromEl.current, pref?.classList.contains("bbn-pref") ? pref : null]) slide(el, was.from, now.from);
  });

  return (
    <>
      {!rideMode && <PlanSwitch {...switchProps} pickRef={pickRef} />}
      {!both && <p className="bbn-prompt">How would your ride change?</p>}
      <div ref={setFrom} className="bbn-fromto">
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
        </div>
        {locateMsg && <div className="bbn-muted bbn-small">{locateMsg}</div>}
        {status === "loading" && <div className="bbn-muted bbn-small">Loading the street network…</div>}
        {status === "error" && <div className="bbn-empty">Couldn't load the street network. Reload to try again.</div>}
        {status === "ready" && both && !R && <div className="bbn-empty">No route found between these points.</div>}
      </div>
      {R && <PreferenceRow profile={profile} setProfile={props.setProfile} />}

      {R && routes && (
        <div className="bbn-ride">
          <PlanSwitch {...switchProps} pickRef={pickRef} />
          <SplitTable R={R} T={T} P={plan.data ? P : undefined} on={plan.on} classes={classes} />
        </div>
      )}
    </>
  );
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
