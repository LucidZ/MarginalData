import type { BikeClass, ProfileId, ToolId, ToolProps } from "./types";

export const CLASS_COLOR: Record<BikeClass, string> = {
  protected: "#1f4e9c", // darker than the green so the two separate by lightness, not hue alone
  "shared path/sidewalk": "#7fb2e0",
  painted: "#e9a23b",
  "quiet street": "#8a8f98",
  "busy street": "#d62728",
  "path/sidewalk (untagged)": "#9b59b6",
  dismount: "#7a4a1e",
};

export const CLASS_LABEL: Record<BikeClass, string> = {
  protected: "Protected path / track",
  "shared path/sidewalk": "Sidewalk or path open to bikes",
  painted: "Painted bike lane",
  "quiet street": "Quiet street, no lane",
  "busy street": "Busy street, no lane",
  "path/sidewalk (untagged)": "Path, bike access unknown",
  dismount: "Walk your bike (no riding)",
};

/** What a class means, one sentence, behind its dotted underline (Term) in the ride table and the map key:
 *  one source so both say the same thing. Only classes whose name doesn't explain itself. img: an optional
 *  photo of one (free-licensed, credited). */
export interface ClassDef {
  text: string;
  img?: { src: string; alt: string; credit: string };
}
export const CLASS_DEF: Partial<Record<BikeClass, ClassDef>> = {
  protected: { text: "A bike path or track kept apart from cars by a curb, posts or open ground." },
  "shared path/sidewalk": {
    text: "BikeNetKit counts these as protected, but they're shared with people on foot and cross driveways and crosswalks, so expect to slow down.",
  },
  painted: { text: "A lane on the road marked off for bikes with paint only, right next to moving cars." },
  "path/sidewalk (untagged)": { text: "OpenStreetMap doesn't say whether bikes are allowed here." },
  dismount: { text: "Dismount zones and no-bikes paths: walk your bike there." },
};

// One color for every recommendation method: distinct from protected blue, painted amber,
// and crash magenta. Lightness ladder: protected blue (dark) < green (mid) < painted amber (light).
export const REC_COLOR = "#16a34a";
export const REC_DARK = "#0f6b30"; // agree: stretches every method picked

// Plain-language names first; the BikeNetKit tool name goes in the description
export const TOOLS: Record<ToolId, { label: string; listTitle: string; desc: string; color: string }> = {
  grow_existing: {
    label: "Grow from what's there",
    listTitle: "First 10 links to build",
    desc: "GrowBikeNet, extending what exists: adds protected links one at a time, most useful first, starting from Boulder's current paths.",
    color: REC_COLOR,
  },
  grow: {
    label: "Build from scratch",
    listTitle: "First 10 links to build",
    desc: "GrowBikeNet from scratch: the order an ideal network would be built in if nothing existed yet.",
    color: REC_COLOR,
  },
  fix: {
    label: "Close the gaps between paths",
    listTitle: "Top 10 gaps",
    desc: "FixBikeNet: short missing pieces between protected paths, ranked by how much riding they'd unlock.",
    color: REC_COLOR,
  },
  link: {
    label: "Connect isolated pieces",
    listTitle: "First 10 connections",
    desc: "LinkBikeNet: the shortest links that join stranded stretches of path to the main network.",
    color: REC_COLOR,
  },
  agree: {
    label: "Where the methods agree",
    listTitle: "Stretches they agree on",
    desc: "Streets picked by at least two of Grow, Close the gaps and Connect. Dark green: all of them.",
    color: REC_COLOR,
  },
};

export const DEFAULT_TOOL: ToolId = "grow_existing";

/** The BikeNetKit package behind each method, for crediting it by name. */
export const TOOL_PKG: Record<ToolId, string> = {
  grow_existing: "GrowBikeNet",
  grow: "GrowBikeNet",
  fix: "FixBikeNet",
  link: "LinkBikeNet",
  agree: "BikeNetKit",
};

/** The one name for the suggested network, everywhere on the page. The default method (Grow) is just
 *  "BikeNetKit's plan"; another method chosen under ⚙ is named in brackets. */
export const PLAN_NAME = "BikeNetKit's plan";
const PLAN_VARIANT: Partial<Record<ToolId, string>> = { grow: "From scratch", fix: "Fix", link: "Link", agree: "Agree" };
export const planName = (tool: ToolId) => (PLAN_VARIANT[tool] ? `${PLAN_NAME} (${PLAN_VARIANT[tool]})` : PLAN_NAME);
export const NEW_LINK_LABEL = `New protected link (${PLAN_NAME})`;

export const CRASH_COLOR = "#c2255c";

// Rider preference stops: `name` is the row's readout, `desc` the Options sentence. Multipliers and the
// protected stop's time budget: scripts/boulder_bikenet/route_time.py (SITE_PROFILES, BUDGET)
export const PREFERENCE_LABEL = "Rider preference";
export const PROFILES: Record<ProfileId, { name: string; desc: string }> = {
  fastest: {
    name: "Fastest",
    desc: "The quickest ride, counting stops, signals and turns, on busy streets without a bike lane if that's quicker.",
  },
  lanes: {
    name: "Painted Lanes",
    desc: "Bike lanes wherever they go, quiet streets to connect them, busy streets without a lane only when there's no other way.",
  },
  protected: {
    name: "Protected Paths",
    desc: "As much protected path as it finds within 30% of the Painted Lanes ride's time. To go further, drag the route or add a stop.",
  },
};

export const SPEED_MPH = 10; // ~16 km/h, route_time.V (graph.json time.speed)

export const M_PER_MI = 1609.344;
const FT_PER_M = 3.28084;

/** A distance in metres for display: feet under a tenth of a mile, miles above. */
export function fmtLen(m: number): string {
  if (m < M_PER_MI / 10) return `${Math.max(10, Math.round((m * FT_PER_M) / 10) * 10).toLocaleString()} ft`;
  return `${(m / M_PER_MI).toFixed(1)} mi`;
}

export const fmtMi = (m: number) => (m / M_PER_MI).toFixed(1);

/** Whole minutes for a ride time in seconds (RouteResult.sec: SPEED_MPH plus stops, signals and turns). */
export const rideMin = (sec: number) => Math.max(1, Math.round(sec / 60));

/** Display name of one recommendation; `rank` is its 1-based position in build order. */
export function toolName(p: ToolProps): string {
  return "name" in p ? p.name : p.streets;
}

export function toolTitle(tool: ToolId, p: ToolProps, rank: number): string {
  const what = tool === "fix" ? "Gap" : tool === "link" ? "Connection" : tool === "agree" ? "Stretch" : "Link";
  return `${what} #${rank}: ${toolName(p)}`;
}

/** Length shown next to a recommendation in the list. */
export function toolLength(p: ToolProps): string {
  return fmtLen("link_length" in p ? p.link_length : p.length);
}

/** "All 3 methods" / "2 of 3 methods" for an agreement stretch. */
export const agreeLabel = (n: number, of: number) => (n >= of ? `All ${of} methods` : `${n} of ${of} methods`);

export function toolTooltip(tool: ToolId, p: ToolProps, rank: number, of = 3): string {
  const lines = [toolTitle(tool, p, rank)];
  if ("benefit" in p) lines.push(`${fmtLen(p.length)} missing`);
  if ("length_cumulative" in p) lines.push(`${fmtLen(p.length)} · ${fmtMi(p.length_cumulative)} mi built by this point`);
  if ("share_after" in p) lines.push(`${fmtLen(p.link_length)} · ${p.share_after}% of paths connected after this`);
  if ("n" in p) lines.push(`${fmtLen(p.length)} · ${agreeLabel(p.n, of)}`);
  return lines.join("<br>");
}
