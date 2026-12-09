// Notes: where each BikeNetKit tool's picks go wrong on Boulder, and what might fix them. Opened from the
// network panel or a tool card's "Where it falls short" link (which jumps to that tool's section).
import { useEffect, useRef } from "react";
import type { LinkProps, NetworkData } from "./types";
import { toolFeatures } from "./networkLayers";
import { fmtLen, fmtMi } from "./style";

export type NoteId = "grow" | "fix" | "link";

interface Props {
  data: NetworkData;
  focus: NoteId | null; // section to scroll to
  close: () => void;
}

export default function Notes({ data, focus, close }: Props) {
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = focus ? root.current?.querySelector(`#bbn-note-${focus}`) : null;
    if (el) el.scrollIntoView({ block: "start" });
    else root.current?.scrollIntoView({ block: "start" });
  }, [focus]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const f = toolFeatures(data, "bike", "link") as LinkProps[];
  const p = f[0];
  const k = f.findIndex((q) => q.share_after >= 80);
  const km = f.slice(0, k + 1).reduce((m, q) => m + q.link_length, 0);

  return (
    <section ref={root} className="bbn-tour bbn-notes" aria-label="Notes">
      <div className="bbn-tour-head">
        <span className="bbn-muted bbn-small">Notes</span>
        <button className="bbn-link bbn-small" onClick={close}>Close</button>
      </div>
      <h2>Where the tools fall short</h2>
      <p>Running these tools on Boulder turned up a few places where each one's picks go wrong, and what might fix them.</p>

      <h3 id="bbn-note-grow">GrowBikeNet: every grid point counts the same</h3>
      <p>
        A grid point counts the same whether it lands downtown or on a cul-de-sac by open space. So a trip between two
        quiet corners of town weighs as much as a trip to CU. Placing the points where people actually go, like campus,
        Pearl Street, schools, bus hubs and grocery stores, would aim the network at real trips.
      </p>
      <p>
        GrowBikeNet can already take points like these: schools, parks or rail stations from OpenStreetMap, or your own
        list. This page doesn't try that yet.
      </p>

      <h3 id="bbn-note-fix">FixBikeNet: crosswalks are invisible to it</h3>
      <p>
        FixBikeNet only sees protected paths and streets cars can drive. The crosswalks at Broadway and Table Mesa are
        mapped as sidewalks, so to the tool the path stops at the curb, and the shortest way to the other side is a mile
        around. That's why Harvard Lane is its #1 gap. Counting crosswalks that join two paths as part of the path, or
        flagging gaps far longer than the straight line between their ends (Harvard Lane's is 8 times longer), would
        catch it.
      </p>
      <p>
        Like GrowBikeNet's grid, the simulated rides start anywhere, a busy corner or a quiet cul-de-sac. Starting them
        where people actually go would rank the gaps by real trips. FixBikeNet can also rank gaps by crash reports, one
        of the Advanced options on this page.
      </p>

      <h3 id="bbn-note-link">LinkBikeNet: joins by size, not by trips</h3>
      <p>
        Pieces join in order of size, and a connection's only cost is its length. So the first one runs{" "}
        {p ? fmtLen(p.link_length) : "a long way"} to reach the second-biggest piece, whether or not people would ride it.
        Weighing connections by the trips they'd serve, as the other two tools do, would put the most useful ones first.
      </p>
      {/* largest_to_closest run 2026-12-08 on the same networks, not exported: 80% after 138 links, 6.4 mi */}
      <p>
        LinkBikeNet can also join whichever piece is closest to the network next. On Boulder that reaches 80% with less
        new path (6.4 mi instead of {fmtMi(km)}), but in 138 small steps instead of {k + 1}. Neither order asks where
        people ride.
      </p>

      <div className="bbn-tour-nav">
        <span />
        <button className="bbn-btn bbn-btn-go" onClick={close}>Done</button>
      </div>
    </section>
  );
}
